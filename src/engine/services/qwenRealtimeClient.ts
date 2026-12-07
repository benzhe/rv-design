import {
  buildLayoutSystemPrompt,
  executeLayoutTool,
  LAYOUT_TOOLS,
  ToolExecutionResult,
} from './layoutTools';
import { QwenRealtimeSettings } from './qwenSettings';

export type ConnectionState = 'disconnected' | 'connecting' | 'connected' | 'error';

export interface ToolCallLog {
  callId: string;
  name: string;
  args: Record<string, unknown>;
  result: ToolExecutionResult;
}

export interface QwenRealtimeCallbacks {
  onConnectionChange?: (state: ConnectionState, detail?: string) => void;
  onUserTranscript?: (text: string) => void;
  onAssistantDelta?: (responseId: string, delta: string) => void;
  onAssistantDone?: (responseId: string) => void;
  onToolCall?: (log: ToolCallLog) => void;
  onUserSpeechState?: (speaking: boolean) => void;
  onAssistantSpeakingState?: (speaking: boolean) => void;
  onMicLevel?: (level: number) => void;
  onError?: (message: string) => void;
}

const INPUT_SAMPLE_RATE = 16000;
const OUTPUT_SAMPLE_RATE = 24000;

function makeEventId(): string {
  return `evt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function downsampleBuffer(
  input: Float32Array,
  inputRate: number,
  outputRate: number
): Int16Array {
  if (inputRate === outputRate) {
    const out = new Int16Array(input.length);
    for (let i = 0; i < input.length; i++) {
      const s = Math.max(-1, Math.min(1, input[i]));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out;
  }

  const ratio = inputRate / outputRate;
  const newLength = Math.max(1, Math.round(input.length / ratio));
  const result = new Int16Array(newLength);

  for (let i = 0; i < newLength; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const s0 = input[idx] ?? 0;
    const s1 = input[Math.min(idx + 1, input.length - 1)] ?? s0;
    const sample = Math.max(-1, Math.min(1, s0 + (s1 - s0) * frac));
    result[i] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
  }
  return result;
}

function int16ToBase64(pcm: Int16Array): string {
  const bytes = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...sub);
  }
  return btoa(binary);
}

function base64ToFloat32Pcm16(base64: string): Float32Array {
  const binary = atob(base64);
  const byteLen = binary.length;
  const bytes = new Uint8Array(byteLen);
  for (let i = 0; i < byteLen; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const sampleCount = Math.floor(byteLen / 2);
  const floats = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    floats[i] = view.getInt16(i * 2, true) / 32768;
  }
  return floats;
}

export class QwenRealtimeClient {
  private ws: WebSocket | null = null;
  private settings: QwenRealtimeSettings;
  private callbacks: QwenRealtimeCallbacks;
  private state: ConnectionState = 'disconnected';
  private handledCallIds = new Set<string>();
  private connectPromise: Promise<void> | null = null;
  private isResponseInProgress = false;
  private pendingResponseCreate = false;

  // Microphone capture state
  private micStream: MediaStream | null = null;
  private micContext: AudioContext | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;
  private micProcessor: ScriptProcessorNode | null = null;
  private isMicActive = false;

  // Audio playback state
  private playContext: AudioContext | null = null;
  private nextPlayTime = 0;
  private activeSources = new Set<AudioBufferSourceNode>();

  constructor(settings: QwenRealtimeSettings, callbacks: QwenRealtimeCallbacks) {
    this.settings = { ...settings };
    this.callbacks = callbacks;
  }

  public getState(): ConnectionState {
    return this.state;
  }

  public getIsMicActive(): boolean {
    return this.isMicActive;
  }

  public updateSettings(settings: QwenRealtimeSettings): void {
    this.settings = { ...settings };
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.sendSessionUpdate();
    }
  }

  private setState(next: ConnectionState, detail?: string) {
    this.state = next;
    this.callbacks.onConnectionChange?.(next, detail);
  }

  public async connect(): Promise<void> {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      return;
    }
    if (this.connectPromise) {
      return this.connectPromise;
    }

    if (!this.settings.apiKey.trim()) {
      const msg = '未配置千问 API Key，请先在设置中添加';
      this.setState('error', msg);
      throw new Error(msg);
    }

    this.setState('connecting', '正在连接 Qwen-Audio-3.1-Realtime...');
    this.handledCallIds.clear();
    this.isResponseInProgress = false;
    this.pendingResponseCreate = false;

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const proxyUrl = new URL(`${protocol}//${window.location.host}/api/qwen-realtime`);
    proxyUrl.searchParams.set('apiKey', this.settings.apiKey.trim());
    proxyUrl.searchParams.set('model', this.settings.model.trim());
    proxyUrl.searchParams.set('endpoint', this.settings.endpoint.trim());
    if (this.settings.workspace.trim()) {
      proxyUrl.searchParams.set('workspace', this.settings.workspace.trim());
    }

    this.connectPromise = new Promise<void>((resolve, reject) => {
      let settled = false;
      const ws = new WebSocket(proxyUrl.toString());
      this.ws = ws;

      const timeout = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          this.connectPromise = null;
          ws.close();
          const msg = '连接超时，请检查 API Key、网络或百炼节点配置';
          this.setState('error', msg);
          reject(new Error(msg));
        }
      }, 15000);

      ws.onopen = () => {
        window.clearTimeout(timeout);
        settled = true;
        this.connectPromise = null;
        this.setState('connected', `已连接 ${this.settings.model}`);
        this.sendSessionUpdate();
        resolve();
      };

      ws.onmessage = (evt) => {
        if (typeof evt.data === 'string') {
          this.handleServerEvent(evt.data);
        }
      };

      ws.onerror = () => {
        window.clearTimeout(timeout);
        if (!settled) {
          settled = true;
          this.connectPromise = null;
          const msg = 'WebSocket 连接失败，请确认 API Key 有效且本地开发服务器正在运行';
          this.setState('error', msg);
          reject(new Error(msg));
        } else {
          this.callbacks.onError?.('实时连接出现网络异常');
        }
      };

      ws.onclose = (evt) => {
        window.clearTimeout(timeout);
        this.stopMicrophone();
        this.stopAudioPlayback();
        this.isResponseInProgress = false;
        this.pendingResponseCreate = false;
        this.ws = null;
        if (!settled) {
          settled = true;
          this.connectPromise = null;
          const msg = evt.reason
            ? `连接被关闭 (${evt.code}): ${evt.reason}`
            : `连接被关闭 (code ${evt.code})，请检查 API Key 是否有效`;
          this.setState('error', msg);
          reject(new Error(msg));
        } else if (this.state !== 'disconnected') {
          this.setState(
            'disconnected',
            evt.reason ? `连接已断开: ${evt.reason}` : '连接已断开'
          );
        }
      };
    });

    return this.connectPromise;
  }

  public disconnect(): void {
    this.stopMicrophone();
    this.stopAudioPlayback();
    this.isResponseInProgress = false;
    this.pendingResponseCreate = false;
    this.setState('disconnected', '已断开连接');
    if (this.ws) {
      try {
        this.ws.close(1000, 'user disconnect');
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.connectPromise = null;
  }

  private sendEvent(payload: Record<string, unknown>): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return;
    }
    this.ws.send(
      JSON.stringify({
        event_id: makeEventId(),
        ...payload,
      })
    );
  }

  public sendSessionUpdate(): void {
    this.sendEvent({
      type: 'session.update',
      session: {
        modalities: this.settings.enableAudioReply ? ['text', 'audio'] : ['text'],
        instructions: buildLayoutSystemPrompt(),
        voice: this.settings.voice,
        input_audio_format: 'pcm16',
        output_audio_format: 'pcm16',
        turn_detection: {
          type: 'server_vad',
          threshold: 0.5,
          silence_duration_ms: 600,
        },
        tools: LAYOUT_TOOLS,
        tool_choice: 'auto',
      },
    });
  }

  private requestResponseCreate(): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return;
    }
    if (this.isResponseInProgress) {
      this.pendingResponseCreate = true;
      return;
    }
    this.isResponseInProgress = true;
    this.pendingResponseCreate = false;
    this.sendEvent({
      type: 'response.create',
      response: {
        modalities: this.settings.enableAudioReply ? ['text', 'audio'] : ['text'],
      },
    });
  }

  public async sendTextMessage(text: string): Promise<void> {
    const trimmed = text.trim();
    if (!trimmed) return;

    await this.connect();
    // Refresh instructions with latest van dimensions before responding
    this.sendSessionUpdate();

    if (this.isResponseInProgress) {
      this.stopAudioPlayback();
      this.sendEvent({ type: 'response.cancel' });
    }

    this.sendEvent({
      type: 'conversation.item.create',
      item: {
        type: 'message',
        role: 'user',
        content: [
          {
            type: 'input_text',
            text: trimmed,
          },
        ],
      },
    });

    this.requestResponseCreate();
  }

  public async startMicrophone(): Promise<void> {
    if (this.isMicActive) return;

    await this.connect();
    this.sendSessionUpdate();

    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('当前浏览器不支持麦克风采集（需要在 localhost 或 HTTPS 环境下访问）');
    }

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    const source = ctx.createMediaStreamSource(stream);
    const processor = ctx.createScriptProcessor(4096, 1, 1);

    processor.onaudioprocess = (event) => {
      if (!this.isMicActive || !this.ws || this.ws.readyState !== WebSocket.OPEN) {
        return;
      }
      const input = event.inputBuffer.getChannelData(0);

      // Compute RMS volume for UI meter
      let sumSq = 0;
      for (let i = 0; i < input.length; i++) {
        sumSq += input[i] * input[i];
      }
      const rms = Math.sqrt(sumSq / input.length);
      this.callbacks.onMicLevel?.(Math.min(1, rms * 5));

      const pcm16 = downsampleBuffer(input, ctx.sampleRate, INPUT_SAMPLE_RATE);
      const base64 = int16ToBase64(pcm16);

      this.sendEvent({
        type: 'input_audio_buffer.append',
        audio: base64,
      });
    };

    source.connect(processor);
    processor.connect(ctx.destination);

    this.micStream = stream;
    this.micContext = ctx;
    this.micSource = source;
    this.micProcessor = processor;
    this.isMicActive = true;
  }

  public stopMicrophone(): void {
    this.isMicActive = false;
    this.callbacks.onMicLevel?.(0);
    this.callbacks.onUserSpeechState?.(false);

    if (this.micProcessor) {
      this.micProcessor.onaudioprocess = null;
      try {
        this.micProcessor.disconnect();
      } catch {
        // ignore
      }
      this.micProcessor = null;
    }
    if (this.micSource) {
      try {
        this.micSource.disconnect();
      } catch {
        // ignore
      }
      this.micSource = null;
    }
    if (this.micStream) {
      for (const track of this.micStream.getTracks()) {
        track.stop();
      }
      this.micStream = null;
    }
    if (this.micContext) {
      this.micContext.close().catch(() => {});
      this.micContext = null;
    }
  }

  private ensurePlayContext(): AudioContext {
    if (!this.playContext || this.playContext.state === 'closed') {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.playContext = new AudioCtx({ sampleRate: OUTPUT_SAMPLE_RATE });
      this.nextPlayTime = 0;
    }
    if (this.playContext.state === 'suspended') {
      this.playContext.resume().catch(() => {});
    }
    return this.playContext;
  }

  private enqueueAudioDelta(base64: string): void {
    if (!this.settings.enableAudioReply) return;
    try {
      const floats = base64ToFloat32Pcm16(base64);
      if (floats.length === 0) return;

      const ctx = this.ensurePlayContext();
      const buffer = ctx.createBuffer(1, floats.length, OUTPUT_SAMPLE_RATE);
      buffer.getChannelData(0).set(floats);

      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);

      const startAt = Math.max(ctx.currentTime + 0.02, this.nextPlayTime);
      this.nextPlayTime = startAt + buffer.duration;

      this.activeSources.add(source);
      this.callbacks.onAssistantSpeakingState?.(true);

      source.onended = () => {
        this.activeSources.delete(source);
        if (this.activeSources.size === 0) {
          this.callbacks.onAssistantSpeakingState?.(false);
        }
      };

      source.start(startAt);
    } catch {
      // ignore malformed audio chunk
    }
  }

  public stopAudioPlayback(): void {
    for (const src of this.activeSources) {
      try {
        src.stop();
      } catch {
        // ignore
      }
    }
    this.activeSources.clear();
    this.nextPlayTime = 0;
    this.callbacks.onAssistantSpeakingState?.(false);
  }

  private handleServerEvent(raw: string): void {
    let event: Record<string, unknown>;
    try {
      event = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return;
    }

    const type = String(event.type ?? '');

    switch (type) {
      case 'response.created': {
        this.isResponseInProgress = true;
        break;
      }

      case 'input_audio_buffer.speech_started': {
        // Barge-in: stop assistant playback when user starts speaking
        this.stopAudioPlayback();
        this.callbacks.onUserSpeechState?.(true);
        break;
      }

      case 'input_audio_buffer.speech_stopped': {
        this.callbacks.onUserSpeechState?.(false);
        break;
      }

      case 'conversation.item.input_audio_transcription.completed': {
        const transcript = typeof event.transcript === 'string' ? event.transcript.trim() : '';
        if (transcript) {
          this.callbacks.onUserTranscript?.(transcript);
        }
        break;
      }

      case 'response.text.delta':
      case 'response.audio_transcript.delta': {
        const delta = typeof event.delta === 'string' ? event.delta : '';
        const responseId =
          typeof event.response_id === 'string'
            ? event.response_id
            : typeof event.item_id === 'string'
            ? event.item_id
            : 'default';
        if (delta) {
          this.callbacks.onAssistantDelta?.(responseId, delta);
        }
        break;
      }

      case 'response.audio.delta': {
        const delta = typeof event.delta === 'string' ? event.delta : '';
        if (delta) {
          this.enqueueAudioDelta(delta);
        }
        break;
      }

      case 'response.function_call_arguments.done': {
        const callId = String(event.call_id ?? makeEventId());
        const name = String(event.name ?? '');
        const argStr = typeof event.arguments === 'string' ? event.arguments : '{}';
        this.executeAndReplyToolCall(callId, name, argStr);
        break;
      }

      case 'response.output_item.done': {
        const item = event.item as Record<string, unknown> | undefined;
        if (item && item.type === 'function_call') {
          const callId = String(item.call_id ?? makeEventId());
          const name = String(item.name ?? '');
          const argStr = typeof item.arguments === 'string' ? item.arguments : '{}';
          this.executeAndReplyToolCall(callId, name, argStr);
        }
        break;
      }

      case 'response.done': {
        const resp = event.response as Record<string, unknown> | undefined;
        const responseId = typeof resp?.id === 'string' ? resp.id : 'default';
        this.isResponseInProgress = false;
        if (this.pendingResponseCreate) {
          this.pendingResponseCreate = false;
          this.requestResponseCreate();
        } else {
          this.callbacks.onAssistantDone?.(responseId);
        }
        break;
      }

      case 'error': {
        const errObj = event.error as Record<string, unknown> | undefined;
        const message =
          typeof errObj?.message === 'string'
            ? errObj.message
            : typeof event.message === 'string'
            ? event.message
            : '模型服务返回错误';
        if (message.includes('another response is in progress')) {
          this.isResponseInProgress = true;
          this.pendingResponseCreate = true;
          break;
        }
        this.isResponseInProgress = false;
        this.pendingResponseCreate = false;
        this.callbacks.onError?.(message);
        break;
      }

      default:
        break;
    }
  }

  private executeAndReplyToolCall(callId: string, name: string, argStr: string): void {
    if (!name || this.handledCallIds.has(callId)) return;
    this.handledCallIds.add(callId);

    let parsedArgs: Record<string, unknown> = {};
    try {
      const parsed = JSON.parse(argStr || '{}');
      if (parsed && typeof parsed === 'object') {
        parsedArgs = parsed as Record<string, unknown>;
      }
    } catch {
      parsedArgs = {};
    }

    const result = executeLayoutTool(name, parsedArgs);
    this.callbacks.onToolCall?.({
      callId,
      name,
      args: parsedArgs,
      result,
    });

    this.sendEvent({
      type: 'conversation.item.create',
      item: {
        type: 'function_call_output',
        call_id: callId,
        output: JSON.stringify(result),
      },
    });

    this.requestResponseCreate();
  }
}

export interface QwenRealtimeSettings {
  apiKey: string;
  model: string;
  endpoint: string;
  workspace: string;
  voice: string;
  enableAudioReply: boolean;
}

export const QWEN_API_KEY_STORAGE_KEY = 'vancraft_qwen_api_key';
export const QWEN_SETTINGS_STORAGE_KEY = 'vancraft_qwen_realtime_settings';

export const DEFAULT_QWEN_MODEL = 'qwen-audio-3.1-realtime-plus';
export const DEFAULT_QWEN_ENDPOINT = 'wss://dashscope.aliyuncs.com/api-ws/v1/realtime';
export const DEFAULT_QWEN_VOICE = 'longanqian_v3.1';

export const QWEN_MODEL_PRESETS = [
  {
    id: 'qwen-audio-3.1-realtime-plus',
    label: 'Qwen-Audio-3.1-Realtime-Plus（推荐，强推理/工具调用）',
  },
  {
    id: 'qwen-audio-3.1-realtime-flash',
    label: 'Qwen-Audio-3.1-Realtime-Flash（超低延迟）',
  },
  {
    id: 'qwen-audio-3.1-realtime',
    label: 'Qwen-Audio-3.1-Realtime（标准版）',
  },
] as const;

export const QWEN_ENDPOINT_PRESETS = [
  {
    id: 'cn-beijing',
    label: '华北2（北京）标准节点',
    url: 'wss://dashscope.aliyuncs.com/api-ws/v1/realtime',
  },
  {
    id: 'ap-southeast-1',
    label: '新加坡（国际）节点',
    url: 'wss://dashscope-intl.aliyuncs.com/api-ws/v1/realtime',
  },
] as const;

export const QWEN_VOICE_PRESETS = [
  { id: 'longanqian_v3.1', label: '龙安谦 (longanqian_v3.1)' },
  { id: 'Cherry', label: 'Cherry' },
  { id: 'Serena', label: 'Serena' },
  { id: 'Ethan', label: 'Ethan' },
  { id: 'Chelsie', label: 'Chelsie' },
] as const;

export function getStoredApiKey(): string {
  try {
    const direct = localStorage.getItem(QWEN_API_KEY_STORAGE_KEY)?.trim();
    if (direct) return direct;

    const raw = localStorage.getItem(QWEN_SETTINGS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<QwenRealtimeSettings>;
      if (parsed.apiKey?.trim()) return parsed.apiKey.trim();
    }
  } catch {
    // ignore storage errors
  }
  return '';
}

export function hasStoredApiKey(): boolean {
  return getStoredApiKey().length > 0;
}

export function loadQwenSettings(): QwenRealtimeSettings {
  const apiKey = getStoredApiKey();
  const defaults: QwenRealtimeSettings = {
    apiKey,
    model: DEFAULT_QWEN_MODEL,
    endpoint: DEFAULT_QWEN_ENDPOINT,
    workspace: '',
    voice: DEFAULT_QWEN_VOICE,
    enableAudioReply: true,
  };

  try {
    const raw = localStorage.getItem(QWEN_SETTINGS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<QwenRealtimeSettings>;
    return {
      apiKey: apiKey || parsed.apiKey?.trim() || '',
      model: parsed.model?.trim() || DEFAULT_QWEN_MODEL,
      endpoint: parsed.endpoint?.trim() || DEFAULT_QWEN_ENDPOINT,
      workspace: parsed.workspace?.trim() || '',
      voice: parsed.voice?.trim() || DEFAULT_QWEN_VOICE,
      enableAudioReply:
        typeof parsed.enableAudioReply === 'boolean' ? parsed.enableAudioReply : true,
    };
  } catch {
    return defaults;
  }
}

export function saveQwenSettings(settings: QwenRealtimeSettings): void {
  const cleaned: QwenRealtimeSettings = {
    apiKey: settings.apiKey.trim(),
    model: settings.model.trim() || DEFAULT_QWEN_MODEL,
    endpoint: settings.endpoint.trim() || DEFAULT_QWEN_ENDPOINT,
    workspace: settings.workspace.trim(),
    voice: settings.voice.trim() || DEFAULT_QWEN_VOICE,
    enableAudioReply: settings.enableAudioReply,
  };

  try {
    if (cleaned.apiKey) {
      localStorage.setItem(QWEN_API_KEY_STORAGE_KEY, cleaned.apiKey);
    } else {
      localStorage.removeItem(QWEN_API_KEY_STORAGE_KEY);
    }
    localStorage.setItem(QWEN_SETTINGS_STORAGE_KEY, JSON.stringify(cleaned));
  } catch {
    // ignore storage errors
  }
}

export function clearStoredApiKey(): void {
  try {
    localStorage.removeItem(QWEN_API_KEY_STORAGE_KEY);
    const current = loadQwenSettings();
    current.apiKey = '';
    localStorage.setItem(QWEN_SETTINGS_STORAGE_KEY, JSON.stringify(current));
  } catch {
    // ignore storage errors
  }
}

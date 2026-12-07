import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  GripVertical,
  KeyRound,
  Loader2,
  Mic,
  MicOff,
  Plug,
  Send,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
  Wrench,
  X,
  XCircle,
} from 'lucide-react';
import {
  ConnectionState,
  QwenRealtimeClient,
  ToolCallLog,
} from '../../services/qwenRealtimeClient';
import {
  hasStoredApiKey,
  loadQwenSettings,
  QwenRealtimeSettings,
  saveQwenSettings,
} from '../../services/qwenSettings';
import { useDesignStore } from '../../store/useDesignStore';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system' | 'tool';
  text: string;
  responseId?: string;
  toolLog?: ToolCallLog;
  source?: 'text' | 'voice';
}

interface AiLayoutAssistantProps {
  open: boolean;
  settingsVersion: number;
  onClose: () => void;
  onRequireApiKey: (reason: string) => void;
}

const QUICK_PROMPTS = [
  '查看当前布局并总结构件',
  '在车尾左侧贴地添加一块 1200×18×600 的床板',
  '把当前选中的构件向右移动 100 毫米',
  '切换到俯视图',
];

export const AiLayoutAssistant: React.FC<AiLayoutAssistantProps> = ({
  open,
  settingsVersion,
  onClose,
  onRequireApiKey,
}) => {
  const showToast = useDesignStore((s) => s.showToast);

  const [settings, setSettings] = useState<QwenRealtimeSettings>(() => loadQwenSettings());
  const [connState, setConnState] = useState<ConnectionState>('disconnected');
  const [statusDetail, setStatusDetail] = useState<string>('未连接');
  const [micActive, setMicActive] = useState(false);
  const [userSpeaking, setUserSpeaking] = useState(false);
  const [assistantSpeaking, setAssistantSpeaking] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [inputText, setInputText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'system',
      text: '已就绪：可输入文字或点击麦克风，通过千问 Qwen-Audio-3.1-Realtime 直接操作房车3D布局。',
    },
  ]);

  const clientRef = useRef<QwenRealtimeClient | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const [panelPos, setPanelPos] = useState<{ x: number; y: number } | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  // Keep dragged panel within viewport on window resize
  useEffect(() => {
    const onResize = () => {
      setPanelPos((prev) => {
        if (!prev || !panelRef.current) return prev;
        const rect = panelRef.current.getBoundingClientRect();
        const maxX = Math.max(8, window.innerWidth - rect.width - 8);
        const maxY = Math.max(8, window.innerHeight - rect.height - 8);
        return {
          x: Math.min(Math.max(8, prev.x), maxX),
          y: Math.min(Math.max(8, prev.y), maxY),
        };
      });
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const handleHeaderPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('button')) return;
    const panel = panelRef.current;
    if (!panel) return;

    e.preventDefault();
    const rect = panel.getBoundingClientRect();
    const offsetX = e.clientX - rect.left;
    const offsetY = e.clientY - rect.top;
    const panelW = rect.width;
    const panelH = rect.height;

    setIsDragging(true);
    setPanelPos({ x: rect.left, y: rect.top });

    const onPointerMove = (ev: PointerEvent) => {
      const maxX = Math.max(8, window.innerWidth - panelW - 8);
      const maxY = Math.max(8, window.innerHeight - panelH - 8);
      const nextX = Math.min(Math.max(8, ev.clientX - offsetX), maxX);
      const nextY = Math.min(Math.max(8, ev.clientY - offsetY), maxY);
      setPanelPos({ x: nextX, y: nextY });
    };

    const onPointerUp = () => {
      setIsDragging(false);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
  };

  // Auto-scroll chat
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Reload settings when updated via modal
  useEffect(() => {
    const latest = loadQwenSettings();
    setSettings(latest);
    if (clientRef.current) {
      clientRef.current.updateSettings(latest);
    }
  }, [settingsVersion]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      clientRef.current?.disconnect();
      clientRef.current = null;
    };
  }, []);

  // Stop mic when panel is closed
  useEffect(() => {
    if (!open && clientRef.current?.getIsMicActive()) {
      clientRef.current.stopMicrophone();
      setMicActive(false);
    }
  }, [open]);

  const ensureClient = (): QwenRealtimeClient | null => {
    if (!hasStoredApiKey()) {
      showToast('请先添加千问 API Key 再使用 AI 布局助手', 'warn');
      onRequireApiKey('检测到 localStorage 中未配置千问 API Key，请先添加后再启动。');
      return null;
    }

    const latest = loadQwenSettings();
    setSettings(latest);

    if (!clientRef.current) {
      clientRef.current = new QwenRealtimeClient(latest, {
        onConnectionChange: (state, detail) => {
          setConnState(state);
          setStatusDetail(detail ?? state);
          if (state === 'disconnected' || state === 'error') {
            setMicActive(false);
            setUserSpeaking(false);
            setAssistantSpeaking(false);
          }
        },
        onUserTranscript: (text) => {
          setMessages((prev) => [
            ...prev,
            {
              id: `u_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              role: 'user',
              text,
              source: 'voice',
            },
          ]);
        },
        onAssistantDelta: (responseId, delta) => {
          setMessages((prev) => {
            const last = prev[prev.length - 1];
            if (last && last.role === 'assistant' && last.responseId === responseId) {
              return [
                ...prev.slice(0, -1),
                { ...last, text: last.text + delta },
              ];
            }
            return [
              ...prev,
              {
                id: `a_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                role: 'assistant',
                responseId,
                text: delta,
              },
            ];
          });
        },
        onAssistantDone: () => {
          setIsSending(false);
        },
        onToolCall: (log) => {
          setMessages((prev) => [
            ...prev,
            {
              id: `t_${log.callId}`,
              role: 'tool',
              text: log.result.summary,
              toolLog: log,
            },
          ]);
        },
        onUserSpeechState: (speaking) => setUserSpeaking(speaking),
        onAssistantSpeakingState: (speaking) => setAssistantSpeaking(speaking),
        onMicLevel: (level) => setMicLevel(level),
        onError: (msg) => {
          setIsSending(false);
          showToast(msg, 'warn');
          setMessages((prev) => [
            ...prev,
            {
              id: `err_${Date.now()}`,
              role: 'system',
              text: `错误：${msg}`,
            },
          ]);
        },
      });
    } else {
      clientRef.current.updateSettings(latest);
    }

    return clientRef.current;
  };

  const handleToggleConnection = async () => {
    if (connState === 'connected' || connState === 'connecting') {
      clientRef.current?.disconnect();
      setMicActive(false);
      return;
    }

    const client = ensureClient();
    if (!client) return;

    try {
      await client.connect();
      showToast('已连接到千问 Qwen-Audio-3.1-Realtime', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '连接失败';
      showToast(msg, 'warn');
    }
  };

  const handleToggleMic = async () => {
    if (micActive) {
      clientRef.current?.stopMicrophone();
      setMicActive(false);
      return;
    }

    const client = ensureClient();
    if (!client) return;

    try {
      await client.startMicrophone();
      setMicActive(true);
      showToast('实时语音已开启，请直接说出布局指令', 'info');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '无法开启麦克风';
      showToast(msg, 'warn');
      setMicActive(false);
    }
  };

  const handleSendText = async (overrideText?: string) => {
    const text = (overrideText ?? inputText).trim();
    if (!text) return;

    const client = ensureClient();
    if (!client) return;

    if (!overrideText) setInputText('');
    setIsSending(true);
    setMessages((prev) => [
      ...prev,
      {
        id: `u_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        role: 'user',
        text,
        source: 'text',
      },
    ]);

    try {
      await client.sendTextMessage(text);
    } catch (err) {
      setIsSending(false);
      const msg = err instanceof Error ? err.message : '发送指令失败';
      showToast(msg, 'warn');
      setMessages((prev) => [
        ...prev,
        {
          id: `err_${Date.now()}`,
          role: 'system',
          text: `发送失败：${msg}`,
        },
      ]);
    }
  };

  const handleToggleAudioReply = () => {
    const next: QwenRealtimeSettings = {
      ...settings,
      enableAudioReply: !settings.enableAudioReply,
    };
    setSettings(next);
    saveQwenSettings(next);
    if (!next.enableAudioReply) {
      clientRef.current?.stopAudioPlayback();
    }
    clientRef.current?.updateSettings(next);
  };

  const handleClearMessages = () => {
    setMessages([
      {
        id: `welcome_${Date.now()}`,
        role: 'system',
        text: '对话已清空，请输入文字或开启语音操作布局。',
      },
    ]);
  };

  if (!open) return null;

  const statusDotClass =
    connState === 'connected'
      ? 'bg-emerald-400'
      : connState === 'connecting'
      ? 'bg-amber-400 animate-pulse'
      : connState === 'error'
      ? 'bg-rose-500'
      : 'bg-slate-500';

  return (
    <aside
      ref={panelRef}
      style={panelPos ? { left: panelPos.x, top: panelPos.y } : undefined}
      className={`pointer-events-auto fixed z-40 ${
        panelPos ? '' : 'right-4 bottom-4'
      } w-[370px] max-w-[calc(100vw-1rem)] h-[480px] max-h-[calc(100vh-1rem)] flex flex-col rounded-xl bg-slate-900/95 backdrop-blur-md border ${
        isDragging ? 'border-sky-500/80 shadow-sky-950/50' : 'border-slate-700/80'
      } shadow-2xl overflow-hidden`}
    >
      {/* Header (draggable handle) */}
      <div
        onPointerDown={handleHeaderPointerDown}
        className={`flex items-center justify-between px-2.5 py-2.5 border-b border-slate-800 bg-slate-950/70 shrink-0 select-none ${
          isDragging ? 'cursor-grabbing' : 'cursor-grab'
        }`}
        title="按住标题栏可拖动窗口位置"
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <GripVertical className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          <div className="w-6 h-6 rounded-md bg-gradient-to-br from-sky-500 to-indigo-500 flex items-center justify-center text-white shrink-0">
            <Sparkles className="w-3.5 h-3.5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-semibold text-slate-100 truncate">
                AI 语音/文字布局助手
              </span>
              <span className={`w-2 h-2 rounded-full shrink-0 ${statusDotClass}`} />
            </div>
            <div className="text-[10px] text-slate-400 truncate" title={statusDetail}>
              {settings.model} · {statusDetail}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={handleToggleAudioReply}
            className={`p-1.5 rounded-md transition ${
              settings.enableAudioReply
                ? 'text-sky-300 hover:bg-slate-800'
                : 'text-slate-500 hover:bg-slate-800'
            }`}
            title={settings.enableAudioReply ? '关闭语音播报' : '开启语音播报'}
          >
            {settings.enableAudioReply ? (
              <Volume2 className="w-3.5 h-3.5" />
            ) : (
              <VolumeX className="w-3.5 h-3.5" />
            )}
          </button>
          <button
            onClick={handleToggleConnection}
            className={`p-1.5 rounded-md transition ${
              connState === 'connected'
                ? 'text-emerald-400 hover:bg-slate-800'
                : 'text-slate-400 hover:text-white hover:bg-slate-800'
            }`}
            title={connState === 'connected' ? '断开实时连接' : '连接千问实时服务'}
          >
            <Plug className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => onRequireApiKey('')}
            className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 transition"
            title="配置 API Key 与模型设置"
          >
            <KeyRound className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={handleClearMessages}
            className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 transition"
            title="清空对话记录"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={onClose}
            className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 transition"
            title="收起助手"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Voice status bar */}
      {(micActive || assistantSpeaking) && (
        <div className="px-3 py-1.5 bg-sky-950/60 border-b border-sky-500/30 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 text-[11px] text-sky-200">
            <span
              className={`w-2 h-2 rounded-full ${
                userSpeaking
                  ? 'bg-emerald-400 animate-ping'
                  : assistantSpeaking
                  ? 'bg-indigo-400 animate-pulse'
                  : 'bg-sky-400'
              }`}
            />
            <span>
              {userSpeaking
                ? '正在聆听您的语音指令...'
                : assistantSpeaking
                ? '千问正在语音回复...'
                : '麦克风已开启，请直接说话'}
            </span>
          </div>
          {micActive && (
            <div className="w-16 h-1.5 rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-emerald-400 transition-all duration-75"
                style={{ width: `${Math.round(micLevel * 100)}%` }}
              />
            </div>
          )}
        </div>
      )}

      {/* Message list */}
      <div className="flex-1 overflow-y-auto px-3 py-2.5 space-y-2.5 text-xs">
        {messages.map((msg) => {
          if (msg.role === 'system') {
            return (
              <div
                key={msg.id}
                className="text-[11px] text-slate-400 bg-slate-950/60 border border-slate-800/80 rounded-lg px-2.5 py-2 leading-relaxed"
              >
                {msg.text}
              </div>
            );
          }

          if (msg.role === 'tool' && msg.toolLog) {
            const ok = msg.toolLog.result.ok;
            return (
              <div
                key={msg.id}
                className={`flex items-start gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] border ${
                  ok
                    ? 'bg-emerald-950/40 border-emerald-500/30 text-emerald-200'
                    : 'bg-rose-950/40 border-rose-500/30 text-rose-200'
                }`}
              >
                {ok ? (
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5 text-emerald-400" />
                ) : (
                  <XCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-rose-400" />
                )}
                <div className="min-w-0">
                  <div className="flex items-center gap-1 font-medium">
                    <Wrench className="w-3 h-3 opacity-70" />
                    <span>{msg.text}</span>
                  </div>
                  {!ok && msg.toolLog.result.error && (
                    <div className="text-[10px] opacity-80 mt-0.5">
                      {msg.toolLog.result.error}
                    </div>
                  )}
                </div>
              </div>
            );
          }

          const isUser = msg.role === 'user';
          return (
            <div
              key={msg.id}
              className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[85%] rounded-xl px-3 py-2 leading-relaxed whitespace-pre-wrap break-words ${
                  isUser
                    ? 'bg-sky-600 text-white rounded-br-sm'
                    : 'bg-slate-800/90 text-slate-100 border border-slate-700/70 rounded-bl-sm'
                }`}
              >
                {isUser && msg.source === 'voice' && (
                  <span className="inline-flex items-center gap-0.5 text-[10px] text-sky-200 mr-1 align-middle">
                    <Mic className="w-2.5 h-2.5" />
                  </span>
                )}
                {msg.text}
              </div>
            </div>
          );
        })}
        <div ref={messagesEndRef} />
      </div>

      {/* Quick prompt chips */}
      {messages.length <= 2 && (
        <div className="px-3 pb-2 flex flex-wrap gap-1.5 shrink-0">
          {QUICK_PROMPTS.map((q) => (
            <button
              key={q}
              onClick={() => handleSendText(q)}
              className="text-[10px] px-2 py-1 rounded-full bg-slate-800/80 hover:bg-slate-700 text-slate-300 border border-slate-700/80 transition truncate max-w-full"
            >
              {q}
            </button>
          ))}
        </div>
      )}

      {/* Input & Voice controls */}
      <div className="p-2.5 border-t border-slate-800 bg-slate-950/80 shrink-0">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleToggleMic}
            className={`p-2 rounded-lg border transition shrink-0 ${
              micActive
                ? 'bg-rose-600 hover:bg-rose-500 border-rose-400 text-white shadow-lg shadow-rose-600/30'
                : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200'
            }`}
            title={micActive ? '关闭实时语音' : '开启实时语音操作布局'}
          >
            {micActive ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          </button>

          <input
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSendText();
              }
            }}
            placeholder="输入布局指令，如：把卫生间左移200mm..."
            className="flex-1 min-w-0 rounded-lg bg-slate-900 border border-slate-700 focus:border-sky-500 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 outline-none transition"
          />

          <button
            type="button"
            onClick={() => handleSendText()}
            disabled={!inputText.trim() || isSending}
            className="p-2 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-40 disabled:pointer-events-none text-white transition shrink-0"
            title="发送文字指令"
          >
            {isSending ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Send className="w-4 h-4" />
            )}
          </button>
        </div>
      </div>
    </aside>
  );
};

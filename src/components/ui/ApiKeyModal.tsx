import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  KeyRound,
  Trash2,
  X,
} from 'lucide-react';
import {
  clearStoredApiKey,
  loadQwenSettings,
  QWEN_ENDPOINT_PRESETS,
  QWEN_MODEL_PRESETS,
  QWEN_VOICE_PRESETS,
  QwenRealtimeSettings,
  saveQwenSettings,
} from '../../services/qwenSettings';

interface ApiKeyModalProps {
  open: boolean;
  reason?: string;
  onClose: () => void;
  onSaved: (settings: QwenRealtimeSettings) => void;
}

export const ApiKeyModal: React.FC<ApiKeyModalProps> = ({
  open,
  reason,
  onClose,
  onSaved,
}) => {
  const [settings, setSettings] = useState<QwenRealtimeSettings>(() => loadQwenSettings());
  const [showKey, setShowKey] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setSettings(loadQwenSettings());
      setError('');
    }
  }, [open]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedKey = settings.apiKey.trim();
    if (!trimmedKey) {
      setError('请输入阿里云百炼（DashScope）API Key 后再启动');
      return;
    }
    const next: QwenRealtimeSettings = {
      ...settings,
      apiKey: trimmedKey,
    };
    saveQwenSettings(next);
    onSaved(next);
  };

  const handleClearKey = () => {
    clearStoredApiKey();
    setSettings((prev) => ({ ...prev, apiKey: '' }));
    setError('');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4">
      <div className="w-full max-w-md rounded-xl bg-slate-900 border border-slate-700/80 shadow-2xl overflow-hidden text-slate-100">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800 bg-slate-900/90">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400">
              <KeyRound className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                配置千问 API Key
              </h2>
              <p className="text-[11px] text-slate-400">
                Qwen-Audio-3.1-Realtime 本地实时调用
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 transition"
            title="关闭"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-4">
          {reason && (
            <div className="flex items-start gap-2 rounded-lg bg-amber-500/10 border border-amber-500/30 px-3 py-2 text-xs text-amber-200">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
              <span>{reason}</span>
            </div>
          )}

          {/* API Key */}
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-300">
              DashScope API Key <span className="text-rose-400">*</span>
            </label>
            <div className="relative flex items-center">
              <input
                type={showKey ? 'text' : 'password'}
                value={settings.apiKey}
                onChange={(e) => {
                  setSettings((prev) => ({ ...prev, apiKey: e.target.value }));
                  if (error) setError('');
                }}
                placeholder="sk-xxxxxxxxxxxxxxxxxxxxxxxx"
                autoFocus
                className="w-full rounded-lg bg-slate-950 border border-slate-700 focus:border-sky-500 px-3 py-2 pr-9 text-xs font-mono text-slate-100 placeholder:text-slate-600 outline-none transition"
              />
              <button
                type="button"
                onClick={() => setShowKey((v) => !v)}
                className="absolute right-2.5 text-slate-400 hover:text-slate-200"
                title={showKey ? '隐藏' : '显示'}
              >
                {showKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>
            <p className="text-[11px] text-slate-500">
              仅保存在当前浏览器 <code className="text-slate-400">localStorage</code> 中，通过本地服务转发至阿里云百炼。
            </p>
            {error && <p className="text-xs text-rose-400">{error}</p>}
          </div>

          {/* Model selection */}
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-300">
              千问实时模型
            </label>
            <select
              value={
                QWEN_MODEL_PRESETS.some((p) => p.id === settings.model)
                  ? settings.model
                  : '__custom__'
              }
              onChange={(e) => {
                if (e.target.value !== '__custom__') {
                  setSettings((prev) => ({ ...prev, model: e.target.value }));
                }
              }}
              className="w-full rounded-lg bg-slate-950 border border-slate-700 focus:border-sky-500 px-3 py-2 text-xs text-slate-100 outline-none"
            >
              {QWEN_MODEL_PRESETS.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.label}
                </option>
              ))}
              {!QWEN_MODEL_PRESETS.some((p) => p.id === settings.model) && (
                <option value="__custom__">自定义: {settings.model}</option>
              )}
            </select>
          </div>

          {/* Voice reply toggle */}
          <div className="flex items-center justify-between rounded-lg bg-slate-950/60 border border-slate-800 px-3 py-2">
            <div>
              <div className="text-xs font-medium text-slate-200">语音播报回复</div>
              <div className="text-[11px] text-slate-500">
                开启后助手执行布局操作的同时会语音播报结果
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                setSettings((prev) => ({
                  ...prev,
                  enableAudioReply: !prev.enableAudioReply,
                }))
              }
              className={`w-9 h-5 rounded-full transition relative ${
                settings.enableAudioReply ? 'bg-sky-600' : 'bg-slate-700'
              }`}
            >
              <span
                className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all ${
                  settings.enableAudioReply ? 'left-4.5' : 'left-0.5'
                }`}
              />
            </button>
          </div>

          {/* Advanced collapsible */}
          <div className="border border-slate-800 rounded-lg overflow-hidden">
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="w-full flex items-center justify-between px-3 py-2 text-xs text-slate-400 hover:text-slate-200 bg-slate-950/40"
            >
              <span>高级配置（节点、模型名、音色、Workspace）</span>
              {showAdvanced ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" />
              )}
            </button>

            {showAdvanced && (
              <div className="p-3 space-y-3 bg-slate-950/30 border-t border-slate-800">
                <div className="space-y-1">
                  <label className="block text-[11px] text-slate-400">
                    自定义模型标识
                  </label>
                  <input
                    type="text"
                    value={settings.model}
                    onChange={(e) =>
                      setSettings((prev) => ({ ...prev, model: e.target.value }))
                    }
                    className="w-full rounded bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs font-mono text-slate-200 outline-none focus:border-sky-500"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-[11px] text-slate-400">
                    WebSocket 节点地址
                  </label>
                  <div className="flex gap-1.5 mb-1">
                    {QWEN_ENDPOINT_PRESETS.map((ep) => (
                      <button
                        key={ep.id}
                        type="button"
                        onClick={() =>
                          setSettings((prev) => ({ ...prev, endpoint: ep.url }))
                        }
                        className={`px-2 py-0.5 rounded text-[10px] border transition ${
                          settings.endpoint === ep.url
                            ? 'bg-sky-500/20 border-sky-500/50 text-sky-300'
                            : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {ep.label}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    value={settings.endpoint}
                    onChange={(e) =>
                      setSettings((prev) => ({ ...prev, endpoint: e.target.value }))
                    }
                    className="w-full rounded bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs font-mono text-slate-200 outline-none focus:border-sky-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <label className="block text-[11px] text-slate-400">
                      Workspace ID（可选）
                    </label>
                    <input
                      type="text"
                      value={settings.workspace}
                      onChange={(e) =>
                        setSettings((prev) => ({ ...prev, workspace: e.target.value }))
                      }
                      placeholder="留空使用默认空间"
                      className="w-full rounded bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs font-mono text-slate-200 placeholder:text-slate-600 outline-none focus:border-sky-500"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[11px] text-slate-400">音色</label>
                    <select
                      value={settings.voice}
                      onChange={(e) =>
                        setSettings((prev) => ({ ...prev, voice: e.target.value }))
                      }
                      className="w-full rounded bg-slate-950 border border-slate-700 px-2 py-1.5 text-xs text-slate-200 outline-none focus:border-sky-500"
                    >
                      {QWEN_VOICE_PRESETS.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Actions */}
          <div className="flex items-center justify-between pt-1">
            <button
              type="button"
              onClick={handleClearKey}
              disabled={!settings.apiKey}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs text-rose-400 hover:bg-rose-500/10 disabled:opacity-30 disabled:pointer-events-none transition"
            >
              <Trash2 className="w-3.5 h-3.5" />
              清除 Key
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1.5 rounded-lg text-xs text-slate-300 hover:bg-slate-800 transition"
              >
                取消
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg text-xs font-medium bg-sky-600 hover:bg-sky-500 text-white shadow transition"
              >
                保存并启用
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};

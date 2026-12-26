import React, { useRef } from 'react';
import {
  Box,
  Download,
  Eye,
  EyeOff,
  FilePlus2,
  FolderOpen,
  Layers,
  MessageSquareText,
  PanelLeft,
  Play,
  Redo2,
  RotateCcw,
  Sparkles,
  Tag,
  Undo2,
  Wrench,
} from 'lucide-react';
import { useDesignStore } from '../../store/useDesignStore';
import { AppMode, ProjectData } from '../../types/design';

interface TopBarProps {
  aiOpen: boolean;
  onToggleAi: () => void;
  isMobileAssembly?: boolean;
  mobileLeftOpen?: boolean;
  onToggleMobileLeft?: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  aiOpen,
  onToggleAi,
  isMobileAssembly = false,
  mobileLeftOpen = false,
  onToggleMobileLeft,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const project = useDesignStore((s) => s.project);
  const mode = useDesignStore((s) => s.mode);
  const pastCount = useDesignStore((s) => s.past.length);
  const futureCount = useDesignStore((s) => s.future.length);
  const showFasteners = useDesignStore((s) => s.showFasteners);
  const showHinges = useDesignStore((s) => s.showHinges);

  const setMode = useDesignStore((s) => s.setMode);
  const setProjectName = useDesignStore((s) => s.setProjectName);
  const updateVanBounds = useDesignStore((s) => s.updateVanBounds);
  const setShowFasteners = useDesignStore((s) => s.setShowFasteners);
  const setShowHinges = useDesignStore((s) => s.setShowHinges);
  const triggerCameraPreset = useDesignStore((s) => s.triggerCameraPreset);
  const undo = useDesignStore((s) => s.undo);
  const redo = useDesignStore((s) => s.redo);
  const loadProject = useDesignStore((s) => s.loadProject);
  const resetToSample = useDesignStore((s) => s.resetToSample);
  const resetAssembly = useDesignStore((s) => s.resetAssembly);
  const createNewEmpty = useDesignStore((s) => s.createNewEmpty);
  const showToast = useDesignStore((s) => s.showToast);

  const handleExport = () => {
    const json = JSON.stringify(project, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const safeName = (project.name || 'van-design').replace(/[\\/:*?"<>|]/g, '_');
    a.download = `${safeName}.van.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`已导出项目文件：${safeName}.van.json`, 'success');
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as ProjectData;
        if (
          !parsed ||
          parsed.schemaVersion !== 1 ||
          !Array.isArray(parsed.parts)
        ) {
          showToast('无效的项目文件格式', 'warn');
          return;
        }
        loadProject(parsed);
      } catch {
        showToast('读取 JSON 项目文件失败', 'warn');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  if (isMobileAssembly) {
    return (
      <header className="h-11 bg-slate-900/95 border-b border-slate-800 px-2.5 flex items-center justify-between gap-2 shrink-0 z-20">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onToggleMobileLeft}
            className={`flex items-center gap-1 px-2 py-1 rounded-md text-xs border transition shrink-0 ${
              mobileLeftOpen
                ? 'bg-sky-600/25 border-sky-400/70 text-sky-200'
                : 'bg-slate-950/80 border-slate-800 text-slate-300 hover:bg-slate-800'
            }`}
            title="展开/收起构件列表"
          >
            <PanelLeft className="w-3.5 h-3.5" />
            <span>构件</span>
          </button>
          <span className="text-xs font-medium text-slate-200 truncate">
            {project.name}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => updateVanBounds({ visible: !project.van.visible })}
            className={`p-1.5 rounded-md border transition ${
              project.van.visible
                ? 'bg-sky-500/15 border-sky-500/40 text-sky-300'
                : 'bg-slate-950/80 border-slate-800 text-slate-500'
            }`}
            title="显示/隐藏车厢参考边界"
            aria-label="显示或隐藏车厢框"
          >
            {project.van.visible ? (
              <Eye className="w-3.5 h-3.5" />
            ) : (
              <EyeOff className="w-3.5 h-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={resetAssembly}
            className="flex items-center gap-1 px-2 py-1 rounded-md bg-amber-600/20 hover:bg-amber-600/35 border border-amber-500/45 text-[11px] text-amber-200 transition"
            title="一键复位装配状态"
          >
            <RotateCcw className="w-3 h-3" />
            <span>复位</span>
          </button>

          <select
            value={mode}
            onChange={(e) => setMode(e.target.value as AppMode)}
            aria-label="切换模式"
            className="bg-slate-950 border border-slate-700 rounded-md px-1.5 py-1 text-[11px] text-amber-200 outline-none focus:border-amber-500"
          >
            <option value="assembly">装配</option>
            <option value="design">搭建</option>
            <option value="annotate">标注</option>
          </select>
        </div>
      </header>
    );
  }

  return (
    <header className="h-12 bg-slate-900/95 border-b border-slate-800 px-3 flex items-center justify-between gap-2 shrink-0 z-20">
      {/* Left: Brand & Project Name */}
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="flex items-center gap-1.5 text-sky-400 font-semibold text-sm shrink-0">
          <Box className="w-4 h-4" />
          <span>VanCraft 3D</span>
        </div>
        <span className="text-slate-700">|</span>
        <input
          type="text"
          value={project.name}
          onChange={(e) => setProjectName(e.target.value)}
          className="bg-transparent hover:bg-slate-800/70 focus:bg-slate-800 border border-transparent focus:border-sky-500/60 rounded px-2 py-0.5 text-xs text-slate-200 outline-none w-44 truncate"
          title="点击修改项目名称"
        />

        {/* File actions */}
        <div className="flex items-center gap-1 ml-1">
          <button
            onClick={createNewEmpty}
            className="flex items-center gap-1 px-2 py-1 rounded text-xs text-slate-300 hover:bg-slate-800 hover:text-white transition"
            title="新建空白项目"
          >
            <FilePlus2 className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">新建</span>
          </button>
          <button
            onClick={resetToSample}
            className="flex items-center gap-1 px-2 py-1 rounded text-xs text-slate-300 hover:bg-slate-800 hover:text-white transition"
            title="加载卡座折叠床与储物柜示例"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">示例</span>
          </button>
          <button
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1 px-2 py-1 rounded text-xs text-slate-300 hover:bg-slate-800 hover:text-white transition"
            title="读取本地 JSON 项目文件"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            <span>读取</span>
          </button>
          <button
            onClick={handleExport}
            className="flex items-center gap-1 px-2 py-1 rounded text-xs text-sky-300 bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/30 transition"
            title="保存并导出本地 JSON 项目文件"
          >
            <Download className="w-3.5 h-3.5" />
            <span>保存</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,.van.json"
            className="hidden"
            onChange={handleImportFile}
          />
        </div>
      </div>

      {/* Center: Core Mode Switch */}
      <div className="flex items-center bg-slate-950 p-0.5 rounded-lg border border-slate-800 shrink-0">
        <button
          onClick={() => setMode('design')}
          className={`flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium transition ${
            mode === 'design'
              ? 'bg-sky-600 text-white shadow'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Wrench className="w-3.5 h-3.5" />
          搭建模式
        </button>
        <button
          onClick={() => setMode('assembly')}
          className={`flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium transition ${
            mode === 'assembly'
              ? 'bg-amber-600 text-white shadow'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Play className="w-3.5 h-3.5" />
          装配模式
        </button>
        <button
          onClick={() => setMode('annotate')}
          className={`flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium transition ${
            mode === 'annotate'
              ? 'bg-fuchsia-600 text-white shadow'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <MessageSquareText className="w-3.5 h-3.5" />
          标注模式
        </button>
      </div>

      {/* Right: Undo/Redo, Views & Overlays */}
      <div className="flex items-center gap-1.5 shrink-0">
        <div className="flex items-center gap-0.5 mr-1">
          <button
            onClick={undo}
            disabled={pastCount === 0 || mode === 'assembly'}
            className="p-1.5 rounded text-slate-300 hover:bg-slate-800 disabled:opacity-30 disabled:pointer-events-none"
            title="撤销 (Ctrl+Z)"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={redo}
            disabled={futureCount === 0 || mode === 'assembly'}
            className="p-1.5 rounded text-slate-300 hover:bg-slate-800 disabled:opacity-30 disabled:pointer-events-none"
            title="重做 (Ctrl+Y)"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Camera view presets */}
        <div className="hidden md:flex items-center bg-slate-950 rounded border border-slate-800 p-0.5 text-[11px]">
          {(
            [
              ['iso', '3D'],
              ['top', '俯视'],
              ['front', '正视'],
              ['side', '侧视'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              onClick={() => triggerCameraPreset(key)}
              className="px-2 py-0.5 rounded text-slate-300 hover:bg-slate-800 hover:text-white transition"
            >
              {label}
            </button>
          ))}
        </div>

        {/* Display toggles */}
        <button
          onClick={() => setShowFasteners(!showFasteners)}
          className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] border transition ${
            showFasteners
              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
              : 'bg-slate-900 border-slate-800 text-slate-500'
          }`}
          title="显示/隐藏固定件标注"
        >
          <Tag className="w-3 h-3" />
          <span className="hidden lg:inline">标注</span>
        </button>

        <button
          onClick={() => setShowHinges(!showHinges)}
          className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] border transition ${
            showHinges
              ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
              : 'bg-slate-900 border-slate-800 text-slate-500'
          }`}
          title="显示/隐藏 90° 合页连接件"
        >
          <Layers className="w-3 h-3" />
          <span className="hidden lg:inline">合页</span>
        </button>

        <button
          onClick={() => updateVanBounds({ visible: !project.van.visible })}
          className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] border transition ${
            project.van.visible
              ? 'bg-sky-500/15 border-sky-500/40 text-sky-300'
              : 'bg-slate-900 border-slate-800 text-slate-500'
          }`}
          title="显示/隐藏车厢参考边界"
        >
          {project.van.visible ? (
            <Eye className="w-3 h-3" />
          ) : (
            <EyeOff className="w-3 h-3" />
          )}
          <span className="hidden lg:inline">车厢框</span>
        </button>

        <button
          onClick={onToggleAi}
          className={`flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium border transition ${
            aiOpen
              ? 'bg-indigo-600 border-indigo-400 text-white shadow shadow-indigo-600/30'
              : 'bg-indigo-500/15 border-indigo-500/40 text-indigo-300 hover:bg-indigo-500/25 hover:text-white'
          }`}
          title="启动千问语音/文字布局助手 (Qwen-Audio-3.1-Realtime)"
        >
          <Sparkles className="w-3 h-3" />
          <span>AI 助手</span>
        </button>
      </div>
    </header>
  );
};

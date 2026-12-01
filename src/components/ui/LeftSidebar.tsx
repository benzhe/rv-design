import React, { useMemo, useState } from 'react';
import {
  Anchor,
  Armchair,
  Bath,
  ChevronDown,
  ChevronRight,
  Columns3,
  Eye,
  EyeOff,
  Folder,
  FolderPlus,
  Link2,
  Lock,
  MousePointer2,
  Package,
  Pencil,
  RefreshCw,
  Ruler,
  SlidersHorizontal,
  Sofa,
  Square,
  Trash2,
} from 'lucide-react';
import { useDesignStore } from '../../store/useDesignStore';
import { buildKinematicGraph } from '../../engine/kinematics';
import { Part } from '../../types/design';

export const LeftSidebar: React.FC = () => {
  const project = useDesignStore((s) => s.project);
  const mode = useDesignStore((s) => s.mode);
  const activeTool = useDesignStore((s) => s.activeTool);
  const selectedPartId = useDesignStore((s) => s.selectedPartId);
  const selectedHingeId = useDesignStore((s) => s.selectedHingeId);
  const hingeAngles = useDesignStore((s) => s.hingeAngles);

  const setActiveTool = useDesignStore((s) => s.setActiveTool);
  const addPart = useDesignStore((s) => s.addPart);
  const selectPart = useDesignStore((s) => s.selectPart);
  const handlePartClickInDesign = useDesignStore((s) => s.handlePartClickInDesign);
  const selectHinge = useDesignStore((s) => s.selectHinge);
  const updatePart = useDesignStore((s) => s.updatePart);
  const deletePart = useDesignStore((s) => s.deletePart);
  const deleteHinge = useDesignStore((s) => s.deleteHinge);

  const addGroup = useDesignStore((s) => s.addGroup);
  const renameGroup = useDesignStore((s) => s.renameGroup);
  const toggleGroupCollapsed = useDesignStore((s) => s.toggleGroupCollapsed);
  const toggleGroupVisibility = useDesignStore((s) => s.toggleGroupVisibility);
  const deleteGroup = useDesignStore((s) => s.deleteGroup);
  const setPartGroup = useDesignStore((s) => s.setPartGroup);

  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [groupNameDraft, setGroupNameDraft] = useState('');
  const [dragOverGroupId, setDragOverGroupId] = useState<string | 'ungrouped' | null>(
    null
  );

  const kinematicGraph = useMemo(
    () => buildKinematicGraph(project.parts, project.hinges, project.fasteners),
    [project.parts, project.hinges, project.fasteners]
  );

  const groups = project.groups ?? [];
  const validGroupIds = useMemo(() => new Set(groups.map((g) => g.id)), [groups]);
  const ungroupedParts = useMemo(
    () => project.parts.filter((p) => !p.groupId || !validGroupIds.has(p.groupId)),
    [project.parts, validGroupIds]
  );

  const renderPartIcon = (p: Part) => {
    if (p.type === 'panel') return <Square className="w-3 h-3 text-amber-300 shrink-0" />;
    if (p.type === 'profile') return <Columns3 className="w-3 h-3 text-sky-300 shrink-0" />;
    if (p.type === 'seat-single') return <Armchair className="w-3 h-3 text-indigo-300 shrink-0" />;
    if (p.type === 'seat-double') return <Sofa className="w-3 h-3 text-purple-300 shrink-0" />;
    if (p.type === 'bathroom') return <Bath className="w-3 h-3 text-cyan-300 shrink-0" />;
    if (p.type === 'slide-rail') return <SlidersHorizontal className="w-3 h-3 text-slate-300 shrink-0" />;
    if (p.type === 'overhead-bag') return <Package className="w-3 h-3 text-emerald-300 shrink-0" />;
    return <Armchair className="w-3 h-3 text-teal-300 shrink-0" />;
  };

  const renderPartRow = (p: Part, indented = false) => {
    const isSelected = selectedPartId === p.id;
    const gid = kinematicGraph.partToGroupId.get(p.id);
    const group = gid ? kinematicGraph.groupsById.get(gid) : undefined;
    const isFixed = Boolean(group?.isFixedToVan);
    const isHinged = Boolean(group?.parentHingeId);

    return (
      <div
        key={p.id}
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData('text/plain', p.id);
          e.dataTransfer.effectAllowed = 'move';
        }}
        onClick={() => {
          if (mode === 'design' && activeTool === 'measure') {
            handlePartClickInDesign(p.id);
          } else {
            selectPart(p.id);
          }
        }}
        className={`group flex items-center justify-between py-1 rounded text-xs cursor-pointer transition ${
          indented ? 'pl-5 pr-2' : 'px-2'
        } ${
          isSelected
            ? 'bg-sky-600/25 text-sky-100 border border-sky-500/50'
            : 'hover:bg-slate-800/70 text-slate-300 border border-transparent'
        }`}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          {renderPartIcon(p)}
          <span
            className={`truncate ${
              !p.visible ? 'line-through text-slate-500' : ''
            }`}
          >
            {p.name}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {p.seatConfig?.foldedFlat && (
            <span
              className="text-[9px] px-1 rounded bg-indigo-500/25 text-indigo-200"
              title="座椅已趴平"
            >
              趴平
            </span>
          )}
          {p.bathroomConfig?.curtainState === 'folded' && (
            <span
              className="text-[9px] px-1 rounded bg-cyan-500/25 text-cyan-200"
              title="浴帘已折叠"
            >
              折叠
            </span>
          )}
          {isFixed && (
            <span title="已固定到车体">
              <Lock className="w-3 h-3 text-rose-400" />
            </span>
          )}
          {!isFixed && isHinged && (
            <span title="合页联动构件">
              <RefreshCw className="w-3 h-3 text-amber-400" />
            </span>
          )}
          <button
            onClick={(e) => {
              e.stopPropagation();
              updatePart(p.id, { visible: !p.visible });
            }}
            className="opacity-0 group-hover:opacity-100 p-0.5 text-slate-500 hover:text-slate-200"
            title={p.visible ? '隐藏' : '显示'}
          >
            {p.visible ? (
              <Eye className="w-3 h-3" />
            ) : (
              <EyeOff className="w-3 h-3" />
            )}
          </button>
          {mode === 'design' && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                deletePart(p.id);
              }}
              className="opacity-0 group-hover:opacity-100 p-0.5 text-slate-500 hover:text-rose-400"
              title="删除构件"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>
    );
  };

  const commitGroupRename = (groupId: string) => {
    if (groupNameDraft.trim()) {
      renameGroup(groupId, groupNameDraft.trim());
    }
    setEditingGroupId(null);
  };

  return (
    <aside className="w-64 bg-slate-900/95 border-r border-slate-800 flex flex-col shrink-0 overflow-hidden z-10">
      {/* Toolbox (Design Mode) */}
      <div className="p-3 border-b border-slate-800">
        <div className="flex items-center justify-between mb-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            {mode === 'design' ? '搭建工具箱' : '装配模式说明'}
          </span>
          {mode === 'design' && activeTool !== 'select' && (
            <button
              onClick={() => setActiveTool('select')}
              className="text-[10px] text-amber-400 hover:underline"
            >
              取消工具
            </button>
          )}
        </div>

        {mode === 'design' ? (
          <div className="space-y-2">
            {/* Select & Ruler */}
            <div className="grid grid-cols-2 gap-1.5">
              <button
                onClick={() => setActiveTool('select')}
                className={`flex items-center justify-center gap-1.5 px-2 py-1.5 rounded text-xs border transition ${
                  activeTool === 'select'
                    ? 'bg-sky-600/20 border-sky-500/60 text-sky-200'
                    : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:bg-slate-800'
                }`}
              >
                <MousePointer2 className="w-3.5 h-3.5 shrink-0" />
                <span>选择/移动</span>
              </button>
              <button
                onClick={() => setActiveTool('measure')}
                className={`flex items-center justify-center gap-1.5 px-2 py-1.5 rounded text-xs border transition ${
                  activeTool === 'measure'
                    ? 'bg-fuchsia-600/25 border-fuchsia-400 text-fuchsia-200'
                    : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:bg-slate-800'
                }`}
                title="量尺工具：依次选中两个构件，计算两构件间最短距离"
              >
                <Ruler className="w-3.5 h-3.5 text-fuchsia-300 shrink-0" />
                <span>量尺测距</span>
              </button>
            </div>

            {/* Basic material creation buttons */}
            <div className="grid grid-cols-4 gap-1">
              <button
                onClick={() => addPart('panel')}
                className="flex flex-col items-center justify-center gap-1 py-1.5 px-1 rounded bg-slate-950/70 hover:bg-slate-800 border border-slate-800 hover:border-amber-500/40 text-slate-200 transition"
                title="添加一块板材"
              >
                <Square className="w-3.5 h-3.5 text-amber-300" />
                <span className="text-[10px]">板材</span>
              </button>
              <button
                onClick={() => setActiveTool('add-profile')}
                className={`flex flex-col items-center justify-center gap-1 py-1.5 px-1 rounded border transition ${
                  activeTool === 'add-profile'
                    ? 'bg-sky-600/25 border-sky-400 text-sky-100'
                    : 'bg-slate-950/70 hover:bg-slate-800 border-slate-800 hover:border-sky-500/40 text-slate-200'
                }`}
                title="鼠标选定起始点与截止点绘制铝型材（支持吸附）"
              >
                <Columns3 className="w-3.5 h-3.5 text-sky-300" />
                <span className="text-[10px]">铝型材</span>
              </button>
              <button
                onClick={() => addPart('cushion')}
                className="flex flex-col items-center justify-center gap-1 py-1.5 px-1 rounded bg-slate-950/70 hover:bg-slate-800 border border-slate-800 hover:border-teal-500/40 text-slate-200 transition"
                title="添加一块软垫"
              >
                <Armchair className="w-3.5 h-3.5 text-teal-300" />
                <span className="text-[10px]">软垫</span>
              </button>
              <button
                onClick={() => setActiveTool('add-slide-rail')}
                className={`flex flex-col items-center justify-center gap-1 py-1.5 px-1 rounded border transition ${
                  activeTool === 'add-slide-rail'
                    ? 'bg-sky-600/25 border-sky-400 text-sky-100'
                    : 'bg-slate-950/70 hover:bg-slate-800 border-slate-800 hover:border-slate-500 text-slate-200'
                }`}
                title="嵌入式滑轨（点击一块板材将其嵌入安装到板材上）"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-slate-300" />
                <span className="text-[10px]">滑轨</span>
              </button>
            </div>

            {/* Seat, Bathroom & Overhead Bag creation buttons */}
            <div className="grid grid-cols-4 gap-1">
              <button
                onClick={() => addPart('seat-single')}
                className="flex flex-col items-center justify-center gap-1 py-1.5 px-1 rounded bg-slate-950/70 hover:bg-slate-800 border border-slate-800 hover:border-indigo-400/50 text-slate-200 transition"
                title="添加单人座椅（支持坐高/坐深/宽度/靠背高度与趴平切换）"
              >
                <Armchair className="w-3.5 h-3.5 text-indigo-300 shrink-0" />
                <span className="text-[10px]">单人座</span>
              </button>
              <button
                onClick={() => addPart('seat-double')}
                className="flex flex-col items-center justify-center gap-1 py-1.5 px-1 rounded bg-slate-950/70 hover:bg-slate-800 border border-slate-800 hover:border-purple-400/50 text-slate-200 transition"
                title="添加双人座椅（支持坐高/坐深/宽度/靠背高度与趴平切换）"
              >
                <Sofa className="w-3.5 h-3.5 text-purple-300 shrink-0" />
                <span className="text-[10px]">双人座</span>
              </button>
              <button
                onClick={() => addPart('bathroom')}
                className="flex flex-col items-center justify-center gap-1 py-1.5 px-1 rounded bg-slate-950/70 hover:bg-slate-800 border border-slate-800 hover:border-cyan-400/50 text-slate-200 transition"
                title="添加卫生间（默认车厢通高、百褶浴帘与四角圆角折弯）"
              >
                <Bath className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
                <span className="text-[10px]">卫生间</span>
              </button>
              <button
                onClick={() => addPart('overhead-bag')}
                className="flex flex-col items-center justify-center gap-1 py-1.5 px-1 rounded bg-slate-950/70 hover:bg-slate-800 border border-slate-800 hover:border-emerald-400/50 text-slate-200 transition"
                title="添加吊顶收纳包（必须吸顶安装在车厢顶部）"
              >
                <Package className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                <span className="text-[10px]">吊顶包</span>
              </button>
            </div>

            {/* Connector & Fastener tools */}
            <div className="pt-1 border-t border-slate-800/80 space-y-1.5">
              <button
                onClick={() => setActiveTool('add-hinge')}
                className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded text-xs border transition ${
                  activeTool === 'add-hinge'
                    ? 'bg-amber-600/25 border-amber-400 text-amber-200'
                    : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:bg-slate-800'
                }`}
                title="在两根铝型材之间添加 90° 合页连接件 (0°~90°)"
              >
                <RefreshCw className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span className="truncate">90° 合页连接件 (铝型材)</span>
              </button>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  onClick={() => setActiveTool('add-fastener-van')}
                  className={`flex items-center justify-center gap-1 px-2 py-1.5 rounded text-[11px] border transition ${
                    activeTool === 'add-fastener-van'
                      ? 'bg-rose-600/25 border-rose-400 text-rose-200'
                      : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:bg-slate-800'
                  }`}
                  title="固定件标注：固定到车体（装配模式下锁死）"
                >
                  <Anchor className="w-3 h-3 text-rose-400 shrink-0" />
                  <span>固定到车体</span>
                </button>
                <button
                  onClick={() => setActiveTool('add-fastener-link')}
                  className={`flex items-center justify-center gap-1 px-2 py-1.5 rounded text-[11px] border transition ${
                    activeTool === 'add-fastener-link'
                      ? 'bg-emerald-600/25 border-emerald-400 text-emerald-200'
                      : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:bg-slate-800'
                  }`}
                  title="固定件标注：构件间刚性绑定（一起移动/旋转）"
                >
                  <Link2 className="w-3 h-3 text-emerald-400 shrink-0" />
                  <span>构件间固定</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="text-[11px] text-slate-300 space-y-1.5 bg-slate-950/70 p-2.5 rounded border border-slate-800">
            <p className="text-amber-300 font-medium">合页旋转仿真已开启</p>
            <p className="text-slate-400 leading-relaxed">
              • 仅支持调整带有 90° 合页连接件的铝型材旋转角度（范围{' '}
              <span className="text-amber-300 font-mono">0°~90°</span>）。
            </p>
            <p className="text-slate-400 leading-relaxed">
              • 直接拖动支持旋转的铝型材（或刚性绑定其上的板材/软垫），或使用右侧角度滑块进行联动测试。
            </p>
          </div>
        )}
      </div>

      {/* Outliner */}
      <div className="flex-1 overflow-y-auto p-3 space-y-4">
        {/* Hinges section */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              90° 合页连接件 ({project.hinges.length})
            </span>
          </div>
          {project.hinges.length === 0 ? (
            <div className="text-[11px] text-slate-600 py-1">暂无合页连接件</div>
          ) : (
            <div className="space-y-1">
              {project.hinges.map((h) => {
                const isSelected = selectedHingeId === h.id;
                const ang =
                  mode === 'assembly'
                    ? hingeAngles[h.id] ?? h.designAngle
                    : h.designAngle;
                return (
                  <div
                    key={h.id}
                    onClick={() => selectHinge(h.id)}
                    className={`group flex items-center justify-between px-2 py-1.5 rounded text-xs cursor-pointer transition ${
                      isSelected
                        ? 'bg-amber-500/20 text-amber-200 border border-amber-500/50'
                        : 'hover:bg-slate-800/70 text-slate-300 border border-transparent'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <RefreshCw className="w-3 h-3 text-amber-400 shrink-0" />
                      <span className="truncate">{h.name}</span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <span className="text-[10px] font-mono text-amber-300/90">
                        {ang.toFixed(0)}°
                      </span>
                      {mode === 'design' && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteHinge(h.id);
                          }}
                          className="opacity-0 group-hover:opacity-100 p-0.5 text-slate-500 hover:text-rose-400"
                          title="删除连接件"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Parts section with Grouping */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              构件清单 ({project.parts.length})
            </span>
            <button
              onClick={() => addGroup()}
              className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-800/80 hover:bg-slate-700 text-[10px] text-sky-300 transition"
              title="新建构件分组（支持拖拽构件到分组）"
            >
              <FolderPlus className="w-3 h-3" />
              <span>新建分组</span>
            </button>
          </div>

          {project.parts.length === 0 && groups.length === 0 ? (
            <div className="text-[11px] text-slate-600 py-1">
              点击上方工具添加板材、铝型材、软垫或座椅
            </div>
          ) : (
            <div className="space-y-1.5">
              {/* Group folders */}
              {groups.map((grp) => {
                const members = project.parts.filter((p) => p.groupId === grp.id);
                const anyVisible = members.some((p) => p.visible);
                const isDragOver = dragOverGroupId === grp.id;

                return (
                  <div
                    key={grp.id}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragOverGroupId(grp.id);
                    }}
                    onDragLeave={() => {
                      if (dragOverGroupId === grp.id) setDragOverGroupId(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDragOverGroupId(null);
                      const draggedPartId = e.dataTransfer.getData('text/plain');
                      if (draggedPartId) setPartGroup(draggedPartId, grp.id);
                    }}
                    className={`rounded border transition ${
                      isDragOver
                        ? 'border-sky-400 bg-sky-500/15'
                        : 'border-slate-800/80 bg-slate-950/40'
                    }`}
                  >
                    {/* Group Header */}
                    <div className="group flex items-center justify-between px-1.5 py-1 text-xs">
                      <div className="flex items-center gap-1 min-w-0 flex-1">
                        <button
                          onClick={() => toggleGroupCollapsed(grp.id)}
                          className="p-0.5 text-slate-400 hover:text-slate-200"
                        >
                          {grp.collapsed ? (
                            <ChevronRight className="w-3 h-3" />
                          ) : (
                            <ChevronDown className="w-3 h-3" />
                          )}
                        </button>
                        <Folder className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                        {editingGroupId === grp.id ? (
                          <input
                            autoFocus
                            value={groupNameDraft}
                            onChange={(e) => setGroupNameDraft(e.target.value)}
                            onBlur={() => commitGroupRename(grp.id)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') commitGroupRename(grp.id);
                              if (e.key === 'Escape') setEditingGroupId(null);
                            }}
                            className="bg-slate-900 border border-sky-500 rounded px-1 py-0 text-[11px] text-white outline-none w-28"
                          />
                        ) : (
                          <span
                            onDoubleClick={() => {
                              setEditingGroupId(grp.id);
                              setGroupNameDraft(grp.name);
                            }}
                            className="truncate font-medium text-slate-200 cursor-pointer"
                            title="双击重命名分组"
                          >
                            {grp.name}
                          </span>
                        )}
                        <span className="text-[10px] text-slate-500 shrink-0">
                          ({members.length})
                        </span>
                      </div>

                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          onClick={() => {
                            setEditingGroupId(grp.id);
                            setGroupNameDraft(grp.name);
                          }}
                          className="opacity-0 group-hover:opacity-100 p-0.5 text-slate-500 hover:text-sky-300"
                          title="重命名分组"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                        <button
                          onClick={() => toggleGroupVisibility(grp.id)}
                          className="opacity-0 group-hover:opacity-100 p-0.5 text-slate-500 hover:text-slate-200"
                          title={anyVisible ? '隐藏整组' : '显示整组'}
                        >
                          {anyVisible ? (
                            <Eye className="w-3 h-3" />
                          ) : (
                            <EyeOff className="w-3 h-3" />
                          )}
                        </button>
                        <button
                          onClick={() => deleteGroup(grp.id)}
                          className="opacity-0 group-hover:opacity-100 p-0.5 text-slate-500 hover:text-rose-400"
                          title="删除分组（保留构件）"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>

                    {/* Group Members */}
                    {!grp.collapsed && (
                      <div className="pb-1 space-y-0.5">
                        {members.length === 0 ? (
                          <div className="pl-6 py-1 text-[10px] text-slate-600">
                            拖拽构件到此处归入该分组
                          </div>
                        ) : (
                          members.map((p) => renderPartRow(p, true))
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Ungrouped parts */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOverGroupId('ungrouped');
                }}
                onDragLeave={() => {
                  if (dragOverGroupId === 'ungrouped') setDragOverGroupId(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOverGroupId(null);
                  const draggedPartId = e.dataTransfer.getData('text/plain');
                  if (draggedPartId) setPartGroup(draggedPartId, null);
                }}
                className={`rounded transition ${
                  dragOverGroupId === 'ungrouped'
                    ? 'ring-1 ring-sky-400 bg-sky-500/10'
                    : ''
                }`}
              >
                {groups.length > 0 && (
                  <div className="px-1.5 py-0.5 text-[10px] text-slate-500">
                    未分组 ({ungroupedParts.length})
                  </div>
                )}
                <div className="space-y-0.5">
                  {ungroupedParts.map((p) => renderPartRow(p, false))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
};

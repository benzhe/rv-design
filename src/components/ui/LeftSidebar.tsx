import React, { useMemo, useState } from 'react';
import {
  Anchor,
  Armchair,
  ArrowLeftFromLine,
  ArrowRightFromLine,
  Bath,
  Box,
  Camera,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Columns3,
  Copy,
  CornerDownRight,
  Crosshair,
  DoorClosed,
  Droplets,
  Eye,
  EyeOff,
  Folder,
  FolderPlus,
  Inbox,
  Layers,
  Link2,
  Lock,
  MousePointer2,
  Package,
  Pencil,
  Plug,
  Plus,
  RefreshCw,
  RotateCw,
  Ruler,
  SlidersHorizontal,
  Sofa,
  Square,
  Trash2,
  Type,
} from 'lucide-react';
import { useDesignStore } from '../../store/useDesignStore';
import {
  DEFAULT_ACCESSORY_ZONE_FLOOR_COLOR,
  formatProfileSpecLabel,
} from '../../types/design';
import { buildKinematicGraph } from '../../engine/kinematics';
import { resolveMeasureAnnotation } from '../../engine/annotations';
import { buildLinkedPartMap } from '../../engine/accessoryZones';
import { Annotation, Part } from '../../types/design';

export const LeftSidebar: React.FC = () => {
interface LeftSidebarProps {
  isMobileAssembly?: boolean;
}

export const LeftSidebar: React.FC<LeftSidebarProps> = ({
  isMobileAssembly = false,
}) => {
  const project = useDesignStore((s) => s.project);
  const mode = useDesignStore((s) => s.mode);
  const activeTool = useDesignStore((s) => s.activeTool);
  const selectedPartId = useDesignStore((s) => s.selectedPartId);
  const selectedPartIds = useDesignStore((s) => s.selectedPartIds);
  const selectedHingeId = useDesignStore((s) => s.selectedHingeId);
  const selectedProfilePivotId = useDesignStore((s) => s.selectedProfilePivotId);
  const activeZoneId = useDesignStore((s) => s.activeZoneId);
  const hingeAngles = useDesignStore((s) => s.hingeAngles);
  const profilePivotAngles = useDesignStore((s) => s.profilePivotAngles);

  const setActiveTool = useDesignStore((s) => s.setActiveTool);
  const setActiveZone = useDesignStore((s) => s.setActiveZone);
  const focusCameraOnZone = useDesignStore((s) => s.focusCameraOnZone);
  const addAccessoryZone = useDesignStore((s) => s.addAccessoryZone);
  const updateAccessoryZone = useDesignStore((s) => s.updateAccessoryZone);
  const deleteAccessoryZone = useDesignStore((s) => s.deleteAccessoryZone);
  const quickCreateLinkedAccessoryPart = useDesignStore(
    (s) => s.quickCreateLinkedAccessoryPart
  );
  const quickCreateLinkedVanPart = useDesignStore(
    (s) => s.quickCreateLinkedVanPart
  );
  const setSelectedPartIds = useDesignStore((s) => s.setSelectedPartIds);
  const togglePartSelection = useDesignStore((s) => s.togglePartSelection);
  const batchSetPartsGroup = useDesignStore((s) => s.batchSetPartsGroup);
  const addPart = useDesignStore((s) => s.addPart);
  const selectPart = useDesignStore((s) => s.selectPart);
  const handlePartClickInDesign = useDesignStore((s) => s.handlePartClickInDesign);
  const selectHinge = useDesignStore((s) => s.selectHinge);
  const selectProfilePivot = useDesignStore((s) => s.selectProfilePivot);
  const updatePart = useDesignStore((s) => s.updatePart);
  const deletePart = useDesignStore((s) => s.deletePart);
  const deleteHinge = useDesignStore((s) => s.deleteHinge);
  const deleteProfilePivot = useDesignStore((s) => s.deleteProfilePivot);

  const addGroup = useDesignStore((s) => s.addGroup);
  const renameGroup = useDesignStore((s) => s.renameGroup);
  const toggleGroupCollapsed = useDesignStore((s) => s.toggleGroupCollapsed);
  const toggleGroupVisibility = useDesignStore((s) => s.toggleGroupVisibility);
  const duplicateGroup = useDesignStore((s) => s.duplicateGroup);
  const deleteGroup = useDesignStore((s) => s.deleteGroup);
  const setPartGroup = useDesignStore((s) => s.setPartGroup);

  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [groupNameDraft, setGroupNameDraft] = useState('');
  const [pendingDeleteGroup, setPendingDeleteGroup] = useState<{
    id: string;
    name: string;
    memberCount: number;
  } | null>(null);
  const [editingZoneId, setEditingZoneId] = useState<string | null>(null);
  const [zoneNameDraft, setZoneNameDraft] = useState('');
  const [quickCreatePartId, setQuickCreatePartId] = useState<string | null>(null);
  const [multiSelectMode, setMultiSelectMode] = useState(false);
  const [lastClickedPartId, setLastClickedPartId] = useState<string | null>(null);
  const [dragOverGroupId, setDragOverGroupId] = useState<string | 'ungrouped' | null>(
    null
  );
  const [annFilter, setAnnFilter] = useState<'all' | 'measure' | 'text'>('all');
  const [editingAnnGroupId, setEditingAnnGroupId] = useState<string | null>(
    null
  );
  const [annGroupNameDraft, setAnnGroupNameDraft] = useState('');
  const [dragOverAnnGroupId, setDragOverAnnGroupId] = useState<
    string | 'ungrouped' | null
  >(null);

  const annotateTool = useDesignStore((s) => s.annotateTool);
  const selectedAnnotationId = useDesignStore((s) => s.selectedAnnotationId);
  const setAnnotateTool = useDesignStore((s) => s.setAnnotateTool);
  const selectAnnotation = useDesignStore((s) => s.selectAnnotation);
  const updateAnnotation = useDesignStore((s) => s.updateAnnotation);
  const deleteAnnotation = useDesignStore((s) => s.deleteAnnotation);
  const setAllAnnotationsVisible = useDesignStore(
    (s) => s.setAllAnnotationsVisible
  );
  const addAnnotationGroup = useDesignStore((s) => s.addAnnotationGroup);
  const renameAnnotationGroup = useDesignStore((s) => s.renameAnnotationGroup);
  const toggleAnnotationGroupCollapsed = useDesignStore(
    (s) => s.toggleAnnotationGroupCollapsed
  );
  const toggleAnnotationGroupVisibility = useDesignStore(
    (s) => s.toggleAnnotationGroupVisibility
  );
  const deleteAnnotationGroup = useDesignStore((s) => s.deleteAnnotationGroup);
  const setAnnotationGroup = useDesignStore((s) => s.setAnnotationGroup);
  const requestScreenshot = useDesignStore((s) => s.requestScreenshot);

  const partsById = useMemo(() => {
    const map = new Map<string, Part>();
    for (const p of project.parts) map.set(p.id, p);
    return map;
  }, [project.parts]);

  const kinematicGraph = useMemo(
    () => buildKinematicGraph(project.parts, project.hinges, project.fasteners),
    [project.parts, project.hinges, project.fasteners]
  );

  const accessoryZones = project.accessoryZones ?? [];
  const activeZone = useMemo(
    () => accessoryZones.find((z) => z.id === activeZoneId) ?? null,
    [accessoryZones, activeZoneId]
  );

  const linkedPartMap = useMemo(
    () => buildLinkedPartMap(project.partLinks),
    [project.partLinks]
  );

  const selectedPartIdSet = useMemo(() => {
    const s = new Set(selectedPartIds);
    if (selectedPartId) s.add(selectedPartId);
    return s;
  }, [selectedPartIds, selectedPartId]);

  const linkedHighlightIdSet = useMemo(() => {
    const s = new Set<string>();
    for (const id of selectedPartIdSet) {
      const partner = linkedPartMap.get(id);
      if (partner) s.add(partner);
    }
    return s;
  }, [selectedPartIdSet, linkedPartMap]);

  const zoneParts = useMemo(
    () => project.parts.filter((p) => (p.zoneId ?? null) === activeZoneId),
    [project.parts, activeZoneId]
  );

  const selectedZoneParts = useMemo(
    () => zoneParts.filter((p) => selectedPartIdSet.has(p.id)),
    [zoneParts, selectedPartIdSet]
  );

  const zoneHinges = useMemo(
    () =>
      project.hinges.filter((h) => {
        const pA = partsById.get(h.partAId);
        return (pA?.zoneId ?? null) === activeZoneId;
      }),
    [project.hinges, partsById, activeZoneId]
  );

  const zonePivots = useMemo(
    () =>
      (project.profilePivots ?? []).filter((pv) => {
        const p = partsById.get(pv.partId);
        return (p?.zoneId ?? null) === activeZoneId;
      }),
    [project.profilePivots, partsById, activeZoneId]
  );

  const groups = useMemo(
    () => (project.groups ?? []).filter((g) => (g.zoneId ?? null) === activeZoneId),
    [project.groups, activeZoneId]
  );
  const validGroupIds = useMemo(() => new Set(groups.map((g) => g.id)), [groups]);
  const ungroupedParts = useMemo(
    () => zoneParts.filter((p) => !p.groupId || !validGroupIds.has(p.groupId)),
    [zoneParts, validGroupIds]
  );

  const orderedZonePartIds = useMemo(() => {
    const ids: string[] = [];
    for (const grp of groups) {
      for (const p of zoneParts) {
        if (p.groupId === grp.id) ids.push(p.id);
      }
    }
    for (const p of ungroupedParts) ids.push(p.id);
    return ids;
  }, [groups, zoneParts, ungroupedParts]);

  const showCheckboxes = multiSelectMode || selectedZoneParts.length > 1;

  const commitZoneRename = (zoneId: string) => {
    if (zoneNameDraft.trim()) {
      updateAccessoryZone(zoneId, { name: zoneNameDraft.trim() });
    }
    setEditingZoneId(null);
  };

  const renderPartIcon = (p: Part) => {
    if (p.type === 'panel') return <Square className="w-3 h-3 text-amber-300 shrink-0" />;
    if (p.type === 'profile') return <Columns3 className="w-3 h-3 text-sky-300 shrink-0" />;
    if (p.type === 'angle-aluminum') return <CornerDownRight className="w-3 h-3 text-slate-300 shrink-0" />;
    if (p.type === 'seat-single') return <Armchair className="w-3 h-3 text-indigo-300 shrink-0" />;
    if (p.type === 'seat-double') return <Sofa className="w-3 h-3 text-purple-300 shrink-0" />;
    if (p.type === 'bathroom') return <Bath className="w-3 h-3 text-cyan-300 shrink-0" />;
    if (p.type === 'slide-rail') return <SlidersHorizontal className="w-3 h-3 text-slate-300 shrink-0" />;
    if (p.type === 'drawer') return <Inbox className="w-3 h-3 text-amber-200 shrink-0" />;
    if (p.type === 'cabinet-door') return <DoorClosed className="w-3 h-3 text-orange-300 shrink-0" />;
    if (p.type === 'socket-86') return <Plug className="w-3 h-3 text-slate-200 shrink-0" />;
    if (p.type === 'sink') return <Droplets className="w-3 h-3 text-cyan-200 shrink-0" />;
    if (p.type === 'overhead-bag') return <Package className="w-3 h-3 text-emerald-300 shrink-0" />;
    return <Armchair className="w-3 h-3 text-teal-300 shrink-0" />;
  };

  const renderPartRow = (p: Part, indented = false) => {
    const isSelected = selectedPartIdSet.has(p.id);
    const isLinkedHighlight = linkedHighlightIdSet.has(p.id);
    const linkedPartnerId = linkedPartMap.get(p.id);
    const linkedPartner = linkedPartnerId
      ? partsById.get(linkedPartnerId)
      : undefined;
    const isVanPart = !p.zoneId;
    const showQuickPicker = quickCreatePartId === p.id;

    const gid = kinematicGraph.partToGroupId.get(p.id);
    const group = gid ? kinematicGraph.groupsById.get(gid) : undefined;
    const isFixed = Boolean(group?.isFixedToVan);
    const isHinged = Boolean(group?.parentHingeId);

    return (
      <div key={p.id} className="relative">
        <div
          draggable
          onDragStart={(e) => {
            e.dataTransfer.setData('text/plain', p.id);
            e.dataTransfer.effectAllowed = 'move';
          }}
          onClick={(e) => {
            if (mode === 'design' && activeTool === 'measure') {
              handlePartClickInDesign(p.id);
              return;
            }
            if (e.shiftKey && lastClickedPartId) {
              const a = orderedZonePartIds.indexOf(lastClickedPartId);
              const b = orderedZonePartIds.indexOf(p.id);
              if (a !== -1 && b !== -1) {
                const start = Math.min(a, b);
                const end = Math.max(a, b);
                const rangeIds = orderedZonePartIds.slice(start, end + 1);
                if (e.ctrlKey || e.metaKey || multiSelectMode) {
                  setSelectedPartIds([...selectedPartIds, ...rangeIds]);
                } else {
                  setSelectedPartIds(rangeIds);
                }
                return;
              }
            }
            if (e.ctrlKey || e.metaKey || multiSelectMode) {
              togglePartSelection(p.id);
              setLastClickedPartId(p.id);
              return;
            }
            selectPart(p.id);
            setLastClickedPartId(p.id);
          }}
          className={`group flex items-center justify-between py-1 rounded text-xs cursor-pointer transition select-none ${
            indented ? 'pl-5 pr-2' : 'px-2'
          } ${
            isSelected
              ? 'bg-sky-600/25 text-sky-100 border border-sky-500/50'
              : isLinkedHighlight
                ? 'bg-emerald-600/20 text-emerald-100 border border-emerald-400/60'
                : 'hover:bg-slate-800/70 text-slate-300 border border-transparent'
          }`}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            {showCheckboxes && (
              <input
                type="checkbox"
                checked={isSelected}
                onClick={(e) => e.stopPropagation()}
                onChange={() => {
                  togglePartSelection(p.id);
                  setLastClickedPartId(p.id);
                }}
                className="accent-sky-500 w-3 h-3 shrink-0 cursor-pointer"
              />
            )}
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
            {p.type === 'profile' &&
              p.profileSealedFaces &&
              p.profileSealedFaces.length > 0 && (
                <span
                  className="text-[9px] px-1 rounded bg-sky-500/20 text-sky-300 font-mono"
                  title={`封槽规格：${formatProfileSpecLabel(
                    p.profileSection,
                    p.profileSealedFaces
                  )}`}
                >
                  N{new Set(p.profileSealedFaces).size}
                </span>
              )}
            {p.type === 'angle-aluminum' && p.angleAluminumConfig && (
              <span
                className="text-[9px] px-1 rounded bg-slate-700/70 text-slate-300 font-mono"
                title={`角铝规格：短边 ${p.angleAluminumConfig.shortLeg} × 长边 ${p.angleAluminumConfig.longLeg} × 厚 ${p.angleAluminumConfig.thickness} mm`}
              >
                {p.angleAluminumConfig.shortLeg}×{p.angleAluminumConfig.longLeg}
              </span>
            )}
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
            {linkedPartner && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveZone(linkedPartner.zoneId ?? null);
                  selectPart(linkedPartner.id);
                }}
                className="p-0.5 rounded text-emerald-400 hover:bg-emerald-500/20"
                title={`已绑定：${linkedPartner.name}（点击跳转）`}
              >
                <Link2 className="w-3 h-3" />
              </button>
            )}
            {isVanPart && !linkedPartner && mode === 'design' && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (accessoryZones.length <= 1) {
                    quickCreateLinkedAccessoryPart(p.id, accessoryZones[0]?.id);
                  } else {
                    setQuickCreatePartId(showQuickPicker ? null : p.id);
                  }
                }}
                className="opacity-0 group-hover:opacity-100 p-0.5 text-emerald-400 hover:text-emerald-200 hover:bg-emerald-500/20 rounded"
                title="快速创建到配件区并建立绑定"
              >
                <ArrowRightFromLine className="w-3 h-3" />
              </button>
            )}
            {!isVanPart && !linkedPartner && mode === 'design' && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  quickCreateLinkedVanPart(p.id);
                }}
                className="opacity-0 group-hover:opacity-100 p-0.5 text-emerald-400 hover:text-emerald-200 hover:bg-emerald-500/20 rounded"
                title="一键复制到车厢并建立绑定"
              >
                <ArrowLeftFromLine className="w-3 h-3" />
              </button>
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

        {/* Multi-zone quick-create target picker */}
        {showQuickPicker && accessoryZones.length > 1 && (
          <div className="mt-1 mb-1 ml-4 p-1.5 rounded bg-slate-950 border border-emerald-500/50 shadow-lg space-y-1">
            <div className="flex items-center justify-between text-[10px] text-emerald-300 px-1">
              <span>选择目标配件区：</span>
              <button
                type="button"
                onClick={() => setQuickCreatePartId(null)}
                className="text-slate-400 hover:text-white"
              >
                取消
              </button>
            </div>
            {accessoryZones.map((z) => (
              <button
                key={z.id}
                type="button"
                onClick={() => {
                  setQuickCreatePartId(null);
                  quickCreateLinkedAccessoryPart(p.id, z.id);
                }}
                className="w-full text-left px-2 py-1 rounded text-[11px] text-slate-200 hover:bg-emerald-600/30 hover:text-emerald-100 truncate transition"
              >
                ◆ {z.name}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  };

  const commitGroupRename = (groupId: string) => {
    if (groupNameDraft.trim()) {
      renameGroup(groupId, groupNameDraft.trim());
    }
    setEditingGroupId(null);
  };

  // === Dedicated Annotate Mode Sidebar ===
  if (mode === 'annotate') {
    const annotations = project.annotations ?? [];
    const annGroups = project.annotationGroups ?? [];
    const measureCount = annotations.filter((a) => a.kind === 'measure').length;
    const textCount = annotations.filter((a) => a.kind === 'text').length;
    const filtered =
      annFilter === 'all'
        ? annotations
        : annotations.filter((a) => a.kind === annFilter);

    const validAnnGroupIds = new Set(annGroups.map((g) => g.id));
    const ungroupedFiltered = filtered.filter(
      (a) => !a.groupId || !validAnnGroupIds.has(a.groupId)
    );

    const commitAnnGroupRename = (groupId: string) => {
      if (annGroupNameDraft.trim()) {
        renameAnnotationGroup(groupId, annGroupNameDraft.trim());
      }
      setEditingAnnGroupId(null);
    };

    const renderAnnotationRow = (ann: Annotation, indented = false) => {
      const isSelected = selectedAnnotationId === ann.id;
      const subtitle =
        ann.kind === 'measure'
          ? (() => {
              const r = resolveMeasureAnnotation(ann, partsById, project.van);
              return r ? `${r.measure.distanceMm} mm` : '目标已失效';
            })()
          : null;

      return (
        <div
          key={ann.id}
          draggable
          onDragStart={(e) => {
            e.dataTransfer.setData('text/plain', ann.id);
            e.dataTransfer.effectAllowed = 'move';
          }}
          onClick={() => selectAnnotation(ann.id)}
          className={`group flex items-center justify-between gap-1.5 ${
            indented ? 'pl-5 pr-1.5' : 'px-2'
          } py-1.5 rounded text-xs cursor-pointer transition ${
            isSelected
              ? 'bg-fuchsia-500/20 text-fuchsia-100 border border-fuchsia-500/50'
              : 'hover:bg-slate-800/70 text-slate-300 border border-transparent'
          } ${!ann.visible ? 'opacity-55' : ''}`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: ann.color }}
            />
            {ann.kind === 'measure' ? (
              <Ruler className="w-3 h-3 text-fuchsia-300 shrink-0" />
            ) : (
              <Type className="w-3 h-3 text-sky-300 shrink-0" />
            )}
            <div className="min-w-0">
              <div className="truncate font-medium leading-tight">
                {ann.name}
              </div>
              {subtitle && (
                <div className="truncate text-[10px] text-slate-400 font-mono">
                  {subtitle}
                </div>
              )}
            </div>
          </div>
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              onClick={(e) => {
                e.stopPropagation();
                updateAnnotation(ann.id, { visible: !ann.visible });
              }}
              className="p-0.5 text-slate-400 hover:text-slate-100"
              title={ann.visible ? '隐藏标注' : '显示标注'}
            >
              {ann.visible ? (
                <Eye className="w-3.5 h-3.5" />
              ) : (
                <EyeOff className="w-3.5 h-3.5 text-slate-500" />
              )}
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                deleteAnnotation(ann.id);
              }}
              className="opacity-0 group-hover:opacity-100 p-0.5 text-slate-500 hover:text-rose-400"
              title="删除标注"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      );
    };

    return (
      <aside className="w-64 bg-slate-900/95 border-r border-slate-800 flex flex-col shrink-0 overflow-hidden z-10">
        {/* Annotate Toolbox */}
        <div className="p-3 border-b border-slate-800 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-fuchsia-300">
              标注工具箱
            </span>
            {annotateTool !== 'select' && (
              <button
                onClick={() => setAnnotateTool('select')}
                className="text-[10px] text-amber-400 hover:underline"
              >
                取消工具
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-1.5">
            <button
              onClick={() => setAnnotateTool('select')}
              className={`flex items-center gap-2 px-2.5 py-1.5 rounded text-xs border transition ${
                annotateTool === 'select'
                  ? 'bg-fuchsia-600/20 border-fuchsia-500/60 text-fuchsia-100'
                  : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:bg-slate-800'
              }`}
            >
              <MousePointer2 className="w-3.5 h-3.5 shrink-0" />
              <span>选择 / 移动标注</span>
            </button>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                onClick={() => setAnnotateTool('add-measure')}
                className={`flex items-center justify-center gap-1.5 px-2 py-1.5 rounded text-xs border transition ${
                  annotateTool === 'add-measure'
                    ? 'bg-fuchsia-600/25 border-fuchsia-400 text-fuchsia-100'
                    : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:bg-slate-800'
                }`}
                title="依次点击两个构件或车厢六面添加测量标注"
              >
                <Ruler className="w-3.5 h-3.5 text-fuchsia-300 shrink-0" />
                <span>测量标注</span>
              </button>
              <button
                onClick={() => setAnnotateTool('add-text')}
                className={`flex items-center justify-center gap-1.5 px-2 py-1.5 rounded text-xs border transition ${
                  annotateTool === 'add-text'
                    ? 'bg-sky-600/25 border-sky-400 text-sky-100'
                    : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:bg-slate-800'
                }`}
                title="点击构件表面或地面添加文本标注"
              >
                <Type className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                <span>文本标注</span>
              </button>
            </div>
          </div>

          {/* Screenshot actions */}
          <div className="pt-1 border-t border-slate-800/80 grid grid-cols-2 gap-1.5">
            <button
              onClick={() => requestScreenshot('download')}
              className="flex items-center justify-center gap-1 px-2 py-1.5 rounded text-[11px] bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/45 text-emerald-200 transition"
              title="截图并下载 PNG（自动隐藏网格与坐标轴）"
            >
              <Camera className="w-3.5 h-3.5 shrink-0" />
              <span>下载 PNG</span>
            </button>
            <button
              onClick={() => requestScreenshot('clipboard')}
              className="flex items-center justify-center gap-1 px-2 py-1.5 rounded text-[11px] bg-slate-800/80 hover:bg-slate-700 border border-slate-700 text-slate-200 transition"
              title="截图并复制到剪贴板（自动隐藏网格与坐标轴）"
            >
              <Copy className="w-3.5 h-3.5 shrink-0" />
              <span>复制截图</span>
            </button>
          </div>
        </div>

        {/* Annotation Manager Header */}
        <div className="px-3 pt-2.5 pb-2 border-b border-slate-800/80 space-y-2">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              标注管理 ({annotations.length})
            </span>
            <div className="flex items-center gap-1">
              <button
                onClick={() => addAnnotationGroup()}
                className="flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded bg-fuchsia-500/15 hover:bg-fuchsia-500/25 border border-fuchsia-500/40 text-fuchsia-200"
                title="新建标注分组"
              >
                <FolderPlus className="w-3 h-3" />
                <span>分组</span>
              </button>
              {annotations.length > 0 && (
                <>
                  <button
                    onClick={() => setAllAnnotationsVisible(true)}
                    className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800/80 hover:bg-slate-700 text-slate-300"
                    title="显示全部标注"
                  >
                    全显
                  </button>
                  <button
                    onClick={() => setAllAnnotationsVisible(false)}
                    className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800/80 hover:bg-slate-700 text-slate-300"
                    title="隐藏全部标注"
                  >
                    全隐
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-1 bg-slate-950 p-0.5 rounded border border-slate-800 text-[10px]">
            {(
              [
                ['all', `全部 ${annotations.length}`],
                ['measure', `测量 ${measureCount}`],
                ['text', `文本 ${textCount}`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setAnnFilter(key)}
                className={`py-1 rounded transition ${
                  annFilter === key
                    ? 'bg-slate-800 text-white font-medium'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Annotation Groups + Ungrouped List */}
        <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
          {filtered.length === 0 && annGroups.length === 0 ? (
            <div className="text-center py-8 px-3 text-[11px] text-slate-500 space-y-1">
              <p>暂无标注</p>
              <p className="text-[10px] text-slate-600">
                点击上方「测量标注」或「文本标注」开始创建
              </p>
            </div>
          ) : (
            <>
              {/* Group folders */}
              {annGroups.map((grp) => {
                const allMembers = annotations.filter(
                  (a) => a.groupId === grp.id
                );
                const visibleFilteredMembers = filtered.filter(
                  (a) => a.groupId === grp.id
                );
                const anyVisible = allMembers.some((a) => a.visible);
                const isDragOver = dragOverAnnGroupId === grp.id;

                return (
                  <div
                    key={grp.id}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragOverAnnGroupId(grp.id);
                    }}
                    onDragLeave={() => {
                      if (dragOverAnnGroupId === grp.id)
                        setDragOverAnnGroupId(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDragOverAnnGroupId(null);
                      const draggedId = e.dataTransfer.getData('text/plain');
                      if (draggedId) setAnnotationGroup(draggedId, grp.id);
                    }}
                    className={`rounded border transition ${
                      isDragOver
                        ? 'border-fuchsia-400 bg-fuchsia-500/15'
                        : 'border-slate-800/80 bg-slate-950/40'
                    }`}
                  >
                    {/* Group Header */}
                    <div className="group flex items-center justify-between px-1.5 py-1 text-xs">
                      <div className="flex items-center gap-1 min-w-0 flex-1">
                        <button
                          onClick={() => toggleAnnotationGroupCollapsed(grp.id)}
                          className="p-0.5 text-slate-400 hover:text-slate-200"
                        >
                          {grp.collapsed ? (
                            <ChevronRight className="w-3 h-3" />
                          ) : (
                            <ChevronDown className="w-3 h-3" />
                          )}
                        </button>
                        <Folder className="w-3.5 h-3.5 text-fuchsia-400 shrink-0" />
                        {editingAnnGroupId === grp.id ? (
                          <input
                            autoFocus
                            value={annGroupNameDraft}
                            onChange={(e) =>
                              setAnnGroupNameDraft(e.target.value)
                            }
                            onBlur={() => commitAnnGroupRename(grp.id)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter')
                                commitAnnGroupRename(grp.id);
                              if (e.key === 'Escape')
                                setEditingAnnGroupId(null);
                            }}
                            className="bg-slate-900 border border-fuchsia-500 rounded px-1 py-0 text-[11px] text-white outline-none w-28"
                          />
                        ) : (
                          <span
                            onDoubleClick={() => {
                              setEditingAnnGroupId(grp.id);
                              setAnnGroupNameDraft(grp.name);
                            }}
                            className="truncate font-medium text-slate-200 cursor-pointer"
                            title="双击重命名分组"
                          >
                            {grp.name}
                          </span>
                        )}
                        <span className="text-[10px] text-slate-500 shrink-0">
                          ({visibleFilteredMembers.length})
                        </span>
                      </div>

                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          onClick={() => {
                            setEditingAnnGroupId(grp.id);
                            setAnnGroupNameDraft(grp.name);
                          }}
                          className="opacity-0 group-hover:opacity-100 p-0.5 text-slate-500 hover:text-fuchsia-300"
                          title="重命名分组"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                        <button
                          onClick={() =>
                            toggleAnnotationGroupVisibility(grp.id)
                          }
                          className="p-0.5 text-slate-400 hover:text-slate-100"
                          title={anyVisible ? '隐藏整组标注' : '显示整组标注'}
                        >
                          {anyVisible ? (
                            <Eye className="w-3 h-3" />
                          ) : (
                            <EyeOff className="w-3 h-3 text-slate-500" />
                          )}
                        </button>
                        <button
                          onClick={() => deleteAnnotationGroup(grp.id)}
                          className="opacity-0 group-hover:opacity-100 p-0.5 text-slate-500 hover:text-rose-400"
                          title="删除分组（保留组内标注）"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>

                    {/* Group Members */}
                    {!grp.collapsed && (
                      <div className="pb-1 space-y-0.5">
                        {visibleFilteredMembers.length === 0 ? (
                          <div className="pl-6 py-1 text-[10px] text-slate-600">
                            拖拽标注到此处归入该分组
                          </div>
                        ) : (
                          visibleFilteredMembers.map((ann) =>
                            renderAnnotationRow(ann, true)
                          )
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Ungrouped annotations drop zone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOverAnnGroupId('ungrouped');
                }}
                onDragLeave={() => {
                  if (dragOverAnnGroupId === 'ungrouped')
                    setDragOverAnnGroupId(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOverAnnGroupId(null);
                  const draggedId = e.dataTransfer.getData('text/plain');
                  if (draggedId) setAnnotationGroup(draggedId, null);
                }}
                className={`space-y-0.5 rounded transition ${
                  dragOverAnnGroupId === 'ungrouped'
                    ? 'bg-slate-800/50 ring-1 ring-slate-600 p-1'
                    : ''
                }`}
              >
                {annGroups.length > 0 && ungroupedFiltered.length > 0 && (
                  <div className="px-1 pt-1 text-[10px] text-slate-500">
                    未分组 ({ungroupedFiltered.length})
                  </div>
                )}
                {ungroupedFiltered.map((ann) =>
                  renderAnnotationRow(ann, false)
                )}
              </div>
            </>
          )}
        </div>

        {/* Tip footer */}
        <div className="p-2.5 border-t border-slate-800 text-[10px] text-slate-500 leading-relaxed">
          提示：可拖拽标注归入分组，点击分组眼睛图标一键显隐整组。标注仅在标注模式下显示。
        </div>
      </aside>
    );
  }

  return (
    <aside className="w-64 bg-slate-900/95 border-r border-slate-800 flex flex-col shrink-0 overflow-hidden z-10">
      {/* Workspace / Accessory Zone Switcher */}
      <div className="p-2.5 border-b border-slate-800 space-y-1.5 bg-slate-950/40">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1">
            <Layers className="w-3 h-3 text-emerald-400" />
            操作空间 ({1 + accessoryZones.length})
          </span>
          {mode === 'design' && (
            <button
              type="button"
              onClick={() => addAccessoryZone()}
              className="flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/40 text-[10px] text-emerald-300 transition"
              title="在车身右侧新增一个配件区"
            >
              <Plus className="w-3 h-3" />
              <span>新增配件区</span>
            </button>
          )}
        </div>

        <div className="space-y-1 max-h-28 overflow-y-auto pr-0.5">
          {/* Main Van Cabin */}
          <div
            onClick={() => setActiveZone(null)}
            className={`group flex items-center justify-between px-2 py-1 rounded text-xs cursor-pointer transition ${
              activeZoneId === null
                ? 'bg-sky-600/25 text-sky-100 border border-sky-500/50'
                : 'hover:bg-slate-800/70 text-slate-300 border border-transparent'
            }`}
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <Box className="w-3 h-3 text-sky-400 shrink-0" />
              <span className="truncate font-medium">车厢</span>
              <span className="text-[10px] text-slate-500">
                ({project.parts.filter((p) => !p.zoneId).length})
              </span>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setActiveZone(null);
                focusCameraOnZone(null);
              }}
              className="opacity-0 group-hover:opacity-100 p-0.5 text-slate-400 hover:text-sky-300"
              title="定位视角到车厢"
            >
              <Crosshair className="w-3 h-3" />
            </button>
          </div>

          {/* Accessory Zones */}
          {accessoryZones.map((zone) => {
            const isActive = activeZoneId === zone.id;
            const partCount = project.parts.filter(
              (p) => p.zoneId === zone.id
            ).length;
            return (
              <div
                key={zone.id}
                onClick={() => setActiveZone(zone.id)}
                className={`group flex items-center justify-between px-2 py-1 rounded text-xs cursor-pointer transition ${
                  isActive
                    ? 'bg-emerald-600/25 text-emerald-100 border border-emerald-500/50'
                    : 'hover:bg-slate-800/70 text-slate-300 border border-transparent'
                }`}
              >
                <div className="flex items-center gap-1.5 min-w-0 flex-1">
                  <span
                    className="w-2.5 h-2.5 rounded-sm shrink-0 border border-white/15"
                    style={{
                      backgroundColor: zone.visible
                        ? zone.floorColor || DEFAULT_ACCESSORY_ZONE_FLOOR_COLOR
                        : '#475569',
                    }}
                  />
                  {editingZoneId === zone.id ? (
                    <input
                      autoFocus
                      value={zoneNameDraft}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => setZoneNameDraft(e.target.value)}
                      onBlur={() => commitZoneRename(zone.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') commitZoneRename(zone.id);
                        if (e.key === 'Escape') setEditingZoneId(null);
                      }}
                      className="bg-slate-900 border border-emerald-500 rounded px-1 py-0 text-[11px] text-white outline-none w-24"
                    />
                  ) : (
                    <span
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        setEditingZoneId(zone.id);
                        setZoneNameDraft(zone.name);
                      }}
                      className={`truncate ${
                        !zone.visible ? 'line-through text-slate-500' : ''
                      }`}
                      title="双击重命名配件区"
                    >
                      {zone.name}
                    </span>
                  )}
                  <span className="text-[10px] text-slate-500 shrink-0">
                    ({partCount})
                  </span>
                </div>

                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setActiveZone(zone.id);
                      focusCameraOnZone(zone.id);
                    }}
                    className="opacity-0 group-hover:opacity-100 p-0.5 text-slate-400 hover:text-emerald-300"
                    title="定位视角到该配件区"
                  >
                    <Crosshair className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      updateAccessoryZone(zone.id, { visible: !zone.visible });
                    }}
                    className="p-0.5 text-slate-400 hover:text-slate-100"
                    title={zone.visible ? '在画面中隐藏该配件区' : '在画面中显示该配件区'}
                  >
                    {zone.visible ? (
                      <Eye className="w-3 h-3" />
                    ) : (
                      <EyeOff className="w-3 h-3 text-slate-500" />
                    )}
                  </button>
                  {mode === 'design' && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteAccessoryZone(zone.id);
                      }}
                      className="opacity-0 group-hover:opacity-100 p-0.5 text-slate-500 hover:text-rose-400"
                      title="删除配件区"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Toolbox (Design Mode) */}
      {/* Toolbox (Design Mode) / Assembly Description (hidden on mobile assembly preview) */}
      {!isMobileAssembly && (
      <div className="p-3 border-b border-slate-800">
        <div className="flex items-center justify-between mb-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 truncate">
            {mode === 'design'
              ? `搭建工具箱 · ${activeZone ? activeZone.name : '车厢'}`
              : '装配模式说明'}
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
              <button
                onClick={() => setActiveTool('add-drawer')}
                className={`flex flex-col items-center justify-center gap-1 py-1.5 px-1 rounded border transition ${
                  activeTool === 'add-drawer'
                    ? 'bg-amber-600/25 border-amber-400 text-amber-100'
                    : 'bg-slate-950/70 hover:bg-slate-800 border-slate-800 hover:border-amber-400/50 text-slate-200'
                }`}
                title="抽屉（依次点击两块板材或两根横向平行铝型材，将抽屉安装在中间）"
              >
                <Inbox className="w-3.5 h-3.5 text-amber-200 shrink-0" />
                <span className="text-[10px]">抽屉</span>
              </button>
              <button
                onClick={() => setActiveTool('add-cabinet-door')}
                className={`flex flex-col items-center justify-center gap-1 py-1.5 px-1 rounded border transition ${
                  activeTool === 'add-cabinet-door'
                    ? 'bg-orange-600/25 border-orange-400 text-orange-100'
                    : 'bg-slate-950/70 hover:bg-slate-800 border-slate-800 hover:border-orange-400/50 text-slate-200'
                }`}
                title="柜门（点两块板材=安装在两板之间；点同一块板材两次=直接在面板开孔安装，支持上下左右铰链）"
              >
                <DoorClosed className="w-3.5 h-3.5 text-orange-300 shrink-0" />
                <span className="text-[10px]">柜门</span>
              </button>
              <button
                onClick={() => setActiveTool('add-socket-86')}
                className={`flex flex-col items-center justify-center gap-1 py-1.5 px-1 rounded border transition ${
                  activeTool === 'add-socket-86'
                    ? 'bg-slate-600/35 border-slate-300 text-white'
                    : 'bg-slate-950/70 hover:bg-slate-800 border-slate-800 hover:border-slate-400 text-slate-200'
                }`}
                title="组合插座面板（支持配置国标5孔插口与圆孔取电口数量，点击板材或车厢左/右侧车壁安装）"
              >
                <Plug className="w-3.5 h-3.5 text-slate-200 shrink-0" />
                <span className="text-[10px]">插座</span>
              </button>
              <button
                onClick={() => setActiveTool('add-sink')}
                className={`flex flex-col items-center justify-center gap-1 py-1.5 px-1 rounded border transition ${
                  activeTool === 'add-sink'
                    ? 'bg-cyan-600/30 border-cyan-400 text-cyan-100'
                    : 'bg-slate-950/70 hover:bg-slate-800 border-slate-800 hover:border-cyan-400/50 text-slate-200'
                }`}
                title="水槽（必须安装在水平面板上，自动在面板上开洞）"
              >
                <Droplets className="w-3.5 h-3.5 text-cyan-200 shrink-0" />
                <span className="text-[10px]">水槽</span>
              </button>
              <button
                onClick={() => addPart('angle-aluminum')}
                className="flex flex-col items-center justify-center gap-1 py-1.5 px-1 rounded bg-slate-950/70 hover:bg-slate-800 border border-slate-800 hover:border-sky-400/50 text-slate-200 transition"
                title="添加角铝（可设置长度、短边长度、长边长度与厚度）"
              >
                <CornerDownRight className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                <span className="text-[10px]">角铝</span>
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

              <button
                onClick={() => setActiveTool('add-hinge-180')}
                className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded text-xs border transition ${
                  activeTool === 'add-hinge-180'
                    ? 'bg-teal-600/25 border-teal-400 text-teal-200'
                    : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:bg-slate-800'
                }`}
                title="在两根并行铝型材之间添加 180° 旋转连接件（可选两条连接边之一为旋转中心）"
              >
                <RefreshCw className="w-3.5 h-3.5 text-teal-400 shrink-0" />
                <span className="truncate">180° 旋转连接件 (并行铝型材)</span>
              </button>

              <button
                onClick={() => setActiveTool('add-profile-pivot')}
                className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded text-xs border transition ${
                  activeTool === 'add-profile-pivot'
                    ? 'bg-purple-600/25 border-purple-400 text-purple-200'
                    : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:bg-slate-800'
                }`}
                title="为单根铝型材添加截面旋转加工件（可绕截面四角或中心自由旋转 -180°~180°）"
              >
                <RotateCw className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                <span className="truncate">截面旋转加工件 (铝型材)</span>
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
            <p className="text-amber-300 font-medium">装配旋转仿真已开启</p>
            <p className="text-slate-400 leading-relaxed">
              • 支持调整带有合页连接件（<span className="text-amber-300 font-mono">0°~90°/180°</span>）或截面旋转加工件（<span className="text-purple-300 font-mono">-180°~180°</span> 自由旋转）的铝型材。
            </p>
            <p className="text-slate-400 leading-relaxed">
              • 直接拖动支持旋转的铝型材（或刚性绑定其上的板材/软垫）、柜门与抽屉，或使用右侧滑块进行联动测试。
            </p>
          </div>
        )}
      </div>
      )}

      {/* Outliner */}
      <div className="flex-1 overflow-y-auto p-3 space-y-4">
        {/* Hinges section (90° & 180°) */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              旋转连接件 ({zoneHinges.length})
            </span>
          </div>
          {zoneHinges.length === 0 ? (
            <div className="text-[11px] text-slate-600 py-1">暂无旋转连接件</div>
          ) : (
            <div className="space-y-1">
              {zoneHinges.map((h) => {
                const isSelected = selectedHingeId === h.id;
                const is180 = h.maxAngle === 180;
                const ang =
                  mode === 'assembly'
                    ? hingeAngles[h.id] ?? h.designAngle
                    : h.designAngle;
                const isHingeVisible = Boolean(
                  partsById.get(h.partAId)?.visible &&
                    partsById.get(h.partBId)?.visible
                );
                return (
                  <div
                    key={h.id}
                    onClick={() => selectHinge(h.id)}
                    className={`group flex items-center justify-between px-2 py-1.5 rounded text-xs cursor-pointer transition ${
                      isSelected
                        ? is180
                          ? 'bg-teal-500/20 text-teal-200 border border-teal-500/50'
                          : 'bg-amber-500/20 text-amber-200 border border-amber-500/50'
                        : 'hover:bg-slate-800/70 text-slate-300 border border-transparent'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <RefreshCw
                        className={`w-3 h-3 shrink-0 ${
                          !isHingeVisible
                            ? 'text-slate-600'
                            : is180
                            ? 'text-teal-400'
                            : 'text-amber-400'
                        }`}
                      />
                      <span
                        className={`truncate ${
                          !isHingeVisible ? 'line-through text-slate-500' : ''
                        }`}
                      >
                        {h.name}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <span
                        className={`text-[10px] font-mono ${
                          is180 ? 'text-teal-300/90' : 'text-amber-300/90'
                        }`}
                      >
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

        {/* Profile Pivots section */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              截面旋转加工件 ({zonePivots.length})
            </span>
          </div>
          {zonePivots.length === 0 ? (
            <div className="text-[11px] text-slate-600 py-1">暂无截面旋转加工件</div>
          ) : (
            <div className="space-y-1">
              {zonePivots.map((pv) => {
                const isSelected = selectedProfilePivotId === pv.id;
                const ang =
                  mode === 'assembly'
                    ? profilePivotAngles[pv.id] ?? pv.designAngle
                    : pv.designAngle;
                const isPivotVisible = Boolean(partsById.get(pv.partId)?.visible);
                return (
                  <div
                    key={pv.id}
                    onClick={() => selectProfilePivot(pv.id)}
                    className={`group flex items-center justify-between px-2 py-1.5 rounded text-xs cursor-pointer transition ${
                      isSelected
                        ? 'bg-purple-500/20 text-purple-200 border border-purple-500/50'
                        : 'hover:bg-slate-800/70 text-slate-300 border border-transparent'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <RotateCw
                        className={`w-3 h-3 shrink-0 ${
                          isPivotVisible ? 'text-purple-400' : 'text-slate-600'
                        }`}
                      />
                      <span
                        className={`truncate ${
                          !isPivotVisible ? 'line-through text-slate-500' : ''
                        }`}
                      >
                        {pv.name}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <span className="text-[10px] font-mono text-purple-300/90">
                        {ang.toFixed(0)}°
                      </span>
                      {mode === 'design' && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteProfilePivot(pv.id);
                          }}
                          className="opacity-0 group-hover:opacity-100 p-0.5 text-slate-500 hover:text-rose-400"
                          title="删除截面旋转加工件"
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
          <div className="flex items-center justify-between mb-1.5 gap-1">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 truncate">
              {activeZone ? `${activeZone.name}构件` : '车厢构件'} ({zoneParts.length})
            </span>
            <div className="flex items-center gap-1 shrink-0">
              {zoneParts.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    if (multiSelectMode) {
                      setMultiSelectMode(false);
                    } else {
                      setMultiSelectMode(true);
                    }
                  }}
                  className={`flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] border transition ${
                    multiSelectMode || selectedZoneParts.length > 1
                      ? 'bg-sky-600/25 border-sky-500/60 text-sky-200'
                      : 'bg-slate-800/80 border-transparent hover:bg-slate-700 text-slate-300'
                  }`}
                  title="切换多选模式（也支持 Ctrl / Shift + 点击多选，批量操作在右侧属性面板）"
                >
                  <CheckSquare className="w-3 h-3" />
                  <span>
                    {selectedZoneParts.length > 1
                      ? `已选 ${selectedZoneParts.length}`
                      : '多选'}
                  </span>
                </button>
              )}
              <button
                onClick={() => addGroup()}
                className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-800/80 hover:bg-slate-700 text-[10px] text-sky-300 transition"
                title="新建构件分组（支持拖拽构件到分组）"
              >
                <FolderPlus className="w-3 h-3" />
                <span>分组</span>
              </button>
            </div>
          </div>

          {zoneParts.length === 0 && groups.length === 0 ? (
            <div className="text-[11px] text-slate-600 py-1">
              点击上方工具添加板材、铝型材、软垫或座椅
            </div>
          ) : (
            <div className="space-y-1.5">
              {/* Group folders */}
              {groups.map((grp) => {
                const members = zoneParts.filter((p) => p.groupId === grp.id);
                const anyVisible = members.some((p) => p.visible);
                const isDragOver = dragOverGroupId === grp.id;
                const memberIds = members.map((p) => p.id);
                const allMembersSelected =
                  memberIds.length > 0 &&
                  memberIds.every((id) => selectedPartIdSet.has(id));

                const handleSelectGroup = (e: React.MouseEvent) => {
                  if (memberIds.length === 0) return;
                  if (e.ctrlKey || e.metaKey || multiSelectMode) {
                    if (allMembersSelected) {
                      const memberSet = new Set(memberIds);
                      setSelectedPartIds(
                        selectedPartIds.filter((id) => !memberSet.has(id))
                      );
                    } else {
                      setSelectedPartIds([...selectedPartIds, ...memberIds]);
                    }
                    return;
                  }
                  setSelectedPartIds(memberIds);
                };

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
                      if (!draggedPartId) return;
                      if (
                        selectedPartIdSet.has(draggedPartId) &&
                        selectedZoneParts.length > 1
                      ) {
                        batchSetPartsGroup(
                          selectedZoneParts.map((p) => p.id),
                          grp.id
                        );
                      } else {
                        setPartGroup(draggedPartId, grp.id);
                      }
                    }}
                    className={`rounded border transition ${
                      isDragOver
                        ? 'border-sky-400 bg-sky-500/15'
                        : allMembersSelected
                          ? 'border-sky-500/60 bg-sky-600/15'
                          : 'border-slate-800/80 bg-slate-950/40'
                    }`}
                  >
                    {/* Group Header */}
                    <div
                      onClick={handleSelectGroup}
                      className="group flex items-center justify-between px-1.5 py-1 text-xs cursor-pointer select-none"
                      title={
                        memberIds.length > 0
                          ? '点击选中该分组内所有构件（按住 Ctrl/Cmd 可多选）'
                          : '空分组'
                      }
                    >
                      <div className="flex items-center gap-1 min-w-0 flex-1">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleGroupCollapsed(grp.id);
                          }}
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
                            onClick={(e) => e.stopPropagation()}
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
                            onDoubleClick={(e) => {
                              e.stopPropagation();
                              setEditingGroupId(grp.id);
                              setGroupNameDraft(grp.name);
                            }}
                            className={`truncate font-medium cursor-pointer ${
                              allMembersSelected
                                ? 'text-sky-100'
                                : 'text-slate-200'
                            }`}
                            title="单击选中整组，双击重命名分组"
                          >
                            {grp.name}
                          </span>
                        )}
                        <span className="text-[10px] text-slate-500 shrink-0">
                          ({members.length})
                        </span>
                      </div>

                      <div
                        className="flex items-center gap-0.5 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {mode === 'design' && (
                          <button
                            onClick={() => duplicateGroup(grp.id)}
                            className="opacity-0 group-hover:opacity-100 p-0.5 text-slate-500 hover:text-sky-300"
                            title="整体复制分组（含组内构件与内部连接）"
                          >
                            <Copy className="w-3 h-3" />
                          </button>
                        )}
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
                          onClick={() => {
                            if (members.length === 0) {
                              deleteGroup(grp.id, false);
                            } else {
                              setPendingDeleteGroup({
                                id: grp.id,
                                name: grp.name,
                                memberCount: members.length,
                              });
                            }
                          }}
                          className="opacity-0 group-hover:opacity-100 p-0.5 text-slate-500 hover:text-rose-400"
                          title="删除分组"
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
                  if (!draggedPartId) return;
                  if (
                    selectedPartIdSet.has(draggedPartId) &&
                    selectedZoneParts.length > 1
                  ) {
                    batchSetPartsGroup(
                      selectedZoneParts.map((p) => p.id),
                      null
                    );
                  } else {
                    setPartGroup(draggedPartId, null);
                  }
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

      {/* Delete Group Confirmation Modal */}
      {pendingDeleteGroup && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-[2px]"
          onClick={() => setPendingDeleteGroup(null)}
        >
          <div
            className="w-80 rounded-xl bg-slate-900 border border-slate-700 shadow-2xl p-4 space-y-3.5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-slate-100">
                删除分组「{pendingDeleteGroup.name}」
              </h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                该分组内包含{' '}
                <span className="text-sky-300 font-mono font-medium">
                  {pendingDeleteGroup.memberCount}
                </span>{' '}
                个构件，请选择删除方式：
              </p>
            </div>

            <div className="space-y-2">
              <button
                type="button"
                onClick={() => {
                  deleteGroup(pendingDeleteGroup.id, false);
                  setPendingDeleteGroup(null);
                }}
                className="w-full px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-slate-100 transition text-left"
              >
                <div>仅删除分组（保留构件）</div>
                <div className="text-[10px] text-slate-400 font-normal mt-0.5">
                  组内构件将保留并移回「未分组」
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  deleteGroup(pendingDeleteGroup.id, true);
                  setPendingDeleteGroup(null);
                }}
                className="w-full px-3 py-2 rounded-lg bg-rose-950/70 hover:bg-rose-900/80 border border-rose-500/50 text-xs font-medium text-rose-200 transition text-left"
              >
                <div>删除分组及所有构件</div>
                <div className="text-[10px] text-rose-300/80 font-normal mt-0.5">
                  同时删除组内全部 {pendingDeleteGroup.memberCount}{' '}
                  个构件（支持 Ctrl+Z 撤销）
                </div>
              </button>
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => setPendingDeleteGroup(null)}
                className="px-3 py-1 rounded text-xs text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition"
              >
                取消
              </button>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
};

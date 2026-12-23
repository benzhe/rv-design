import React, { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import {
  Anchor,
  ArrowLeftFromLine,
  ArrowRightFromLine,
  Camera,
  CheckSquare,
  Copy,
  Crosshair,
  Eye,
  EyeOff,
  Layers,
  Link2,
  Move,
  Plus,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Ruler,
  Trash2,
  Type,
  Unlink,
  X,
} from 'lucide-react';
import { useDesignStore } from '../../store/useDesignStore';
import {
  AxisKey,
  DEFAULT_ACCESSORY_ZONE_FLOOR_COLOR,
  DEFAULT_ANNOTATION_FONT_SIZE,
  formatProfileSpecLabel,
  MAX_ANNOTATION_FONT_SIZE,
  MIN_ANNOTATION_FONT_SIZE,
  Part,
  PROFILE_PIVOT_ANCHOR_LABELS,
  ProfilePivotAnchor,
  ProfileSection,
  ProfileSlotFace,
  Vec3,
} from '../../types/design';
import {
  buildKinematicGraph,
  computeCabinetDoorBetweenPanels,
  computeCabinetDoorOnPanel,
  computeDrawerBetweenPanels,
  computeHinge180ParallelAlignment,
  getSocketPanelSpec,
  isHorizontalPanel,
} from '../../engine/kinematics';
import {
  ANNOTATION_COLOR_PRESETS,
  normalizeAnnotationFontSize,
  resolveMeasureAnnotation,
  round1Vec3,
} from '../../engine/annotations';
import { getMeasureTargetName } from '../../engine/measure';
import {
  buildLinkedPartMap,
  comparePartKeyAttributes,
  getAccessoryZoneSpacingMm,
  isPartVisibleInScene,
} from '../../engine/accessoryZones';

const PROFILE_FACE_META: ReadonlyArray<{
  face: ProfileSlotFace;
  localLabel: string;
  normal: [number, number, number];
}> = [
  { face: 'posY', localLabel: '+Y 面', normal: [0, 1, 0] },
  { face: 'negY', localLabel: '-Y 面', normal: [0, -1, 0] },
  { face: 'posZ', localLabel: '+Z 面', normal: [0, 0, 1] },
  { face: 'negZ', localLabel: '-Z 面', normal: [0, 0, -1] },
];

function getProfileFaceWorldDirLabel(
  rotationDeg: Vec3,
  normal: [number, number, number]
): string {
  const euler = new THREE.Euler(
    THREE.MathUtils.degToRad(rotationDeg[0]),
    THREE.MathUtils.degToRad(rotationDeg[1]),
    THREE.MathUtils.degToRad(rotationDeg[2]),
    'XYZ'
  );
  const v = new THREE.Vector3(...normal).applyEuler(euler);
  const ax = Math.abs(v.x);
  const ay = Math.abs(v.y);
  const az = Math.abs(v.z);
  if (ay >= ax && ay >= az) return v.y >= 0 ? '朝上' : '朝下';
  if (ax >= ay && ax >= az) return v.x >= 0 ? '朝右' : '朝左';
  return v.z >= 0 ? '朝后' : '朝前';
}

const COLOR_PRESETS: { hex: string; label: string }[] = [
  { hex: '#d6a976', label: '浅橡木' },
  { hex: '#c99763', label: '暖胡桃木' },
  { hex: '#8b5a2b', label: '深胡桃木' },
  { hex: '#fef3c7', label: '奶油米白' },
  { hex: '#f1f5f9', label: '白色烤漆板' },
  { hex: '#cbd5e1', label: '阳极氧化银铝' },
  { hex: '#94a3b8', label: '金属钛灰' },
  { hex: '#475569', label: '深灰布艺' },
  { hex: '#1e293b', label: '哑光炭黑' },
  { hex: '#93c5fd', label: '浅蓝标注' },
  { hex: '#38bdf8', label: '天蓝色' },
  { hex: '#6ee7b7', label: '浅绿标注' },
  { hex: '#0f766e', label: '墨绿软垫' },
  { hex: '#7c2d12', label: '棕皮软垫' },
  { hex: '#f59e0b', label: '琥珀黄' },
  { hex: '#fb923c', label: '活力橙' },
  { hex: '#f87171', label: '珊瑚红' },
  { hex: '#c084fc', label: '丁香紫' },
];

const NumInput: React.FC<{
  label: string;
  value: number;
  step?: number;
  max?: number;
  disabled?: boolean;
  onChange: (v: number) => void;
  onExceedMax?: (max: number) => void;
}> = ({ label, value, step = 10, max, disabled, onChange, onExceedMax }) => {
  const formatVal = (v: number) =>
    String(Number.isFinite(v) ? Math.round(v * 10) / 10 : 0);

  const [draft, setDraft] = useState<string>(() => formatVal(value));

  useEffect(() => {
    setDraft(formatVal(value));
  }, [value]);

  const commit = () => {
    const trimmed = draft.trim();
    const parsed = parseFloat(trimmed);
    if (trimmed === '' || Number.isNaN(parsed)) {
      setDraft(formatVal(value));
      return;
    }
    let rounded = Math.round(parsed * 10) / 10;
    if (max !== undefined && rounded > max) {
      rounded = max;
      onExceedMax?.(max);
    }
    const currentRounded = Math.round(value * 10) / 10;
    if (rounded !== currentRounded) {
      onChange(rounded);
    }
    setDraft(String(rounded));
  };

  return (
    <label className="flex flex-col gap-0.5">
      <span className="text-[10px] text-slate-400">{label}</span>
      <input
        type="number"
        step={step}
        disabled={disabled}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            commit();
            (e.currentTarget as HTMLInputElement).blur();
          } else if (e.key === 'Escape') {
            setDraft(formatVal(value));
            (e.currentTarget as HTMLInputElement).blur();
          }
        }}
        className="w-full bg-slate-950 border border-slate-700 focus:border-sky-500 rounded px-2 py-1 text-xs font-mono text-slate-100 outline-none disabled:opacity-50"
      />
    </label>
  );
};

export const RightInspector: React.FC = () => {
  const project = useDesignStore((s) => s.project);
  const mode = useDesignStore((s) => s.mode);
  const selectedPartId = useDesignStore((s) => s.selectedPartId);
  const selectedPartIds = useDesignStore((s) => s.selectedPartIds);
  const selectedHingeId = useDesignStore((s) => s.selectedHingeId);
  const selectedProfilePivotId = useDesignStore((s) => s.selectedProfilePivotId);
  const selectedAnnotationId = useDesignStore((s) => s.selectedAnnotationId);
  const activeZoneId = useDesignStore((s) => s.activeZoneId);
  const hingeAngles = useDesignStore((s) => s.hingeAngles);
  const profilePivotAngles = useDesignStore((s) => s.profilePivotAngles);
  const drawerPulls = useDesignStore((s) => s.drawerPulls);
  const cabinetDoorAngles = useDesignStore((s) => s.cabinetDoorAngles);

  const setActiveZone = useDesignStore((s) => s.setActiveZone);
  const focusCameraOnZone = useDesignStore((s) => s.focusCameraOnZone);
  const addAccessoryZone = useDesignStore((s) => s.addAccessoryZone);
  const updateAccessoryZone = useDesignStore((s) => s.updateAccessoryZone);
  const setAccessoryZoneSpacing = useDesignStore(
    (s) => s.setAccessoryZoneSpacing
  );
  const deleteAccessoryZone = useDesignStore((s) => s.deleteAccessoryZone);
  const linkParts = useDesignStore((s) => s.linkParts);
  const unlinkPart = useDesignStore((s) => s.unlinkPart);
  const quickCreateLinkedAccessoryPart = useDesignStore(
    (s) => s.quickCreateLinkedAccessoryPart
  );
  const quickCreateLinkedVanPart = useDesignStore(
    (s) => s.quickCreateLinkedVanPart
  );
  const setSelectedPartIds = useDesignStore((s) => s.setSelectedPartIds);
  const togglePartSelection = useDesignStore((s) => s.togglePartSelection);
  const batchSetPartsVisible = useDesignStore((s) => s.batchSetPartsVisible);
  const batchSetPartsGroup = useDesignStore((s) => s.batchSetPartsGroup);
  const batchMoveParts = useDesignStore((s) => s.batchMoveParts);
  const batchDeleteParts = useDesignStore((s) => s.batchDeleteParts);
  const batchQuickCreateLinkedAccessoryParts = useDesignStore(
    (s) => s.batchQuickCreateLinkedAccessoryParts
  );
  const batchQuickCreateLinkedVanParts = useDesignStore(
    (s) => s.batchQuickCreateLinkedVanParts
  );

  const [linkCandidateId, setLinkCandidateId] = useState<string>('');
  const [quickTargetZoneId, setQuickTargetZoneId] = useState<string>('');
  const [batchTargetGroupId, setBatchTargetGroupId] = useState<string>('');

  const setAnnotateTool = useDesignStore((s) => s.setAnnotateTool);
  const updateAnnotation = useDesignStore((s) => s.updateAnnotation);
  const deleteAnnotation = useDesignStore((s) => s.deleteAnnotation);
  const setAnnotationGroup = useDesignStore((s) => s.setAnnotationGroup);
  const setAnnotationFontSize = useDesignStore((s) => s.setAnnotationFontSize);
  const requestScreenshot = useDesignStore((s) => s.requestScreenshot);

  const updatePart = useDesignStore((s) => s.updatePart);
  const updateSeatConfig = useDesignStore((s) => s.updateSeatConfig);
  const updateSlideRailConfig = useDesignStore((s) => s.updateSlideRailConfig);
  const updateDrawerConfig = useDesignStore((s) => s.updateDrawerConfig);
  const setDrawerPull = useDesignStore((s) => s.setDrawerPull);
  const updateCabinetDoorConfig = useDesignStore((s) => s.updateCabinetDoorConfig);
  const setCabinetDoorAngle = useDesignStore((s) => s.setCabinetDoorAngle);
  const updateSocket86Config = useDesignStore((s) => s.updateSocket86Config);
  const updateSinkConfig = useDesignStore((s) => s.updateSinkConfig);
  const showToast = useDesignStore((s) => s.showToast);
  const setPartGroup = useDesignStore((s) => s.setPartGroup);
  const duplicatePart = useDesignStore((s) => s.duplicatePart);
  const deletePart = useDesignStore((s) => s.deletePart);
  const updateHinge = useDesignStore((s) => s.updateHinge);
  const setHinge180EdgeSide = useDesignStore((s) => s.setHinge180EdgeSide);
  const setDesignHingeAngle = useDesignStore((s) => s.setDesignHingeAngle);
  const commitHistorySnapshot = useDesignStore((s) => s.commitHistorySnapshot);
  const deleteHinge = useDesignStore((s) => s.deleteHinge);
  const addFastenerVan = useDesignStore((s) => s.addFastenerVan);
  const updateFastenerLabel = useDesignStore((s) => s.updateFastenerLabel);
  const deleteFastener = useDesignStore((s) => s.deleteFastener);
  const updateVanBounds = useDesignStore((s) => s.updateVanBounds);
  const setHingeAngle = useDesignStore((s) => s.setHingeAngle);
  const resetAssembly = useDesignStore((s) => s.resetAssembly);
  const selectPart = useDesignStore((s) => s.selectPart);
  const selectHinge = useDesignStore((s) => s.selectHinge);
  const selectProfilePivot = useDesignStore((s) => s.selectProfilePivot);
  const updateProfilePivot = useDesignStore((s) => s.updateProfilePivot);
  const setDesignProfilePivotAngle = useDesignStore(
    (s) => s.setDesignProfilePivotAngle
  );
  const setProfilePivotAngle = useDesignStore((s) => s.setProfilePivotAngle);
  const deleteProfilePivot = useDesignStore((s) => s.deleteProfilePivot);

  const kinematicGraph = useMemo(
    () => buildKinematicGraph(project.parts, project.hinges, project.fasteners),
    [project.parts, project.hinges, project.fasteners]
  );

  const selectedPart = project.parts.find((p) => p.id === selectedPartId);
  const selectedHinge = project.hinges.find((h) => h.id === selectedHingeId);
  const selectedProfilePivot = (project.profilePivots ?? []).find(
    (pv) => pv.id === selectedProfilePivotId
  );

  const accessoryZones = project.accessoryZones ?? [];
  const zonesById = useMemo(() => {
    const m = new Map<string, (typeof accessoryZones)[number]>();
    for (const z of accessoryZones) m.set(z.id, z);
    return m;
  }, [accessoryZones]);
  const linkedPartMap = useMemo(
    () => buildLinkedPartMap(project.partLinks),
    [project.partLinks]
  );
  const multiSelectedParts = useMemo(() => {
    if (selectedPartIds.length <= 1) return [];
    const idSet = new Set(selectedPartIds);
    return project.parts.filter((p) => idSet.has(p.id));
  }, [selectedPartIds, project.parts]);

  useEffect(() => {
    setLinkCandidateId('');
  }, [selectedPartId]);

  const partNameById = (id?: string) =>
    project.parts.find((p) => p.id === id)?.name ?? '未知构件';

  // === Annotate Mode Inspector ===
  if (mode === 'annotate') {
    const selectedAnn = (project.annotations ?? []).find(
      (a) => a.id === selectedAnnotationId
    );
    const annotationFontSize = normalizeAnnotationFontSize(
      project.annotationFontSize
    );

    if (!selectedAnn) {
      return (
        <aside className="w-72 bg-slate-900/95 border-l border-slate-800 p-3.5 overflow-y-auto shrink-0 space-y-4 z-10">
          <div className="flex items-center gap-2 text-xs font-semibold text-fuchsia-300 border-b border-slate-800 pb-2">
            <Ruler className="w-4 h-4" />
            <span>标注模式属性</span>
          </div>

          <div className="text-xs text-slate-400 leading-relaxed space-y-2 bg-slate-950/60 border border-slate-800 rounded-lg p-3">
            <p>在左侧列表或 3D 视口中点击任意标注即可编辑其内容、颜色及线条/标签位置。</p>
            <p className="text-[11px] text-slate-500">
              所有标注仅在标注模式下显示，不会干扰搭建与装配视图。
            </p>
          </div>

          {/* Global Annotation Font Size */}
          <div className="space-y-2 pt-2 border-t border-slate-800">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                标注文字大小（全局统一）
              </span>
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-mono text-fuchsia-300">
                  {annotationFontSize}px
                </span>
                {annotationFontSize !== DEFAULT_ANNOTATION_FONT_SIZE && (
                  <button
                    onClick={() =>
                      setAnnotationFontSize(DEFAULT_ANNOTATION_FONT_SIZE)
                    }
                    className="text-[10px] text-slate-400 hover:text-fuchsia-300 flex items-center gap-0.5"
                    title="恢复默认字号"
                  >
                    <RotateCcw className="w-2.5 h-2.5" />
                    默认
                  </button>
                )}
              </div>
            </div>

            <input
              type="range"
              min={MIN_ANNOTATION_FONT_SIZE}
              max={MAX_ANNOTATION_FONT_SIZE}
              step={1}
              value={annotationFontSize}
              onPointerDown={() => commitHistorySnapshot()}
              onTouchStart={() => commitHistorySnapshot()}
              onChange={(e) =>
                setAnnotationFontSize(Number(e.target.value), false)
              }
              className="w-full accent-fuchsia-500 cursor-pointer"
            />

            <div className="grid grid-cols-4 gap-1">
              {(
                [
                  [10, '小'],
                  [12, '中'],
                  [16, '大'],
                  [20, '特大'],
                ] as Array<[number, string]>
              ).map(([sz, lbl]) => (
                <button
                  key={sz}
                  onClick={() => setAnnotationFontSize(sz)}
                  className={`py-1 rounded text-[11px] border transition ${
                    annotationFontSize === sz
                      ? 'bg-fuchsia-600/25 border-fuchsia-400 text-fuchsia-100'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
            <p className="text-[10px] text-slate-500 leading-relaxed">
              统一调整所有测量标注与文本标注的文字大小，导出截图同步生效。
            </p>
          </div>

          <div className="space-y-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              快捷创建
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                onClick={() => setAnnotateTool('add-measure')}
                className="flex items-center justify-center gap-1.5 py-2 rounded bg-fuchsia-600/20 hover:bg-fuchsia-600/35 border border-fuchsia-500/45 text-xs text-fuchsia-200 transition"
              >
                <Ruler className="w-3.5 h-3.5" />
                测量标注
              </button>
              <button
                onClick={() => setAnnotateTool('add-text')}
                className="flex items-center justify-center gap-1.5 py-2 rounded bg-sky-600/20 hover:bg-sky-600/35 border border-sky-500/45 text-xs text-sky-200 transition"
              >
                <Type className="w-3.5 h-3.5" />
                文本标注
              </button>
            </div>
          </div>

          <div className="space-y-2 pt-2 border-t border-slate-800">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              导出截图（自动隐藏网格与坐标轴）
            </span>
            <div className="grid grid-cols-1 gap-1.5">
              <button
                onClick={() => requestScreenshot('download')}
                className="flex items-center justify-center gap-1.5 py-2 rounded bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/45 text-xs text-emerald-200 transition"
              >
                <Camera className="w-3.5 h-3.5" />
                截图并下载 PNG
              </button>
              <button
                onClick={() => requestScreenshot('clipboard')}
                className="flex items-center justify-center gap-1.5 py-2 rounded bg-slate-800/80 hover:bg-slate-700 border border-slate-700 text-xs text-slate-200 transition"
              >
                <Copy className="w-3.5 h-3.5" />
                截图并复制到剪贴板
              </button>
            </div>
          </div>
        </aside>
      );
    }

    const partsById = new Map<string, Part>();
    for (const p of project.parts) partsById.set(p.id, p);
    const resolvedMeasure =
      selectedAnn.kind === 'measure'
        ? resolveMeasureAnnotation(selectedAnn, partsById, project.van)
        : null;

    return (
      <aside className="w-72 bg-slate-900/95 border-l border-slate-800 p-3.5 overflow-y-auto shrink-0 space-y-4 z-10">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-fuchsia-300">
            {selectedAnn.kind === 'measure' ? (
              <Ruler className="w-4 h-4" />
            ) : (
              <Type className="w-4 h-4 text-sky-300" />
            )}
            <span>
              {selectedAnn.kind === 'measure' ? '测量标注' : '文本标注'}
            </span>
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={() =>
                updateAnnotation(selectedAnn.id, {
                  visible: !selectedAnn.visible,
                })
              }
              className="p-1 rounded text-slate-300 hover:bg-slate-800"
              title={selectedAnn.visible ? '隐藏标注' : '显示标注'}
            >
              {selectedAnn.visible ? (
                <Eye className="w-3.5 h-3.5" />
              ) : (
                <EyeOff className="w-3.5 h-3.5 text-slate-500" />
              )}
            </button>
            <button
              onClick={() => deleteAnnotation(selectedAnn.id)}
              className="p-1 rounded text-rose-400 hover:bg-rose-500/15"
              title="删除标注"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Name */}
        <div>
          <span className="text-[10px] text-slate-400">标注名称</span>
          <input
            type="text"
            value={selectedAnn.name}
            onChange={(e) =>
              updateAnnotation(selectedAnn.id, { name: e.target.value })
            }
            className="mt-1 w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-xs text-slate-100 outline-none focus:border-fuchsia-500"
          />
        </div>

        {/* Annotation Group selector */}
        {(project.annotationGroups?.length ?? 0) > 0 && (
          <div>
            <span className="text-[10px] text-slate-400">所属分组</span>
            <select
              value={selectedAnn.groupId ?? ''}
              onChange={(e) =>
                setAnnotationGroup(selectedAnn.id, e.target.value || null)
              }
              className="mt-1 w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-xs text-slate-100 outline-none focus:border-fuchsia-500"
            >
              <option value="">未分组</option>
              {(project.annotationGroups ?? []).map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Direct-drag hint */}
        <div className="bg-slate-950/70 border border-slate-800 rounded-lg px-2.5 py-2 flex items-start gap-1.5 text-[11px] text-slate-400 leading-relaxed">
          <Move className="w-3.5 h-3.5 text-fuchsia-300 shrink-0 mt-0.5" />
          <span>
            {selectedAnn.kind === 'measure'
              ? '按住文本标签可沿测量轴线滑动；按住线条中点圆球可平移测量线。'
              : '按住文本框可直接拖动位置；按住引线起点圆球可移动锚点。'}
          </span>
        </div>

        {/* Color Presets */}
        <div>
          <span className="text-[10px] text-slate-400">标注颜色</span>
          <div className="mt-1.5 flex items-center gap-2">
            {ANNOTATION_COLOR_PRESETS.map((hex) => (
              <button
                key={hex}
                onClick={() => updateAnnotation(selectedAnn.id, { color: hex })}
                className={`w-6 h-6 rounded-full border-2 transition ${selectedAnn.color === hex
                    ? 'border-white scale-110'
                    : 'border-slate-700 hover:scale-105'
                  }`}
                style={{ backgroundColor: hex }}
                title={hex}
              />
            ))}
          </div>
        </div>

        {/* Measure-specific Controls */}
        {selectedAnn.kind === 'measure' && (
          <>
            <div className="bg-slate-950/70 border border-slate-800 rounded-lg p-2.5 space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">目标 A</span>
                <span className="text-slate-200 truncate max-w-[165px]">
                  {getMeasureTargetName(selectedAnn.targetA, project.parts)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">目标 B</span>
                <span className="text-slate-200 truncate max-w-[165px]">
                  {getMeasureTargetName(selectedAnn.targetB, project.parts)}
                </span>
              </div>
              {resolvedMeasure && (
                <>
                  <div className="flex justify-between pt-1 border-t border-slate-800">
                    <span className="text-slate-500">最短距离</span>
                    <span className="font-mono font-bold text-fuchsia-300">
                      {resolvedMeasure.measure.distanceMm} mm
                    </span>
                  </div>
                  <div className="text-[10px] font-mono text-slate-400 text-right">
                    ΔX {resolvedMeasure.measure.deltaMm[0]} · ΔY{' '}
                    {resolvedMeasure.measure.deltaMm[1]} · ΔZ{' '}
                    {resolvedMeasure.measure.deltaMm[2]}
                  </div>
                </>
              )}
            </div>

            <div className="space-y-2">
              <div>
                <span className="text-[10px] text-slate-400">
                  标签前缀说明（可选）
                </span>
                <input
                  type="text"
                  placeholder="例如：净高 / 过道宽"
                  value={selectedAnn.customPrefix ?? ''}
                  onChange={(e) =>
                    updateAnnotation(selectedAnn.id, {
                      customPrefix: e.target.value,
                    })
                  }
                  className="mt-1 w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-xs text-slate-100 outline-none focus:border-fuchsia-500"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(selectedAnn.showDelta)}
                  onChange={(e) =>
                    updateAnnotation(selectedAnn.id, {
                      showDelta: e.target.checked,
                    })
                  }
                  className="accent-fuchsia-500"
                />
                <span>标签中显示 ΔX / ΔY / ΔZ 分量</span>
              </label>
            </div>

            {/* Line offset */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] text-slate-400">
                  测量线偏移 (CAD 引出线, mm)
                </span>
                <button
                  onClick={() =>
                    updateAnnotation(selectedAnn.id, {
                      lineOffsetMm: [0, 0, 0],
                    })
                  }
                  className="text-[10px] text-slate-400 hover:text-fuchsia-300 flex items-center gap-0.5"
                >
                  <RotateCcw className="w-2.5 h-2.5" />
                  复位
                </button>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(['X', 'Y', 'Z'] as const).map((lbl, idx) => (
                  <NumInput
                    key={lbl}
                    label={lbl}
                    value={selectedAnn.lineOffsetMm[idx]}
                    step={10}
                    onChange={(v) => {
                      const next = [...selectedAnn.lineOffsetMm] as Vec3;
                      next[idx] = v;
                      updateAnnotation(selectedAnn.id, { lineOffsetMm: next });
                    }}
                  />
                ))}
              </div>
            </div>

            {/* Label axial offset (constrained to dimension line axis) */}
            {resolvedMeasure && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] text-slate-400">
                    标签轴向偏移 (沿测量线, mm)
                  </span>
                  <button
                    onClick={() =>
                      updateAnnotation(selectedAnn.id, {
                        labelOffsetMm: [0, 0, 0],
                      })
                    }
                    className="text-[10px] text-slate-400 hover:text-fuchsia-300 flex items-center gap-0.5"
                  >
                    <RotateCcw className="w-2.5 h-2.5" />
                    居中
                  </button>
                </div>
                <NumInput
                  label="轴向偏移"
                  value={resolvedMeasure.axialOffsetMm}
                  step={10}
                  onChange={(v) => {
                    const d = resolvedMeasure.axisDir;
                    updateAnnotation(selectedAnn.id, {
                      labelOffsetMm: round1Vec3([d[0] * v, d[1] * v, d[2] * v]),
                    });
                  }}
                />
              </div>
            )}
          </>
        )}

        {/* Text-specific Controls */}
        {selectedAnn.kind === 'text' && (
          <>
            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={selectedAnn.showLeader}
                onChange={(e) =>
                  updateAnnotation(selectedAnn.id, {
                    showLeader: e.target.checked,
                  })
                }
                className="accent-sky-500"
              />
              <span>显示引线与锚点</span>
            </label>

            <div className="space-y-1.5">
              <span className="text-[10px] text-slate-400">文本框位置 (mm)</span>
              <div className="grid grid-cols-3 gap-1.5">
                {(['X', 'Y', 'Z'] as const).map((lbl, idx) => (
                  <NumInput
                    key={lbl}
                    label={lbl}
                    value={selectedAnn.labelPosMm[idx]}
                    step={10}
                    onChange={(v) => {
                      const next = [...selectedAnn.labelPosMm] as Vec3;
                      next[idx] = v;
                      updateAnnotation(selectedAnn.id, { labelPosMm: next });
                    }}
                  />
                ))}
              </div>
            </div>

            {selectedAnn.showLeader && (
              <div className="space-y-1.5">
                <span className="text-[10px] text-slate-400">引线锚点位置 (mm)</span>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['X', 'Y', 'Z'] as const).map((lbl, idx) => (
                    <NumInput
                      key={lbl}
                      label={lbl}
                      value={selectedAnn.anchorMm[idx]}
                      step={10}
                      onChange={(v) => {
                        const next = [...selectedAnn.anchorMm] as Vec3;
                        next[idx] = v;
                        updateAnnotation(selectedAnn.id, { anchorMm: next });
                      }}
                    />
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </aside>
    );
  }

  // === Hinge Inspector (90° & 180°) ===
  if (selectedHinge) {
    const is180 = selectedHinge.maxAngle === 180;
    const maxAngle = is180 ? 180 : 90;
    const curAngle =
      mode === 'assembly'
        ? hingeAngles[selectedHinge.id] ?? selectedHinge.designAngle
        : selectedHinge.designAngle;
    const oh = kinematicGraph.orientedHingesById.get(selectedHinge.id);

    const partAObj = project.parts.find((p) => p.id === selectedHinge.partAId);
    const partBObj = project.parts.find((p) => p.id === selectedHinge.partBId);
    const parallelInfo =
      is180 && partAObj && partBObj
        ? computeHinge180ParallelAlignment(
            partAObj,
            partBObj,
            selectedHinge.edgeSide ?? 1
          )
        : null;

    return (
      <aside className="w-72 bg-slate-900/95 border-l border-slate-800 p-3.5 overflow-y-auto shrink-0 space-y-4 z-10">
        <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
          <div
            className={`flex items-center gap-1.5 font-semibold text-xs ${
              is180 ? 'text-teal-300' : 'text-amber-300'
            }`}
          >
            <RefreshCw className="w-4 h-4" />
            <span>{is180 ? '180° 旋转连接件' : '90° 合页连接件'}</span>
          </div>
          {mode === 'design' && (
            <button
              onClick={() => deleteHinge(selectedHinge.id)}
              className="p-1 rounded text-slate-400 hover:text-rose-400 hover:bg-slate-800"
              title="删除连接件"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="space-y-3">
          <div>
            <span className="text-[10px] text-slate-400">名称</span>
            <input
              type="text"
              disabled={mode === 'assembly'}
              value={selectedHinge.name}
              onChange={(e) =>
                updateHinge(selectedHinge.id, { name: e.target.value })
              }
              className="mt-0.5 w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-xs text-slate-100 outline-none focus:border-sky-500 disabled:opacity-60"
            />
          </div>

          <div className="bg-slate-950/70 rounded p-2.5 border border-slate-800 text-[11px] space-y-1.5">
            <div className="flex justify-between">
              <span className="text-slate-500">铝型材 A</span>
              <span className="text-slate-200 truncate max-w-[150px]">
                {partNameById(selectedHinge.partAId)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">铝型材 B</span>
              <span className="text-slate-200 truncate max-w-[150px]">
                {partNameById(selectedHinge.partBId)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">默认初始角度</span>
              <span className="text-sky-300 font-mono">
                {selectedHinge.designAngle}°
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">旋转开合范围</span>
              <span
                className={`font-mono ${
                  is180 ? 'text-teal-300' : 'text-amber-300'
                }`}
              >
                0° ~ {maxAngle}°
              </span>
            </div>
          </div>

          {/* 180° Parallel Connector: Choose which of the 2 connecting edges is the rotation center */}
          {is180 && (
            <div className="bg-slate-950/80 border border-teal-500/30 rounded-lg p-2.5 space-y-2">
              <span className="text-[11px] font-medium text-teal-200 block">
                旋转中心（选择两条连接边之一）
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    [1, parallelInfo?.edgeLabels.pos ?? '连接边 1'],
                    [-1, parallelInfo?.edgeLabels.neg ?? '连接边 2'],
                  ] as Array<[1 | -1, string]>
                ).map(([edge, label]) => {
                  const active = (selectedHinge.edgeSide ?? 1) === edge;
                  return (
                    <button
                      key={edge}
                      type="button"
                      disabled={mode === 'assembly'}
                      onClick={() => setHinge180EdgeSide(selectedHinge.id, edge)}
                      className={`px-2 py-1.5 rounded text-[11px] border text-center transition disabled:opacity-50 ${
                        active
                          ? 'bg-teal-600/30 border-teal-400 text-teal-100 font-medium'
                          : 'bg-slate-900 border-slate-700 text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
              {mode === 'assembly' && (
                <p className="text-[10px] text-slate-500">
                  连接边切换请在搭建模式下操作。
                </p>
              )}
            </div>
          )}

          {/* Which profile rotates ('A' or 'B') */}
          <div>
            <span className="text-[10px] text-slate-400 block mb-1">
              支持旋转的铝型材（另一根保持静止）
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  ['A', partNameById(selectedHinge.partAId)],
                  ['B', partNameById(selectedHinge.partBId)],
                ] as const
              ).map(([side, name]) => {
                const active = (selectedHinge.rotatingPart ?? 'B') === side;
                return (
                  <button
                    key={side}
                    onClick={() =>
                      updateHinge(selectedHinge.id, { rotatingPart: side })
                    }
                    className={`px-2 py-1.5 rounded text-[11px] border truncate text-left transition ${active
                      ? 'bg-sky-600/30 border-sky-400 text-sky-100 font-medium'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:bg-slate-800'
                      }`}
                    title={`指定铝型材 ${side}（${name}）支持旋转`}
                  >
                    {side}: {name}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Angle Control (works in BOTH Design Mode & Assembly Mode!) */}
          <div
            className={`rounded-lg p-3 space-y-2.5 border ${
              is180
                ? 'bg-teal-950/30 border-teal-500/40'
                : 'bg-amber-950/30 border-amber-500/40'
            }`}
          >
            <div className="flex items-center justify-between">
              <span
                className={`text-xs font-medium ${
                  is180 ? 'text-teal-200' : 'text-amber-200'
                }`}
              >
                {mode === 'assembly' ? '旋转角度' : '旋转角度（联动旋转）'}
              </span>
              <span
                className={`text-sm font-mono font-bold ${
                  is180 ? 'text-teal-300' : 'text-amber-300'
                }`}
              >
                {curAngle.toFixed(1)}°
              </span>
            </div>
            {oh?.isLocked ? (
              <p className="text-[11px] text-rose-300">
                该连接件两端已被刚性固定件锁死，无法旋转。
              </p>
            ) : (
              <>
                <input
                  type="range"
                  min={0}
                  max={maxAngle}
                  step={1}
                  value={curAngle}
                  onPointerDown={() => {
                    if (mode === 'design') commitHistorySnapshot();
                  }}
                  onChange={(e) => {
                    const val = parseFloat(e.target.value);
                    if (mode === 'assembly') {
                      setHingeAngle(selectedHinge.id, val);
                    } else {
                      setDesignHingeAngle(selectedHinge.id, val, false);
                    }
                  }}
                  className={`w-full cursor-pointer ${
                    is180 ? 'accent-teal-500' : 'accent-amber-500'
                  }`}
                />
                <div className="grid grid-cols-5 gap-1">
                  {(is180 ? [0, 45, 90, 135, 180] : [0, 30, 45, 60, 90]).map(
                    (preset) => (
                      <button
                        key={preset}
                        onClick={() => {
                          if (mode === 'assembly') {
                            setHingeAngle(selectedHinge.id, preset);
                          } else {
                            setDesignHingeAngle(selectedHinge.id, preset, true);
                          }
                        }}
                        className={`py-1 rounded bg-slate-900 border border-slate-700 text-[10px] font-mono text-slate-200 transition ${
                          is180
                            ? 'hover:bg-teal-600/40'
                            : 'hover:bg-amber-600/40'
                        }`}
                      >
                        {preset}°
                      </button>
                    )
                  )}
                </div>
              </>
            )}
          </div>

          {mode === 'design' && !is180 && (
            <>
              {/* Rotation Axis */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[10px] text-slate-400">旋转轴方向</span>
                  <button
                    onClick={() =>
                      updateHinge(selectedHinge.id, {
                        direction: selectedHinge.direction === 1 ? -1 : 1,
                      })
                    }
                    className="text-[10px] text-amber-300 hover:text-amber-200 underline"
                  >
                    反转开合方向 ({selectedHinge.direction === 1 ? '正向' : '反向'})
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['x', 'y', 'z'] as AxisKey[]).map((ax) => (
                    <button
                      key={ax}
                      onClick={() => updateHinge(selectedHinge.id, { axis: ax })}
                      className={`py-1.5 rounded text-xs font-mono border transition ${selectedHinge.axis === ax
                        ? 'bg-amber-600/30 border-amber-400 text-amber-200'
                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:bg-slate-800'
                        }`}
                    >
                      {ax.toUpperCase()} 轴
                    </button>
                  ))}
                </div>
              </div>

              {/* Pivot local offset on part A */}
              <div>
                <span className="text-[10px] text-slate-400 block mb-1">
                  合页轴心（相对型材 A 局部坐标 mm）
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['X', 'Y', 'Z'] as const).map((lbl, idx) => (
                    <NumInput
                      key={lbl}
                      label={lbl}
                      step={5}
                      value={selectedHinge.pivotLocalA[idx]}
                      onChange={(v) => {
                        const next = [...selectedHinge.pivotLocalA] as Vec3;
                        next[idx] = v;
                        updateHinge(selectedHinge.id, { pivotLocalA: next });
                      }}
                    />
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </aside>
    );
  }

  // === Profile Pivot Inspector ===
  if (selectedProfilePivot) {
    const isAssembly = mode === 'assembly';
    const hostProfile = project.parts.find(
      (p) => p.id === selectedProfilePivot.partId
    );
    const gid = kinematicGraph.partToGroupId.get(selectedProfilePivot.partId);
    const group = gid ? kinematicGraph.groupsById.get(gid) : undefined;
    const isLocked = Boolean(group?.isFixedToVan);
    const currentAngle = isAssembly
      ? profilePivotAngles[selectedProfilePivot.id] ??
        selectedProfilePivot.designAngle
      : selectedProfilePivot.designAngle;

    const secY = hostProfile?.size[1] ?? 30;
    const secZ = hostProfile?.size[2] ?? 30;
    const maxSec = Math.max(secY, secZ, 1);
    const boxW = Math.round((secZ / maxSec) * 96);
    const boxH = Math.round((secY / maxSec) * 96);

    const anchorNodes: Array<{
      key: ProfilePivotAnchor;
      xPct: number;
      yPct: number;
    }> = [
      { key: 'posY-negZ', xPct: 0, yPct: 0 },
      { key: 'posY-posZ', xPct: 100, yPct: 0 },
      { key: 'center', xPct: 50, yPct: 50 },
      { key: 'negY-negZ', xPct: 0, yPct: 100 },
      { key: 'negY-posZ', xPct: 100, yPct: 100 },
    ];

    const linkedCount = Math.max(0, (group?.partIds.length ?? 1) - 1);

    return (
      <aside className="w-72 bg-slate-900/95 border-l border-slate-800 p-3.5 overflow-y-auto shrink-0 space-y-4 z-10">
        <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
          <div className="flex items-center gap-1.5 text-purple-300 font-semibold text-xs">
            <RotateCw className="w-3.5 h-3.5" />
            <span>截面旋转加工件</span>
          </div>
          {!isAssembly && (
            <button
              onClick={() => deleteProfilePivot(selectedProfilePivot.id)}
              className="p-1 rounded text-slate-400 hover:text-rose-400 hover:bg-slate-800"
              title="删除截面旋转加工件"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="space-y-3">
          <div>
            <span className="text-[10px] text-slate-400">名称</span>
            <input
              type="text"
              disabled={isAssembly}
              value={selectedProfilePivot.name}
              onChange={(e) =>
                updateProfilePivot(selectedProfilePivot.id, {
                  name: e.target.value,
                })
              }
              className="mt-0.5 w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-xs text-slate-100 outline-none focus:border-purple-500 disabled:opacity-60"
            />
          </div>

          <div className="bg-slate-950/70 rounded p-2.5 border border-slate-800 text-[11px] space-y-1.5">
            <div className="flex justify-between items-center gap-2">
              <span className="text-slate-500 shrink-0">关联铝型材</span>
              <button
                type="button"
                onClick={() => selectPart(selectedProfilePivot.partId)}
                className="text-sky-300 hover:text-sky-200 truncate text-right underline decoration-sky-500/40"
                title="点击选中该铝型材"
              >
                {partNameById(selectedProfilePivot.partId)}
              </button>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">旋转轴方向</span>
              <span className="text-slate-200">沿型材长度方向</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">当前支点</span>
              <span className="text-purple-300 font-mono">
                {PROFILE_PIVOT_ANCHOR_LABELS[selectedProfilePivot.anchor]}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">联动绑定构件</span>
              <span className="text-emerald-300 font-mono">{linkedCount} 个</span>
            </div>
          </div>

          {/* 2D Cross-Section 5-Point Anchor Selector */}
          <div className="bg-slate-950/80 border border-slate-800 rounded-lg p-3 space-y-2">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-300 font-medium">旋转支点（截面四角 / 中心）</span>
              <span className="text-[10px] font-mono text-slate-500">
                {Math.round(secY)}×{Math.round(secZ)}
              </span>
            </div>

            <div className="flex flex-col items-center py-2">
              <span className="text-[9px] font-mono text-slate-500 mb-1.5">+Y</span>
              <div className="flex items-center gap-2">
                <span className="text-[9px] font-mono text-slate-500">-Z</span>
                <div
                  className="relative rounded border-2 border-slate-600 bg-slate-800/70"
                  style={{ width: `${boxW}px`, height: `${boxH}px` }}
                >
                  {/* Crosshair guides */}
                  <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-px bg-slate-700/80 pointer-events-none" />
                  <div className="absolute inset-y-0 left-1/2 -translate-x-1/2 w-px bg-slate-700/80 pointer-events-none" />

                  {anchorNodes.map((node) => {
                    const active = selectedProfilePivot.anchor === node.key;
                    return (
                      <button
                        key={node.key}
                        type="button"
                        disabled={isAssembly}
                        onClick={() =>
                          updateProfilePivot(selectedProfilePivot.id, {
                            anchor: node.key,
                          })
                        }
                        title={PROFILE_PIVOT_ANCHOR_LABELS[node.key]}
                        style={{
                          left: `${node.xPct}%`,
                          top: `${node.yPct}%`,
                        }}
                        className={`absolute -translate-x-1/2 -translate-y-1/2 w-4 h-4 rounded-full border-2 transition disabled:cursor-not-allowed ${
                          active
                            ? 'bg-purple-500 border-white scale-115 shadow-lg shadow-purple-500/50 z-10'
                            : 'bg-slate-900 border-slate-400 hover:border-purple-300 hover:bg-purple-900/60'
                        }`}
                      />
                    );
                  })}
                </div>
                <span className="text-[9px] font-mono text-slate-500">+Z</span>
              </div>
              <span className="text-[9px] font-mono text-slate-500 mt-1.5">-Y</span>
            </div>

            {isAssembly && (
              <p className="text-[10px] text-slate-500 leading-relaxed">
                支点位置请在搭建模式下切换，装配模式下仅调节旋转角度。
              </p>
            )}
          </div>

          {/* Angle Control (-180° ~ 180°) */}
          <div className="bg-slate-950/80 border border-purple-500/30 rounded-lg p-3 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-purple-200 font-medium">
                {isAssembly ? '装配旋转角度' : '旋转角度（联动旋转）'}
              </span>
              <span className="font-mono font-semibold text-purple-300">
                {currentAngle.toFixed(1)}°
              </span>
            </div>

            {isLocked ? (
              <p className="text-[11px] text-rose-400 leading-relaxed">
                该铝型材所在组件已被标注为「固定到车体」，无法旋转。
              </p>
            ) : (
              <>
                <input
                  type="range"
                  min={-180}
                  max={180}
                  step={1}
                  value={currentAngle}
                  onChange={(e) => {
                    const val = parseFloat(e.target.value);
                    if (isAssembly) {
                      setProfilePivotAngle(selectedProfilePivot.id, val);
                    } else {
                      setDesignProfilePivotAngle(
                        selectedProfilePivot.id,
                        val,
                        false
                      );
                    }
                  }}
                  onMouseUp={() => {
                    if (!isAssembly) commitHistorySnapshot();
                  }}
                  onTouchEnd={() => {
                    if (!isAssembly) commitHistorySnapshot();
                  }}
                  className="w-full accent-purple-500 cursor-pointer"
                />

                <NumInput
                  label="精确角度 (°)"
                  step={1}
                  max={180}
                  value={currentAngle}
                  onChange={(val) => {
                    if (isAssembly) {
                      setProfilePivotAngle(selectedProfilePivot.id, val);
                    } else {
                      setDesignProfilePivotAngle(
                        selectedProfilePivot.id,
                        val,
                        true
                      );
                    }
                  }}
                />

                <div className="grid grid-cols-7 gap-1">
                  {[-180, -90, -45, 0, 45, 90, 180].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        if (isAssembly) {
                          setProfilePivotAngle(selectedProfilePivot.id, preset);
                        } else {
                          setDesignProfilePivotAngle(
                            selectedProfilePivot.id,
                            preset,
                            true
                          );
                        }
                      }}
                      className="py-1 rounded bg-slate-900 hover:bg-purple-600/40 border border-slate-700 text-[9px] font-mono text-slate-200 transition"
                    >
                      {preset}°
                    </button>
                  ))}
                </div>

                <p className="text-[10px] text-slate-400 leading-relaxed">
                  {isAssembly
                    ? '装配模式下绕所选截面角/中心自由旋转，刚性绑定的构件会同步联动。'
                    : '搭建模式下调整角度会实时旋转该铝型材及所有「构件间固定」绑定的构件。'}
                </p>
              </>
            )}
          </div>
        </div>
      </aside>
    );
  }

  // === Multi-Select Batch Inspector ===
  if (multiSelectedParts.length > 1) {
    const isAssembly = mode === 'assembly';
    const selectedIds = multiSelectedParts.map((p) => p.id);
    const activeZoneParts = project.parts.filter(
      (p) => (p.zoneId ?? null) === activeZoneId
    );
    const allVisible = multiSelectedParts.every((p) => p.visible);
    const allHidden = multiSelectedParts.every((p) => !p.visible);
    const eligibleVanParts =
      activeZoneId === null
        ? multiSelectedParts.filter(
            (p) => !p.zoneId && !linkedPartMap.has(p.id)
          )
        : [];
    const eligibleAccParts =
      activeZoneId !== null
        ? multiSelectedParts.filter(
            (p) => Boolean(p.zoneId) && !linkedPartMap.has(p.id)
          )
        : [];
    const resolvedTargetZoneId =
      quickTargetZoneId &&
      accessoryZones.some((z) => z.id === quickTargetZoneId)
        ? quickTargetZoneId
        : accessoryZones[0]?.id ?? '';

    return (
      <aside className="w-72 bg-slate-900/95 border-l border-slate-800 p-3.5 overflow-y-auto shrink-0 space-y-4 z-10">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-sky-300">
            <CheckSquare className="w-3.5 h-3.5" />
            <span>批量操作（已选 {multiSelectedParts.length} 项）</span>
          </div>
          <div className="flex items-center gap-2 text-[11px]">
            <button
              type="button"
              onClick={() =>
                setSelectedPartIds(activeZoneParts.map((p) => p.id))
              }
              className="text-slate-400 hover:text-sky-300"
            >
              全选
            </button>
            <button
              type="button"
              onClick={() => setSelectedPartIds([])}
              className="text-slate-400 hover:text-slate-100"
            >
              清空
            </button>
          </div>
        </div>

        {/* Batch Collective Move (Design Mode) */}
        {!isAssembly && (() => {
          const n = multiSelectedParts.length;
          const centerMm: Vec3 = [
            Math.round(
              (multiSelectedParts.reduce((acc, p) => acc + p.position[0], 0) /
                n) *
                10
            ) / 10,
            Math.round(
              (multiSelectedParts.reduce((acc, p) => acc + p.position[1], 0) /
                n) *
                10
            ) / 10,
            Math.round(
              (multiSelectedParts.reduce((acc, p) => acc + p.position[2], 0) /
                n) *
                10
            ) / 10,
          ];
          return (
            <div className="space-y-1.5">
              <span className="text-[11px] font-semibold text-slate-300 block">
                整体中心位置 (mm)
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                {(['X (左右)', 'Y (高度)', 'Z (前后)'] as const).map(
                  (lbl, idx) => (
                    <NumInput
                      key={lbl}
                      label={lbl}
                      step={10}
                      value={centerMm[idx]}
                      onChange={(v) => {
                        const delta: Vec3 = [0, 0, 0];
                        delta[idx] = Math.round((v - centerMm[idx]) * 10) / 10;
                        batchMoveParts(selectedIds, delta, true);
                      }}
                    />
                  )
                )}
              </div>
              <p className="text-[10px] text-slate-500">
                也可直接在 3D 视口中拖动坐标轴整体移动所选构件
              </p>
            </div>
          );
        })()}

        {/* Quick create to accessory zone (van cabin + design mode) */}
        {activeZoneId === null && !isAssembly && (
          <div className="bg-slate-950/75 rounded-lg p-2.5 border border-emerald-500/40 space-y-2">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold text-emerald-300 flex items-center gap-1">
                <ArrowRightFromLine className="w-3.5 h-3.5" />
                快速创建到配件区
              </span>
              <span className="text-[10px] text-slate-400">
                可创建 {eligibleVanParts.length} 项
              </span>
            </div>

            {accessoryZones.length > 1 && (
              <select
                value={resolvedTargetZoneId}
                onChange={(e) => setQuickTargetZoneId(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-[11px] text-slate-200 outline-none focus:border-emerald-500"
              >
                {accessoryZones.map((z) => (
                  <option key={z.id} value={z.id}>
                    目标：{z.name}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              disabled={eligibleVanParts.length === 0}
              onClick={() =>
                batchQuickCreateLinkedAccessoryParts(
                  selectedIds,
                  resolvedTargetZoneId || undefined
                )
              }
              className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded bg-emerald-600/25 hover:bg-emerald-600/40 border border-emerald-500/50 text-xs text-emerald-100 disabled:opacity-40 transition"
            >
              <ArrowRightFromLine className="w-3.5 h-3.5" />
              <span>
                {eligibleVanParts.length > 0
                  ? `批量创建并绑定 (${eligibleVanParts.length})`
                  : '所选构件均已绑定'}
              </span>
            </button>
          </div>
        )}

        {/* Quick copy to van cabin (accessory zone + design mode) */}
        {activeZoneId !== null && !isAssembly && (
          <div className="bg-slate-950/75 rounded-lg p-2.5 border border-emerald-500/40 space-y-2">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold text-emerald-300 flex items-center gap-1">
                <ArrowLeftFromLine className="w-3.5 h-3.5" />
                一键复制到车厢
              </span>
              <span className="text-[10px] text-slate-400">
                可复制 {eligibleAccParts.length} 项
              </span>
            </div>

            <button
              type="button"
              disabled={eligibleAccParts.length === 0}
              onClick={() => batchQuickCreateLinkedVanParts(selectedIds)}
              className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded bg-emerald-600/25 hover:bg-emerald-600/40 border border-emerald-500/50 text-xs text-emerald-100 disabled:opacity-40 transition"
            >
              <ArrowLeftFromLine className="w-3.5 h-3.5" />
              <span>
                {eligibleAccParts.length > 0
                  ? `批量复制到车厢并绑定 (${eligibleAccParts.length})`
                  : '所选构件均已绑定'}
              </span>
            </button>
          </div>
        )}

        {/* Batch Move to Group */}
        {(() => {
          const zoneGroups = (project.groups ?? []).filter(
            (g) => (g.zoneId ?? null) === activeZoneId
          );
          const resolvedGroupId =
            batchTargetGroupId === '' ||
            zoneGroups.some((g) => g.id === batchTargetGroupId)
              ? batchTargetGroupId
              : '';
          return (
            <div className="space-y-1.5">
              <span className="text-[11px] font-semibold text-slate-300 block">
                批量移入分组
              </span>
              <div className="flex items-center gap-1.5">
                <select
                  value={resolvedGroupId}
                  onChange={(e) => setBatchTargetGroupId(e.target.value)}
                  className="flex-1 min-w-0 bg-slate-950 border border-slate-700 rounded px-2 py-1 text-xs text-slate-200 outline-none focus:border-sky-500"
                >
                  <option value="">未分组</option>
                  {zoneGroups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() =>
                    batchSetPartsGroup(selectedIds, resolvedGroupId || null)
                  }
                  className="px-2.5 py-1 rounded bg-sky-600/25 hover:bg-sky-600/40 border border-sky-500/50 text-xs text-sky-100 shrink-0 transition"
                >
                  移动
                </button>
              </div>
            </div>
          );
        })()}

        {/* Visibility & Delete batch actions */}
        <div className="space-y-2">
          <span className="text-[11px] font-semibold text-slate-300 block">
            显示与删除
          </span>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              disabled={allVisible}
              onClick={() => batchSetPartsVisible(selectedIds, true)}
              className="flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-slate-200 disabled:opacity-40 transition"
            >
              <Eye className="w-3.5 h-3.5 text-sky-300" />
              <span>全部显示</span>
            </button>
            <button
              type="button"
              disabled={allHidden}
              onClick={() => batchSetPartsVisible(selectedIds, false)}
              className="flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-slate-200 disabled:opacity-40 transition"
            >
              <EyeOff className="w-3.5 h-3.5 text-slate-400" />
              <span>全部隐藏</span>
            </button>
          </div>

          {!isAssembly && (
            <button
              type="button"
              onClick={() => batchDeleteParts(selectedIds)}
              className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded bg-rose-950/60 hover:bg-rose-900/75 border border-rose-500/45 text-xs text-rose-200 transition"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>批量删除选中构件 ({multiSelectedParts.length})</span>
            </button>
          )}
        </div>

        {/* Selected items list */}
        <div className="space-y-1.5 pt-2 border-t border-slate-800">
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>已选构件列表</span>
            <span className="text-[10px] text-slate-500">点击名称单选</span>
          </div>
          <div className="space-y-1 max-h-72 overflow-y-auto pr-0.5">
            {multiSelectedParts.map((p) => {
              const isLinked = linkedPartMap.has(p.id);
              return (
                <div
                  key={p.id}
                  className="group flex items-center justify-between gap-1.5 px-2 py-1 rounded bg-slate-950/70 border border-slate-800/90 text-xs"
                >
                  <button
                    type="button"
                    onClick={() => selectPart(p.id)}
                    className="flex items-center gap-1.5 min-w-0 flex-1 text-left hover:text-sky-200"
                    title="点击切换为单独选中此构件"
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-sm border border-white/15 shrink-0"
                      style={{ backgroundColor: p.color }}
                    />
                    <span
                      className={`truncate ${
                        !p.visible
                          ? 'line-through text-slate-500'
                          : 'text-slate-200'
                      }`}
                    >
                      {p.name}
                    </span>
                  </button>
                  <div className="flex items-center gap-1 shrink-0">
                    {isLinked && (
                      <span title="已绑定配件区构件">
                        <Link2 className="w-3 h-3 text-emerald-400" />
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => togglePartSelection(p.id)}
                      className="p-0.5 text-slate-500 hover:text-slate-200"
                      title="移出多选"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </aside>
    );
  }

  // === Part Inspector ===
  if (selectedPart) {
    // When currently working in an accessory zone, clicking a van cabin part opens a
    // read-only card that ONLY allows quick-creating it into the active accessory zone.
    if (!selectedPart.zoneId && activeZoneId !== null) {
      const activeZone = zonesById.get(activeZoneId);
      const linkedPartnerId = linkedPartMap.get(selectedPart.id);
      const linkedPartner = linkedPartnerId
        ? project.parts.find((p) => p.id === linkedPartnerId)
        : undefined;
      const partnerZoneName = linkedPartner?.zoneId
        ? zonesById.get(linkedPartner.zoneId)?.name ?? '配件区'
        : '车厢';

      return (
        <aside className="w-72 bg-slate-900/95 border-l border-slate-800 p-3.5 overflow-y-auto shrink-0 space-y-4 z-10">
          <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
            <span className="text-xs font-semibold text-sky-300">
              车厢构件（只读）
            </span>
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-400">
              非当前空间
            </span>
          </div>

          <div className="bg-slate-950/75 rounded-lg p-3 border border-slate-800 space-y-2">
            <div className="flex items-center gap-2">
              <span
                className="w-3 h-3 rounded-sm border border-white/20 shrink-0"
                style={{ backgroundColor: selectedPart.color }}
              />
              <span className="text-xs font-medium text-slate-100 truncate">
                {selectedPart.name}
              </span>
            </div>
            <div className="text-[11px] text-slate-400 font-mono">
              尺寸：{Math.round(selectedPart.size[0])} ×{' '}
              {Math.round(selectedPart.size[1])} ×{' '}
              {Math.round(selectedPart.size[2])} mm
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed pt-1 border-t border-slate-800/80">
              当前操作空间为「
              <span className="text-emerald-300">
                {activeZone?.name ?? '配件区'}
              </span>
              」，车厢内构件处于只读状态，仅支持快速创建到配件区。
            </p>
          </div>

          {linkedPartner ? (
            <div className="bg-emerald-950/35 border border-emerald-500/40 rounded-lg p-2.5 space-y-2">
              <div className="text-[11px] text-emerald-200">
                已一对一绑定：{partnerZoneName} · {linkedPartner.name}
              </div>
              <button
                type="button"
                onClick={() => {
                  const targetZ = linkedPartner.zoneId ?? null;
                  if (targetZ) {
                    const z = zonesById.get(targetZ);
                    if (z && !z.visible) {
                      updateAccessoryZone(z.id, { visible: true });
                    }
                  }
                  setActiveZone(targetZ);
                  selectPart(linkedPartner.id);
                  focusCameraOnZone(targetZ);
                }}
                className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded bg-emerald-600/25 hover:bg-emerald-600/40 border border-emerald-500/50 text-xs text-emerald-100 transition"
              >
                <Crosshair className="w-3.5 h-3.5" />
                <span>定位到已绑定的配件区构件</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() =>
                quickCreateLinkedAccessoryPart(selectedPart.id, activeZoneId)
              }
              className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-medium text-white shadow transition"
            >
              <ArrowRightFromLine className="w-3.5 h-3.5" />
              <span>快速创建到「{activeZone?.name ?? '当前配件区'}」并绑定</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              const pid = selectedPart.id;
              setActiveZone(null);
              selectPart(pid);
            }}
            className="w-full px-2.5 py-1.5 rounded bg-slate-800/80 hover:bg-slate-700 border border-slate-700 text-[11px] text-slate-300 transition"
          >
            切换至「车厢」空间以编辑此构件
          </button>
        </aside>
      );
    }

    const isAssembly = mode === 'assembly';
    const relatedFasteners = project.fasteners.filter(
      (f) => f.partAId === selectedPart.id || f.partBId === selectedPart.id
    );
    const hasVanFastener = relatedFasteners.some(
      (f) => f.kind === 'van' && f.partAId === selectedPart.id
    );
    const gid = kinematicGraph.partToGroupId.get(selectedPart.id);
    const group = gid ? kinematicGraph.groupsById.get(gid) : undefined;
    const parentHinge = group?.parentHingeId
      ? project.hinges.find((h) => h.id === group.parentHingeId)
      : undefined;
    const groupProfilePivots = (project.profilePivots ?? []).filter(
      (pv) => group?.partIds.includes(pv.partId)
    );

    return (
      <aside className="w-72 bg-slate-900/95 border-l border-slate-800 p-3.5 overflow-y-auto shrink-0 space-y-4 z-10">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
          <span className="text-xs font-semibold text-sky-300">
            {selectedPart.type === 'panel'
              ? '板材属性'
              : selectedPart.type === 'profile'
                ? '铝型材属性'
                : selectedPart.type === 'angle-aluminum'
                  ? '角铝属性'
                  : selectedPart.type === 'seat-single'
                  ? '单人座椅属性'
                  : selectedPart.type === 'seat-double'
                    ? '双人座椅属性'
                    : selectedPart.type === 'bathroom'
                      ? '卫生间属性（百褶浴帘）'
                      : selectedPart.type === 'slide-rail'
                        ? '嵌入式滑轨属性'
                        : selectedPart.type === 'drawer'
                          ? '抽屉属性'
                          : selectedPart.type === 'cabinet-door'
                            ? selectedPart.cabinetDoorConfig?.mountMode === 'panel'
                              ? '柜门属性（面板开孔）'
                              : '柜门属性'
                            : selectedPart.type === 'socket-86'
                              ? '组合插座属性'
                              : selectedPart.type === 'sink'
                                ? '水槽属性（台面开孔）'
                                : selectedPart.type === 'overhead-bag'
                          ? '吊顶收纳包属性（吸顶）'
                          : '软垫属性'}
          </span>
          {!isAssembly && (
            <div className="flex items-center gap-1">
              <button
                onClick={() => duplicatePart(selectedPart.id)}
                className="p-1 rounded text-slate-400 hover:text-sky-300 hover:bg-slate-800"
                title="复制构件"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => deletePart(selectedPart.id)}
                className="p-1 rounded text-slate-400 hover:text-rose-400 hover:bg-slate-800"
                title="删除构件"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Assembly status badge */}
        <div className="bg-slate-950/70 rounded p-2 border border-slate-800 text-[11px] flex items-center justify-between">
          <span className="text-slate-400">装配约束状态</span>
          {selectedPart.type === 'drawer' ? (
            <span className="text-sky-300 font-medium">↔ 抽屉滑轨可抽拉</span>
          ) : selectedPart.type === 'cabinet-door' ? (
            <span className="text-sky-300 font-medium">⟳ 柜门铰链可开合</span>
          ) : group?.isFixedToVan ? (
            <span className="text-rose-300 font-medium">🔒 已固定到车体</span>
          ) : group?.parentHingeId && groupProfilePivots.length > 0 ? (
            <span className="text-purple-300 font-medium">⟳ 合页 + 截面自由旋转</span>
          ) : group?.parentHingeId ? (
            <span className="text-amber-300 font-medium">⟳ 合页联动可旋转</span>
          ) : groupProfilePivots.length > 0 ? (
            <span className="text-purple-300 font-medium">⟳ 截面旋转可自由转动</span>
          ) : (
            <span className="text-slate-400 font-medium">⏸ 静止（无合页/旋转件）</span>
          )}
        </div>

        {/* Accessory Zone Link Card (Strict 1-to-1 Binding) */}
        {(() => {
          const isAccPart = Boolean(selectedPart.zoneId);
          const partZoneName = selectedPart.zoneId
            ? zonesById.get(selectedPart.zoneId)?.name ?? '配件区'
            : '车厢';
          const linkedPartnerId = linkedPartMap.get(selectedPart.id);
          const linkedPartner = linkedPartnerId
            ? project.parts.find((p) => p.id === linkedPartnerId)
            : undefined;
          const partnerZoneName = linkedPartner?.zoneId
            ? zonesById.get(linkedPartner.zoneId)?.name ?? '配件区'
            : '车厢';
          const partnerVisible = linkedPartner
            ? isPartVisibleInScene(linkedPartner, zonesById)
            : false;

          const candidateParts = project.parts.filter((p) => {
            if (p.id === selectedPart.id) return false;
            if (linkedPartMap.has(p.id)) return false;
            return isAccPart ? !p.zoneId : Boolean(p.zoneId);
          });

          const selectedCandidate = candidateParts.find(
            (p) => p.id === linkCandidateId
          );
          const candidateCheck = selectedCandidate
            ? comparePartKeyAttributes(selectedPart, selectedCandidate)
            : null;

          return (
            <div className="bg-slate-950/75 rounded-lg p-2.5 border border-emerald-500/35 space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-emerald-300 flex items-center gap-1">
                  <Link2 className="w-3.5 h-3.5" />
                  构件关联绑定
                </span>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                  所在：{partZoneName}
                </span>
              </div>

              {linkedPartner ? (
                <div className="space-y-2">
                  <div className="text-[11px] bg-emerald-950/40 border border-emerald-500/40 rounded p-2 space-y-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-slate-400 shrink-0">已绑定构件</span>
                      <span className="text-emerald-200 font-medium truncate">
                        {partnerZoneName} · {linkedPartner.name}
                      </span>
                    </div>
                    {!partnerVisible && (
                      <div className="text-[10px] text-amber-300">
                        提示：关联构件当前已隐藏
                      </div>
                    )}
                    <p className="text-[10px] text-slate-400 leading-relaxed">
                      修改名称、颜色、尺寸与结构参数将双向同步；位置、旋转、可见性与分组各自独立。
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        const targetZ = linkedPartner.zoneId ?? null;
                        if (targetZ) {
                          const z = zonesById.get(targetZ);
                          if (z && !z.visible) {
                            updateAccessoryZone(z.id, { visible: true });
                          }
                        }
                        setActiveZone(targetZ);
                        selectPart(linkedPartner.id);
                        focusCameraOnZone(targetZ);
                      }}
                      className="flex-1 flex items-center justify-center gap-1 px-2 py-1 rounded bg-emerald-600/25 hover:bg-emerald-600/40 border border-emerald-500/50 text-[11px] text-emerald-100 transition"
                    >
                      <Crosshair className="w-3 h-3" />
                      <span>定位关联构件</span>
                    </button>
                    {!isAssembly && (
                      <button
                        type="button"
                        onClick={() => unlinkPart(selectedPart.id)}
                        className="flex items-center justify-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-rose-900/50 border border-slate-700 hover:border-rose-500/50 text-[11px] text-slate-300 hover:text-rose-200 transition"
                        title="解除一对一绑定关系"
                      >
                        <Unlink className="w-3 h-3" />
                        <span>解绑</span>
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                !isAssembly && (
                  <div className="space-y-2">
                    {/* Quick create into accessory zone (van part) or copy to van cabin (accessory part) */}
                    {!isAccPart ? (
                      <div className="space-y-1.5">
                        {accessoryZones.length > 1 && (
                          <select
                            value={quickTargetZoneId || accessoryZones[0]?.id || ''}
                            onChange={(e) => setQuickTargetZoneId(e.target.value)}
                            className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-[11px] text-slate-200 outline-none focus:border-emerald-500"
                          >
                            {accessoryZones.map((z) => (
                              <option key={z.id} value={z.id}>
                                目标：{z.name}
                              </option>
                            ))}
                          </select>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            quickCreateLinkedAccessoryPart(
                              selectedPart.id,
                              quickTargetZoneId || accessoryZones[0]?.id
                            )
                          }
                          className="w-full flex items-center justify-center gap-1.5 px-2 py-1.5 rounded bg-emerald-600/25 hover:bg-emerald-600/40 border border-emerald-500/50 text-[11px] text-emerald-100 transition"
                        >
                          <ArrowRightFromLine className="w-3.5 h-3.5" />
                          <span>快速创建到配件区并绑定</span>
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          quickCreateLinkedVanPart(selectedPart.id)
                        }
                        className="w-full flex items-center justify-center gap-1.5 px-2 py-1.5 rounded bg-emerald-600/25 hover:bg-emerald-600/40 border border-emerald-500/50 text-[11px] text-emerald-100 transition"
                      >
                        <ArrowLeftFromLine className="w-3.5 h-3.5" />
                        <span>一键复制到车厢并绑定</span>
                      </button>
                    )}

                    {/* Manual 1-to-1 link selector */}
                    <div className="space-y-1.5 pt-1 border-t border-slate-800/80">
                      <span className="text-[10px] text-slate-400 block">
                        {isAccPart
                          ? '绑定到车厢构件（需关键属性完全一致）'
                          : '或绑定到已有配件区构件'}
                      </span>
                      <select
                        value={linkCandidateId}
                        onChange={(e) => setLinkCandidateId(e.target.value)}
                        className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-[11px] text-slate-200 outline-none focus:border-emerald-500"
                      >
                        <option value="">
                          {candidateParts.length === 0
                            ? isAccPart
                              ? '暂无可绑定的车厢构件'
                              : '暂无可绑定的配件区构件'
                            : '-- 选择目标构件 --'}
                        </option>
                        {candidateParts.map((c) => {
                          const chk = comparePartKeyAttributes(selectedPart, c);
                          const zLabel = c.zoneId
                            ? `[${zonesById.get(c.zoneId)?.name ?? '配件区'}] `
                            : '';
                          return (
                            <option key={c.id} value={c.id}>
                              {chk.equal ? '✓ ' : '✗ '}
                              {zLabel}
                              {c.name}
                            </option>
                          );
                        })}
                      </select>

                      {selectedCandidate && candidateCheck && !candidateCheck.equal && (
                        <div className="text-[10px] text-rose-300 bg-rose-950/40 border border-rose-500/40 rounded px-2 py-1">
                          关键属性不一致（{candidateCheck.diffs.join('、')}），禁止关联
                        </div>
                      )}

                      <button
                        type="button"
                        disabled={!linkCandidateId}
                        onClick={() => {
                          if (!linkCandidateId) return;
                          const ok = linkParts(selectedPart.id, linkCandidateId);
                          if (ok) setLinkCandidateId('');
                        }}
                        className="w-full flex items-center justify-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-emerald-600/30 border border-slate-700 hover:border-emerald-500/50 text-[11px] text-slate-200 disabled:opacity-40 transition"
                      >
                        <Link2 className="w-3 h-3" />
                        <span>建立关联绑定</span>
                      </button>
                    </div>
                  </div>
                )
              )}
            </div>
          );
        })()}

        {/* If in Assembly mode and controlled by a parent hinge, show quick angle slider */}
        {isAssembly && parentHinge && (
          <div className="bg-amber-950/30 border border-amber-500/40 rounded-lg p-2.5 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-amber-200 truncate">{parentHinge.name}</span>
              <span className="font-mono font-semibold text-amber-300">
                {(hingeAngles[parentHinge.id] ?? parentHinge.designAngle).toFixed(0)}°
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={parentHinge.maxAngle ?? 90}
              step={1}
              value={hingeAngles[parentHinge.id] ?? parentHinge.designAngle}
              onChange={(e) =>
                setHingeAngle(parentHinge.id, parseFloat(e.target.value))
              }
              className="w-full accent-amber-500 cursor-pointer"
            />
          </div>
        )}

        {/* If controlled by a ProfilePivot in the same rigid group, show quick angle slider */}
        {groupProfilePivots.length > 0 && (
          <div className="space-y-2">
            {groupProfilePivots.map((pv) => {
              const curAng = isAssembly
                ? profilePivotAngles[pv.id] ?? pv.designAngle
                : pv.designAngle;
              return (
                <div
                  key={pv.id}
                  className="bg-purple-950/30 border border-purple-500/40 rounded-lg p-2.5 space-y-2"
                >
                  <div className="flex items-center justify-between text-xs gap-2">
                    <button
                      type="button"
                      onClick={() => selectProfilePivot(pv.id)}
                      className="text-purple-200 hover:text-purple-100 truncate text-left underline decoration-purple-500/40"
                      title="点击进入截面旋转加工件设置"
                    >
                      {pv.name} ({PROFILE_PIVOT_ANCHOR_LABELS[pv.anchor]})
                    </button>
                    <span className="font-mono font-semibold text-purple-300 shrink-0">
                      {curAng.toFixed(0)}°
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-180}
                    max={180}
                    step={1}
                    disabled={Boolean(group?.isFixedToVan)}
                    value={curAng}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      if (isAssembly) {
                        setProfilePivotAngle(pv.id, val);
                      } else {
                        setDesignProfilePivotAngle(pv.id, val, false);
                      }
                    }}
                    onMouseUp={() => {
                      if (!isAssembly) commitHistorySnapshot();
                    }}
                    onTouchEnd={() => {
                      if (!isAssembly) commitHistorySnapshot();
                    }}
                    className="w-full accent-purple-500 cursor-pointer disabled:opacity-40"
                  />
                </div>
              );
            })}
          </div>
        )}

        {/* Name & Group */}
        <div className="space-y-2">
          <div>
            <span className="text-[10px] text-slate-400">构件名称</span>
            <input
              type="text"
              disabled={isAssembly}
              value={selectedPart.name}
              onChange={(e) =>
                updatePart(selectedPart.id, { name: e.target.value })
              }
              className="mt-0.5 w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-xs text-slate-100 outline-none focus:border-sky-500 disabled:opacity-60"
            />
          </div>

          <div>
            <span className="text-[10px] text-slate-400">所属分组</span>
            <select
              value={selectedPart.groupId ?? ''}
              onChange={(e) =>
                setPartGroup(selectedPart.id, e.target.value || null)
              }
              className="mt-0.5 w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-xs text-slate-100 outline-none focus:border-sky-500"
            >
              <option value="">未分组</option>
              {(project.groups ?? [])
                .filter(
                  (g) => (g.zoneId ?? null) === (selectedPart.zoneId ?? null)
                )
                .map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
            </select>
          </div>
        </div>

        {/* Dimensions */}
        <div className="space-y-2">
          <span className="text-[11px] font-semibold text-slate-300 block">
            尺寸规格 (mm)
          </span>
          {selectedPart.type === 'angle-aluminum' ? (
            (() => {
              const cfg = selectedPart.angleAluminumConfig ?? {
                shortLeg: Math.max(5, selectedPart.size[1] || 20),
                longLeg: Math.max(5, selectedPart.size[2] || 30),
                thickness: 2,
              };
              const maxThick = Math.min(cfg.shortLeg, cfg.longLeg);

              return (
                <div className="space-y-2">
                  <NumInput
                    label="角铝长度 (mm)"
                    step={10}
                    disabled={isAssembly}
                    value={selectedPart.size[0]}
                    onChange={(v) =>
                      updatePart(selectedPart.id, {
                        size: [Math.max(20, v), cfg.shortLeg, cfg.longLeg],
                      })
                    }
                  />

                  <div className="grid grid-cols-2 gap-1.5">
                    <NumInput
                      label="短边长度 (mm)"
                      step={5}
                      disabled={isAssembly}
                      value={cfg.shortLeg}
                      onChange={(v) =>
                        updatePart(selectedPart.id, {
                          angleAluminumConfig: {
                            ...cfg,
                            shortLeg: Math.max(5, v),
                          },
                        })
                      }
                    />
                    <NumInput
                      label="长边长度 (mm)"
                      step={5}
                      disabled={isAssembly}
                      value={cfg.longLeg}
                      onChange={(v) =>
                        updatePart(selectedPart.id, {
                          angleAluminumConfig: {
                            ...cfg,
                            longLeg: Math.max(5, v),
                          },
                        })
                      }
                    />
                  </div>

                  <NumInput
                    label="厚度 (mm)"
                    step={0.5}
                    max={maxThick}
                    disabled={isAssembly}
                    value={cfg.thickness}
                    onChange={(v) =>
                      updatePart(selectedPart.id, {
                        angleAluminumConfig: {
                          ...cfg,
                          thickness: Math.max(0.5, Math.min(maxThick, v)),
                        },
                      })
                    }
                  />

                  {!isAssembly && (
                    <button
                      type="button"
                      onClick={() => {
                        const nextRot: Vec3 = [
                          (selectedPart.rotation[0] + 90) % 360,
                          selectedPart.rotation[1],
                          selectedPart.rotation[2],
                        ];
                        updatePart(selectedPart.id, { rotation: nextRot });
                      }}
                      className="w-full py-1 rounded bg-slate-950 hover:bg-slate-800 border border-sky-500/40 text-[11px] text-sky-300 transition"
                    >
                      截面翻转 90°
                    </button>
                  )}
                </div>
              );
            })()
          ) : selectedPart.type === 'profile' ? (
            <div className="space-y-2">
              <div className="grid grid-cols-4 gap-1">
                {(['2020', '3030', '3060', '4040'] as ProfileSection[]).map((sec) => (
                  <button
                    key={sec}
                    disabled={isAssembly}
                    onClick={() =>
                      updatePart(selectedPart.id, { profileSection: sec })
                    }
                    className={`py-1 rounded text-[11px] font-mono border transition disabled:opacity-50 ${selectedPart.profileSection === sec
                      ? 'bg-sky-600/30 border-sky-400 text-sky-200'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:bg-slate-800'
                      }`}
                  >
                    {sec}
                  </button>
                ))}
              </div>
              {selectedPart.profileSection === '3060' && !isAssembly && (
                <button
                  onClick={() => {
                    const nextRot: Vec3 = [
                      (selectedPart.rotation[0] + 90) % 360,
                      selectedPart.rotation[1],
                      selectedPart.rotation[2],
                    ];
                    updatePart(selectedPart.id, { rotation: nextRot });
                  }}
                  className="w-full py-1 rounded bg-slate-950 hover:bg-slate-800 border border-sky-500/40 text-[11px] text-sky-300 transition"
                >
                  截面翻转 90°（30×60 ↔ 60×30）
                </button>
              )}
              <NumInput
                label="型材长度 (mm)"
                step={10}
                disabled={isAssembly}
                value={selectedPart.size[0]}
                onChange={(v) =>
                  updatePart(selectedPart.id, {
                    size: [Math.max(20, v), selectedPart.size[1], selectedPart.size[2]],
                  })
                }
              />

              {/* Sealed T-slot faces control (2020N1 / 3030N2 / N3 / N4) */}
              {(() => {
                const sec = selectedPart.profileSection ?? '3030';
                const sealedSet = new Set<ProfileSlotFace>(
                  selectedPart.profileSealedFaces ?? []
                );
                const specLabel = formatProfileSpecLabel(
                  sec,
                  selectedPart.profileSealedFaces
                );
                const isN2Opposite =
                  sealedSet.size === 2 &&
                  ((sealedSet.has('posY') && sealedSet.has('negY')) ||
                    (sealedSet.has('posZ') && sealedSet.has('negZ')));
                const specSuffix =
                  sealedSet.size === 0
                    ? '标准四面开槽'
                    : sealedSet.size === 2
                      ? isN2Opposite
                        ? '对面封槽'
                        : '邻面封槽'
                      : sealedSet.size === 4
                        ? '四面全封'
                        : `${sealedSet.size} 面封槽`;

                const toggleFace = (face: ProfileSlotFace) => {
                  const next = new Set(sealedSet);
                  if (next.has(face)) next.delete(face);
                  else next.add(face);
                  updatePart(selectedPart.id, {
                    profileSealedFaces: Array.from(next),
                  });
                };

                const presets: Array<{ label: string; faces: ProfileSlotFace[] }> = [
                  { label: '全开', faces: [] },
                  { label: 'N1', faces: ['posY'] },
                  { label: 'N2邻', faces: ['posY', 'posZ'] },
                  { label: 'N2对', faces: ['posY', 'negY'] },
                  { label: 'N3', faces: ['posY', 'negY', 'posZ'] },
                  { label: '全封', faces: ['posY', 'negY', 'posZ', 'negZ'] },
                ];

                return (
                  <div className="bg-slate-950/70 border border-slate-800 rounded-lg p-2 space-y-2">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-300 font-medium">封槽设置</span>
                      <span className="font-mono text-sky-300">
                        {specLabel}
                        <span className="text-[10px] text-slate-400 font-sans ml-1">
                          ({specSuffix})
                        </span>
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      {PROFILE_FACE_META.map(({ face, localLabel, normal }) => {
                        const isSealed = sealedSet.has(face);
                        const worldDir = getProfileFaceWorldDirLabel(
                          selectedPart.rotation,
                          normal
                        );
                        return (
                          <button
                            key={face}
                            type="button"
                            disabled={isAssembly}
                            onClick={() => toggleFace(face)}
                            className={`flex items-center justify-between px-2 py-1 rounded text-[11px] border transition disabled:opacity-50 ${
                              isSealed
                                ? 'bg-sky-600/25 border-sky-400 text-sky-100 font-medium'
                                : 'bg-slate-900/80 border-slate-800 text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                            }`}
                            title={`点击切换 ${localLabel}（当前${worldDir}）为封槽或开槽`}
                          >
                            <span className="font-mono">
                              {localLabel}
                              <span className="text-[10px] text-slate-400 font-sans ml-1">
                                {worldDir}
                              </span>
                            </span>
                            <span
                              className={`text-[10px] ${
                                isSealed ? 'text-sky-300' : 'text-slate-500'
                              }`}
                            >
                              {isSealed ? '封槽' : '开槽'}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="grid grid-cols-6 gap-1">
                      {presets.map((preset) => {
                        const isMatch =
                          preset.faces.length === sealedSet.size &&
                          preset.faces.every((f) => sealedSet.has(f));
                        return (
                          <button
                            key={preset.label}
                            type="button"
                            disabled={isAssembly}
                            onClick={() =>
                              updatePart(selectedPart.id, {
                                profileSealedFaces: preset.faces,
                              })
                            }
                            className={`py-0.5 rounded text-[10px] font-mono border transition disabled:opacity-50 ${
                              isMatch
                                ? 'bg-sky-600/30 border-sky-400 text-sky-200'
                                : 'bg-slate-900 border-slate-800 text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                            }`}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}
              {!isAssembly && (
                <div>
                  <span className="text-[10px] text-slate-400 block mb-1">
                    快速朝向
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        ['沿 X 轴', [0, 0, 0]],
                        ['沿 Y 轴 (竖)', [0, 0, 90]],
                        ['沿 Z 轴', [0, 90, 0]],
                      ] as Array<[string, Vec3]>
                    ).map(([label, rot]) => (
                      <button
                        key={label}
                        onClick={() =>
                          updatePart(selectedPart.id, { rotation: rot })
                        }
                        className="py-1 rounded bg-slate-950 hover:bg-slate-800 border border-slate-800 text-[10px] text-slate-300"
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : selectedPart.type === 'seat-single' ||
            selectedPart.type === 'seat-double' ? (
            (() => {
              const cfg = selectedPart.seatConfig ?? {
                seatWidth: selectedPart.size[0],
                seatHeight: 420,
                seatDepth: 480,
                backrestHeight: 620,
                foldedFlat: false,
              };
              return (
                <div className="space-y-2.5">
                  {/* Fold-flat toggle (works in both Design & Assembly modes) */}
                  <div className="bg-indigo-950/35 border border-indigo-500/40 rounded-lg p-2.5 space-y-2">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-indigo-200 font-medium">座椅状态</span>
                      <span className="font-mono text-indigo-300">
                        {cfg.foldedFlat ? '趴平（靠背压坐垫）' : '正常坐姿'}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        onClick={() =>
                          updateSeatConfig(selectedPart.id, { foldedFlat: false })
                        }
                        className={`py-1.5 rounded text-xs border transition ${!cfg.foldedFlat
                          ? 'bg-indigo-600 border-indigo-400 text-white font-medium'
                          : 'bg-slate-950 border-slate-800 text-slate-400 hover:bg-slate-800'
                          }`}
                      >
                        正常坐姿
                      </button>
                      <button
                        onClick={() =>
                          updateSeatConfig(selectedPart.id, { foldedFlat: true })
                        }
                        className={`py-1.5 rounded text-xs border transition ${cfg.foldedFlat
                          ? 'bg-indigo-600 border-indigo-400 text-white font-medium'
                          : 'bg-slate-950 border-slate-800 text-slate-400 hover:bg-slate-800'
                          }`}
                      >
                        趴平状态
                      </button>
                    </div>
                    <div className="text-[10px] text-slate-400 font-mono flex justify-between">
                      <span>总长(Z): {Math.round(selectedPart.size[2])} mm</span>
                      <span>总高(Y): {Math.round(selectedPart.size[1])} mm</span>
                    </div>
                  </div>

                  {/* 4 Seat Dimensions */}
                  <div className="grid grid-cols-2 gap-1.5">
                    <NumInput
                      label="宽度 (mm)"
                      step={10}
                      disabled={isAssembly}
                      value={cfg.seatWidth}
                      onChange={(v) =>
                        updateSeatConfig(selectedPart.id, {
                          seatWidth: Math.max(300, v),
                        })
                      }
                    />
                    <NumInput
                      label="坐高 (mm)"
                      step={10}
                      disabled={isAssembly}
                      value={cfg.seatHeight}
                      onChange={(v) =>
                        updateSeatConfig(selectedPart.id, {
                          seatHeight: Math.max(200, v),
                        })
                      }
                    />
                    <NumInput
                      label="坐深 (mm)"
                      step={10}
                      disabled={isAssembly}
                      value={cfg.seatDepth}
                      onChange={(v) =>
                        updateSeatConfig(selectedPart.id, {
                          seatDepth: Math.max(260, v),
                        })
                      }
                    />
                    <NumInput
                      label="靠背高度 (mm)"
                      step={10}
                      disabled={isAssembly}
                      value={cfg.backrestHeight}
                      onChange={(v) =>
                        updateSeatConfig(selectedPart.id, {
                          backrestHeight: Math.max(260, v),
                        })
                      }
                    />
                  </div>
                </div>
              );
            })()
          ) : selectedPart.type === 'bathroom' ? (
            (() => {
              const curtainState =
                selectedPart.bathroomConfig?.curtainState ?? 'expanded';
              const isFolded = curtainState === 'folded';
              return (
                <div className="space-y-2.5">
                  {/* Curtain state toggle (works in both Design & Assembly modes) */}
                  <div className="bg-cyan-950/35 border border-cyan-500/40 rounded-lg p-2.5 space-y-2">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-cyan-200 font-medium">浴帘状态</span>
                      <span className="font-mono text-cyan-300">
                        {isFolded ? '折叠模式（半宽）' : '展开模式（全宽）'}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          updatePart(selectedPart.id, {
                            bathroomConfig: { curtainState: 'expanded' },
                          })
                        }
                        className={`py-1.5 rounded text-xs border transition ${
                          !isFolded
                            ? 'bg-cyan-600 border-cyan-400 text-white font-medium'
                            : 'bg-slate-950 border-slate-800 text-slate-400 hover:bg-slate-800'
                        }`}
                      >
                        展开模式
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updatePart(selectedPart.id, {
                            bathroomConfig: { curtainState: 'folded' },
                          })
                        }
                        className={`py-1.5 rounded text-xs border transition ${
                          isFolded
                            ? 'bg-cyan-600 border-cyan-400 text-white font-medium'
                            : 'bg-slate-950 border-slate-800 text-slate-400 hover:bg-slate-800'
                        }`}
                      >
                        折叠模式
                      </button>
                    </div>
                    <div className="text-[10px] text-slate-400 font-mono flex justify-between">
                      <span>
                        底盘: {Math.round(selectedPart.size[0])}×
                        {Math.round(selectedPart.size[2])}
                      </span>
                      <span>
                        浴帘:{' '}
                        {Math.round(
                          isFolded
                            ? selectedPart.size[0] / 2
                            : selectedPart.size[0]
                        )}
                        ×{Math.round(selectedPart.size[2])}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5">
                    <NumInput
                      label="宽 X"
                      step={10}
                      disabled={isAssembly}
                      value={selectedPart.size[0]}
                      onChange={(v) => {
                        const next = [...selectedPart.size] as Vec3;
                        next[0] = Math.max(400, v);
                        updatePart(selectedPart.id, { size: next });
                      }}
                    />
                    <NumInput
                      label="高 Y (通高)"
                      step={10}
                      disabled={true}
                      value={project.van.height}
                      onChange={() => { }}
                    />
                    <NumInput
                      label="深 Z"
                      step={10}
                      disabled={isAssembly}
                      value={selectedPart.size[2]}
                      onChange={(v) => {
                        const next = [...selectedPart.size] as Vec3;
                        next[2] = Math.max(400, v);
                        updatePart(selectedPart.id, { size: next });
                      }}
                    />
                  </div>
                  <p className="text-[10px] text-cyan-300/80">
                    卫生间高度自动锁定为车厢高度（{project.van.height} mm），仅支持调整位置与长宽。
                  </p>
                </div>
              );
            })()
          ) : selectedPart.type === 'sink' && selectedPart.sinkConfig ? (
            (() => {
              const cfg = selectedPart.sinkConfig;
              return (
                <div className="space-y-2.5">
                  <div className="bg-slate-950/70 rounded p-2 border border-slate-800 text-[11px] flex justify-between">
                    <span className="text-slate-500">安装水平面板</span>
                    <span className="text-sky-300 truncate max-w-[140px]">
                      {partNameById(cfg.hostPanelId)}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <NumInput
                      label="外形宽度 (mm)"
                      step={10}
                      disabled={isAssembly}
                      value={cfg.outerWidth}
                      onChange={(v) =>
                        updateSinkConfig(selectedPart.id, {
                          outerWidth: Math.max(80, v),
                        })
                      }
                    />
                    <NumInput
                      label="外形长度 (mm)"
                      step={10}
                      disabled={isAssembly}
                      value={cfg.outerLength}
                      onChange={(v) =>
                        updateSinkConfig(selectedPart.id, {
                          outerLength: Math.max(80, v),
                        })
                      }
                    />
                    <NumInput
                      label="开槽宽度 (mm)"
                      step={10}
                      disabled={isAssembly}
                      value={cfg.cutoutWidth}
                      onChange={(v) =>
                        updateSinkConfig(selectedPart.id, {
                          cutoutWidth: Math.max(40, v),
                        })
                      }
                    />
                    <NumInput
                      label="开槽长度 (mm)"
                      step={10}
                      disabled={isAssembly}
                      value={cfg.cutoutLength}
                      onChange={(v) =>
                        updateSinkConfig(selectedPart.id, {
                          cutoutLength: Math.max(40, v),
                        })
                      }
                    />
                    <NumInput
                      label="整体高度 (mm)"
                      step={10}
                      disabled={isAssembly}
                      value={cfg.height}
                      onChange={(v) =>
                        updateSinkConfig(selectedPart.id, {
                          height: Math.max(40, v),
                        })
                      }
                    />
                    <div className="flex flex-col justify-end">
                      <label className="flex items-center gap-1.5 h-[26px] px-2 rounded bg-slate-950 border border-slate-700 text-[11px] text-slate-200 cursor-pointer">
                        <input
                          type="checkbox"
                          disabled={isAssembly}
                          checked={cfg.showFaucet}
                          onChange={(e) =>
                            updateSinkConfig(selectedPart.id, {
                              showFaucet: e.target.checked,
                            })
                          }
                          className="accent-cyan-400"
                        />
                        绘制水龙头
                      </label>
                    </div>
                  </div>

                  {/* Faucet hole side (上视角: 上 / 下 / 左 / 右) */}
                  <div className="space-y-1">
                    <span className="text-[10px] text-slate-400 block">
                      水龙头开孔方向（上视角两角双孔）
                    </span>
                    <div className="grid grid-cols-4 gap-1">
                      {(
                        [
                          ['top', '上'],
                          ['bottom', '下'],
                          ['left', '左'],
                          ['right', '右'],
                        ] as const
                      ).map(([side, label]) => (
                        <button
                          key={side}
                          type="button"
                          disabled={isAssembly}
                          onClick={() =>
                            updateSinkConfig(selectedPart.id, {
                              faucetSide: side,
                            })
                          }
                          className={`py-1 rounded text-[11px] border transition ${
                            cfg.faucetSide === side
                              ? 'bg-cyan-600/30 border-cyan-400 text-cyan-200 font-medium'
                              : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                          } disabled:opacity-50`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <NumInput
                      label="板面偏移 U (mm)"
                      step={10}
                      disabled={isAssembly}
                      value={cfg.offsetU}
                      onChange={(v) =>
                        updateSinkConfig(selectedPart.id, { offsetU: v })
                      }
                    />
                    <NumInput
                      label="板面偏移 V (mm)"
                      step={10}
                      disabled={isAssembly}
                      value={cfg.offsetV}
                      onChange={(v) =>
                        updateSinkConfig(selectedPart.id, { offsetV: v })
                      }
                    />
                  </div>

                  <p className="text-[10px] text-slate-500">
                    水槽自动在宿主水平面板上按开槽尺寸开洞，可在面板表面拖动调整位置。
                  </p>
                </div>
              );
            })()
          ) : selectedPart.type === 'socket-86' && selectedPart.socket86Config ? (
            (() => {
              const cfg = selectedPart.socket86Config;
              const isVanWall =
                cfg.hostKind === 'van-left' || cfg.hostKind === 'van-right';
              const spec = getSocketPanelSpec(cfg);
              const totalPorts = spec.gbCount + spec.dcCount;
              return (
                <div className="space-y-2.5">
                  <div className="bg-slate-950/70 rounded p-2 border border-slate-800 text-[11px] flex justify-between">
                    <span className="text-slate-500">安装位置</span>
                    <span className="text-sky-300 truncate max-w-[140px]">
                      {cfg.hostKind === 'van-left'
                        ? '车厢左侧车壁'
                        : cfg.hostKind === 'van-right'
                        ? '车厢右侧车壁'
                        : partNameById(cfg.hostPanelId)}
                    </span>
                  </div>
                  <div className="bg-slate-950/70 rounded px-2 py-1.5 border border-slate-800 text-[11px] space-y-1">
                    <div className="flex justify-between">
                      <span className="text-slate-500">面板尺寸</span>
                      <span className="font-mono text-slate-200">
                        {spec.panelLength} × {spec.panelHeight} mm
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">开孔尺寸</span>
                      <span className="font-mono text-slate-400">
                        {spec.cutoutLength} × {spec.cutoutHeight} mm
                      </span>
                    </div>
                  </div>
                  {/* Port counts */}
                  <div className="grid grid-cols-2 gap-1.5">
                    <div className="bg-slate-950/70 rounded p-1.5 border border-slate-800">
                      <div className="text-[10px] text-slate-400 mb-1">
                        国标插口 (5孔)
                      </div>
                      <div className="flex items-center justify-between gap-1">
                        <button
                          type="button"
                          disabled={
                            isAssembly ||
                            spec.gbCount <= 0 ||
                            (spec.gbCount === 1 && totalPorts <= 1)
                          }
                          onClick={() =>
                            updateSocket86Config(selectedPart.id, {
                              gbCount: spec.gbCount - 1,
                            })
                          }
                          className="w-6 h-6 rounded bg-slate-900 hover:bg-slate-800 disabled:opacity-35 border border-slate-700 text-xs text-slate-200 transition"
                        >
                          -
                        </button>
                        <span className="font-mono text-xs text-slate-100">
                          {spec.gbCount}
                        </span>
                        <button
                          type="button"
                          disabled={isAssembly || spec.gbCount >= 6}
                          onClick={() =>
                            updateSocket86Config(selectedPart.id, {
                              gbCount: spec.gbCount + 1,
                            })
                          }
                          className="w-6 h-6 rounded bg-slate-900 hover:bg-slate-800 disabled:opacity-35 border border-slate-700 text-xs text-slate-200 transition"
                        >
                          +
                        </button>
                      </div>
                    </div>
                    <div className="bg-slate-950/70 rounded p-1.5 border border-slate-800">
                      <div className="text-[10px] text-slate-400 mb-1">
                        取电口 (圆孔)
                      </div>
                      <div className="flex items-center justify-between gap-1">
                        <button
                          type="button"
                          disabled={
                            isAssembly ||
                            spec.dcCount <= 0 ||
                            (spec.dcCount === 1 && totalPorts <= 1)
                          }
                          onClick={() =>
                            updateSocket86Config(selectedPart.id, {
                              dcCount: spec.dcCount - 1,
                            })
                          }
                          className="w-6 h-6 rounded bg-slate-900 hover:bg-slate-800 disabled:opacity-35 border border-slate-700 text-xs text-slate-200 transition"
                        >
                          -
                        </button>
                        <span className="font-mono text-xs text-slate-100">
                          {spec.dcCount}
                        </span>
                        <button
                          type="button"
                          disabled={isAssembly || spec.dcCount >= 6}
                          onClick={() =>
                            updateSocket86Config(selectedPart.id, {
                              dcCount: spec.dcCount + 1,
                            })
                          }
                          className="w-6 h-6 rounded bg-slate-900 hover:bg-slate-800 disabled:opacity-35 border border-slate-700 text-xs text-slate-200 transition"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <NumInput
                      label={isVanWall ? '前后偏移 Z (mm)' : '板面偏移 U (mm)'}
                      step={10}
                      disabled={isAssembly}
                      value={cfg.offsetU}
                      onChange={(v) =>
                        updateSocket86Config(selectedPart.id, { offsetU: v })
                      }
                    />
                    <NumInput
                      label={isVanWall ? '上下偏移 Y (mm)' : '板面偏移 V (mm)'}
                      step={10}
                      disabled={isAssembly}
                      value={cfg.offsetV}
                      onChange={(v) =>
                        updateSocket86Config(selectedPart.id, { offsetV: v })
                      }
                    />
                  </div>
                  {!isAssembly && (
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          isVanWall
                            ? updateSocket86Config(selectedPart.id, {
                                hostKind:
                                  cfg.hostKind === 'van-left'
                                    ? 'van-right'
                                    : 'van-left',
                              })
                            : updateSocket86Config(selectedPart.id, {
                                faceSign: cfg.faceSign === 1 ? -1 : 1,
                              })
                        }
                        className="py-1 rounded bg-slate-950 hover:bg-slate-800 border border-slate-700 text-[10px] text-slate-200 transition"
                      >
                        {isVanWall
                          ? `切换车壁 (${
                              cfg.hostKind === 'van-left' ? '左侧' : '右侧'
                            })`
                          : `安装面 (${cfg.faceSign === 1 ? '正面' : '背面'})`}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateSocket86Config(selectedPart.id, {
                            flipped: !cfg.flipped,
                          })
                        }
                        className="py-1 rounded bg-slate-950 hover:bg-slate-800 border border-slate-700 text-[10px] text-slate-200 transition"
                      >
                        翻面 (
                        {isVanWall
                          ? cfg.flipped
                            ? '朝外'
                            : '朝内'
                          : cfg.flipped
                            ? '朝内'
                            : '朝外'}
                        )
                      </button>
                    </div>
                  )}
                  <p className="text-[10px] text-slate-500">
                    面板长度随国标 5 孔插口与圆孔取电口数量自动调整，可在安装表面拖动或微调位置。
                  </p>
                </div>
              );
            })()
          ) : selectedPart.type === 'cabinet-door' && selectedPart.cabinetDoorConfig ? (
            (() => {
              const cfg = selectedPart.cabinetDoorConfig;
              const isPanelMount = cfg.mountMode === 'panel';
              const panelA = project.parts.find((p) => p.id === cfg.panelAId);
              const panelB = !isPanelMount
                ? project.parts.find((p) => p.id === cfg.panelBId)
                : undefined;
              const isHorizHost = Boolean(
                isPanelMount && panelA && isHorizontalPanel(panelA)
              );
              const openAngle = cabinetDoorAngles[selectedPart.id] ?? 0;
              const panelBoundsInfo =
                isPanelMount && panelA
                  ? computeCabinetDoorOnPanel(panelA, cfg)
                  : null;
              const betweenBoundsInfo =
                !isPanelMount && panelA && panelB
                  ? computeCabinetDoorBetweenPanels(panelA, panelB, cfg)
                  : null;
              const maxWidth = panelBoundsInfo?.maxWidth ?? cfg.width ?? 400;
              const maxHeight =
                panelBoundsInfo?.maxHeight ??
                betweenBoundsInfo?.maxHeight ??
                cfg.height;

              return (
                <div className="space-y-2">
                  <div className="text-[11px] text-slate-400 bg-slate-950/70 border border-slate-800 rounded px-2 py-1.5">
                    {isPanelMount ? (
                      <div className="truncate">
                        安装面板：
                        <span className="text-sky-300 font-medium">
                          {panelA?.name ?? '未知'}
                        </span>{' '}
                        <span className="text-slate-500">（开孔嵌入）</span>
                      </div>
                    ) : (
                      <div className="truncate">
                        安装板材：
                        <span className="text-sky-300 font-medium">
                          {panelA?.name ?? '未知'}
                        </span>{' '}
                        ↔{' '}
                        <span className="text-sky-300 font-medium">
                          {panelB?.name ?? '未知'}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Hinge side selector */}
                  <div className="space-y-1">
                    <span className="text-[10px] text-slate-400 block">
                      铰链安装侧
                    </span>
                    <div className="grid grid-cols-4 gap-1">
                      {(
                        (isHorizHost
                          ? [
                              ['left', '左'],
                              ['right', '右'],
                              ['top', '后'],
                              ['bottom', '前'],
                            ]
                          : [
                              ['left', '左'],
                              ['right', '右'],
                              ['top', '上'],
                              ['bottom', '下'],
                            ]) as ReadonlyArray<readonly ['left' | 'right' | 'top' | 'bottom', string]>
                      ).map(([side, label]) => (
                        <button
                          key={side}
                          type="button"
                          disabled={isAssembly}
                          onClick={() =>
                            updateCabinetDoorConfig(selectedPart.id, {
                              hingeSide: side,
                            })
                          }
                          className={`py-1 rounded text-[11px] border transition ${
                            cfg.hingeSide === side
                              ? 'bg-orange-600/30 border-orange-400 text-orange-200 font-medium'
                              : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                          } disabled:opacity-50`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {isPanelMount ? (
                    <div className="grid grid-cols-2 gap-1.5">
                      <NumInput
                        label="柜门宽度"
                        step={10}
                        max={maxWidth}
                        disabled={isAssembly}
                        value={cfg.width ?? panelBoundsInfo?.config.width ?? 200}
                        onExceedMax={(m) =>
                          showToast(
                            `柜门宽度不能超过宿主面板宽度（最大 ${m} mm）`,
                            'warn'
                          )
                        }
                        onChange={(v) =>
                          updateCabinetDoorConfig(selectedPart.id, {
                            width: Math.max(40, v),
                          })
                        }
                      />
                      <NumInput
                        label={isHorizHost ? '柜门长度' : '柜门高度'}
                        step={10}
                        max={maxHeight}
                        disabled={isAssembly}
                        value={cfg.height}
                        onExceedMax={(m) =>
                          showToast(
                            `柜门${isHorizHost ? '长度' : '高度'}不能超过宿主面板尺寸（最大 ${m} mm）`,
                            'warn'
                          )
                        }
                        onChange={(v) =>
                          updateCabinetDoorConfig(selectedPart.id, {
                            height: Math.max(40, v),
                          })
                        }
                      />
                      <NumInput
                        label={isHorizHost ? '左右偏移' : '横向偏移'}
                        step={10}
                        disabled={isAssembly}
                        value={cfg.offsetU ?? 0}
                        onChange={(v) =>
                          updateCabinetDoorConfig(selectedPart.id, {
                            offsetU: v,
                          })
                        }
                      />
                      <NumInput
                        label={isHorizHost ? '前后偏移' : '上下偏移'}
                        step={10}
                        disabled={isAssembly}
                        value={cfg.offsetV ?? 0}
                        onChange={(v) =>
                          updateCabinetDoorConfig(selectedPart.id, {
                            offsetV: v,
                          })
                        }
                      />
                      <NumInput
                        label="门板厚度"
                        step={2}
                        max={40}
                        disabled={isAssembly}
                        value={cfg.thickness}
                        onChange={(v) =>
                          updateCabinetDoorConfig(selectedPart.id, {
                            thickness: Math.max(8, v),
                          })
                        }
                      />
                      <NumInput
                        label="最大开合角 (°)"
                        step={5}
                        max={170}
                        disabled={isAssembly}
                        value={cfg.maxOpenAngle}
                        onChange={(v) =>
                          updateCabinetDoorConfig(selectedPart.id, {
                            maxOpenAngle: Math.max(10, v),
                          })
                        }
                      />
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-1.5">
                      <NumInput
                        label="柜门高度"
                        step={10}
                        max={maxHeight}
                        disabled={isAssembly}
                        value={cfg.height}
                        onExceedMax={(m) =>
                          showToast(
                            `柜门高度不能超过两块板材的重叠高度（最大 ${m} mm）`,
                            'warn'
                          )
                        }
                        onChange={(v) =>
                          updateCabinetDoorConfig(selectedPart.id, {
                            height: Math.max(40, v),
                          })
                        }
                      />
                      <NumInput
                        label="门板厚度"
                        step={2}
                        max={40}
                        disabled={isAssembly}
                        value={cfg.thickness}
                        onChange={(v) =>
                          updateCabinetDoorConfig(selectedPart.id, {
                            thickness: Math.max(8, v),
                          })
                        }
                      />
                      <NumInput
                        label="上下偏移"
                        step={10}
                        disabled={isAssembly}
                        value={cfg.offsetVertical}
                        onChange={(v) =>
                          updateCabinetDoorConfig(selectedPart.id, {
                            offsetVertical: v,
                          })
                        }
                      />
                      <NumInput
                        label="前后偏移"
                        step={10}
                        disabled={isAssembly}
                        value={cfg.offsetDepth}
                        onChange={(v) =>
                          updateCabinetDoorConfig(selectedPart.id, {
                            offsetDepth: v,
                          })
                        }
                      />
                    </div>
                  )}

                  {isPanelMount ? (
                    <button
                      type="button"
                      disabled={isAssembly}
                      onClick={() =>
                        updateCabinetDoorConfig(selectedPart.id, {
                          faceSign: cfg.faceSign === 1 ? -1 : 1,
                        })
                      }
                      className="w-full h-[26px] rounded bg-slate-950 hover:bg-slate-800 border border-slate-700 text-[10px] text-slate-200 transition disabled:opacity-50"
                    >
                      开启方向切换 (
                      {isHorizHost
                        ? cfg.faceSign === 1
                          ? '向上打开'
                          : '向下打开'
                        : cfg.faceSign === 1
                          ? '正侧打开'
                          : '反侧打开'}
                      )
                    </button>
                  ) : (
                    <div className="grid grid-cols-2 gap-1.5 items-end">
                      <NumInput
                        label="最大开合角 (°)"
                        step={5}
                        max={170}
                        disabled={isAssembly}
                        value={cfg.maxOpenAngle}
                        onChange={(v) =>
                          updateCabinetDoorConfig(selectedPart.id, {
                            maxOpenAngle: Math.max(10, v),
                          })
                        }
                      />
                      <button
                        type="button"
                        disabled={isAssembly}
                        onClick={() =>
                          updateCabinetDoorConfig(selectedPart.id, {
                            faceSign: cfg.faceSign === 1 ? -1 : 1,
                          })
                        }
                        className="h-[26px] rounded bg-slate-950 hover:bg-slate-800 border border-slate-700 text-[10px] text-slate-200 transition disabled:opacity-50"
                      >
                        朝向切换 ({cfg.faceSign === 1 ? '前侧' : '后侧'})
                      </button>
                    </div>
                  )}

                  <div className="pt-2 border-t border-slate-800/80 space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-orange-300 font-medium">
                        开合展开预览
                      </span>
                      <span className="font-mono text-slate-300">
                        {openAngle}° / {cfg.maxOpenAngle}°
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={cfg.maxOpenAngle}
                      step={1}
                      value={openAngle}
                      onChange={(e) =>
                        setCabinetDoorAngle(
                          selectedPart.id,
                          parseFloat(e.target.value)
                        )
                      }
                      className="w-full accent-orange-400"
                    />
                    <div className="grid grid-cols-3 gap-1">
                      <button
                        type="button"
                        onClick={() => setCabinetDoorAngle(selectedPart.id, 0)}
                        className="py-1 rounded bg-slate-950 hover:bg-slate-800 border border-slate-700 text-[10px] text-slate-200 transition"
                      >
                        关闭 (0°)
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setCabinetDoorAngle(
                            selectedPart.id,
                            Math.min(90, cfg.maxOpenAngle)
                          )
                        }
                        className="py-1 rounded bg-orange-600/20 hover:bg-orange-600/35 border border-orange-500/50 text-[10px] text-orange-200 transition"
                      >
                        打开 90°
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setCabinetDoorAngle(
                            selectedPart.id,
                            cfg.maxOpenAngle
                          )
                        }
                        className="py-1 rounded bg-orange-600/20 hover:bg-orange-600/35 border border-orange-500/50 text-[10px] text-orange-200 transition"
                      >
                        最大 ({cfg.maxOpenAngle}°)
                      </button>
                    </div>
                  </div>

                  <p className="text-[10px] text-amber-300/80 bg-amber-950/30 border border-amber-500/25 rounded px-2 py-1">
                    当前两板重叠高度上限：≤ {maxHeight} mm
                  </p>
                </div>
              );
            })()
          ) : selectedPart.type === 'drawer' && selectedPart.drawerConfig ? (
            (() => {
              const cfg = selectedPart.drawerConfig;
              const panelA = project.parts.find((p) => p.id === cfg.panelAId);
              const panelB = project.parts.find((p) => p.id === cfg.panelBId);
              const pullVal = drawerPulls[selectedPart.id] ?? 0;
              const isProfileHost =
                panelA?.type === 'profile' && panelB?.type === 'profile';
              const boundsInfo =
                panelA && panelB
                  ? computeDrawerBetweenPanels(panelA, panelB, cfg)
                  : null;
              const maxDepth = boundsInfo?.maxDepth ?? cfg.depth;
              const maxHeight = boundsInfo?.maxHeight ?? cfg.height;

              return (
                <div className="space-y-2">
                  <div className="text-[11px] text-slate-400 bg-slate-950/70 border border-slate-800 rounded px-2 py-1.5 space-y-0.5">
                    <div className="truncate">
                      {isProfileHost ? '安装型材：' : '安装板材：'}
                      <span className="text-sky-300 font-medium">
                        {panelA?.name ?? '未知'}
                      </span>{' '}
                      ↔{' '}
                      <span className="text-sky-300 font-medium">
                        {panelB?.name ?? '未知'}
                      </span>
                    </div>
                  </div>

                  {/* Has walls toggle */}
                  <div className="space-y-1">
                    <span className="text-[10px] text-slate-400 block">
                      屉墙配置
                    </span>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        disabled={isAssembly}
                        onClick={() =>
                          updateDrawerConfig(selectedPart.id, { hasWalls: true })
                        }
                        className={`py-1 rounded text-[11px] border transition ${
                          cfg.hasWalls
                            ? 'bg-sky-600/30 border-sky-400 text-sky-200 font-medium'
                            : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                        } disabled:opacity-50`}
                      >
                        有屉墙
                      </button>
                      <button
                        type="button"
                        disabled={isAssembly}
                        onClick={() =>
                          updateDrawerConfig(selectedPart.id, { hasWalls: false })
                        }
                        className={`py-1 rounded text-[11px] border transition ${
                          !cfg.hasWalls
                            ? 'bg-sky-600/30 border-sky-400 text-sky-200 font-medium'
                            : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                        } disabled:opacity-50`}
                      >
                        无屉墙 (滑轨+底板)
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <NumInput
                      label="抽屉高度(含底板)"
                      step={10}
                      max={isProfileHost ? undefined : maxHeight}
                      disabled={isAssembly}
                      value={cfg.height}
                      onExceedMax={
                        isProfileHost
                          ? undefined
                          : (m) =>
                              showToast(
                                `抽屉高度不能超过两块板材的重叠高度（最大 ${m} mm）`,
                                'warn'
                              )
                      }
                      onChange={(v) =>
                        updateDrawerConfig(selectedPart.id, {
                          height: Math.max(40, v),
                        })
                      }
                    />
                    <NumInput
                      label="抽屉深度"
                      step={10}
                      max={isProfileHost ? undefined : maxDepth}
                      disabled={isAssembly}
                      value={cfg.depth}
                      onExceedMax={
                        isProfileHost
                          ? undefined
                          : (m) =>
                              showToast(
                                `抽屉深度不能超过两块板材的重叠深度（最大 ${m} mm）`,
                                'warn'
                              )
                      }
                      onChange={(v) =>
                        updateDrawerConfig(selectedPart.id, {
                          depth: Math.max(80, v),
                        })
                      }
                    />
                    <NumInput
                      label="前后偏移"
                      step={10}
                      disabled={isAssembly}
                      value={cfg.offsetPull}
                      onChange={(v) =>
                        updateDrawerConfig(selectedPart.id, { offsetPull: v })
                      }
                    />
                    <NumInput
                      label="上下偏移"
                      step={10}
                      disabled={isAssembly}
                      value={cfg.offsetVertical}
                      onChange={(v) =>
                        updateDrawerConfig(selectedPart.id, { offsetVertical: v })
                      }
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-1.5 items-end">
                    <NumInput
                      label="拉出行程 (mm)"
                      step={20}
                      disabled={isAssembly}
                      value={cfg.pullTravel}
                      onChange={(v) =>
                        updateDrawerConfig(selectedPart.id, {
                          pullTravel: Math.max(0, v),
                        })
                      }
                    />
                    <button
                      type="button"
                      disabled={isAssembly}
                      onClick={() =>
                        updateDrawerConfig(selectedPart.id, {
                          pullSign: cfg.pullSign === 1 ? -1 : 1,
                        })
                      }
                      className="h-[26px] rounded bg-slate-950 hover:bg-slate-800 border border-slate-700 text-[10px] text-slate-200 transition disabled:opacity-50"
                    >
                      抽拉方向 ({cfg.pullSign === 1 ? '正向' : '反向'})
                    </button>
                  </div>

                  <div className="pt-2 border-t border-slate-800/80 space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-amber-300 font-medium">
                        抽拉展开预览
                      </span>
                      <span className="font-mono text-slate-300">
                        {pullVal} / {cfg.pullTravel} mm
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={cfg.pullTravel}
                      step={5}
                      value={pullVal}
                      onChange={(e) =>
                        setDrawerPull(
                          selectedPart.id,
                          parseFloat(e.target.value)
                        )
                      }
                      className="w-full accent-amber-400"
                    />
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setDrawerPull(selectedPart.id, 0)}
                        className="py-1 rounded bg-slate-950 hover:bg-slate-800 border border-slate-700 text-[10px] text-slate-200 transition"
                      >
                        推入闭合 (0)
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setDrawerPull(selectedPart.id, cfg.pullTravel)
                        }
                        className="py-1 rounded bg-amber-600/20 hover:bg-amber-600/35 border border-amber-500/50 text-[10px] text-amber-200 transition"
                      >
                        完全拉出 ({cfg.pullTravel})
                      </button>
                    </div>
                  </div>

                  {isProfileHost ? (
                    <p className="text-[10px] text-sky-300/80 bg-sky-950/30 border border-sky-500/25 rounded px-2 py-1">
                      抽屉宽度自动贴合两根横向平行铝型材内侧间距，高度与深度可手动自由输入。
                    </p>
                  ) : (
                    <p className="text-[10px] text-amber-300/80 bg-amber-950/30 border border-amber-500/25 rounded px-2 py-1">
                      当前两板重叠空间上限：深度 ≤ {maxDepth} mm · 高度 ≤ {maxHeight} mm（不支持超过板材重叠范围）
                    </p>
                  )}
                  <p className="text-[10px] text-slate-500">
                    抽屉宽度自动贴合两块板材内侧间距，支持在两板重叠区域内拖动或微调位置。
                  </p>
                </div>
              );
            })()
          ) : selectedPart.type === 'slide-rail' && selectedPart.slideRailConfig ? (
            (() => {
              const cfg = selectedPart.slideRailConfig;
              return (
                <div className="space-y-2.5">
                  <div className="bg-slate-950/70 rounded p-2 border border-slate-800 text-[11px] flex justify-between">
                    <span className="text-slate-500">嵌入安装板材</span>
                    <span className="text-sky-300 truncate max-w-[140px]">
                      {partNameById(cfg.hostPanelId)}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <NumInput
                      label="长度 (mm)"
                      step={10}
                      disabled={isAssembly}
                      value={cfg.length}
                      onChange={(v) =>
                        updateSlideRailConfig(selectedPart.id, { length: v })
                      }
                    />
                    <NumInput
                      label="宽度 (mm)"
                      step={5}
                      disabled={isAssembly}
                      value={cfg.width}
                      onChange={(v) =>
                        updateSlideRailConfig(selectedPart.id, { width: v })
                      }
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <NumInput
                      label="板面偏移 U (mm)"
                      step={10}
                      disabled={isAssembly}
                      value={cfg.offsetU}
                      onChange={(v) =>
                        updateSlideRailConfig(selectedPart.id, { offsetU: v })
                      }
                    />
                    <NumInput
                      label="板面偏移 V (mm)"
                      step={10}
                      disabled={isAssembly}
                      value={cfg.offsetV}
                      onChange={(v) =>
                        updateSlideRailConfig(selectedPart.id, { offsetV: v })
                      }
                    />
                  </div>
                  {!isAssembly && (
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        onClick={() =>
                          updateSlideRailConfig(selectedPart.id, {
                            runAxisIndex: cfg.runAxisIndex === 0 ? 1 : 0,
                          })
                        }
                        className="py-1 rounded bg-slate-950 hover:bg-slate-800 border border-slate-700 text-[10px] text-slate-200 transition"
                      >
                        滑轨方向 90° 切换
                      </button>
                      <button
                        onClick={() =>
                          updateSlideRailConfig(selectedPart.id, {
                            faceSign: cfg.faceSign === 1 ? -1 : 1,
                          })
                        }
                        className="py-1 rounded bg-slate-950 hover:bg-slate-800 border border-slate-700 text-[10px] text-slate-200 transition"
                      >
                        正/背面切换 ({cfg.faceSign === 1 ? '正面' : '背面'})
                      </button>
                    </div>
                  )}
                  <p className="text-[10px] text-slate-500">
                    滑轨嵌入安装在面板中，仅支持调整长度、宽度与板面内位置。
                  </p>
                </div>
              );
            })()
          ) : (
            <div className="grid grid-cols-3 gap-1.5">
              {(['宽 X', '高 Y', '深 Z'] as const).map((lbl, idx) => (
                <NumInput
                  key={lbl}
                  label={lbl}
                  step={10}
                  disabled={isAssembly}
                  value={selectedPart.size[idx]}
                  onChange={(v) => {
                    const next = [...selectedPart.size] as Vec3;
                    next[idx] = Math.max(5, v);
                    updatePart(selectedPart.id, { size: next });
                  }}
                />
              ))}
            </div>
          )}
        </div>

        {/* Position & Rotation (hidden for host-constrained parts) */}
        {selectedPart.type !== 'slide-rail' &&
          selectedPart.type !== 'socket-86' &&
          selectedPart.type !== 'sink' &&
          selectedPart.type !== 'drawer' &&
          selectedPart.type !== 'cabinet-door' && (
          <div className="space-y-2">
            <span className="text-[11px] font-semibold text-slate-300 block">
              中心位置 (mm)
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              {(['X (左右)', 'Y (高度)', 'Z (前后)'] as const).map((lbl, idx) => (
                <NumInput
                  key={lbl}
                  label={lbl}
                  step={10}
                  disabled={
                    isAssembly ||
                    ((selectedPart.type === 'bathroom' ||
                      selectedPart.type === 'overhead-bag') &&
                      idx === 1)
                  }
                  value={selectedPart.position[idx]}
                  onChange={(v) => {
                    const next = [...selectedPart.position] as Vec3;
                    next[idx] = v;
                    updatePart(selectedPart.id, { position: next });
                  }}
                />
              ))}
            </div>

            <span className="text-[11px] font-semibold text-slate-300 block pt-1">
              旋转角度 (°)
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              {(['RX', 'RY', 'RZ'] as const).map((lbl, idx) => (
                <NumInput
                  key={lbl}
                  label={lbl}
                  step={15}
                  disabled={
                    isAssembly ||
                    (selectedPart.type === 'overhead-bag' && idx !== 1)
                  }
                  value={selectedPart.rotation[idx]}
                  onChange={(v) => {
                    const next = [...selectedPart.rotation] as Vec3;
                    next[idx] = v;
                    updatePart(selectedPart.id, { rotation: next });
                  }}
                />
              ))}
            </div>
          </div>
        )}

        {/* Color swatches */}
        {!isAssembly && (
          <div>
            <span className="text-[11px] font-semibold text-slate-300 block mb-1.5">
              外观颜色
            </span>
            <div className="flex flex-wrap gap-1.5">
              {COLOR_PRESETS.map((c) => (
                <button
                  key={c.hex}
                  title={c.label}
                  onClick={() => updatePart(selectedPart.id, { color: c.hex })}
                  className={`w-5 h-5 rounded-full border-2 transition ${selectedPart.color.toLowerCase() === c.hex
                    ? 'border-sky-400 scale-110'
                    : 'border-slate-700 hover:border-slate-500'
                    }`}
                  style={{ backgroundColor: c.hex }}
                />
              ))}
            </div>
          </div>
        )}

        {/* Fasteners (Pure Annotations) */}
        <div className="pt-2 border-t border-slate-800 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-300">
              固定件标注 ({relatedFasteners.length})
            </span>
            {!isAssembly && !hasVanFastener && (
              <button
                onClick={() => addFastenerVan(selectedPart.id)}
                className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-[10px] text-rose-300"
              >
                <Anchor className="w-2.5 h-2.5" />
                固定到车体
              </button>
            )}
          </div>

          {relatedFasteners.length === 0 ? (
            <p className="text-[11px] text-slate-500">
              无固定件标注（可在左侧选择「固定到车体」或「构件间固定」添加）
            </p>
          ) : (
            <div className="space-y-1.5">
              {relatedFasteners.map((f) => {
                const otherId =
                  f.partAId === selectedPart.id ? f.partBId : f.partAId;
                return (
                  <div
                    key={f.id}
                    className="bg-slate-950/70 border border-slate-800 rounded p-2 space-y-1"
                  >
                    <div className="flex items-center justify-between text-[10px]">
                      <span
                        className={`flex items-center gap-1 font-medium ${f.kind === 'van' ? 'text-rose-300' : 'text-emerald-300'
                          }`}
                      >
                        {f.kind === 'van' ? (
                          <>
                            <Anchor className="w-2.5 h-2.5" /> 固定到车体
                          </>
                        ) : (
                          <>
                            <Link2 className="w-2.5 h-2.5" /> 绑定:{' '}
                            {partNameById(otherId)}
                          </>
                        )}
                      </span>
                      {!isAssembly && (
                        <button
                          onClick={() => deleteFastener(f.id)}
                          className="text-slate-500 hover:text-rose-400"
                          title="删除标注"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      disabled={isAssembly}
                      value={f.label}
                      onChange={(e) => updateFastenerLabel(f.id, e.target.value)}
                      className="w-full bg-slate-900 border border-slate-800 rounded px-1.5 py-0.5 text-[11px] text-slate-200 outline-none focus:border-sky-500"
                    />
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </aside>
    );
  }

  // === Empty Selection: Van Settings + Quick Assembly Hinge Panel ===
  return (
    <aside className="w-72 bg-slate-900/95 border-l border-slate-800 p-3.5 overflow-y-auto shrink-0 space-y-4 z-10">
      {mode === 'assembly' && (
        <div className="space-y-2.5 pb-3 border-b border-slate-800">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-amber-300">
              90° 合页快捷控制
            </span>
            <button
              onClick={resetAssembly}
              className="flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[11px] text-slate-200"
            >
              <RotateCcw className="w-3 h-3" />
              复位
            </button>
          </div>
          {project.hinges.length === 0 ? (
            <p className="text-[11px] text-slate-500">当前项目无 90° 合页连接件</p>
          ) : (
            <div className="space-y-2">
              {project.hinges.map((h) => {
                const ang = hingeAngles[h.id] ?? h.designAngle;
                const oh = kinematicGraph.orientedHingesById.get(h.id);
                return (
                  <div
                    key={h.id}
                    className="bg-slate-950/80 border border-slate-800 rounded p-2.5 space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <button
                        onClick={() => selectHinge(h.id)}
                        className="text-slate-200 hover:text-amber-300 truncate text-left"
                      >
                        {h.name}
                      </button>
                      <span className="font-mono text-amber-300 font-semibold">
                        {ang.toFixed(0)}°
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={h.maxAngle ?? 90}
                      step={1}
                      disabled={oh?.isLocked}
                      value={ang}
                      onChange={(e) =>
                        setHingeAngle(h.id, parseFloat(e.target.value))
                      }
                      className="w-full accent-amber-500 cursor-pointer disabled:opacity-40"
                    />
                  </div>
                );
              })}
            </div>
          )}

          {/* Profile Pivots Quick Control in Assembly Mode */}
          {(project.profilePivots ?? []).length > 0 && (
            <div className="pt-2 border-t border-slate-800/80 space-y-2">
              <span className="text-xs font-semibold text-purple-300 block">
                截面旋转加工件快捷控制
              </span>
              {(project.profilePivots ?? []).map((pv) => {
                const ang = profilePivotAngles[pv.id] ?? pv.designAngle;
                const gid = kinematicGraph.partToGroupId.get(pv.partId);
                const group = gid ? kinematicGraph.groupsById.get(gid) : undefined;
                const isLocked = Boolean(group?.isFixedToVan);
                return (
                  <div
                    key={pv.id}
                    className="bg-slate-950/80 border border-slate-800 rounded p-2.5 space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <button
                        onClick={() => selectProfilePivot(pv.id)}
                        className="text-slate-200 hover:text-purple-300 truncate text-left"
                      >
                        {pv.name}
                      </button>
                      <span className="font-mono text-purple-300 font-semibold">
                        {ang.toFixed(0)}°
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-180}
                      max={180}
                      step={1}
                      disabled={isLocked}
                      value={ang}
                      onChange={(e) =>
                        setProfilePivotAngle(pv.id, parseFloat(e.target.value))
                      }
                      className="w-full accent-purple-500 cursor-pointer disabled:opacity-40"
                    />
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Van Cabin Reference Dimensions */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-sky-300">
            车厢内部参考边界 (mm)
          </span>
          <label className="flex items-center gap-1 text-[11px] text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={project.van.visible}
              onChange={(e) => updateVanBounds({ visible: e.target.checked })}
              className="accent-sky-500"
            />
            显示框架
          </label>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          <NumInput
            label="车宽 X"
            step={50}
            value={project.van.width}
            onChange={(v) => updateVanBounds({ width: Math.max(800, v) })}
          />
          <NumInput
            label="车高 Y"
            step={50}
            value={project.van.height}
            onChange={(v) => updateVanBounds({ height: Math.max(800, v) })}
          />
          <NumInput
            label="车长 Z"
            step={100}
            value={project.van.length}
            onChange={(v) => updateVanBounds({ length: Math.max(1200, v) })}
          />
        </div>

        <div className="pt-1 border-t border-slate-800/80 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-sky-300/90">
              后轮毂包 (mm)
            </span>
            <label className="flex items-center gap-1 text-[11px] text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={project.van.wheelArchVisible ?? true}
                onChange={(e) =>
                  updateVanBounds({ wheelArchVisible: e.target.checked })
                }
                className="accent-sky-500"
              />
              显示
            </label>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <NumInput
              label="后端到尾门距离"
              step={10}
              value={project.van.wheelArchRearDistance}
              onChange={(v) =>
                updateVanBounds({ wheelArchRearDistance: Math.max(0, v) })
              }
            />
            <NumInput
              label="轮毂包长度(下)"
              step={10}
              value={project.van.wheelArchLength}
              onChange={(v) =>
                updateVanBounds({ wheelArchLength: Math.max(0, v) })
              }
            />
            <NumInput
              label="上方长度"
              step={10}
              value={project.van.wheelArchTopLength}
              onChange={(v) =>
                updateVanBounds({ wheelArchTopLength: Math.max(0, v) })
              }
            />
            <NumInput
              label="轮毂包高度"
              step={10}
              value={project.van.wheelArchHeight}
              onChange={(v) =>
                updateVanBounds({ wheelArchHeight: Math.max(0, v) })
              }
            />
            <NumInput
              label="轮毂包宽度(进深)"
              step={10}
              value={project.van.wheelArchWidth}
              onChange={(v) =>
                updateVanBounds({ wheelArchWidth: Math.max(0, v) })
              }
            />
          </div>
        </div>
        <p className="text-[11px] text-slate-500 leading-relaxed">
          点击场景中任意构件或旋转连接件即可在右侧查看并编辑其参数与固定件标注。
        </p>
      </div>

      {/* Accessory Zones Settings */}
      <div className="pt-3 border-t border-slate-800 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-emerald-300 flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5" />
            配件区设置 ({accessoryZones.length})
          </span>
          {mode === 'design' && (
            <button
              type="button"
              onClick={() => addAccessoryZone()}
              className="flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/40 text-[10px] text-emerald-300 transition"
            >
              <Plus className="w-3 h-3" />
              <span>新增</span>
            </button>
          )}
        </div>

        <NumInput
          label="配件区统一间距 (mm，车身右侧起)"
          step={100}
          value={getAccessoryZoneSpacingMm(project)}
          onChange={(v) => setAccessoryZoneSpacing(Math.max(0, v))}
        />

        {accessoryZones.length === 0 ? (
          <p className="text-[11px] text-slate-500">
            暂无配件区。点击「新增」可在车身右侧创建独立操作空间。
          </p>
        ) : (
          <div className="space-y-2">
            {accessoryZones.map((zone) => {
              const isActive = activeZoneId === zone.id;
              return (
                <div
                  key={zone.id}
                  className={`rounded-lg p-2.5 border space-y-2 transition ${
                    isActive
                      ? 'bg-emerald-950/30 border-emerald-500/50'
                      : 'bg-slate-950/60 border-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <input
                      type="text"
                      value={zone.name}
                      onChange={(e) =>
                        updateAccessoryZone(zone.id, { name: e.target.value })
                      }
                      className="flex-1 min-w-0 bg-slate-900 border border-slate-700 focus:border-emerald-500 rounded px-1.5 py-0.5 text-xs text-slate-100 outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setActiveZone(zone.id);
                        focusCameraOnZone(zone.id);
                      }}
                      className="p-1 rounded text-slate-400 hover:text-emerald-300 hover:bg-slate-800"
                      title="切换并定位到该配件区"
                    >
                      <Crosshair className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateAccessoryZone(zone.id, { visible: !zone.visible })
                      }
                      className="p-1 rounded text-slate-400 hover:text-slate-100 hover:bg-slate-800"
                      title={zone.visible ? '隐藏配件区' : '显示配件区'}
                    >
                      {zone.visible ? (
                        <Eye className="w-3.5 h-3.5" />
                      ) : (
                        <EyeOff className="w-3.5 h-3.5 text-slate-500" />
                      )}
                    </button>
                    {mode === 'design' && (
                      <button
                        type="button"
                        onClick={() => deleteAccessoryZone(zone.id)}
                        className="p-1 rounded text-slate-400 hover:text-rose-400 hover:bg-slate-800"
                        title="删除配件区"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-1.5">
                    <NumInput
                      label="宽 X"
                      step={50}
                      value={zone.width}
                      onChange={(v) =>
                        updateAccessoryZone(zone.id, { width: Math.max(200, v) })
                      }
                    />
                    <NumInput
                      label="高 Y"
                      step={50}
                      value={zone.height}
                      onChange={(v) =>
                        updateAccessoryZone(zone.id, { height: Math.max(200, v) })
                      }
                    />
                    <NumInput
                      label="长 Z"
                      step={100}
                      value={zone.length}
                      onChange={(v) =>
                        updateAccessoryZone(zone.id, { length: Math.max(200, v) })
                      }
                    />
                  </div>

                  {/* Floor color selector */}
                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-800/80">
                    <span className="text-[10px] text-slate-400 shrink-0">
                      地板颜色
                    </span>
                    <div className="flex items-center gap-1 flex-wrap justify-end">
                      {[
                        '#14b8a6',
                        '#10b981',
                        '#38bdf8',
                        '#a855f7',
                        '#f59e0b',
                        '#f43f5e',
                      ].map((hex) => {
                        const curColor =
                          zone.floorColor || DEFAULT_ACCESSORY_ZONE_FLOOR_COLOR;
                        const activeHex =
                          curColor.toLowerCase() === hex.toLowerCase();
                        return (
                          <button
                            key={hex}
                            type="button"
                            onClick={() =>
                              updateAccessoryZone(zone.id, { floorColor: hex })
                            }
                            className={`w-4 h-4 rounded-sm border transition ${
                              activeHex
                                ? 'border-white scale-110'
                                : 'border-slate-700 hover:border-slate-400'
                            }`}
                            style={{ backgroundColor: hex }}
                            title={`设置地板颜色为 ${hex}`}
                          />
                        );
                      })}
                      <input
                        type="color"
                        value={
                          zone.floorColor || DEFAULT_ACCESSORY_ZONE_FLOOR_COLOR
                        }
                        onChange={(e) =>
                          updateAccessoryZone(zone.id, {
                            floorColor: e.target.value,
                          })
                        }
                        className="w-5 h-4 bg-transparent border border-slate-700 rounded cursor-pointer p-0"
                        title="自定义地板颜色"
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </aside>
  );
};

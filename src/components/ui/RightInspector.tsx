import React, { useEffect, useMemo, useState } from 'react';
import {
  Anchor,
  Camera,
  Copy,
  Eye,
  EyeOff,
  Link2,
  Move,
  RefreshCw,
  RotateCcw,
  Ruler,
  Trash2,
  Type,
} from 'lucide-react';
import { useDesignStore } from '../../store/useDesignStore';
import {
  AnnotationFontSize,
  AxisKey,
  Part,
  ProfileSection,
  Vec3,
} from '../../types/design';
import { buildKinematicGraph } from '../../engine/kinematics';
import {
  ANNOTATION_COLOR_PRESETS,
  resolveMeasureAnnotation,
  round1Vec3,
} from '../../engine/annotations';
import { getMeasureTargetName } from '../../engine/measure';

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
  disabled?: boolean;
  onChange: (v: number) => void;
}> = ({ label, value, step = 10, disabled, onChange }) => {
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
    const rounded = Math.round(parsed * 10) / 10;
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
  const selectedHingeId = useDesignStore((s) => s.selectedHingeId);
  const selectedAnnotationId = useDesignStore((s) => s.selectedAnnotationId);
  const hingeAngles = useDesignStore((s) => s.hingeAngles);

  const setAnnotateTool = useDesignStore((s) => s.setAnnotateTool);
  const updateAnnotation = useDesignStore((s) => s.updateAnnotation);
  const deleteAnnotation = useDesignStore((s) => s.deleteAnnotation);
  const setAnnotationGroup = useDesignStore((s) => s.setAnnotationGroup);
  const requestScreenshot = useDesignStore((s) => s.requestScreenshot);

  const updatePart = useDesignStore((s) => s.updatePart);
  const updateSeatConfig = useDesignStore((s) => s.updateSeatConfig);
  const updateSlideRailConfig = useDesignStore((s) => s.updateSlideRailConfig);
  const setPartGroup = useDesignStore((s) => s.setPartGroup);
  const duplicatePart = useDesignStore((s) => s.duplicatePart);
  const deletePart = useDesignStore((s) => s.deletePart);
  const updateHinge = useDesignStore((s) => s.updateHinge);
  const setDesignHingeAngle = useDesignStore((s) => s.setDesignHingeAngle);
  const commitHistorySnapshot = useDesignStore((s) => s.commitHistorySnapshot);
  const deleteHinge = useDesignStore((s) => s.deleteHinge);
  const addFastenerVan = useDesignStore((s) => s.addFastenerVan);
  const updateFastenerLabel = useDesignStore((s) => s.updateFastenerLabel);
  const deleteFastener = useDesignStore((s) => s.deleteFastener);
  const updateVanBounds = useDesignStore((s) => s.updateVanBounds);
  const setHingeAngle = useDesignStore((s) => s.setHingeAngle);
  const resetAssembly = useDesignStore((s) => s.resetAssembly);
  const selectHinge = useDesignStore((s) => s.selectHinge);

  const kinematicGraph = useMemo(
    () => buildKinematicGraph(project.parts, project.hinges, project.fasteners),
    [project.parts, project.hinges, project.fasteners]
  );

  const selectedPart = project.parts.find((p) => p.id === selectedPartId);
  const selectedHinge = project.hinges.find((h) => h.id === selectedHingeId);

  const partNameById = (id?: string) =>
    project.parts.find((p) => p.id === id)?.name ?? '未知构件';

  // === Annotate Mode Inspector ===
  if (mode === 'annotate') {
    const selectedAnn = (project.annotations ?? []).find(
      (a) => a.id === selectedAnnotationId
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
                className={`w-6 h-6 rounded-full border-2 transition ${
                  selectedAnn.color === hex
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
            <div>
              <span className="text-[10px] text-slate-400">字体大小</span>
              <div className="mt-1 grid grid-cols-3 gap-1">
                {(
                  [
                    ['sm', '小'],
                    ['md', '中'],
                    ['lg', '大'],
                  ] as Array<[AnnotationFontSize, string]>
                ).map(([sz, lbl]) => (
                  <button
                    key={sz}
                    onClick={() =>
                      updateAnnotation(selectedAnn.id, { fontSize: sz })
                    }
                    className={`py-1 rounded text-xs border transition ${
                      selectedAnn.fontSize === sz
                        ? 'bg-sky-600/25 border-sky-400 text-sky-100'
                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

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

  // === Hinge Inspector ===
  if (selectedHinge) {
    const curAngle =
      mode === 'assembly'
        ? hingeAngles[selectedHinge.id] ?? selectedHinge.designAngle
        : selectedHinge.designAngle;
    const oh = kinematicGraph.orientedHingesById.get(selectedHinge.id);

    return (
      <aside className="w-72 bg-slate-900/95 border-l border-slate-800 p-3.5 overflow-y-auto shrink-0 space-y-4 z-10">
        <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
          <div className="flex items-center gap-1.5 text-amber-300 font-semibold text-xs">
            <RefreshCw className="w-4 h-4" />
            <span>90° 合页连接件</span>
          </div>
          {mode === 'design' && (
            <button
              onClick={() => deleteHinge(selectedHinge.id)}
              className="p-1 rounded text-slate-400 hover:text-rose-400 hover:bg-slate-800"
              title="删除合页连接件"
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
              <span className="text-slate-500">合页开合范围</span>
              <span className="text-amber-300 font-mono">0° ~ 90°</span>
            </div>
          </div>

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
          <div className="bg-amber-950/30 border border-amber-500/40 rounded-lg p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-amber-200">
                {mode === 'assembly' ? '合页旋转角度' : '合页角度（联动旋转）'}
              </span>
              <span className="text-sm font-mono font-bold text-amber-300">
                {curAngle.toFixed(1)}°
              </span>
            </div>
            {oh?.isLocked ? (
              <p className="text-[11px] text-rose-300">
                该合页两端已被刚性固定件锁死，无法旋转。
              </p>
            ) : (
              <>
                <input
                  type="range"
                  min={0}
                  max={90}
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
                  className="w-full accent-amber-500 cursor-pointer"
                />
                <div className="grid grid-cols-5 gap-1">
                  {[0, 30, 45, 60, 90].map((preset) => (
                    <button
                      key={preset}
                      onClick={() => {
                        if (mode === 'assembly') {
                          setHingeAngle(selectedHinge.id, preset);
                        } else {
                          setDesignHingeAngle(selectedHinge.id, preset, true);
                        }
                      }}
                      className="py-1 rounded bg-slate-900 hover:bg-amber-600/40 border border-slate-700 text-[10px] font-mono text-slate-200 transition"
                    >
                      {preset}°
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>

          {mode === 'design' && (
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

  // === Part Inspector ===
  if (selectedPart) {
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

    return (
      <aside className="w-72 bg-slate-900/95 border-l border-slate-800 p-3.5 overflow-y-auto shrink-0 space-y-4 z-10">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
          <span className="text-xs font-semibold text-sky-300">
            {selectedPart.type === 'panel'
              ? '板材属性'
              : selectedPart.type === 'profile'
                ? '铝型材属性'
                : selectedPart.type === 'seat-single'
                  ? '单人座椅属性'
                  : selectedPart.type === 'seat-double'
                    ? '双人座椅属性'
                    : selectedPart.type === 'bathroom'
                      ? '卫生间属性（百褶浴帘）'
                      : selectedPart.type === 'slide-rail'
                        ? '嵌入式滑轨属性'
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
          {group?.isFixedToVan ? (
            <span className="text-rose-300 font-medium">🔒 已固定到车体</span>
          ) : group?.parentHingeId ? (
            <span className="text-amber-300 font-medium">⟳ 合页联动可旋转</span>
          ) : (
            <span className="text-slate-400 font-medium">⏸ 静止（无合页旋转）</span>
          )}
        </div>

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
              max={90}
              step={1}
              value={hingeAngles[parentHinge.id] ?? parentHinge.designAngle}
              onChange={(e) =>
                setHingeAngle(parentHinge.id, parseFloat(e.target.value))
              }
              className="w-full accent-amber-500 cursor-pointer"
            />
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
              {(project.groups ?? []).map((g) => (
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
          {selectedPart.type === 'profile' ? (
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
            <div className="space-y-2">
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

        {/* Position & Rotation (hidden for slide-rail, which uses panel-embedded U/V position) */}
        {selectedPart.type !== 'slide-rail' && (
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
                      max={90}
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
            显示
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
          <span className="block text-[11px] font-medium text-sky-300/90">
            后轮毂包 (mm)
          </span>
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
              label="轮毂包长度"
              step={10}
              value={project.van.wheelArchLength}
              onChange={(v) =>
                updateVanBounds({ wheelArchLength: Math.max(0, v) })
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
    </aside>
  );
};

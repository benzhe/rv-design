import React, { useMemo } from 'react';
import { RefreshCw, RotateCw, X } from 'lucide-react';
import { useDesignStore } from '../../store/useDesignStore';
import {
  formatProfileSpecLabel,
  Part,
  PartType,
  PROFILE_PIVOT_ANCHOR_LABELS,
} from '../../types/design';
import {
  buildKinematicGraph,
  getSocketPanelSpec,
} from '../../engine/kinematics';

interface MobileAssemblyInfoPanelProps {
  isLandscape: boolean;
}

const PART_TYPE_LABELS: Record<PartType, string> = {
  panel: '板材',
  profile: '铝型材',
  'angle-aluminum': '角铝',
  cushion: '软垫',
  'seat-single': '单人座椅',
  'seat-double': '双人座椅',
  bathroom: '卫生间',
  'slide-rail': '嵌入式滑轨',
  drawer: '抽屉',
  'cabinet-door': '柜门',
  'socket-86': '组合插座',
  sink: '水槽',
  'overhead-bag': '吊顶收纳包',
};

function formatMm(v: number): string {
  if (!Number.isFinite(v)) return '0';
  const rounded = Math.round(v * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

interface MetricItem {
  label: string;
  value: string;
  highlight?: boolean;
}

function getPartMetrics(part: Part, vanHeight: number): MetricItem[] {
  switch (part.type) {
    case 'profile': {
      const sec = part.profileSection ?? '3030';
      const specLabel = formatProfileSpecLabel(sec, part.profileSealedFaces);
      const sealedCount = part.profileSealedFaces
        ? new Set(part.profileSealedFaces).size
        : 0;
      const items: MetricItem[] = [
        {
          label: '型材长度',
          value: `${formatMm(part.size[0])} mm`,
          highlight: true,
        },
        {
          label: '型材规格',
          value: specLabel,
        },
        {
          label: '截面 (高×深)',
          value: `${formatMm(part.size[1])} × ${formatMm(part.size[2])} mm`,
        },
      ];
      if (sealedCount > 0) {
        items.push({
          label: '封槽状态',
          value: `${sealedCount} 面封槽`,
        });
      }
      return items;
    }

    case 'angle-aluminum': {
      const cfg = part.angleAluminumConfig ?? {
        shortLeg: part.size[1] || 20,
        longLeg: part.size[2] || 30,
        thickness: 2,
      };
      return [
        {
          label: '角铝长度',
          value: `${formatMm(part.size[0])} mm`,
          highlight: true,
        },
        {
          label: '短边 × 长边',
          value: `${formatMm(cfg.shortLeg)} × ${formatMm(cfg.longLeg)} mm`,
        },
        {
          label: '厚度',
          value: `${formatMm(cfg.thickness)} mm`,
        },
      ];
    }

    case 'seat-single':
    case 'seat-double': {
      const cfg = part.seatConfig;
      if (cfg) {
        return [
          { label: '宽度 (X)', value: `${formatMm(cfg.seatWidth)} mm` },
          { label: '坐高', value: `${formatMm(cfg.seatHeight)} mm` },
          { label: '坐深', value: `${formatMm(cfg.seatDepth)} mm` },
          { label: '靠背高', value: `${formatMm(cfg.backrestHeight)} mm` },
        ];
      }
      return [
        { label: '宽 (X)', value: `${formatMm(part.size[0])} mm` },
        { label: '高 (Y)', value: `${formatMm(part.size[1])} mm` },
        { label: '深 (Z)', value: `${formatMm(part.size[2])} mm` },
      ];
    }

    case 'bathroom': {
      const isFolded = part.bathroomConfig?.curtainState === 'folded';
      return [
        { label: '宽 (X)', value: `${formatMm(part.size[0])} mm` },
        { label: '高 (Y)', value: `${formatMm(vanHeight)} mm` },
        { label: '深 (Z)', value: `${formatMm(part.size[2])} mm` },
        { label: '浴帘状态', value: isFolded ? '折叠（半宽）' : '展开（全宽）' },
      ];
    }

    case 'drawer': {
      const cfg = part.drawerConfig;
      return [
        { label: '宽 (X)', value: `${formatMm(part.size[0])} mm` },
        {
          label: '高 (Y)',
          value: `${formatMm(cfg?.height ?? part.size[1])} mm`,
        },
        {
          label: '深 (Z)',
          value: `${formatMm(cfg?.depth ?? part.size[2])} mm`,
        },
        ...(cfg
          ? [{ label: '拉出行程', value: `${formatMm(cfg.pullTravel)} mm` }]
          : []),
      ];
    }

    case 'cabinet-door': {
      const cfg = part.cabinetDoorConfig;
      const doorW =
        cfg?.mountMode === 'panel' && cfg.width
          ? cfg.width
          : Math.max(part.size[0], part.size[2]);
      return [
        { label: '门宽', value: `${formatMm(doorW)} mm` },
        {
          label: '门高',
          value: `${formatMm(cfg?.height ?? part.size[1])} mm`,
        },
        {
          label: '门厚',
          value: `${formatMm(cfg?.thickness ?? Math.min(part.size[0], part.size[2]))} mm`,
        },
        ...(cfg
          ? [{ label: '最大开角', value: `${cfg.maxOpenAngle}°` }]
          : []),
      ];
    }

    case 'slide-rail': {
      const cfg = part.slideRailConfig;
      return [
        {
          label: '滑轨长度',
          value: `${formatMm(cfg?.length ?? part.size[0])} mm`,
          highlight: true,
        },
        {
          label: '滑轨宽度',
          value: `${formatMm(cfg?.width ?? part.size[1])} mm`,
        },
      ];
    }

    case 'socket-86': {
      if (part.socket86Config) {
        const spec = getSocketPanelSpec(part.socket86Config);
        return [
          {
            label: '面板尺寸',
            value: `${spec.panelLength} × ${spec.panelHeight} mm`,
          },
          {
            label: '开孔尺寸',
            value: `${spec.cutoutLength} × ${spec.cutoutHeight} mm`,
          },
          {
            label: '插口配置',
            value: `国标 ${spec.gbCount} / 取电 ${spec.dcCount}`,
          },
        ];
      }
      return [
        { label: '宽 (X)', value: `${formatMm(part.size[0])} mm` },
        { label: '高 (Y)', value: `${formatMm(part.size[1])} mm` },
        { label: '深 (Z)', value: `${formatMm(part.size[2])} mm` },
      ];
    }

    case 'sink': {
      const cfg = part.sinkConfig;
      if (cfg) {
        return [
          {
            label: '外形 (宽×长)',
            value: `${formatMm(cfg.outerWidth)} × ${formatMm(cfg.outerLength)} mm`,
          },
          {
            label: '开槽 (宽×长)',
            value: `${formatMm(cfg.cutoutWidth)} × ${formatMm(cfg.cutoutLength)} mm`,
          },
          { label: '整体高度', value: `${formatMm(cfg.height)} mm` },
        ];
      }
      return [
        { label: '宽 (X)', value: `${formatMm(part.size[0])} mm` },
        { label: '高 (Y)', value: `${formatMm(part.size[1])} mm` },
        { label: '深 (Z)', value: `${formatMm(part.size[2])} mm` },
      ];
    }

    default:
      return [
        { label: '宽 (X)', value: `${formatMm(part.size[0])} mm` },
        { label: '高 (Y)', value: `${formatMm(part.size[1])} mm` },
        { label: '深 (Z)', value: `${formatMm(part.size[2])} mm` },
      ];
  }
}

export const MobileAssemblyInfoPanel: React.FC<MobileAssemblyInfoPanelProps> = ({
  isLandscape,
}) => {
  const project = useDesignStore((s) => s.project);
  const selectedPartId = useDesignStore((s) => s.selectedPartId);
  const selectedHingeId = useDesignStore((s) => s.selectedHingeId);
  const selectedProfilePivotId = useDesignStore((s) => s.selectedProfilePivotId);
  const hingeAngles = useDesignStore((s) => s.hingeAngles);
  const profilePivotAngles = useDesignStore((s) => s.profilePivotAngles);
  const drawerPulls = useDesignStore((s) => s.drawerPulls);
  const cabinetDoorAngles = useDesignStore((s) => s.cabinetDoorAngles);

  const selectPart = useDesignStore((s) => s.selectPart);
  const setHingeAngle = useDesignStore((s) => s.setHingeAngle);
  const setProfilePivotAngle = useDesignStore((s) => s.setProfilePivotAngle);
  const setDrawerPull = useDesignStore((s) => s.setDrawerPull);
  const setCabinetDoorAngle = useDesignStore((s) => s.setCabinetDoorAngle);
  const updateSeatConfig = useDesignStore((s) => s.updateSeatConfig);
  const updatePart = useDesignStore((s) => s.updatePart);

  const kinematicGraph = useMemo(
    () => buildKinematicGraph(project.parts, project.hinges, project.fasteners),
    [project.parts, project.hinges, project.fasteners]
  );

  const selectedPart = selectedPartId
    ? project.parts.find((p) => p.id === selectedPartId)
    : undefined;
  const selectedHinge = selectedHingeId
    ? project.hinges.find((h) => h.id === selectedHingeId)
    : undefined;
  const selectedProfilePivot = selectedProfilePivotId
    ? (project.profilePivots ?? []).find((pv) => pv.id === selectedProfilePivotId)
    : undefined;

  if (!selectedPart && !selectedHinge && !selectedProfilePivot) {
    return null;
  }

  const containerClass = isLandscape
    ? 'absolute top-0 right-0 bottom-0 z-20 w-64 max-w-[44vw] bg-slate-900/92 backdrop-blur-md border-l border-slate-700/80 shadow-2xl flex flex-col overflow-hidden'
    : 'absolute bottom-0 inset-x-0 z-20 max-h-[44vh] bg-slate-900/92 backdrop-blur-md border-t border-slate-700/80 rounded-t-2xl shadow-2xl flex flex-col overflow-hidden pb-[env(safe-area-inset-bottom)]';
    : 'absolute bottom-0 inset-x-0 z-20 max-h-[50%] bg-slate-900/92 backdrop-blur-md border-t border-slate-700/80 rounded-t-2xl shadow-2xl flex flex-col overflow-hidden';

  const bodyPaddingClass = isLandscape
    ? 'p-3.5'
    : 'px-3.5 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))]';

  // Directly selected Hinge90
  if (selectedHinge) {
    const is180 = selectedHinge.maxAngle === 180;
    const maxAngle = is180 ? 180 : 90;
    const curAngle = hingeAngles[selectedHinge.id] ?? selectedHinge.designAngle;
    const oh = kinematicGraph.orientedHingesById.get(selectedHinge.id);
    const partAName =
      project.parts.find((p) => p.id === selectedHinge.partAId)?.name ?? '未知';
    const partBName =
      project.parts.find((p) => p.id === selectedHinge.partBId)?.name ?? '未知';

    return (
      <section className={containerClass} aria-label="连接件关键信息">
        <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <RefreshCw
              className={`w-4 h-4 shrink-0 ${
                is180 ? 'text-teal-400' : 'text-amber-400'
              }`}
            />
            <span className="text-sm font-semibold text-slate-100 truncate">
              {selectedHinge.name}
            </span>
          </div>
          <button
            type="button"
            onClick={() => selectPart(null)}
            className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 shrink-0"
            aria-label="关闭信息面板"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3.5 overflow-y-auto space-y-3">
        <div className={`flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-3 ${bodyPaddingClass}`}>
          <div className="grid grid-cols-2 gap-2">
            <div className="bg-slate-950/75 border border-slate-800 rounded-lg px-2.5 py-1.5">
              <div className="text-[10px] text-slate-400">连接构件 A</div>
              <div className="text-xs text-slate-100 truncate mt-0.5">
                {partAName}
              </div>
            </div>
            <div className="bg-slate-950/75 border border-slate-800 rounded-lg px-2.5 py-1.5">
              <div className="text-[10px] text-slate-400">连接构件 B</div>
              <div className="text-xs text-slate-100 truncate mt-0.5">
                {partBName}
              </div>
            </div>
          </div>

          <div className="bg-amber-950/30 border border-amber-500/40 rounded-lg p-2.5 space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-amber-200">
                {is180 ? '180° 旋转角度' : '90° 合页角度'}
              </span>
              <span className="font-mono font-semibold text-amber-300">
                {curAngle.toFixed(0)}° / {maxAngle}°
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={maxAngle}
              step={1}
              disabled={oh?.isLocked}
              value={curAngle}
              onChange={(e) =>
                setHingeAngle(selectedHinge.id, parseFloat(e.target.value))
              }
              className="w-full accent-amber-500 cursor-pointer disabled:opacity-40"
            />
          </div>
        </div>
      </section>
    );
  }

  // Directly selected ProfilePivot
  if (selectedProfilePivot) {
    const curAngle =
      profilePivotAngles[selectedProfilePivot.id] ??
      selectedProfilePivot.designAngle;
    const targetPart = project.parts.find(
      (p) => p.id === selectedProfilePivot.partId
    );
    const gid = kinematicGraph.partToGroupId.get(selectedProfilePivot.partId);
    const group = gid ? kinematicGraph.groupsById.get(gid) : undefined;

    return (
      <section className={containerClass} aria-label="截面旋转件关键信息">
        <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <RotateCw className="w-4 h-4 text-purple-400 shrink-0" />
            <span className="text-sm font-semibold text-slate-100 truncate">
              {selectedProfilePivot.name}
            </span>
          </div>
          <button
            type="button"
            onClick={() => selectPart(null)}
            className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 shrink-0"
            aria-label="关闭信息面板"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3.5 overflow-y-auto space-y-3">
        <div className={`flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-3 ${bodyPaddingClass}`}>
          <div className="grid grid-cols-2 gap-2">
            <div className="bg-slate-950/75 border border-slate-800 rounded-lg px-2.5 py-1.5">
              <div className="text-[10px] text-slate-400">所属铝型材</div>
              <div className="text-xs text-slate-100 truncate mt-0.5">
                {targetPart?.name ?? '未知'}
              </div>
            </div>
            <div className="bg-slate-950/75 border border-slate-800 rounded-lg px-2.5 py-1.5">
              <div className="text-[10px] text-slate-400">旋转轴锚点</div>
              <div className="text-xs text-slate-100 truncate mt-0.5">
                {PROFILE_PIVOT_ANCHOR_LABELS[selectedProfilePivot.anchor]}
              </div>
            </div>
          </div>

          <div className="bg-purple-950/30 border border-purple-500/40 rounded-lg p-2.5 space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-purple-200">旋转角度</span>
              <span className="font-mono font-semibold text-purple-300">
                {curAngle.toFixed(0)}°
              </span>
            </div>
            <input
              type="range"
              min={-180}
              max={180}
              step={1}
              disabled={Boolean(group?.isFixedToVan)}
              value={curAngle}
              onChange={(e) =>
                setProfilePivotAngle(
                  selectedProfilePivot.id,
                  parseFloat(e.target.value)
                )
              }
              className="w-full accent-purple-500 cursor-pointer disabled:opacity-40"
            />
          </div>
        </div>
      </section>
    );
  }

  // Selected Part
  if (!selectedPart) return null;

  const metrics = getPartMetrics(selectedPart, project.van.height);
  const groupName = selectedPart.groupId
    ? (project.groups ?? []).find((g) => g.id === selectedPart.groupId)?.name
    : undefined;
  const zoneName = selectedPart.zoneId
    ? (project.accessoryZones ?? []).find((z) => z.id === selectedPart.zoneId)
        ?.name
    : undefined;

  const gid = kinematicGraph.partToGroupId.get(selectedPart.id);
  const kinGroup = gid ? kinematicGraph.groupsById.get(gid) : undefined;
  const parentHinge = kinGroup?.parentHingeId
    ? project.hinges.find((h) => h.id === kinGroup.parentHingeId)
    : undefined;
  const parentHingeOriented = parentHinge
    ? kinematicGraph.orientedHingesById.get(parentHinge.id)
    : undefined;
  const groupPivots = (project.profilePivots ?? []).filter((pv) =>
    kinGroup?.partIds.includes(pv.partId)
  );

  const statusBadge =
    selectedPart.type === 'drawer'
      ? { text: '可抽拉', cls: 'bg-sky-500/20 text-sky-300 border-sky-500/40' }
      : selectedPart.type === 'cabinet-door'
        ? {
            text: '可开合',
            cls: 'bg-orange-500/20 text-orange-300 border-orange-500/40',
          }
        : kinGroup?.isFixedToVan
          ? {
              text: '已固定车体',
              cls: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
            }
          : parentHinge
            ? {
                text: '合页联动',
                cls: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
              }
            : groupPivots.length > 0
              ? {
                  text: '截面旋转',
                  cls: 'bg-purple-500/20 text-purple-300 border-purple-500/40',
                }
              : null;

  const gridColsClass = isLandscape
    ? 'grid-cols-2'
    : metrics.length === 3
      ? 'grid-cols-3'
      : 'grid-cols-2';

  return (
    <section className={containerClass} aria-label="构件关键信息">
      {/* Drag handle indicator for portrait bottom sheet */}
      {!isLandscape && (
        <div className="flex justify-center pt-1.5 pb-0.5 shrink-0">
          <div className="w-9 h-1 rounded-full bg-slate-700" />
        </div>
      )}

      {/* Header: Name + Type + Close */}
      <div className="flex items-start justify-between gap-2 px-3.5 py-2 border-b border-slate-800/90 shrink-0">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="w-2.5 h-2.5 rounded-full border border-white/25 shrink-0"
              style={{ backgroundColor: selectedPart.color }}
            />
            <h2 className="text-sm font-semibold text-slate-100 truncate">
              {selectedPart.name}
            </h2>
          </div>
          <div className="flex items-center flex-wrap gap-1.5">
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-500/35 text-sky-300 font-medium">
              {PART_TYPE_LABELS[selectedPart.type]}
            </span>
            {statusBadge && (
              <span
                className={`text-[10px] px-1.5 py-0.5 rounded border ${statusBadge.cls}`}
              >
                {statusBadge.text}
              </span>
            )}
            {groupName && (
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 truncate max-w-[120px]">
                {groupName}
              </span>
            )}
            {zoneName && (
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 truncate max-w-[120px]">
                {zoneName}
              </span>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => selectPart(null)}
          className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 shrink-0"
          aria-label="关闭构件信息"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Body: Key Dimensions + Compact Interactive Assembly Controls */}
      <div className="p-3 overflow-y-auto space-y-2.5">
      <div className={`flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-2.5 ${bodyPaddingClass}`}>
        <div className={`grid ${gridColsClass} gap-2`}>
          {metrics.map((m) => (
            <div
              key={m.label}
              className={`rounded-lg px-2.5 py-1.5 border ${
                m.highlight
                  ? 'bg-sky-950/50 border-sky-500/45'
                  : 'bg-slate-950/75 border-slate-800'
              }`}
            >
              <div className="text-[10px] text-slate-400 leading-tight">
                {m.label}
              </div>
              <div
                className={`text-xs font-mono font-semibold mt-0.5 truncate ${
                  m.highlight ? 'text-sky-200' : 'text-slate-100'
                }`}
              >
                {m.value}
              </div>
            </div>
          ))}
        </div>

        {/* Inline assembly controls for interactive parts */}
        {parentHinge && !parentHingeOriented?.isLocked && (
          <div className="bg-amber-950/30 border border-amber-500/40 rounded-lg px-2.5 py-2 space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-amber-200 truncate">{parentHinge.name}</span>
              <span className="font-mono font-semibold text-amber-300 shrink-0 ml-2">
                {(hingeAngles[parentHinge.id] ?? parentHinge.designAngle).toFixed(
                  0
                )}
                °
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

        {groupPivots.length > 0 && !kinGroup?.isFixedToVan && (
          <div className="space-y-1.5">
            {groupPivots.map((pv) => {
              const ang = profilePivotAngles[pv.id] ?? pv.designAngle;
              return (
                <div
                  key={pv.id}
                  className="bg-purple-950/30 border border-purple-500/40 rounded-lg px-2.5 py-2 space-y-1"
                >
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-purple-200 truncate">{pv.name}</span>
                    <span className="font-mono font-semibold text-purple-300 shrink-0 ml-2">
                      {ang.toFixed(0)}°
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-180}
                    max={180}
                    step={1}
                    value={ang}
                    onChange={(e) =>
                      setProfilePivotAngle(pv.id, parseFloat(e.target.value))
                    }
                    className="w-full accent-purple-500 cursor-pointer"
                  />
                </div>
              );
            })}
          </div>
        )}

        {selectedPart.type === 'drawer' && selectedPart.drawerConfig && (
          <div className="bg-amber-950/30 border border-amber-500/40 rounded-lg px-2.5 py-2 space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-amber-200">抽屉拉出</span>
              <span className="font-mono font-semibold text-amber-300">
                {Math.round(drawerPulls[selectedPart.id] ?? 0)} /{' '}
                {selectedPart.drawerConfig.pullTravel} mm
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={selectedPart.drawerConfig.pullTravel}
              step={5}
              value={drawerPulls[selectedPart.id] ?? 0}
              onChange={(e) =>
                setDrawerPull(selectedPart.id, parseFloat(e.target.value))
              }
              className="w-full accent-amber-400 cursor-pointer"
            />
          </div>
        )}

        {selectedPart.type === 'cabinet-door' &&
          selectedPart.cabinetDoorConfig && (
            <div className="bg-orange-950/30 border border-orange-500/40 rounded-lg px-2.5 py-2 space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-orange-200">柜门开合</span>
                <span className="font-mono font-semibold text-orange-300">
                  {Math.round(cabinetDoorAngles[selectedPart.id] ?? 0)}° /{' '}
                  {selectedPart.cabinetDoorConfig.maxOpenAngle}°
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={selectedPart.cabinetDoorConfig.maxOpenAngle}
                step={1}
                value={cabinetDoorAngles[selectedPart.id] ?? 0}
                onChange={(e) =>
                  setCabinetDoorAngle(
                    selectedPart.id,
                    parseFloat(e.target.value)
                  )
                }
                className="w-full accent-orange-400 cursor-pointer"
              />
            </div>
          )}

        {(selectedPart.type === 'seat-single' ||
          selectedPart.type === 'seat-double') &&
          selectedPart.seatConfig && (
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() =>
                  updateSeatConfig(selectedPart.id, { foldedFlat: false })
                }
                className={`py-1.5 rounded-lg text-xs border transition ${
                  !selectedPart.seatConfig.foldedFlat
                    ? 'bg-indigo-600 border-indigo-400 text-white font-medium'
                    : 'bg-slate-950 border-slate-800 text-slate-400'
                }`}
              >
                正常坐姿
              </button>
              <button
                type="button"
                onClick={() =>
                  updateSeatConfig(selectedPart.id, { foldedFlat: true })
                }
                className={`py-1.5 rounded-lg text-xs border transition ${
                  selectedPart.seatConfig.foldedFlat
                    ? 'bg-indigo-600 border-indigo-400 text-white font-medium'
                    : 'bg-slate-950 border-slate-800 text-slate-400'
                }`}
              >
                趴平状态
              </button>
            </div>
          )}

        {selectedPart.type === 'bathroom' && (
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() =>
                updatePart(selectedPart.id, {
                  bathroomConfig: { curtainState: 'expanded' },
                })
              }
              className={`py-1.5 rounded-lg text-xs border transition ${
                selectedPart.bathroomConfig?.curtainState !== 'folded'
                  ? 'bg-cyan-600 border-cyan-400 text-white font-medium'
                  : 'bg-slate-950 border-slate-800 text-slate-400'
              }`}
            >
              展开浴帘
            </button>
            <button
              type="button"
              onClick={() =>
                updatePart(selectedPart.id, {
                  bathroomConfig: { curtainState: 'folded' },
                })
              }
              className={`py-1.5 rounded-lg text-xs border transition ${
                selectedPart.bathroomConfig?.curtainState === 'folded'
                  ? 'bg-cyan-600 border-cyan-400 text-white font-medium'
                  : 'bg-slate-950 border-slate-800 text-slate-400'
              }`}
            >
              折叠浴帘
            </button>
          </div>
        )}
      </div>
    </section>
  );
};

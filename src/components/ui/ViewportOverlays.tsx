import React, { useMemo } from 'react';
import {
  Camera,
  Copy,
  Magnet,
  Minus,
  MousePointer2,
  Move,
  Plus,
  RotateCw,
  RotateCcw,
  Ruler,
  Type,
  X,
} from 'lucide-react';
import { useDesignStore } from '../../store/useDesignStore';
import {
  MAX_ANNOTATION_FONT_SIZE,
  MIN_ANNOTATION_FONT_SIZE,
  Part,
  ProfileSection,
  VAN_FACE_LABELS,
  VanFaceKey,
} from '../../types/design';
import { normalizeAnnotationFontSize } from '../../engine/annotations';
import {
  computeShortestDistanceMm,
  getMeasureTargetName,
} from '../../engine/measure';

const VAN_FACE_KEYS: VanFaceKey[] = [
  'floor',
  'ceiling',
  'left',
  'right',
  'front',
  'rear',
];

export const ViewportOverlays: React.FC = () => {
  const mode = useDesignStore((s) => s.mode);
  const activeTool = useDesignStore((s) => s.activeTool);
  const annotateTool = useDesignStore((s) => s.annotateTool);
  const pendingAnnotateMeasureTarget = useDesignStore(
    (s) => s.pendingAnnotateMeasureTarget
  );
  const pendingFirstPartId = useDesignStore((s) => s.pendingFirstPartId);
  const pendingMeasureTarget = useDesignStore((s) => s.pendingMeasureTarget);
  const measurePair = useDesignStore((s) => s.measurePair);
  const newProfileSection = useDesignStore((s) => s.newProfileSection);
  const profileDrawStartMm = useDesignStore((s) => s.profileDrawStartMm);
  const gizmoMode = useDesignStore((s) => s.gizmoMode);
  const snapMm = useDesignStore((s) => s.snapMm);
  const enablePartSnap = useDesignStore((s) => s.enablePartSnap);
  const toast = useDesignStore((s) => s.toast);
  const parts = useDesignStore((s) => s.project.parts);
  const van = useDesignStore((s) => s.project.van);
  const annotationFontSize = normalizeAnnotationFontSize(
    useDesignStore((s) => s.project.annotationFontSize)
  );

  const setActiveTool = useDesignStore((s) => s.setActiveTool);
  const addCabinetDoorOnPanel = useDesignStore((s) => s.addCabinetDoorOnPanel);
  const addSocket86OnVanWall = useDesignStore((s) => s.addSocket86OnVanWall);
  const selectMeasureVanFace = useDesignStore((s) => s.selectMeasureVanFace);
  const clearMeasure = useDesignStore((s) => s.clearMeasure);
  const setNewProfileSection = useDesignStore((s) => s.setNewProfileSection);
  const setProfileDrawStartMm = useDesignStore((s) => s.setProfileDrawStartMm);
  const setGizmoMode = useDesignStore((s) => s.setGizmoMode);
  const setSnapMm = useDesignStore((s) => s.setSnapMm);
  const setEnablePartSnap = useDesignStore((s) => s.setEnablePartSnap);
  const resetAssembly = useDesignStore((s) => s.resetAssembly);
  const setAnnotateTool = useDesignStore((s) => s.setAnnotateTool);
  const selectAnnotateMeasureTarget = useDesignStore(
    (s) => s.selectAnnotateMeasureTarget
  );
  const setAnnotationFontSize = useDesignStore((s) => s.setAnnotationFontSize);
  const requestScreenshot = useDesignStore((s) => s.requestScreenshot);

  const pendingPartName = parts.find((p) => p.id === pendingFirstPartId)?.name;
  const pendingMeasureName = pendingMeasureTarget
    ? getMeasureTargetName(pendingMeasureTarget, parts)
    : null;
  const pendingAnnotateMeasureName = pendingAnnotateMeasureTarget
    ? getMeasureTargetName(pendingAnnotateMeasureTarget, parts)
    : null;

  const measureInfo = useMemo(() => {
    if (!measurePair) return null;
    const partsById = new Map<string, Part>();
    for (const p of parts) partsById.set(p.id, p);
    const result = computeShortestDistanceMm(
      measurePair[0],
      measurePair[1],
      partsById,
      van
    );
    if (!result) return null;
    return {
      nameA: getMeasureTargetName(measurePair[0], parts),
      nameB: getMeasureTargetName(measurePair[1], parts),
      result,
    };
  }, [measurePair, parts, van]);

  return (
    <>
      {/* Top-center floating HUD inside 3D viewport */}
      <div className="pointer-events-none absolute top-3 inset-x-3 z-10 flex flex-col items-center gap-2">
        {mode === 'design' ? (
          <div className="pointer-events-auto flex items-center gap-2 max-w-full whitespace-nowrap bg-slate-900/90 backdrop-blur border border-slate-700/80 rounded-lg px-2.5 py-1.5 shadow-lg">
            {/* Transform gizmo mode */}
            <div className="flex items-center gap-1">
              <button
                onClick={() => setGizmoMode('translate')}
                className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] transition ${
                  gizmoMode === 'translate'
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-300 hover:bg-slate-800'
                }`}
                title="移动工具 (W)"
              >
                <Move className="w-3 h-3" />
                移动
              </button>
              <button
                onClick={() => setGizmoMode('rotate')}
                className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] transition ${
                  gizmoMode === 'rotate'
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-300 hover:bg-slate-800'
                }`}
                title="旋转工具 (E)"
              >
                <RotateCw className="w-3 h-3" />
                旋转
              </button>
            </div>

            <span className="text-slate-700">|</span>

            {/* Part-to-part snap toggle */}
            <button
              onClick={() => setEnablePartSnap(!enablePartSnap)}
              className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] border transition ${
                enablePartSnap
                  ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                  : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:bg-slate-800'
              }`}
              title="移动板材/铝型材时自动吸附对齐附近构件"
            >
              <Magnet className="w-3 h-3" />
              构件吸附
            </button>

            <span className="text-slate-700">|</span>

            {/* Grid snap step */}
            <div className="flex items-center gap-1 text-[11px]">
              <span className="text-slate-400">网格:</span>
              {[0, 10, 50].map((mm) => (
                <button
                  key={mm}
                  onClick={() => setSnapMm(mm)}
                  className={`px-1.5 py-0.5 rounded font-mono transition ${
                    snapMm === mm
                      ? 'bg-sky-500/25 text-sky-200 border border-sky-500/50'
                      : 'text-slate-400 hover:bg-slate-800'
                  }`}
                >
                  {mm === 0 ? '关' : `${mm}mm`}
                </button>
              ))}
            </div>
          </div>
        ) : mode === 'assembly' ? (
          <div className="pointer-events-auto flex items-center gap-2.5 max-w-full whitespace-nowrap bg-amber-950/90 backdrop-blur border border-amber-500/50 rounded-lg px-3 py-1.5 shadow-lg">
            <span className="text-xs font-semibold text-amber-200 shrink-0">
              装配模式
            </span>
            <span className="text-amber-700 shrink-0">|</span>
            <span className="text-[11px] text-amber-200/85 truncate">
              拖动带有合页、截面旋转加工件的铝型材或柜门、抽屉，也可使用右侧滑块调整
            </span>
            <span className="text-amber-700 shrink-0">|</span>
            <button
              onClick={resetAssembly}
              className="flex items-center gap-1 shrink-0 px-2 py-0.5 rounded bg-slate-900/80 hover:bg-slate-800 border border-amber-500/40 text-[11px] text-amber-200 transition whitespace-nowrap"
            >
              <RotateCcw className="w-3 h-3 shrink-0" />
              一键复位
            </button>
          </div>
        ) : (
          <div className="pointer-events-auto flex items-center gap-2 max-w-full whitespace-nowrap bg-slate-900/92 backdrop-blur border border-fuchsia-500/45 rounded-lg px-2.5 py-1.5 shadow-lg">
            <div className="flex items-center gap-1">
              <button
                onClick={() => setAnnotateTool('select')}
                className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] transition ${
                  annotateTool === 'select'
                    ? 'bg-fuchsia-600 text-white'
                    : 'text-slate-300 hover:bg-slate-800'
                }`}
                title="选择并移动标注线条或文本标签"
              >
                <MousePointer2 className="w-3 h-3" />
                选择/移动
              </button>
              <button
                onClick={() => setAnnotateTool('add-measure')}
                className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] transition ${
                  annotateTool === 'add-measure'
                    ? 'bg-fuchsia-600 text-white'
                    : 'text-slate-300 hover:bg-slate-800'
                }`}
                title="新增测量标注（与量尺测距一致）"
              >
                <Ruler className="w-3 h-3" />
                测量标注
              </button>
              <button
                onClick={() => setAnnotateTool('add-text')}
                className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] transition ${
                  annotateTool === 'add-text'
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-300 hover:bg-slate-800'
                }`}
                title="新增文本标注"
              >
                <Type className="w-3 h-3" />
                文本标注
              </button>
            </div>

            <span className="text-slate-700">|</span>

            <div
              className="flex items-center gap-1"
              title="统一调整所有标注文字大小"
            >
              <span className="text-[11px] text-slate-400">字号</span>
              <button
                onClick={() => setAnnotationFontSize(annotationFontSize - 1)}
                disabled={annotationFontSize <= MIN_ANNOTATION_FONT_SIZE}
                className="p-1 rounded bg-slate-800/90 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed border border-slate-700 text-slate-200 transition"
                title="减小标注文字大小"
              >
                <Minus className="w-3 h-3" />
              </button>
              <span className="min-w-[34px] text-center font-mono text-[11px] text-fuchsia-200">
                {annotationFontSize}px
              </span>
              <button
                onClick={() => setAnnotationFontSize(annotationFontSize + 1)}
                disabled={annotationFontSize >= MAX_ANNOTATION_FONT_SIZE}
                className="p-1 rounded bg-slate-800/90 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed border border-slate-700 text-slate-200 transition"
                title="增大标注文字大小"
              >
                <Plus className="w-3 h-3" />
              </button>
            </div>

            <span className="text-slate-700">|</span>

            <div className="flex items-center gap-1">
              <button
                onClick={() => requestScreenshot('download')}
                className="flex items-center gap-1 px-2 py-1 rounded bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/50 text-[11px] text-emerald-200 transition"
                title="截图并下载 PNG（自动隐藏地面网格与坐标轴）"
              >
                <Camera className="w-3 h-3" />
                下载截图
              </button>
              <button
                onClick={() => requestScreenshot('clipboard')}
                className="flex items-center gap-1 px-2 py-1 rounded bg-slate-800/90 hover:bg-slate-700 border border-slate-600/70 text-[11px] text-slate-200 transition"
                title="截图并复制到剪贴板（自动隐藏地面网格与坐标轴）"
              >
                <Copy className="w-3 h-3" />
                复制截图
              </button>
            </div>
          </div>
        )}

        {/* Annotate Mode active tool banners */}
        {mode === 'annotate' && annotateTool === 'add-measure' && (
          <div className="pointer-events-auto flex flex-col items-center gap-1.5">
            <div className="flex items-center gap-2 bg-fuchsia-600/95 text-white px-3 py-1 rounded-full text-xs font-medium shadow-lg">
              <Ruler className="w-3.5 h-3.5" />
              <span>
                {pendingAnnotateMeasureName
                  ? `测量标注：已选「${pendingAnnotateMeasureName}」，请点击第二个构件或车厢面`
                  : '测量标注：请依次点击两个构件或车厢六面'}
              </span>
              <button
                onClick={() => setAnnotateTool('select')}
                className="p-0.5 rounded-full hover:bg-white/20"
                title="退出测量标注 (Esc)"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex items-center gap-1 bg-slate-900/92 backdrop-blur border border-fuchsia-500/40 rounded-lg px-2 py-1 shadow-lg">
              <span className="text-[10px] text-fuchsia-300/80 mr-1">
                快捷选车厢面:
              </span>
              {VAN_FACE_KEYS.map((face) => {
                const active =
                  pendingAnnotateMeasureTarget?.kind === 'van-face' &&
                  pendingAnnotateMeasureTarget.face === face;
                return (
                  <button
                    key={face}
                    onClick={() =>
                      selectAnnotateMeasureTarget({ kind: 'van-face', face })
                    }
                    className={`px-1.5 py-0.5 rounded text-[10px] border transition ${
                      active
                        ? 'bg-fuchsia-600 border-fuchsia-300 text-white'
                        : 'bg-slate-950/70 border-slate-700 text-slate-300 hover:border-fuchsia-400/60 hover:text-fuchsia-200'
                    }`}
                  >
                    {VAN_FACE_LABELS[face]}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {mode === 'annotate' && annotateTool === 'add-text' && (
          <div className="pointer-events-auto flex items-center gap-2 bg-sky-600/95 text-white px-3 py-1 rounded-full text-xs font-medium shadow-lg">
            <Type className="w-3.5 h-3.5" />
            <span>文本标注：点击任意构件表面或地面放置标注点</span>
            <button
              onClick={() => setAnnotateTool('select')}
              className="p-0.5 rounded-full hover:bg-white/20"
              title="退出文本标注 (Esc)"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Active tool banner */}
        {mode === 'design' && activeTool === 'add-profile' && (
          <div className="pointer-events-auto flex items-center gap-2 bg-sky-600/95 text-white px-3 py-1 rounded-full text-xs font-medium shadow-lg">
            <span>
              {profileDrawStartMm
                ? '移动鼠标选定长度截止点并点击完成（支持截面中心/型材侧面吸附）'
                : '点击场景、型材截面中心或侧面选定起始点（支持吸附）'}
            </span>
            <div className="flex items-center gap-0.5 bg-sky-900/60 rounded-full p-0.5">
              {(['2020', '3030', '3060', '4040'] as ProfileSection[]).map((sec) => (
                <button
                  key={sec}
                  onClick={() => setNewProfileSection(sec)}
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono transition ${
                    newProfileSection === sec
                      ? 'bg-white text-sky-900 font-bold'
                      : 'text-sky-100 hover:bg-sky-700/60'
                  }`}
                >
                  {sec}
                </button>
              ))}
            </div>
            {profileDrawStartMm && (
              <button
                onClick={() => setProfileDrawStartMm(null)}
                className="px-1.5 py-0.5 rounded bg-sky-800/80 hover:bg-sky-900 text-[10px]"
              >
                重选起点
              </button>
            )}
            <button
              onClick={() => setActiveTool('select')}
              className="p-0.5 rounded-full hover:bg-black/20"
              title="退出绘制 (Esc)"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {mode === 'design' && activeTool === 'measure' && (
          <div className="pointer-events-auto flex flex-col items-center gap-1.5">
            <div className="flex items-center gap-2 bg-fuchsia-700/95 text-white px-3 py-1 rounded-full text-xs font-medium shadow-lg">
              <Ruler className="w-3.5 h-3.5 shrink-0" />
              {measureInfo ? (
                <span className="font-mono">
                  {measureInfo.nameA} ↔ {measureInfo.nameB}：{measureInfo.result.distanceMm} mm
                  {measureInfo.result.isTouchingOrOverlapping
                    ? '（接触/重叠）'
                    : `  (ΔX ${measureInfo.result.deltaMm[0]} · ΔY ${measureInfo.result.deltaMm[1]} · ΔZ ${measureInfo.result.deltaMm[2]})`}
                </span>
              ) : pendingMeasureName ? (
                <span>已选「{pendingMeasureName}」，请再选一个构件或车身面</span>
              ) : (
                <span>量尺工具：依次选择两个构件或车身六个面测距</span>
              )}
              {measureInfo && (
                <button
                  onClick={clearMeasure}
                  className="px-1.5 py-0.5 rounded bg-fuchsia-900/70 hover:bg-fuchsia-950 text-[10px]"
                >
                  清除
                </button>
              )}
              <button
                onClick={() => setActiveTool('select')}
                className="p-0.5 rounded-full hover:bg-black/20"
                title="退出量尺 (Esc)"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Quick van-face selector buttons */}
            <div className="flex items-center gap-1 bg-slate-900/90 backdrop-blur border border-fuchsia-500/40 rounded-full px-2.5 py-1 shadow">
              <span className="text-[10px] text-fuchsia-300/80 mr-0.5">
                快捷选车身面:
              </span>
              {VAN_FACE_KEYS.map((face) => {
                const isSelected =
                  (pendingMeasureTarget?.kind === 'van-face' &&
                    pendingMeasureTarget.face === face) ||
                  Boolean(
                    measurePair?.some(
                      (t) => t.kind === 'van-face' && t.face === face
                    )
                  );
                return (
                  <button
                    key={face}
                    onClick={() => selectMeasureVanFace(face)}
                    className={`px-2 py-0.5 rounded-full text-[10px] transition ${
                      isSelected
                        ? 'bg-fuchsia-600 text-white font-medium'
                        : 'bg-slate-800/80 text-slate-200 hover:bg-fuchsia-700/60'
                    }`}
                  >
                    {VAN_FACE_LABELS[face]}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {mode === 'design' &&
          activeTool !== 'select' &&
          activeTool !== 'add-profile' &&
          activeTool !== 'measure' && (
          <div className="pointer-events-auto flex items-center gap-2 bg-amber-600/95 text-slate-950 px-3 py-1 rounded-full text-xs font-medium shadow-lg">
            <span>
              {activeTool === 'add-slide-rail'
                ? '请点击一块「板材」以将滑轨嵌入安装到该板材上'
                : activeTool === 'add-socket-86'
                ? '请点击一块「板材」或车厢「左/右侧车壁」以安装组合插座面板'
                : activeTool === 'add-sink'
                ? '请点击一块「水平面板」以开孔安装水槽'
                : activeTool === 'add-drawer'
                ? pendingPartName
                  ? `已选第一个支撑件「${pendingPartName}」，请点击第二个同类型支撑件`
                  : '请点击第一块「板材」或第一根「横向铝型材」以安装抽屉'
                : activeTool === 'add-cabinet-door'
                ? pendingPartName
                  ? `已选「${pendingPartName}」：点另一块板材=装在两板之间；再点该板材=直接开孔安装`
                  : '请点击「板材」安装柜门（点两块板=两板之间；点同一块板两次=直接开孔安装）'
                : activeTool === 'add-hinge'
                ? pendingPartName
                  ? `已选铝型材 A「${pendingPartName}」，请点击铝型材 B`
                  : '点击第一根「铝型材」以添加 90° 合页连接件'
                : activeTool === 'add-hinge-180'
                ? pendingPartName
                  ? `已选铝型材 A「${pendingPartName}」，请点击与其并行的铝型材 B`
                  : '点击第一根「铝型材」以添加 180° 旋转连接件（仅支持并行铝型材）'
                : activeTool === 'add-profile-pivot'
                ? '点击一根「铝型材」以添加截面旋转加工件'
                : activeTool === 'add-fastener-van'
                ? '点击任意构件将其标注为「固定到车体」'
                : pendingPartName
                ? `已选「${pendingPartName}」，请点击第二个构件进行刚性绑定`
                : '点击第一个构件以添加「构件间固定」标注'}
            </span>
            {activeTool === 'add-cabinet-door' && pendingFirstPartId && (
              <button
                type="button"
                onClick={() => addCabinetDoorOnPanel(pendingFirstPartId)}
                className="px-2 py-0.5 rounded bg-slate-900/90 text-orange-200 hover:bg-slate-800 text-[10px] border border-orange-400/50 transition ml-1"
              >
                直接开孔安装
              </button>
            )}
            {activeTool === 'add-socket-86' && (
              <div className="flex items-center gap-1 ml-1">
                <button
                  type="button"
                  onClick={() => addSocket86OnVanWall('van-left')}
                  className="px-2 py-0.5 rounded bg-slate-900/90 text-sky-200 hover:bg-slate-800 text-[10px] border border-sky-400/50 transition"
                >
                  左侧车壁
                </button>
                <button
                  type="button"
                  onClick={() => addSocket86OnVanWall('van-right')}
                  className="px-2 py-0.5 rounded bg-slate-900/90 text-sky-200 hover:bg-slate-800 text-[10px] border border-sky-400/50 transition"
                >
                  右侧车壁
                </button>
              </div>
            )}
            <button
              onClick={() => setActiveTool('select')}
              className="p-0.5 rounded-full hover:bg-black/15"
              title="取消 (Esc)"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Toast message at bottom center */}
      {toast && (
        <div className="pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 z-20">
          <div
            className={`px-3.5 py-1.5 rounded-full text-xs font-medium shadow-xl border backdrop-blur ${
              toast.tone === 'warn'
                ? 'bg-rose-950/90 border-rose-500/60 text-rose-200'
                : toast.tone === 'success'
                ? 'bg-emerald-950/90 border-emerald-500/60 text-emerald-200'
                : 'bg-slate-900/90 border-sky-500/50 text-sky-200'
            }`}
          >
            {toast.message}
          </div>
        </div>
      )}
    </>
  );
};

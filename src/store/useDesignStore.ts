import * as THREE from 'three';
import { create } from 'zustand';
import {
  AnnotateTool,
  Annotation,
  AnnotationDragTarget,
  AppMode,
  AxisKey,
  CameraViewPreset,
  computeSeatBoundingSizeMm,
  DesignTool,
  FastenerAnnotation,
  Hinge90,
  MeasureAnnotation,
  MeasureTarget,
  Part,
  PartGroup,
  PartType,
  PROFILE_SECTION_SIZE,
  ProfileSection,
  ProjectData,
  ScreenshotAction,
  SeatConfig,
  SlideRailConfig,
  TextAnnotation,
  TransformGizmoMode,
  VanBounds,
  VanFaceKey,
  Vec3,
} from '../types/design';
import {
  createEmptyProject,
  createSampleProject,
  DEFAULT_VAN_BOUNDS,
} from '../data/presets';
import {
  applyRigidDeltaToPart,
  buildKinematicGraph,
  clamp,
  computeEmbeddedSlideRailPose,
  computeHinge90Alignment,
  degToRad,
  detectPanelThicknessAxis,
  getConnectedAssemblyPartIds,
  getPanelPlanarAxes,
  getPartDesignMatrixMm,
  projectWorldPosToSlideRailOffsets,
  rotateHingeAxisByDelta,
} from '../engine/kinematics';
import { computeProfileTransformFromPoints } from '../engine/snapping';
import {
  computeShortestDistanceMm,
  getMeasureTargetName,
  isSameMeasureTarget,
} from '../engine/measure';

const STORAGE_KEY = 'vancraft_project_v6';
const MAX_HISTORY = 40;

function normalizeProjectHinges(project: ProjectData): ProjectData {
  return {
    ...project,
    van: {
      ...DEFAULT_VAN_BOUNDS,
      ...project.van,
    },
    groups: Array.isArray(project.groups) ? project.groups : [],
    hinges: (project.hinges || []).map((h) => ({
      ...h,
      rotatingPart: h.rotatingPart === 'A' ? 'A' : 'B',
      direction: h.direction === -1 ? -1 : 1,
      minAngle: 0,
      maxAngle: 90,
      designAngle: clamp(h.designAngle ?? 0, 0, 90),
    })),
  };
}

function uid(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
}

function cloneProject(p: ProjectData): ProjectData {
  return JSON.parse(JSON.stringify(p));
}

function loadInitialProject(): ProjectData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ProjectData;
      if (parsed && parsed.schemaVersion === 1 && Array.isArray(parsed.parts)) {
        return normalizeProjectHinges(parsed);
      }
    }
  } catch {
    // ignore storage errors
  }
  return normalizeProjectHinges(createSampleProject());
}

function saveToStorage(project: ProjectData) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(project));
  } catch {
    // ignore storage quota errors
  }
}

export interface DesignStore {
  project: ProjectData;
  past: ProjectData[];
  future: ProjectData[];

  mode: AppMode;
  activeTool: DesignTool;
  pendingFirstPartId: string | null;
  pendingMeasureTarget: MeasureTarget | null;
  measurePair: [MeasureTarget, MeasureTarget] | null;
  newProfileSection: ProfileSection;
  profileDrawStartMm: Vec3 | null;
  gizmoMode: TransformGizmoMode;
  snapMm: number;
  enablePartSnap: boolean;

  selectedPartId: string | null;
  selectedHingeId: string | null;

  showFasteners: boolean;
  showHinges: boolean;

  cameraPreset: CameraViewPreset;
  cameraPresetTick: number;

  // Assembly mode state (only 90° hinge angles)
  hingeAngles: Record<string, number>;
  isDraggingAssembly: boolean;

  // Annotate mode state (isolated to annotate mode)
  annotateTool: AnnotateTool;
  selectedAnnotationId: string | null;
  annotationDragTarget: AnnotationDragTarget;
  pendingAnnotateMeasureTarget: MeasureTarget | null;
  screenshotRequest: { action: ScreenshotAction; tick: number } | null;

  toast: { message: string; tone: 'info' | 'warn' | 'success'; id: number } | null;

  // Actions
  showToast: (message: string, tone?: 'info' | 'warn' | 'success') => void;
  setMode: (mode: AppMode) => void;
  setActiveTool: (tool: DesignTool) => void;
  selectMeasureTarget: (target: MeasureTarget) => void;
  selectMeasureVanFace: (face: VanFaceKey) => void;
  clearMeasure: () => void;
  setNewProfileSection: (sec: ProfileSection) => void;
  setProfileDrawStartMm: (pt: Vec3 | null) => void;
  addProfileByPoints: (startMm: Vec3, endMm: Vec3) => string | null;
  setGizmoMode: (mode: TransformGizmoMode) => void;
  setSnapMm: (mm: number) => void;
  setEnablePartSnap: (v: boolean) => void;
  setShowFasteners: (v: boolean) => void;
  setShowHinges: (v: boolean) => void;
  triggerCameraPreset: (preset: CameraViewPreset) => void;
  setIsDraggingAssembly: (v: boolean) => void;

  selectPart: (id: string | null) => void;
  selectHinge: (id: string | null) => void;

  // Project mutations (with undo history)
  setProjectName: (name: string) => void;
  updateVanBounds: (patch: Partial<VanBounds>) => void;

  addPart: (type: PartType, options?: Partial<Part>) => string;
  updatePart: (
    id: string,
    patch: Partial<Part>,
    pushHistory?: boolean,
    moveConnected?: boolean
  ) => void;
  updateSeatConfig: (id: string, patch: Partial<SeatConfig>) => void;
  addSlideRailOnPanel: (hostPanelId: string) => string | null;
  updateSlideRailConfig: (
    id: string,
    patch: Partial<SlideRailConfig>,
    pushHistory?: boolean
  ) => void;
  commitHistorySnapshot: () => void;
  duplicatePart: (id: string) => void;
  deletePart: (id: string) => void;

  // Outliner groups
  addGroup: (name?: string) => string;
  renameGroup: (groupId: string, name: string) => void;
  toggleGroupCollapsed: (groupId: string) => void;
  toggleGroupVisibility: (groupId: string) => void;
  deleteGroup: (groupId: string) => void;
  setPartGroup: (partId: string, groupId: string | null) => void;

  handlePartClickInDesign: (partId: string) => void;

  addHingeBetween: (partAId: string, partBId: string) => void;
  updateHinge: (id: string, patch: Partial<Hinge90>) => void;
  setDesignHingeAngle: (
    hingeId: string,
    angle: number,
    pushHistory?: boolean
  ) => void;
  deleteHinge: (id: string) => void;

  addFastenerVan: (partAId: string, label?: string) => void;
  addFastenerLink: (partAId: string, partBId: string, label?: string) => void;
  updateFastenerLabel: (id: string, label: string) => void;
  deleteFastener: (id: string) => void;

  // Assembly mode actions
  setHingeAngle: (hingeId: string, angle: number) => void;
  resetAssembly: () => void;

  // Annotate mode actions
  setAnnotateTool: (tool: AnnotateTool) => void;
  selectAnnotation: (id: string | null, dragTarget?: AnnotationDragTarget) => void;
  setAnnotationDragTarget: (target: AnnotationDragTarget) => void;
  selectAnnotateMeasureTarget: (target: MeasureTarget) => void;
  addTextAnnotation: (anchorMm: Vec3, labelPosMm?: Vec3, name?: string) => string;
  updateAnnotation: (
    id: string,
    patch: Partial<MeasureAnnotation> | Partial<TextAnnotation>,
    pushHistory?: boolean
  ) => void;
  deleteAnnotation: (id: string) => void;
  setAllAnnotationsVisible: (visible: boolean) => void;
  addAnnotationGroup: (name?: string) => string;
  renameAnnotationGroup: (groupId: string, name: string) => void;
  toggleAnnotationGroupCollapsed: (groupId: string) => void;
  toggleAnnotationGroupVisibility: (groupId: string) => void;
  deleteAnnotationGroup: (groupId: string) => void;
  setAnnotationGroup: (annotationId: string, groupId: string | null) => void;
  requestScreenshot: (action: ScreenshotAction) => void;
  clearScreenshotRequest: () => void;

  // History
  undo: () => void;
  redo: () => void;

  // Save / Load
  loadProject: (data: ProjectData) => void;
  resetToSample: () => void;
  createNewEmpty: () => void;
}

const initialProject = loadInitialProject();

export const useDesignStore = create<DesignStore>((set, get) => {
  interface DesignHingeBase {
    hingeId: string;
    projectRef: ProjectData;
    baseAngle: number;
    sign: 1 | -1;
    pivotDesignMm: THREE.Vector3;
    axisDesign: THREE.Vector3;
    partPoses: Map<string, { position: Vec3; rotation: Vec3 }>;
    downstreamHinges: Map<string, { axis: AxisKey; direction: 1 | -1 }>;
  }
  let designHingeBase: DesignHingeBase | null = null;

  const pushAndMutate = (mutator: (draft: ProjectData) => void) => {
    const prev = get().project;
    const next = cloneProject(prev);
    mutator(next);
    const past = [...get().past.slice(-(MAX_HISTORY - 1)), cloneProject(prev)];
    saveToStorage(next);
    set({ project: next, past, future: [] });
  };

  return {
    project: initialProject,
    past: [],
    future: [],

    mode: 'design',
    activeTool: 'select',
    pendingFirstPartId: null,
    pendingMeasureTarget: null,
    measurePair: null,
    newProfileSection: '3030',
    profileDrawStartMm: null,
    gizmoMode: 'translate',
    snapMm: 10,
    enablePartSnap: true,

    selectedPartId: null,
    selectedHingeId: null,

    showFasteners: true,
    showHinges: true,

    cameraPreset: 'iso',
    cameraPresetTick: 0,

    hingeAngles: {},
    isDraggingAssembly: false,

    annotateTool: 'select',
    selectedAnnotationId: null,
    annotationDragTarget: 'line',
    pendingAnnotateMeasureTarget: null,
    screenshotRequest: null,

    toast: null,

    showToast: (message, tone = 'info') => {
      const id = Date.now() + Math.random();
      set({ toast: { message, tone, id } });
      setTimeout(() => {
        if (get().toast?.id === id) {
          set({ toast: null });
        }
      }, 3200);
    },

    setMode: (mode) => {
      if (mode === get().mode) return;
      if (mode === 'assembly') {
        // Initialize hingeAngles from designAngle
        const angles: Record<string, number> = {};
        for (const h of get().project.hinges) {
          angles[h.id] = h.designAngle;
        }
        set({
          mode: 'assembly',
          activeTool: 'select',
          pendingFirstPartId: null,
          pendingMeasureTarget: null,
          profileDrawStartMm: null,
          hingeAngles: angles,
          isDraggingAssembly: false,
          annotateTool: 'select',
          selectedAnnotationId: null,
          pendingAnnotateMeasureTarget: null,
        });
        get().showToast('已进入装配模式：可拖动带有 90° 合页的铝型材调整旋转角度', 'info');
      } else if (mode === 'annotate') {
        set({
          mode: 'annotate',
          activeTool: 'select',
          pendingFirstPartId: null,
          pendingMeasureTarget: null,
          measurePair: null,
          profileDrawStartMm: null,
          selectedPartId: null,
          selectedHingeId: null,
          hingeAngles: {},
          isDraggingAssembly: false,
          annotateTool: 'select',
          pendingAnnotateMeasureTarget: null,
        });
        get().showToast('已进入标注模式：可添加/移动测量与文本标注，并一键截图', 'info');
      } else {
        set({
          mode: 'design',
          hingeAngles: {},
          isDraggingAssembly: false,
          annotateTool: 'select',
          selectedAnnotationId: null,
          pendingAnnotateMeasureTarget: null,
        });
        get().showToast('已返回搭建模式（已还原设计位姿）', 'info');
      }
    },

    setActiveTool: (tool) => {
      set({
        activeTool: tool,
        pendingFirstPartId: null,
        pendingMeasureTarget: null,
        profileDrawStartMm: null,
        measurePair: tool === 'measure' ? get().measurePair : null,
      });
      if (tool === 'measure') {
        get().showToast('量尺工具：请依次选择两个构件或车身六个面计算最短距离', 'info');
      } else if (tool === 'add-slide-rail') {
        get().showToast('滑轨工具：请点击一块「板材」以将滑轨嵌入安装到该板材上', 'info');
      } else if (tool === 'add-profile') {
        get().showToast('点击场景或构件端点选定铝型材起始点（支持吸附）', 'info');
      } else if (tool === 'add-hinge') {
        get().showToast('请依次点击两根「铝型材」以添加 90° 合页连接件', 'info');
      } else if (tool === 'add-fastener-van') {
        get().showToast('请点击需要「固定到车体」的构件（装配模式下将锁死）', 'info');
      } else if (tool === 'add-fastener-link') {
        get().showToast('请依次点击两个构件以添加「构件间固定」标注', 'info');
      }
    },

    selectMeasureTarget: (target) => {
      const { pendingMeasureTarget, project } = get();
      const targetName = getMeasureTargetName(target, project.parts);

      if (!pendingMeasureTarget) {
        set({
          pendingMeasureTarget: target,
          measurePair: null,
          selectedPartId: target.kind === 'part' ? target.partId : null,
          selectedHingeId: null,
        });
        get().showToast(`量尺：已选「${targetName}」，请再选一个构件或车厢面`, 'info');
        return;
      }

      if (isSameMeasureTarget(pendingMeasureTarget, target)) {
        get().showToast('请选择不同的第二个目标进行测距', 'warn');
        return;
      }

      const partsById = new Map<string, Part>();
      for (const p of project.parts) partsById.set(p.id, p);

      const res = computeShortestDistanceMm(
        pendingMeasureTarget,
        target,
        partsById,
        project.van
      );
      const firstName = getMeasureTargetName(pendingMeasureTarget, project.parts);

      set({
        measurePair: [pendingMeasureTarget, target],
        pendingMeasureTarget: null,
        selectedPartId: target.kind === 'part' ? target.partId : null,
        selectedHingeId: null,
      });

      if (res) {
        get().showToast(
          res.isTouchingOrOverlapping
            ? `「${firstName}」与「${targetName}」接触/重叠（0 mm）`
            : `最短距离：${res.distanceMm} mm（ΔX ${res.deltaMm[0]} · ΔY ${res.deltaMm[1]} · ΔZ ${res.deltaMm[2]}）`,
          'success'
        );
      }
    },

    selectMeasureVanFace: (face) => {
      if (get().activeTool !== 'measure') return;
      get().selectMeasureTarget({ kind: 'van-face', face });
    },

    clearMeasure: () =>
      set({
        measurePair: null,
        pendingMeasureTarget: null,
        pendingFirstPartId: null,
      }),

    setNewProfileSection: (newProfileSection) => set({ newProfileSection }),
    setProfileDrawStartMm: (profileDrawStartMm) => set({ profileDrawStartMm }),

    addProfileByPoints: (startMm, endMm) => {
      const { position, rotation, length } = computeProfileTransformFromPoints(
        startMm,
        endMm
      );
      if (length < 20) {
        get().showToast('铝型材长度过短（至少 20 mm），请重新选定截止点', 'warn');
        return null;
      }
      const sec = get().newProfileSection;
      const [sy, sz] = PROFILE_SECTION_SIZE[sec];
      const id = uid('profile');
      const count =
        get().project.parts.filter((p) => p.type === 'profile').length + 1;
      const part: Part = {
        id,
        name: `铝型材 ${sec} #${count}`,
        type: 'profile',
        profileSection: sec,
        size: [length, sy, sz],
        position,
        rotation,
        color: '#cbd5e1',
        visible: true,
      };
      pushAndMutate((draft) => {
        draft.parts.push(part);
      });
      set({ selectedPartId: id, selectedHingeId: null, profileDrawStartMm: null });
      get().showToast(
        `已创建 ${part.name}（长度 ${Math.round(length)} mm），可继续绘制或按 Esc 退出`,
        'success'
      );
      return id;
    },

    setGizmoMode: (gizmoMode) => set({ gizmoMode }),
    setSnapMm: (snapMm) => set({ snapMm }),
    setEnablePartSnap: (enablePartSnap) => set({ enablePartSnap }),
    setShowFasteners: (showFasteners) => set({ showFasteners }),
    setShowHinges: (showHinges) => set({ showHinges }),

    triggerCameraPreset: (cameraPreset) =>
      set((s) => ({ cameraPreset, cameraPresetTick: s.cameraPresetTick + 1 })),

    setIsDraggingAssembly: (isDraggingAssembly) => set({ isDraggingAssembly }),

    selectPart: (id) => set({ selectedPartId: id, selectedHingeId: null }),
    selectHinge: (id) => set({ selectedHingeId: id, selectedPartId: null }),

    setProjectName: (name) => {
      pushAndMutate((draft) => {
        draft.name = name;
      });
    },

    updateVanBounds: (patch) => {
      pushAndMutate((draft) => {
        draft.van = { ...draft.van, ...patch };
        if (patch.height !== undefined) {
          for (const p of draft.parts) {
            if (p.type === 'bathroom') {
              p.size = [p.size[0], draft.van.height, p.size[2]];
              p.position = [p.position[0], draft.van.height / 2, p.position[2]];
            } else if (p.type === 'overhead-bag') {
              p.position = [
                p.position[0],
                Math.round((draft.van.height - p.size[1] / 2) * 10) / 10,
                p.position[2],
              ];
            }
          }
        }
      });
    },

    addPart: (type, options) => {
      const id = uid(type);
      const count = get().project.parts.filter((p) => p.type === type).length + 1;

      let part: Part;
      if (type === 'panel') {
        part = {
          id,
          name: `板材 #${count}`,
          type: 'panel',
          size: [600, 18, 450],
          position: [0, 450, 0],
          rotation: [0, 0, 0],
          color: '#d6a976',
          visible: true,
          ...options,
        };
      } else if (type === 'profile') {
        const sec: ProfileSection = options?.profileSection ?? '3030';
        const [sy, sz] = PROFILE_SECTION_SIZE[sec];
        part = {
          id,
          name: `铝型材 ${sec} #${count}`,
          type: 'profile',
          profileSection: sec,
          size: [600, sy, sz],
          position: [0, 400, 0],
          rotation: [0, 0, 0],
          color: '#cbd5e1',
          visible: true,
          ...options,
        };
      } else if (type === 'seat-single' || type === 'seat-double') {
        const isDouble = type === 'seat-double';
        const cfg: SeatConfig = {
          seatWidth: isDouble ? 960 : 520,
          seatHeight: 420,
          seatDepth: 480,
          backrestHeight: 620,
          foldedFlat: false,
          ...(options?.seatConfig ?? {}),
        };
        const size = computeSeatBoundingSizeMm(cfg);
        part = {
          id,
          name: `${isDouble ? '双人座椅' : '单人座椅'} #${count}`,
          type,
          seatConfig: cfg,
          size,
          position: [0, size[1] / 2, 400],
          rotation: [0, 0, 0],
          color: '#334155',
          visible: true,
          ...options,
        };
      } else if (type === 'bathroom') {
        const vanH = get().project.van.height;
        part = {
          id,
          name: `卫生间 #${count}`,
          type: 'bathroom',
          bathroomConfig: { curtainState: 'expanded' },
          size: [850, vanH, 850],
          position: [0, vanH / 2, 0],
          rotation: [0, 0, 0],
          color: '#e2e8f0',
          visible: true,
          ...options,
        };
        part.size = [part.size[0], vanH, part.size[2]];
        part.position = [part.position[0], vanH / 2, part.position[2]];
      } else if (type === 'overhead-bag') {
        const van = get().project.van;
        const bagW = 360;
        const bagH = 320;
        const bagD = 900;
        part = {
          id,
          name: `吊顶收纳包 #${count}`,
          type: 'overhead-bag',
          size: [bagW, bagH, bagD],
          position: [
            Math.round((-van.width / 2 + bagW / 2) * 10) / 10,
            Math.round((van.height - bagH / 2) * 10) / 10,
            0,
          ],
          rotation: [0, 0, 0],
          color: '#475569',
          visible: true,
          ...options,
        };
        part.rotation = [0, part.rotation[1], 0];
        part.position = [
          part.position[0],
          Math.round((van.height - part.size[1] / 2) * 10) / 10,
          part.position[2],
        ];
      } else {
        part = {
          id,
          name: `软垫 #${count}`,
          type: 'cushion',
          size: [600, 80, 450],
          position: [0, 500, 0],
          rotation: [0, 0, 0],
          color: '#475569',
          visible: true,
          ...options,
        };
      }

      pushAndMutate((draft) => {
        draft.parts.push(part);
      });
      set({ selectedPartId: id, selectedHingeId: null, activeTool: 'select' });
      get().showToast(`已添加 ${part.name}`, 'success');
      return id;
    },

    updatePart: (id, patch, pushHistory = true, moveConnected = true) => {
      const applyUpdate = (draft: ProjectData) => {
        const target = draft.parts.find((p) => p.id === id);
        if (!target) return;

        if (target.type === 'slide-rail' && target.slideRailConfig) {
          // Constrain slide-rail movement strictly onto its host panel's embedded plane
          const host = draft.parts.find(
            (p) => p.id === target.slideRailConfig!.hostPanelId
          );
          if (host) {
            let nextCfg = { ...target.slideRailConfig };
            if (patch.position) {
              const { offsetU, offsetV } = projectWorldPosToSlideRailOffsets(
                host,
                nextCfg,
                patch.position
              );
              nextCfg.offsetU = offsetU;
              nextCfg.offsetV = offsetV;
            }
            const solved = computeEmbeddedSlideRailPose(host, nextCfg);
            target.slideRailConfig = solved.config;
            target.position = solved.position;
            target.rotation = solved.rotation;
            target.size = solved.size;
          }
          if (patch.name !== undefined) target.name = patch.name;
          if (patch.color !== undefined) target.color = patch.color;
          if (patch.visible !== undefined) target.visible = patch.visible;
          if (patch.groupId !== undefined) target.groupId = patch.groupId;
          return;
        }

        const hasPosChange = Boolean(
          patch.position &&
            (Math.abs(patch.position[0] - target.position[0]) > 1e-6 ||
              Math.abs(patch.position[1] - target.position[1]) > 1e-6 ||
              Math.abs(patch.position[2] - target.position[2]) > 1e-6)
        );
        const hasRotChange = Boolean(
          patch.rotation &&
            (Math.abs(patch.rotation[0] - target.rotation[0]) > 1e-6 ||
              Math.abs(patch.rotation[1] - target.rotation[1]) > 1e-6 ||
              Math.abs(patch.rotation[2] - target.rotation[2]) > 1e-6)
        );

        const oldMat =
          moveConnected && (hasPosChange || hasRotChange)
            ? getPartDesignMatrixMm(target)
            : null;

        Object.assign(target, patch);
        if (target.type === 'profile' && patch.profileSection) {
          const [sy, sz] = PROFILE_SECTION_SIZE[patch.profileSection];
          target.size = [target.size[0], sy, sz];
        }
        if (target.type === 'bathroom') {
          target.size = [target.size[0], draft.van.height, target.size[2]];
          target.position = [
            target.position[0],
            draft.van.height / 2,
            target.position[2],
          ];
        } else if (target.type === 'overhead-bag') {
          target.size = [
            Math.max(120, target.size[0]),
            Math.max(100, Math.min(draft.van.height - 200, target.size[1])),
            Math.max(150, target.size[2]),
          ];
          target.rotation = [0, target.rotation[1], 0];
          target.position = [
            target.position[0],
            Math.round((draft.van.height - target.size[1] / 2) * 10) / 10,
            target.position[2],
          ];
        }

        if (oldMat) {
          const newMat = getPartDesignMatrixMm(target);
          const deltaMat = new THREE.Matrix4().multiplyMatrices(
            newMat,
            oldMat.clone().invert()
          );

          const connected = getConnectedAssemblyPartIds(
            id,
            draft.hinges,
            draft.fasteners
          );

          for (const other of draft.parts) {
            if (other.id !== id && connected.has(other.id)) {
              const updated = applyRigidDeltaToPart(other, deltaMat);
              other.position = updated.position;
              if (hasRotChange) {
                other.rotation = updated.rotation;
              }
            }
          }

          // Also rotate cardinal hinge axes for hinges inside the rotated assembly
          if (hasRotChange) {
            for (const h of draft.hinges) {
              if (connected.has(h.partAId) && connected.has(h.partBId)) {
                const rotAxis = rotateHingeAxisByDelta(
                  h.axis,
                  h.direction ?? 1,
                  deltaMat
                );
                h.axis = rotAxis.axis;
                h.direction = rotAxis.direction;
              }
            }
          }
        }

        // Sync any embedded slide-rails whose host panel was modified/moved/rotated
        const partsById = new Map<string, Part>();
        for (const p of draft.parts) partsById.set(p.id, p);
        for (const p of draft.parts) {
          if (p.type === 'slide-rail' && p.slideRailConfig) {
            const host = partsById.get(p.slideRailConfig.hostPanelId);
            if (host) {
              const solved = computeEmbeddedSlideRailPose(host, p.slideRailConfig);
              p.slideRailConfig = solved.config;
              p.position = solved.position;
              p.rotation = solved.rotation;
              p.size = solved.size;
            }
          }
        }
      };

      if (pushHistory) {
        pushAndMutate(applyUpdate);
      } else {
        const next = cloneProject(get().project);
        applyUpdate(next);
        saveToStorage(next);
        set({ project: next });
      }
    },

    updateSeatConfig: (id, patch) => {
      pushAndMutate((draft) => {
        const target = draft.parts.find((p) => p.id === id);
        if (!target || !target.seatConfig) return;

        const oldSize = [...target.size] as Vec3;
        const nextCfg: SeatConfig = {
          ...target.seatConfig,
          ...patch,
        };
        const newSize = computeSeatBoundingSizeMm(nextCfg);

        // Anchor bottom (-Y) and backrest rear edge (-Z) in local space so seat stays on floor & against wall
        const localShift = new THREE.Vector3(
          0,
          (newSize[1] - oldSize[1]) / 2,
          (newSize[2] - oldSize[2]) / 2
        );
        const rotMat = new THREE.Matrix4().extractRotation(
          getPartDesignMatrixMm(target)
        );
        const worldShift = localShift.applyMatrix4(rotMat);

        target.seatConfig = nextCfg;
        target.size = newSize;
        target.position = [
          Math.round((target.position[0] + worldShift.x) * 10) / 10,
          Math.round((target.position[1] + worldShift.y) * 10) / 10,
          Math.round((target.position[2] + worldShift.z) * 10) / 10,
        ];
      });
    },

    addSlideRailOnPanel: (hostPanelId) => {
      const host = get().project.parts.find((p) => p.id === hostPanelId);
      if (!host || host.type !== 'panel') {
        get().showToast('滑轨必须安装在「板材」上，请点击一块板材', 'warn');
        return null;
      }

      const thicknessAxis = detectPanelThicknessAxis(host);
      const [uAxis, vAxis] = getPanelPlanarAxes(thicknessAxis);
      const runAxisIndex: 0 | 1 = host.size[uAxis] >= host.size[vAxis] ? 0 : 1;
      const runSpan = runAxisIndex === 0 ? host.size[uAxis] : host.size[vAxis];

      const initCfg: SlideRailConfig = {
        hostPanelId: host.id,
        thicknessAxis,
        faceSign: 1,
        runAxisIndex,
        length: Math.max(80, Math.round(Math.min(500, runSpan * 0.8))),
        width: 45,
        offsetU: 0,
        offsetV: 0,
      };

      const solved = computeEmbeddedSlideRailPose(host, initCfg);
      const id = uid('rail');
      const count =
        get().project.parts.filter((p) => p.type === 'slide-rail').length + 1;

      const railPart: Part = {
        id,
        name: `嵌入式滑轨 #${count}`,
        type: 'slide-rail',
        slideRailConfig: solved.config,
        size: solved.size,
        position: solved.position,
        rotation: solved.rotation,
        color: '#94a3b8',
        groupId: host.groupId ?? null,
        visible: true,
      };

      pushAndMutate((draft) => {
        draft.parts.push(railPart);
      });

      set({ selectedPartId: id, selectedHingeId: null, activeTool: 'select' });
      get().showToast(`已将「${railPart.name}」嵌入安装至「${host.name}」`, 'success');
      return id;
    },

    updateSlideRailConfig: (id, patch, pushHistory = true) => {
      const apply = (draft: ProjectData) => {
        const target = draft.parts.find((p) => p.id === id);
        if (!target || target.type !== 'slide-rail' || !target.slideRailConfig) {
          return;
        }
        const host = draft.parts.find(
          (p) => p.id === target.slideRailConfig!.hostPanelId
        );
        if (!host) return;
        const nextCfg: SlideRailConfig = {
          ...target.slideRailConfig,
          ...patch,
        };
        const solved = computeEmbeddedSlideRailPose(host, nextCfg);
        target.slideRailConfig = solved.config;
        target.position = solved.position;
        target.rotation = solved.rotation;
        target.size = solved.size;
      };

      if (pushHistory) {
        pushAndMutate(apply);
      } else {
        const next = cloneProject(get().project);
        apply(next);
        saveToStorage(next);
        set({ project: next });
      }
    },

    addGroup: (name) => {
      const id = uid('grp');
      const count = (get().project.groups?.length ?? 0) + 1;
      const grpName = name?.trim() || `分组 #${count}`;
      pushAndMutate((draft) => {
        if (!draft.groups) draft.groups = [];
        const newGrp: PartGroup = { id, name: grpName, collapsed: false };
        draft.groups.push(newGrp);
      });
      get().showToast(`已新建分组「${grpName}」`, 'success');
      return id;
    },

    renameGroup: (groupId, name) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      pushAndMutate((draft) => {
        const g = draft.groups?.find((x) => x.id === groupId);
        if (g) g.name = trimmed;
      });
    },

    toggleGroupCollapsed: (groupId) => {
      const next = cloneProject(get().project);
      const g = next.groups?.find((x) => x.id === groupId);
      if (g) g.collapsed = !g.collapsed;
      saveToStorage(next);
      set({ project: next });
    },

    toggleGroupVisibility: (groupId) => {
      pushAndMutate((draft) => {
        const members = draft.parts.filter((p) => p.groupId === groupId);
        if (members.length === 0) return;
        const anyVisible = members.some((p) => p.visible);
        for (const p of members) {
          p.visible = !anyVisible;
        }
      });
    },

    deleteGroup: (groupId) => {
      pushAndMutate((draft) => {
        draft.groups = (draft.groups || []).filter((g) => g.id !== groupId);
        for (const p of draft.parts) {
          if (p.groupId === groupId) p.groupId = null;
        }
      });
      get().showToast('已删除分组（组内构件已移回未分组）', 'info');
    },

    setPartGroup: (partId, groupId) => {
      pushAndMutate((draft) => {
        const p = draft.parts.find((x) => x.id === partId);
        if (p) p.groupId = groupId;
      });
    },

    commitHistorySnapshot: () => {
      const cur = cloneProject(get().project);
      const past = [...get().past.slice(-(MAX_HISTORY - 1)), cur];
      set({ past, future: [] });
    },

    duplicatePart: (id) => {
      const src = get().project.parts.find((p) => p.id === id);
      if (!src) return;
      const newId = uid(src.type);
      const copy: Part = {
        ...JSON.parse(JSON.stringify(src)),
        id: newId,
        name: `${src.name} 副本`,
        position: [src.position[0] + 60, src.position[1], src.position[2] + 60],
      };
      pushAndMutate((draft) => {
        draft.parts.push(copy);
      });
      set({
        selectedPartId: newId,
        selectedHingeId: null,
        activeTool: 'select',
      });
      get().showToast(`已复制 ${src.name}`, 'success');
    },

    deletePart: (id) => {
      pushAndMutate((draft) => {
        const removedIds = new Set<string>([id]);
        // Also remove any slide rails hosted on a deleted panel
        for (const p of draft.parts) {
          if (p.type === 'slide-rail' && p.slideRailConfig?.hostPanelId === id) {
            removedIds.add(p.id);
          }
        }
        draft.parts = draft.parts.filter((p) => !removedIds.has(p.id));
        draft.hinges = draft.hinges.filter(
          (h) => !removedIds.has(h.partAId) && !removedIds.has(h.partBId)
        );
        if (draft.annotations) {
          draft.annotations = draft.annotations.filter((a) => {
            if (a.kind !== 'measure') return true;
            if (a.targetA.kind === 'part' && removedIds.has(a.targetA.partId)) return false;
            if (a.targetB.kind === 'part' && removedIds.has(a.targetB.partId)) return false;
            return true;
          });
        }
        draft.fasteners = draft.fasteners.filter(
          (f) =>
            !removedIds.has(f.partAId) &&
            !(f.partBId && removedIds.has(f.partBId))
        );
      });
      if (get().selectedPartId === id) {
        set({ selectedPartId: null });
      }
    },

    handlePartClickInDesign: (partId) => {
      const { activeTool, pendingFirstPartId, project } = get();
      const clicked = project.parts.find((p) => p.id === partId);
      if (!clicked) return;

      if (activeTool === 'select') {
        set({ selectedPartId: partId, selectedHingeId: null });
        return;
      }

      if (activeTool === 'measure') {
        get().selectMeasureTarget({ kind: 'part', partId });
        return;
      }

      if (activeTool === 'add-slide-rail') {
        get().addSlideRailOnPanel(partId);
        return;
      }

      if (activeTool === 'add-fastener-van') {
        get().addFastenerVan(partId);
        set({ selectedPartId: partId, activeTool: 'select' });
        return;
      }

      if (activeTool === 'add-fastener-link') {
        if (!pendingFirstPartId) {
          set({ pendingFirstPartId: partId, selectedPartId: partId });
          get().showToast(`已选第一个构件「${clicked.name}」，请点击第二个构件`, 'info');
        } else if (pendingFirstPartId === partId) {
          get().showToast('请选择不同的第二个构件', 'warn');
        } else {
          get().addFastenerLink(pendingFirstPartId, partId);
          set({ pendingFirstPartId: null, activeTool: 'select', selectedPartId: partId });
        }
        return;
      }

      if (activeTool === 'add-hinge') {
        if (clicked.type !== 'profile') {
          get().showToast('90° 合页连接件仅支持连接「铝型材」', 'warn');
          return;
        }
        if (!pendingFirstPartId) {
          set({ pendingFirstPartId: partId, selectedPartId: partId });
          get().showToast(`已选铝型材 A「${clicked.name}」，请点击铝型材 B`, 'info');
        } else if (pendingFirstPartId === partId) {
          get().showToast('请选择另一根铝型材', 'warn');
        } else {
          get().addHingeBetween(pendingFirstPartId, partId);
          set({ pendingFirstPartId: null, activeTool: 'select' });
        }
        return;
      }

      set({ selectedPartId: partId, selectedHingeId: null });
    },

    addHingeBetween: (partAId, partBId) => {
      const parts = get().project.parts;
      const partA = parts.find((p) => p.id === partAId);
      const partB = parts.find((p) => p.id === partBId);
      if (!partA || !partB || partA.type !== 'profile' || partB.type !== 'profile') {
        get().showToast('仅支持在两根铝型材之间添加 90° 合页连接件', 'warn');
        return;
      }
      const {
        pivotLocalA,
        axis,
        direction,
        designAngle,
        alignmentMode,
      } = computeHinge90Alignment(partA, partB);
      const id = uid('hinge');
      const count = get().project.hinges.length + 1;
      const hinge: Hinge90 = {
        id,
        name: `90° 合页连接件 #${count}`,
        partAId,
        partBId,
        rotatingPart: 'B',
        pivotLocalA,
        axis,
        direction,
        minAngle: 0,
        maxAngle: 90,
        designAngle,
      };
      pushAndMutate((draft) => {
        draft.hinges.push(hinge);
      });
      set({ selectedHingeId: id, selectedPartId: null });
      const modeLabel =
        alignmentMode === 'parallel-end'
          ? '平行连接（默认 0°）'
          : '垂直接触边连接（默认 90°）';
      get().showToast(
        `已在「${partA.name}」与「${partB.name}」间创建 ${hinge.name}（${modeLabel}）`,
        'success'
      );
    },

    updateHinge: (id, patch) => {
      pushAndMutate((draft) => {
        const h = draft.hinges.find((x) => x.id === id);
        if (!h) return;
        Object.assign(h, patch);
        h.rotatingPart = h.rotatingPart === 'A' ? 'A' : 'B';
        h.direction = h.direction === -1 ? -1 : 1;
        h.minAngle = 0;
        h.maxAngle = 90;
        h.designAngle = clamp(h.designAngle, 0, 90);
      });
    },

    setDesignHingeAngle: (hingeId, angle, pushHistory = true) => {
      const clamped = clamp(Math.round(angle * 10) / 10, 0, 90);
      const curProject = get().project;
      const curHinge = curProject.hinges.find((x) => x.id === hingeId);
      if (!curHinge) return;
      const deltaAngle = clamped - curHinge.designAngle;
      if (Math.abs(deltaAngle) < 1e-6) return;

      // Build or reuse the exact base snapshot for consecutive rotations of the same hinge
      // so dragging the slider or clicking multiple presets accumulates ZERO rounding drift.
      if (
        !designHingeBase ||
        designHingeBase.hingeId !== hingeId ||
        designHingeBase.projectRef !== curProject
      ) {
        const curGraph = buildKinematicGraph(
          curProject.parts,
          curProject.hinges,
          curProject.fasteners
        );
        const curOh = curGraph.orientedHingesById.get(hingeId);
        if (!curOh || curOh.isLocked) {
          get().showToast('该 90° 合页连接件已被固定件锁死，无法调整角度', 'warn');
          return;
        }

        const downstreamGroups = new Set<string>([curOh.childGroupId]);
        const queue = [curOh.childGroupId];
        while (queue.length > 0) {
          const gId = queue.shift()!;
          for (const g of curGraph.groupsById.values()) {
            if (g.parentGroupId === gId && !downstreamGroups.has(g.id)) {
              downstreamGroups.add(g.id);
              queue.push(g.id);
            }
          }
        }

        const rotatedPartIds = new Set<string>();
        for (const gid of downstreamGroups) {
          const grp = curGraph.groupsById.get(gid);
          if (grp) {
            for (const pid of grp.partIds) rotatedPartIds.add(pid);
          }
        }

        const partPoses = new Map<string, { position: Vec3; rotation: Vec3 }>();
        for (const part of curProject.parts) {
          if (rotatedPartIds.has(part.id)) {
            partPoses.set(part.id, {
              position: [...part.position] as Vec3,
              rotation: [...part.rotation] as Vec3,
            });
          }
        }

        const downstreamHinges = new Map<string, { axis: AxisKey; direction: 1 | -1 }>();
        for (const dh of curProject.hinges) {
          if (
            dh.id !== hingeId &&
            rotatedPartIds.has(dh.partAId) &&
            rotatedPartIds.has(dh.partBId)
          ) {
            downstreamHinges.set(dh.id, {
              axis: dh.axis,
              direction: dh.direction ?? 1,
            });
          }
        }

        designHingeBase = {
          hingeId,
          projectRef: curProject,
          baseAngle: curHinge.designAngle,
          sign: curOh.sign,
          pivotDesignMm: curOh.pivotDesignMm.clone(),
          axisDesign: curOh.axisDesign.clone(),
          partPoses,
          downstreamHinges,
        };
      }

      const base = designHingeBase;

      const applyRotation = (draft: ProjectData) => {
        const h = draft.hinges.find((x) => x.id === hingeId);
        if (!h) return;

        const totalDeltaRad = degToRad((clamped - base.baseAngle) * base.sign);
        const tPos = new THREE.Matrix4().makeTranslation(
          base.pivotDesignMm.x,
          base.pivotDesignMm.y,
          base.pivotDesignMm.z
        );
        const tNeg = new THREE.Matrix4().makeTranslation(
          -base.pivotDesignMm.x,
          -base.pivotDesignMm.y,
          -base.pivotDesignMm.z
        );
        const rot = new THREE.Matrix4().makeRotationAxis(
          base.axisDesign,
          totalDeltaRad
        );
        const deltaMat = new THREE.Matrix4()
          .multiplyMatrices(tPos, rot)
          .multiply(tNeg);

        for (const part of draft.parts) {
          const basePose = base.partPoses.get(part.id);
          if (basePose) {
            if (Math.abs(totalDeltaRad) < 1e-9) {
              part.position = [...basePose.position] as Vec3;
              part.rotation = [...basePose.rotation] as Vec3;
            } else {
              const basePart: Part = {
                ...part,
                position: basePose.position,
                rotation: basePose.rotation,
              };
              const updated = applyRigidDeltaToPart(basePart, deltaMat);
              part.position = updated.position;
              part.rotation = updated.rotation;
            }
          }
        }

        // Keep downstream hinge axes aligned with their rotated assemblies
        for (const dh of draft.hinges) {
          const baseHingeAxis = base.downstreamHinges.get(dh.id);
          if (baseHingeAxis) {
            const rotAxis = rotateHingeAxisByDelta(
              baseHingeAxis.axis,
              baseHingeAxis.direction,
              deltaMat
            );
            dh.axis = rotAxis.axis;
            dh.direction = rotAxis.direction;
          }
        }

        h.designAngle = clamped;
      };

      const next = cloneProject(curProject);
      applyRotation(next);
      base.projectRef = next;
      saveToStorage(next);
      if (pushHistory) {
        const past = [...get().past.slice(-(MAX_HISTORY - 1)), cloneProject(curProject)];
        set({ project: next, past, future: [] });
      } else {
        set({ project: next });
      }
    },

    deleteHinge: (id) => {
      pushAndMutate((draft) => {
        draft.hinges = draft.hinges.filter((h) => h.id !== id);
      });
      if (get().selectedHingeId === id) set({ selectedHingeId: null });
    },

    addFastenerVan: (partAId, label = '固定到车体 (M8螺栓)') => {
      const exists = get().project.fasteners.some(
        (f) => f.kind === 'van' && f.partAId === partAId
      );
      if (exists) {
        get().showToast('该构件已标注固定到车体', 'warn');
        return;
      }
      pushAndMutate((draft) => {
        draft.fasteners.push({
          id: uid('fast'),
          kind: 'van',
          partAId,
          label,
        });
      });
      get().showToast('已标注「固定到车体」', 'success');
    },

    addFastenerLink: (partAId, partBId, label = '角码/螺丝刚性固定') => {
      const exists = get().project.fasteners.some(
        (f) =>
          f.kind === 'link' &&
          ((f.partAId === partAId && f.partBId === partBId) ||
            (f.partAId === partBId && f.partBId === partAId))
      );
      if (exists) {
        get().showToast('这两个构件之间已有固定件标注', 'warn');
        return;
      }
      pushAndMutate((draft) => {
        draft.fasteners.push({
          id: uid('fast'),
          kind: 'link',
          partAId,
          partBId,
          label,
        });
      });
      get().showToast('已标注「构件间固定」（装配模式下将作为整体联动）', 'success');
    },

    updateFastenerLabel: (id, label) => {
      pushAndMutate((draft) => {
        const f = draft.fasteners.find((x) => x.id === id);
        if (f) f.label = label;
      });
    },

    deleteFastener: (id) => {
      pushAndMutate((draft) => {
        draft.fasteners = draft.fasteners.filter((f) => f.id !== id);
      });
    },

    setHingeAngle: (hingeId, angle) => {
      const clamped = clamp(Math.round(angle * 10) / 10, 0, 90);
      set((s) => ({
        hingeAngles: { ...s.hingeAngles, [hingeId]: clamped },
      }));
    },

    resetAssembly: () => {
      const angles: Record<string, number> = {};
      for (const h of get().project.hinges) {
        angles[h.id] = h.designAngle;
      }
      set({ hingeAngles: angles });
      get().showToast('已复位所有合页旋转角度', 'info');
    },

    setAnnotateTool: (tool) => {
      set({
        annotateTool: tool,
        pendingAnnotateMeasureTarget: null,
      });
      if (tool === 'add-measure') {
        get().showToast('测量标注：请依次点击两个构件或车厢六面', 'info');
      } else if (tool === 'add-text') {
        get().showToast('文本标注：点击任意构件表面或空间位置放置标注点', 'info');
      }
    },

    selectAnnotation: (id, dragTarget) => {
      if (!id) {
        set({ selectedAnnotationId: null });
        return;
      }
      const ann = (get().project.annotations ?? []).find((a) => a.id === id);
      const nextTarget: AnnotationDragTarget =
        dragTarget ??
        (ann?.kind === 'text' ? 'label' : 'line');
      set({
        selectedAnnotationId: id,
        annotationDragTarget: nextTarget,
      });
    },

    setAnnotationDragTarget: (target) => set({ annotationDragTarget: target }),

    selectAnnotateMeasureTarget: (target) => {
      const { pendingAnnotateMeasureTarget, project } = get();
      const targetName = getMeasureTargetName(target, project.parts);

      if (!pendingAnnotateMeasureTarget) {
        set({ pendingAnnotateMeasureTarget: target });
        get().showToast(`测量标注：已选「${targetName}」，请点击第二个构件或车厢面`, 'info');
        return;
      }

      if (isSameMeasureTarget(pendingAnnotateMeasureTarget, target)) {
        get().showToast('请选择不同的第二个目标', 'warn');
        return;
      }

      const partsById = new Map<string, Part>();
      for (const p of project.parts) partsById.set(p.id, p);
      const res = computeShortestDistanceMm(
        pendingAnnotateMeasureTarget,
        target,
        partsById,
        project.van
      );
      if (!res) {
        set({ pendingAnnotateMeasureTarget: null });
        return;
      }

      const firstName = getMeasureTargetName(pendingAnnotateMeasureTarget, project.parts);
      const existingCount = (project.annotations ?? []).filter((a) => a.kind === 'measure').length;
      const id = uid('ann_m');
      const annotation: MeasureAnnotation = {
        id,
        kind: 'measure',
        name: `测量标注 #${existingCount + 1}`,
        targetA: pendingAnnotateMeasureTarget,
        targetB: target,
        lineOffsetMm: [0, 0, 0],
        labelOffsetMm: [0, 0, 0],
        showDelta: false,
        customPrefix: '',
        color: '#e879f9',
        visible: true,
      };

      pushAndMutate((draft) => {
        if (!draft.annotations) draft.annotations = [];
        draft.annotations.push(annotation);
      });

      set({
        pendingAnnotateMeasureTarget: null,
        selectedAnnotationId: id,
        annotationDragTarget: 'line',
        annotateTool: 'select',
      });
      get().showToast(
        `已创建测量标注「${firstName} ↔ ${targetName}」：${res.distanceMm} mm`,
        'success'
      );
    },

    addTextAnnotation: (anchorMm, labelPosMm, name) => {
      const existingCount = (get().project.annotations ?? []).filter((a) => a.kind === 'text').length;
      const id = uid('ann_t');
      const roundedAnchor: Vec3 = [
        Math.round(anchorMm[0] * 10) / 10,
        Math.round(anchorMm[1] * 10) / 10,
        Math.round(anchorMm[2] * 10) / 10,
      ];
      const defaultLabelPos: Vec3 = labelPosMm
        ? [
            Math.round(labelPosMm[0] * 10) / 10,
            Math.round(labelPosMm[1] * 10) / 10,
            Math.round(labelPosMm[2] * 10) / 10,
          ]
        : [roundedAnchor[0], roundedAnchor[1] + 180, roundedAnchor[2]];

      const annotation: TextAnnotation = {
        id,
        kind: 'text',
        name: name?.trim() || `文本标注 #${existingCount + 1}`,
        anchorMm: roundedAnchor,
        labelPosMm: defaultLabelPos,
        showLeader: true,
        fontSize: 'md',
        color: '#38bdf8',
        visible: true,
      };

      pushAndMutate((draft) => {
        if (!draft.annotations) draft.annotations = [];
        draft.annotations.push(annotation);
      });

      set({
        selectedAnnotationId: id,
        annotationDragTarget: 'label',
        annotateTool: 'select',
      });
      get().showToast(`已创建 ${annotation.name}`, 'success');
      return id;
    },

    updateAnnotation: (id, patch, pushHistory = true) => {
      const mutate = (draft: ProjectData) => {
        const list = draft.annotations;
        if (!list) return;
        const idx = list.findIndex((a) => a.id === id);
        if (idx === -1) return;
        list[idx] = { ...list[idx], ...patch } as Annotation;
      };
      if (pushHistory) {
        pushAndMutate(mutate);
      } else {
        const next = cloneProject(get().project);
        mutate(next);
        saveToStorage(next);
        set({ project: next });
      }
    },

    deleteAnnotation: (id) => {
      pushAndMutate((draft) => {
        if (!draft.annotations) return;
        draft.annotations = draft.annotations.filter((a) => a.id !== id);
      });
      if (get().selectedAnnotationId === id) {
        set({ selectedAnnotationId: null });
      }
      get().showToast('已删除标注', 'info');
    },

    setAllAnnotationsVisible: (visible) => {
      pushAndMutate((draft) => {
        if (!draft.annotations) return;
        for (const a of draft.annotations) {
          a.visible = visible;
        }
      });
      get().showToast(visible ? '已显示全部标注' : '已隐藏全部标注', 'info');
    },

    addAnnotationGroup: (name) => {
      const id = uid('ag');
      const count = (get().project.annotationGroups?.length ?? 0) + 1;
      const groupName = name?.trim() || `标注分组 ${count}`;
      pushAndMutate((draft) => {
        if (!draft.annotationGroups) draft.annotationGroups = [];
        draft.annotationGroups.push({ id, name: groupName, collapsed: false });
      });
      get().showToast(`已创建标注分组「${groupName}」`, 'success');
      return id;
    },

    renameAnnotationGroup: (groupId, name) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      pushAndMutate((draft) => {
        const g = (draft.annotationGroups || []).find((x) => x.id === groupId);
        if (g) g.name = trimmed;
      });
    },

    toggleAnnotationGroupCollapsed: (groupId) => {
      const next = cloneProject(get().project);
      const g = (next.annotationGroups || []).find((x) => x.id === groupId);
      if (g) g.collapsed = !g.collapsed;
      saveToStorage(next);
      set({ project: next });
    },

    toggleAnnotationGroupVisibility: (groupId) => {
      pushAndMutate((draft) => {
        const members = (draft.annotations || []).filter(
          (a) => a.groupId === groupId
        );
        if (members.length === 0) return;
        const anyVisible = members.some((a) => a.visible);
        for (const a of members) {
          a.visible = !anyVisible;
        }
      });
    },

    deleteAnnotationGroup: (groupId) => {
      pushAndMutate((draft) => {
        draft.annotationGroups = (draft.annotationGroups || []).filter(
          (g) => g.id !== groupId
        );
        for (const a of draft.annotations || []) {
          if (a.groupId === groupId) a.groupId = null;
        }
      });
      get().showToast('已删除标注分组（组内标注已移回未分组）', 'info');
    },

    setAnnotationGroup: (annotationId, groupId) => {
      pushAndMutate((draft) => {
        const a = (draft.annotations || []).find((x) => x.id === annotationId);
        if (a) a.groupId = groupId;
      });
    },

    requestScreenshot: (action) => {
      set({
        screenshotRequest: {
          action,
          tick: Date.now(),
        },
      });
    },

    clearScreenshotRequest: () => set({ screenshotRequest: null }),

    undo: () => {
      const { past, project, future } = get();
      if (past.length === 0) return;
      const previous = past[past.length - 1];
      saveToStorage(previous);
      set({
        project: previous,
        past: past.slice(0, -1),
        future: [cloneProject(project), ...future].slice(0, MAX_HISTORY),
      });
    },

    redo: () => {
      const { past, project, future } = get();
      if (future.length === 0) return;
      const next = future[0];
      saveToStorage(next);
      set({
        project: next,
        past: [...past, cloneProject(project)].slice(-MAX_HISTORY),
        future: future.slice(1),
      });
    },

    loadProject: (data) => {
      const safe = normalizeProjectHinges(cloneProject(data));
      saveToStorage(safe);
      set({
        project: safe,
        past: [],
        future: [],
        mode: 'design',
        activeTool: 'select',
        pendingFirstPartId: null,
        selectedPartId: null,
        selectedHingeId: null,
        hingeAngles: {},
        annotateTool: 'select',
        selectedAnnotationId: null,
        pendingAnnotateMeasureTarget: null,
      });
      get().showToast(`已加载项目「${safe.name}」`, 'success');
    },

    resetToSample: () => {
      get().loadProject(createSampleProject());
    },

    createNewEmpty: () => {
      get().loadProject(createEmptyProject());
    },
  };
});

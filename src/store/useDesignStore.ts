import * as THREE from 'three';
import { create } from 'zustand';
import {
  AccessoryZone,
  AngleAluminumConfig,
  AnnotateTool,
  Annotation,
  AnnotationDragTarget,
  AppMode,
  AxisKey,
  CameraViewPreset,
  CabinetDoorConfig,
  computeSeatBoundingSizeMm,
  DEFAULT_ACCESSORY_ZONE_FLOOR_COLOR,
  DEFAULT_ACCESSORY_ZONE_SPACING_MM,
  DesignTool,
  DrawerConfig,
  FastenerAnnotation,
  Hinge90,
  MeasureAnnotation,
  MeasureTarget,
  Part,
  PartGroup,
  PartLink,
  PartType,
  PROFILE_SECTION_SIZE,
  ProfilePivot,
  ProfileSection,
  ProjectData,
  ScreenshotAction,
  SeatConfig,
  SinkConfig,
  SlideRailConfig,
  Socket86Config,
  TextAnnotation,
  TransformGizmoMode,
  VanBounds,
  VanFaceKey,
  Vec3,
} from '../types/design';
import {
  buildAccessoryCloneFromVanPart,
  buildVanCloneFromAccessoryPart,
  comparePartKeyAttributes,
  computeAccessoryZoneLayouts,
  getAccessoryZoneSpacingMm,
  getZoneHeightForPart,
  syncKeyAttributesToLinkedPartner,
} from '../engine/accessoryZones';
import {
  createEmptyProject,
  createSampleProject,
  DEFAULT_VAN_BOUNDS,
} from '../data/presets';
import { normalizeAnnotationFontSize } from '../engine/annotations';
import {
  applyRigidDeltaToPart,
  areProfilesHorizontalParallel,
  buildKinematicGraph,
  clamp,
  computeCabinetDoorBetweenPanels,
  computeCabinetDoorOnPanel,
  computeDrawerBetweenPanels,
  computeEmbeddedSlideRailPose,
  computeHinge180ParallelAlignment,
  computeHinge90Alignment,
  computeMountedSinkPose,
  computeMountedSocket86OnVanWall,
  computeMountedSocket86Pose,
  degToRad,
  detectPanelThicknessAxis,
  getCabinetDoorLocalAxes,
  getConnectedAssemblyPartIds,
  getPanelPlanarAxes,
  getPartDesignMatrixMm,
  getProfilePivotWorldPoseMm,
  getSocketPanelSpec,
  isHorizontalPanel,
  projectWorldPosToCabinetDoorOffsets,
  projectWorldPosToDrawerOffsets,
  projectWorldPosToPanelCabinetDoorOffsets,
  projectWorldPosToSinkOffsets,
  projectWorldPosToSlideRailOffsets,
  projectWorldPosToSocket86Offsets,
  projectWorldPosToSocket86VanOffsets,
  rotateHingeAxisByDelta,
} from '../engine/kinematics';
import { computeProfileTransformFromPoints } from '../engine/snapping';
import {
  computeParallelEdgeDistanceMm,
  computeShortestDistanceMm,
  getMeasureTargetName,
  isSameMeasureTarget,
  MeasureEdge,
} from '../engine/measure';

const STORAGE_KEY = 'vancraft_project_v6';
const MAX_HISTORY = 40;
const VALID_APP_MODES: readonly AppMode[] = ['design', 'assembly', 'annotate'];

function getInitialModeFromUrl(): AppMode {
  if (typeof window === 'undefined') return 'design';
  try {
    const param = new URLSearchParams(window.location.search)
      .get('mode')
      ?.trim()
      .toLowerCase();
    if (param && (VALID_APP_MODES as readonly string[]).includes(param)) {
      return param as AppMode;
    }
  } catch {
    // ignore invalid URL
  }
  return 'design';
}

function normalizeProjectHinges(project: ProjectData): ProjectData {
  const partIds = new Set((project.parts || []).map((p) => p.id));
  const rawLinks = Array.isArray(project.partLinks) ? project.partLinks : [];
  const usedVanIds = new Set<string>();
  const usedAccIds = new Set<string>();
  const validLinks: PartLink[] = [];
  for (const l of rawLinks) {
    if (
      l &&
      partIds.has(l.vanPartId) &&
      partIds.has(l.accessoryPartId) &&
      l.vanPartId !== l.accessoryPartId &&
      !usedVanIds.has(l.vanPartId) &&
      !usedAccIds.has(l.accessoryPartId)
    ) {
      usedVanIds.add(l.vanPartId);
      usedAccIds.add(l.accessoryPartId);
      validLinks.push({ vanPartId: l.vanPartId, accessoryPartId: l.accessoryPartId });
    }
  }

  return {
    ...project,
    van: {
      ...DEFAULT_VAN_BOUNDS,
      ...project.van,
    },
    groups: Array.isArray(project.groups) ? project.groups : [],
    accessoryZones: Array.isArray(project.accessoryZones)
      ? project.accessoryZones.map((z) => ({
        id: z.id,
        name: z.name || '配件区',
        visible: z.visible ?? true,
        floorColor: z.floorColor || DEFAULT_ACCESSORY_ZONE_FLOOR_COLOR,
        width: Math.max(200, z.width || DEFAULT_VAN_BOUNDS.width),
        height: Math.max(200, z.height || DEFAULT_VAN_BOUNDS.height),
        length: Math.max(200, z.length || DEFAULT_VAN_BOUNDS.length),
      }))
      : [],
    accessoryZoneSpacingMm:
      typeof project.accessoryZoneSpacingMm === 'number' &&
        Number.isFinite(project.accessoryZoneSpacingMm) &&
        project.accessoryZoneSpacingMm >= 0
        ? project.accessoryZoneSpacingMm
        : DEFAULT_ACCESSORY_ZONE_SPACING_MM,
    partLinks: validLinks,
    profilePivots: Array.isArray(project.profilePivots)
      ? project.profilePivots.map((pv) => ({
        ...pv,
        anchor: pv.anchor ?? 'center',
        designAngle: clamp(pv.designAngle ?? 0, -180, 180),
      }))
      : [],
    hinges: (project.hinges || []).map((h) => {
      const is180 = h.hingeKind === '180' || h.maxAngle === 180;
      const maxAngle: 90 | 180 = is180 ? 180 : 90;
      return {
        ...h,
        hingeKind: is180 ? '180' : '90',
        rotatingPart: h.rotatingPart === 'A' ? 'A' : 'B',
        direction: h.direction === -1 ? -1 : 1,
        edgeSide: is180 ? (h.edgeSide === -1 ? -1 : 1) : h.edgeSide,
        minAngle: 0,
        maxAngle,
        designAngle: clamp(h.designAngle ?? 0, 0, maxAngle),
      };
    }),
  };
}

function uid(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
}

function cloneProject(p: ProjectData): ProjectData {
  return JSON.parse(JSON.stringify(p));
}

function shouldResetFromUrl(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const params = new URLSearchParams(window.location.search);
    if (!params.has('reset')) return false;
    const raw = params.get('reset')?.trim().toLowerCase() ?? '';
    return raw === '' || raw === '1' || raw === 'true' || raw === 'yes';
  } catch {
    return false;
  }
}

function loadInitialProject(): ProjectData {
  if (shouldResetFromUrl()) {
    const sample = normalizeProjectHinges(createSampleProject());
    saveToStorage(sample);
    return sample;
  }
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
  pendingMeasureEdge: MeasureEdge | null;
  measureEdgePair: [MeasureEdge, MeasureEdge] | null;
  newProfileSection: ProfileSection;
  profileDrawStartMm: Vec3 | null;
  gizmoMode: TransformGizmoMode;
  snapMm: number;
  enablePartSnap: boolean;

  selectedPartId: string | null;
  selectedPartIds: string[];
  selectedHingeId: string | null;
  selectedProfilePivotId: string | null;

  // Active workspace zone (null = main van cabin, string = AccessoryZone.id)
  activeZoneId: string | null;
  cameraFocusZoneId: string | null;
  cameraFocusZoneTick: number;

  showFasteners: boolean;
  showHinges: boolean;

  cameraPreset: CameraViewPreset;
  cameraPresetTick: number;

  // Assembly mode state (90° hinge angles, profile pivot angles, drawer pull offsets & cabinet door angles)
  hingeAngles: Record<string, number>;
  profilePivotAngles: Record<string, number>;
  drawerPulls: Record<string, number>;
  cabinetDoorAngles: Record<string, number>;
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
  selectMeasureEdge: (edge: MeasureEdge) => void;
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
  setSelectedPartIds: (ids: string[]) => void;
  togglePartSelection: (id: string) => void;
  batchSetPartsVisible: (ids: string[], visible: boolean) => void;
  batchSetPartsGroup: (ids: string[], groupId: string | null) => void;
  batchMoveParts: (
    ids: string[],
    deltaMm: Vec3,
    pushHistory?: boolean
  ) => void;
  batchDeleteParts: (ids: string[]) => void;
  batchQuickCreateLinkedAccessoryParts: (
    vanPartIds: string[],
    targetZoneId?: string
  ) => string[];
  batchQuickCreateLinkedVanParts: (accessoryPartIds: string[]) => string[];
  selectHinge: (id: string | null) => void;
  selectProfilePivot: (id: string | null) => void;

  // Project mutations (with undo history)
  setProjectName: (name: string) => void;
  updateVanBounds: (patch: Partial<VanBounds>) => void;

  // Accessory zones & part links
  setActiveZone: (zoneId: string | null) => void;
  focusCameraOnZone: (zoneId: string | null) => void;
  addAccessoryZone: (name?: string) => string;
  updateAccessoryZone: (zoneId: string, patch: Partial<AccessoryZone>) => void;
  setAccessoryZoneSpacing: (spacingMm: number) => void;
  deleteAccessoryZone: (zoneId: string) => void;
  linkParts: (partAId: string, partBId: string) => boolean;
  unlinkPart: (partId: string) => void;
  quickCreateLinkedAccessoryPart: (
    vanPartId: string,
    targetZoneId?: string
  ) => string | null;
  quickCreateLinkedVanPart: (accessoryPartId: string) => string | null;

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
  addDrawerBetween: (panelAId: string, panelBId: string) => string | null;
  updateDrawerConfig: (
    id: string,
    patch: Partial<DrawerConfig>,
    pushHistory?: boolean
  ) => void;
  setDrawerPull: (drawerId: string, pullMm: number) => void;
  addCabinetDoorBetween: (panelAId: string, panelBId: string) => string | null;
  addCabinetDoorOnPanel: (hostPanelId: string) => string | null;
  updateCabinetDoorConfig: (
    id: string,
    patch: Partial<CabinetDoorConfig>,
    pushHistory?: boolean
  ) => void;
  setCabinetDoorAngle: (doorId: string, angleDeg: number) => void;
  addSocket86OnPanel: (hostPanelId: string) => string | null;
  addSocket86OnVanWall: (side: 'van-left' | 'van-right') => string;
  updateSocket86Config: (
    id: string,
    patch: Partial<Socket86Config>,
    pushHistory?: boolean
  ) => void;
  addSinkOnPanel: (hostPanelId: string) => string | null;
  updateSinkConfig: (
    id: string,
    patch: Partial<SinkConfig>,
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
  duplicateGroup: (groupId: string) => string | null;
  deleteGroup: (groupId: string, deleteParts?: boolean) => void;
  setPartGroup: (partId: string, groupId: string | null) => void;

  handlePartClickInDesign: (partId: string) => void;

  addHingeBetween: (partAId: string, partBId: string) => void;
  addHinge180Between: (partAId: string, partBId: string) => boolean;
  setHinge180EdgeSide: (hingeId: string, edgeSide: 1 | -1) => void;
  updateHinge: (id: string, patch: Partial<Hinge90>) => void;
  setDesignHingeAngle: (
    hingeId: string,
    angle: number,
    pushHistory?: boolean
  ) => void;
  deleteHinge: (id: string) => void;

  addProfilePivot: (partId: string) => void;
  updateProfilePivot: (id: string, patch: Partial<ProfilePivot>) => void;
  setDesignProfilePivotAngle: (
    pivotId: string,
    angle: number,
    pushHistory?: boolean
  ) => void;
  deleteProfilePivot: (id: string) => void;
  setProfilePivotAngle: (pivotId: string, angle: number) => void;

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
  setAnnotationFontSize: (fontSize: number, pushHistory?: boolean) => void;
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

  interface DesignPivotBase {
    pivotId: string;
    projectRef: ProjectData;
    baseAngle: number;
    pivotDesignMm: THREE.Vector3;
    axisDesign: THREE.Vector3;
    partPoses: Map<string, { position: Vec3; rotation: Vec3 }>;
    downstreamHinges: Map<string, { axis: AxisKey; direction: 1 | -1 }>;
  }
  let designPivotBase: DesignPivotBase | null = null;

  const pushAndMutate = (mutator: (draft: ProjectData) => void) => {
    const prev = get().project;
    const next = cloneProject(prev);
    mutator(next);
    const past = [...get().past.slice(-(MAX_HISTORY - 1)), cloneProject(prev)];
    saveToStorage(next);
    set({ project: next, past, future: [] });
  };

  /**
   * When cross-zone copying parts (van <-> accessory zone), if all members of a
   * source group are included in `selectedIdSet`, also clone that group into
   * `targetZoneId`, assign cloned members to it, remap internal host panel
   * bindings, and clone internal hinges / profile pivots / link fasteners.
   */
  const copyGroupsAndInternalRelations = (
    draft: ProjectData,
    selectedIdSet: Set<string>,
    idMap: Map<string, string>,
    targetZoneId: string | null
  ) => {
    if (idMap.size === 0) return;
    if (!draft.groups) draft.groups = [];

    const partsById = new Map<string, Part>();
    for (const p of draft.parts) partsById.set(p.id, p);

    const srcGroupIds = new Set<string>();
    for (const srcId of idMap.keys()) {
      const srcPart = partsById.get(srcId);
      if (srcPart?.groupId) srcGroupIds.add(srcPart.groupId);
    }

    const groupIdMap = new Map<string, string>();
    for (const srcGid of srcGroupIds) {
      const srcGroup = draft.groups.find((g) => g.id === srcGid);
      if (!srcGroup) continue;
      const allMembers = draft.parts.filter((p) => p.groupId === srcGid);
      if (
        allMembers.length > 0 &&
        allMembers.every((m) => selectedIdSet.has(m.id))
      ) {
        const newGid = uid('grp');
        draft.groups.push({
          id: newGid,
          name: srcGroup.name,
          collapsed: false,
          zoneId: targetZoneId,
        });
        groupIdMap.set(srcGid, newGid);
      }
    }

    for (const [srcId, newId] of idMap.entries()) {
      const srcPart = partsById.get(srcId);
      const cloned = partsById.get(newId);
      if (!srcPart || !cloned) continue;

      if (srcPart.groupId && groupIdMap.has(srcPart.groupId)) {
        cloned.groupId = groupIdMap.get(srcPart.groupId)!;
      }

      if (
        srcPart.slideRailConfig?.hostPanelId &&
        idMap.has(srcPart.slideRailConfig.hostPanelId) &&
        cloned.slideRailConfig
      ) {
        cloned.slideRailConfig.hostPanelId = idMap.get(
          srcPart.slideRailConfig.hostPanelId
        )!;
      }
      if (
        srcPart.socket86Config?.hostPanelId &&
        idMap.has(srcPart.socket86Config.hostPanelId) &&
        cloned.socket86Config
      ) {
        cloned.socket86Config.hostPanelId = idMap.get(
          srcPart.socket86Config.hostPanelId
        )!;
      }
      if (
        srcPart.sinkConfig?.hostPanelId &&
        idMap.has(srcPart.sinkConfig.hostPanelId) &&
        cloned.sinkConfig
      ) {
        cloned.sinkConfig.hostPanelId = idMap.get(
          srcPart.sinkConfig.hostPanelId
        )!;
      }
      if (
        srcPart.drawerConfig &&
        idMap.has(srcPart.drawerConfig.panelAId) &&
        idMap.has(srcPart.drawerConfig.panelBId) &&
        cloned.drawerConfig
      ) {
        cloned.drawerConfig.panelAId = idMap.get(
          srcPart.drawerConfig.panelAId
        )!;
        cloned.drawerConfig.panelBId = idMap.get(
          srcPart.drawerConfig.panelBId
        )!;
      }
      if (srcPart.cabinetDoorConfig && cloned.cabinetDoorConfig) {
        if (srcPart.cabinetDoorConfig.mountMode === 'panel') {
          if (idMap.has(srcPart.cabinetDoorConfig.panelAId)) {
            cloned.cabinetDoorConfig.panelAId = idMap.get(
              srcPart.cabinetDoorConfig.panelAId
            )!;
          }
        } else if (
          idMap.has(srcPart.cabinetDoorConfig.panelAId) &&
          idMap.has(srcPart.cabinetDoorConfig.panelBId)
        ) {
          cloned.cabinetDoorConfig.panelAId = idMap.get(
            srcPart.cabinetDoorConfig.panelAId
          )!;
          cloned.cabinetDoorConfig.panelBId = idMap.get(
            srcPart.cabinetDoorConfig.panelBId
          )!;
        }
      }
    }

    const clonedHinges: Hinge90[] = [];
    for (const h of draft.hinges) {
      if (idMap.has(h.partAId) && idMap.has(h.partBId)) {
        const copyH: Hinge90 = JSON.parse(JSON.stringify(h));
        copyH.id = uid('hinge');
        copyH.partAId = idMap.get(h.partAId)!;
        copyH.partBId = idMap.get(h.partBId)!;
        clonedHinges.push(copyH);
      }
    }
    if (clonedHinges.length > 0) {
      draft.hinges.push(...clonedHinges);
    }

    if (draft.profilePivots && draft.profilePivots.length > 0) {
      const clonedPivots: ProfilePivot[] = [];
      for (const pv of draft.profilePivots) {
        if (idMap.has(pv.partId)) {
          const copyPv: ProfilePivot = JSON.parse(JSON.stringify(pv));
          copyPv.id = uid('pivot');
          copyPv.partId = idMap.get(pv.partId)!;
          clonedPivots.push(copyPv);
        }
      }
      if (clonedPivots.length > 0) {
        draft.profilePivots.push(...clonedPivots);
      }
    }

    const clonedFasteners: FastenerAnnotation[] = [];
    for (const f of draft.fasteners) {
      if (
        f.kind === 'link' &&
        idMap.has(f.partAId) &&
        f.partBId &&
        idMap.has(f.partBId)
      ) {
        const copyF: FastenerAnnotation = JSON.parse(JSON.stringify(f));
        copyF.id = uid('fast');
        copyF.partAId = idMap.get(f.partAId)!;
        copyF.partBId = idMap.get(f.partBId)!;
        clonedFasteners.push(copyF);
      }
    }
    if (clonedFasteners.length > 0) {
      draft.fasteners.push(...clonedFasteners);
    }
  };

  const initialMode = getInitialModeFromUrl();
  const initialHingeAngles: Record<string, number> = {};
  const initialProfilePivotAngles: Record<string, number> = {};
  if (initialMode === 'assembly') {
    for (const h of initialProject.hinges) {
      initialHingeAngles[h.id] = h.designAngle;
    }
    for (const pv of initialProject.profilePivots ?? []) {
      initialProfilePivotAngles[pv.id] = pv.designAngle;
    }
  }

  return {
    project: initialProject,
    past: [],
    future: [],

    mode: initialMode,
    activeTool: 'select',
    pendingFirstPartId: null,
    pendingMeasureTarget: null,
    measurePair: null,
    pendingMeasureEdge: null,
    measureEdgePair: null,
    newProfileSection: '3030',
    profileDrawStartMm: null,
    gizmoMode: 'translate',
    snapMm: 10,
    enablePartSnap: true,

    selectedPartId: null,
    selectedPartIds: [],
    selectedHingeId: null,
    selectedProfilePivotId: null,

    activeZoneId: null,
    cameraFocusZoneId: null,
    cameraFocusZoneTick: 0,

    showFasteners: true,
    showHinges: true,

    cameraPreset: 'iso',
    cameraPresetTick: 0,

    hingeAngles: initialHingeAngles,
    profilePivotAngles: initialProfilePivotAngles,
    drawerPulls: {},
    cabinetDoorAngles: {},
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
        // Initialize hingeAngles & profilePivotAngles from designAngle
        const angles: Record<string, number> = {};
        for (const h of get().project.hinges) {
          angles[h.id] = h.designAngle;
        }
        const pivotAngles: Record<string, number> = {};
        for (const pv of get().project.profilePivots ?? []) {
          pivotAngles[pv.id] = pv.designAngle;
        }
        set({
          mode: 'assembly',
          activeTool: 'select',
          pendingFirstPartId: null,
          pendingMeasureTarget: null,
          profileDrawStartMm: null,
          hingeAngles: angles,
          profilePivotAngles: pivotAngles,
          isDraggingAssembly: false,
          annotateTool: 'select',
          selectedAnnotationId: null,
          pendingAnnotateMeasureTarget: null,
        });
        get().showToast('已进入装配模式：可调整合页与截面旋转加工件角度进行联动仿真', 'info');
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
          selectedProfilePivotId: null,
          hingeAngles: {},
          profilePivotAngles: {},
          isDraggingAssembly: false,
          annotateTool: 'select',
          pendingAnnotateMeasureTarget: null,
        });
        get().showToast('已进入标注模式：可添加/移动测量与文本标注，并一键截图', 'info');
      } else {
        set({
          mode: 'design',
          hingeAngles: {},
          profilePivotAngles: {},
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
        pendingMeasureEdge: null,
        profileDrawStartMm: null,
        measurePair: tool === 'measure' ? get().measurePair : null,
        measureEdgePair: tool === 'measure' ? get().measureEdgePair : null,
      });
      if (tool === 'measure') {
        get().showToast(
          '量尺工具：请依次点击任意两条边作为起点和终点（平行边测距）',
          'info'
        );
      } else if (tool === 'add-slide-rail') {
        get().showToast('滑轨工具：请点击一块「板材」以将滑轨嵌入安装到该板材上', 'info');
      } else if (tool === 'add-drawer') {
        get().showToast(
          '抽屉工具：请依次点击两块「板材」或两根「横向平行铝型材」',
          'info'
        );
      } else if (tool === 'add-cabinet-door') {
        get().showToast(
          '柜门工具：点击第一块「板材」后，再点另一块板材=两板之间安装；再点同一块板材=直接开孔安装',
          'info'
        );
      } else if (tool === 'add-socket-86') {
        get().showToast(
          '插座工具：请点击一块「板材」或车厢「左/右侧车壁」以安装标准 86 型插座',
          'info'
        );
      } else if (tool === 'add-sink') {
        get().showToast(
          '水槽工具：请点击一块「水平面板」以开孔安装水槽',
          'info'
        );
      } else if (tool === 'add-profile') {
        get().showToast('点击场景或构件端点选定铝型材起始点（支持吸附）', 'info');
      } else if (tool === 'add-hinge') {
        get().showToast('请依次点击两根「铝型材」以添加 90° 合页连接件', 'info');
      } else if (tool === 'add-hinge-180') {
        get().showToast(
          '请依次点击两根「并行」的铝型材以添加 180° 旋转连接件',
          'info'
        );
      } else if (tool === 'add-profile-pivot') {
        get().showToast('请点击一根「铝型材」以添加截面旋转加工件', 'info');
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

    selectMeasureEdge: (edge) => {
      const { pendingMeasureEdge } = get();

      if (!pendingMeasureEdge) {
        set({
          pendingMeasureEdge: edge,
          measureEdgePair: null,
          selectedHingeId: null,
        });
        get().showToast(
          `量尺：已选起点边「${edge.label}」，请点击另一条平行边作为终点`,
          'info'
        );
        return;
      }

      if (pendingMeasureEdge.id === edge.id) {
        get().showToast('请选择不同的另一条边作为终点', 'warn');
        return;
      }

      const res = computeParallelEdgeDistanceMm(pendingMeasureEdge, edge);
      if (!res.parallel) {
        get().showToast('所选两条边不平行，无法测量', 'warn');
        return;
      }

      set({
        measureEdgePair: [pendingMeasureEdge, edge],
        pendingMeasureEdge: null,
      });

      get().showToast(
        res.isTouchingOrOverlapping
          ? `两条边共线/重合（0 mm）`
          : `平行边距离：${res.distanceMm} mm（ΔX ${res.deltaMm[0]} · ΔY ${res.deltaMm[1]} · ΔZ ${res.deltaMm[2]}）`,
        'success'
      );
    },

    clearMeasure: () =>
      set({
        measurePair: null,
        pendingMeasureTarget: null,
        measureEdgePair: null,
        pendingMeasureEdge: null,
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
      const curProject = get().project;
      const layouts = computeAccessoryZoneLayouts(
        curProject.van,
        curProject.accessoryZones ?? [],
        getAccessoryZoneSpacingMm(curProject)
      );
      let inferredZoneId: string | null = get().activeZoneId;
      for (const [zId, lay] of layouts.entries()) {
        if (startMm[0] >= lay.minX - 200 && startMm[0] <= lay.maxX + 200) {
          inferredZoneId = zId;
          break;
        }
      }
      if (
        startMm[0] >= -curProject.van.width / 2 - 200 &&
        startMm[0] <= curProject.van.width / 2 + 200
      ) {
        inferredZoneId = null;
      }
      const count =
        curProject.parts.filter((p) => p.type === 'profile').length + 1;
      const part: Part = {
        id,
        name: `铝型材 ${sec} #${count}`,
        type: 'profile',
        profileSection: sec,
        size: [length, sy, sz],
        position,
        rotation,
        zoneId: inferredZoneId,
        color: '#cbd5e1',
        visible: true,
      };
      pushAndMutate((draft) => {
        draft.parts.push(part);
      });
      set({
        selectedPartId: id,
        selectedHingeId: null,
        profileDrawStartMm: null,
        activeZoneId: inferredZoneId,
      });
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

    selectPart: (id) => {
      set({
        selectedPartId: id,
        selectedPartIds: id ? [id] : [],
        selectedHingeId: null,
        selectedProfilePivotId: null,
      });
    },
    setSelectedPartIds: (ids) => {
      const unique = Array.from(new Set(ids));
      set({
        selectedPartIds: unique,
        selectedPartId: unique.length > 0 ? unique[unique.length - 1] : null,
        selectedHingeId: null,
        selectedProfilePivotId: null,
      });
    },
    togglePartSelection: (id) => {
      const cur = get().selectedPartIds;
      const exists = cur.includes(id);
      const next = exists ? cur.filter((x) => x !== id) : [...cur, id];
      set({
        selectedPartIds: next,
        selectedPartId: next.length > 0 ? next[next.length - 1] : null,
        selectedHingeId: null,
        selectedProfilePivotId: null,
      });
    },
    batchSetPartsVisible: (ids, visible) => {
      const idSet = new Set(ids);
      if (idSet.size === 0) return;
      pushAndMutate((draft) => {
        for (const p of draft.parts) {
          if (idSet.has(p.id)) {
            p.visible = visible;
          }
        }
      });
      get().showToast(
        `${visible ? '已显示' : '已隐藏'} ${idSet.size} 个构件`,
        'info'
      );
    },
    batchSetPartsGroup: (ids, groupId) => {
      const idSet = new Set(ids);
      if (idSet.size === 0) return;
      const groupName = groupId
        ? (get().project.groups ?? []).find((g) => g.id === groupId)?.name ??
          '分组'
        : '未分组';
      pushAndMutate((draft) => {
        for (const p of draft.parts) {
          if (idSet.has(p.id)) {
            p.groupId = groupId;
          }
        }
      });
      get().showToast(
        groupId
          ? `已将 ${idSet.size} 个构件移入「${groupName}」`
          : `已将 ${idSet.size} 个构件移回「未分组」`,
        'success'
      );
    },
    batchMoveParts: (ids, deltaMm, pushHistory = true) => {
      const [dx, dy, dz] = deltaMm;
      if (
        ids.length === 0 ||
        (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6 && Math.abs(dz) < 1e-6)
      ) {
        return;
      }

      const applyMove = (draft: ProjectData) => {
        const partsById = new Map<string, Part>();
        for (const p of draft.parts) partsById.set(p.id, p);

        const movingIds = new Set<string>();
        for (const id of ids) {
          if (!partsById.has(id)) continue;
          movingIds.add(id);
          const connected = getConnectedAssemblyPartIds(
            id,
            draft.hinges,
            draft.fasteners
          );
          for (const cid of connected) movingIds.add(cid);
        }

        const isHosted = (p: Part): boolean => {
          if (p.type === 'slide-rail' && p.slideRailConfig) {
            return partsById.has(p.slideRailConfig.hostPanelId);
          }
          if (p.type === 'socket-86' && p.socket86Config) {
            return (
              p.socket86Config.hostKind === 'van-left' ||
              p.socket86Config.hostKind === 'van-right' ||
              partsById.has(p.socket86Config.hostPanelId)
            );
          }
          if (p.type === 'sink' && p.sinkConfig) {
            return partsById.has(p.sinkConfig.hostPanelId);
          }
          if (p.type === 'drawer' && p.drawerConfig) {
            return (
              partsById.has(p.drawerConfig.panelAId) &&
              partsById.has(p.drawerConfig.panelBId)
            );
          }
          if (p.type === 'cabinet-door' && p.cabinetDoorConfig) {
            return p.cabinetDoorConfig.mountMode === 'panel'
              ? partsById.has(p.cabinetDoorConfig.panelAId)
              : partsById.has(p.cabinetDoorConfig.panelAId) &&
                  partsById.has(p.cabinetDoorConfig.panelBId);
          }
          return false;
        };

        for (const p of draft.parts) {
          if (!movingIds.has(p.id)) continue;
          if (isHosted(p)) continue;

          const nextX = Math.round((p.position[0] + dx) * 10) / 10;
          let nextY = Math.round((p.position[1] + dy) * 10) / 10;
          const nextZ = Math.round((p.position[2] + dz) * 10) / 10;

          if (p.type === 'bathroom') {
            nextY = Math.round((p.size[1] / 2) * 10) / 10;
          } else if (p.type === 'overhead-bag') {
            const zoneH = getZoneHeightForPart(p, draft);
            nextY = Math.round((zoneH - p.size[1] / 2) * 10) / 10;
          }

          p.position = [nextX, nextY, nextZ];
        }

        // Sync any hosted parts whose host panel(s) moved
        for (const p of draft.parts) {
          if (p.type === 'slide-rail' && p.slideRailConfig) {
            const host = partsById.get(p.slideRailConfig.hostPanelId);
            if (host) {
              const solved = computeEmbeddedSlideRailPose(
                host,
                p.slideRailConfig
              );
              p.slideRailConfig = solved.config;
              p.position = solved.position;
              p.rotation = solved.rotation;
              p.size = solved.size;
            }
          } else if (p.type === 'socket-86' && p.socket86Config) {
            const host = partsById.get(p.socket86Config.hostPanelId);
            if (host) {
              const solved = computeMountedSocket86Pose(host, p.socket86Config);
              p.socket86Config = solved.config;
              p.position = solved.position;
              p.rotation = solved.rotation;
              p.size = solved.size;
            }
          } else if (p.type === 'sink' && p.sinkConfig) {
            const host = partsById.get(p.sinkConfig.hostPanelId);
            if (host) {
              const solved = computeMountedSinkPose(host, p.sinkConfig);
              p.sinkConfig = solved.config;
              p.position = solved.position;
              p.rotation = solved.rotation;
              p.size = solved.size;
            }
          } else if (p.type === 'drawer' && p.drawerConfig) {
            const panelA = partsById.get(p.drawerConfig.panelAId);
            const panelB = partsById.get(p.drawerConfig.panelBId);
            if (panelA && panelB) {
              const solved = computeDrawerBetweenPanels(
                panelA,
                panelB,
                p.drawerConfig
              );
              p.drawerConfig = solved.config;
              p.position = solved.position;
              p.rotation = solved.rotation;
              p.size = solved.size;
            }
          } else if (p.type === 'cabinet-door' && p.cabinetDoorConfig) {
            if (p.cabinetDoorConfig.mountMode === 'panel') {
              const host = partsById.get(p.cabinetDoorConfig.panelAId);
              if (host) {
                const solved = computeCabinetDoorOnPanel(
                  host,
                  p.cabinetDoorConfig
                );
                p.cabinetDoorConfig = solved.config;
                p.position = solved.position;
                p.rotation = solved.rotation;
                p.size = solved.size;
              }
            } else {
              const panelA = partsById.get(p.cabinetDoorConfig.panelAId);
              const panelB = partsById.get(p.cabinetDoorConfig.panelBId);
              if (panelA && panelB) {
                const solved = computeCabinetDoorBetweenPanels(
                  panelA,
                  panelB,
                  p.cabinetDoorConfig
                );
                p.cabinetDoorConfig = solved.config;
                p.position = solved.position;
                p.rotation = solved.rotation;
                p.size = solved.size;
              }
            }
          }
        }
      };

      if (pushHistory) {
        pushAndMutate(applyMove);
      } else {
        const next = cloneProject(get().project);
        applyMove(next);
        saveToStorage(next);
        set({ project: next });
      }
    },
    batchDeleteParts: (ids) => {
      const initialIds = new Set(ids);
      if (initialIds.size === 0) return;
      let removedCount = 0;
      pushAndMutate((draft) => {
        const removedIds = new Set<string>(initialIds);
        // Cascade-remove hosted parts whose host panels are being deleted
        for (const p of draft.parts) {
          if (
            p.type === 'slide-rail' &&
            p.slideRailConfig?.hostPanelId &&
            removedIds.has(p.slideRailConfig.hostPanelId)
          ) {
            removedIds.add(p.id);
          } else if (
            p.type === 'socket-86' &&
            p.socket86Config?.hostPanelId &&
            removedIds.has(p.socket86Config.hostPanelId)
          ) {
            removedIds.add(p.id);
          } else if (
            p.type === 'sink' &&
            p.sinkConfig?.hostPanelId &&
            removedIds.has(p.sinkConfig.hostPanelId)
          ) {
            removedIds.add(p.id);
          } else if (
            p.type === 'drawer' &&
            p.drawerConfig &&
            (removedIds.has(p.drawerConfig.panelAId) ||
              removedIds.has(p.drawerConfig.panelBId))
          ) {
            removedIds.add(p.id);
          } else if (
            p.type === 'cabinet-door' &&
            p.cabinetDoorConfig &&
            (removedIds.has(p.cabinetDoorConfig.panelAId) ||
              removedIds.has(p.cabinetDoorConfig.panelBId))
          ) {
            removedIds.add(p.id);
          }
        }
        removedCount = draft.parts.filter((p) => removedIds.has(p.id)).length;
        draft.parts = draft.parts.filter((p) => !removedIds.has(p.id));
        draft.hinges = draft.hinges.filter(
          (h) => !removedIds.has(h.partAId) && !removedIds.has(h.partBId)
        );
        if (draft.profilePivots) {
          draft.profilePivots = draft.profilePivots.filter(
            (pv) => !removedIds.has(pv.partId)
          );
        }
        if (draft.annotations) {
          draft.annotations = draft.annotations.filter((a) => {
            if (a.kind !== 'measure') return true;
            if (a.targetA.kind === 'part' && removedIds.has(a.targetA.partId))
              return false;
            if (a.targetB.kind === 'part' && removedIds.has(a.targetB.partId))
              return false;
            return true;
          });
        }
        draft.fasteners = draft.fasteners.filter(
          (f) =>
            !removedIds.has(f.partAId) &&
            !(f.partBId && removedIds.has(f.partBId))
        );
        if (draft.partLinks) {
          draft.partLinks = draft.partLinks.filter(
            (l) =>
              !removedIds.has(l.vanPartId) &&
              !removedIds.has(l.accessoryPartId)
          );
        }
      });

      const remainingIds = new Set(get().project.parts.map((p) => p.id));
      const nextSelectedIds = get().selectedPartIds.filter((id) =>
        remainingIds.has(id)
      );
      const curSel = get().selectedPartId;
      set({
        selectedPartIds: nextSelectedIds,
        selectedPartId:
          curSel && remainingIds.has(curSel)
            ? curSel
            : nextSelectedIds[nextSelectedIds.length - 1] ?? null,
      });
      get().showToast(`已删除 ${removedCount} 个构件`, 'info');
    },
    batchQuickCreateLinkedAccessoryParts: (vanPartIds, targetZoneId) => {
      const cur = get().project;
      const linkedVanIds = new Set(
        (cur.partLinks ?? []).map((l) => l.vanPartId)
      );
      const eligibleParts: Part[] = [];
      let skippedLinked = 0;
      for (const pid of vanPartIds) {
        const p = cur.parts.find((x) => x.id === pid);
        if (!p || p.zoneId) continue;
        if (linkedVanIds.has(p.id)) {
          skippedLinked += 1;
          continue;
        }
        eligibleParts.push(p);
      }

      if (eligibleParts.length === 0) {
        get().showToast(
          skippedLinked > 0
            ? '选中的车厢构件均已建立绑定（一对一关系）'
            : '没有可创建到配件区的车厢构件',
          'warn'
        );
        return [];
      }

      const createdIds: string[] = [];
      let resolvedZoneId = targetZoneId;
      let resolvedZoneName = '';

      pushAndMutate((draft) => {
        if (!draft.accessoryZones) draft.accessoryZones = [];
        let targetZone = resolvedZoneId
          ? draft.accessoryZones.find((z) => z.id === resolvedZoneId)
          : draft.accessoryZones[0];

        if (!targetZone) {
          const zId = uid('zone');
          targetZone = {
            id: zId,
            name: `配件区 ${draft.accessoryZones.length + 1}`,
            visible: true,
            floorColor: DEFAULT_ACCESSORY_ZONE_FLOOR_COLOR,
            width: draft.van.width,
            height: draft.van.height,
            length: draft.van.length,
          };
          draft.accessoryZones.push(targetZone);
        } else if (!targetZone.visible) {
          targetZone.visible = true;
        }

        resolvedZoneId = targetZone.id;
        resolvedZoneName = targetZone.name;

        const layouts = computeAccessoryZoneLayouts(
          draft.van,
          draft.accessoryZones,
          getAccessoryZoneSpacingMm(draft)
        );
        const layout = layouts.get(targetZone.id)!;
        if (!draft.partLinks) draft.partLinks = [];
        const idMap = new Map<string, string>();

        for (const vp of eligibleParts) {
          const newId = uid(vp.type);
          const clone = buildAccessoryCloneFromVanPart(vp, layout, newId);
          draft.parts.push(clone);
          draft.partLinks.push({
            vanPartId: vp.id,
            accessoryPartId: newId,
          });
          idMap.set(vp.id, newId);
          createdIds.push(newId);
        }

        copyGroupsAndInternalRelations(
          draft,
          new Set(vanPartIds),
          idMap,
          targetZone.id
        );
      });

      set((s) => ({
        selectedPartIds: createdIds,
        selectedPartId: createdIds[createdIds.length - 1] ?? null,
        selectedHingeId: null,
        selectedProfilePivotId: null,
        activeZoneId: resolvedZoneId ?? null,
        cameraFocusZoneId: resolvedZoneId ?? null,
        cameraFocusZoneTick: s.cameraFocusZoneTick + 1,
      }));
      const skipNote =
        skippedLinked > 0 ? `（跳过 ${skippedLinked} 个已绑定构件）` : '';
      get().showToast(
        `已在「${resolvedZoneName}」批量创建并绑定 ${createdIds.length} 个构件${skipNote}`,
        'success'
      );
      return createdIds;
    },
    batchQuickCreateLinkedVanParts: (accessoryPartIds) => {
      const cur = get().project;
      const linkedAccIds = new Set(
        (cur.partLinks ?? []).map((l) => l.accessoryPartId)
      );
      const eligibleParts: Part[] = [];
      let skippedLinked = 0;
      for (const pid of accessoryPartIds) {
        const p = cur.parts.find((x) => x.id === pid);
        if (!p || !p.zoneId) continue;
        if (linkedAccIds.has(p.id)) {
          skippedLinked += 1;
          continue;
        }
        eligibleParts.push(p);
      }

      if (eligibleParts.length === 0) {
        get().showToast(
          skippedLinked > 0
            ? '选中的配件区构件均已建立绑定（一对一关系）'
            : '没有可复制到车厢的配件区构件',
          'warn'
        );
        return [];
      }

      const createdIds: string[] = [];
      pushAndMutate((draft) => {
        const layouts = computeAccessoryZoneLayouts(
          draft.van,
          draft.accessoryZones ?? [],
          getAccessoryZoneSpacingMm(draft)
        );
        if (!draft.partLinks) draft.partLinks = [];
        const idMap = new Map<string, string>();

        for (const ap of eligibleParts) {
          const newId = uid(ap.type);
          const layout = ap.zoneId ? layouts.get(ap.zoneId) : undefined;
          const clone = buildVanCloneFromAccessoryPart(
            ap,
            layout,
            draft.van,
            newId
          );
          draft.parts.push(clone);
          draft.partLinks.push({
            vanPartId: newId,
            accessoryPartId: ap.id,
          });
          idMap.set(ap.id, newId);
          createdIds.push(newId);
        }

        copyGroupsAndInternalRelations(
          draft,
          new Set(accessoryPartIds),
          idMap,
          null
        );
      });

      set((s) => ({
        selectedPartIds: createdIds,
        selectedPartId: createdIds[createdIds.length - 1] ?? null,
        selectedHingeId: null,
        selectedProfilePivotId: null,
        activeZoneId: null,
        cameraFocusZoneId: null,
        cameraFocusZoneTick: s.cameraFocusZoneTick + 1,
      }));
      const skipNote =
        skippedLinked > 0 ? `（跳过 ${skippedLinked} 个已绑定构件）` : '';
      get().showToast(
        `已在「车厢」批量复制并绑定 ${createdIds.length} 个构件${skipNote}`,
        'success'
      );
      return createdIds;
    },
    selectHinge: (id) =>
      set({
        selectedHingeId: id,
        selectedPartId: null,
        selectedPartIds: [],
        selectedProfilePivotId: null,
      }),
    selectProfilePivot: (id) =>
      set({
        selectedProfilePivotId: id,
        selectedPartId: null,
        selectedPartIds: [],
        selectedHingeId: null,
      }),

    setProjectName: (name) => {
      pushAndMutate((draft) => {
        draft.name = name;
      });
    },

    updateVanBounds: (patch) => {
      pushAndMutate((draft) => {
        const spacing = getAccessoryZoneSpacingMm(draft);
        const oldLayouts = computeAccessoryZoneLayouts(
          draft.van,
          draft.accessoryZones ?? [],
          spacing
        );
        draft.van = { ...draft.van, ...patch };
        if (patch.width !== undefined && (draft.accessoryZones?.length ?? 0) > 0) {
          const newLayouts = computeAccessoryZoneLayouts(
            draft.van,
            draft.accessoryZones ?? [],
            spacing
          );
          for (const p of draft.parts) {
            if (!p.zoneId) continue;
            const oldL = oldLayouts.get(p.zoneId);
            const newL = newLayouts.get(p.zoneId);
            if (oldL && newL) {
              const dx = newL.centerX - oldL.centerX;
              if (Math.abs(dx) > 1e-4) {
                p.position = [
                  Math.round((p.position[0] + dx) * 10) / 10,
                  p.position[1],
                  p.position[2],
                ];
              }
            }
          }
        }
        if (patch.height !== undefined) {
          for (const p of draft.parts) {
            if (p.zoneId) continue;
            if (p.type === 'bathroom') {
              p.size = [p.size[0], draft.van.height, p.size[2]];
              p.position = [p.position[0], draft.van.height / 2, p.position[2]];
              syncKeyAttributesToLinkedPartner(draft, p.id);
            } else if (p.type === 'overhead-bag') {
              p.position = [
                p.position[0],
                Math.round((draft.van.height - p.size[1] / 2) * 10) / 10,
                p.position[2],
              ];
            }
          }
        }
        // Sync any 86-type sockets mounted on van side walls
        for (const p of draft.parts) {
          if (
            p.type === 'socket-86' &&
            p.socket86Config &&
            (p.socket86Config.hostKind === 'van-left' ||
              p.socket86Config.hostKind === 'van-right')
          ) {
            const solved = computeMountedSocket86OnVanWall(
              draft.van,
              p.socket86Config
            );
            p.socket86Config = solved.config;
            p.position = solved.position;
            p.rotation = solved.rotation;
            p.size = solved.size;
          }
        }
      });
    },

    setActiveZone: (zoneId) => {
      if (zoneId === get().activeZoneId) return;
      let label = '车厢';
      if (zoneId !== null) {
        const found = (get().project.accessoryZones ?? []).find(
          (z) => z.id === zoneId
        );
        if (!found) return;
        label = found.name;
      }
      const selId = get().selectedPartId;
      let nextSelectedPartId = selId;
      if (selId) {
        const sel = get().project.parts.find((p) => p.id === selId);
        if (sel && (sel.zoneId ?? null) !== zoneId) {
          nextSelectedPartId = null;
        }
      }
      set({
        activeZoneId: zoneId,
        selectedPartId: nextSelectedPartId,
        selectedPartIds: nextSelectedPartId ? [nextSelectedPartId] : [],
        selectedHingeId: null,
        selectedProfilePivotId: null,
        pendingFirstPartId: null,
      });
      get().showToast(`已切换至「${label}」`, 'info');
    },

    focusCameraOnZone: (zoneId) => {
      set((s) => ({
        cameraFocusZoneId: zoneId,
        cameraFocusZoneTick: s.cameraFocusZoneTick + 1,
      }));
    },

    addAccessoryZone: (name) => {
      const id = uid('zone');
      const cur = get().project;
      const count = (cur.accessoryZones?.length ?? 0) + 1;
      const zoneName = name?.trim() || `配件区 ${count}`;
      const newZone: AccessoryZone = {
        id,
        name: zoneName,
        visible: true,
        floorColor: DEFAULT_ACCESSORY_ZONE_FLOOR_COLOR,
        width: cur.van.width,
        height: cur.van.height,
        length: cur.van.length,
      };
      pushAndMutate((draft) => {
        if (!draft.accessoryZones) draft.accessoryZones = [];
        draft.accessoryZones.push(newZone);
      });
      set((s) => ({
        activeZoneId: id,
        selectedPartId: null,
        selectedHingeId: null,
        selectedProfilePivotId: null,
        cameraFocusZoneId: id,
        cameraFocusZoneTick: s.cameraFocusZoneTick + 1,
      }));
      get().showToast(`已新增「${zoneName}」`, 'success');
      return id;
    },

    updateAccessoryZone: (zoneId, patch) => {
      pushAndMutate((draft) => {
        const zones = draft.accessoryZones ?? [];
        const zone = zones.find((z) => z.id === zoneId);
        if (!zone) return;

        const spacing = getAccessoryZoneSpacingMm(draft);
        const oldLayouts = computeAccessoryZoneLayouts(draft.van, zones, spacing);

        if (patch.name !== undefined) zone.name = patch.name;
        if (patch.visible !== undefined) zone.visible = patch.visible;
        if (patch.floorColor !== undefined) zone.floorColor = patch.floorColor;
        if (patch.width !== undefined) zone.width = Math.max(200, patch.width);
        if (patch.height !== undefined) zone.height = Math.max(200, patch.height);
        if (patch.length !== undefined) zone.length = Math.max(200, patch.length);

        const newLayouts = computeAccessoryZoneLayouts(draft.van, zones, spacing);
        for (const p of draft.parts) {
          if (!p.zoneId) continue;
          const oldL = oldLayouts.get(p.zoneId);
          const newL = newLayouts.get(p.zoneId);
          if (oldL && newL) {
            const dx = newL.centerX - oldL.centerX;
            if (Math.abs(dx) > 1e-4) {
              p.position = [
                Math.round((p.position[0] + dx) * 10) / 10,
                p.position[1],
                p.position[2],
              ];
            }
          }
          if (p.zoneId === zoneId && patch.height !== undefined) {
            if (p.type === 'overhead-bag') {
              p.position = [
                p.position[0],
                Math.round((zone.height - p.size[1] / 2) * 10) / 10,
                p.position[2],
              ];
            }
          }
        }
      });

      if (patch.visible === false) {
        const selId = get().selectedPartId;
        if (selId) {
          const sel = get().project.parts.find((p) => p.id === selId);
          if (sel?.zoneId === zoneId) {
            set({ selectedPartId: null });
          }
        }
      }
    },

    setAccessoryZoneSpacing: (spacingMm) => {
      const clamped = Math.max(0, Math.round(spacingMm));
      pushAndMutate((draft) => {
        const zones = draft.accessoryZones ?? [];
        const oldSpacing = getAccessoryZoneSpacingMm(draft);
        const oldLayouts = computeAccessoryZoneLayouts(draft.van, zones, oldSpacing);
        draft.accessoryZoneSpacingMm = clamped;
        const newLayouts = computeAccessoryZoneLayouts(draft.van, zones, clamped);
        for (const p of draft.parts) {
          if (!p.zoneId) continue;
          const oldL = oldLayouts.get(p.zoneId);
          const newL = newLayouts.get(p.zoneId);
          if (oldL && newL) {
            const dx = newL.centerX - oldL.centerX;
            if (Math.abs(dx) > 1e-4) {
              p.position = [
                Math.round((p.position[0] + dx) * 10) / 10,
                p.position[1],
                p.position[2],
              ];
            }
          }
        }
      });
    },

    deleteAccessoryZone: (zoneId) => {
      const zone = (get().project.accessoryZones ?? []).find((z) => z.id === zoneId);
      if (!zone) return;
      pushAndMutate((draft) => {
        const oldZones = draft.accessoryZones ?? [];
        const spacing = getAccessoryZoneSpacingMm(draft);
        const oldLayouts = computeAccessoryZoneLayouts(draft.van, oldZones, spacing);

        const removedPartIds = new Set<string>(
          draft.parts.filter((p) => p.zoneId === zoneId).map((p) => p.id)
        );
        draft.accessoryZones = oldZones.filter((z) => z.id !== zoneId);
        draft.parts = draft.parts.filter((p) => !removedPartIds.has(p.id));
        draft.groups = (draft.groups ?? []).filter((g) => g.zoneId !== zoneId);
        draft.hinges = draft.hinges.filter(
          (h) => !removedPartIds.has(h.partAId) && !removedPartIds.has(h.partBId)
        );
        if (draft.profilePivots) {
          draft.profilePivots = draft.profilePivots.filter(
            (pv) => !removedPartIds.has(pv.partId)
          );
        }
        draft.fasteners = draft.fasteners.filter(
          (f) =>
            !removedPartIds.has(f.partAId) &&
            !(f.partBId && removedPartIds.has(f.partBId))
        );
        if (draft.partLinks) {
          draft.partLinks = draft.partLinks.filter(
            (l) =>
              !removedPartIds.has(l.vanPartId) &&
              !removedPartIds.has(l.accessoryPartId)
          );
        }
        if (draft.annotations) {
          draft.annotations = draft.annotations.filter((a) => {
            if (a.kind !== 'measure') return true;
            if (a.targetA.kind === 'part' && removedPartIds.has(a.targetA.partId))
              return false;
            if (a.targetB.kind === 'part' && removedPartIds.has(a.targetB.partId))
              return false;
            return true;
          });
        }

        const newLayouts = computeAccessoryZoneLayouts(
          draft.van,
          draft.accessoryZones,
          spacing
        );
        for (const p of draft.parts) {
          if (!p.zoneId) continue;
          const oldL = oldLayouts.get(p.zoneId);
          const newL = newLayouts.get(p.zoneId);
          if (oldL && newL) {
            const dx = newL.centerX - oldL.centerX;
            if (Math.abs(dx) > 1e-4) {
              p.position = [
                Math.round((p.position[0] + dx) * 10) / 10,
                p.position[1],
                p.position[2],
              ];
            }
          }
        }
      });

      const nextState: Partial<DesignStore> = {};
      if (get().activeZoneId === zoneId) {
        nextState.activeZoneId = null;
      }
      const selId = get().selectedPartId;
      if (selId && !get().project.parts.some((p) => p.id === selId)) {
        nextState.selectedPartId = null;
      }
      if (Object.keys(nextState).length > 0) set(nextState);
      get().showToast(`已删除配件区「${zone.name}」`, 'info');
    },

    linkParts: (partAId, partBId) => {
      const { project } = get();
      const pA = project.parts.find((p) => p.id === partAId);
      const pB = project.parts.find((p) => p.id === partBId);
      if (!pA || !pB) {
        get().showToast('关联失败：构件不存在', 'warn');
        return false;
      }
      if (pA.id === pB.id) {
        get().showToast('不能将构件与自身关联', 'warn');
        return false;
      }

      const aIsAcc = Boolean(pA.zoneId);
      const bIsAcc = Boolean(pB.zoneId);
      if (aIsAcc === bIsAcc) {
        get().showToast('只能在「车厢构件」与「配件区构件」之间建立关联', 'warn');
        return false;
      }

      const vanPart = aIsAcc ? pB : pA;
      const accPart = aIsAcc ? pA : pB;

      const links = project.partLinks ?? [];
      if (
        links.some(
          (l) =>
            l.vanPartId === vanPart.id || l.accessoryPartId === accPart.id
        )
      ) {
        get().showToast('关联失败：构件已存在一对一绑定关系，请先解除原绑定', 'warn');
        return false;
      }

      const cmp = comparePartKeyAttributes(vanPart, accPart);
      if (!cmp.equal) {
        get().showToast(
          `禁止关联：关键属性不一致（${cmp.diffs.join('、')}）`,
          'warn'
        );
        return false;
      }

      pushAndMutate((draft) => {
        if (!draft.partLinks) draft.partLinks = [];
        draft.partLinks.push({
          vanPartId: vanPart.id,
          accessoryPartId: accPart.id,
        });
      });
      get().showToast(`已建立关联：「${vanPart.name}」⇄「${accPart.name}」`, 'success');
      return true;
    },

    unlinkPart: (partId) => {
      const existed = (get().project.partLinks ?? []).some(
        (l) => l.vanPartId === partId || l.accessoryPartId === partId
      );
      if (!existed) return;
      pushAndMutate((draft) => {
        draft.partLinks = (draft.partLinks ?? []).filter(
          (l) => l.vanPartId !== partId && l.accessoryPartId !== partId
        );
      });
      get().showToast('已解除构件绑定关系', 'info');
    },

    quickCreateLinkedAccessoryPart: (vanPartId, targetZoneId) => {
      const cur = get().project;
      const vanPart = cur.parts.find((p) => p.id === vanPartId);
      if (!vanPart || vanPart.zoneId) {
        get().showToast('只能从车厢构件快速创建到配件区', 'warn');
        return null;
      }

      const existingLink = (cur.partLinks ?? []).find(
        (l) => l.vanPartId === vanPartId
      );
      if (existingLink) {
        get().showToast('该车厢构件已绑定配件区构件（一对一关系）', 'warn');
        get().selectPart(existingLink.accessoryPartId);
        return null;
      }

      const newId = uid(vanPart.type);
      let resolvedZoneId = targetZoneId;
      let resolvedZoneName = '';

      pushAndMutate((draft) => {
        if (!draft.accessoryZones) draft.accessoryZones = [];
        let targetZone = resolvedZoneId
          ? draft.accessoryZones.find((z) => z.id === resolvedZoneId)
          : draft.accessoryZones[0];

        if (!targetZone) {
          const zId = uid('zone');
          targetZone = {
            id: zId,
            name: `配件区 ${draft.accessoryZones.length + 1}`,
            visible: true,
            floorColor: DEFAULT_ACCESSORY_ZONE_FLOOR_COLOR,
            width: draft.van.width,
            height: draft.van.height,
            length: draft.van.length,
          };
          draft.accessoryZones.push(targetZone);
        } else if (!targetZone.visible) {
          targetZone.visible = true;
        }

        resolvedZoneId = targetZone.id;
        resolvedZoneName = targetZone.name;

        const layouts = computeAccessoryZoneLayouts(
          draft.van,
          draft.accessoryZones,
          getAccessoryZoneSpacingMm(draft)
        );
        const layout = layouts.get(targetZone.id)!;
        const clone = buildAccessoryCloneFromVanPart(vanPart, layout, newId);
        draft.parts.push(clone);

        if (!draft.partLinks) draft.partLinks = [];
        draft.partLinks.push({
          vanPartId: vanPart.id,
          accessoryPartId: newId,
        });

        copyGroupsAndInternalRelations(
          draft,
          new Set([vanPart.id]),
          new Map([[vanPart.id, newId]]),
          targetZone.id
        );
      });

      set((s) => ({
        selectedPartId: newId,
        selectedHingeId: null,
        selectedProfilePivotId: null,
        activeZoneId: resolvedZoneId ?? null,
        cameraFocusZoneId: resolvedZoneId ?? null,
        cameraFocusZoneTick: s.cameraFocusZoneTick + 1,
      }));
      get().showToast(
        `已在「${resolvedZoneName}」创建「${vanPart.name}」并建立绑定`,
        'success'
      );
      return newId;
    },

    quickCreateLinkedVanPart: (accessoryPartId) => {
      const cur = get().project;
      const accPart = cur.parts.find((p) => p.id === accessoryPartId);
      if (!accPart || !accPart.zoneId) {
        get().showToast('只能从配件区构件一键复制到车厢', 'warn');
        return null;
      }

      const existingLink = (cur.partLinks ?? []).find(
        (l) => l.accessoryPartId === accessoryPartId
      );
      if (existingLink) {
        get().showToast('该配件区构件已绑定车厢构件（一对一关系）', 'warn');
        set((s) => ({
          activeZoneId: null,
          cameraFocusZoneId: null,
          cameraFocusZoneTick: s.cameraFocusZoneTick + 1,
        }));
        get().selectPart(existingLink.vanPartId);
        return null;
      }

      const newId = uid(accPart.type);
      pushAndMutate((draft) => {
        const layouts = computeAccessoryZoneLayouts(
          draft.van,
          draft.accessoryZones ?? [],
          getAccessoryZoneSpacingMm(draft)
        );
        const layout = accPart.zoneId ? layouts.get(accPart.zoneId) : undefined;
        const clone = buildVanCloneFromAccessoryPart(
          accPart,
          layout,
          draft.van,
          newId
        );
        draft.parts.push(clone);

        if (!draft.partLinks) draft.partLinks = [];
        draft.partLinks.push({
          vanPartId: newId,
          accessoryPartId: accPart.id,
        });

        copyGroupsAndInternalRelations(
          draft,
          new Set([accPart.id]),
          new Map([[accPart.id, newId]]),
          null
        );
      });

      set((s) => ({
        selectedPartId: newId,
        selectedPartIds: [newId],
        selectedHingeId: null,
        selectedProfilePivotId: null,
        activeZoneId: null,
        cameraFocusZoneId: null,
        cameraFocusZoneTick: s.cameraFocusZoneTick + 1,
      }));
      get().showToast(
        `已在「车厢」复制「${accPart.name}」并建立绑定`,
        'success'
      );
      return newId;
    },

    addPart: (type, options) => {
      const id = uid(type);
      const curProject = get().project;
      const count = curProject.parts.filter((p) => p.type === type).length + 1;
      const targetZoneId =
        options?.zoneId !== undefined ? options.zoneId : get().activeZoneId;
      const zoneLayout = targetZoneId
        ? computeAccessoryZoneLayouts(
          curProject.van,
          curProject.accessoryZones ?? [],
          getAccessoryZoneSpacingMm(curProject)
        ).get(targetZoneId)
        : undefined;
      const zoneCenterX = zoneLayout ? zoneLayout.centerX : 0;
      const zoneWidth = zoneLayout ? zoneLayout.zone.width : curProject.van.width;
      const zoneHeight = zoneLayout ? zoneLayout.zone.height : curProject.van.height;

      let part: Part;
      if (type === 'panel') {
        part = {
          id,
          name: `板材 #${count}`,
          type: 'panel',
          size: [600, 18, 450],
          position: [zoneCenterX, 450, 0],
          rotation: [0, 0, 0],
          zoneId: targetZoneId,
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
          position: [zoneCenterX, 400, 0],
          rotation: [0, 0, 0],
          zoneId: targetZoneId,
          color: '#cbd5e1',
          visible: true,
          ...options,
        };
      } else if (type === 'angle-aluminum') {
        const shortLeg = Math.max(5, options?.angleAluminumConfig?.shortLeg ?? 20);
        const longLeg = Math.max(5, options?.angleAluminumConfig?.longLeg ?? 30);
        const thickness = clamp(
          options?.angleAluminumConfig?.thickness ?? 2,
          0.5,
          Math.min(shortLeg, longLeg)
        );
        const cfg: AngleAluminumConfig = { shortLeg, longLeg, thickness };
        const length = Math.max(20, options?.size?.[0] ?? 600);
        part = {
          id,
          name: `角铝 #${count}`,
          type: 'angle-aluminum',
          angleAluminumConfig: cfg,
          size: [length, shortLeg, longLeg],
          position: [zoneCenterX, 400, 0],
          rotation: [0, 0, 0],
          zoneId: targetZoneId,
          color: '#cbd5e1',
          visible: true,
          ...options,
        };
        part.angleAluminumConfig = cfg;
        part.size = [Math.max(20, part.size[0]), cfg.shortLeg, cfg.longLeg];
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
          position: [zoneCenterX, size[1] / 2, 400],
          rotation: [0, 0, 0],
          zoneId: targetZoneId,
          color: '#334155',
          visible: true,
          ...options,
        };
      } else if (type === 'bathroom') {
        part = {
          id,
          name: `卫生间 #${count}`,
          type: 'bathroom',
          bathroomConfig: { curtainState: 'expanded' },
          size: [850, zoneHeight, 850],
          position: [zoneCenterX, zoneHeight / 2, 0],
          rotation: [0, 0, 0],
          zoneId: targetZoneId,
          color: '#e2e8f0',
          visible: true,
          ...options,
        };
        part.size = [part.size[0], zoneHeight, part.size[2]];
        part.position = [part.position[0], zoneHeight / 2, part.position[2]];
      } else if (type === 'overhead-bag') {
        const bagW = 360;
        const bagH = 320;
        const bagD = 900;
        part = {
          id,
          name: `吊顶收纳包 #${count}`,
          type: 'overhead-bag',
          size: [bagW, bagH, bagD],
          position: [
            Math.round((zoneCenterX - zoneWidth / 2 + bagW / 2) * 10) / 10,
            Math.round((zoneHeight - bagH / 2) * 10) / 10,
            0,
          ],
          rotation: [0, 0, 0],
          zoneId: targetZoneId,
          color: '#475569',
          visible: true,
          ...options,
        };
        part.rotation = [0, part.rotation[1], 0];
        part.position = [
          part.position[0],
          Math.round((zoneHeight - part.size[1] / 2) * 10) / 10,
          part.position[2],
        ];
      } else {
        part = {
          id,
          name: `软垫 #${count}`,
          type: 'cushion',
          size: [600, 80, 450],
          position: [zoneCenterX, 500, 0],
          rotation: [0, 0, 0],
          zoneId: targetZoneId,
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

        const isHostedCabinetDoor =
          target.type === 'cabinet-door' &&
          target.cabinetDoorConfig &&
          (target.cabinetDoorConfig.mountMode === 'panel'
            ? Boolean(
              draft.parts.find((p) => p.id === target.cabinetDoorConfig!.panelAId)
            )
            : Boolean(
              draft.parts.find((p) => p.id === target.cabinetDoorConfig!.panelAId) &&
              draft.parts.find((p) => p.id === target.cabinetDoorConfig!.panelBId)
            ));

        if (isHostedCabinetDoor && target.cabinetDoorConfig) {
          if (target.cabinetDoorConfig.mountMode === 'panel') {
            const host = draft.parts.find(
              (p) => p.id === target.cabinetDoorConfig!.panelAId
            );
            if (host) {
              const nextCfg = { ...target.cabinetDoorConfig };
              if (patch.position) {
                const { offsetU, offsetV } =
                  projectWorldPosToPanelCabinetDoorOffsets(
                    host,
                    nextCfg,
                    patch.position
                  );
                nextCfg.offsetU = offsetU;
                nextCfg.offsetV = offsetV;
              }
              const solved = computeCabinetDoorOnPanel(host, nextCfg);
              target.cabinetDoorConfig = solved.config;
              target.position = solved.position;
              target.rotation = solved.rotation;
              target.size = solved.size;
            }
          } else {
            const panelA = draft.parts.find(
              (p) => p.id === target.cabinetDoorConfig!.panelAId
            );
            const panelB = draft.parts.find(
              (p) => p.id === target.cabinetDoorConfig!.panelBId
            );
            if (panelA && panelB) {
              const nextCfg = { ...target.cabinetDoorConfig };
              if (patch.position) {
                const { offsetVertical, offsetDepth } =
                  projectWorldPosToCabinetDoorOffsets(
                    panelA,
                    panelB,
                    nextCfg,
                    patch.position
                  );
                nextCfg.offsetVertical = offsetVertical;
                nextCfg.offsetDepth = offsetDepth;
              }
              const solved = computeCabinetDoorBetweenPanels(
                panelA,
                panelB,
                nextCfg
              );
              target.cabinetDoorConfig = solved.config;
              target.position = solved.position;
              target.rotation = solved.rotation;
              target.size = solved.size;
            }
          }
          if (patch.name !== undefined) target.name = patch.name;
          if (patch.color !== undefined) target.color = patch.color;
          if (patch.visible !== undefined) target.visible = patch.visible;
          if (patch.groupId !== undefined) target.groupId = patch.groupId;
          if (patch.name !== undefined || patch.color !== undefined) {
            syncKeyAttributesToLinkedPartner(draft, id);
          }
          return;
        }

        const isHostedDrawer =
          target.type === 'drawer' &&
          target.drawerConfig &&
          Boolean(
            draft.parts.find((p) => p.id === target.drawerConfig!.panelAId) &&
            draft.parts.find((p) => p.id === target.drawerConfig!.panelBId)
          );

        if (isHostedDrawer && target.drawerConfig) {
          const panelA = draft.parts.find(
            (p) => p.id === target.drawerConfig!.panelAId
          )!;
          const panelB = draft.parts.find(
            (p) => p.id === target.drawerConfig!.panelBId
          )!;
          const nextCfg = { ...target.drawerConfig };
          if (patch.position) {
            const { offsetPull, offsetVertical } =
              projectWorldPosToDrawerOffsets(panelA, panelB, patch.position);
            nextCfg.offsetPull = offsetPull;
            nextCfg.offsetVertical = offsetVertical;
          }
          const solved = computeDrawerBetweenPanels(panelA, panelB, nextCfg);
          target.drawerConfig = solved.config;
          target.position = solved.position;
          target.rotation = solved.rotation;
          target.size = solved.size;
          if (patch.name !== undefined) target.name = patch.name;
          if (patch.color !== undefined) target.color = patch.color;
          if (patch.visible !== undefined) target.visible = patch.visible;
          if (patch.groupId !== undefined) target.groupId = patch.groupId;
          if (patch.name !== undefined || patch.color !== undefined) {
            syncKeyAttributesToLinkedPartner(draft, id);
          }
          return;
        }

        const isHostedSink =
          target.type === 'sink' &&
          target.sinkConfig &&
          Boolean(
            draft.parts.find((p) => p.id === target.sinkConfig!.hostPanelId)
          );

        if (isHostedSink && target.sinkConfig) {
          const host = draft.parts.find(
            (p) => p.id === target.sinkConfig!.hostPanelId
          )!;
          const nextCfg = { ...target.sinkConfig };
          if (patch.position) {
            const { offsetU, offsetV } = projectWorldPosToSinkOffsets(
              host,
              nextCfg,
              patch.position
            );
            nextCfg.offsetU = offsetU;
            nextCfg.offsetV = offsetV;
          }
          const solved = computeMountedSinkPose(host, nextCfg);
          target.sinkConfig = solved.config;
          target.position = solved.position;
          target.rotation = solved.rotation;
          target.size = solved.size;
          if (patch.name !== undefined) target.name = patch.name;
          if (patch.color !== undefined) target.color = patch.color;
          if (patch.visible !== undefined) target.visible = patch.visible;
          if (patch.groupId !== undefined) target.groupId = patch.groupId;
          if (patch.name !== undefined || patch.color !== undefined) {
            syncKeyAttributesToLinkedPartner(draft, id);
          }
          return;
        }

        const isHostedSocket =
          target.type === 'socket-86' &&
          target.socket86Config &&
          (target.socket86Config.hostKind === 'van-left' ||
            target.socket86Config.hostKind === 'van-right' ||
            Boolean(
              draft.parts.find(
                (p) => p.id === target.socket86Config!.hostPanelId
              )
            ));

        if (isHostedSocket && target.socket86Config) {
          const isVanWall =
            target.socket86Config.hostKind === 'van-left' ||
            target.socket86Config.hostKind === 'van-right';
          if (isVanWall) {
            const nextCfg = { ...target.socket86Config };
            if (patch.position) {
              const { offsetU, offsetV } = projectWorldPosToSocket86VanOffsets(
                draft.van,
                patch.position
              );
              nextCfg.offsetU = offsetU;
              nextCfg.offsetV = offsetV;
            }
            const solved = computeMountedSocket86OnVanWall(draft.van, nextCfg);
            target.socket86Config = solved.config;
            target.position = solved.position;
            target.rotation = solved.rotation;
            target.size = solved.size;
          } else {
            const host = draft.parts.find(
              (p) => p.id === target.socket86Config!.hostPanelId
            )!;
            const nextCfg = { ...target.socket86Config };
            if (patch.position) {
              const { offsetU, offsetV } = projectWorldPosToSocket86Offsets(
                host,
                nextCfg,
                patch.position
              );
              nextCfg.offsetU = offsetU;
              nextCfg.offsetV = offsetV;
            }
            const solved = computeMountedSocket86Pose(host, nextCfg);
            target.socket86Config = solved.config;
            target.position = solved.position;
            target.rotation = solved.rotation;
            target.size = solved.size;
          }
          if (patch.name !== undefined) target.name = patch.name;
          if (patch.color !== undefined) target.color = patch.color;
          if (patch.visible !== undefined) target.visible = patch.visible;
          if (patch.groupId !== undefined) target.groupId = patch.groupId;
          if (patch.name !== undefined || patch.color !== undefined) {
            syncKeyAttributesToLinkedPartner(draft, id);
          }
          return;
        }

        const isHostedSlideRail =
          target.type === 'slide-rail' &&
          target.slideRailConfig &&
          Boolean(
            draft.parts.find(
              (p) => p.id === target.slideRailConfig!.hostPanelId
            )
          );

        if (isHostedSlideRail && target.slideRailConfig) {
          // Constrain slide-rail movement strictly onto its host panel's embedded plane
          const host = draft.parts.find(
            (p) => p.id === target.slideRailConfig!.hostPanelId
          )!;
          const nextCfg = { ...target.slideRailConfig };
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
          if (patch.name !== undefined) target.name = patch.name;
          if (patch.color !== undefined) target.color = patch.color;
          if (patch.visible !== undefined) target.visible = patch.visible;
          if (patch.groupId !== undefined) target.groupId = patch.groupId;
          if (patch.name !== undefined || patch.color !== undefined) {
            syncKeyAttributesToLinkedPartner(draft, id);
          }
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
        const zoneH = getZoneHeightForPart(target, draft);
        if (target.type === 'profile' && patch.profileSection) {
          const [sy, sz] = PROFILE_SECTION_SIZE[patch.profileSection];
          target.size = [target.size[0], sy, sz];
        }
        if (target.type === 'angle-aluminum') {
          const prevCfg: AngleAluminumConfig = target.angleAluminumConfig ?? {
            shortLeg: Math.max(5, target.size[1] || 20),
            longLeg: Math.max(5, target.size[2] || 30),
            thickness: 2,
          };
          const shortLeg = Math.max(
            5,
            patch.angleAluminumConfig?.shortLeg ??
              (patch.size ? patch.size[1] : prevCfg.shortLeg)
          );
          const longLeg = Math.max(
            5,
            patch.angleAluminumConfig?.longLeg ??
              (patch.size ? patch.size[2] : prevCfg.longLeg)
          );
          const thickness = clamp(
            patch.angleAluminumConfig?.thickness ?? prevCfg.thickness,
            0.5,
            Math.min(shortLeg, longLeg)
          );
          target.angleAluminumConfig = { shortLeg, longLeg, thickness };
          target.size = [Math.max(20, target.size[0]), shortLeg, longLeg];
        }
        if (target.type === 'bathroom') {
          if (!target.zoneId) {
            target.size = [target.size[0], draft.van.height, target.size[2]];
          }
          target.position = [
            target.position[0],
            Math.round((target.size[1] / 2) * 10) / 10,
            target.position[2],
          ];
        } else if (target.type === 'overhead-bag') {
          target.size = [
            Math.max(120, target.size[0]),
            Math.max(100, Math.min(zoneH - 200, target.size[1])),
            Math.max(150, target.size[2]),
          ];
          target.rotation = [0, target.rotation[1], 0];
          target.position = [
            target.position[0],
            Math.round((zoneH - target.size[1] / 2) * 10) / 10,
            target.position[2],
          ];
        }

        if (
          patch.name !== undefined ||
          patch.color !== undefined ||
          patch.size !== undefined ||
          patch.profileSection !== undefined ||
          patch.profileSealedFaces !== undefined ||
          patch.angleAluminumConfig !== undefined ||
          patch.bathroomConfig !== undefined
        ) {
          syncKeyAttributesToLinkedPartner(draft, id);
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

        // Sync any embedded slide-rails and between-panel drawers whose host panel was modified/moved/rotated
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
          } else if (p.type === 'socket-86' && p.socket86Config) {
            const host = partsById.get(p.socket86Config.hostPanelId);
            if (host) {
              const solved = computeMountedSocket86Pose(host, p.socket86Config);
              p.socket86Config = solved.config;
              p.position = solved.position;
              p.rotation = solved.rotation;
              p.size = solved.size;
            }
          } else if (p.type === 'sink' && p.sinkConfig) {
            const host = partsById.get(p.sinkConfig.hostPanelId);
            if (host) {
              const solved = computeMountedSinkPose(host, p.sinkConfig);
              p.sinkConfig = solved.config;
              p.position = solved.position;
              p.rotation = solved.rotation;
              p.size = solved.size;
            }
          } else if (p.type === 'drawer' && p.drawerConfig) {
            const panelA = partsById.get(p.drawerConfig.panelAId);
            const panelB = partsById.get(p.drawerConfig.panelBId);
            if (panelA && panelB) {
              const solved = computeDrawerBetweenPanels(
                panelA,
                panelB,
                p.drawerConfig
              );
              p.drawerConfig = solved.config;
              p.position = solved.position;
              p.rotation = solved.rotation;
              p.size = solved.size;
            }
          } else if (p.type === 'cabinet-door' && p.cabinetDoorConfig) {
            if (p.cabinetDoorConfig.mountMode === 'panel') {
              const host = partsById.get(p.cabinetDoorConfig.panelAId);
              if (host) {
                const solved = computeCabinetDoorOnPanel(
                  host,
                  p.cabinetDoorConfig
                );
                p.cabinetDoorConfig = solved.config;
                p.position = solved.position;
                p.rotation = solved.rotation;
                p.size = solved.size;
              }
            } else {
              const panelA = partsById.get(p.cabinetDoorConfig.panelAId);
              const panelB = partsById.get(p.cabinetDoorConfig.panelBId);
              if (panelA && panelB) {
                const solved = computeCabinetDoorBetweenPanels(
                  panelA,
                  panelB,
                  p.cabinetDoorConfig
                );
                p.cabinetDoorConfig = solved.config;
                p.position = solved.position;
                p.rotation = solved.rotation;
                p.size = solved.size;
              }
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
        syncKeyAttributesToLinkedPartner(draft, id);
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
        zoneId: host.zoneId ?? null,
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
        const nextCfg: SlideRailConfig = {
          ...target.slideRailConfig,
          ...patch,
        };
        const host = draft.parts.find(
          (p) => p.id === target.slideRailConfig!.hostPanelId
        );
        if (host) {
          const solved = computeEmbeddedSlideRailPose(host, nextCfg);
          target.slideRailConfig = solved.config;
          target.position = solved.position;
          target.rotation = solved.rotation;
          target.size = solved.size;
        } else {
          target.slideRailConfig = nextCfg;
          const [uAxis, vAxis] = getPanelPlanarAxes(nextCfg.thicknessAxis);
          const runAxis = nextCfg.runAxisIndex === 0 ? uAxis : vAxis;
          const crossAxis = nextCfg.runAxisIndex === 0 ? vAxis : uAxis;
          const nextSize: Vec3 = [...target.size] as Vec3;
          nextSize[runAxis] = Math.max(40, nextCfg.length);
          nextSize[crossAxis] = Math.max(12, nextCfg.width);
          target.size = nextSize;
        }
        syncKeyAttributesToLinkedPartner(draft, id);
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

    addDrawerBetween: (panelAId, panelBId) => {
      const parts = get().project.parts;
      const panelA = parts.find((p) => p.id === panelAId);
      const panelB = parts.find((p) => p.id === panelBId);
      if (!panelA || !panelB) {
        get().showToast('抽屉只能安装在两块「板材」或两根「横向平行铝型材」中间', 'warn');
        return null;
      }
      const bothPanels = panelA.type === 'panel' && panelB.type === 'panel';
      const bothProfiles =
        panelA.type === 'profile' && panelB.type === 'profile';
      if (!bothPanels && !bothProfiles) {
        get().showToast(
          '抽屉只能安装在两块「板材」或两根「横向平行铝型材」中间',
          'warn'
        );
        return null;
      }
      if (panelA.id === panelB.id) {
        get().showToast('请选择两个不同的支撑构件', 'warn');
        return null;
      }
      if ((panelA.zoneId ?? null) !== (panelB.zoneId ?? null)) {
        get().showToast('抽屉两侧支撑构件必须位于同一区域', 'warn');
        return null;
      }
      if (bothProfiles && !areProfilesHorizontalParallel(panelA, panelB)) {
        get().showToast('铝型材安装抽屉仅支持两根横向平行的铝型材', 'warn');
        return null;
      }

      const initCfg: DrawerConfig = {
        panelAId: panelA.id,
        panelBId: panelB.id,
        hasWalls: true,
        height: 160,
        depth: 450,
        pullSign: 1,
        offsetPull: 0,
        offsetVertical: 0,
        pullTravel: 360,
      };
      const probe = computeDrawerBetweenPanels(panelA, panelB, {
        ...initCfg,
        depth: bothPanels ? 10000 : 450,
      });
      if (probe.innerGap < 40) {
        get().showToast('两侧内侧间距不足（需 ≥ 40 mm）', 'warn');
        return null;
      }
      if (bothPanels) {
        initCfg.depth = probe.config.depth;
        initCfg.pullTravel = Math.round(probe.config.depth * 0.8);
      }

      const solved = computeDrawerBetweenPanels(panelA, panelB, initCfg);
      const id = uid('drawer');
      const count =
        parts.filter((p) => p.type === 'drawer').length + 1;

      const drawerPart: Part = {
        id,
        name: `抽屉 #${count}`,
        type: 'drawer',
        drawerConfig: solved.config,
        size: solved.size,
        position: solved.position,
        rotation: solved.rotation,
        color: '#d6a976',
        groupId: panelA.groupId ?? null,
        zoneId: panelA.zoneId ?? null,
        visible: true,
      };

      pushAndMutate((draft) => {
        draft.parts.push(drawerPart);
      });

      set({
        selectedPartId: id,
        selectedHingeId: null,
        pendingFirstPartId: null,
        activeTool: 'select',
      });
      get().showToast(
        `已在「${panelA.name}」与「${panelB.name}」之间安装「${drawerPart.name}」`,
        'success'
      );
      return id;
    },

    updateDrawerConfig: (id, patch, pushHistory = true) => {
      const apply = (draft: ProjectData) => {
        const target = draft.parts.find((p) => p.id === id);
        if (!target || target.type !== 'drawer' || !target.drawerConfig) {
          return;
        }
        const nextCfg: DrawerConfig = {
          ...target.drawerConfig,
          ...patch,
        };
        const panelA = draft.parts.find(
          (p) => p.id === target.drawerConfig!.panelAId
        );
        const panelB = draft.parts.find(
          (p) => p.id === target.drawerConfig!.panelBId
        );
        if (panelA && panelB) {
          const solved = computeDrawerBetweenPanels(panelA, panelB, nextCfg);
          target.drawerConfig = solved.config;
          target.position = solved.position;
          target.rotation = solved.rotation;
          target.size = solved.size;
        } else {
          target.drawerConfig = nextCfg;
          target.size = [
            target.size[0],
            Math.max(40, nextCfg.height),
            Math.max(80, nextCfg.depth),
          ];
        }
        syncKeyAttributesToLinkedPartner(draft, id);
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

    setDrawerPull: (drawerId, pullMm) => {
      const drawer = get().project.parts.find((p) => p.id === drawerId);
      const maxTravel = drawer?.drawerConfig?.pullTravel ?? 400;
      const clamped = clamp(Math.round(pullMm * 10) / 10, 0, maxTravel);
      set((s) => ({
        drawerPulls: { ...s.drawerPulls, [drawerId]: clamped },
      }));
    },

    addCabinetDoorBetween: (panelAId, panelBId) => {
      const parts = get().project.parts;
      const panelA = parts.find((p) => p.id === panelAId);
      const panelB = parts.find((p) => p.id === panelBId);
      if (!panelA || !panelB || panelA.type !== 'panel' || panelB.type !== 'panel') {
        get().showToast('柜门只能安装在两块「板材」中间', 'warn');
        return null;
      }
      if (panelA.id === panelB.id) {
        get().showToast('请选择两块不同的板材', 'warn');
        return null;
      }
      if ((panelA.zoneId ?? null) !== (panelB.zoneId ?? null)) {
        get().showToast('柜门两侧板材必须位于同一区域', 'warn');
        return null;
      }

      const initCfg: CabinetDoorConfig = {
        panelAId: panelA.id,
        panelBId: panelB.id,
        hingeSide: 'left',
        height: 10000,
        thickness: 18,
        faceSign: 1,
        offsetVertical: 0,
        offsetDepth: 0,
        maxOpenAngle: 110,
      };
      const solved = computeCabinetDoorBetweenPanels(panelA, panelB, initCfg);
      if (solved.innerGap < 40) {
        get().showToast('两块板材内侧间距不足（需 ≥ 40 mm）', 'warn');
        return null;
      }

      const id = uid('door');
      const count =
        parts.filter((p) => p.type === 'cabinet-door').length + 1;

      const doorPart: Part = {
        id,
        name: `柜门 #${count}`,
        type: 'cabinet-door',
        cabinetDoorConfig: solved.config,
        size: solved.size,
        position: solved.position,
        rotation: solved.rotation,
        color: '#d6a976',
        groupId: panelA.groupId ?? null,
        zoneId: panelA.zoneId ?? null,
        visible: true,
      };

      pushAndMutate((draft) => {
        draft.parts.push(doorPart);
      });

      set({
        selectedPartId: id,
        selectedHingeId: null,
        pendingFirstPartId: null,
        activeTool: 'select',
      });
      get().showToast(
        `已在「${panelA.name}」与「${panelB.name}」之间安装「${doorPart.name}」`,
        'success'
      );
      return id;
    },

    addCabinetDoorOnPanel: (hostPanelId) => {
      const parts = get().project.parts;
      const host = parts.find((p) => p.id === hostPanelId);
      if (!host || host.type !== 'panel') {
        get().showToast('柜门只能安装在「板材」上，请点击板材', 'warn');
        return null;
      }

      const axes = getCabinetDoorLocalAxes(host, {
        mountMode: 'panel',
        panelAId: host.id,
        panelBId: '',
        hingeSide: 'left',
        height: 200,
        thickness: 18,
        faceSign: 1,
        offsetVertical: 0,
        offsetDepth: 0,
        maxOpenAngle: 110,
      });
      const hostSpanW = host.size[axes.widthAxis];
      const hostSpanH = host.size[axes.heightAxis];
      const hostThick = host.size[axes.depthAxis];

      if (hostSpanW < 60 || hostSpanH < 60) {
        get().showToast('面板尺寸过小（需 ≥ 60 × 60 mm），无法开孔安装柜门', 'warn');
        return null;
      }

      const horizontal = isHorizontalPanel(host);
      let defaultFaceSign: 1 | -1 = 1;
      if (horizontal) {
        const rotMat = new THREE.Matrix4().extractRotation(
          getPartDesignMatrixMm(host)
        );
        const normal = new THREE.Vector3()
          .setComponent(axes.depthAxis, 1)
          .applyMatrix4(rotMat)
          .normalize();
        defaultFaceSign = normal.y >= 0 ? 1 : -1;
      }

      const defaultWidth = Math.round(
        clamp(hostSpanW * 0.5, 40, Math.max(40, hostSpanW - 40))
      );
      const defaultHeight = Math.round(
        clamp(hostSpanH * 0.5, 40, Math.max(40, hostSpanH - 40))
      );
      const defaultThickness = Math.round(clamp(hostThick, 8, 40));

      const initCfg: CabinetDoorConfig = {
        mountMode: 'panel',
        panelAId: host.id,
        panelBId: '',
        hingeSide: horizontal ? 'top' : 'left',
        width: defaultWidth,
        height: defaultHeight,
        thickness: defaultThickness,
        faceSign: defaultFaceSign,
        offsetVertical: 0,
        offsetDepth: 0,
        offsetU: 0,
        offsetV: 0,
        maxOpenAngle: 110,
      };
      const solved = computeCabinetDoorOnPanel(host, initCfg);

      const id = uid('door');
      const count =
        parts.filter((p) => p.type === 'cabinet-door').length + 1;

      const doorPart: Part = {
        id,
        name: `柜门 #${count}`,
        type: 'cabinet-door',
        cabinetDoorConfig: solved.config,
        size: solved.size,
        position: solved.position,
        rotation: solved.rotation,
        color: '#d6a976',
        groupId: host.groupId ?? null,
        zoneId: host.zoneId ?? null,
        visible: true,
      };

      pushAndMutate((draft) => {
        draft.parts.push(doorPart);
      });

      set({
        selectedPartId: id,
        selectedHingeId: null,
        pendingFirstPartId: null,
        activeTool: 'select',
      });
      get().showToast(
        `已在「${host.name}」开孔安装「${doorPart.name}」`,
        'success'
      );
      return id;
    },

    updateCabinetDoorConfig: (id, patch, pushHistory = true) => {
      const apply = (draft: ProjectData) => {
        const target = draft.parts.find((p) => p.id === id);
        if (
          !target ||
          target.type !== 'cabinet-door' ||
          !target.cabinetDoorConfig
        ) {
          return;
        }
        const nextCfg: CabinetDoorConfig = {
          ...target.cabinetDoorConfig,
          ...patch,
        };
        if (nextCfg.mountMode === 'panel') {
          const host = draft.parts.find((p) => p.id === nextCfg.panelAId);
          if (host) {
            const solved = computeCabinetDoorOnPanel(host, nextCfg);
            target.cabinetDoorConfig = solved.config;
            target.position = solved.position;
            target.rotation = solved.rotation;
            target.size = solved.size;
          } else {
            target.cabinetDoorConfig = nextCfg;
            target.size = [
              Math.max(40, nextCfg.width ?? target.size[0]),
              Math.max(40, nextCfg.height),
              Math.max(8, nextCfg.thickness),
            ];
          }
        } else {
          const panelA = draft.parts.find((p) => p.id === nextCfg.panelAId);
          const panelB = draft.parts.find((p) => p.id === nextCfg.panelBId);
          if (panelA && panelB) {
            const solved = computeCabinetDoorBetweenPanels(panelA, panelB, nextCfg);
            target.cabinetDoorConfig = solved.config;
            target.position = solved.position;
            target.rotation = solved.rotation;
            target.size = solved.size;
          } else {
            target.cabinetDoorConfig = nextCfg;
            target.size = [
              Math.max(40, nextCfg.width ?? target.size[0]),
              Math.max(40, nextCfg.height),
              Math.max(8, nextCfg.thickness),
            ];
          }
        }
        syncKeyAttributesToLinkedPartner(draft, id);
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

    setCabinetDoorAngle: (doorId, angleDeg) => {
      const door = get().project.parts.find((p) => p.id === doorId);
      const maxOpen = door?.cabinetDoorConfig?.maxOpenAngle ?? 110;
      const clamped = clamp(Math.round(angleDeg * 10) / 10, 0, maxOpen);
      set((s) => ({
        cabinetDoorAngles: { ...s.cabinetDoorAngles, [doorId]: clamped },
      }));
    },

    addSocket86OnPanel: (hostPanelId) => {
      const host = get().project.parts.find((p) => p.id === hostPanelId);
      if (!host || host.type !== 'panel') {
        get().showToast('插座只能安装在「板材」上，请点击一块板材', 'warn');
        return null;
      }

      const thicknessAxis = detectPanelThicknessAxis(host);
      const initCfg: Socket86Config = {
        hostPanelId: host.id,
        thicknessAxis,
        faceSign: 1,
        gbCount: 2,
        dcCount: 1,
        offsetU: 0,
        offsetV: 0,
      };
      const solved = computeMountedSocket86Pose(host, initCfg);
      const id = uid('sock86');
      const count =
        get().project.parts.filter((p) => p.type === 'socket-86').length + 1;

      const socketPart: Part = {
        id,
        name: `组合插座 #${count}`,
        type: 'socket-86',
        socket86Config: solved.config,
        size: solved.size,
        position: solved.position,
        rotation: solved.rotation,
        color: '#22262c',
        groupId: host.groupId ?? null,
        zoneId: host.zoneId ?? null,
        visible: true,
      };

      pushAndMutate((draft) => {
        draft.parts.push(socketPart);
      });

      set({ selectedPartId: id, selectedHingeId: null, activeTool: 'select' });
      get().showToast(
        `已将「${socketPart.name}」安装至「${host.name}」`,
        'success'
      );
      return id;
    },

    addSocket86OnVanWall: (side) => {
      const van = get().project.van;
      const initCfg: Socket86Config = {
        hostKind: side,
        hostPanelId: '',
        thicknessAxis: 0,
        faceSign: side === 'van-left' ? 1 : -1,
        gbCount: 2,
        dcCount: 1,
        offsetU: 0,
        offsetV: 0,
      };
      const solved = computeMountedSocket86OnVanWall(van, initCfg);
      const id = uid('sock86');
      const count =
        get().project.parts.filter((p) => p.type === 'socket-86').length + 1;

      const socketPart: Part = {
        id,
        name: `组合插座 #${count}`,
        type: 'socket-86',
        socket86Config: solved.config,
        size: solved.size,
        position: solved.position,
        rotation: solved.rotation,
        color: '#22262c',
        groupId: null,
        visible: true,
      };

      pushAndMutate((draft) => {
        draft.parts.push(socketPart);
      });

      set({ selectedPartId: id, selectedHingeId: null, activeTool: 'select' });
      const wallLabel = side === 'van-left' ? '左侧车壁' : '右侧车壁';
      get().showToast(`已将「${socketPart.name}」安装至车厢${wallLabel}`, 'success');
      return id;
    },

    updateSocket86Config: (id, patch, pushHistory = true) => {
      const apply = (draft: ProjectData) => {
        const target = draft.parts.find((p) => p.id === id);
        if (!target || target.type !== 'socket-86' || !target.socket86Config) {
          return;
        }
        const nextCfg: Socket86Config = {
          ...target.socket86Config,
          ...patch,
        };
        if (
          nextCfg.hostKind === 'van-left' ||
          nextCfg.hostKind === 'van-right'
        ) {
          const solved = computeMountedSocket86OnVanWall(draft.van, nextCfg);
          target.socket86Config = solved.config;
          target.position = solved.position;
          target.rotation = solved.rotation;
          target.size = solved.size;
          syncKeyAttributesToLinkedPartner(draft, id);
          return;
        }
        const host = draft.parts.find(
          (p) => p.id === target.socket86Config!.hostPanelId
        );
        if (host) {
          const solved = computeMountedSocket86Pose(host, nextCfg);
          target.socket86Config = solved.config;
          target.position = solved.position;
          target.rotation = solved.rotation;
          target.size = solved.size;
        } else {
          const spec = getSocketPanelSpec(nextCfg);
          target.socket86Config = {
            ...nextCfg,
            gbCount: spec.gbCount,
            dcCount: spec.dcCount,
          };
          const [uAxis, vAxis] = getPanelPlanarAxes(nextCfg.thicknessAxis);
          const nextSize: Vec3 = [...target.size] as Vec3;
          nextSize[uAxis] = spec.panelLength;
          nextSize[vAxis] = spec.panelHeight;
          nextSize[nextCfg.thicknessAxis] = spec.panelThick;
          target.size = nextSize;
        }
        syncKeyAttributesToLinkedPartner(draft, id);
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

    addSinkOnPanel: (hostPanelId) => {
      const host = get().project.parts.find((p) => p.id === hostPanelId);
      if (!host || !isHorizontalPanel(host)) {
        get().showToast(
          '水槽必须安装在「水平面板」上（例如台面或底板）',
          'warn'
        );
        return null;
      }

      const thicknessAxis = detectPanelThicknessAxis(host);
      const initCfg: SinkConfig = {
        hostPanelId: host.id,
        thicknessAxis,
        outerWidth: 420,
        outerLength: 360,
        cutoutWidth: 380,
        cutoutLength: 320,
        height: 180,
        faucetSide: 'top',
        showFaucet: true,
        offsetU: 0,
        offsetV: 0,
      };
      const solved = computeMountedSinkPose(host, initCfg);
      const id = uid('sink');
      const count = get().project.parts.filter((p) => p.type === 'sink').length + 1;

      const sinkPart: Part = {
        id,
        name: `水槽 #${count}`,
        type: 'sink',
        sinkConfig: solved.config,
        size: solved.size,
        position: solved.position,
        rotation: solved.rotation,
        color: '#cbd5e1',
        groupId: host.groupId ?? null,
        zoneId: host.zoneId ?? null,
        visible: true,
      };

      pushAndMutate((draft) => {
        draft.parts.push(sinkPart);
      });

      set({ selectedPartId: id, selectedHingeId: null, activeTool: 'select' });
      get().showToast(
        `已在「${host.name}」上开孔安装「${sinkPart.name}」`,
        'success'
      );
      return id;
    },

    updateSinkConfig: (id, patch, pushHistory = true) => {
      const apply = (draft: ProjectData) => {
        const target = draft.parts.find((p) => p.id === id);
        if (!target || target.type !== 'sink' || !target.sinkConfig) return;
        const nextCfg: SinkConfig = {
          ...target.sinkConfig,
          ...patch,
        };
        const host = draft.parts.find(
          (p) => p.id === target.sinkConfig!.hostPanelId
        );
        if (host) {
          const solved = computeMountedSinkPose(host, nextCfg);
          target.sinkConfig = solved.config;
          target.position = solved.position;
          target.rotation = solved.rotation;
          target.size = solved.size;
        } else {
          target.sinkConfig = nextCfg;
          const [uAxis, vAxis] = getPanelPlanarAxes(nextCfg.thicknessAxis);
          const nextSize: Vec3 = [...target.size] as Vec3;
          nextSize[uAxis] = Math.max(120, nextCfg.outerWidth);
          nextSize[vAxis] = Math.max(120, nextCfg.outerLength);
          nextSize[nextCfg.thicknessAxis] = Math.max(60, nextCfg.height);
          target.size = nextSize;
        }
        syncKeyAttributesToLinkedPartner(draft, id);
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
      const curZoneId = get().activeZoneId;
      const count =
        (get().project.groups ?? []).filter(
          (g) => (g.zoneId ?? null) === curZoneId
        ).length + 1;
      const grpName = name?.trim() || `分组 #${count}`;
      pushAndMutate((draft) => {
        if (!draft.groups) draft.groups = [];
        const newGrp: PartGroup = {
          id,
          name: grpName,
          collapsed: false,
          zoneId: curZoneId,
        };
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

    duplicateGroup: (groupId) => {
      const curProject = get().project;
      const srcGroup = (curProject.groups ?? []).find((g) => g.id === groupId);
      if (!srcGroup) return null;

      const newGroupId = uid('grp');
      const newPartIds: string[] = [];

      pushAndMutate((draft) => {
        if (!draft.groups) draft.groups = [];
        const srcIdx = draft.groups.findIndex((g) => g.id === groupId);
        const newGrp: PartGroup = {
          id: newGroupId,
          name: `${srcGroup.name} 副本`,
          collapsed: false,
          zoneId: srcGroup.zoneId ?? null,
        };
        if (srcIdx >= 0) {
          draft.groups.splice(srcIdx + 1, 0, newGrp);
        } else {
          draft.groups.push(newGrp);
        }

        const members = draft.parts.filter((p) => p.groupId === groupId);
        const idMap = new Map<string, string>();
        for (const m of members) {
          idMap.set(m.id, uid(m.type));
        }

        const clonedParts: Part[] = members.map((m) => {
          const newId = idMap.get(m.id)!;
          newPartIds.push(newId);
          const copy: Part = JSON.parse(JSON.stringify(m));
          copy.id = newId;
          copy.groupId = newGroupId;

          if (copy.slideRailConfig && idMap.has(copy.slideRailConfig.hostPanelId)) {
            copy.slideRailConfig.hostPanelId = idMap.get(
              copy.slideRailConfig.hostPanelId
            )!;
          }
          if (copy.socket86Config && idMap.has(copy.socket86Config.hostPanelId)) {
            copy.socket86Config.hostPanelId = idMap.get(
              copy.socket86Config.hostPanelId
            )!;
          }
          if (copy.sinkConfig && idMap.has(copy.sinkConfig.hostPanelId)) {
            copy.sinkConfig.hostPanelId = idMap.get(copy.sinkConfig.hostPanelId)!;
          }
          if (copy.drawerConfig) {
            if (idMap.has(copy.drawerConfig.panelAId)) {
              copy.drawerConfig.panelAId = idMap.get(copy.drawerConfig.panelAId)!;
            }
            if (idMap.has(copy.drawerConfig.panelBId)) {
              copy.drawerConfig.panelBId = idMap.get(copy.drawerConfig.panelBId)!;
            }
          }
          if (copy.cabinetDoorConfig) {
            if (idMap.has(copy.cabinetDoorConfig.panelAId)) {
              copy.cabinetDoorConfig.panelAId = idMap.get(
                copy.cabinetDoorConfig.panelAId
              )!;
            }
            if (idMap.has(copy.cabinetDoorConfig.panelBId)) {
              copy.cabinetDoorConfig.panelBId = idMap.get(
                copy.cabinetDoorConfig.panelBId
              )!;
            }
          }
          return copy;
        });

        draft.parts.push(...clonedParts);

        // Clone internal hinges between copied parts
        const clonedHinges: Hinge90[] = [];
        for (const h of draft.hinges) {
          if (idMap.has(h.partAId) && idMap.has(h.partBId)) {
            const copyH: Hinge90 = JSON.parse(JSON.stringify(h));
            copyH.id = uid('hinge');
            copyH.partAId = idMap.get(h.partAId)!;
            copyH.partBId = idMap.get(h.partBId)!;
            clonedHinges.push(copyH);
          }
        }
        if (clonedHinges.length > 0) {
          draft.hinges.push(...clonedHinges);
        }

        // Clone profile pivots belonging to copied parts
        if (draft.profilePivots && draft.profilePivots.length > 0) {
          const clonedPivots: ProfilePivot[] = [];
          for (const pv of draft.profilePivots) {
            if (idMap.has(pv.partId)) {
              const copyPv: ProfilePivot = JSON.parse(JSON.stringify(pv));
              copyPv.id = uid('pivot');
              copyPv.partId = idMap.get(pv.partId)!;
              clonedPivots.push(copyPv);
            }
          }
          if (clonedPivots.length > 0) {
            draft.profilePivots.push(...clonedPivots);
          }
        }

        // Clone internal fasteners (van fasteners on copied parts, or links between two copied parts)
        const clonedFasteners: FastenerAnnotation[] = [];
        for (const f of draft.fasteners) {
          if (f.kind === 'van' && idMap.has(f.partAId)) {
            clonedFasteners.push({
              ...f,
              id: uid('fast'),
              partAId: idMap.get(f.partAId)!,
            });
          } else if (
            f.kind === 'link' &&
            idMap.has(f.partAId) &&
            f.partBId &&
            idMap.has(f.partBId)
          ) {
            clonedFasteners.push({
              ...f,
              id: uid('fast'),
              partAId: idMap.get(f.partAId)!,
              partBId: idMap.get(f.partBId)!,
            });
          }
        }
        if (clonedFasteners.length > 0) {
          draft.fasteners.push(...clonedFasteners);
        }
      });

      set({
        selectedPartIds: newPartIds,
        selectedPartId: newPartIds[newPartIds.length - 1] ?? null,
        selectedHingeId: null,
        selectedProfilePivotId: null,
        activeTool: 'select',
      });
      get().showToast(
        `已复制分组「${srcGroup.name}」（含 ${newPartIds.length} 个构件）`,
        'success'
      );
      return newGroupId;
    },

    deleteGroup: (groupId, deleteParts = false) => {
      const grpName =
        (get().project.groups ?? []).find((g) => g.id === groupId)?.name ??
        '分组';
      let removedPartCount = 0;

      pushAndMutate((draft) => {
        draft.groups = (draft.groups || []).filter((g) => g.id !== groupId);
        if (!deleteParts) {
          for (const p of draft.parts) {
            if (p.groupId === groupId) p.groupId = null;
          }
          return;
        }

        const removedIds = new Set<string>(
          draft.parts.filter((p) => p.groupId === groupId).map((p) => p.id)
        );
        // Cascade-remove hosted parts whose host panels are being deleted
        for (const p of draft.parts) {
          if (
            p.type === 'slide-rail' &&
            p.slideRailConfig?.hostPanelId &&
            removedIds.has(p.slideRailConfig.hostPanelId)
          ) {
            removedIds.add(p.id);
          } else if (
            p.type === 'socket-86' &&
            p.socket86Config?.hostPanelId &&
            removedIds.has(p.socket86Config.hostPanelId)
          ) {
            removedIds.add(p.id);
          } else if (
            p.type === 'sink' &&
            p.sinkConfig?.hostPanelId &&
            removedIds.has(p.sinkConfig.hostPanelId)
          ) {
            removedIds.add(p.id);
          } else if (
            p.type === 'drawer' &&
            p.drawerConfig &&
            (removedIds.has(p.drawerConfig.panelAId) ||
              removedIds.has(p.drawerConfig.panelBId))
          ) {
            removedIds.add(p.id);
          } else if (
            p.type === 'cabinet-door' &&
            p.cabinetDoorConfig &&
            (removedIds.has(p.cabinetDoorConfig.panelAId) ||
              removedIds.has(p.cabinetDoorConfig.panelBId))
          ) {
            removedIds.add(p.id);
          }
        }

        removedPartCount = draft.parts.filter((p) => removedIds.has(p.id)).length;
        draft.parts = draft.parts.filter((p) => !removedIds.has(p.id));
        draft.hinges = draft.hinges.filter(
          (h) => !removedIds.has(h.partAId) && !removedIds.has(h.partBId)
        );
        if (draft.profilePivots) {
          draft.profilePivots = draft.profilePivots.filter(
            (pv) => !removedIds.has(pv.partId)
          );
        }
        if (draft.annotations) {
          draft.annotations = draft.annotations.filter((a) => {
            if (a.kind !== 'measure') return true;
            if (a.targetA.kind === 'part' && removedIds.has(a.targetA.partId))
              return false;
            if (a.targetB.kind === 'part' && removedIds.has(a.targetB.partId))
              return false;
            return true;
          });
        }
        draft.fasteners = draft.fasteners.filter(
          (f) =>
            !removedIds.has(f.partAId) &&
            !(f.partBId && removedIds.has(f.partBId))
        );
        if (draft.partLinks) {
          draft.partLinks = draft.partLinks.filter(
            (l) =>
              !removedIds.has(l.vanPartId) &&
              !removedIds.has(l.accessoryPartId)
          );
        }
      });

      if (deleteParts) {
        const remainingIds = new Set(get().project.parts.map((p) => p.id));
        const nextSelectedIds = get().selectedPartIds.filter((id) =>
          remainingIds.has(id)
        );
        const curSel = get().selectedPartId;
        const curPivot = get().selectedProfilePivotId;
        set({
          selectedPartIds: nextSelectedIds,
          selectedPartId:
            curSel && remainingIds.has(curSel)
              ? curSel
              : nextSelectedIds[nextSelectedIds.length - 1] ?? null,
          selectedProfilePivotId:
            curPivot &&
            (get().project.profilePivots ?? []).some((pv) => pv.id === curPivot)
              ? curPivot
              : null,
        });
        get().showToast(
          `已删除分组「${grpName}」及组内 ${removedPartCount} 个构件`,
          'info'
        );
      } else {
        get().showToast(`已删除分组「${grpName}」（组内构件已移回未分组）`, 'info');
      }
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
        // Also remove any slide rails or drawers hosted on a deleted panel
        for (const p of draft.parts) {
          if (p.type === 'slide-rail' && p.slideRailConfig?.hostPanelId === id) {
            removedIds.add(p.id);
          } else if (
            p.type === 'socket-86' &&
            p.socket86Config?.hostPanelId === id
          ) {
            removedIds.add(p.id);
          } else if (
            p.type === 'sink' &&
            p.sinkConfig?.hostPanelId === id
          ) {
            removedIds.add(p.id);
          } else if (
            p.type === 'drawer' &&
            p.drawerConfig &&
            (p.drawerConfig.panelAId === id || p.drawerConfig.panelBId === id)
          ) {
            removedIds.add(p.id);
          } else if (
            p.type === 'cabinet-door' &&
            p.cabinetDoorConfig &&
            (p.cabinetDoorConfig.panelAId === id ||
              p.cabinetDoorConfig.panelBId === id)
          ) {
            removedIds.add(p.id);
          }
        }
        draft.parts = draft.parts.filter((p) => !removedIds.has(p.id));
        draft.hinges = draft.hinges.filter(
          (h) => !removedIds.has(h.partAId) && !removedIds.has(h.partBId)
        );
        if (draft.profilePivots) {
          draft.profilePivots = draft.profilePivots.filter(
            (pv) => !removedIds.has(pv.partId)
          );
        }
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
        if (draft.partLinks) {
          draft.partLinks = draft.partLinks.filter(
            (l) =>
              !removedIds.has(l.vanPartId) &&
              !removedIds.has(l.accessoryPartId)
          );
        }
      });
      if (get().selectedPartId === id) {
        set({ selectedPartId: null });
      }
      const curSelectedPivot = get().selectedProfilePivotId;
      if (
        curSelectedPivot &&
        !(get().project.profilePivots ?? []).some((pv) => pv.id === curSelectedPivot)
      ) {
        set({ selectedProfilePivotId: null });
      }
    },

    handlePartClickInDesign: (partId) => {
      const { activeTool, pendingFirstPartId, project, activeZoneId } = get();
      const clicked = project.parts.find((p) => p.id === partId);
      if (!clicked) return;

      const clickedZoneId = clicked.zoneId ?? null;
      const isInactiveZone = clickedZoneId !== activeZoneId;
      if (isInactiveZone) {
        // Inactive accessory zones cannot be operated on (only double-click switches zone).
        // Inactive van cabin parts can still be selected in read-only mode to quick-create into the active accessory zone.
        if (clickedZoneId === null && activeZoneId !== null) {
          set({
            selectedPartId: partId,
            selectedPartIds: [partId],
            selectedHingeId: null,
            selectedProfilePivotId: null,
          });
        }
        return;
      }

      if (activeTool === 'select') {
        set({
          selectedPartId: partId,
          selectedPartIds: [partId],
          selectedHingeId: null,
          selectedProfilePivotId: null,
        });
        return;
      }

      if (activeTool === 'add-profile-pivot') {
        get().addProfilePivot(partId);
        return;
      }

      if (activeTool === 'measure') {
        return;
      }

      if (activeTool === 'add-slide-rail') {
        get().addSlideRailOnPanel(partId);
        return;
      }

      if (activeTool === 'add-socket-86') {
        get().addSocket86OnPanel(partId);
        return;
      }

      if (activeTool === 'add-sink') {
        get().addSinkOnPanel(partId);
        return;
      }

      if (activeTool === 'add-drawer') {
        if (clicked.type !== 'panel' && clicked.type !== 'profile') {
          get().showToast(
            '抽屉只能安装在两块「板材」或两根「横向平行铝型材」中间',
            'warn'
          );
          return;
        }
        if (!pendingFirstPartId) {
          set({ pendingFirstPartId: partId, selectedPartId: partId });
          get().showToast(
            `已选第一个支撑件「${clicked.name}」，请点击第二个同类型支撑件`,
            'info'
          );
        } else if (pendingFirstPartId === partId) {
          get().showToast('请选择另一个不同的构件', 'warn');
        } else {
          const first = get().project.parts.find(
            (p) => p.id === pendingFirstPartId
          );
          if (first && first.type !== clicked.type) {
            get().showToast(
              '抽屉两端需同为「板材」或同为「横向平行铝型材」',
              'warn'
            );
            return;
          }
          get().addDrawerBetween(pendingFirstPartId, partId);
        }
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

      if (activeTool === 'add-cabinet-door') {
        if (clicked.type !== 'panel') {
          get().showToast('柜门只能安装在「板材」上或两块板材中间，请点击板材', 'warn');
          return;
        }
        if (!pendingFirstPartId) {
          set({ pendingFirstPartId: partId, selectedPartId: partId });
          get().showToast(
            `已选「${clicked.name}」：点另一块板材=装在两板之间；再点该板材=直接开孔安装`,
            'info'
          );
        } else if (pendingFirstPartId === partId) {
          get().addCabinetDoorOnPanel(partId);
        } else {
          get().addCabinetDoorBetween(pendingFirstPartId, partId);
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

      if (activeTool === 'add-hinge-180') {
        if (clicked.type !== 'profile') {
          get().showToast('180° 旋转连接件仅支持连接「铝型材」', 'warn');
          return;
        }
        if (!pendingFirstPartId) {
          set({ pendingFirstPartId: partId, selectedPartId: partId });
          get().showToast(
            `已选铝型材 A「${clicked.name}」，请点击与其并行的铝型材 B`,
            'info'
          );
        } else if (pendingFirstPartId === partId) {
          get().showToast('请选择另一根并行铝型材', 'warn');
        } else {
          const ok = get().addHinge180Between(pendingFirstPartId, partId);
          if (ok) {
            set({ pendingFirstPartId: null, activeTool: 'select' });
          }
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
        hingeKind: '90',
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
      set({
        selectedHingeId: id,
        selectedPartId: null,
        selectedProfilePivotId: null,
      });
      const modeLabel =
        alignmentMode === 'parallel-end'
          ? '平行连接（默认 0°）'
          : '垂直接触边连接（默认 90°）';
      get().showToast(
        `已在「${partA.name}」与「${partB.name}」间创建 ${hinge.name}（${modeLabel}）`,
        'success'
      );
    },

    addHinge180Between: (partAId, partBId) => {
      const parts = get().project.parts;
      const partA = parts.find((p) => p.id === partAId);
      const partB = parts.find((p) => p.id === partBId);
      if (
        !partA ||
        !partB ||
        partA.type !== 'profile' ||
        partB.type !== 'profile'
      ) {
        get().showToast('仅支持在两根并行铝型材之间添加 180° 旋转连接件', 'warn');
        return false;
      }
      const aligned = computeHinge180ParallelAlignment(partA, partB, 1);
      if (!aligned) {
        get().showToast(
          '180° 旋转连接件仅能使用在两根「并行」的铝型材上',
          'warn'
        );
        return false;
      }
      const id = uid('hinge180');
      const count =
        get().project.hinges.filter((h) => h.maxAngle === 180).length + 1;
      const hinge: Hinge90 = {
        id,
        name: `180° 旋转连接件 #${count}`,
        hingeKind: '180',
        partAId,
        partBId,
        rotatingPart: 'B',
        pivotLocalA: aligned.pivotLocalA,
        axis: aligned.axis,
        direction: aligned.direction,
        axisLocalA: aligned.axisLocalA,
        edgeSide: aligned.edgeSide,
        minAngle: 0,
        maxAngle: 180,
        designAngle: 0,
      };
      pushAndMutate((draft) => {
        draft.hinges.push(hinge);
      });
      set({
        selectedHingeId: id,
        selectedPartId: null,
        selectedProfilePivotId: null,
      });
      get().showToast(
        `已在「${partA.name}」与「${partB.name}」间创建 ${hinge.name}（${aligned.edgeLabels.pos}，可在右侧切换另一条连接边）`,
        'success'
      );
      return true;
    },

    setHinge180EdgeSide: (hingeId, edgeSide) => {
      const curHinge = get().project.hinges.find((x) => x.id === hingeId);
      if (!curHinge || curHinge.maxAngle !== 180) return;
      if ((curHinge.edgeSide ?? 1) === edgeSide) return;

      // Return to 0° first if currently rotated in design mode so switching edges stays exact
      if (Math.abs(curHinge.designAngle) > 1e-4) {
        get().setDesignHingeAngle(hingeId, 0, false);
      }

      designHingeBase = null;
      const parts = get().project.parts;
      const partA = parts.find((p) => p.id === curHinge.partAId);
      const partB = parts.find((p) => p.id === curHinge.partBId);
      if (!partA || !partB) return;

      const aligned = computeHinge180ParallelAlignment(partA, partB, edgeSide);
      if (!aligned) {
        get().showToast('两根铝型材当前不并行，无法切换连接边', 'warn');
        return;
      }

      pushAndMutate((draft) => {
        const h = draft.hinges.find((x) => x.id === hingeId);
        if (!h) return;
        h.edgeSide = aligned.edgeSide;
        h.pivotLocalA = aligned.pivotLocalA;
        h.axis = aligned.axis;
        h.direction = aligned.direction;
        h.axisLocalA = aligned.axisLocalA;
        h.designAngle = 0;
      });
    },

    updateHinge: (id, patch) => {
      pushAndMutate((draft) => {
        const h = draft.hinges.find((x) => x.id === id);
        if (!h) return;
        Object.assign(h, patch);
        const is180 = h.hingeKind === '180' || h.maxAngle === 180;
        const maxAngle: 90 | 180 = is180 ? 180 : 90;
        h.hingeKind = is180 ? '180' : '90';
        h.rotatingPart = h.rotatingPart === 'A' ? 'A' : 'B';
        h.direction = h.direction === -1 ? -1 : 1;
        h.minAngle = 0;
        h.maxAngle = maxAngle;
        h.designAngle = clamp(h.designAngle, 0, maxAngle);
      });
    },

    setDesignHingeAngle: (hingeId, angle, pushHistory = true) => {
      const curProject = get().project;
      const curHinge = curProject.hinges.find((x) => x.id === hingeId);
      if (!curHinge) return;
      const maxAngle = curHinge.maxAngle === 180 ? 180 : 90;
      const clamped = clamp(Math.round(angle * 10) / 10, 0, maxAngle);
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

    addProfilePivot: (partId) => {
      const part = get().project.parts.find((p) => p.id === partId);
      if (!part || part.type !== 'profile') {
        get().showToast('截面旋转加工件仅支持添加到「铝型材」', 'warn');
        return;
      }
      const existing = (get().project.profilePivots ?? []).find(
        (pv) => pv.partId === partId
      );
      if (existing) {
        set({
          selectedProfilePivotId: existing.id,
          selectedPartId: null,
          selectedHingeId: null,
          activeTool: 'select',
        });
        get().showToast(
          `「${part.name}」已存在截面旋转加工件，已为您选中`,
          'info'
        );
        return;
      }

      const id = uid('pivot');
      const count = (get().project.profilePivots ?? []).length + 1;
      const pivot: ProfilePivot = {
        id,
        name: `截面旋转加工件 #${count}`,
        partId,
        anchor: 'center',
        designAngle: 0,
      };
      pushAndMutate((draft) => {
        if (!draft.profilePivots) draft.profilePivots = [];
        draft.profilePivots.push(pivot);
      });
      set({
        selectedProfilePivotId: id,
        selectedPartId: null,
        selectedHingeId: null,
        activeTool: 'select',
      });
      get().showToast(
        `已为「${part.name}」添加 ${pivot.name}，可在右侧选择截面角/中心并调节角度`,
        'success'
      );
    },

    updateProfilePivot: (id, patch) => {
      if (patch.anchor !== undefined) {
        designPivotBase = null;
      }
      pushAndMutate((draft) => {
        const pv = (draft.profilePivots ?? []).find((x) => x.id === id);
        if (!pv) return;
        if (patch.name !== undefined) pv.name = patch.name;
        if (patch.anchor !== undefined) pv.anchor = patch.anchor;
        if (patch.designAngle !== undefined) {
          pv.designAngle = clamp(patch.designAngle, -180, 180);
        }
      });
    },

    setDesignProfilePivotAngle: (pivotId, angle, pushHistory = true) => {
      const clamped = clamp(Math.round(angle * 10) / 10, -180, 180);
      const curProject = get().project;
      const curPivot = (curProject.profilePivots ?? []).find(
        (x) => x.id === pivotId
      );
      if (!curPivot) return;
      const deltaAngle = clamped - curPivot.designAngle;
      if (Math.abs(deltaAngle) < 1e-6) return;

      if (
        !designPivotBase ||
        designPivotBase.pivotId !== pivotId ||
        designPivotBase.projectRef !== curProject
      ) {
        const targetPart = curProject.parts.find(
          (p) => p.id === curPivot.partId
        );
        if (!targetPart) return;

        const curGraph = buildKinematicGraph(
          curProject.parts,
          curProject.hinges,
          curProject.fasteners
        );
        const startGid = curGraph.partToGroupId.get(curPivot.partId);
        if (!startGid) return;
        const startGroup = curGraph.groupsById.get(startGid);
        if (!startGroup || startGroup.isFixedToVan) {
          get().showToast(
            '该铝型材所在组件已被固定到车体，无法调整旋转角度',
            'warn'
          );
          return;
        }

        // Collect this rigid group + all downstream hinged groups
        const affectedGroups = new Set<string>([startGid]);
        const queue = [startGid];
        while (queue.length > 0) {
          const gId = queue.shift()!;
          for (const g of curGraph.groupsById.values()) {
            if (g.parentGroupId === gId && !affectedGroups.has(g.id)) {
              affectedGroups.add(g.id);
              queue.push(g.id);
            }
          }
        }

        const rotatedPartIds = new Set<string>();
        for (const gid of affectedGroups) {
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

        const downstreamHinges = new Map<
          string,
          { axis: AxisKey; direction: 1 | -1 }
        >();
        for (const dh of curProject.hinges) {
          if (
            rotatedPartIds.has(dh.partAId) &&
            rotatedPartIds.has(dh.partBId)
          ) {
            downstreamHinges.set(dh.id, {
              axis: dh.axis,
              direction: dh.direction ?? 1,
            });
          }
        }

        const { pivotWorldMm, axisWorld } = getProfilePivotWorldPoseMm(
          curPivot,
          targetPart
        );

        designPivotBase = {
          pivotId,
          projectRef: curProject,
          baseAngle: curPivot.designAngle,
          pivotDesignMm: pivotWorldMm.clone(),
          axisDesign: axisWorld.clone(),
          partPoses,
          downstreamHinges,
        };
      }

      const base = designPivotBase;

      const applyRotation = (draft: ProjectData) => {
        const pv = (draft.profilePivots ?? []).find((x) => x.id === pivotId);
        if (!pv) return;

        const totalDeltaRad = degToRad(clamped - base.baseAngle);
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

        pv.designAngle = clamped;
      };

      const next = cloneProject(curProject);
      applyRotation(next);
      base.projectRef = next;
      saveToStorage(next);
      if (pushHistory) {
        const past = [
          ...get().past.slice(-(MAX_HISTORY - 1)),
          cloneProject(curProject),
        ];
        set({ project: next, past, future: [] });
      } else {
        set({ project: next });
      }
    },

    deleteProfilePivot: (id) => {
      if (designPivotBase?.pivotId === id) {
        designPivotBase = null;
      }
      pushAndMutate((draft) => {
        draft.profilePivots = (draft.profilePivots ?? []).filter(
          (pv) => pv.id !== id
        );
      });
      if (get().selectedProfilePivotId === id) {
        set({ selectedProfilePivotId: null });
      }
    },

    setProfilePivotAngle: (pivotId, angle) => {
      const clamped = clamp(Math.round(angle * 10) / 10, -180, 180);
      set((s) => ({
        profilePivotAngles: { ...s.profilePivotAngles, [pivotId]: clamped },
      }));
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
      const h = get().project.hinges.find((x) => x.id === hingeId);
      const maxAngle = h?.maxAngle === 180 ? 180 : 90;
      const clamped = clamp(Math.round(angle * 10) / 10, 0, maxAngle);
      set((s) => ({
        hingeAngles: { ...s.hingeAngles, [hingeId]: clamped },
      }));
    },

    resetAssembly: () => {
      const angles: Record<string, number> = {};
      for (const h of get().project.hinges) {
        angles[h.id] = h.designAngle;
      }
      const pivotAngles: Record<string, number> = {};
      for (const pv of get().project.profilePivots ?? []) {
        pivotAngles[pv.id] = pv.designAngle;
      }
      set({
        hingeAngles: angles,
        profilePivotAngles: pivotAngles,
        drawerPulls: {},
        cabinetDoorAngles: {},
      });
      get().showToast('已复位所有合页、截面旋转加工件、抽屉与柜门状态', 'info');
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

    setAnnotationFontSize: (fontSize, pushHistory = true) => {
      const clamped = normalizeAnnotationFontSize(fontSize);
      if (
        normalizeAnnotationFontSize(get().project.annotationFontSize) ===
        clamped
      ) {
        return;
      }
      if (pushHistory) {
        pushAndMutate((draft) => {
          draft.annotationFontSize = clamped;
        });
      } else {
        const next = cloneProject(get().project);
        next.annotationFontSize = clamped;
        saveToStorage(next);
        set({ project: next });
      }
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
        selectedPartIds: [],
        selectedHingeId: null,
        selectedProfilePivotId: null,
        activeZoneId: null,
        hingeAngles: {},
        profilePivotAngles: {},
        drawerPulls: {},
        cabinetDoorAngles: {},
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

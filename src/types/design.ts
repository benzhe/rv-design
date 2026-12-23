export type Vec3 = [number, number, number];

export type PartType =
  | 'panel'
  | 'profile'
  | 'angle-aluminum'
  | 'cushion'
  | 'seat-single'
  | 'seat-double'
  | 'bathroom'
  | 'slide-rail'
  | 'drawer'
  | 'cabinet-door'
  | 'socket-86'
  | 'sink'
  | 'overhead-bag';

export interface AngleAluminumConfig {
  /** 短边长度 (mm)，沿局部 Y 轴 */
  shortLeg: number;
  /** 长边长度 (mm)，沿局部 Z 轴 */
  longLeg: number;
  /** 厚度 (mm) */
  thickness: number;
}

export interface SlideRailConfig {
  /** Host panel ID that this slide rail is embedded into */
  hostPanelId: string;
  /** Host panel's local thickness axis (0=X, 1=Y, 2=Z) */
  thicknessAxis: 0 | 1 | 2;
  /** Side of the host panel (+1 or -1 along thicknessAxis) where the rail channel opens */
  faceSign: 1 | -1;
  /** Which of the two planar axes the rail runs along (0 or 1) */
  runAxisIndex: 0 | 1;
  /** Rail length along its running axis (mm) */
  length: number;
  /** Rail width across its running axis (mm) */
  width: number;
  /** Center offset along planar axis 0 of host panel (mm) */
  offsetU: number;
  /** Center offset along planar axis 1 of host panel (mm) */
  offsetV: number;
}

export interface DrawerConfig {
  /** First host panel ID */
  panelAId: string;
  /** Second host panel ID */
  panelBId: string;
  /** Whether the drawer has side/front/back walls (true) or only slide rails + bottom board (false) */
  hasWalls: boolean;
  /** Total drawer height in mm (including bottom board) */
  height: number;
  /** Drawer depth along pull axis in mm */
  depth: number;
  /** Pull direction sign (+1 or -1) along the computed pull axis */
  pullSign: 1 | -1;
  /** Center offset along pull axis relative to two-panel overlap center (mm) */
  offsetPull: number;
  /** Center offset along vertical axis relative to two-panel overlap center (mm) */
  offsetVertical: number;
  /** Maximum pull-out travel distance in assembly mode (mm) */
  pullTravel: number;
}

export type CabinetDoorHingeSide = 'left' | 'right' | 'top' | 'bottom';

export type SinkFaucetSide = 'top' | 'bottom' | 'left' | 'right';

export interface SinkConfig {
  /** Host horizontal panel ID */
  hostPanelId: string;
  /** Host panel's local thickness axis (0=X, 1=Y, 2=Z) */
  thicknessAxis: 0 | 1 | 2;
  /** Outer flange width along host planar U axis (mm) */
  outerWidth: number;
  /** Outer flange length along host planar V axis (mm) */
  outerLength: number;
  /** Cutout width along host planar U axis (mm) */
  cutoutWidth: number;
  /** Cutout length along host planar V axis (mm) */
  cutoutLength: number;
  /** Total sink height in mm */
  height: number;
  /** Side where the two corner faucet holes are located (top-down view) */
  faucetSide: SinkFaucetSide;
  /** Whether to render the 3D faucet */
  showFaucet: boolean;
  /** Center offset along planar U axis of host panel (mm) */
  offsetU: number;
  /** Center offset along planar V axis of host panel (mm) */
  offsetV: number;
}

export interface Socket86Config {
  /** Mount host kind (defaults to 'panel' for backward compatibility) */
  hostKind?: 'panel' | 'van-left' | 'van-right';
  /** Host panel ID that this socket is mounted on (empty for van walls) */
  hostPanelId: string;
  /** Host panel's local thickness axis (0=X, 1=Y, 2=Z) */
  thicknessAxis: 0 | 1 | 2;
  /** Side of the host panel (+1 or -1 along thicknessAxis) */
  faceSign: 1 | -1;
  /** Whether the socket faceplate direction is flipped (inward vs outward) */
  flipped?: boolean;
  /** 国标插口数量（5孔插口） */
  gbCount?: number;
  /** 取电口数量（圆孔插口） */
  dcCount?: number;
  /** Center offset along planar axis 0 of host (mm) */
  offsetU: number;
  /** Center offset along planar axis 1 of host (mm) */
  offsetV: number;
}

export type CabinetDoorMountMode = 'between-panels' | 'panel';

export interface CabinetDoorConfig {
  /** Mount mode: 'between-panels' (default for backward compatibility) or 'panel' (cutout directly on a single panel) */
  mountMode?: CabinetDoorMountMode;
  /** First host panel ID (also the single host panel ID when mountMode === 'panel') */
  panelAId: string;
  /** Second host panel ID (empty string when mountMode === 'panel') */
  panelBId: string;
  /** Which side of the door has hinges */
  hingeSide: CabinetDoorHingeSide;
  /** Door width in mm along host panel planar width axis (used when mountMode === 'panel') */
  width?: number;
  /** Door height in mm */
  height: number;
  /** Door thickness in mm */
  thickness: number;
  /** Which side along cabinet depth / panel normal the door sits/opens toward (+1 or -1) */
  faceSign: 1 | -1;
  /** Center offset along vertical axis relative to two-panel overlap center (mm, 'between-panels' mode) */
  offsetVertical: number;
  /** Additional offset along depth axis (mm, 'between-panels' mode) */
  offsetDepth: number;
  /** Center offset along host panel planar width axis (mm, 'panel' mode) */
  offsetU?: number;
  /** Center offset along host panel planar height axis (mm, 'panel' mode) */
  offsetV?: number;
  /** Maximum opening angle in assembly mode (deg) */
  maxOpenAngle: number;
}

export interface SeatConfig {
  /** 座椅宽度 X (mm) */
  seatWidth: number;
  /** 坐高 Y (地面到坐垫顶面, mm) */
  seatHeight: number;
  /** 坐深 Z (mm) */
  seatDepth: number;
  /** 靠背高度 (坐垫顶面到靠背顶端, mm) */
  backrestHeight: number;
  /** 趴平状态：靠背向前压在坐垫上，此时座椅总长度(Z)为靠背高度 */
  foldedFlat: boolean;
}

export interface BathroomConfig {
  /** 浴帘状态：'expanded' 展开模式 | 'folded' 折叠模式（宽度为一半，底盘不变） */
  curtainState: 'expanded' | 'folded';
}

export interface PartGroup {
  id: string;
  name: string;
  collapsed?: boolean;
  /** Optional accessory zone ID (null/undefined = main van cabin) */
  zoneId?: string | null;
}

export interface AccessoryZone {
  id: string;
  name: string;
  visible: boolean;
  /** Floor display color hex */
  floorColor?: string;
  /** Width (X) in mm */
  width: number;
  /** Height (Y) in mm */
  height: number;
  /** Length (Z) in mm */
  length: number;
}

export const DEFAULT_ACCESSORY_ZONE_FLOOR_COLOR = '#14b8a6';

export interface PartLink {
  vanPartId: string;
  accessoryPartId: string;
}

export const DEFAULT_ACCESSORY_ZONE_SPACING_MM = 1000;

export type ProfileSection = '2020' | '3030' | '3060' | '4040';

export type ProfileSlotFace = 'posY' | 'negY' | 'posZ' | 'negZ';

export const PROFILE_SLOT_FACES: readonly ProfileSlotFace[] = [
  'posY',
  'negY',
  'posZ',
  'negZ',
];

export function formatProfileSpecLabel(
  section: ProfileSection = '3030',
  sealedFaces?: ProfileSlotFace[]
): string {
  const count = sealedFaces ? new Set(sealedFaces).size : 0;
  return count > 0 ? `${section}N${count}` : section;
}

export type AxisKey = 'x' | 'y' | 'z';

export type AppMode = 'design' | 'assembly' | 'annotate';

export type AnnotateTool = 'select' | 'add-measure' | 'add-text';

export type AnnotationDragTarget = 'line' | 'label' | 'anchor';

export type AnnotationFontSize = 'sm' | 'md' | 'lg';

export const DEFAULT_ANNOTATION_FONT_SIZE = 12;
export const MIN_ANNOTATION_FONT_SIZE = 8;
export const MAX_ANNOTATION_FONT_SIZE = 28;

export type ScreenshotAction = 'download' | 'clipboard';

export type DesignTool =
  | 'select'
  | 'measure'
  | 'add-panel'
  | 'add-profile'
  | 'add-cushion'
  | 'add-slide-rail'
  | 'add-drawer'
  | 'add-cabinet-door'
  | 'add-socket-86'
  | 'add-sink'
  | 'add-hinge'
  | 'add-hinge-180'
  | 'add-profile-pivot'
  | 'add-fastener-van'
  | 'add-fastener-link';

export type TransformGizmoMode = 'translate' | 'rotate';

export type CameraViewPreset = 'iso' | 'top' | 'front' | 'side';

export interface Part {
  id: string;
  name: string;
  type: PartType;
  /** Center position in mm (Three.js Y-up: X=width, Y=height, Z=length) */
  position: Vec3;
  /** Euler XYZ rotation in degrees */
  rotation: Vec3;
  /** Dimensions [X, Y, Z] in mm. For aluminum profile, X is length and Y=Z=section size. */
  size: Vec3;
  /** Aluminum profile cross-section spec (only for type === 'profile') */
  profileSection?: ProfileSection;
  /** Sealed (closed) T-slot faces on an aluminum profile (only for type === 'profile', e.g. 2020N1 / 3030N2) */
  profileSealedFaces?: ProfileSlotFace[];
  /** Angle aluminum (角铝) parametric config (only for type === 'angle-aluminum') */
  angleAluminumConfig?: AngleAluminumConfig;
  /** Seat parametric config (only for type === 'seat-single' | 'seat-double') */
  seatConfig?: SeatConfig;
  /** Embedded slide rail config (only for type === 'slide-rail') */
  slideRailConfig?: SlideRailConfig;
  /** Drawer config between two panels (only for type === 'drawer') */
  drawerConfig?: DrawerConfig;
  /** Cabinet door config between two panels (only for type === 'cabinet-door') */
  cabinetDoorConfig?: CabinetDoorConfig;
  /** Standard 86-type socket config (only for type === 'socket-86') */
  socket86Config?: Socket86Config;
  /** Sink config mounted on a horizontal panel (only for type === 'sink') */
  sinkConfig?: SinkConfig;
  /** Bathroom curtain state config (only for type === 'bathroom') */
  bathroomConfig?: BathroomConfig;
  /** Optional outliner group ID */
  groupId?: string | null;
  /** Optional accessory zone ID (null/undefined = main van cabin) */
  zoneId?: string | null;
  /** Display color hex */
  color: string;
  /** Visibility toggle */
  visible: boolean;
}

export interface Hinge90 {
  id: string;
  name: string;
  /** Connector variant: '90' (default) or '180' (parallel profiles 180° edge hinge) */
  hingeKind?: '90' | '180';
  /** Aluminum profile A */
  partAId: string;
  /** Aluminum profile B */
  partBId: string;
  /** Which connected aluminum profile is allowed to rotate ('A' or 'B', default 'B') */
  rotatingPart: 'A' | 'B';
  /** Pivot position in partA's local coordinates (mm) */
  pivotLocalA: Vec3;
  /** Rotation axis in world/design orientation ('x' | 'y' | 'z') */
  axis: AxisKey;
  /** Direction of the 0° -> maxAngle rotation along `axis` (+1 or -1) */
  direction: 1 | -1;
  /** Optional exact rotation axis in partA's local coordinates (used by 180° parallel connectors) */
  axisLocalA?: Vec3;
  /** For 180° parallel connectors: which of the two connecting edges is the rotation center (1 or -1) */
  edgeSide?: 1 | -1;
  /** Hinge angle range: 0° to 90° (or 0° to 180° for 180° connector) */
  minAngle: 0;
  maxAngle: 90 | 180;
  /** Default angle in design mode (deg): 0° for parallel profiles, 90° for perpendicular profiles */
  designAngle: number;
}

export type ProfilePivotAnchor =
  | 'center'
  | 'posY-posZ'
  | 'posY-negZ'
  | 'negY-posZ'
  | 'negY-negZ';

export const PROFILE_PIVOT_ANCHOR_LABELS: Record<ProfilePivotAnchor, string> = {
  center: '截面中心',
  'posY-posZ': '+Y / +Z 角',
  'posY-negZ': '+Y / -Z 角',
  'negY-posZ': '-Y / +Z 角',
  'negY-negZ': '-Y / -Z 角',
};

export interface ProfilePivot {
  id: string;
  name: string;
  /** Target aluminum profile ID (Part.type === 'profile') */
  partId: string;
  /** Cross-section rotation axis anchor: center or one of the 4 corners */
  anchor: ProfilePivotAnchor;
  /** Current design-mode rotation angle in degrees (-180 ~ 180) */
  designAngle: number;
}

export interface FastenerAnnotation {
  id: string;
  /** 'van' = fixed to van body (immovable in assembly mode); 'link' = rigid link between two parts */
  kind: 'van' | 'link';
  partAId: string;
  partBId?: string;
  label: string;
}

export type VanFaceKey = 'floor' | 'ceiling' | 'left' | 'right' | 'front' | 'rear';

export type MeasureTarget =
  | { kind: 'part'; partId: string }
  | { kind: 'van-face'; face: VanFaceKey };

export const VAN_FACE_LABELS: Record<VanFaceKey, string> = {
  floor: '地板',
  ceiling: '顶棚',
  left: '左侧车壁',
  right: '右侧车壁',
  front: '车头前壁',
  rear: '车尾后壁',
};

export interface VanBounds {
  visible: boolean;
  /** Whether rear wheel arches are visible */
  wheelArchVisible: boolean;
  /** Width (X) in mm */
  width: number;
  /** Height (Y) in mm */
  height: number;
  /** Length (Z) in mm */
  length: number;
  /** Rear wheel arch: distance from rear edge to tailgate/rear wall (mm) */
  wheelArchRearDistance: number;
  /** Rear wheel arch: length along Z at floor (mm) */
  wheelArchLength: number;
  /** Rear wheel arch: top length along Z (mm) */
  wheelArchTopLength: number;
  /** Rear wheel arch: height along Y from floor (mm) */
  wheelArchHeight: number;
  /** Rear wheel arch: width / depth protruding inward from side walls along X (mm) */
  wheelArchWidth: number;
}

export interface AnnotationGroup {
  id: string;
  name: string;
  collapsed?: boolean;
}

export interface MeasureAnnotation {
  id: string;
  kind: 'measure';
  name: string;
  /** Optional annotation group ID */
  groupId?: string | null;
  targetA: MeasureTarget;
  targetB: MeasureTarget;
  /** CAD-style parallel shift of the dimension line from the measured endpoints (mm) */
  lineOffsetMm: Vec3;
  /** Offset of the text badge relative to the shifted dimension line midpoint (mm) */
  labelOffsetMm: Vec3;
  showDelta?: boolean;
  customPrefix?: string;
  color: string;
  visible: boolean;
}

export interface TextAnnotation {
  id: string;
  kind: 'text';
  name: string;
  /** Optional annotation group ID */
  groupId?: string | null;
  /** 3D anchor point where the leader line points (mm) */
  anchorMm: Vec3;
  /** 3D position of the text label badge (mm) */
  labelPosMm: Vec3;
  showLeader: boolean;
  /** @deprecated Global `ProjectData.annotationFontSize` now controls all annotation label sizes uniformly */
  fontSize?: AnnotationFontSize;
  color: string;
  visible: boolean;
}

export type Annotation = MeasureAnnotation | TextAnnotation;

export interface ProjectData {
  schemaVersion: 1;
  name: string;
  van: VanBounds;
  groups?: PartGroup[];
  parts: Part[];
  hinges: Hinge90[];
  profilePivots?: ProfilePivot[];
  fasteners: FastenerAnnotation[];
  annotationGroups?: AnnotationGroup[];
  annotations?: Annotation[];
  /** Global annotation label font size in px (applies uniformly to all annotations in annotate mode) */
  annotationFontSize?: number;
  /** Accessory zones arranged to the right (+X) of the van cabin */
  accessoryZones?: AccessoryZone[];
  /** Uniform horizontal spacing (mm) between van right wall and first zone, and between adjacent zones */
  accessoryZoneSpacingMm?: number;
  /** Strict 1-to-1 links between van cabin parts and accessory zone parts */
  partLinks?: PartLink[];
}

export const SEAT_CUSHION_THICKNESS_MM = 110;
export const SEAT_BACKREST_THICKNESS_MM = 110;

export function computeSeatBoundingSizeMm(cfg: SeatConfig): Vec3 {
  const width = Math.max(300, cfg.seatWidth);
  const seatH = Math.max(200, cfg.seatHeight);
  const seatD = Math.max(260, cfg.seatDepth);
  const backH = Math.max(260, cfg.backrestHeight);

  if (cfg.foldedFlat) {
    // 趴平状态：靠背压在坐垫上，座椅总长度为靠背高度
    return [width, seatH + SEAT_BACKREST_THICKNESS_MM, backH];
  }
  return [width, seatH + backH, seatD];
}

/** Cross-section [heightY, depthZ] in mm (length is along local X) */
export const PROFILE_SECTION_SIZE: Record<ProfileSection, [number, number]> = {
  '2020': [20, 20],
  '3030': [30, 30],
  '3060': [30, 60],
  '4040': [40, 40],
};

export const MM_TO_M = 0.001;
export const M_TO_MM = 1000;

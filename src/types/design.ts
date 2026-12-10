export type Vec3 = [number, number, number];

export type PartType =
  | 'panel'
  | 'profile'
  | 'cushion'
  | 'seat-single'
  | 'seat-double'
  | 'bathroom'
  | 'slide-rail'
  | 'overhead-bag';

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
}

export type ProfileSection = '2020' | '3030' | '3060' | '4040';

export type AxisKey = 'x' | 'y' | 'z';

export type AppMode = 'design' | 'assembly' | 'annotate';

export type AnnotateTool = 'select' | 'add-measure' | 'add-text';

export type AnnotationDragTarget = 'line' | 'label' | 'anchor';

export type AnnotationFontSize = 'sm' | 'md' | 'lg';

export type ScreenshotAction = 'download' | 'clipboard';

export type DesignTool =
  | 'select'
  | 'measure'
  | 'add-panel'
  | 'add-profile'
  | 'add-cushion'
  | 'add-slide-rail'
  | 'add-hinge'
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
  /** Seat parametric config (only for type === 'seat-single' | 'seat-double') */
  seatConfig?: SeatConfig;
  /** Embedded slide rail config (only for type === 'slide-rail') */
  slideRailConfig?: SlideRailConfig;
  /** Bathroom curtain state config (only for type === 'bathroom') */
  bathroomConfig?: BathroomConfig;
  /** Optional outliner group ID */
  groupId?: string | null;
  /** Display color hex */
  color: string;
  /** Visibility toggle */
  visible: boolean;
}

export interface Hinge90 {
  id: string;
  name: string;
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
  /** Direction of the 0° -> 90° rotation along `axis` (+1 or -1) */
  direction: 1 | -1;
  /** Fixed 90-degree hinge range: 0° to 90° */
  minAngle: 0;
  maxAngle: 90;
  /** Default angle in design mode (deg): 0° for parallel profiles, 90° for perpendicular profiles */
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
  /** Width (X) in mm */
  width: number;
  /** Height (Y) in mm */
  height: number;
  /** Length (Z) in mm */
  length: number;
  /** Rear wheel arch: distance from rear edge to tailgate/rear wall (mm) */
  wheelArchRearDistance: number;
  /** Rear wheel arch: length along Z (mm) */
  wheelArchLength: number;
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
  fontSize: AnnotationFontSize;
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
  fasteners: FastenerAnnotation[];
  annotationGroups?: AnnotationGroup[];
  annotations?: Annotation[];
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

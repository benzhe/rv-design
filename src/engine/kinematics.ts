import * as THREE from 'three';
import {
  AxisKey,
  CabinetDoorConfig,
  DrawerConfig,
  FastenerAnnotation,
  Hinge90,
  Part,
  ProfilePivot,
  ProfilePivotAnchor,
  SinkConfig,
  SlideRailConfig,
  Socket86Config,
  VanBounds,
  Vec3,
} from '../types/design';

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

export function degToRad(deg: number): number {
  return deg * DEG2RAD;
}

export function radToDeg(rad: number): number {
  return rad * RAD2DEG;
}

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function getAxisVector(
  axis: AxisKey,
  direction: 1 | -1 = 1
): THREE.Vector3 {
  if (axis === 'x') return new THREE.Vector3(direction, 0, 0);
  if (axis === 'y') return new THREE.Vector3(0, direction, 0);
  return new THREE.Vector3(0, 0, direction);
}

/**
 * Returns the 4x4 transform matrix of a Part in design mode (units: mm).
 */
export function getPartDesignMatrixMm(part: Part): THREE.Matrix4 {
  const pos = new THREE.Vector3(...part.position);
  const euler = new THREE.Euler(
    degToRad(part.rotation[0]),
    degToRad(part.rotation[1]),
    degToRad(part.rotation[2]),
    'XYZ'
  );
  const quat = new THREE.Quaternion().setFromEuler(euler);
  const scale = new THREE.Vector3(1, 1, 1);
  return new THREE.Matrix4().compose(pos, quat, scale);
}

/**
 * Applies a world-space rigid delta matrix (mm) to a Part, returning its new position (mm)
 * and Euler XYZ rotation (deg).
 */
export function applyRigidDeltaToPart(
  part: Part,
  deltaMatMm: THREE.Matrix4
): { position: Vec3; rotation: Vec3 } {
  const oldMat = getPartDesignMatrixMm(part);
  const newMat = new THREE.Matrix4().multiplyMatrices(deltaMatMm, oldMat);
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  newMat.decompose(pos, quat, scale);
  const euler = new THREE.Euler().setFromQuaternion(quat, 'XYZ');

  return {
    position: [round3(pos.x), round3(pos.y), round3(pos.z)],
    rotation: [
      round3(radToDeg(euler.x)),
      round3(radToDeg(euler.y)),
      round3(radToDeg(euler.z)),
    ],
  };
}

/**
 * Rotates a cardinal hinge axis + direction by a 4x4 rigid delta matrix's rotation part.
 */
export function rotateHingeAxisByDelta(
  axis: AxisKey,
  direction: 1 | -1,
  deltaMatMm: THREE.Matrix4
): { axis: AxisKey; direction: 1 | -1 } {
  const rotOnly = new THREE.Matrix4().extractRotation(deltaMatMm);
  const v = getAxisVector(axis, direction).applyMatrix4(rotOnly).normalize();
  return vecToAxisAndDir(v);
}

/**
 * Returns the two planar local axis indices [uAxis, vAxis] perpendicular to `thicknessAxis`.
 */
export function getPanelPlanarAxes(thicknessAxis: 0 | 1 | 2): [0 | 1 | 2, 0 | 1 | 2] {
  if (thicknessAxis === 0) return [2, 1]; // Z (length), Y (height)
  if (thicknessAxis === 1) return [0, 2]; // X (width), Z (depth)
  return [0, 1]; // X (width), Y (height)
}

/**
 * Detects the thinnest local axis of a panel (its thickness normal).
 */
export function detectPanelThicknessAxis(panel: Part): 0 | 1 | 2 {
  const [sx, sy, sz] = panel.size;
  if (sy <= sx && sy <= sz) return 1;
  if (sx <= sy && sx <= sz) return 0;
  return 2;
}

/**
 * Computes the clamped SlideRailConfig and exact world position, rotation, and size (mm)
 * so the slide rail stays cleanly embedded inside its host panel.
 */
export function computeEmbeddedSlideRailPose(
  hostPanel: Part,
  cfg: SlideRailConfig
): { config: SlideRailConfig; position: Vec3; rotation: Vec3; size: Vec3 } {
  const tAxis = cfg.thicknessAxis;
  const [uAxis, vAxis] = getPanelPlanarAxes(tAxis);

  const hostSpanU = Math.max(40, hostPanel.size[uAxis]);
  const hostSpanV = Math.max(40, hostPanel.size[vAxis]);
  const hostThick = Math.max(6, hostPanel.size[tAxis]);

  const runIsU = cfg.runAxisIndex === 0;
  const maxLen = runIsU ? hostSpanU : hostSpanV;
  const maxWid = runIsU ? hostSpanV : hostSpanU;

  const length = round1(clamp(cfg.length, 40, maxLen));
  const width = round1(clamp(cfg.width, 16, Math.min(120, maxWid)));

  const railSpanU = runIsU ? length : width;
  const railSpanV = runIsU ? width : length;

  const maxOffU = Math.max(0, (hostSpanU - railSpanU) / 2);
  const maxOffV = Math.max(0, (hostSpanV - railSpanV) / 2);

  const offsetU = round1(clamp(cfg.offsetU, -maxOffU, maxOffU));
  const offsetV = round1(clamp(cfg.offsetV, -maxOffV, maxOffV));

  // Embedded depth: slightly proud (+1.2mm) on the open face so the track slot renders crisply without Z-fighting
  const embedThick = Math.min(hostThick, 14);
  const offsetT = cfg.faceSign * (hostThick / 2 - embedThick / 2 + 0.6);

  const localPos = new THREE.Vector3(0, 0, 0);
  localPos.setComponent(uAxis, offsetU);
  localPos.setComponent(vAxis, offsetV);
  localPos.setComponent(tAxis, offsetT);

  const hostMat = getPartDesignMatrixMm(hostPanel);
  const worldPos = localPos.applyMatrix4(hostMat);

  const size: Vec3 = [10, 10, 10];
  size[uAxis] = railSpanU;
  size[vAxis] = railSpanV;
  size[tAxis] = embedThick;

  return {
    config: {
      ...cfg,
      length,
      width,
      offsetU,
      offsetV,
    },
    position: [round1(worldPos.x), round1(worldPos.y), round1(worldPos.z)],
    rotation: [...hostPanel.rotation] as Vec3,
    size,
  };
}

/**
 * Projects a candidate world position (mm) onto a host panel's local (U, V) plane
 * to compute clamped slide-rail offsets during 3D gizmo dragging.
 */
export function projectWorldPosToSlideRailOffsets(
  hostPanel: Part,
  cfg: SlideRailConfig,
  worldPosMm: Vec3
): { offsetU: number; offsetV: number } {
  const [uAxis, vAxis] = getPanelPlanarAxes(cfg.thicknessAxis);
  const invHostMat = getPartDesignMatrixMm(hostPanel).invert();
  const local = new THREE.Vector3(...worldPosMm).applyMatrix4(invHostMat);
  return {
    offsetU: round1(local.getComponent(uAxis)),
    offsetV: round1(local.getComponent(vAxis)),
  };
}

/**
 * Normalizes socket outlet counts (ensuring at least 1 port total) and computes
 * exact panel dimensions (mm) matching the modular RV socket panel series:
 * - 1 GB + 1 DC -> 108 × 55 mm
 * - 2 GB + 1 DC -> 160 × 55 mm
 * - 1 GB + 3 DC -> 204 × 55 mm
 */
export function getSocketPanelSpec(cfg?: Partial<Socket86Config>): {
  gbCount: number;
  dcCount: number;
  panelLength: number;
  panelHeight: number;
  panelThick: number;
  cutoutLength: number;
  cutoutHeight: number;
} {
  let gbCount = Math.max(0, Math.min(6, Math.round(cfg?.gbCount ?? 2)));
  let dcCount = Math.max(0, Math.min(6, Math.round(cfg?.dcCount ?? 1)));
  if (gbCount + dcCount === 0) {
    gbCount = 1;
  }
  const rawLength = 8 + gbCount * 52 + dcCount * 48;
  const panelLength = Math.max(68, rawLength);
  const panelHeight = 55;
  const panelThick = 10;
  const cutoutLength = Math.max(40, panelLength - 26);
  const cutoutHeight = 40;
  return {
    gbCount,
    dcCount,
    panelLength,
    panelHeight,
    panelThick,
    cutoutLength,
    cutoutHeight,
  };
}

/**
 * Computes the clamped Socket86Config and exact world position, rotation, and size (mm)
 * for a modular RV socket panel mounted on a host panel.
 */
export function computeMountedSocket86Pose(
  hostPanel: Part,
  cfg: Socket86Config
): { config: Socket86Config; position: Vec3; rotation: Vec3; size: Vec3 } {
  const tAxis = cfg.thicknessAxis;
  const [uAxis, vAxis] = getPanelPlanarAxes(tAxis);

  const hostSpanU = Math.max(20, hostPanel.size[uAxis]);
  const hostSpanV = Math.max(20, hostPanel.size[vAxis]);
  const hostThick = Math.max(6, hostPanel.size[tAxis]);

  const spec = getSocketPanelSpec(cfg);
  const socketLength = spec.panelLength;
  const socketHeight = spec.panelHeight;
  const socketThick = spec.panelThick;

  const maxOffU = Math.max(0, (hostSpanU - socketLength) / 2);
  const maxOffV = Math.max(0, (hostSpanV - socketHeight) / 2);

  const offsetU = round1(clamp(cfg.offsetU, -maxOffU, maxOffU));
  const offsetV = round1(clamp(cfg.offsetV, -maxOffV, maxOffV));
  const offsetT = cfg.faceSign * (hostThick / 2 + socketThick / 2 - 1);

  const localPos = new THREE.Vector3(0, 0, 0);
  localPos.setComponent(uAxis, offsetU);
  localPos.setComponent(vAxis, offsetV);
  localPos.setComponent(tAxis, offsetT);

  const worldPos = localPos.applyMatrix4(getPartDesignMatrixMm(hostPanel));

  const size: Vec3 = [socketLength, socketHeight, socketThick];
  size[uAxis] = socketLength;
  size[vAxis] = socketHeight;
  size[tAxis] = socketThick;

  return {
    config: {
      ...cfg,
      gbCount: spec.gbCount,
      dcCount: spec.dcCount,
      offsetU,
      offsetV,
    },
    position: [round1(worldPos.x), round1(worldPos.y), round1(worldPos.z)],
    rotation: [...hostPanel.rotation] as Vec3,
    size,
  };
}

export function projectWorldPosToSocket86Offsets(
  hostPanel: Part,
  cfg: Socket86Config,
  worldPosMm: Vec3
): { offsetU: number; offsetV: number } {
  const [uAxis, vAxis] = getPanelPlanarAxes(cfg.thicknessAxis);
  const invHostMat = getPartDesignMatrixMm(hostPanel).invert();
  const local = new THREE.Vector3(...worldPosMm).applyMatrix4(invHostMat);
  return {
    offsetU: round1(local.getComponent(uAxis)),
    offsetV: round1(local.getComponent(vAxis)),
  };
}

/**
 * Computes the clamped Socket86Config and exact world position, rotation, and size (mm)
 * for a modular RV socket panel mounted on the left or right van side wall.
 */
export function computeMountedSocket86OnVanWall(
  van: VanBounds,
  cfg: Socket86Config
): { config: Socket86Config; position: Vec3; rotation: Vec3; size: Vec3 } {
  const isLeft = cfg.hostKind === 'van-left';
  const spec = getSocketPanelSpec(cfg);
  const socketLength = spec.panelLength;
  const socketHeight = spec.panelHeight;
  const socketThick = spec.panelThick;

  const maxOffU = Math.max(0, (van.length - socketLength) / 2);
  const maxOffV = Math.max(0, (van.height - socketHeight) / 2);

  const offsetU = round1(clamp(cfg.offsetU, -maxOffU, maxOffU));
  const offsetV = round1(clamp(cfg.offsetV, -maxOffV, maxOffV));

  const xPos = isLeft
    ? -van.width / 2 + socketThick / 2 - 1
    : van.width / 2 - socketThick / 2 + 1;

  return {
    config: {
      ...cfg,
      hostKind: isLeft ? 'van-left' : 'van-right',
      hostPanelId: '',
      thicknessAxis: 0,
      faceSign: isLeft ? 1 : -1,
      gbCount: spec.gbCount,
      dcCount: spec.dcCount,
      offsetU,
      offsetV,
    },
    position: [
      round1(xPos),
      round1(van.height / 2 + offsetV),
      round1(offsetU),
    ],
    rotation: [0, 0, 0],
    size: [socketThick, socketHeight, socketLength],
  };
}

export function projectWorldPosToSocket86VanOffsets(
  van: VanBounds,
  worldPosMm: Vec3
): { offsetU: number; offsetV: number } {
  return {
    offsetU: round1(worldPosMm[2]),
    offsetV: round1(worldPosMm[1] - van.height / 2),
  };
}

/**
 * Checks whether a panel is horizontal (its thickness normal points along world Y).
 */
export function isHorizontalPanel(panel: Part): boolean {
  if (panel.type !== 'panel') return false;
  const tAxis = detectPanelThicknessAxis(panel);
  const rotMat = new THREE.Matrix4().extractRotation(
    getPartDesignMatrixMm(panel)
  );
  const normal = new THREE.Vector3()
    .setComponent(tAxis, 1)
    .applyMatrix4(rotMat)
    .normalize();
  return Math.abs(normal.y) > 0.96;
}

/**
 * Computes the clamped SinkConfig and exact world position, rotation, and size (mm)
 * for a drop-in sink mounted on a horizontal panel.
 */
export function computeMountedSinkPose(
  hostPanel: Part,
  cfg: SinkConfig
): { config: SinkConfig; position: Vec3; rotation: Vec3; size: Vec3 } {
  const tAxis = cfg.thicknessAxis;
  const [uAxis, vAxis] = getPanelPlanarAxes(tAxis);

  const hostSpanU = Math.max(80, hostPanel.size[uAxis]);
  const hostSpanV = Math.max(80, hostPanel.size[vAxis]);
  const hostThick = Math.max(6, hostPanel.size[tAxis]);

  const outerWidth = round1(clamp(cfg.outerWidth, 80, hostSpanU));
  const outerLength = round1(clamp(cfg.outerLength, 80, hostSpanV));
  const cutoutWidth = round1(
    clamp(cfg.cutoutWidth, 40, Math.max(40, outerWidth - 16))
  );
  const cutoutLength = round1(
    clamp(cfg.cutoutLength, 40, Math.max(40, outerLength - 16))
  );
  const height = round1(clamp(cfg.height, 40, 500));

  const maxOffU = Math.max(0, (hostSpanU - outerWidth) / 2);
  const maxOffV = Math.max(0, (hostSpanV - outerLength) / 2);
  const offsetU = round1(clamp(cfg.offsetU, -maxOffU, maxOffU));
  const offsetV = round1(clamp(cfg.offsetV, -maxOffV, maxOffV));

  // Ensure the sink rim sits on the top face of the horizontal panel and the basin hangs downward
  const rotMat = new THREE.Matrix4().extractRotation(
    getPartDesignMatrixMm(hostPanel)
  );
  const normal = new THREE.Vector3()
    .setComponent(tAxis, 1)
    .applyMatrix4(rotMat)
    .normalize();
  const topSign = normal.y >= 0 ? 1 : -1;
  const rimThick = 4;
  const offsetT = topSign * (hostThick / 2 + rimThick - height / 2);

  const localPos = new THREE.Vector3(0, 0, 0);
  localPos.setComponent(uAxis, offsetU);
  localPos.setComponent(vAxis, offsetV);
  localPos.setComponent(tAxis, offsetT);

  const worldPos = localPos.applyMatrix4(getPartDesignMatrixMm(hostPanel));

  const size: Vec3 = [outerWidth, height, outerLength];
  size[uAxis] = outerWidth;
  size[vAxis] = outerLength;
  size[tAxis] = height;

  return {
    config: {
      ...cfg,
      outerWidth,
      outerLength,
      cutoutWidth,
      cutoutLength,
      height,
      offsetU,
      offsetV,
    },
    position: [round1(worldPos.x), round1(worldPos.y), round1(worldPos.z)],
    rotation: [...hostPanel.rotation] as Vec3,
    size,
  };
}

export function projectWorldPosToSinkOffsets(
  hostPanel: Part,
  cfg: SinkConfig,
  worldPosMm: Vec3
): { offsetU: number; offsetV: number } {
  const [uAxis, vAxis] = getPanelPlanarAxes(cfg.thicknessAxis);
  const invHostMat = getPartDesignMatrixMm(hostPanel).invert();
  const local = new THREE.Vector3(...worldPosMm).applyMatrix4(invHostMat);
  return {
    offsetU: round1(local.getComponent(uAxis)),
    offsetV: round1(local.getComponent(vAxis)),
  };
}

export interface DrawerLocalAxes {
  tAxis: 0 | 1 | 2;
  pullAxis: 0 | 1 | 2;
  vertAxis: 0 | 1 | 2;
}

/**
 * Determines the drawer's local axes in hostA's coordinate frame:
 * - For a panel: tAxis = thickness normal, vertAxis = most vertical planar axis, pullAxis = remaining planar axis
 * - For a horizontal profile: pullAxis = 0 (profile length), vertAxis = most vertical cross-section axis, tAxis = remaining horizontal axis
 */
export function getDrawerLocalAxes(hostA: Part): DrawerLocalAxes {
  if (hostA.type === 'profile') {
    const rotMat = new THREE.Matrix4().extractRotation(
      getPartDesignMatrixMm(hostA)
    );
    const dirY = new THREE.Vector3(0, 1, 0).applyMatrix4(rotMat);
    const dirZ = new THREE.Vector3(0, 0, 1).applyMatrix4(rotMat);
    const vertAxis: 1 | 2 = Math.abs(dirY.y) >= Math.abs(dirZ.y) ? 1 : 2;
    const tAxis: 1 | 2 = vertAxis === 1 ? 2 : 1;
    return { tAxis, pullAxis: 0, vertAxis };
  }

  const tAxis = detectPanelThicknessAxis(hostA);
  const [uAxis, vAxis] = getPanelPlanarAxes(tAxis);
  const rotMat = new THREE.Matrix4().extractRotation(
    getPartDesignMatrixMm(hostA)
  );
  const dirU = new THREE.Vector3().setComponent(uAxis, 1).applyMatrix4(rotMat);
  const dirV = new THREE.Vector3().setComponent(vAxis, 1).applyMatrix4(rotMat);
  const vertAxis = Math.abs(dirV.y) >= Math.abs(dirU.y) ? vAxis : uAxis;
  const pullAxis = vertAxis === vAxis ? uAxis : vAxis;
  return { tAxis, pullAxis, vertAxis };
}

/**
 * Checks whether two aluminum profiles are horizontal and parallel to each other.
 */
export function areProfilesHorizontalParallel(
  profileA: Part,
  profileB: Part
): boolean {
  if (profileA.type !== 'profile' || profileB.type !== 'profile') return false;
  const rotA = new THREE.Matrix4().extractRotation(
    getPartDesignMatrixMm(profileA)
  );
  const rotB = new THREE.Matrix4().extractRotation(
    getPartDesignMatrixMm(profileB)
  );
  const dirA = new THREE.Vector3(1, 0, 0).applyMatrix4(rotA).normalize();
  const dirB = new THREE.Vector3(1, 0, 0).applyMatrix4(rotB).normalize();
  const isHorizontal = Math.abs(dirA.y) < 0.25 && Math.abs(dirB.y) < 0.25;
  const isParallel = Math.abs(dirA.dot(dirB)) > 0.96;
  return isHorizontal && isParallel;
}

function getPanelBOrientedExtentsInA(
  panelA: Part,
  panelB: Part
): { localCenterB: THREE.Vector3; halfExtentsB: Vec3 } {
  const matA = getPartDesignMatrixMm(panelA);
  const invMatA = matA.clone().invert();
  const matB = getPartDesignMatrixMm(panelB);

  const localCenterB = new THREE.Vector3(...panelB.position).applyMatrix4(
    invMatA
  );
  const relRot = new THREE.Matrix4().multiplyMatrices(
    new THREE.Matrix4().extractRotation(invMatA),
    new THREE.Matrix4().extractRotation(matB)
  );
  const e = relRot.elements;
  const hx = panelB.size[0] / 2;
  const hy = panelB.size[1] / 2;
  const hz = panelB.size[2] / 2;

  // Projected half-extents of B's OBB onto A's local X, Y, Z axes
  const halfExtentsB: Vec3 = [
    Math.abs(e[0]) * hx + Math.abs(e[4]) * hy + Math.abs(e[8]) * hz,
    Math.abs(e[1]) * hx + Math.abs(e[5]) * hy + Math.abs(e[9]) * hz,
    Math.abs(e[2]) * hx + Math.abs(e[6]) * hy + Math.abs(e[10]) * hz,
  ];
  return { localCenterB, halfExtentsB };
}

/**
 * Computes the clamped DrawerConfig and exact world position, rotation, and size (mm)
 * so the drawer fits cleanly between panelA and panelB.
 */
export function computeDrawerBetweenPanels(
  panelA: Part,
  panelB: Part,
  cfg: DrawerConfig
): {
  config: DrawerConfig;
  position: Vec3;
  rotation: Vec3;
  size: Vec3;
  axes: DrawerLocalAxes;
  innerGap: number;
  maxDepth: number;
  maxHeight: number;
} {
  const axes = getDrawerLocalAxes(panelA);
  const { tAxis, pullAxis, vertAxis } = axes;
  const { localCenterB, halfExtentsB } = getPanelBOrientedExtentsInA(
    panelA,
    panelB
  );

  const centerBT = localCenterB.getComponent(tAxis);
  const halfAT = panelA.size[tAxis] / 2;
  const halfBT = halfExtentsB[tAxis];

  const innerA = centerBT >= 0 ? halfAT : -halfAT;
  const innerB = centerBT >= 0 ? centerBT - halfBT : centerBT + halfBT;
  const innerGap = round1(
    centerBT >= 0 ? innerB - innerA : innerA - innerB
  );
  const midT = (innerA + innerB) / 2;
  const drawerWidth = round1(Math.max(40, Math.abs(innerB - innerA)));

  // Overlap along pullAxis
  const halfAPull = panelA.size[pullAxis] / 2;
  const centerBPull = localCenterB.getComponent(pullAxis);
  const halfBPull = halfExtentsB[pullAxis];
  const ovPullMin = Math.max(-halfAPull, centerBPull - halfBPull);
  const ovPullMax = Math.min(halfAPull, centerBPull + halfBPull);
  const overlapPullSpan =
    ovPullMax > ovPullMin
      ? ovPullMax - ovPullMin
      : Math.min(panelA.size[pullAxis], halfBPull * 2);
  const overlapPullCenter =
    ovPullMax > ovPullMin ? (ovPullMin + ovPullMax) / 2 : centerBPull / 2;

  // Overlap along vertAxis
  const halfAVert = panelA.size[vertAxis] / 2;
  const centerBVert = localCenterB.getComponent(vertAxis);
  const halfBVert = halfExtentsB[vertAxis];
  const ovVertMin = Math.max(-halfAVert, centerBVert - halfBVert);
  const ovVertMax = Math.min(halfAVert, centerBVert + halfBVert);
  const overlapVertSpan =
    ovVertMax > ovVertMin
      ? ovVertMax - ovVertMin
      : Math.min(panelA.size[vertAxis], halfBVert * 2);
  const overlapVertCenter =
    ovVertMax > ovVertMin ? (ovVertMin + ovVertMax) / 2 : centerBVert / 2;

  const isProfileHost =
    panelA.type === 'profile' && panelB.type === 'profile';

  const maxDepth = isProfileHost ? 2000 : Math.max(80, overlapPullSpan);
  const maxHeight = isProfileHost ? 1000 : Math.max(40, overlapVertSpan);

  const depth = round1(clamp(cfg.depth, 80, maxDepth));
  const height = round1(clamp(cfg.height, 40, maxHeight));

  const maxOffPull = isProfileHost
    ? 2000
    : Math.max(0, (overlapPullSpan - depth) / 2);
  const maxOffVert = isProfileHost
    ? 1000
    : Math.max(0, (overlapVertSpan - height) / 2);

  const offsetPull = round1(clamp(cfg.offsetPull, -maxOffPull, maxOffPull));
  const offsetVertical = round1(
    clamp(cfg.offsetVertical, -maxOffVert, maxOffVert)
  );
  const pullTravel = round1(clamp(cfg.pullTravel, 0, depth));

  const localPos = new THREE.Vector3(0, 0, 0);
  localPos.setComponent(tAxis, midT);
  localPos.setComponent(pullAxis, overlapPullCenter + offsetPull);
  localPos.setComponent(vertAxis, overlapVertCenter + offsetVertical);

  const worldPos = localPos.applyMatrix4(getPartDesignMatrixMm(panelA));
  const size: Vec3 = [40, 40, 40];
  size[tAxis] = drawerWidth;
  size[pullAxis] = depth;
  size[vertAxis] = height;

  return {
    config: {
      ...cfg,
      height,
      depth,
      offsetPull,
      offsetVertical,
      pullTravel,
    },
    position: [round1(worldPos.x), round1(worldPos.y), round1(worldPos.z)],
    rotation: [...panelA.rotation] as Vec3,
    size,
    axes,
    innerGap,
    maxDepth: round1(maxDepth),
    maxHeight: round1(maxHeight),
  };
}

/**
 * Projects a candidate world position (mm) onto the two-panel drawer plane
 * to compute clamped pull & vertical offsets during 3D gizmo dragging.
 */
export function projectWorldPosToDrawerOffsets(
  panelA: Part,
  panelB: Part,
  worldPosMm: Vec3
): { offsetPull: number; offsetVertical: number } {
  const { pullAxis, vertAxis } = getDrawerLocalAxes(panelA);
  const { localCenterB, halfExtentsB } = getPanelBOrientedExtentsInA(
    panelA,
    panelB
  );

  const halfAPull = panelA.size[pullAxis] / 2;
  const centerBPull = localCenterB.getComponent(pullAxis);
  const halfBPull = halfExtentsB[pullAxis];
  const ovPullMin = Math.max(-halfAPull, centerBPull - halfBPull);
  const ovPullMax = Math.min(halfAPull, centerBPull + halfBPull);
  const overlapPullCenter =
    ovPullMax > ovPullMin ? (ovPullMin + ovPullMax) / 2 : centerBPull / 2;

  const halfAVert = panelA.size[vertAxis] / 2;
  const centerBVert = localCenterB.getComponent(vertAxis);
  const halfBVert = halfExtentsB[vertAxis];
  const ovVertMin = Math.max(-halfAVert, centerBVert - halfBVert);
  const ovVertMax = Math.min(halfAVert, centerBVert + halfBVert);
  const overlapVertCenter =
    ovVertMax > ovVertMin ? (ovVertMin + ovVertMax) / 2 : centerBVert / 2;

  const invMatA = getPartDesignMatrixMm(panelA).invert();
  const local = new THREE.Vector3(...worldPosMm).applyMatrix4(invMatA);

  return {
    offsetPull: round1(local.getComponent(pullAxis) - overlapPullCenter),
    offsetVertical: round1(local.getComponent(vertAxis) - overlapVertCenter),
  };
}

/**
 * Computes the clamped CabinetDoorConfig and exact world position, rotation, and size (mm)
 * so the cabinet door fits cleanly between panelA and panelB.
 */
export function computeCabinetDoorBetweenPanels(
  panelA: Part,
  panelB: Part,
  cfg: CabinetDoorConfig
): {
  config: CabinetDoorConfig;
  position: Vec3;
  rotation: Vec3;
  size: Vec3;
  axes: DrawerLocalAxes;
  innerGap: number;
  maxHeight: number;
} {
  const axes = getDrawerLocalAxes(panelA);
  const { tAxis, pullAxis, vertAxis } = axes;
  const { localCenterB, halfExtentsB } = getPanelBOrientedExtentsInA(
    panelA,
    panelB
  );

  const centerBT = localCenterB.getComponent(tAxis);
  const halfAT = panelA.size[tAxis] / 2;
  const halfBT = halfExtentsB[tAxis];

  const innerA = centerBT >= 0 ? halfAT : -halfAT;
  const innerB = centerBT >= 0 ? centerBT - halfBT : centerBT + halfBT;
  const innerGap = round1(
    centerBT >= 0 ? innerB - innerA : innerA - innerB
  );
  const midT = (innerA + innerB) / 2;
  const doorWidth = round1(Math.max(40, Math.abs(innerB - innerA)));

  // Overlap along pullAxis (cabinet depth)
  const halfAPull = panelA.size[pullAxis] / 2;
  const centerBPull = localCenterB.getComponent(pullAxis);
  const halfBPull = halfExtentsB[pullAxis];
  const ovPullMin = Math.max(-halfAPull, centerBPull - halfBPull);
  const ovPullMax = Math.min(halfAPull, centerBPull + halfBPull);
  const overlapPullSpan =
    ovPullMax > ovPullMin
      ? ovPullMax - ovPullMin
      : Math.min(panelA.size[pullAxis], halfBPull * 2);
  const overlapPullCenter =
    ovPullMax > ovPullMin ? (ovPullMin + ovPullMax) / 2 : centerBPull / 2;

  // Overlap along vertAxis (cabinet height)
  const halfAVert = panelA.size[vertAxis] / 2;
  const centerBVert = localCenterB.getComponent(vertAxis);
  const halfBVert = halfExtentsB[vertAxis];
  const ovVertMin = Math.max(-halfAVert, centerBVert - halfBVert);
  const ovVertMax = Math.min(halfAVert, centerBVert + halfBVert);
  const overlapVertSpan =
    ovVertMax > ovVertMin
      ? ovVertMax - ovVertMin
      : Math.min(panelA.size[vertAxis], halfBVert * 2);
  const overlapVertCenter =
    ovVertMax > ovVertMin ? (ovVertMin + ovVertMax) / 2 : centerBVert / 2;

  const maxHeight = Math.max(40, overlapVertSpan);
  const height = round1(clamp(cfg.height, 40, maxHeight));
  const thickness = round1(clamp(cfg.thickness, 8, 40));

  const maxOffVert = Math.max(0, (overlapVertSpan - height) / 2);
  const offsetVertical = round1(
    clamp(cfg.offsetVertical, -maxOffVert, maxOffVert)
  );

  const maxOffDepth = Math.max(0, overlapPullSpan - thickness);
  const offsetDepth = round1(
    clamp(cfg.offsetDepth, -maxOffDepth, maxOffDepth)
  );
  const maxOpenAngle = round1(clamp(cfg.maxOpenAngle, 10, 170));

  const baseDepthPos =
    overlapPullCenter + cfg.faceSign * (overlapPullSpan / 2 - thickness / 2);

  const localPos = new THREE.Vector3(0, 0, 0);
  localPos.setComponent(tAxis, midT);
  localPos.setComponent(pullAxis, baseDepthPos + offsetDepth);
  localPos.setComponent(vertAxis, overlapVertCenter + offsetVertical);

  const worldPos = localPos.applyMatrix4(getPartDesignMatrixMm(panelA));
  const size: Vec3 = [18, 18, 18];
  size[tAxis] = doorWidth;
  size[pullAxis] = thickness;
  size[vertAxis] = height;

  return {
    config: {
      ...cfg,
      height,
      thickness,
      offsetVertical,
      offsetDepth,
      maxOpenAngle,
    },
    position: [round1(worldPos.x), round1(worldPos.y), round1(worldPos.z)],
    rotation: [...panelA.rotation] as Vec3,
    size,
    axes,
    innerGap,
    maxHeight: round1(maxHeight),
  };
}

/**
 * Projects a candidate world position (mm) onto the two-panel cabinet door plane
 * to compute vertical & depth offsets during 3D gizmo dragging.
 */
export function projectWorldPosToCabinetDoorOffsets(
  panelA: Part,
  panelB: Part,
  cfg: CabinetDoorConfig,
  worldPosMm: Vec3
): { offsetVertical: number; offsetDepth: number } {
  const { pullAxis, vertAxis } = getDrawerLocalAxes(panelA);
  const { localCenterB, halfExtentsB } = getPanelBOrientedExtentsInA(
    panelA,
    panelB
  );

  const halfAPull = panelA.size[pullAxis] / 2;
  const centerBPull = localCenterB.getComponent(pullAxis);
  const halfBPull = halfExtentsB[pullAxis];
  const ovPullMin = Math.max(-halfAPull, centerBPull - halfBPull);
  const ovPullMax = Math.min(halfAPull, centerBPull + halfBPull);
  const overlapPullSpan =
    ovPullMax > ovPullMin
      ? ovPullMax - ovPullMin
      : Math.min(panelA.size[pullAxis], halfBPull * 2);
  const overlapPullCenter =
    ovPullMax > ovPullMin ? (ovPullMin + ovPullMax) / 2 : centerBPull / 2;

  const halfAVert = panelA.size[vertAxis] / 2;
  const centerBVert = localCenterB.getComponent(vertAxis);
  const halfBVert = halfExtentsB[vertAxis];
  const ovVertMin = Math.max(-halfAVert, centerBVert - halfBVert);
  const ovVertMax = Math.min(halfAVert, centerBVert + halfBVert);
  const overlapVertCenter =
    ovVertMax > ovVertMin ? (ovVertMin + ovVertMax) / 2 : centerBVert / 2;

  const baseDepthPos =
    overlapPullCenter + cfg.faceSign * (overlapPullSpan / 2 - cfg.thickness / 2);

  const invMatA = getPartDesignMatrixMm(panelA).invert();
  const local = new THREE.Vector3(...worldPosMm).applyMatrix4(invMatA);

  return {
    offsetVertical: round1(local.getComponent(vertAxis) - overlapVertCenter),
    offsetDepth: round1(local.getComponent(pullAxis) - baseDepthPos),
  };
}

export interface CabinetDoorLocalAxes {
  widthAxis: 0 | 1 | 2;
  depthAxis: 0 | 1 | 2;
  heightAxis: 0 | 1 | 2;
}

export interface PanelCutoutRect {
  /** Center offset along getPanelPlanarAxes(tAxis)[0] in mm */
  offsetU: number;
  /** Center offset along getPanelPlanarAxes(tAxis)[1] in mm */
  offsetV: number;
  /** Cutout size along getPanelPlanarAxes(tAxis)[0] in mm */
  sizeU: number;
  /** Cutout size along getPanelPlanarAxes(tAxis)[1] in mm */
  sizeV: number;
}

/**
 * Determines the cabinet door's local axes in its host panel's coordinate frame:
 * - 'between-panels' mode: widthAxis = panelA thickness axis, depthAxis = pull axis, heightAxis = vertical axis
 * - 'panel' mode: depthAxis = host panel thickness normal, heightAxis = most vertical planar axis (or V for horizontal panels), widthAxis = remaining planar axis
 */
export function getCabinetDoorLocalAxes(
  hostPanel: Part,
  cfg?: CabinetDoorConfig
): CabinetDoorLocalAxes {
  if (cfg?.mountMode === 'panel') {
    const depthAxis = detectPanelThicknessAxis(hostPanel);
    const [uAxis, vAxis] = getPanelPlanarAxes(depthAxis);
    const rotMat = new THREE.Matrix4().extractRotation(
      getPartDesignMatrixMm(hostPanel)
    );
    const dirU = new THREE.Vector3().setComponent(uAxis, 1).applyMatrix4(rotMat);
    const dirV = new THREE.Vector3().setComponent(vAxis, 1).applyMatrix4(rotMat);
    if (Math.abs(dirV.y) > Math.abs(dirU.y) + 1e-3) {
      return { widthAxis: uAxis, depthAxis, heightAxis: vAxis };
    }
    if (Math.abs(dirU.y) > Math.abs(dirV.y) + 1e-3) {
      return { widthAxis: vAxis, depthAxis, heightAxis: uAxis };
    }
    // Horizontal panel: uAxis (X) is width, vAxis (Z) is height/length
    return { widthAxis: uAxis, depthAxis, heightAxis: vAxis };
  }

  const { tAxis, pullAxis, vertAxis } = getDrawerLocalAxes(hostPanel);
  return { widthAxis: tAxis, depthAxis: pullAxis, heightAxis: vertAxis };
}

/**
 * Computes the clamped CabinetDoorConfig and exact world position, rotation, and size (mm)
 * for a flush inset cabinet door mounted directly inside a cutout on a single host panel.
 */
export function computeCabinetDoorOnPanel(
  hostPanel: Part,
  cfg: CabinetDoorConfig
): {
  config: CabinetDoorConfig;
  position: Vec3;
  rotation: Vec3;
  size: Vec3;
  axes: CabinetDoorLocalAxes;
  maxWidth: number;
  maxHeight: number;
} {
  const axes = getCabinetDoorLocalAxes(hostPanel, { ...cfg, mountMode: 'panel' });
  const { widthAxis, depthAxis, heightAxis } = axes;

  const hostSpanW = Math.max(40, hostPanel.size[widthAxis]);
  const hostSpanH = Math.max(40, hostPanel.size[heightAxis]);
  const hostThick = Math.max(6, hostPanel.size[depthAxis]);

  const maxWidth = round1(hostSpanW);
  const maxHeight = round1(hostSpanH);

  const width = round1(clamp(cfg.width ?? hostSpanW * 0.5, 40, maxWidth));
  const height = round1(clamp(cfg.height, 40, maxHeight));
  const thickness = round1(clamp(cfg.thickness || hostThick, 8, 40));

  const maxOffU = Math.max(0, (hostSpanW - width) / 2);
  const maxOffV = Math.max(0, (hostSpanH - height) / 2);
  const offsetU = round1(clamp(cfg.offsetU ?? 0, -maxOffU, maxOffU));
  const offsetV = round1(clamp(cfg.offsetV ?? 0, -maxOffV, maxOffV));
  const maxOpenAngle = round1(clamp(cfg.maxOpenAngle, 10, 170));

  const localPos = new THREE.Vector3(0, 0, 0);
  localPos.setComponent(widthAxis, offsetU);
  localPos.setComponent(heightAxis, offsetV);
  localPos.setComponent(depthAxis, 0);

  const worldPos = localPos.applyMatrix4(getPartDesignMatrixMm(hostPanel));

  const size: Vec3 = [18, 18, 18];
  size[widthAxis] = width;
  size[heightAxis] = height;
  size[depthAxis] = thickness;

  return {
    config: {
      ...cfg,
      mountMode: 'panel',
      panelAId: hostPanel.id,
      panelBId: '',
      width,
      height,
      thickness,
      offsetVertical: 0,
      offsetDepth: 0,
      offsetU,
      offsetV,
      maxOpenAngle,
    },
    position: [round1(worldPos.x), round1(worldPos.y), round1(worldPos.z)],
    rotation: [...hostPanel.rotation] as Vec3,
    size,
    axes,
    maxWidth,
    maxHeight,
  };
}

/**
 * Projects a candidate world position (mm) onto the single host panel plane
 * to compute (offsetU, offsetV) during 3D gizmo dragging.
 */
export function projectWorldPosToPanelCabinetDoorOffsets(
  hostPanel: Part,
  cfg: CabinetDoorConfig,
  worldPosMm: Vec3
): { offsetU: number; offsetV: number } {
  const { widthAxis, heightAxis } = getCabinetDoorLocalAxes(hostPanel, {
    ...cfg,
    mountMode: 'panel',
  });
  const invHostMat = getPartDesignMatrixMm(hostPanel).invert();
  const local = new THREE.Vector3(...worldPosMm).applyMatrix4(invHostMat);
  return {
    offsetU: round1(local.getComponent(widthAxis)),
    offsetV: round1(local.getComponent(heightAxis)),
  };
}

/**
 * Converts a single-panel cabinet door config into a PanelCutoutRect
 * aligned with getPanelPlanarAxes(detectPanelThicknessAxis(hostPanel)).
 */
export function getPanelCabinetDoorCutout(
  hostPanel: Part,
  cfg: CabinetDoorConfig
): PanelCutoutRect {
  const tAxis = detectPanelThicknessAxis(hostPanel);
  const [uAxis] = getPanelPlanarAxes(tAxis);
  const { widthAxis } = getCabinetDoorLocalAxes(hostPanel, {
    ...cfg,
    mountMode: 'panel',
  });
  const doorW = Math.max(40, cfg.width ?? hostPanel.size[widthAxis] * 0.5);
  const doorH = Math.max(40, cfg.height);
  const offU = cfg.offsetU ?? 0;
  const offV = cfg.offsetV ?? 0;

  if (widthAxis === uAxis) {
    return {
      offsetU: offU,
      offsetV: offV,
      sizeU: doorW,
      sizeV: doorH,
    };
  }
  return {
    offsetU: offV,
    offsetV: offU,
    sizeU: doorH,
    sizeV: doorW,
  };
}

/**
 * Returns the set of all part IDs connected to `startPartId` via 90° hinges
 * and/or rigid 'link' fasteners (undirected BFS).
 */
export function getConnectedAssemblyPartIds(
  startPartId: string,
  hinges: Hinge90[],
  fasteners: FastenerAnnotation[]
): Set<string> {
  const visited = new Set<string>([startPartId]);
  const queue = [startPartId];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const h of hinges) {
      if (h.partAId === cur && !visited.has(h.partBId)) {
        visited.add(h.partBId);
        queue.push(h.partBId);
      } else if (h.partBId === cur && !visited.has(h.partAId)) {
        visited.add(h.partAId);
        queue.push(h.partAId);
      }
    }
    for (const f of fasteners) {
      if (f.kind !== 'link' || !f.partBId) continue;
      if (f.partAId === cur && !visited.has(f.partBId)) {
        visited.add(f.partBId);
        queue.push(f.partBId);
      } else if (f.partBId === cur && !visited.has(f.partAId)) {
        visited.add(f.partAId);
        queue.push(f.partAId);
      }
    }
  }

  return visited;
}

/**
 * Computes a 90° hinge's world pivot in mm in design pose.
 */
export function getHingeDesignPivotMm(
  hinge: Hinge90,
  partsById: Map<string, Part>
): THREE.Vector3 {
  const partA = partsById.get(hinge.partAId);
  if (!partA) return new THREE.Vector3(0, 0, 0);
  const matA = getPartDesignMatrixMm(partA);
  return new THREE.Vector3(...hinge.pivotLocalA).applyMatrix4(matA);
}

/**
 * Computes the world-space rotation axis unit vector of a Hinge90 (90° or 180°) in design mode.
 * Uses exact `axisLocalA` transformed by partA when available (e.g. 180° parallel connector),
 * otherwise falls back to cardinal `axis` + `direction`.
 */
export function getHingeDesignAxis(
  hinge: Hinge90,
  partsById: Map<string, Part>
): THREE.Vector3 {
  if (hinge.axisLocalA) {
    const partA = partsById.get(hinge.partAId);
    if (partA) {
      const matA = getPartDesignMatrixMm(partA);
      const normalMatA = new THREE.Matrix3().setFromMatrix4(matA);
      const v = new THREE.Vector3(...hinge.axisLocalA)
        .applyMatrix3(normalMatA)
        .normalize();
      if (v.lengthSq() > 1e-6) return v;
    }
  }
  return getAxisVector(hinge.axis, hinge.direction ?? 1);
}

/**
 * Computes the two end positions (mm) along the connecting edge of a 180° parallel connector
 * in design mode, so the connector can be rendered at both ends of the aluminum profiles.
 */
export function getHinge180EndPointsDesignMm(
  hinge: Hinge90,
  partsById: Map<string, Part>
): [THREE.Vector3, THREE.Vector3] | undefined {
  if (hinge.maxAngle !== 180) return undefined;
  const partA = partsById.get(hinge.partAId);
  const partB = partsById.get(hinge.partBId);
  if (!partA || !partB) return undefined;

  const pivot = getHingeDesignPivotMm(hinge, partsById);
  const u = getHingeDesignAxis(hinge, partsById).clone().normalize();
  const cA = new THREE.Vector3(...partA.position);
  const cB = new THREE.Vector3(...partB.position);

  const halfAU = partA.size[0] / 2;
  const halfBU = partB.size[0] / 2;
  const cAU = cA.dot(u);
  const cBU = cB.dot(u);

  const ovMinU = Math.max(cAU - halfAU, cBU - halfBU);
  const ovMaxU = Math.min(cAU + halfAU, cBU + halfBU);

  const endMinU = ovMinU < ovMaxU ? ovMinU : cAU - halfAU;
  const endMaxU = ovMinU < ovMaxU ? ovMaxU : cAU + halfAU;
  const pU = pivot.dot(u);

  const end1 = pivot.clone().addScaledVector(u, endMinU - pU);
  const end2 = pivot.clone().addScaledVector(u, endMaxU - pU);
  return [end1, end2];
}

export interface Hinge180ParallelAlignmentResult {
  pivotLocalA: Vec3;
  axis: AxisKey;
  direction: 1 | -1;
  axisLocalA: Vec3;
  edgeSide: 1 | -1;
  edgeLabels: { pos: string; neg: string };
}

function worldDirToEdgeLabel(v: THREE.Vector3): string {
  const ax = Math.abs(v.x);
  const ay = Math.abs(v.y);
  const az = Math.abs(v.z);
  if (ay >= ax && ay >= az) {
    return v.y >= 0 ? '上侧连接边 (+Y)' : '下侧连接边 (-Y)';
  }
  if (ax >= ay && ax >= az) {
    return v.x >= 0 ? '右侧连接边 (+X)' : '左侧连接边 (-X)';
  }
  return v.z >= 0 ? '后侧连接边 (+Z)' : '前侧连接边 (-Z)';
}

/**
 * Computes a 180° parallel-profile hinge along one of the two long connecting edges
 * (`edgeSide = 1` or `-1`) between two parallel aluminum profiles.
 * Returns `null` if the two profiles are NOT parallel.
 */
export function computeHinge180ParallelAlignment(
  partA: Part,
  partB: Part,
  edgeSide: 1 | -1 = 1
): Hinge180ParallelAlignmentResult | null {
  const matA = getPartDesignMatrixMm(partA);
  const matB = getPartDesignMatrixMm(partB);

  const rotA = new THREE.Matrix4().extractRotation(matA);
  const rotB = new THREE.Matrix4().extractRotation(matB);

  const dirA = new THREE.Vector3(1, 0, 0).applyMatrix4(rotA).normalize();
  const dirB = new THREE.Vector3(1, 0, 0).applyMatrix4(rotB).normalize();

  // Strictly require two parallel aluminum profiles
  if (Math.abs(dirA.dot(dirB)) < 0.98) {
    return null;
  }

  const u = dirA.clone().normalize();
  const centerA = new THREE.Vector3(...partA.position);
  const centerB = new THREE.Vector3(...partB.position);
  const delta = centerB.clone().sub(centerA);

  const lateral = delta.clone().addScaledVector(u, -delta.dot(u));
  let v: THREE.Vector3;
  if (lateral.length() > 1e-2) {
    v = lateral.clone().normalize();
  } else {
    // Fallback if centers are collinear
    const fallback =
      Math.abs(u.y) < 0.8
        ? new THREE.Vector3(0, 1, 0)
        : new THREE.Vector3(1, 0, 0);
    v = fallback.addScaledVector(u, -fallback.dot(u)).normalize();
  }

  const w = new THREE.Vector3().crossVectors(u, v).normalize();

  // 1. Midpoint along length axis u (shared overlap of A and B)
  const halfAU = partA.size[0] / 2;
  const halfBU = partB.size[0] / 2;
  const cAU = centerA.dot(u);
  const cBU = centerB.dot(u);
  const ovMinU = Math.max(cAU - halfAU, cBU - halfBU);
  const ovMaxU = Math.min(cAU + halfAU, cBU + halfBU);
  const pU =
    ovMinU <= ovMaxU
      ? (ovMinU + ovMaxU) / 2
      : clamp(cBU, cAU - halfAU, cAU + halfAU);
  const uOffset = pU - cAU;

  // 2. Contacting face plane along separation axis v
  const halfAV = getPartHalfExtentAlongWorldDir(partA, v);
  const halfBV = getPartHalfExtentAlongWorldDir(partB, v);
  const dV = delta.dot(v);
  const vOffset = (dV + halfAV - halfBV) / 2;

  // 3. Two connecting edges along w (+w edge for edgeSide=+1, -w edge for edgeSide=-1)
  const halfAW = getPartHalfExtentAlongWorldDir(partA, w);
  const halfBW = getPartHalfExtentAlongWorldDir(partB, w);
  const cAW = centerA.dot(w);
  const cBW = centerB.dot(w);
  const aMinW = cAW - halfAW;
  const aMaxW = cAW + halfAW;
  const bMinW = cBW - halfBW;
  const bMaxW = cBW + halfBW;
  const ovMinW = Math.max(aMinW, bMinW);
  const ovMaxW = Math.min(aMaxW, bMaxW);

  let pW: number;
  if (ovMinW <= ovMaxW) {
    pW = edgeSide === 1 ? ovMaxW : ovMinW;
  } else {
    pW = edgeSide === 1 ? aMaxW : aMinW;
  }
  const wOffset = pW - cAW;

  const pivotWorld = centerA
    .clone()
    .addScaledVector(u, uOffset)
    .addScaledVector(v, vOffset)
    .addScaledVector(w, wOffset);

  const invA = matA.clone().invert();
  const localPivot = pivotWorld.clone().applyMatrix4(invA);

  // Rotation axis is along +u for edgeSide=+1 (folds +v toward +w -> -v),
  // and along -u for edgeSide=-1 (folds +v toward -w -> -v).
  const axisWorld = u.clone().multiplyScalar(edgeSide);
  const { axis, direction } = vecToAxisAndDir(axisWorld);
  const axisLocalA: Vec3 = [edgeSide, 0, 0];

  return {
    pivotLocalA: [
      round1(localPivot.x),
      round1(localPivot.y),
      round1(localPivot.z),
    ],
    axis,
    direction,
    axisLocalA,
    edgeSide,
    edgeLabels: {
      pos: worldDirToEdgeLabel(w),
      neg: worldDirToEdgeLabel(w.clone().negate()),
    },
  };
}

export interface Hinge90AlignmentResult {
  pivotLocalA: Vec3;
  axis: AxisKey;
  direction: 1 | -1;
  designAngle: 0 | 90;
  alignmentMode: 'parallel-end' | 'perpendicular-edge';
}

function vecToAxisAndDir(v: THREE.Vector3): { axis: AxisKey; direction: 1 | -1 } {
  const ax = Math.abs(v.x);
  const ay = Math.abs(v.y);
  const az = Math.abs(v.z);
  if (ax >= ay && ax >= az) {
    return { axis: 'x', direction: v.x >= 0 ? 1 : -1 };
  }
  if (ay >= ax && ay >= az) {
    return { axis: 'y', direction: v.y >= 0 ? 1 : -1 };
  }
  return { axis: 'z', direction: v.z >= 0 ? 1 : -1 };
}

function round1(n: number): number {
  return Math.round(n * 10) / 10 + 0;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000 + 0;
}

/**
 * Computes the half-extent (mm) of a Part along an arbitrary world-space unit direction vector.
 * Accurately handles rectangular cross-sections like 3060 aluminum profiles in any orientation.
 */
export function getPartHalfExtentAlongWorldDir(
  part: Part,
  worldUnitDir: THREE.Vector3
): number {
  const mat = getPartDesignMatrixMm(part);
  const invRot = new THREE.Matrix4().extractRotation(mat).invert();
  const localDir = worldUnitDir.clone().applyMatrix4(invRot).normalize();
  return (
    Math.abs(localDir.x) * (part.size[0] / 2) +
    Math.abs(localDir.y) * (part.size[1] / 2) +
    Math.abs(localDir.z) * (part.size[2] / 2)
  );
}

/**
 * Computes 90° hinge placement (pivot, axis, direction, designAngle) between partA and partB
 * WITHOUT moving or rotating either profile:
 * Angle convention: 0° = collinear/parallel, 90° = perpendicular.
 * - Parallel profiles (同方向): pivot on partA's end edge facing partB, designAngle = 0°.
 * - Perpendicular profiles (相互垂直): pivot on the inner contacting edge (pU = dU - halfBU, pV = +halfAV)
 *   so that rotating from 90° to 0° aligns both profiles' cross-sections flush.
 */
export function computeHinge90Alignment(
  partA: Part,
  partB: Part
): Hinge90AlignmentResult {
  const matA = getPartDesignMatrixMm(partA);
  const matB = getPartDesignMatrixMm(partB);

  const rotA = new THREE.Matrix4().extractRotation(matA);
  const rotB = new THREE.Matrix4().extractRotation(matB);

  const dirA = new THREE.Vector3(1, 0, 0).applyMatrix4(rotA).normalize();
  const dirB = new THREE.Vector3(1, 0, 0).applyMatrix4(rotB).normalize();

  const centerA = new THREE.Vector3(...partA.position);
  const centerB = new THREE.Vector3(...partB.position);
  const delta = centerB.clone().sub(centerA);

  const halfA = partA.size[0] / 2;

  const dotAB = Math.abs(dirA.dot(dirB));
  const invA = matA.clone().invert();

  const computePivotWOffset = (w: THREE.Vector3): number => {
    const halfAW = getPartHalfExtentAlongWorldDir(partA, w);
    const halfBW = getPartHalfExtentAlongWorldDir(partB, w);
    const cAW = centerA.dot(w);
    const cBW = centerB.dot(w);
    const aMin = cAW - halfAW;
    const aMax = cAW + halfAW;
    const bMin = cBW - halfBW;
    const bMax = cBW + halfBW;
    const ovMin = Math.max(aMin, bMin);
    const ovMax = Math.min(aMax, bMax);
    const pW = ovMin <= ovMax ? (ovMin + ovMax) / 2 : clamp(cBW, aMin, aMax);
    return pW - cAW;
  };

  // Case 1: Parallel (同方向) -> 保持当前位置不自动对齐，默认角度 0°（展开态），0° -> 90° 折叠
  if (dotAB >= 0.7) {
    const endSignA = delta.dot(dirA) >= 0 ? 1 : -1;
    const u = dirA.clone().multiplyScalar(endSignA);

    const lateral = delta.clone().addScaledVector(u, -delta.dot(u));
    let v: THREE.Vector3;
    if (lateral.length() > 5) {
      const { axis: latAxis, direction: latDir } = vecToAxisAndDir(lateral);
      v = getAxisVector(latAxis, latDir);
      if (Math.abs(v.dot(u)) > 0.5) {
        v =
          Math.abs(u.y) < 0.8
            ? new THREE.Vector3(0, 1, 0)
            : new THREE.Vector3(1, 0, 0);
      }
    } else {
      v =
        Math.abs(u.y) < 0.8
          ? new THREE.Vector3(0, 1, 0)
          : new THREE.Vector3(1, 0, 0);
    }
    v.addScaledVector(u, -v.dot(u)).normalize();

    const w = new THREE.Vector3().crossVectors(u, v).normalize();
    const halfAV = getPartHalfExtentAlongWorldDir(partA, v);
    const wOffset = computePivotWOffset(w);

    const pivotWorld = centerA
      .clone()
      .addScaledVector(u, halfA)
      .addScaledVector(v, halfAV)
      .addScaledVector(w, wOffset);

    const localPivot = pivotWorld.clone().applyMatrix4(invA);
    const { axis, direction } = vecToAxisAndDir(w);

    return {
      pivotLocalA: [
        round1(localPivot.x),
        round1(localPivot.y),
        round1(localPivot.z),
      ],
      axis,
      direction,
      designAngle: 0,
      alignmentMode: 'parallel-end',
    };
  }

  // Case 2: Perpendicular (相互垂直) -> 保持当前位置不自动对齐，旋转中心放在两根型材的接触边上，
  // 使得旋转至 0° 时两根型材截面完全对齐（pU = dU - halfBU, pV = +halfAV）
  const dirBOrtho = dirB.clone().addScaledVector(dirA, -dirB.dot(dirA));
  if (dirBOrtho.lengthSq() < 1e-4) {
    const fallback =
      Math.abs(dirA.x) < 0.8
        ? new THREE.Vector3(1, 0, 0)
        : new THREE.Vector3(0, 0, 1);
    dirBOrtho.copy(fallback).addScaledVector(dirA, -fallback.dot(dirA));
  }
  dirBOrtho.normalize();

  const endSignA = delta.dot(dirA) >= 0 ? 1 : -1;
  const sideSignB = delta.dot(dirBOrtho) >= 0 ? 1 : -1;

  const u = dirA.clone().multiplyScalar(endSignA);
  const v = dirBOrtho.clone().multiplyScalar(sideSignB);
  const w = new THREE.Vector3().crossVectors(u, v).normalize();

  const halfAV = getPartHalfExtentAlongWorldDir(partA, v);
  const halfBU = getPartHalfExtentAlongWorldDir(partB, u);
  const dU = delta.dot(u);
  const pU = dU - halfBU;
  const pV = halfAV;
  const wOffset = computePivotWOffset(w);

  const pivotWorld = centerA
    .clone()
    .addScaledVector(u, pU)
    .addScaledVector(v, pV)
    .addScaledVector(w, wOffset);

  const localPivot = pivotWorld.clone().applyMatrix4(invA);

  // Axis is +w: at designAngle = 90° delta = 0° (perpendicular);
  // at currentAngle = 0° delta = -90° around +w, mapping v -> +u and aligning partB's cross-section flush with partA!
  const { axis, direction } = vecToAxisAndDir(w);

  return {
    pivotLocalA: [
      round1(localPivot.x),
      round1(localPivot.y),
      round1(localPivot.z),
    ],
    axis,
    direction,
    designAngle: 90,
    alignmentMode: 'perpendicular-edge',
  };
}

export interface RigidGroup {
  id: string;
  partIds: string[];
  isFixedToVan: boolean;
  parentGroupId: string | null;
  parentHingeId: string | null;
}

export interface OrientedHinge {
  hinge: Hinge90;
  parentGroupId: string;
  childGroupId: string;
  /** +1 when rotatingPart === 'B' (partA stationary, partB rotates), -1 when rotatingPart === 'A' */
  sign: 1 | -1;
  isLocked: boolean;
  pivotDesignMm: THREE.Vector3;
  axisDesign: THREE.Vector3;
}

export interface KinematicGraph {
  groupsById: Map<string, RigidGroup>;
  partToGroupId: Map<string, string>;
  orientedHingesById: Map<string, OrientedHinge>;
  bfsOrder: string[];
}

export interface SolvedPartPose {
  positionMm: Vec3;
  quaternion: [number, number, number, number];
}

export interface SolvedHingePose {
  hingeId: string;
  pivotWorldMm: THREE.Vector3;
  axisWorld: THREE.Vector3;
  endPointsWorldMm?: [THREE.Vector3, THREE.Vector3];
  currentAngle: number;
  isLocked: boolean;
}

export interface SolvedProfilePivotPose {
  pivotId: string;
  pivotWorldMm: THREE.Vector3;
  axisWorld: THREE.Vector3;
  startWorldMm: THREE.Vector3;
  endWorldMm: THREE.Vector3;
  lengthMm: number;
  currentAngle: number;
  isLocked: boolean;
}

export interface SolvedAssembly {
  graph: KinematicGraph;
  partPoses: Map<string, SolvedPartPose>;
  hingePoses: Map<string, SolvedHingePose>;
  profilePivotPoses: Map<string, SolvedProfilePivotPose>;
  groupDeltaMatrices: Map<string, THREE.Matrix4>;
}

/**
 * Returns the local cross-section offset (mm) of a ProfilePivot anchor on an aluminum profile.
 * Profile local X = length, Y = section height, Z = section depth.
 */
export function getProfilePivotLocalOffsetMm(
  part: Part,
  anchor: ProfilePivotAnchor
): THREE.Vector3 {
  const hy = part.size[1] / 2;
  const hz = part.size[2] / 2;
  switch (anchor) {
    case 'posY-posZ':
      return new THREE.Vector3(0, hy, hz);
    case 'posY-negZ':
      return new THREE.Vector3(0, hy, -hz);
    case 'negY-posZ':
      return new THREE.Vector3(0, -hy, hz);
    case 'negY-negZ':
      return new THREE.Vector3(0, -hy, -hz);
    case 'center':
    default:
      return new THREE.Vector3(0, 0, 0);
  }
}

/**
 * Computes the world-space rotation axis midpoint, unit direction (profile local +X),
 * and axis endpoints along the profile length (mm) for a ProfilePivot.
 */
export function getProfilePivotWorldPoseMm(
  pivot: ProfilePivot,
  part: Part,
  deltaMatMm?: THREE.Matrix4
): {
  pivotWorldMm: THREE.Vector3;
  axisWorld: THREE.Vector3;
  startWorldMm: THREE.Vector3;
  endWorldMm: THREE.Vector3;
  lengthMm: number;
} {
  const designMat = getPartDesignMatrixMm(part);
  const worldMat = deltaMatMm
    ? new THREE.Matrix4().multiplyMatrices(deltaMatMm, designMat)
    : designMat;

  const localOffset = getProfilePivotLocalOffsetMm(part, pivot.anchor);
  const halfLen = part.size[0] / 2;

  const pivotWorldMm = localOffset.clone().applyMatrix4(worldMat);
  const startWorldMm = new THREE.Vector3(-halfLen, localOffset.y, localOffset.z).applyMatrix4(
    worldMat
  );
  const endWorldMm = new THREE.Vector3(halfLen, localOffset.y, localOffset.z).applyMatrix4(
    worldMat
  );

  const normalMat = new THREE.Matrix3().setFromMatrix4(worldMat);
  const axisWorld = new THREE.Vector3(1, 0, 0).applyMatrix3(normalMat).normalize();

  return {
    pivotWorldMm,
    axisWorld,
    startWorldMm,
    endWorldMm,
    lengthMm: part.size[0],
  };
}

/**
 * Builds the directed rigid-body + 90° hinge kinematic graph.
 * Each Hinge90 explicitly specifies `rotatingPart: 'A' | 'B'`, defining the directed edge
 * stationaryGroup -> rotatingGroup. Non-hinged groups remain stationary in assembly mode.
 */
export function buildKinematicGraph(
  parts: Part[],
  hinges: Hinge90[],
  fasteners: FastenerAnnotation[]
): KinematicGraph {
  const partsById = new Map<string, Part>();
  parts.forEach((p) => partsById.set(p.id, p));

  // 1. Union-Find for rigid fastener links
  const parent = new Map<string, string>();
  parts.forEach((p) => parent.set(p.id, p.id));

  const find = (id: string): string => {
    let cur = id;
    while (parent.get(cur) !== cur) {
      cur = parent.get(cur)!;
    }
    let walk = id;
    while (walk !== cur) {
      const next = parent.get(walk)!;
      parent.set(walk, cur);
      walk = next;
    }
    return cur;
  };

  const union = (a: string, b: string) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(rb, ra);
  };

  for (const f of fasteners) {
    if (
      f.kind === 'link' &&
      f.partBId &&
      partsById.has(f.partAId) &&
      partsById.has(f.partBId)
    ) {
      union(f.partAId, f.partBId);
    }
  }

  // Embedded slide rails & between-panel drawers follow their host panel in assembly mode
  for (const p of parts) {
    if (
      p.type === 'slide-rail' &&
      p.slideRailConfig &&
      partsById.has(p.slideRailConfig.hostPanelId)
    ) {
      union(p.id, p.slideRailConfig.hostPanelId);
    } else if (
      p.type === 'drawer' &&
      p.drawerConfig &&
      partsById.has(p.drawerConfig.panelAId)
    ) {
      union(p.id, p.drawerConfig.panelAId);
    } else if (
      p.type === 'cabinet-door' &&
      p.cabinetDoorConfig &&
      partsById.has(p.cabinetDoorConfig.panelAId)
    ) {
      union(p.id, p.cabinetDoorConfig.panelAId);
    } else if (
      p.type === 'socket-86' &&
      p.socket86Config &&
      partsById.has(p.socket86Config.hostPanelId)
    ) {
      union(p.id, p.socket86Config.hostPanelId);
    } else if (
      p.type === 'sink' &&
      p.sinkConfig &&
      partsById.has(p.sinkConfig.hostPanelId)
    ) {
      union(p.id, p.sinkConfig.hostPanelId);
    }
  }

  const groupsMap = new Map<string, string[]>();
  const partToGroupId = new Map<string, string>();
  for (const p of parts) {
    const root = find(p.id);
    const groupId = `grp_${root}`;
    partToGroupId.set(p.id, groupId);
    if (!groupsMap.has(groupId)) groupsMap.set(groupId, []);
    groupsMap.get(groupId)!.push(p.id);
  }

  const fixedGroupIds = new Set<string>();
  for (const f of fasteners) {
    if (f.kind === 'van' && partsById.has(f.partAId)) {
      const gid = partToGroupId.get(f.partAId);
      if (gid) fixedGroupIds.add(gid);
    }
  }
  for (const p of parts) {
    if (
      p.type === 'socket-86' &&
      (p.socket86Config?.hostKind === 'van-left' ||
        p.socket86Config?.hostKind === 'van-right')
    ) {
      const gid = partToGroupId.get(p.id);
      if (gid) fixedGroupIds.add(gid);
    }
  }

  const groupsById = new Map<string, RigidGroup>();
  for (const [gid, partIds] of groupsMap.entries()) {
    groupsById.set(gid, {
      id: gid,
      partIds,
      isFixedToVan: fixedGroupIds.has(gid),
      parentGroupId: null,
      parentHingeId: null,
    });
  }

  // 2. Build directed hinge edges according to hinge.rotatingPart ('A' or 'B')
  const childrenAdj = new Map<string, Array<{ childGroupId: string; hingeId: string }>>();
  const inDegree = new Map<string, number>();
  for (const gid of groupsById.keys()) {
    childrenAdj.set(gid, []);
    inDegree.set(gid, 0);
  }

  const orientedHingesById = new Map<string, OrientedHinge>();

  for (const h of hinges) {
    if (!partsById.has(h.partAId) || !partsById.has(h.partBId)) continue;
    const gA = partToGroupId.get(h.partAId)!;
    const gB = partToGroupId.get(h.partBId)!;
    const pivotDesignMm = getHingeDesignPivotMm(h, partsById);
    const axisDesign = getHingeDesignAxis(h, partsById);

    const rotSide = h.rotatingPart === 'A' ? 'A' : 'B';
    const parentGroupId = rotSide === 'B' ? gA : gB;
    const childGroupId = rotSide === 'B' ? gB : gA;
    const sign: 1 | -1 = rotSide === 'B' ? 1 : -1;

    const childGroup = groupsById.get(childGroupId)!;

    // Lock hinge if both sides are in the same rigid group, or child is fixed to van, or child already has a parent hinge
    const isLocked =
      gA === gB ||
      childGroup.isFixedToVan ||
      childGroup.parentHingeId !== null;

    orientedHingesById.set(h.id, {
      hinge: h,
      parentGroupId,
      childGroupId,
      sign,
      isLocked,
      pivotDesignMm,
      axisDesign,
    });

    if (!isLocked) {
      childGroup.parentGroupId = parentGroupId;
      childGroup.parentHingeId = h.id;
      childrenAdj.get(parentGroupId)!.push({ childGroupId, hingeId: h.id });
      inDegree.set(childGroupId, (inDegree.get(childGroupId) ?? 0) + 1);
    }
  }

  // 3. Topological BFS order from all stationary root groups (inDegree === 0)
  const bfsOrder: string[] = [];
  const visited = new Set<string>();
  const queue: string[] = [];

  for (const [gid, deg] of inDegree.entries()) {
    if (deg === 0) {
      visited.add(gid);
      queue.push(gid);
    }
  }

  while (queue.length > 0) {
    const cur = queue.shift()!;
    bfsOrder.push(cur);
    for (const edge of childrenAdj.get(cur) || []) {
      if (!visited.has(edge.childGroupId)) {
        visited.add(edge.childGroupId);
        queue.push(edge.childGroupId);
      }
    }
  }

  // Handle any disconnected cycle defensively by marking remaining nodes stationary
  for (const gid of groupsById.keys()) {
    if (!visited.has(gid)) {
      const grp = groupsById.get(gid)!;
      if (grp.parentHingeId) {
        const oh = orientedHingesById.get(grp.parentHingeId);
        if (oh) oh.isLocked = true;
        grp.parentHingeId = null;
        grp.parentGroupId = null;
      }
      bfsOrder.push(gid);
    }
  }

  return {
    groupsById,
    partToGroupId,
    orientedHingesById,
    bfsOrder,
  };
}

/**
 * Solves forward kinematics for all parts, 90° hinges (0° ~ 90°),
 * and aluminum profile cross-section pivots (-180° ~ 180°) in assembly mode.
 * Only hinged/pivoted subtrees rotate; all other groups remain stationary.
 */
export function solveForwardKinematics(
  graph: KinematicGraph,
  parts: Part[],
  hingeAngles: Record<string, number>,
  profilePivots: ProfilePivot[] = [],
  profilePivotAngles: Record<string, number> = {}
): SolvedAssembly {
  const partsById = new Map<string, Part>();
  for (const p of parts) partsById.set(p.id, p);

  // Index profile pivots by rigid group ID
  const pivotsByGroupId = new Map<string, ProfilePivot[]>();
  for (const pv of profilePivots) {
    if (!partsById.has(pv.partId)) continue;
    const gid = graph.partToGroupId.get(pv.partId);
    if (!gid) continue;
    const list = pivotsByGroupId.get(gid) ?? [];
    list.push(pv);
    pivotsByGroupId.set(gid, list);
  }

  const groupDeltaMatrices = new Map<string, THREE.Matrix4>();

  for (const gid of graph.bfsOrder) {
    const group = graph.groupsById.get(gid)!;
    let groupMat: THREE.Matrix4;

    if (group.parentGroupId && group.parentHingeId) {
      const parentMat =
        groupDeltaMatrices.get(group.parentGroupId) ?? new THREE.Matrix4();
      const oh = graph.orientedHingesById.get(group.parentHingeId);
      if (!oh || oh.isLocked) {
        groupMat = parentMat.clone();
      } else {
        const currentAngle = clamp(
          hingeAngles[oh.hinge.id] ?? oh.hinge.designAngle,
          0,
          oh.hinge.maxAngle ?? 90
        );
        const deltaRad = degToRad(
          (currentAngle - oh.hinge.designAngle) * oh.sign
        );

        const tPos = new THREE.Matrix4().makeTranslation(
          oh.pivotDesignMm.x,
          oh.pivotDesignMm.y,
          oh.pivotDesignMm.z
        );
        const tNeg = new THREE.Matrix4().makeTranslation(
          -oh.pivotDesignMm.x,
          -oh.pivotDesignMm.y,
          -oh.pivotDesignMm.z
        );
        const rot = new THREE.Matrix4().makeRotationAxis(
          oh.axisDesign,
          deltaRad
        );
        const localPivotRot = new THREE.Matrix4()
          .multiplyMatrices(tPos, rot)
          .multiply(tNeg);

        groupMat = new THREE.Matrix4().multiplyMatrices(
          parentMat,
          localPivotRot
        );
      }
    } else {
      groupMat = new THREE.Matrix4();
    }

    // Apply any unlocked ProfilePivot axial rotations belonging to this rigid group
    const groupPivots = pivotsByGroupId.get(gid);
    if (groupPivots && !group.isFixedToVan) {
      for (const pv of groupPivots) {
        const part = partsById.get(pv.partId);
        if (!part) continue;
        const currentAngle = clamp(
          profilePivotAngles[pv.id] ?? pv.designAngle,
          -180,
          180
        );
        const deltaRad = degToRad(currentAngle - pv.designAngle);
        if (Math.abs(deltaRad) < 1e-9) continue;

        const { pivotWorldMm, axisWorld } = getProfilePivotWorldPoseMm(pv, part);
        const tPos = new THREE.Matrix4().makeTranslation(
          pivotWorldMm.x,
          pivotWorldMm.y,
          pivotWorldMm.z
        );
        const tNeg = new THREE.Matrix4().makeTranslation(
          -pivotWorldMm.x,
          -pivotWorldMm.y,
          -pivotWorldMm.z
        );
        const rot = new THREE.Matrix4().makeRotationAxis(axisWorld, deltaRad);
        const localSpinRot = new THREE.Matrix4()
          .multiplyMatrices(tPos, rot)
          .multiply(tNeg);

        groupMat = new THREE.Matrix4().multiplyMatrices(groupMat, localSpinRot);
      }
    }

    groupDeltaMatrices.set(gid, groupMat);
  }

  const partPoses = new Map<string, SolvedPartPose>();
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const scale = new THREE.Vector3();

  for (const part of parts) {
    const gid = graph.partToGroupId.get(part.id);
    const deltaMat =
      (gid && groupDeltaMatrices.get(gid)) || new THREE.Matrix4();
    const designMat = getPartDesignMatrixMm(part);
    const worldMat = new THREE.Matrix4().multiplyMatrices(deltaMat, designMat);
    worldMat.decompose(pos, quat, scale);
    partPoses.set(part.id, {
      positionMm: [pos.x, pos.y, pos.z],
      quaternion: [quat.x, quat.y, quat.z, quat.w],
    });
  }

  const hingePoses = new Map<string, SolvedHingePose>();
  const normalMat = new THREE.Matrix3();
  for (const [hid, oh] of graph.orientedHingesById.entries()) {
    const parentMat =
      groupDeltaMatrices.get(oh.parentGroupId) ?? new THREE.Matrix4();
    const pivotWorldMm = oh.pivotDesignMm.clone().applyMatrix4(parentMat);
    normalMat.setFromMatrix4(parentMat);
    const axisWorld = oh.axisDesign
      .clone()
      .applyMatrix3(normalMat)
      .normalize();
    const currentAngle = clamp(
      hingeAngles[hid] ?? oh.hinge.designAngle,
      0,
      oh.hinge.maxAngle ?? 90
    );
    const endDesign = getHinge180EndPointsDesignMm(oh.hinge, partsById);
    const endPointsWorldMm: [THREE.Vector3, THREE.Vector3] | undefined = endDesign
      ? [
          endDesign[0].clone().applyMatrix4(parentMat),
          endDesign[1].clone().applyMatrix4(parentMat),
        ]
      : undefined;
    hingePoses.set(hid, {
      hingeId: hid,
      pivotWorldMm,
      axisWorld,
      endPointsWorldMm,
      currentAngle,
      isLocked: oh.isLocked,
    });
  }

  const profilePivotPoses = new Map<string, SolvedProfilePivotPose>();
  for (const pv of profilePivots) {
    const part = partsById.get(pv.partId);
    if (!part) continue;
    const gid = graph.partToGroupId.get(pv.partId);
    const group = gid ? graph.groupsById.get(gid) : undefined;
    const deltaMat =
      (gid && groupDeltaMatrices.get(gid)) || new THREE.Matrix4();
    const pose = getProfilePivotWorldPoseMm(pv, part, deltaMat);
    const currentAngle = clamp(
      profilePivotAngles[pv.id] ?? pv.designAngle,
      -180,
      180
    );
    profilePivotPoses.set(pv.id, {
      pivotId: pv.id,
      pivotWorldMm: pose.pivotWorldMm,
      axisWorld: pose.axisWorld,
      startWorldMm: pose.startWorldMm,
      endWorldMm: pose.endWorldMm,
      lengthMm: pose.lengthMm,
      currentAngle,
      isLocked: Boolean(group?.isFixedToVan),
    });
  }

  return {
    graph,
    partPoses,
    hingePoses,
    profilePivotPoses,
    groupDeltaMatrices,
  };
}

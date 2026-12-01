import * as THREE from 'three';
import {
  AxisKey,
  FastenerAnnotation,
  Hinge90,
  Part,
  SlideRailConfig,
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
    position: [round1(pos.x), round1(pos.y), round1(pos.z)],
    rotation: [
      round1(radToDeg(euler.x)),
      round1(radToDeg(euler.y)),
      round1(radToDeg(euler.z)),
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

export interface Hinge90AlignmentResult {
  alignedPositionB: Vec3;
  alignedRotationB: Vec3;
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
  return Math.round(n * 10) / 10;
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
 * Computes auto-alignment for partB relative to partA when adding a 90° hinge (0° ~ 90°):
 * Angle convention: 0° = collinear end-to-end, 90° = perpendicular shared-edge.
 * - Parallel profiles (同方向): aligns end-to-end with cross-sections flush, designAngle = 0°.
 *   Rotating 0° -> 90° folds cleanly to 90° perpendicular.
 * - Perpendicular profiles (相互垂直): aligns a shared cross-section edge, designAngle = 90°.
 *   Rotating 90° -> 0° unfolds cleanly into exact end-to-end collinearity with 100% aligned cross-sections.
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
  const halfB = partB.size[0] / 2;

  const dotAB = Math.abs(dirA.dot(dirB));
  const invA = matA.clone().invert();

  // Case 1: Parallel (同方向) -> 端面对齐，默认角度 0°（展开态），0° -> 90° 折叠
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
    const alignedPartBPreview: Part = { ...partB, rotation: [...partA.rotation] as Vec3 };
    const halfBV = getPartHalfExtentAlongWorldDir(alignedPartBPreview, v);

    const pivotWorld = centerA
      .clone()
      .addScaledVector(u, halfA)
      .addScaledVector(v, halfAV);

    const newCenterB = centerA
      .clone()
      .addScaledVector(u, halfA + halfB)
      .addScaledVector(v, halfAV - halfBV);

    const localPivot = pivotWorld.clone().applyMatrix4(invA);
    const { axis, direction } = vecToAxisAndDir(w);

    return {
      alignedPositionB: [
        round1(newCenterB.x),
        round1(newCenterB.y),
        round1(newCenterB.z),
      ],
      alignedRotationB: [...partA.rotation] as Vec3,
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

  // Case 2: Perpendicular (相互垂直) -> 对齐公共截面边，默认角度 90°（垂直态），90° -> 0° 展开至同向截面完全对齐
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

  let alignedRotationB: Vec3 = [...partB.rotation] as Vec3;
  if (dotAB > 0.05) {
    const q = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(1, 0, 0),
      dirBOrtho
    );
    const e = new THREE.Euler().setFromQuaternion(q, 'XYZ');
    alignedRotationB = [
      Math.round(radToDeg(e.x)),
      Math.round(radToDeg(e.y)),
      Math.round(radToDeg(e.z)),
    ];
  }

  const alignedPartBPreview: Part = { ...partB, rotation: alignedRotationB };
  const halfAV = getPartHalfExtentAlongWorldDir(partA, v);
  const halfBU = getPartHalfExtentAlongWorldDir(alignedPartBPreview, u);

  const pivotWorld = centerA
    .clone()
    .addScaledVector(u, halfA)
    .addScaledVector(v, halfAV);

  const newCenterB = pivotWorld
    .clone()
    .addScaledVector(u, halfBU)
    .addScaledVector(v, halfB);

  const localPivot = pivotWorld.clone().applyMatrix4(invA);

  // Axis is +w: at designAngle = 90° delta = 0° (perpendicular);
  // at currentAngle = 0° delta = -90° around +w, mapping v -> +u (exact collinear end-to-end!)
  const { axis, direction } = vecToAxisAndDir(w);

  return {
    alignedPositionB: [
      round1(newCenterB.x),
      round1(newCenterB.y),
      round1(newCenterB.z),
    ],
    alignedRotationB,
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
  currentAngle: number;
  isLocked: boolean;
}

export interface SolvedAssembly {
  graph: KinematicGraph;
  partPoses: Map<string, SolvedPartPose>;
  hingePoses: Map<string, SolvedHingePose>;
  groupDeltaMatrices: Map<string, THREE.Matrix4>;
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

  // Embedded slide rails follow their host panel in assembly mode without needing a fastener link
  for (const p of parts) {
    if (
      p.type === 'slide-rail' &&
      p.slideRailConfig &&
      partsById.has(p.slideRailConfig.hostPanelId)
    ) {
      union(p.id, p.slideRailConfig.hostPanelId);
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
    const axisDesign = getAxisVector(h.axis, h.direction ?? 1);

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
 * Solves forward kinematics for all parts and 90° hinges (0° ~ 90°) in assembly mode.
 * Only hinged subtrees rotate; all other groups remain stationary.
 */
export function solveForwardKinematics(
  graph: KinematicGraph,
  parts: Part[],
  hingeAngles: Record<string, number>
): SolvedAssembly {
  const groupDeltaMatrices = new Map<string, THREE.Matrix4>();

  for (const gid of graph.bfsOrder) {
    const group = graph.groupsById.get(gid)!;
    if (group.parentGroupId && group.parentHingeId) {
      const parentMat =
        groupDeltaMatrices.get(group.parentGroupId) ?? new THREE.Matrix4();
      const oh = graph.orientedHingesById.get(group.parentHingeId);
      if (!oh || oh.isLocked) {
        groupDeltaMatrices.set(gid, parentMat.clone());
      } else {
        const currentAngle = clamp(
          hingeAngles[oh.hinge.id] ?? oh.hinge.designAngle,
          0,
          90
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

        const childMat = new THREE.Matrix4().multiplyMatrices(
          parentMat,
          localPivotRot
        );
        groupDeltaMatrices.set(gid, childMat);
      }
    } else {
      groupDeltaMatrices.set(gid, new THREE.Matrix4());
    }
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
      90
    );
    hingePoses.set(hid, {
      hingeId: hid,
      pivotWorldMm,
      axisWorld,
      currentAngle,
      isLocked: oh.isLocked,
    });
  }

  return {
    graph,
    partPoses,
    hingePoses,
    groupDeltaMatrices,
  };
}

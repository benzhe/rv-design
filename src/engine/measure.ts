import * as THREE from 'three';
import {
  MeasureTarget,
  Part,
  VAN_FACE_LABELS,
  VanBounds,
  VanFaceKey,
  Vec3,
} from '../types/design';
import { getPartDesignMatrixMm } from './kinematics';

export interface MeasureResult {
  pointAMm: Vec3;
  pointBMm: Vec3;
  distanceMm: number;
  deltaMm: Vec3;
  isTouchingOrOverlapping: boolean;
}

interface ConvexBox {
  mat: THREE.Matrix4;
  invMat: THREE.Matrix4;
  half: Vec3;
  center: THREE.Vector3;
}

function closestPointOnOBB(
  pointWorld: THREE.Vector3,
  box: ConvexBox
): THREE.Vector3 {
  const local = pointWorld.clone().applyMatrix4(box.invMat);
  local.x = Math.max(-box.half[0], Math.min(box.half[0], local.x));
  local.y = Math.max(-box.half[1], Math.min(box.half[1], local.y));
  local.z = Math.max(-box.half[2], Math.min(box.half[2], local.z));
  return local.applyMatrix4(box.mat);
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

export function getVanFaceBoxMm(face: VanFaceKey, van: VanBounds): ConvexBox {
  const hw = van.width / 2;
  const hh = van.height / 2;
  const hl = van.length / 2;

  let center: THREE.Vector3;
  let half: Vec3;

  switch (face) {
    case 'floor':
      center = new THREE.Vector3(0, 0, 0);
      half = [hw, 0, hl];
      break;
    case 'ceiling':
      center = new THREE.Vector3(0, van.height, 0);
      half = [hw, 0, hl];
      break;
    case 'left':
      center = new THREE.Vector3(-hw, hh, 0);
      half = [0, hh, hl];
      break;
    case 'right':
      center = new THREE.Vector3(hw, hh, 0);
      half = [0, hh, hl];
      break;
    case 'front':
      center = new THREE.Vector3(0, hh, -hl);
      half = [hw, hh, 0];
      break;
    case 'rear':
      center = new THREE.Vector3(0, hh, hl);
      half = [hw, hh, 0];
      break;
  }

  const mat = new THREE.Matrix4().makeTranslation(center.x, center.y, center.z);
  const invMat = mat.clone().invert();
  return { mat, invMat, half, center };
}

function partToConvexBoxMm(part: Part): ConvexBox {
  const mat = getPartDesignMatrixMm(part);
  return {
    mat,
    invMat: mat.clone().invert(),
    half: [part.size[0] / 2, part.size[1] / 2, part.size[2] / 2],
    center: new THREE.Vector3(...part.position),
  };
}

function targetToBoxMm(
  target: MeasureTarget,
  partsById: Map<string, Part>,
  van: VanBounds
): ConvexBox | null {
  if (target.kind === 'van-face') {
    return getVanFaceBoxMm(target.face, van);
  }
  const part = partsById.get(target.partId);
  if (!part) return null;
  return partToConvexBoxMm(part);
}

export function getMeasureTargetName(
  target: MeasureTarget,
  parts: Part[]
): string {
  if (target.kind === 'van-face') {
    return VAN_FACE_LABELS[target.face];
  }
  return parts.find((p) => p.id === target.partId)?.name ?? '未知构件';
}

export function isSameMeasureTarget(
  a: MeasureTarget,
  b: MeasureTarget
): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === 'part' && b.kind === 'part') return a.partId === b.partId;
  if (a.kind === 'van-face' && b.kind === 'van-face') return a.face === b.face;
  return false;
}

/**
 * Computes the exact shortest 3D distance between any two MeasureTargets
 * (Part <-> Part, Part <-> Van Face, or Van Face <-> Van Face).
 */
export function computeShortestDistanceMm(
  targetA: MeasureTarget,
  targetB: MeasureTarget,
  partsById: Map<string, Part>,
  van: VanBounds
): MeasureResult | null {
  const boxA = targetToBoxMm(targetA, partsById, van);
  const boxB = targetToBoxMm(targetB, partsById, van);
  if (!boxA || !boxB) return null;

  // If one side is a part and the other is a van face, seed from the part's center
  // so the measurement drops straight perpendicularly onto the van face!
  let seed: THREE.Vector3;
  if (targetA.kind === 'part' && targetB.kind === 'van-face') {
    seed = boxA.center.clone();
  } else if (targetA.kind === 'van-face' && targetB.kind === 'part') {
    seed = boxB.center.clone();
  } else {
    seed = boxA.center.clone().add(boxB.center).multiplyScalar(0.5);
  }

  let pA = closestPointOnOBB(seed, boxA);
  let pB = closestPointOnOBB(pA, boxB);

  for (let i = 0; i < 32; i++) {
    const nextA = closestPointOnOBB(pB, boxA);
    const nextB = closestPointOnOBB(nextA, boxB);
    const moved =
      nextA.distanceToSquared(pA) + nextB.distanceToSquared(pB);
    pA = nextA;
    pB = nextB;
    if (moved < 1e-8) break;
  }

  const dist = pA.distanceTo(pB);
  const isTouchingOrOverlapping = dist < 0.05;

  return {
    pointAMm: [round1(pA.x), round1(pA.y), round1(pA.z)],
    pointBMm: [round1(pB.x), round1(pB.y), round1(pB.z)],
    distanceMm: isTouchingOrOverlapping ? 0 : round1(dist),
    deltaMm: [
      round1(Math.abs(pB.x - pA.x)),
      round1(Math.abs(pB.y - pA.y)),
      round1(Math.abs(pB.z - pA.z)),
    ],
    isTouchingOrOverlapping,
  };
}

export interface MeasureEdge {
  id: string;
  label: string;
  startMm: Vec3;
  endMm: Vec3;
  partId?: string;
}

export interface ParallelEdgeMeasureResult extends MeasureResult {
  parallel: true;
  /** Optional dashed extension line from edgeA's nearest endpoint to pointAMm when edges are staggered */
  extAMm?: [Vec3, Vec3];
  /** Optional dashed extension line from edgeB's nearest endpoint to pointBMm when edges are staggered */
  extBMm?: [Vec3, Vec3];
}

const BOX_EDGE_INDICES: ReadonlyArray<[number, number]> = [
  [0, 1],
  [2, 3],
  [4, 5],
  [6, 7],
  [0, 2],
  [1, 3],
  [4, 6],
  [5, 7],
  [0, 4],
  [1, 5],
  [2, 6],
  [3, 7],
];

function collectBoxLocalEdges(
  hx: number,
  hy: number,
  hz: number
): Array<[Vec3, Vec3]> {
  const corners: Vec3[] = [
    [-hx, -hy, -hz],
    [hx, -hy, -hz],
    [-hx, hy, -hz],
    [hx, hy, -hz],
    [-hx, -hy, hz],
    [hx, -hy, hz],
    [-hx, hy, hz],
    [hx, hy, hz],
  ];
  return BOX_EDGE_INDICES.map(([i, j]) => [corners[i], corners[j]]);
}

function collectAngleAluminumLocalEdges(
  hx: number,
  hy: number,
  hz: number,
  thicknessMm: number
): Array<[Vec3, Vec3]> {
  const t = Math.min(Math.max(0.5, thicknessMm), hy * 2, hz * 2);
  if (t >= hy * 2 - 1e-4 || t >= hz * 2 - 1e-4) {
    return collectBoxLocalEdges(hx, hy, hz);
  }
  const contour: Array<[number, number]> = [
    [-hy, -hz],
    [hy, -hz],
    [hy, -hz + t],
    [-hy + t, -hz + t],
    [-hy + t, hz],
    [-hy, hz],
  ];
  const edges: Array<[Vec3, Vec3]> = [];
  for (let i = 0; i < contour.length; i++) {
    const [y0, z0] = contour[i];
    const [y1, z1] = contour[(i + 1) % contour.length];
    // -X cap edge
    edges.push([
      [-hx, y0, z0],
      [-hx, y1, z1],
    ]);
    // +X cap edge
    edges.push([
      [hx, y0, z0],
      [hx, y1, z1],
    ]);
    // Longitudinal edge along X
    edges.push([
      [-hx, y0, z0],
      [hx, y0, z0],
    ]);
  }
  return edges;
}

/**
 * Collects all selectable 3D edges (world mm) from visible parts in the active
 * workspace as well as the van cabin boundary (when van is visible).
 */
export function collectSceneMeasureEdges(
  parts: Part[],
  van: VanBounds,
  activeZoneId: string | null
): MeasureEdge[] {
  const edges: MeasureEdge[] = [];

  for (const p of parts) {
    if (!p.visible) continue;
    if ((p.zoneId ?? null) !== activeZoneId) continue;

    const mat = getPartDesignMatrixMm(p);
    const hx = p.size[0] / 2;
    const hy = p.size[1] / 2;
    const hz = p.size[2] / 2;

    const localEdges =
      p.type === 'angle-aluminum'
        ? collectAngleAluminumLocalEdges(
            hx,
            hy,
            hz,
            p.angleAluminumConfig?.thickness ?? 2
          )
        : collectBoxLocalEdges(hx, hy, hz);

    localEdges.forEach(([a, b], idx) => {
      const va = new THREE.Vector3(a[0], a[1], a[2]).applyMatrix4(mat);
      const vb = new THREE.Vector3(b[0], b[1], b[2]).applyMatrix4(mat);
      if (va.distanceToSquared(vb) < 1) return;
      edges.push({
        id: `part:${p.id}:${idx}`,
        label: `${p.name} 边`,
        startMm: [round1(va.x), round1(va.y), round1(va.z)],
        endMm: [round1(vb.x), round1(vb.y), round1(vb.z)],
        partId: p.id,
      });
    });
  }

  if (activeZoneId === null && van.visible) {
    const hw = van.width / 2;
    const hh = van.height / 2;
    const hl = van.length / 2;
    const vanLocal = collectBoxLocalEdges(hw, hh, hl);
    vanLocal.forEach(([a, b], idx) => {
      edges.push({
        id: `van:${idx}`,
        label: '车厢边',
        startMm: [round1(a[0]), round1(a[1] + hh), round1(a[2])],
        endMm: [round1(b[0]), round1(b[1] + hh), round1(b[2])],
      });
    });
  }

  return edges;
}

const PARALLEL_COS_THRESHOLD = 0.999; // ~2.56 deg tolerance

/**
 * Checks whether two 3D edges are parallel. If parallel, returns the exact
 * perpendicular distance between the two parallel lines along with anchor
 * points for rendering the dimension line (and optional dashed extension lines).
 * Returns `{ parallel: false }` if the edges are not parallel.
 */
export function computeParallelEdgeDistanceMm(
  edgeA: MeasureEdge,
  edgeB: MeasureEdge
): ParallelEdgeMeasureResult | { parallel: false } {
  const a0 = new THREE.Vector3(...edgeA.startMm);
  const a1 = new THREE.Vector3(...edgeA.endMm);
  const b0 = new THREE.Vector3(...edgeB.startMm);
  const b1 = new THREE.Vector3(...edgeB.endMm);

  const dirA = a1.clone().sub(a0);
  const dirB = b1.clone().sub(b0);
  if (dirA.lengthSq() < 1e-6 || dirB.lengthSq() < 1e-6) {
    return { parallel: false };
  }
  dirA.normalize();
  dirB.normalize();

  if (Math.abs(dirA.dot(dirB)) < PARALLEL_COS_THRESHOLD) {
    return { parallel: false };
  }

  // Project endpoints onto common unit direction u = dirA
  const u = dirA;
  const ta0 = a0.dot(u);
  const ta1 = a1.dot(u);
  const tb0 = b0.dot(u);
  const tb1 = b1.dot(u);

  const aMin = Math.min(ta0, ta1);
  const aMax = Math.max(ta0, ta1);
  const bMin = Math.min(tb0, tb1);
  const bMax = Math.max(tb0, tb1);

  const overlapMin = Math.max(aMin, bMin);
  const overlapMax = Math.min(aMax, bMax);

  const tStar =
    overlapMin <= overlapMax
      ? (overlapMin + overlapMax) / 2
      : (aMin + aMax) / 2;

  const pA = a0.clone().addScaledVector(u, tStar - ta0);
  const pB = b0.clone().addScaledVector(u, tStar - tb0);

  const dist = pA.distanceTo(pB);
  const isTouchingOrOverlapping = dist < 0.05;

  let extAMm: [Vec3, Vec3] | undefined;
  let extBMm: [Vec3, Vec3] | undefined;

  if (tStar < aMin - 0.5 || tStar > aMax + 0.5) {
    const nearestA =
      Math.abs(tStar - ta0) <= Math.abs(tStar - ta1) ? a0 : a1;
    extAMm = [
      [round1(nearestA.x), round1(nearestA.y), round1(nearestA.z)],
      [round1(pA.x), round1(pA.y), round1(pA.z)],
    ];
  }
  if (tStar < bMin - 0.5 || tStar > bMax + 0.5) {
    const nearestB =
      Math.abs(tStar - tb0) <= Math.abs(tStar - tb1) ? b0 : b1;
    extBMm = [
      [round1(nearestB.x), round1(nearestB.y), round1(nearestB.z)],
      [round1(pB.x), round1(pB.y), round1(pB.z)],
    ];
  }

  return {
    parallel: true,
    pointAMm: [round1(pA.x), round1(pA.y), round1(pA.z)],
    pointBMm: [round1(pB.x), round1(pB.y), round1(pB.z)],
    distanceMm: isTouchingOrOverlapping ? 0 : round1(dist),
    deltaMm: [
      round1(Math.abs(pB.x - pA.x)),
      round1(Math.abs(pB.y - pA.y)),
      round1(Math.abs(pB.z - pA.z)),
    ],
    isTouchingOrOverlapping,
    extAMm,
    extBMm,
  };
}

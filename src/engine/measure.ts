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

import * as THREE from 'three';
import {
  Part,
  PROFILE_SECTION_SIZE,
  ProfileSection,
  VanBounds,
  Vec3,
} from '../types/design';
import { degToRad, getPartDesignMatrixMm, radToDeg } from './kinematics';

export interface SnapGuide {
  axis: 0 | 1 | 2;
  /** World coordinate (mm) of the snapped contact/alignment plane along `axis` */
  planeCoordMm: number;
  /** Center point (mm) of the visual guide indicator */
  guideCenterMm: Vec3;
  /** Span (mm) of the guide line along perpendicular axes */
  guideSpanMm: number;
  label: string;
}

export interface SnapResult {
  positionMm: Vec3;
  guides: SnapGuide[];
}

/**
 * Computes world-space AABB half-extents (mm) of a rotated Part.
 */
export function getPartWorldHalfExtentsMm(part: Part): Vec3 {
  const euler = new THREE.Euler(
    degToRad(part.rotation[0]),
    degToRad(part.rotation[1]),
    degToRad(part.rotation[2]),
    'XYZ'
  );
  const rotMat = new THREE.Matrix4().makeRotationFromEuler(euler);
  const e = rotMat.elements; // column-major
  const hx0 = part.size[0] / 2;
  const hy0 = part.size[1] / 2;
  const hz0 = part.size[2] / 2;

  const hx = Math.abs(e[0]) * hx0 + Math.abs(e[4]) * hy0 + Math.abs(e[8]) * hz0;
  const hy = Math.abs(e[1]) * hx0 + Math.abs(e[5]) * hy0 + Math.abs(e[9]) * hz0;
  const hz = Math.abs(e[2]) * hx0 + Math.abs(e[6]) * hy0 + Math.abs(e[10]) * hz0;

  return [hx, hy, hz];
}

/**
 * Snaps a dragged part's candidate center position (mm) to nearby panels/profiles
 * (face-to-face butt snap, flush edge snap, center align, and floor Y=0 snap),
 * falling back to grid snap on axes that don't snap to a nearby part.
 */
export function snapPartPositionMm(
  draggedPart: Part,
  candidatePosMm: Vec3,
  allParts: Part[],
  options: {
    gridSnapMm: number;
    enablePartSnap: boolean;
    snapThresholdMm?: number;
    proximityMarginMm?: number;
    excludePartIds?: Set<string>;
    van?: VanBounds;
  }
): SnapResult {
  const {
    gridSnapMm,
    enablePartSnap,
    snapThresholdMm = 28,
    proximityMarginMm = 220,
    excludePartIds,
    van,
  } = options;

  const roundGrid = (v: number) =>
    gridSnapMm > 0
      ? Math.round(v / gridSnapMm) * gridSnapMm
      : Math.round(v * 10) / 10;

  if (!enablePartSnap) {
    return {
      positionMm: [
        roundGrid(candidatePosMm[0]),
        roundGrid(candidatePosMm[1]),
        roundGrid(candidatePosMm[2]),
      ],
      guides: [],
    };
  }

  const hSelf = getPartWorldHalfExtentsMm(draggedPart);
  const others = allParts
    .filter(
      (p) =>
        p.visible &&
        p.id !== draggedPart.id &&
        !(excludePartIds && excludePartIds.has(p.id))
    )
    .map((p) => ({
      part: p,
      half: getPartWorldHalfExtentsMm(p),
    }));

  const resultPos: Vec3 = [...candidatePosMm];
  const guides: SnapGuide[] = [];

  for (const axis of [0, 1, 2] as const) {
    const b = ((axis + 1) % 3) as 0 | 1 | 2;
    const c = ((axis + 2) % 3) as 0 | 1 | 2;

    let bestDist = snapThresholdMm + 1;
    let bestTarget: number | null = null;
    let bestGuide: SnapGuide | null = null;

    // Van left & right side walls snap for X axis
    if (axis === 0 && van) {
      const halfVanW = van.width / 2;
      const wallCandidates: Array<{ target: number; plane: number; label: string }> = [
        {
          target: -halfVanW + hSelf[0],
          plane: -halfVanW,
          label: '贴合左侧车壁',
        },
        {
          target: halfVanW - hSelf[0],
          plane: halfVanW,
          label: '贴合右侧车壁',
        },
      ];
      for (const wc of wallCandidates) {
        const d = Math.abs(candidatePosMm[0] - wc.target);
        if (d <= snapThresholdMm && d < bestDist) {
          bestDist = d;
          bestTarget = wc.target;
          bestGuide = {
            axis: 0,
            planeCoordMm: wc.plane,
            guideCenterMm: [wc.plane, candidatePosMm[1], candidatePosMm[2]],
            guideSpanMm: Math.max(hSelf[1], hSelf[2]) * 2 + 160,
            label: wc.label,
          };
        }
      }
    }

    // Van front (-Z) & rear (+Z) walls snap for Z axis
    if (axis === 2 && van) {
      const halfVanL = van.length / 2;
      const zWallCandidates: Array<{ target: number; plane: number; label: string }> = [
        {
          target: -halfVanL + hSelf[2],
          plane: -halfVanL,
          label: '贴合车头前壁',
        },
        {
          target: halfVanL - hSelf[2],
          plane: halfVanL,
          label: '贴合车尾后壁',
        },
      ];
      for (const wc of zWallCandidates) {
        const d = Math.abs(candidatePosMm[2] - wc.target);
        if (d <= snapThresholdMm && d < bestDist) {
          bestDist = d;
          bestTarget = wc.target;
          bestGuide = {
            axis: 2,
            planeCoordMm: wc.plane,
            guideCenterMm: [candidatePosMm[0], candidatePosMm[1], wc.plane],
            guideSpanMm: Math.max(hSelf[0], hSelf[1]) * 2 + 160,
            label: wc.label,
          };
        }
      }
    }

    // Floor Y = 0 snap for vertical axis
    if (axis === 1) {
      const floorTarget = hSelf[1];
      const d = Math.abs(candidatePosMm[1] - floorTarget);
      if (d <= snapThresholdMm && d < bestDist) {
        bestDist = d;
        bestTarget = floorTarget;
        bestGuide = {
          axis: 1,
          planeCoordMm: 0,
          guideCenterMm: [candidatePosMm[0], 0, candidatePosMm[2]],
          guideSpanMm: Math.max(hSelf[0], hSelf[2]) * 2 + 120,
          label: '贴合地面',
        };
      }
    }

    for (const { part: other, half: hOther } of others) {
      const gapB =
        Math.abs(candidatePosMm[b] - other.position[b]) - (hSelf[b] + hOther[b]);
      const gapC =
        Math.abs(candidatePosMm[c] - other.position[c]) - (hSelf[c] + hOther[c]);

      if (gapB > proximityMarginMm || gapC > proximityMarginMm) continue;

      const oMin = other.position[axis] - hOther[axis];
      const oMax = other.position[axis] + hOther[axis];
      const oCtr = other.position[axis];

      const candidates: Array<{
        target: number;
        plane: number;
        priorityBias: number;
        label: string;
      }> = [
        // Butt / face-to-face contact
        {
          target: oMax + hSelf[axis],
          plane: oMax,
          priorityBias: 0,
          label: '面贴合',
        },
        {
          target: oMin - hSelf[axis],
          plane: oMin,
          priorityBias: 0,
          label: '面贴合',
        },
        // Flush outer faces
        {
          target: oMin + hSelf[axis],
          plane: oMin,
          priorityBias: 1.5,
          label: '齐平对齐',
        },
        {
          target: oMax - hSelf[axis],
          plane: oMax,
          priorityBias: 1.5,
          label: '齐平对齐',
        },
        // Center alignment
        {
          target: oCtr,
          plane: oCtr,
          priorityBias: 3,
          label: '中心对齐',
        },
      ];

      for (const cand of candidates) {
        const rawDist = Math.abs(candidatePosMm[axis] - cand.target);
        if (rawDist <= snapThresholdMm) {
          const score = rawDist + cand.priorityBias;
          if (score < bestDist) {
            bestDist = score;
            bestTarget = cand.target;
            const guideCenter: Vec3 = [
              (candidatePosMm[0] + other.position[0]) / 2,
              (candidatePosMm[1] + other.position[1]) / 2,
              (candidatePosMm[2] + other.position[2]) / 2,
            ];
            guideCenter[axis] = cand.plane;
            bestGuide = {
              axis,
              planeCoordMm: cand.plane,
              guideCenterMm: guideCenter,
              guideSpanMm: Math.max(hSelf[b], hOther[b], hSelf[c], hOther[c]) * 2 + 120,
              label: cand.label,
            };
          }
        }
      }
    }

    if (bestTarget !== null) {
      resultPos[axis] = Math.round(bestTarget * 10) / 10;
      if (bestGuide) guides.push(bestGuide);
    } else {
      resultPos[axis] = roundGrid(candidatePosMm[axis]);
    }
  }

  return { positionMm: resultPos, guides };
}

export interface PointSnapResult {
  pointMm: Vec3;
  snapped: boolean;
  snapKind: 'endpoint' | 'corner' | 'face' | 'axis-align' | 'grid';
  snapLabel: string;
  lockedAxis?: 'x' | 'y' | 'z';
}

interface AnchorPoint {
  posMm: THREE.Vector3;
  kind: 'endpoint' | 'corner';
  label: string;
}

/**
 * Collects 3D snap anchor points (profile endpoints/midpoints & panel/cushion corners) in mm.
 */
function collectPartAnchorPointsMm(parts: Part[]): AnchorPoint[] {
  const anchors: AnchorPoint[] = [];

  for (const p of parts) {
    if (!p.visible) continue;
    const mat = getPartDesignMatrixMm(p);
    const hx = p.size[0] / 2;
    const hy = p.size[1] / 2;
    const hz = p.size[2] / 2;

    if (p.type === 'profile') {
      const localPts: Array<[number, number, number, string]> = [
        [-hx, 0, 0, '截面中心'],
        [hx, 0, 0, '截面中心'],
        [0, 0, 0, '型材中点'],
      ];
      for (const [x, y, z, lbl] of localPts) {
        anchors.push({
          posMm: new THREE.Vector3(x, y, z).applyMatrix4(mat),
          kind: 'endpoint',
          label: lbl,
        });
      }
    } else {
      // Panel / Cushion 8 corners
      for (const sx of [-1, 1]) {
        for (const sy of [-1, 1]) {
          for (const sz of [-1, 1]) {
            anchors.push({
              posMm: new THREE.Vector3(sx * hx, sy * hy, sz * hz).applyMatrix4(mat),
              kind: 'corner',
              label: p.type === 'panel' ? '板材角点' : '软垫角点',
            });
          }
        }
      }
    }
  }

  return anchors;
}

/**
 * Closest point on line (origin + t * dir) to a 3D ray.
 * Returns { t, dist } where dist is the shortest distance between the two lines.
 */
function closestPointOnLineToRay(
  lineOrigin: THREE.Vector3,
  lineDir: THREE.Vector3,
  ray: THREE.Ray
): { t: number; dist: number; point: THREE.Vector3 } {
  const u = lineDir;
  const v = ray.direction;
  const w0 = lineOrigin.clone().sub(ray.origin);
  const a = u.dot(u); // 1
  const b = u.dot(v);
  const c = v.dot(v); // 1
  const d = u.dot(w0);
  const e = v.dot(w0);
  const denom = a * c - b * b;

  let t = 0;
  let s = 0;
  if (Math.abs(denom) > 1e-6) {
    t = (b * e - c * d) / denom;
    s = (a * e - b * d) / denom;
    if (s < 0) {
      s = 0;
      t = -d / a;
    }
  }
  const ptLine = lineOrigin.clone().addScaledVector(u, t);
  const ptRay = ray.origin.clone().addScaledVector(v, s);
  return { t, dist: ptLine.distanceTo(ptRay), point: ptLine };
}

function roundStep(v: number, step: number): number {
  return step > 0 ? Math.round(v / step) * step : Math.round(v * 10) / 10;
}

/**
 * Computes the half-extent (mm) of a newly drawn profile (with cross-section `newProfileSection`)
 * oriented along `outNormalWorld`, projected onto `profileAxisWorld` (the host profile's length axis).
 * Used so that a perpendicular profile starting on a host profile's side face end has its
 * side face flush with the host profile's end cross-section.
 */
function getNewProfileHalfExtentAlongAxisMm(
  outNormalWorld: THREE.Vector3,
  profileAxisWorld: THREE.Vector3,
  newProfileSection: ProfileSection = '3030'
): number {
  const [secY, secZ] = PROFILE_SECTION_SIZE[newProfileSection];
  const hy = secY / 2;
  const hz = secZ / 2;
  if (Math.abs(hy - hz) < 1e-4) return hy;

  const { rotation } = computeProfileTransformFromPoints(
    [0, 0, 0],
    [outNormalWorld.x * 100, outNormalWorld.y * 100, outNormalWorld.z * 100]
  );
  const euler = new THREE.Euler(
    degToRad(rotation[0]),
    degToRad(rotation[1]),
    degToRad(rotation[2]),
    'XYZ'
  );
  const rotMat = new THREE.Matrix4().makeRotationFromEuler(euler);
  const qY = new THREE.Vector3(0, 1, 0).applyMatrix4(rotMat).normalize();
  const qZ = new THREE.Vector3(0, 0, 1).applyMatrix4(rotMat).normalize();
  return (
    Math.abs(qY.dot(profileAxisWorld)) * hy +
    Math.abs(qZ.dot(profileAxisWorld)) * hz
  );
}

/**
 * Raycasts against all visible aluminum profiles' exact OBBs in local space.
 * - Hitting an end face snaps to that end face's cross-section center ('截面中心').
 * - Hitting any of the 4 longitudinal side faces near either end snaps to the side-face end
 *   flush-aligned with the profile's cross-section ('型材侧面端点（对齐截面）').
 * - Otherwise snaps onto that side face's T-slot centerline ('型材侧面').
 */
function findProfileSurfaceSnapMm(
  rayMm: THREE.Ray,
  parts: Part[],
  gridSnapMm: number,
  excludeNearPoint?: THREE.Vector3,
  newProfileSection: ProfileSection = '3030'
): PointSnapResult | null {
  let bestCamDist = Infinity;
  let bestResult: PointSnapResult | null = null;

  const localHit = new THREE.Vector3();

  for (const p of parts) {
    if (!p.visible || p.type !== 'profile') continue;

    const mat = getPartDesignMatrixMm(p);
    const invMat = mat.clone().invert();

    const localRay = rayMm.clone().applyMatrix4(invMat);
    const hx = p.size[0] / 2;
    const hy = p.size[1] / 2;
    const hz = p.size[2] / 2;
    const box = new THREE.Box3(
      new THREE.Vector3(-hx, -hy, -hz),
      new THREE.Vector3(hx, hy, hz)
    );

    if (!localRay.intersectBox(box, localHit)) continue;

    // Determine whether we hit an end face (±X) or a side face (±Y / ±Z)
    const distEnd = Math.abs(hx - Math.abs(localHit.x));
    const distY = Math.abs(hy - Math.abs(localHit.y));
    const distZ = Math.abs(hz - Math.abs(localHit.z));

    const localSnap = new THREE.Vector3();
    let snapKind: PointSnapResult['snapKind'] = 'face';
    let snapLabel = '型材侧面';

    if (distEnd <= distY && distEnd <= distZ && distEnd < 1.5) {
      // End face hit -> snap to exact cross-section center
      localSnap.set(localHit.x >= 0 ? hx : -hx, 0, 0);
      snapKind = 'endpoint';
      snapLabel = '截面中心';
    } else {
      // Side face hit -> determine which side face (±Y or ±Z) and its outward normal
      const rotMat = new THREE.Matrix4().extractRotation(mat);
      const profileAxisWorld = new THREE.Vector3(1, 0, 0)
        .applyMatrix4(rotMat)
        .normalize();
      const localNormal =
        distY <= distZ
          ? new THREE.Vector3(0, localHit.y >= 0 ? 1 : -1, 0)
          : new THREE.Vector3(0, 0, localHit.z >= 0 ? 1 : -1);
      const outNormalWorld = localNormal
        .clone()
        .applyMatrix4(rotMat)
        .normalize();

      const flushHalf = getNewProfileHalfExtentAlongAxisMm(
        outNormalWorld,
        profileAxisWorld,
        newProfileSection
      );
      const endFlushNegX = Math.min(0, -hx + flushHalf);
      const endFlushPosX = Math.max(0, hx - flushHalf);
      const endZoneMargin = Math.max(24, flushHalf * 1.6);

      let sx: number;
      if (
        Math.abs(localHit.x - -hx) <= endZoneMargin ||
        Math.abs(localHit.x - endFlushNegX) <= 18
      ) {
        sx = endFlushNegX;
        snapKind = 'endpoint';
        snapLabel = '型材侧面端点（对齐截面）';
      } else if (
        Math.abs(localHit.x - hx) <= endZoneMargin ||
        Math.abs(localHit.x - endFlushPosX) <= 18
      ) {
        sx = endFlushPosX;
        snapKind = 'endpoint';
        snapLabel = '型材侧面端点（对齐截面）';
      } else if (Math.abs(localHit.x) <= 18) {
        sx = 0;
        snapKind = 'face';
        snapLabel = '型材侧面中点';
      } else {
        const step = gridSnapMm > 0 ? gridSnapMm : 10;
        sx = roundStep(localHit.x, step);
        sx = Math.max(-hx, Math.min(hx, sx));
        snapKind = 'face';
        snapLabel = '型材侧面';
      }

      if (distY <= distZ) {
        localSnap.set(sx, localHit.y >= 0 ? hy : -hy, 0);
      } else {
        localSnap.set(sx, 0, localHit.z >= 0 ? hz : -hz);
      }
    }

    const worldSnap = localSnap.clone().applyMatrix4(mat);
    if (excludeNearPoint && worldSnap.distanceTo(excludeNearPoint) < 15) {
      continue;
    }

    const worldHit = localHit.clone().applyMatrix4(mat);
    const camDist = rayMm.origin.distanceTo(worldHit);
    if (camDist < bestCamDist) {
      bestCamDist = camDist;
      bestResult = {
        pointMm: [
          Math.round(worldSnap.x * 10) / 10,
          Math.round(worldSnap.y * 10) / 10,
          Math.round(worldSnap.z * 10) / 10,
        ],
        snapped: true,
        snapKind,
        snapLabel,
      };
    }
  }

  return bestResult;
}

/**
 * Resolves a 3D start point (mm) from a camera ray (in mm) with snapping to
 * existing profile cross-section centers, profile side faces (including flush side-face ends),
 * panel corners, or floor grid.
 */
export function resolveProfileStartPointMm(
  rayMm: THREE.Ray,
  parts: Part[],
  options: {
    enablePartSnap: boolean;
    gridSnapMm: number;
    anchorThresholdMm?: number;
    van?: VanBounds;
    newProfileSection?: ProfileSection;
  }
): PointSnapResult | null {
  const {
    enablePartSnap,
    gridSnapMm,
    anchorThresholdMm = 32,
    van,
    newProfileSection = '3030',
  } = options;

  if (enablePartSnap) {
    // 1. Direct ray hit on an aluminum profile's end face (截面中心) or side face (including flush side-face ends)
    const surfSnap = findProfileSurfaceSnapMm(
      rayMm,
      parts,
      gridSnapMm,
      undefined,
      newProfileSection
    );
    if (surfSnap) {
      return surfSnap;
    }

    // 2. Fallback 3D anchor snap (profile cross-section centers, panel corners) when cursor is slightly off-surface
    const anchors = collectPartAnchorPointsMm(parts);
    let bestAnchor: AnchorPoint | null = null;
    let bestScore = Infinity;

    for (const a of anchors) {
      const rayDist = rayMm.distanceToPoint(a.posMm);
      if (rayDist <= anchorThresholdMm) {
        const camDist = rayMm.origin.distanceTo(a.posMm);
        const score = rayDist + camDist * 0.002;
        if (score < bestScore) {
          bestScore = score;
          bestAnchor = a;
        }
      }
    }

    if (bestAnchor) {
      return {
        pointMm: [
          Math.round(bestAnchor.posMm.x * 10) / 10,
          Math.round(bestAnchor.posMm.y * 10) / 10,
          Math.round(bestAnchor.posMm.z * 10) / 10,
        ],
        snapped: true,
        snapKind: bestAnchor.kind,
        snapLabel: bestAnchor.label,
      };
    }
  }

  // 3. Fallback: intersect floor plane Y = 0
  const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hit = new THREE.Vector3();
  if (!rayMm.intersectPlane(floorPlane, hit)) return null;

  const step = gridSnapMm > 0 ? gridSnapMm : 10;
  let px = roundStep(hit.x, step);
  let pz = roundStep(hit.z, step);
  let snapped = false;
  let snapKind: PointSnapResult['snapKind'] = 'grid';
  const wallLabels: string[] = [];

  if (enablePartSnap && van) {
    const halfVanW = van.width / 2;
    const halfVanL = van.length / 2;
    if (Math.abs(hit.x - -halfVanW) <= 28) {
      px = -halfVanW;
      snapped = true;
      snapKind = 'face';
      wallLabels.push('左侧车壁');
    } else if (Math.abs(hit.x - halfVanW) <= 28) {
      px = halfVanW;
      snapped = true;
      snapKind = 'face';
      wallLabels.push('右侧车壁');
    }
    if (Math.abs(hit.z - -halfVanL) <= 28) {
      pz = -halfVanL;
      snapped = true;
      snapKind = 'face';
      wallLabels.push('车头前壁');
    } else if (Math.abs(hit.z - halfVanL) <= 28) {
      pz = halfVanL;
      snapped = true;
      snapKind = 'face';
      wallLabels.push('车尾后壁');
    }
  }

  return {
    pointMm: [px, 0, pz],
    snapped,
    snapKind,
    snapLabel: wallLabels.length > 0 ? wallLabels.join(' + ') : '地面网格',
  };
}

/**
 * Resolves a 3D end point (mm) given startPointMm and camera ray (in mm):
 * 1. Direct 3D snap to any existing profile cross-section center / panel corner
 * 2. Direct ray hit on an aluminum profile's side face (with perpendicular alignment to startPointMm when close)
 * 3. Smart axis lock along X / Y / Z from startPointMm, with 1D face/edge alignment snap
 *    to nearby parts along that axis, falling back to grid step snap.
 */
export function resolveProfileEndPointMm(
  startPointMm: Vec3,
  rayMm: THREE.Ray,
  parts: Part[],
  options: {
    enablePartSnap: boolean;
    gridSnapMm: number;
    anchorThresholdMm?: number;
    faceSnapThresholdMm?: number;
    van?: VanBounds;
    /** When set (e.g. Alt key = 2mm), rounds the length delta directly to this step */
    fineLengthStepMm?: number;
    newProfileSection?: ProfileSection;
  }
): PointSnapResult {
  const {
    enablePartSnap,
    gridSnapMm,
    anchorThresholdMm = 32,
    faceSnapThresholdMm = 28,
    van,
    fineLengthStepMm,
    newProfileSection = '3030',
  } = options;

  const p0 = new THREE.Vector3(...startPointMm);

  if (enablePartSnap) {
    // 1. Direct 3D anchor snap (profile cross-section centers, panel corners)
    const anchors = collectPartAnchorPointsMm(parts);
    let bestAnchor: AnchorPoint | null = null;
    let bestScore = Infinity;

    for (const a of anchors) {
      if (a.posMm.distanceTo(p0) < 15) continue;
      const rayDist = rayMm.distanceToPoint(a.posMm);
      if (rayDist <= anchorThresholdMm) {
        const camDist = rayMm.origin.distanceTo(a.posMm);
        const score = rayDist + camDist * 0.002;
        if (score < bestScore) {
          bestScore = score;
          bestAnchor = a;
        }
      }
    }

    if (bestAnchor) {
      const dx = Math.abs(bestAnchor.posMm.x - p0.x);
      const dy = Math.abs(bestAnchor.posMm.y - p0.y);
      const dz = Math.abs(bestAnchor.posMm.z - p0.z);
      let lockedAxis: 'x' | 'y' | 'z' | undefined;
      if (dx > 1 && dy < 0.5 && dz < 0.5) lockedAxis = 'x';
      else if (dy > 1 && dx < 0.5 && dz < 0.5) lockedAxis = 'y';
      else if (dz > 1 && dx < 0.5 && dy < 0.5) lockedAxis = 'z';

      return {
        pointMm: [
          Math.round(bestAnchor.posMm.x * 10) / 10,
          Math.round(bestAnchor.posMm.y * 10) / 10,
          Math.round(bestAnchor.posMm.z * 10) / 10,
        ],
        snapped: true,
        snapKind: bestAnchor.kind,
        snapLabel: bestAnchor.label,
        lockedAxis,
      };
    }

    // 2. Direct ray hit on an aluminum profile's side face
    const surfSnap = findProfileSurfaceSnapMm(
      rayMm,
      parts,
      gridSnapMm,
      p0,
      newProfileSection
    );
    if (surfSnap) {
      const pt = [...surfSnap.pointMm] as Vec3;
      // If almost aligned along a cardinal axis from startPointMm, snap perpendicular coords cleanly
      const dx = Math.abs(pt[0] - startPointMm[0]);
      const dy = Math.abs(pt[1] - startPointMm[1]);
      const dz = Math.abs(pt[2] - startPointMm[2]);
      let lockedAxis: 'x' | 'y' | 'z' | undefined;

      if (dx >= dy && dx >= dz && dy <= 25 && dz <= 25) {
        pt[1] = startPointMm[1];
        pt[2] = startPointMm[2];
        lockedAxis = 'x';
      } else if (dy >= dx && dy >= dz && dx <= 25 && dz <= 25) {
        pt[0] = startPointMm[0];
        pt[2] = startPointMm[2];
        lockedAxis = 'y';
      } else if (dz >= dx && dz >= dy && dx <= 25 && dy <= 25) {
        pt[0] = startPointMm[0];
        pt[1] = startPointMm[1];
        lockedAxis = 'z';
      }

      return {
        ...surfSnap,
        pointMm: pt,
        lockedAxis,
      };
    }
  }

  // 2. Pick closest cardinal axis (X, Y, Z) passing through startPointMm
  const axes: Array<{ key: 'x' | 'y' | 'z'; idx: 0 | 1 | 2; dir: THREE.Vector3 }> = [
    { key: 'x', idx: 0, dir: new THREE.Vector3(1, 0, 0) },
    { key: 'y', idx: 1, dir: new THREE.Vector3(0, 1, 0) },
    { key: 'z', idx: 2, dir: new THREE.Vector3(0, 0, 1) },
  ];

  let bestAxis = axes[0];
  let bestHit = closestPointOnLineToRay(p0, axes[0].dir, rayMm);

  for (let i = 1; i < axes.length; i++) {
    const h = closestPointOnLineToRay(p0, axes[i].dir, rayMm);
    if (h.dist < bestHit.dist) {
      bestHit = h;
      bestAxis = axes[i];
    }
  }

  const rawCoord = startPointMm[bestAxis.idx] + bestHit.t;
  let finalCoord = fineLengthStepMm
    ? Math.round((startPointMm[bestAxis.idx] + roundStep(bestHit.t, fineLengthStepMm)) * 10) / 10
    : roundStep(rawCoord, gridSnapMm > 0 ? gridSnapMm : 10);
  let snapped = false;
  let snapKind: PointSnapResult['snapKind'] = 'grid';
  let snapLabel = fineLengthStepMm
    ? `Alt ${fineLengthStepMm}mm 精细 (${bestAxis.key.toUpperCase()})`
    : `沿 ${bestAxis.key.toUpperCase()} 轴`;

  // 3. Snap coordinate along the chosen axis to nearby parts' faces/centers or floor Y=0
  if (enablePartSnap) {
    let bestSnapDist = faceSnapThresholdMm + 1;
    let bestCoord: number | null = null;
    let bestLbl = snapLabel;

    if (bestAxis.idx === 0 && van) {
      const halfVanW = van.width / 2;
      if (Math.abs(rawCoord - -halfVanW) <= faceSnapThresholdMm) {
        bestSnapDist = Math.abs(rawCoord - -halfVanW);
        bestCoord = -halfVanW;
        bestLbl = '对齐左侧车壁';
      } else if (Math.abs(rawCoord - halfVanW) <= faceSnapThresholdMm) {
        bestSnapDist = Math.abs(rawCoord - halfVanW);
        bestCoord = halfVanW;
        bestLbl = '对齐右侧车壁';
      }
    }

    if (bestAxis.idx === 2 && van) {
      const halfVanL = van.length / 2;
      if (Math.abs(rawCoord - -halfVanL) <= faceSnapThresholdMm) {
        bestSnapDist = Math.abs(rawCoord - -halfVanL);
        bestCoord = -halfVanL;
        bestLbl = '对齐车头前壁';
      } else if (Math.abs(rawCoord - halfVanL) <= faceSnapThresholdMm) {
        bestSnapDist = Math.abs(rawCoord - halfVanL);
        bestCoord = halfVanL;
        bestLbl = '对齐车尾后壁';
      }
    }

    if (bestAxis.idx === 1 && Math.abs(rawCoord) <= faceSnapThresholdMm) {
      bestSnapDist = Math.abs(rawCoord);
      bestCoord = 0;
      bestLbl = '对齐地面';
    }

    for (const part of parts) {
      if (!part.visible) continue;
      const half = getPartWorldHalfExtentsMm(part);
      const targets = [
        { val: part.position[bestAxis.idx] - half[bestAxis.idx], lbl: '对齐构件面' },
        { val: part.position[bestAxis.idx] + half[bestAxis.idx], lbl: '对齐构件面' },
        { val: part.position[bestAxis.idx], lbl: '对齐构件中心' },
      ];
      for (const t of targets) {
        const d = Math.abs(rawCoord - t.val);
        if (d <= faceSnapThresholdMm && d < bestSnapDist) {
          bestSnapDist = d;
          bestCoord = Math.round(t.val * 10) / 10;
          bestLbl = t.lbl;
        }
      }
    }

    if (bestCoord !== null) {
      finalCoord = bestCoord;
      snapped = true;
      snapKind = 'axis-align';
      snapLabel = bestLbl;
    }
  }

  const endPt: Vec3 = [...startPointMm];
  endPt[bestAxis.idx] = finalCoord;

  return {
    pointMm: endPt,
    snapped,
    snapKind,
    snapLabel,
    lockedAxis: bestAxis.key,
  };
}

/**
 * Computes center position, length (mm), and Euler XYZ rotation (deg) for an aluminum profile
 * spanning from startMm to endMm (with local +X along startMm -> endMm).
 */
export function computeProfileTransformFromPoints(
  startMm: Vec3,
  endMm: Vec3
): { position: Vec3; rotation: Vec3; length: number } {
  const p0 = new THREE.Vector3(...startMm);
  const p1 = new THREE.Vector3(...endMm);
  const delta = p1.clone().sub(p0);
  const length = Math.round(delta.length() * 10) / 10;
  const mid = p0.clone().add(p1).multiplyScalar(0.5);
  const position: Vec3 = [
    Math.round(mid.x * 10) / 10,
    Math.round(mid.y * 10) / 10,
    Math.round(mid.z * 10) / 10,
  ];

  if (length < 1) {
    return { position, rotation: [0, 0, 0], length: 0 };
  }

  const dir = delta.clone().normalize();
  let rotation: Vec3;
  if (Math.abs(dir.x) > 0.999) {
    rotation = [0, 0, 0];
  } else if (Math.abs(dir.y) > 0.999) {
    rotation = [0, 0, 90];
  } else if (Math.abs(dir.z) > 0.999) {
    rotation = [0, 90, 0];
  } else {
    const q = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(1, 0, 0),
      dir
    );
    const e = new THREE.Euler().setFromQuaternion(q, 'XYZ');
    rotation = [
      Math.round(radToDeg(e.x) * 10) / 10,
      Math.round(radToDeg(e.y) * 10) / 10,
      Math.round(radToDeg(e.z) * 10) / 10,
    ];
  }

  return { position, rotation, length };
}

/**
 * Resolves a dragged aluminum profile end-cap's new length (mm) from `fixedEndMm` along `outDir`,
 * with snapping to nearby part faces, floor Y=0, van walls, or grid step.
 */
export function resolveProfileResizeLengthMm(
  profileId: string,
  fixedEndMm: THREE.Vector3,
  outDir: THREE.Vector3,
  rayMm: THREE.Ray,
  parts: Part[],
  options: {
    enablePartSnap: boolean;
    gridSnapMm: number;
    van?: VanBounds;
    snapThresholdMm?: number;
    minLengthMm?: number;
  }
): { lengthMm: number; snapped: boolean; snapLabel?: string } {
  const {
    enablePartSnap,
    gridSnapMm,
    van,
    snapThresholdMm = 26,
    minLengthMm = 20,
  } = options;

  const hit = closestPointOnLineToRay(fixedEndMm, outDir, rayMm);
  const rawLen = Math.max(minLengthMm, hit.t);

  // Check if outDir is aligned with a cardinal axis (X, Y, or Z) for face/wall/floor snapping
  const ax = Math.abs(outDir.x);
  const ay = Math.abs(outDir.y);
  const az = Math.abs(outDir.z);
  let axisIdx: 0 | 1 | 2 | null = null;
  let axisSign = 1;
  if (ax > 0.99) {
    axisIdx = 0;
    axisSign = outDir.x >= 0 ? 1 : -1;
  } else if (ay > 0.99) {
    axisIdx = 1;
    axisSign = outDir.y >= 0 ? 1 : -1;
  } else if (az > 0.99) {
    axisIdx = 2;
    axisSign = outDir.z >= 0 ? 1 : -1;
  }

  if (enablePartSnap && axisIdx !== null) {
    const fixedCoord = fixedEndMm.getComponent(axisIdx);
    const rawEndCoord = fixedCoord + axisSign * rawLen;

    let bestDist = snapThresholdMm + 1;
    let bestLen: number | null = null;
    let bestLabel: string | undefined;

    const tryCoord = (targetCoord: number, label: string) => {
      const d = Math.abs(rawEndCoord - targetCoord);
      const candLen = (targetCoord - fixedCoord) * axisSign;
      if (candLen >= minLengthMm && d <= snapThresholdMm && d < bestDist) {
        bestDist = d;
        bestLen = Math.round(candLen * 10) / 10;
        bestLabel = label;
      }
    };

    if (axisIdx === 1) {
      tryCoord(0, '贴合地面');
    }
    if (axisIdx === 0 && van) {
      tryCoord(-van.width / 2, '贴合左侧车壁');
      tryCoord(van.width / 2, '贴合右侧车壁');
    }
    if (axisIdx === 2 && van) {
      tryCoord(-van.length / 2, '贴合车头前壁');
      tryCoord(van.length / 2, '贴合车尾后壁');
    }

    for (const p of parts) {
      if (!p.visible || p.id === profileId) continue;
      const half = getPartWorldHalfExtentsMm(p);
      tryCoord(p.position[axisIdx] - half[axisIdx], '对齐构件面');
      tryCoord(p.position[axisIdx] + half[axisIdx], '对齐构件面');
    }

    if (bestLen !== null) {
      return { lengthMm: bestLen, snapped: true, snapLabel: bestLabel };
    }
  }

  const step = gridSnapMm > 0 ? gridSnapMm : 10;
  return {
    lengthMm: Math.max(minLengthMm, roundStep(rawLen, step)),
    snapped: false,
  };
}


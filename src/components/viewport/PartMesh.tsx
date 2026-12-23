import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Edges, RoundedBox } from '@react-three/drei';
import { ThreeEvent } from '@react-three/fiber';
import {
  AppMode,
  M_TO_MM,
  MM_TO_M,
  Part,
  SEAT_BACKREST_THICKNESS_MM,
  SEAT_CUSHION_THICKNESS_MM,
  Vec3,
} from '../../types/design';
import {
  degToRad,
  detectPanelThicknessAxis,
  getCabinetDoorLocalAxes,
  getDrawerLocalAxes,
  getPanelPlanarAxes,
  PanelCutoutRect,
} from '../../engine/kinematics';
import { BathroomMesh } from './BathroomMesh';
import { SocketPanelMesh } from './SocketPanelMesh';
import { useDesignStore } from '../../store/useDesignStore';

interface PartMeshProps {
  part: Part;
  mode: AppMode;
  positionMm: [number, number, number];
  quaternion?: [number, number, number, number];
  isSelected: boolean;
  isLinkedHighlight?: boolean;
  dimmed?: boolean;
  interactive?: boolean;
  isPendingFirst: boolean;
  isFixedToVan: boolean;
  hasParentHinge: boolean;
  hasProfilePivot?: boolean;
  drawerPullMm?: number;
  cabinetDoorAngleDeg?: number;
  drawerHostPanel?: Part;
  panelCutouts?: PanelCutoutRect[];
  onDesignClick: (partId: string) => void;
  onAssemblyPointerDown: (partId: string, e: ThreeEvent<PointerEvent>) => void;
  onAnnotateClick?: (partId: string, hitPointMm: Vec3) => void;
  onDoubleClickZone?: () => void;
  meshRef?: (obj: THREE.Object3D | null) => void;
}

export const PartMesh: React.FC<PartMeshProps> = ({
  part,
  mode,
  positionMm,
  quaternion,
  isSelected,
  isLinkedHighlight = false,
  dimmed = false,
  interactive = true,
  isPendingFirst,
  isFixedToVan,
  hasParentHinge,
  hasProfilePivot = false,
  drawerPullMm = 0,
  cabinetDoorAngleDeg = 0,
  drawerHostPanel,
  panelCutouts,
  onDesignClick,
  onAssemblyPointerDown,
  onAnnotateClick,
  onDoubleClickZone,
  meshRef,
}) => {
  const [hovered, setHovered] = useState(false);
  const contentGroupRef = useRef<THREE.Group | null>(null);

  useEffect(() => {
    if (!interactive && hovered) {
      setHovered(false);
    }
  }, [interactive, hovered]);

  useEffect(() => {
    const root = contentGroupRef.current;
    if (!root) return;
    const targetOpacity = isSelected ? 0.52 : 0.22;
    root.traverse((obj) => {
      const meshLike = obj as THREE.Mesh;
      if (!meshLike.isMesh && !(obj as THREE.LineSegments).isLineSegments) return;
      const mats = Array.isArray(meshLike.material)
        ? (meshLike.material as THREE.Material[])
        : [meshLike.material as THREE.Material];
      for (const mat of mats) {
        if (!mat) continue;
        if (dimmed) {
          if (mat.userData.__origOpacity === undefined) {
            mat.userData.__origOpacity = mat.opacity;
            mat.userData.__origTransparent = mat.transparent;
            mat.userData.__origDepthWrite = mat.depthWrite;
          }
          mat.transparent = true;
          mat.opacity = Math.min(mat.userData.__origOpacity ?? 1, targetOpacity);
          mat.depthWrite = false;
          mat.needsUpdate = true;
        } else if (mat.userData.__origOpacity !== undefined) {
          mat.opacity = mat.userData.__origOpacity;
          mat.transparent = mat.userData.__origTransparent;
          mat.depthWrite = mat.userData.__origDepthWrite;
          delete mat.userData.__origOpacity;
          delete mat.userData.__origTransparent;
          delete mat.userData.__origDepthWrite;
          mat.needsUpdate = true;
        }
      }
    });
  }, [dimmed, isSelected, part.type, part.color, part.size, part.bathroomConfig?.curtainState, part.seatConfig?.foldedFlat]);

  const sx = Math.max(part.size[0], 1) * MM_TO_M;
  const sy = Math.max(part.size[1], 1) * MM_TO_M;
  const sz = Math.max(part.size[2], 1) * MM_TO_M;

  const cutoutPanelGeometry = useMemo(() => {
    if (part.type !== 'panel' || !panelCutouts || panelCutouts.length === 0) {
      return null;
    }
    const tAxis = detectPanelThicknessAxis(part);
    const [uAxis, vAxis] = getPanelPlanarAxes(tAxis);
    const dims = [sx, sy, sz];
    const spanU = dims[uAxis];
    const spanV = dims[vAxis];
    const thick = dims[tAxis];

    const uCoords = new Set<number>([-spanU / 2, spanU / 2]);
    const vCoords = new Set<number>([-spanV / 2, spanV / 2]);
    const holes: Array<{ u0: number; u1: number; v0: number; v1: number }> = [];

    for (const c of panelCutouts) {
      const cu = c.offsetU * MM_TO_M;
      const cv = c.offsetV * MM_TO_M;
      const hw = Math.min(spanU / 2, (c.sizeU * MM_TO_M) / 2);
      const hl = Math.min(spanV / 2, (c.sizeV * MM_TO_M) / 2);
      if (hw > 0.005 && hl > 0.005) {
        const u0 = Math.max(-spanU / 2, cu - hw);
        const u1 = Math.min(spanU / 2, cu + hw);
        const v0 = Math.max(-spanV / 2, cv - hl);
        const v1 = Math.min(spanV / 2, cv + hl);
        if (u1 - u0 > 0.002 && v1 - v0 > 0.002) {
          uCoords.add(u0);
          uCoords.add(u1);
          vCoords.add(v0);
          vCoords.add(v1);
          holes.push({ u0, u1, v0, v1 });
        }
      }
    }

    const sortedU = Array.from(uCoords).sort((a, b) => a - b);
    const sortedV = Array.from(vCoords).sort((a, b) => a - b);
    const positions: number[] = [];

    const toVec3 = (u: number, v: number, t: number): [number, number, number] => {
      const out: [number, number, number] = [0, 0, 0];
      out[uAxis] = u;
      out[vAxis] = v;
      out[tAxis] = t;
      return out;
    };

    const pushQuad = (
      a: [number, number, number],
      b: [number, number, number],
      c: [number, number, number],
      d: [number, number, number]
    ) => {
      positions.push(...a, ...b, ...c, ...a, ...c, ...d);
    };

    const numU = sortedU.length - 1;
    const numV = sortedV.length - 1;
    const solidGrid: boolean[][] = Array.from({ length: numU }, (_, i) => {
      const um = (sortedU[i] + sortedU[i + 1]) / 2;
      return Array.from({ length: numV }, (_, j) => {
        if (sortedU[i + 1] - sortedU[i] < 1e-5 || sortedV[j + 1] - sortedV[j] < 1e-5) {
          return false;
        }
        const vm = (sortedV[j] + sortedV[j + 1]) / 2;
        return !holes.some(
          (h) => um > h.u0 && um < h.u1 && vm > h.v0 && vm < h.v1
        );
      });
    });

    const isSolid = (i: number, j: number) =>
      i >= 0 && i < numU && j >= 0 && j < numV && solidGrid[i][j];

    const ht = thick / 2;
    for (let i = 0; i < numU; i++) {
      const u0 = sortedU[i];
      const u1 = sortedU[i + 1];
      for (let j = 0; j < numV; j++) {
        if (!solidGrid[i][j]) continue;
        const v0 = sortedV[j];
        const v1 = sortedV[j + 1];

        const p000 = toVec3(u0, v0, -ht);
        const p100 = toVec3(u1, v0, -ht);
        const p110 = toVec3(u1, v1, -ht);
        const p010 = toVec3(u0, v1, -ht);
        const p001 = toVec3(u0, v0, ht);
        const p101 = toVec3(u1, v0, ht);
        const p111 = toVec3(u1, v1, ht);
        const p011 = toVec3(u0, v1, ht);

        pushQuad(p001, p101, p111, p011); // +t (top)
        pushQuad(p100, p000, p010, p110); // -t (bottom)
        if (!isSolid(i, j + 1)) pushQuad(p010, p011, p111, p110); // +v
        if (!isSolid(i, j - 1)) pushQuad(p000, p100, p101, p001); // -v
        if (!isSolid(i + 1, j)) pushQuad(p100, p110, p111, p101); // +u
        if (!isSolid(i - 1, j)) pushQuad(p010, p000, p001, p011); // -u
      }
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(positions, 3)
    );
    geom.computeVertexNormals();
    return geom;
  }, [part, panelCutouts, sx, sy, sz]);

  useEffect(() => {
    return () => {
      cutoutPanelGeometry?.dispose();
    };
  }, [cutoutPanelGeometry]);

  const angleAluminumGeometry = useMemo(() => {
    if (part.type !== 'angle-aluminum') return null;
    const rawThickM =
      Math.max(0.5, part.angleAluminumConfig?.thickness ?? 2) * MM_TO_M;
    const t = Math.min(rawThickM, sy, sz);

    // Explicit watertight L-prism BufferGeometry along X ∈ [-sx/2, +sx/2],
    // shortLeg along Y ∈ [-sy/2, +sy/2], longLeg along Z ∈ [-sz/2, +sz/2].
    // Outer L corner sits at y = -sy/2, z = -sz/2.
    const hx = sx / 2;
    const hy = sy / 2;
    const hz = sz / 2;
    const positions: number[] = [];

    const pushQuad = (
      a: [number, number, number],
      b: [number, number, number],
      c: [number, number, number],
      d: [number, number, number]
    ) => {
      positions.push(...a, ...b, ...c, ...a, ...c, ...d);
    };

    const pushCapRect = (y0: number, y1: number, z0: number, z1: number) => {
      // +X cap (outward normal +X)
      pushQuad(
        [hx, y0, z0],
        [hx, y1, z0],
        [hx, y1, z1],
        [hx, y0, z1]
      );
      // -X cap (outward normal -X)
      pushQuad(
        [-hx, y0, z0],
        [-hx, y0, z1],
        [-hx, y1, z1],
        [-hx, y1, z0]
      );
    };

    const isSolidRect = t >= sy - 1e-6 || t >= sz - 1e-6;
    const contour: Array<[number, number]> = isSolidRect
      ? [
          [-hy, -hz],
          [hy, -hz],
          [hy, hz],
          [-hy, hz],
        ]
      : [
          [-hy, -hz],
          [hy, -hz],
          [hy, -hz + t],
          [-hy + t, -hz + t],
          [-hy + t, hz],
          [-hy, hz],
        ];

    // End caps at +X and -X
    if (isSolidRect) {
      pushCapRect(-hy, hy, -hz, hz);
    } else {
      // Vertical leg (full Y, thickness t along Z)
      pushCapRect(-hy, hy, -hz, -hz + t);
      // Horizontal leg (thickness t along Y, remaining Z)
      pushCapRect(-hy, -hy + t, -hz + t, hz);
    }

    // Extruded side walls around contour
    for (let i = 0; i < contour.length; i++) {
      const [y0, z0] = contour[i];
      const [y1, z1] = contour[(i + 1) % contour.length];
      pushQuad(
        [-hx, y0, z0],
        [-hx, y1, z1],
        [hx, y1, z1],
        [hx, y0, z0]
      );
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(positions, 3)
    );
    geom.computeVertexNormals();
    return geom;
  }, [part.type, part.angleAluminumConfig?.thickness, sx, sy, sz]);

  useEffect(() => {
    return () => {
      angleAluminumGeometry?.dispose();
    };
  }, [angleAluminumGeometry]);

  if (!part.visible) return null;

  const posM: [number, number, number] = [
    positionMm[0] * MM_TO_M,
    positionMm[1] * MM_TO_M,
    positionMm[2] * MM_TO_M,
  ];

  const eulerRot: [number, number, number] | undefined = quaternion
    ? undefined
    : [
      degToRad(part.rotation[0]),
      degToRad(part.rotation[1]),
      degToRad(part.rotation[2]),
    ];

  const quatObj = quaternion ? new THREE.Quaternion(...quaternion) : undefined;

  const isDrawerOrDoor =
    part.type === 'drawer' || part.type === 'cabinet-door';
  const canRotateInAssembly =
    isDrawerOrDoor || ((hasParentHinge || hasProfilePivot) && !isFixedToVan);

  const edgeColor = isPendingFirst
    ? '#f59e0b'
    : isSelected
      ? '#38bdf8'
      : isLinkedHighlight
        ? '#34d399'
        : hovered
          ? mode === 'assembly'
            ? isDrawerOrDoor
              ? '#38bdf8'
              : hasProfilePivot && !isFixedToVan
                ? '#c084fc'
                : hasParentHinge && !isFixedToVan
                  ? '#fbbf24'
                  : '#64748b'
            : '#93c5fd'
          : '#1e293b';

  const edgeOpacity =
    isPendingFirst || isSelected || isLinkedHighlight ? 1 : hovered ? 0.9 : 0.35;

  const handlePointerOver = (e: ThreeEvent<PointerEvent>) => {
    if (!interactive) return;
    e.stopPropagation();
    setHovered(true);
    if (mode === 'assembly') {
      document.body.style.cursor = canRotateInAssembly ? 'grab' : 'default';
    } else {
      document.body.style.cursor = 'pointer';
    }
  };

  const handlePointerOut = (e: ThreeEvent<PointerEvent>) => {
    if (!interactive) return;
    e.stopPropagation();
    setHovered(false);
    document.body.style.cursor = 'auto';
  };

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    if (!interactive) return;
    e.stopPropagation();
    if (mode === 'design') {
      onDesignClick(part.id);
    } else if (mode === 'annotate' && onAnnotateClick) {
      onAnnotateClick(part.id, [
        e.point.x * M_TO_MM,
        e.point.y * M_TO_MM,
        e.point.z * M_TO_MM,
      ]);
    }
  };

  const handlePointerDown = (e: ThreeEvent<PointerEvent>) => {
    if (!interactive) return;
    if (mode === 'assembly') {
      e.stopPropagation();
      onAssemblyPointerDown(part.id, e);
    }
  };

  const emissive = isPendingFirst
    ? '#b45309'
    : isSelected
      ? '#0369a1'
      : isLinkedHighlight
        ? '#10b981'
        : hovered && mode === 'assembly' && canRotateInAssembly
          ? isDrawerOrDoor
            ? '#0c4a6e'
            : hasProfilePivot && !hasParentHinge
              ? '#581c87'
              : '#78350f'
          : '#000000';

  const emissiveIntensity = isPendingFirst
    ? 0.35
    : isSelected
      ? 0.22
      : isLinkedHighlight
        ? 0.32
        : hovered
          ? 0.14
          : 0;

  return (
    <group
      ref={meshRef}
      position={posM}
      rotation={eulerRot}
      quaternion={quatObj}
    >
      <group
        ref={contentGroupRef}
        onClick={
          !interactive
            ? (e) => {
                if (e.delta > 4) return;
                const st = useDesignStore.getState();
                if (st.mode === 'annotate') {
                  if (st.annotateTool === 'select') {
                    e.stopPropagation();
                    st.selectAnnotation(null);
                  }
                } else if (st.mode === 'assembly' || st.activeTool === 'select') {
                  e.stopPropagation();
                  st.selectPart(null);
                }
              }
            : undefined
        }
        onDoubleClick={
          onDoubleClickZone
            ? (e) => {
                e.stopPropagation();
                onDoubleClickZone();
              }
            : undefined
        }
      >
      {part.type === 'sink' ? (
        (() => {
          const cfg = part.sinkConfig;
          const tAxis = cfg?.thicknessAxis ?? 1;
          const [uAxis, vAxis] = getPanelPlanarAxes(tAxis);
          const dims = [sx, sy, sz];
          const W = dims[uAxis];
          const L = dims[vAxis];
          const H = dims[tAxis];
          const cw = Math.min(W - 0.008, (cfg?.cutoutWidth ?? 380) * MM_TO_M);
          const cl = Math.min(L - 0.008, (cfg?.cutoutLength ?? 320) * MM_TO_M);

          const makeSize = (uVal: number, vVal: number, tVal: number): [number, number, number] => {
            const out: [number, number, number] = [0.01, 0.01, 0.01];
            out[uAxis] = Math.max(0.002, uVal);
            out[vAxis] = Math.max(0.002, vVal);
            out[tAxis] = Math.max(0.002, tVal);
            return out;
          };
          const makePos = (uVal: number, vVal: number, tVal: number): [number, number, number] => {
            const out: [number, number, number] = [0, 0, 0];
            out[uAxis] = uVal;
            out[vAxis] = vVal;
            out[tAxis] = tVal;
            return out;
          };

          const rimThick = 0.004;
          const wallThick = 0.003;
          const rimU = Math.max(0.004, (W - cw) / 2);
          const rimV = Math.max(0.004, (L - cl) / 2);
          const rimT = H / 2 - rimThick / 2;
          const basinH = Math.max(0.01, H - rimThick);
          const basinCenterT = -rimThick / 2;

          const faucetSide = cfg?.faucetSide ?? 'top';
          const showFaucet = cfg?.showFaucet ?? true;

          // Two corner holes on the chosen faucetSide
          const holeOffsetU = Math.max(0.02, cw / 2 - 0.028);
          const holeOffsetV = Math.max(0.02, cl / 2 - 0.028);
          const rimCenterU = cw / 2 + rimU / 2;
          const rimCenterV = cl / 2 + rimV / 2;

          const holePositions: Array<[number, number, number]> =
            faucetSide === 'top'
              ? [
                makePos(-holeOffsetU, -rimCenterV, rimT + rimThick / 2 + 0.0006),
                makePos(holeOffsetU, -rimCenterV, rimT + rimThick / 2 + 0.0006),
              ]
              : faucetSide === 'bottom'
                ? [
                  makePos(-holeOffsetU, rimCenterV, rimT + rimThick / 2 + 0.0006),
                  makePos(holeOffsetU, rimCenterV, rimT + rimThick / 2 + 0.0006),
                ]
                : faucetSide === 'left'
                  ? [
                    makePos(-rimCenterU, -holeOffsetV, rimT + rimThick / 2 + 0.0006),
                    makePos(-rimCenterU, holeOffsetV, rimT + rimThick / 2 + 0.0006),
                  ]
                  : [
                    makePos(rimCenterU, -holeOffsetV, rimT + rimThick / 2 + 0.0006),
                    makePos(rimCenterU, holeOffsetV, rimT + rimThick / 2 + 0.0006),
                  ];

          // Faucet spout direction pointing toward basin center from holePositions[0]
          const spoutDirU =
            faucetSide === 'left' ? 1 : faucetSide === 'right' ? -1 : 0;
          const spoutDirV =
            faucetSide === 'top' ? 1 : faucetSide === 'bottom' ? -1 : 0;
          const baseHole = holePositions[0];
          const faucetReach = 0.095;
          const faucetHeight = 0.14;

          return (
            <group>
              {/* Top rim flanges (4 strips around cutout) */}
              {([-1, 1] as const).map((s) => (
                <mesh
                  key={`rim-u-${s}`}
                  position={makePos(s * (cw / 2 + rimU / 2), 0, rimT)}
                  castShadow
                  receiveShadow
                  onPointerOver={handlePointerOver}
                  onPointerOut={handlePointerOut}
                  onClick={handleClick}
                  onPointerDown={handlePointerDown}
                >
                  <boxGeometry args={makeSize(rimU, L, rimThick)} />
                  <meshStandardMaterial
                    color={part.color}
                    roughness={0.32}
                    metalness={0.78}
                    emissive={emissive}
                    emissiveIntensity={emissiveIntensity}
                  />
                  <Edges color={edgeColor} threshold={15} transparent opacity={Math.max(0.45, edgeOpacity)} />
                </mesh>
              ))}
              {([-1, 1] as const).map((s) => (
                <mesh
                  key={`rim-v-${s}`}
                  position={makePos(0, s * (cl / 2 + rimV / 2), rimT)}
                  castShadow
                  receiveShadow
                  onPointerOver={handlePointerOver}
                  onPointerOut={handlePointerOut}
                  onClick={handleClick}
                  onPointerDown={handlePointerDown}
                >
                  <boxGeometry args={makeSize(cw, rimV, rimThick)} />
                  <meshStandardMaterial
                    color={part.color}
                    roughness={0.32}
                    metalness={0.78}
                    emissive={emissive}
                    emissiveIntensity={emissiveIntensity}
                  />
                  <Edges color={edgeColor} threshold={15} transparent opacity={Math.max(0.45, edgeOpacity)} />
                </mesh>
              ))}

              {/* Basin walls (4 sides) */}
              {([-1, 1] as const).map((s) => (
                <mesh
                  key={`basin-u-${s}`}
                  position={makePos(s * (cw / 2 - wallThick / 2), 0, basinCenterT)}
                  castShadow
                  receiveShadow
                  onPointerOver={handlePointerOver}
                  onPointerOut={handlePointerOut}
                  onClick={handleClick}
                  onPointerDown={handlePointerDown}
                >
                  <boxGeometry args={makeSize(wallThick, cl, basinH)} />
                  <meshStandardMaterial
                    color="#94a3b8"
                    roughness={0.35}
                    metalness={0.75}
                    emissive={emissive}
                    emissiveIntensity={emissiveIntensity}
                  />
                </mesh>
              ))}
              {([-1, 1] as const).map((s) => (
                <mesh
                  key={`basin-v-${s}`}
                  position={makePos(0, s * (cl / 2 - wallThick / 2), basinCenterT)}
                  castShadow
                  receiveShadow
                  onPointerOver={handlePointerOver}
                  onPointerOut={handlePointerOut}
                  onClick={handleClick}
                  onPointerDown={handlePointerDown}
                >
                  <boxGeometry args={makeSize(cw - wallThick * 2, wallThick, basinH)} />
                  <meshStandardMaterial
                    color="#94a3b8"
                    roughness={0.35}
                    metalness={0.75}
                    emissive={emissive}
                    emissiveIntensity={emissiveIntensity}
                  />
                </mesh>
              ))}

              {/* Basin bottom + drain strainer */}
              <mesh
                position={makePos(0, 0, -H / 2 + wallThick / 2)}
                castShadow
                receiveShadow
                onPointerOver={handlePointerOver}
                onPointerOut={handlePointerOut}
                onClick={handleClick}
                onPointerDown={handlePointerDown}
              >
                <boxGeometry args={makeSize(cw, cl, wallThick)} />
                <meshStandardMaterial
                  color="#94a3b8"
                  roughness={0.38}
                  metalness={0.72}
                  emissive={emissive}
                  emissiveIntensity={emissiveIntensity}
                />
                <Edges color={edgeColor} threshold={15} transparent opacity={0.4} />
              </mesh>
              <mesh
                position={makePos(0, 0, -H / 2 + wallThick + 0.001)}
                raycast={() => null}
              >
                <cylinderGeometry args={[0.026, 0.026, 0.002, 20]} />
                <meshStandardMaterial color="#1e293b" roughness={0.6} metalness={0.5} />
              </mesh>

              {/* Two corner faucet holes on faucetSide */}
              {holePositions.map((hPos, idx) => (
                <mesh key={`fhole-${idx}`} position={hPos} raycast={() => null}>
                  <cylinderGeometry args={[0.01, 0.01, 0.002, 16]} />
                  <meshStandardMaterial color="#0f172a" roughness={0.85} />
                </mesh>
              ))}

              {/* Optional 3D faucet */}
              {showFaucet && (
                <group>
                  {/* Vertical stem */}
                  <mesh
                    position={[
                      baseHole[0] + (tAxis === 0 ? faucetHeight / 2 : 0),
                      baseHole[1] + (tAxis === 1 ? faucetHeight / 2 : 0),
                      baseHole[2] + (tAxis === 2 ? faucetHeight / 2 : 0),
                    ]}
                    castShadow
                    raycast={() => null}
                  >
                    <cylinderGeometry args={[0.01, 0.012, faucetHeight, 16]} />
                    <meshStandardMaterial color="#e2e8f0" roughness={0.22} metalness={0.88} />
                  </mesh>
                  {/* Horizontal spout arm toward basin */}
                  <mesh
                    position={[
                      baseHole[0] +
                      (tAxis === 0 ? faucetHeight : 0) +
                      (uAxis === 0 ? spoutDirU * (faucetReach / 2) : 0) +
                      (vAxis === 0 ? spoutDirV * (faucetReach / 2) : 0),
                      baseHole[1] +
                      (tAxis === 1 ? faucetHeight : 0) +
                      (uAxis === 1 ? spoutDirU * (faucetReach / 2) : 0) +
                      (vAxis === 1 ? spoutDirV * (faucetReach / 2) : 0),
                      baseHole[2] +
                      (tAxis === 2 ? faucetHeight : 0) +
                      (uAxis === 2 ? spoutDirU * (faucetReach / 2) : 0) +
                      (vAxis === 2 ? spoutDirV * (faucetReach / 2) : 0),
                    ]}
                    castShadow
                    raycast={() => null}
                  >
                    <boxGeometry
                      args={makeSize(
                        spoutDirU !== 0 ? faucetReach : 0.016,
                        spoutDirV !== 0 ? faucetReach : 0.016,
                        0.016
                      )}
                    />
                    <meshStandardMaterial color="#e2e8f0" roughness={0.22} metalness={0.88} />
                  </mesh>
                  {/* Spout nozzle downward */}
                  <mesh
                    position={[
                      baseHole[0] +
                      (tAxis === 0 ? faucetHeight - 0.016 : 0) +
                      (uAxis === 0 ? spoutDirU * faucetReach : 0) +
                      (vAxis === 0 ? spoutDirV * faucetReach : 0),
                      baseHole[1] +
                      (tAxis === 1 ? faucetHeight - 0.016 : 0) +
                      (uAxis === 1 ? spoutDirU * faucetReach : 0) +
                      (vAxis === 1 ? spoutDirV * faucetReach : 0),
                      baseHole[2] +
                      (tAxis === 2 ? faucetHeight - 0.016 : 0) +
                      (uAxis === 2 ? spoutDirU * faucetReach : 0) +
                      (vAxis === 2 ? spoutDirV * faucetReach : 0),
                    ]}
                    castShadow
                    raycast={() => null}
                  >
                    <cylinderGeometry args={[0.008, 0.008, 0.028, 12]} />
                    <meshStandardMaterial color="#cbd5e1" roughness={0.25} metalness={0.85} />
                  </mesh>
                </group>
              )}
            </group>
          );
        })()
      ) : part.type === 'socket-86' ? (
        <SocketPanelMesh
          part={part}
          sx={sx}
          sy={sy}
          sz={sz}
          emissive={emissive}
          emissiveIntensity={emissiveIntensity}
          edgeColor={edgeColor}
          edgeOpacity={edgeOpacity}
          onPointerOver={handlePointerOver}
          onPointerOut={handlePointerOut}
          onClick={handleClick}
          onPointerDown={handlePointerDown}
        />
      ) : part.type === 'cabinet-door' ? (
        (() => {
          const cfg = part.cabinetDoorConfig;
          const axes = drawerHostPanel
            ? getCabinetDoorLocalAxes(drawerHostPanel, cfg)
            : { widthAxis: 0 as const, depthAxis: 2 as const, heightAxis: 1 as const };
          const { widthAxis, depthAxis, heightAxis } = axes;
          const dims = [sx, sy, sz];
          const W = dims[widthAxis];
          const T = dims[depthAxis];
          const H = dims[heightAxis];

          const hingeSide = cfg?.hingeSide ?? 'left';
          const faceSign = cfg?.faceSign ?? 1;

          const makeSize = (wVal: number, tVal: number, hVal: number): [number, number, number] => {
            const out: [number, number, number] = [0.01, 0.01, 0.01];
            out[widthAxis] = Math.max(0.002, wVal);
            out[depthAxis] = Math.max(0.002, tVal);
            out[heightAxis] = Math.max(0.002, hVal);
            return out;
          };
          const makePos = (wVal: number, dVal: number, hVal: number): [number, number, number] => {
            const out: [number, number, number] = [0, 0, 0];
            out[widthAxis] = wVal;
            out[depthAxis] = dVal;
            out[heightAxis] = hVal;
            return out;
          };

          // Hinge pivot at outer edge (faceSign * T / 2) on the selected hingeSide
          let pivotT = 0;
          let pivotV = 0;
          const pivotP = faceSign * (T / 2);
          if (hingeSide === 'left') pivotT = -W / 2;
          else if (hingeSide === 'right') pivotT = W / 2;
          else if (hingeSide === 'top') pivotV = H / 2;
          else pivotV = -H / 2;

          // Compute exact rotation quaternion around hinge axis so door swings outward toward faceSign
          const freeDir = new THREE.Vector3(...makePos(-pivotT, 0, -pivotV));
          if (freeDir.lengthSq() < 1e-8) freeDir.set(1, 0, 0);
          freeDir.normalize();
          const outDir = new THREE.Vector3(...makePos(0, faceSign, 0)).normalize();
          const rotAxis = new THREE.Vector3().crossVectors(freeDir, outDir).normalize();
          const hingeQuat = new THREE.Quaternion().setFromAxisAngle(
            rotAxis,
            degToRad(cabinetDoorAngleDeg)
          );

          // Small 1mm-per-side visual reveal gap for inset panel-mounted doors to prevent z-fighting
          const visualGap = cfg?.mountMode === 'panel' ? 0.002 : 0;
          const doorSize = makeSize(
            Math.max(0.01, W - visualGap),
            T,
            Math.max(0.01, H - visualGap)
          );
          const isHorizHinge = hingeSide === 'top' || hingeSide === 'bottom';
          const hingeSpan = isHorizHinge ? Math.min(0.045, W * 0.18) : Math.min(0.045, H * 0.18);
          const hingeSize = isHorizHinge
            ? makeSize(hingeSpan, 0.008, 0.008)
            : makeSize(0.008, 0.008, hingeSpan);
          const hingeOffsets = isHorizHinge
            ? [
              makePos(-W * 0.28, faceSign * (T / 2 + 0.002), pivotV),
              makePos(W * 0.28, faceSign * (T / 2 + 0.002), pivotV),
            ]
            : [
              makePos(pivotT, faceSign * (T / 2 + 0.002), -H * 0.28),
              makePos(pivotT, faceSign * (T / 2 + 0.002), H * 0.28),
            ];

          // Handle on opposite side from hinge
          const handleLen = isHorizHinge ? Math.min(0.14, W * 0.35) : Math.min(0.14, H * 0.35);
          const handleSize = isHorizHinge
            ? makeSize(handleLen, 0.01, 0.012)
            : makeSize(0.012, 0.01, handleLen);
          const handlePos =
            hingeSide === 'left'
              ? makePos(W / 2 - 0.025, faceSign * (T / 2 + 0.006), 0)
              : hingeSide === 'right'
                ? makePos(-W / 2 + 0.025, faceSign * (T / 2 + 0.006), 0)
                : hingeSide === 'top'
                  ? makePos(0, faceSign * (T / 2 + 0.006), -H / 2 + 0.025)
                  : makePos(0, faceSign * (T / 2 + 0.006), H / 2 - 0.025);

          return (
            <group
              position={makePos(pivotT, pivotP, pivotV)}
              quaternion={hingeQuat}
            >
              <group position={makePos(-pivotT, -pivotP, -pivotV)}>
                <mesh
                  castShadow
                  receiveShadow
                  onPointerOver={handlePointerOver}
                  onPointerOut={handlePointerOut}
                  onClick={handleClick}
                  onPointerDown={handlePointerDown}
                >
                  <boxGeometry args={doorSize} />
                  <meshStandardMaterial
                    color={part.color}
                    roughness={0.62}
                    metalness={0.06}
                    emissive={emissive}
                    emissiveIntensity={emissiveIntensity}
                  />
                  <Edges color={edgeColor} threshold={15} transparent opacity={Math.max(0.45, edgeOpacity)} />
                </mesh>

                {/* Two metallic hinge barrels on the hinge side */}
                {hingeOffsets.map((hPos, idx) => (
                  <mesh key={`hinge-${idx}`} position={hPos} raycast={() => null}>
                    <boxGeometry args={hingeSize} />
                    <meshStandardMaterial
                      color="#f59e0b"
                      roughness={0.3}
                      metalness={0.8}
                    />
                  </mesh>
                ))}

                {/* Door handle on opposite side */}
                <mesh position={handlePos} raycast={() => null}>
                  <boxGeometry args={handleSize} />
                  <meshStandardMaterial
                    color="#38bdf8"
                    roughness={0.35}
                    metalness={0.75}
                  />
                </mesh>
              </group>
            </group>
          );
        })()
      ) : part.type === 'drawer' ? (
        (() => {
          const cfg = part.drawerConfig;
          const axes = drawerHostPanel
            ? getDrawerLocalAxes(drawerHostPanel)
            : { tAxis: 0 as const, pullAxis: 2 as const, vertAxis: 1 as const };
          const { tAxis, pullAxis, vertAxis } = axes;
          const dims = [sx, sy, sz];
          const W = dims[tAxis];
          const D = dims[pullAxis];
          const H = dims[vertAxis];

          const railThick = Math.min(0.014, W * 0.09);
          const railH = Math.min(0.045, H * 0.72);
          const railY = -H / 2 + railH / 2 + Math.min(0.006, H * 0.08);
          const innerW = Math.max(0.012, W - 2 * railThick);
          const bottomThick = Math.min(0.012, H * 0.35);
          const wallThick = Math.min(0.015, innerW * 0.14, D * 0.14);
          const wallH = Math.max(0.004, H - bottomThick);
          const hasWalls = cfg?.hasWalls ?? true;
          const pullSign = cfg?.pullSign ?? 1;
          const pullOffsetM = pullSign * drawerPullMm * MM_TO_M;

          const makeSize = (wVal: number, dVal: number, hVal: number): [number, number, number] => {
            const out: [number, number, number] = [0.01, 0.01, 0.01];
            out[tAxis] = Math.max(0.002, wVal);
            out[pullAxis] = Math.max(0.002, dVal);
            out[vertAxis] = Math.max(0.002, hVal);
            return out;
          };
          const makePos = (tVal: number, pVal: number, vVal: number): [number, number, number] => {
            const out: [number, number, number] = [0, 0, 0];
            out[tAxis] = tVal;
            out[pullAxis] = pVal;
            out[vertAxis] = vVal;
            return out;
          };

          const outerRailSize = makeSize(railThick * 0.55, D, railH);
          const innerRailSize = makeSize(railThick * 0.5, D * 0.96, railH * 0.58);
          const bottomLen = hasWalls ? Math.max(0.004, D - wallThick) : D;
          const bottomPosPull = hasWalls ? -pullSign * (wallThick / 2) : 0;
          const bottomSize = makeSize(innerW, bottomLen, bottomThick);
          const sideWallSize = makeSize(wallThick, Math.max(0.004, D - wallThick), wallH);
          const backWallSize = makeSize(Math.max(0.004, innerW - 2 * wallThick), wallThick, wallH);
          // Front drawer door extends across full width W (covering both side rails) and full height H
          const frontDoorSize = makeSize(W, wallThick, H);
          const handleSize = makeSize(Math.min(W * 0.45, 0.14), 0.01, Math.min(H * 0.25, 0.016));

          const pullGroupPos = makePos(0, pullOffsetM, 0);

          return (
            <group>
              {/* Fixed outer slide rail tracks on both host panels */}
              {([-1, 1] as const).map((side) => (
                <mesh
                  key={`outer-${side}`}
                  position={makePos(side * (W / 2 - (railThick * 0.55) / 2), 0, railY)}
                  castShadow
                  receiveShadow
                  onPointerOver={handlePointerOver}
                  onPointerOut={handlePointerOut}
                  onClick={handleClick}
                  onPointerDown={handlePointerDown}
                >
                  <boxGeometry args={outerRailSize} />
                  <meshStandardMaterial
                    color="#64748b"
                    roughness={0.32}
                    metalness={0.78}
                    emissive={emissive}
                    emissiveIntensity={emissiveIntensity}
                  />
                  <Edges color={edgeColor} threshold={15} transparent opacity={Math.max(0.45, edgeOpacity)} />
                </mesh>
              ))}

              {/* Sliding drawer assembly (inner rails + bottom board + optional walls) */}
              <group position={pullGroupPos}>
                {/* Inner rail runners */}
                {([-1, 1] as const).map((side) => (
                  <mesh
                    key={`inner-${side}`}
                    position={makePos(side * (innerW / 2 + (railThick * 0.5) / 2), 0, railY)}
                    raycast={() => null}
                  >
                    <boxGeometry args={innerRailSize} />
                    <meshStandardMaterial
                      color="#94a3b8"
                      roughness={0.28}
                      metalness={0.82}
                    />
                  </mesh>
                ))}

                {/* Bottom board (always rendered) */}
                <mesh
                  position={makePos(0, bottomPosPull, -H / 2 + bottomThick / 2)}
                  castShadow
                  receiveShadow
                  onPointerOver={handlePointerOver}
                  onPointerOut={handlePointerOut}
                  onClick={handleClick}
                  onPointerDown={handlePointerDown}
                >
                  <boxGeometry args={bottomSize} />
                  <meshStandardMaterial
                    color={part.color}
                    roughness={0.72}
                    metalness={0.05}
                    emissive={emissive}
                    emissiveIntensity={emissiveIntensity}
                  />
                  <Edges color={edgeColor} threshold={15} transparent opacity={Math.max(0.45, edgeOpacity)} />
                </mesh>

                {/* Optional drawer walls (left, right, back + extended front door + pull handle) */}
                {hasWalls && (
                  <>
                    {([-1, 1] as const).map((side) => (
                      <mesh
                        key={`wall-side-${side}`}
                        position={makePos(
                          side * (innerW / 2 - wallThick / 2),
                          -pullSign * (wallThick / 2),
                          -H / 2 + bottomThick + wallH / 2
                        )}
                        castShadow
                        receiveShadow
                        onPointerOver={handlePointerOver}
                        onPointerOut={handlePointerOut}
                        onClick={handleClick}
                        onPointerDown={handlePointerDown}
                      >
                        <boxGeometry args={sideWallSize} />
                        <meshStandardMaterial
                          color={part.color}
                          roughness={0.68}
                          metalness={0.05}
                          emissive={emissive}
                          emissiveIntensity={emissiveIntensity}
                        />
                        <Edges color={edgeColor} threshold={15} transparent opacity={Math.max(0.45, edgeOpacity)} />
                      </mesh>
                    ))}
                    {/* Back wall */}
                    <mesh
                      position={makePos(
                        0,
                        -pullSign * (D / 2 - wallThick / 2),
                        -H / 2 + bottomThick + wallH / 2
                      )}
                      castShadow
                      receiveShadow
                      onPointerOver={handlePointerOver}
                      onPointerOut={handlePointerOut}
                      onClick={handleClick}
                      onPointerDown={handlePointerDown}
                    >
                      <boxGeometry args={backWallSize} />
                      <meshStandardMaterial
                        color={part.color}
                        roughness={0.68}
                        metalness={0.05}
                        emissive={emissive}
                        emissiveIntensity={emissiveIntensity}
                      />
                      <Edges color={edgeColor} threshold={15} transparent opacity={Math.max(0.45, edgeOpacity)} />
                    </mesh>
                    {/* Extended front drawer door covering both side rails */}
                    <mesh
                      position={makePos(
                        0,
                        pullSign * (D / 2 - wallThick / 2),
                        0
                      )}
                      castShadow
                      receiveShadow
                      onPointerOver={handlePointerOver}
                      onPointerOut={handlePointerOut}
                      onClick={handleClick}
                      onPointerDown={handlePointerDown}
                    >
                      <boxGeometry args={frontDoorSize} />
                      <meshStandardMaterial
                        color={part.color}
                        roughness={0.65}
                        metalness={0.05}
                        emissive={emissive}
                        emissiveIntensity={emissiveIntensity}
                      />
                      <Edges color={edgeColor} threshold={15} transparent opacity={Math.max(0.45, edgeOpacity)} />
                    </mesh>
                    {/* Front pull handle indicator */}
                    <mesh
                      position={makePos(
                        0,
                        pullSign * (D / 2 + 0.005),
                        H * 0.15
                      )}
                      raycast={() => null}
                    >
                      <boxGeometry args={handleSize} />
                      <meshStandardMaterial
                        color="#38bdf8"
                        roughness={0.35}
                        metalness={0.7}
                      />
                    </mesh>
                  </>
                )}
              </group>
            </group>
          );
        })()
      ) : part.type === 'slide-rail' ? (
        (() => {
          const cfg = part.slideRailConfig;
          const tAxis = cfg?.thicknessAxis ?? 1;
          const faceSign = cfg?.faceSign ?? 1;
          const [uAxis, vAxis] = getPanelPlanarAxes(tAxis);
          const runAxis = (cfg?.runAxisIndex ?? 0) === 0 ? uAxis : vAxis;
          const acrossAxis = (cfg?.runAxisIndex ?? 0) === 0 ? vAxis : uAxis;

          const dims = [sx, sy, sz];
          const grooveArgs: [number, number, number] = [sx, sy, sz];
          grooveArgs[runAxis] = dims[runAxis] * 0.96;
          grooveArgs[acrossAxis] = dims[acrossAxis] * 0.44;
          grooveArgs[tAxis] = 0.002;

          const groovePos: [number, number, number] = [0, 0, 0];
          groovePos[tAxis] = faceSign * (dims[tAxis] / 2 + 0.0008);

          const runnerArgs: [number, number, number] = [sx, sy, sz];
          runnerArgs[runAxis] = Math.min(dims[runAxis] * 0.22, 0.09);
          runnerArgs[acrossAxis] = dims[acrossAxis] * 0.34;
          runnerArgs[tAxis] = 0.003;

          const runnerPos: [number, number, number] = [0, 0, 0];
          runnerPos[tAxis] = faceSign * (dims[tAxis] / 2 + 0.0018);

          return (
            <group>
              {/* Metallic recessed slide rail body */}
              <mesh
                castShadow
                receiveShadow
                onPointerOver={handlePointerOver}
                onPointerOut={handlePointerOut}
                onClick={handleClick}
                onPointerDown={handlePointerDown}
              >
                <boxGeometry args={[sx, sy, sz]} />
                <meshStandardMaterial
                  color={part.color}
                  roughness={0.28}
                  metalness={0.8}
                  emissive={emissive}
                  emissiveIntensity={emissiveIntensity}
                />
                <Edges
                  color={edgeColor}
                  threshold={15}
                  transparent
                  opacity={Math.max(0.55, edgeOpacity)}
                />
              </mesh>
              {/* Dark recessed track channel */}
              <mesh position={groovePos} raycast={() => null}>
                <boxGeometry args={grooveArgs} />
                <meshStandardMaterial
                  color="#0f172a"
                  roughness={0.85}
                  metalness={0.3}
                />
              </mesh>
              {/* Center sliding carriage / bearing indicator */}
              <mesh position={runnerPos} raycast={() => null}>
                <boxGeometry args={runnerArgs} />
                <meshStandardMaterial
                  color="#38bdf8"
                  roughness={0.35}
                  metalness={0.65}
                />
              </mesh>
            </group>
          );
        })()
      ) : part.type === 'overhead-bag' ? (
        <group>
          {/* Soft fabric rounded overhead storage bag body */}
          <RoundedBox
            args={[sx, sy, sz]}
            radius={Math.min(0.032, sx * 0.18, sy * 0.22, sz * 0.18)}
            smoothness={4}
            castShadow
            receiveShadow
            onPointerOver={handlePointerOver}
            onPointerOut={handlePointerOut}
            onClick={handleClick}
            onPointerDown={handlePointerDown}
          >
            <meshStandardMaterial
              color={part.color}
              roughness={0.88}
              metalness={0.03}
              emissive={emissive}
              emissiveIntensity={emissiveIntensity}
            />
            {(isSelected || isLinkedHighlight || hovered || isPendingFirst) && (
              <Edges color={edgeColor} threshold={25} />
            )}
          </RoundedBox>
          {/* Top ceiling mounting bracket bar flush with van roof */}
          <mesh position={[0, sy / 2 - 0.006, 0]} raycast={() => null}>
            <boxGeometry args={[sx * 0.92, 0.014, sz * 0.94]} />
            <meshStandardMaterial
              color="#1e293b"
              roughness={0.45}
              metalness={0.65}
            />
          </mesh>
          {/* Side zipper seam & webbing straps on both X faces */}
          {[-1, 1].map((side) => (
            <group key={side}>
              <mesh
                position={[side * (sx / 2 + 0.001), -sy * 0.08, 0]}
                raycast={() => null}
              >
                <boxGeometry args={[0.002, 0.012, sz * 0.88]} />
                <meshStandardMaterial color="#0f172a" roughness={0.75} />
              </mesh>
              {[-sz * 0.26, sz * 0.26].map((zOff, idx) => (
                <mesh
                  key={idx}
                  position={[side * (sx / 2 + 0.002), sy * 0.06, zOff]}
                  raycast={() => null}
                >
                  <boxGeometry args={[0.003, sy * 0.72, 0.024]} />
                  <meshStandardMaterial color="#334155" roughness={0.8} />
                </mesh>
              ))}
            </group>
          ))}
        </group>
      ) : part.type === 'bathroom' ? (
        <BathroomMesh
          sx={sx}
          sy={sy}
          sz={sz}
          curtainState={part.bathroomConfig?.curtainState ?? 'expanded'}
          color={part.color}
          emissive={emissive}
          emissiveIntensity={emissiveIntensity}
          isHighlighted={isSelected || isLinkedHighlight || hovered || isPendingFirst}
          edgeColor={edgeColor}
          onPointerOver={handlePointerOver}
          onPointerOut={handlePointerOut}
          onClick={handleClick}
          onPointerDown={handlePointerDown}
        />
      ) : part.type === 'seat-single' || part.type === 'seat-double' ? (
        (() => {
          const isDouble = part.type === 'seat-double';
          const cfg = part.seatConfig ?? {
            seatWidth: part.size[0],
            seatHeight: 420,
            seatDepth: 480,
            backrestHeight: 620,
            foldedFlat: false,
          };
          const seatW = cfg.seatWidth * MM_TO_M;
          const seatH = cfg.seatHeight * MM_TO_M;
          const seatD = cfg.seatDepth * MM_TO_M;
          const backH = cfg.backrestHeight * MM_TO_M;
          const cushT = SEAT_CUSHION_THICKNESS_MM * MM_TO_M;
          const backT = SEAT_BACKREST_THICKNESS_MM * MM_TO_M;
          const baseH = Math.max(0.06, seatH - cushT);

          const yBottom = -sy / 2;
          const zRear = -sz / 2;
          const seatOffsets = isDouble ? [-seatW / 4, seatW / 4] : [0];
          const unitW = isDouble ? seatW / 2 - 0.008 : seatW;

          return (
            <group>
              {/* Metal seat pedestal / base */}
              <mesh
                position={[0, yBottom + baseH / 2, zRear + seatD / 2]}
                castShadow
                receiveShadow
                onPointerOver={handlePointerOver}
                onPointerOut={handlePointerOut}
                onClick={handleClick}
                onPointerDown={handlePointerDown}
              >
                <boxGeometry
                  args={[
                    Math.max(0.1, seatW - 0.08),
                    baseH,
                    Math.max(0.1, seatD - 0.08),
                  ]}
                />
                <meshStandardMaterial
                  color="#1e293b"
                  roughness={0.5}
                  metalness={0.55}
                  emissive={emissive}
                  emissiveIntensity={emissiveIntensity}
                />
                {(isSelected || isLinkedHighlight || hovered || isPendingFirst) && (
                  <Edges color={edgeColor} threshold={20} />
                )}
              </mesh>

              {/* Seat cushion(s) */}
              {seatOffsets.map((xOff, idx) => (
                <RoundedBox
                  key={`seat-${idx}`}
                  args={[unitW, cushT, seatD]}
                  radius={0.025}
                  smoothness={4}
                  position={[xOff, yBottom + seatH - cushT / 2, zRear + seatD / 2]}
                  castShadow
                  receiveShadow
                  onPointerOver={handlePointerOver}
                  onPointerOut={handlePointerOut}
                  onClick={handleClick}
                  onPointerDown={handlePointerDown}
                >
                  <meshStandardMaterial
                    color={part.color}
                    roughness={0.85}
                    metalness={0.04}
                    emissive={emissive}
                    emissiveIntensity={emissiveIntensity}
                  />
                  {(isSelected || isLinkedHighlight || hovered || isPendingFirst) && (
                    <Edges color={edgeColor} threshold={25} />
                  )}
                </RoundedBox>
              ))}

              {/* Backrest(s): upright OR folded flat on top of seat cushion */}
              {seatOffsets.map((xOff, idx) =>
                cfg.foldedFlat ? (
                  <RoundedBox
                    key={`back-flat-${idx}`}
                    args={[unitW, backT, backH]}
                    radius={0.025}
                    smoothness={4}
                    position={[
                      xOff,
                      yBottom + seatH + backT / 2,
                      zRear + backH / 2,
                    ]}
                    castShadow
                    receiveShadow
                    onPointerOver={handlePointerOver}
                    onPointerOut={handlePointerOut}
                    onClick={handleClick}
                    onPointerDown={handlePointerDown}
                  >
                    <meshStandardMaterial
                      color={part.color}
                      roughness={0.85}
                      metalness={0.04}
                      emissive={emissive}
                      emissiveIntensity={emissiveIntensity}
                    />
                    {(isSelected || isLinkedHighlight || hovered || isPendingFirst) && (
                      <Edges color={edgeColor} threshold={25} />
                    )}
                  </RoundedBox>
                ) : (
                  <RoundedBox
                    key={`back-up-${idx}`}
                    args={[unitW, backH, backT]}
                    radius={0.025}
                    smoothness={4}
                    position={[
                      xOff,
                      yBottom + seatH + backH / 2,
                      zRear + backT / 2,
                    ]}
                    castShadow
                    receiveShadow
                    onPointerOver={handlePointerOver}
                    onPointerOut={handlePointerOut}
                    onClick={handleClick}
                    onPointerDown={handlePointerDown}
                  >
                    <meshStandardMaterial
                      color={part.color}
                      roughness={0.85}
                      metalness={0.04}
                      emissive={emissive}
                      emissiveIntensity={emissiveIntensity}
                    />
                    {(isSelected || isLinkedHighlight || hovered || isPendingFirst) && (
                      <Edges color={edgeColor} threshold={25} />
                    )}
                  </RoundedBox>
                )
              )}
            </group>
          );
        })()
      ) : part.type === 'cushion' ? (
        <RoundedBox
          args={[sx, sy, sz]}
          radius={Math.min(0.022, sx * 0.2, sy * 0.35, sz * 0.2)}
          smoothness={4}
          castShadow
          receiveShadow
          onPointerOver={handlePointerOver}
          onPointerOut={handlePointerOut}
          onClick={handleClick}
          onPointerDown={handlePointerDown}
        >
          <meshStandardMaterial
            color={part.color}
            roughness={0.88}
            metalness={0.02}
            emissive={emissive}
            emissiveIntensity={emissiveIntensity}
          />
          {(isSelected || isLinkedHighlight || hovered || isPendingFirst) && (
            <Edges color={edgeColor} threshold={25} />
          )}
        </RoundedBox>
      ) : part.type === 'angle-aluminum' && angleAluminumGeometry ? (
        <mesh
          geometry={angleAluminumGeometry}
          castShadow
          receiveShadow
          onPointerOver={handlePointerOver}
          onPointerOut={handlePointerOut}
          onClick={handleClick}
          onPointerDown={handlePointerDown}
        >
          <meshStandardMaterial
            color={part.color}
            roughness={0.32}
            metalness={0.72}
            emissive={emissive}
            emissiveIntensity={emissiveIntensity}
          />
          <Edges
            color={edgeColor}
            threshold={15}
            transparent
            opacity={Math.max(0.45, edgeOpacity)}
          />
        </mesh>
      ) : part.type === 'profile' ? (
        <group>
          {/* Main extruded aluminum body */}
          <mesh
            castShadow
            receiveShadow
            onPointerOver={handlePointerOver}
            onPointerOut={handlePointerOut}
            onClick={handleClick}
            onPointerDown={handlePointerDown}
          >
            <boxGeometry args={[sx, sy, sz]} />
            <meshStandardMaterial
              color={part.color}
              roughness={0.32}
              metalness={0.72}
              emissive={emissive}
              emissiveIntensity={emissiveIntensity}
            />
            <Edges
              color={edgeColor}
              threshold={15}
              transparent
              opacity={edgeOpacity}
            />
          </mesh>
          {/* Longitudinal T-slot grooves (double slots on 60mm wide faces of 3060, single on 20/30/40mm faces; omitted on sealed faces) */}
          {(() => {
            const sealed = new Set(part.profileSealedFaces ?? []);
            const isWideZ = sz >= sy * 1.5;
            const isWideY = sy >= sz * 1.5;
            const grooveW = Math.min(sy, sz) * 0.26;
            const grooves: Array<[number, number, number, number, number, number]> = [];

            // +Y and -Y faces
            if (isWideZ) {
              for (const zOff of [-sz * 0.25, sz * 0.25]) {
                if (!sealed.has('posY')) {
                  grooves.push([0, sy / 2 + 0.0005, zOff, sx * 0.998, 0.001, grooveW]);
                }
                if (!sealed.has('negY')) {
                  grooves.push([0, -sy / 2 - 0.0005, zOff, sx * 0.998, 0.001, grooveW]);
                }
              }
            } else {
              if (!sealed.has('posY')) {
                grooves.push([0, sy / 2 + 0.0005, 0, sx * 0.998, 0.001, grooveW]);
              }
              if (!sealed.has('negY')) {
                grooves.push([0, -sy / 2 - 0.0005, 0, sx * 0.998, 0.001, grooveW]);
              }
            }

            // +Z and -Z faces
            if (isWideY) {
              for (const yOff of [-sy * 0.25, sy * 0.25]) {
                if (!sealed.has('posZ')) {
                  grooves.push([0, yOff, sz / 2 + 0.0005, sx * 0.998, grooveW, 0.001]);
                }
                if (!sealed.has('negZ')) {
                  grooves.push([0, yOff, -sz / 2 - 0.0005, sx * 0.998, grooveW, 0.001]);
                }
              }
            } else {
              if (!sealed.has('posZ')) {
                grooves.push([0, 0, sz / 2 + 0.0005, sx * 0.998, grooveW, 0.001]);
              }
              if (!sealed.has('negZ')) {
                grooves.push([0, 0, -sz / 2 - 0.0005, sx * 0.998, grooveW, 0.001]);
              }
            }

            return grooves.map((g, idx) => (
              <mesh key={idx} position={[g[0], g[1], g[2]]} raycast={() => null}>
                <boxGeometry args={[g[3], g[4], g[5]]} />
                <meshStandardMaterial
                  color="#334155"
                  roughness={0.7}
                  metalness={0.4}
                />
              </mesh>
            ));
          })()}
        </group>
      ) : (
        /* Panel (板材，支持水槽开洞) */
        <mesh
          geometry={cutoutPanelGeometry ?? undefined}
          castShadow
          receiveShadow
          onPointerOver={handlePointerOver}
          onPointerOut={handlePointerOut}
          onClick={handleClick}
          onPointerDown={handlePointerDown}
        >
          {!cutoutPanelGeometry && <boxGeometry args={[sx, sy, sz]} />}
          <meshStandardMaterial
            color={part.color}
            roughness={0.68}
            metalness={0.05}
            emissive={emissive}
            emissiveIntensity={emissiveIntensity}
            side={THREE.DoubleSide}
          />
          <Edges
            color={edgeColor}
            threshold={15}
            transparent
            opacity={edgeOpacity}
          />
        </mesh>
      )}
      </group>
    </group>
  );
};

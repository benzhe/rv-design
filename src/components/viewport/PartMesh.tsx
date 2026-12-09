import React, { useState } from 'react';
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
import { degToRad, getPanelPlanarAxes } from '../../engine/kinematics';
import { BathroomMesh } from './BathroomMesh';

interface PartMeshProps {
  part: Part;
  mode: AppMode;
  positionMm: [number, number, number];
  quaternion?: [number, number, number, number];
  isSelected: boolean;
  isPendingFirst: boolean;
  isFixedToVan: boolean;
  hasParentHinge: boolean;
  onDesignClick: (partId: string) => void;
  onAssemblyPointerDown: (partId: string, e: ThreeEvent<PointerEvent>) => void;
  onAnnotateClick?: (partId: string, hitPointMm: Vec3) => void;
  meshRef?: (obj: THREE.Object3D | null) => void;
}

export const PartMesh: React.FC<PartMeshProps> = ({
  part,
  mode,
  positionMm,
  quaternion,
  isSelected,
  isPendingFirst,
  isFixedToVan,
  hasParentHinge,
  onDesignClick,
  onAssemblyPointerDown,
  onAnnotateClick,
  meshRef,
}) => {
  const [hovered, setHovered] = useState(false);

  if (!part.visible) return null;

  const sx = Math.max(part.size[0], 1) * MM_TO_M;
  const sy = Math.max(part.size[1], 1) * MM_TO_M;
  const sz = Math.max(part.size[2], 1) * MM_TO_M;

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

  const edgeColor = isPendingFirst
    ? '#f59e0b'
    : isSelected
    ? '#38bdf8'
    : hovered
    ? mode === 'assembly'
      ? hasParentHinge && !isFixedToVan
        ? '#fbbf24'
        : '#64748b'
      : '#93c5fd'
    : '#1e293b';

  const edgeOpacity = isPendingFirst || isSelected ? 1 : hovered ? 0.9 : 0.35;

  const handlePointerOver = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    setHovered(true);
    if (mode === 'assembly') {
      document.body.style.cursor =
        hasParentHinge && !isFixedToVan ? 'grab' : 'default';
    } else {
      document.body.style.cursor = 'pointer';
    }
  };

  const handlePointerOut = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    setHovered(false);
    document.body.style.cursor = 'auto';
  };

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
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
    if (mode === 'assembly') {
      e.stopPropagation();
      onAssemblyPointerDown(part.id, e);
    }
  };

  const emissive = isPendingFirst
    ? '#b45309'
    : isSelected
    ? '#0369a1'
    : hovered && mode === 'assembly' && hasParentHinge && !isFixedToVan
    ? '#78350f'
    : '#000000';

  const emissiveIntensity = isPendingFirst
    ? 0.35
    : isSelected
    ? 0.22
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
      {part.type === 'slide-rail' ? (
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
            {(isSelected || hovered || isPendingFirst) && (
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
          isHighlighted={isSelected || hovered || isPendingFirst}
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
                {(isSelected || hovered || isPendingFirst) && (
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
                  {(isSelected || hovered || isPendingFirst) && (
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
                    {(isSelected || hovered || isPendingFirst) && (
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
                    {(isSelected || hovered || isPendingFirst) && (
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
          {(isSelected || hovered || isPendingFirst) && (
            <Edges color={edgeColor} threshold={25} />
          )}
        </RoundedBox>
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
          {/* Longitudinal T-slot grooves (double slots on 60mm wide faces of 3060, single on 20/30/40mm faces) */}
          {(() => {
            const isWideZ = sz >= sy * 1.5;
            const isWideY = sy >= sz * 1.5;
            const grooveW = Math.min(sy, sz) * 0.26;
            const grooves: Array<[number, number, number, number, number, number]> = [];

            // +Y and -Y faces
            if (isWideZ) {
              for (const zOff of [-sz * 0.25, sz * 0.25]) {
                grooves.push([0, sy / 2 + 0.0005, zOff, sx * 0.998, 0.001, grooveW]);
                grooves.push([0, -sy / 2 - 0.0005, zOff, sx * 0.998, 0.001, grooveW]);
              }
            } else {
              grooves.push([0, sy / 2 + 0.0005, 0, sx * 0.998, 0.001, grooveW]);
              grooves.push([0, -sy / 2 - 0.0005, 0, sx * 0.998, 0.001, grooveW]);
            }

            // +Z and -Z faces
            if (isWideY) {
              for (const yOff of [-sy * 0.25, sy * 0.25]) {
                grooves.push([0, yOff, sz / 2 + 0.0005, sx * 0.998, grooveW, 0.001]);
                grooves.push([0, yOff, -sz / 2 - 0.0005, sx * 0.998, grooveW, 0.001]);
              }
            } else {
              grooves.push([0, 0, sz / 2 + 0.0005, sx * 0.998, grooveW, 0.001]);
              grooves.push([0, 0, -sz / 2 - 0.0005, sx * 0.998, grooveW, 0.001]);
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
        /* Panel (板材) */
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
            roughness={0.68}
            metalness={0.05}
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
      )}
    </group>
  );
};

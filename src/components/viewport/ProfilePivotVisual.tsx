import React, { useMemo } from 'react';
import * as THREE from 'three';
import { Html } from '@react-three/drei';
import {
  AppMode,
  MM_TO_M,
  PROFILE_PIVOT_ANCHOR_LABELS,
  ProfilePivot,
} from '../../types/design';

interface ProfilePivotVisualProps {
  pivot: ProfilePivot;
  pivotWorldMm: THREE.Vector3;
  axisWorld: THREE.Vector3;
  startWorldMm: THREE.Vector3;
  endWorldMm: THREE.Vector3;
  lengthMm: number;
  currentAngle: number;
  isSelected: boolean;
  isLocked: boolean;
  mode: AppMode;
  onSelect: (id: string) => void;
}

export const ProfilePivotVisual: React.FC<ProfilePivotVisualProps> = ({
  pivot,
  pivotWorldMm,
  axisWorld,
  startWorldMm,
  endWorldMm,
  currentAngle,
  isSelected,
  isLocked,
  mode,
  onSelect,
}) => {
  const normAxis = useMemo(() => axisWorld.clone().normalize(), [axisWorld]);

  const midM: [number, number, number] = [
    pivotWorldMm.x * MM_TO_M,
    pivotWorldMm.y * MM_TO_M,
    pivotWorldMm.z * MM_TO_M,
  ];

  const endPositionsM = useMemo<Array<[number, number, number]>>(
    () => [
      [
        startWorldMm.x * MM_TO_M,
        startWorldMm.y * MM_TO_M,
        startWorldMm.z * MM_TO_M,
      ],
      [
        endWorldMm.x * MM_TO_M,
        endWorldMm.y * MM_TO_M,
        endWorldMm.z * MM_TO_M,
      ],
    ],
    [startWorldMm, endWorldMm]
  );

  // Orient cylinder (default along +Y) to align with axisWorld
  const pinQuat = useMemo(() => {
    const q = new THREE.Quaternion();
    q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normAxis);
    return q;
  }, [normAxis]);

  // Orient ring (default in XY plane, normal +Z) to align with axisWorld
  const ringQuat = useMemo(() => {
    const q = new THREE.Quaternion();
    q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normAxis);
    return q;
  }, [normAxis]);

  const color = isLocked ? '#ef4444' : isSelected ? '#38bdf8' : '#a855f7';
  const emissive = isLocked ? '#991b1b' : isSelected ? '#0284c7' : '#6b21a8';

  return (
    <group>
      {/* End-mounted pivot assemblies at both ends of the aluminum profile */}
      {endPositionsM.map((posM, idx) => (
        <group key={idx} position={posM}>
          {/* End Pivot Pin */}
          <mesh
            quaternion={pinQuat}
            onClick={(e) => {
              e.stopPropagation();
              onSelect(pivot.id);
            }}
          >
            <cylinderGeometry args={[0.012, 0.012, 0.068, 14]} />
            <meshStandardMaterial
              color={color}
              roughness={0.3}
              metalness={0.6}
              emissive={emissive}
              emissiveIntensity={isSelected ? 0.6 : 0.3}
            />
          </mesh>

          {/* End Joint Collar */}
          <mesh
            onClick={(e) => {
              e.stopPropagation();
              onSelect(pivot.id);
            }}
          >
            <sphereGeometry args={[0.018, 16, 16]} />
            <meshStandardMaterial
              color={color}
              roughness={0.25}
              metalness={0.7}
              emissive={emissive}
              emissiveIntensity={isSelected ? 0.5 : 0.25}
            />
          </mesh>

          {/* 360° Free-Rotation Ring Indicator at both ends when selected or in assembly mode */}
          {(isSelected || mode === 'assembly') && (
            <mesh quaternion={ringQuat} raycast={() => null}>
              <ringGeometry args={[0.028, 0.052, 32]} />
              <meshBasicMaterial
                color={color}
                transparent
                opacity={isSelected ? 0.45 : 0.24}
                side={THREE.DoubleSide}
                depthWrite={false}
              />
            </mesh>
          )}
        </group>
      ))}

      {/* Compact badge showing anchor & angle */}
      {(isSelected || mode === 'assembly') && (
        <Html
          position={[midM[0], midM[1] + 0.055, midM[2]]}
          center
          style={{ pointerEvents: 'auto' }}
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSelect(pivot.id);
            }}
            className={`px-1.5 py-0.5 rounded text-[10px] font-mono whitespace-nowrap border shadow-md transition ${
              isSelected
                ? 'bg-sky-600/95 border-sky-300 text-white'
                : isLocked
                ? 'bg-red-950/90 border-red-400/60 text-red-200'
                : 'bg-purple-950/90 border-purple-400/60 text-purple-200 hover:bg-purple-900'
            }`}
          >
            ⟳ {PROFILE_PIVOT_ANCHOR_LABELS[pivot.anchor]} {currentAngle.toFixed(0)}°
            {isLocked ? ' (已锁)' : ''}
          </button>
        </Html>
      )}
    </group>
  );
};

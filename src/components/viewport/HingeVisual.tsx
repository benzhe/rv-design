import React, { useMemo } from 'react';
import * as THREE from 'three';
import { Html } from '@react-three/drei';
import { AppMode, Hinge90, MM_TO_M } from '../../types/design';

interface HingeVisualProps {
  hinge: Hinge90;
  pivotWorldMm: THREE.Vector3;
  axisWorld: THREE.Vector3;
  endPointsWorldMm?: [THREE.Vector3, THREE.Vector3];
  currentAngle: number;
  isSelected: boolean;
  isLocked: boolean;
  mode: AppMode;
  onSelect: (id: string) => void;
}

export const HingeVisual: React.FC<HingeVisualProps> = ({
  hinge,
  pivotWorldMm,
  axisWorld,
  endPointsWorldMm,
  currentAngle,
  isSelected,
  isLocked,
  mode,
  onSelect,
}) => {
  const posM: [number, number, number] = [
    pivotWorldMm.x * MM_TO_M,
    pivotWorldMm.y * MM_TO_M,
    pivotWorldMm.z * MM_TO_M,
  ];

  const jointPositionsM = useMemo<Array<[number, number, number]>>(() => {
    if (endPointsWorldMm) {
      return [
        [
          endPointsWorldMm[0].x * MM_TO_M,
          endPointsWorldMm[0].y * MM_TO_M,
          endPointsWorldMm[0].z * MM_TO_M,
        ],
        [
          endPointsWorldMm[1].x * MM_TO_M,
          endPointsWorldMm[1].y * MM_TO_M,
          endPointsWorldMm[1].z * MM_TO_M,
        ],
      ];
    }
    return [posM];
  }, [endPointsWorldMm, pivotWorldMm]);

  // Orient cylinder (default along Y) to align with axisWorld
  const pinQuat = useMemo(() => {
    const q = new THREE.Quaternion();
    q.setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      axisWorld.clone().normalize()
    );
    return q;
  }, [axisWorld]);

  // Orient 180-degree arc sector (default in XY plane with normal +Z) to align with axisWorld
  const arcQuat = useMemo(() => {
    const q = new THREE.Quaternion();
    q.setFromUnitVectors(
      new THREE.Vector3(0, 0, 1),
      axisWorld.clone().normalize()
    );
    return q;
  }, [axisWorld]);

  const is180 = hinge.maxAngle === 180;
  const pinColor = isLocked
    ? '#ef4444'
    : isSelected
    ? '#38bdf8'
    : is180
    ? '#14b8a6'
    : '#f59e0b';
  const emissiveColor = isSelected
    ? '#0284c7'
    : is180
    ? '#0f766e'
    : '#b45309';

  return (
    <group>
      {jointPositionsM.map((jointPosM, idx) => (
        <group key={idx} position={jointPosM}>
          {/* Hinge Axis Pin */}
          <mesh
            quaternion={pinQuat}
            onClick={(e) => {
              e.stopPropagation();
              onSelect(hinge.id);
            }}
          >
            <cylinderGeometry args={[0.016, 0.016, 0.095, 16]} />
            <meshStandardMaterial
              color={pinColor}
              roughness={0.3}
              metalness={0.6}
              emissive={emissiveColor}
              emissiveIntensity={isSelected ? 0.5 : 0.25}
            />
          </mesh>

          {/* Center Joint Collar */}
          <mesh
            onClick={(e) => {
              e.stopPropagation();
              onSelect(hinge.id);
            }}
          >
            <sphereGeometry args={[0.022, 16, 16]} />
            <meshStandardMaterial
              color={pinColor}
              roughness={0.25}
              metalness={0.7}
            />
          </mesh>

          {/* Hinge range arc indicator (0° to 90° or 0° to 180°) */}
          {(isSelected || mode === 'assembly') && (
            <mesh quaternion={arcQuat} raycast={() => null}>
              <ringGeometry
                args={[0.035, 0.085, is180 ? 24 : 16, 1, 0, is180 ? Math.PI : Math.PI / 2]}
              />
              <meshBasicMaterial
                color={isLocked ? '#ef4444' : is180 ? '#14b8a6' : '#f59e0b'}
                transparent
                opacity={isSelected ? 0.48 : 0.24}
                side={THREE.DoubleSide}
                depthWrite={false}
              />
            </mesh>
          )}
        </group>
      ))}

      {/* Compact badge showing angle & axis */}
      {(isSelected || mode === 'assembly') && (
        <Html
          position={[posM[0], posM[1] + 0.06, posM[2]]}
          center
          style={{ pointerEvents: 'auto' }}
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSelect(hinge.id);
            }}
            className={`px-1.5 py-0.5 rounded text-[10px] font-mono whitespace-nowrap border shadow-md transition ${
              isSelected
                ? 'bg-sky-600/95 border-sky-300 text-white'
                : isLocked
                ? 'bg-red-950/90 border-red-400/60 text-red-200'
                : is180
                ? 'bg-teal-950/90 border-teal-400/60 text-teal-200 hover:bg-teal-900'
                : 'bg-amber-950/90 border-amber-400/60 text-amber-200 hover:bg-amber-900'
            }`}
          >
            ⟳ {is180 ? '180°' : hinge.axis.toUpperCase()} {currentAngle.toFixed(0)}°
            {isLocked ? ' (已锁)' : ''}
          </button>
        </Html>
      )}
    </group>
  );
};

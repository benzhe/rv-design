import React, { useMemo } from 'react';
import * as THREE from 'three';
import { Html } from '@react-three/drei';
import { AppMode, Hinge90, MM_TO_M } from '../../types/design';

interface HingeVisualProps {
  hinge: Hinge90;
  pivotWorldMm: THREE.Vector3;
  axisWorld: THREE.Vector3;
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

  const pinColor = isLocked
    ? '#ef4444'
    : isSelected
    ? '#38bdf8'
    : '#f59e0b';

  return (
    <group position={posM}>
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
          emissive={isSelected ? '#0284c7' : '#b45309'}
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

      {/* 90-degree hinge range quarter-arc indicator (0° to 90°) */}
      {(isSelected || mode === 'assembly') && (
        <mesh quaternion={arcQuat} raycast={() => null}>
          <ringGeometry args={[0.035, 0.085, 16, 1, 0, Math.PI / 2]} />
          <meshBasicMaterial
            color={isLocked ? '#ef4444' : '#f59e0b'}
            transparent
            opacity={isSelected ? 0.48 : 0.24}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>
      )}

      {/* Compact badge showing angle & axis */}
      {(isSelected || mode === 'assembly') && (
        <Html position={[0, 0.06, 0]} center style={{ pointerEvents: 'auto' }}>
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
                : 'bg-amber-950/90 border-amber-400/60 text-amber-200 hover:bg-amber-900'
            }`}
          >
            ⟳ {hinge.axis.toUpperCase()} {currentAngle.toFixed(0)}°
            {isLocked ? ' (已锁)' : ''}
          </button>
        </Html>
      )}
    </group>
  );
};

import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { ThreeEvent, useThree } from '@react-three/fiber';
import { Edges, Html } from '@react-three/drei';
import { useDesignStore } from '../../store/useDesignStore';
import { degToRad, getPartDesignMatrixMm } from '../../engine/kinematics';
import { resolveProfileResizeLengthMm } from '../../engine/snapping';
import { M_TO_MM, MM_TO_M, Part, Vec3 } from '../../types/design';

interface ProfileEndHandlesProps {
  part: Part;
  onDraggingChange: (dragging: boolean) => void;
}

interface ResizeDragState {
  partId: string;
  endSign: 1 | -1;
  fixedEndMm: THREE.Vector3;
  outDir: THREE.Vector3;
}

/**
 * Renders two clickable cross-section end-cap handles on a selected aluminum profile.
 * Dragging either end cap adjusts the profile's length while keeping the opposite end fixed.
 */
export const ProfileEndHandles: React.FC<ProfileEndHandlesProps> = ({
  part,
  onDraggingChange,
}) => {
  const { camera, gl } = useThree();
  const updatePart = useDesignStore((s) => s.updatePart);
  const commitHistorySnapshot = useDesignStore((s) => s.commitHistorySnapshot);

  const [hoveredEnd, setHoveredEnd] = useState<1 | -1 | null>(null);
  const [activeEnd, setActiveEnd] = useState<1 | -1 | null>(null);
  const [snapBadge, setSnapBadge] = useState<string | null>(null);
  const dragRef = useRef<ResizeDragState | null>(null);

  useEffect(() => {
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();

    const onPointerMove = (e: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag) return;

      const rect = gl.domElement.getBoundingClientRect();
      ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(ndc, camera);

      const rayMm = new THREE.Ray(
        raycaster.ray.origin.clone().multiplyScalar(M_TO_MM),
        raycaster.ray.direction.clone().normalize()
      );

      const state = useDesignStore.getState();
      const targetPart = state.project.parts.find((p) => p.id === drag.partId);
      if (!targetPart) return;

      const isAltFine = e.altKey;
      const { lengthMm, snapped, snapLabel } = resolveProfileResizeLengthMm(
        drag.partId,
        drag.fixedEndMm,
        drag.outDir,
        rayMm,
        state.project.parts,
        {
          enablePartSnap: isAltFine ? false : state.enablePartSnap,
          gridSnapMm: isAltFine ? 2 : state.snapMm,
          van: state.project.van,
        }
      );

      const newCenter = drag.fixedEndMm
        .clone()
        .addScaledVector(drag.outDir, lengthMm / 2);

      const nextPos: Vec3 = [
        Math.round(newCenter.x * 10) / 10,
        Math.round(newCenter.y * 10) / 10,
        Math.round(newCenter.z * 10) / 10,
      ];

      setSnapBadge(isAltFine ? 'Alt 2mm 精细' : snapped && snapLabel ? snapLabel : null);

      updatePart(
        drag.partId,
        {
          size: [lengthMm, targetPart.size[1], targetPart.size[2]],
          position: nextPos,
        },
        false,
        false
      );
    };

    const onPointerUp = () => {
      if (!dragRef.current) return;
      dragRef.current = null;
      setActiveEnd(null);
      setSnapBadge(null);
      onDraggingChange(false);
      document.body.style.cursor = 'auto';
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, [camera, gl.domElement, updatePart, onDraggingChange]);

  const handleEndPointerDown = (
    endSign: 1 | -1,
    e: ThreeEvent<PointerEvent>
  ) => {
    e.stopPropagation();
    const mat = getPartDesignMatrixMm(part);
    const rot = new THREE.Matrix4().extractRotation(mat);
    const dir = new THREE.Vector3(1, 0, 0).applyMatrix4(rot).normalize();
    const outDir = dir.clone().multiplyScalar(endSign);
    const center = new THREE.Vector3(...part.position);
    const fixedEndMm = center
      .clone()
      .addScaledVector(outDir, -part.size[0] / 2);

    commitHistorySnapshot();
    dragRef.current = {
      partId: part.id,
      endSign,
      fixedEndMm,
      outDir,
    };
    setActiveEnd(endSign);
    onDraggingChange(true);
    document.body.style.cursor = 'ew-resize';
  };

  const halfLenM = (part.size[0] / 2) * MM_TO_M;
  const secY = part.size[1] * MM_TO_M;
  const secZ = part.size[2] * MM_TO_M;
  const capThickness = 0.008;

  return (
    <group
      position={[
        part.position[0] * MM_TO_M,
        part.position[1] * MM_TO_M,
        part.position[2] * MM_TO_M,
      ]}
      rotation={[
        degToRad(part.rotation[0]),
        degToRad(part.rotation[1]),
        degToRad(part.rotation[2]),
      ]}
    >
      {([1, -1] as const).map((endSign) => {
        const isHovered = hoveredEnd === endSign;
        const isDragging = activeEnd === endSign;
        const xOffset = endSign * (halfLenM + capThickness / 2);

        return (
          <group key={endSign} position={[xOffset, 0, 0]}>
            {/* Clickable cross-section cap */}
            <mesh
              onPointerOver={(e) => {
                e.stopPropagation();
                setHoveredEnd(endSign);
                if (!dragRef.current) {
                  document.body.style.cursor = 'ew-resize';
                }
              }}
              onPointerOut={(e) => {
                e.stopPropagation();
                setHoveredEnd(null);
                if (!dragRef.current) {
                  document.body.style.cursor = 'auto';
                }
              }}
              onPointerDown={(e) => handleEndPointerDown(endSign, e)}
            >
              <boxGeometry args={[capThickness, secY * 1.12, secZ * 1.12]} />
              <meshStandardMaterial
                color={isDragging ? '#34d399' : isHovered ? '#fbbf24' : '#38bdf8'}
                emissive={isDragging ? '#059669' : isHovered ? '#d97706' : '#0284c7'}
                emissiveIntensity={isDragging || isHovered ? 0.65 : 0.35}
                roughness={0.3}
                metalness={0.4}
              />
              <Edges color="#ffffff" threshold={15} />
            </mesh>

            {/* Small outward arrow cone cue */}
            <mesh
              position={[endSign * 0.018, 0, 0]}
              rotation={[0, 0, endSign === 1 ? -Math.PI / 2 : Math.PI / 2]}
              onPointerOver={(e) => {
                e.stopPropagation();
                setHoveredEnd(endSign);
                if (!dragRef.current) {
                  document.body.style.cursor = 'ew-resize';
                }
              }}
              onPointerOut={(e) => {
                e.stopPropagation();
                setHoveredEnd(null);
                if (!dragRef.current) {
                  document.body.style.cursor = 'auto';
                }
              }}
              onPointerDown={(e) => handleEndPointerDown(endSign, e)}
            >
              <coneGeometry args={[0.01, 0.022, 12]} />
              <meshStandardMaterial
                color={isDragging ? '#34d399' : isHovered ? '#fbbf24' : '#7dd3fc'}
                emissive={isDragging ? '#059669' : '#0284c7'}
                emissiveIntensity={0.45}
              />
            </mesh>

            {/* Live tooltip while hovering or dragging */}
            {(isHovered || isDragging) && (
              <Html position={[0, 0.055, 0]} center style={{ pointerEvents: 'none' }}>
                <div
                  className={`px-2 py-0.5 rounded text-[10px] font-mono whitespace-nowrap border shadow-lg ${
                    isDragging
                      ? 'bg-emerald-950/95 border-emerald-400 text-emerald-100'
                      : 'bg-slate-900/95 border-amber-400/70 text-amber-200'
                  }`}
                >
                  {isDragging
                    ? `L = ${Math.round(part.size[0])} mm${snapBadge ? ` (${snapBadge})` : ''}`
                    : '拖动截面调整长度（按住 Alt 2mm 精细）'}
                </div>
              </Html>
            )}
          </group>
        );
      })}
    </group>
  );
};

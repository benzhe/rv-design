import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { ThreeEvent, useThree } from '@react-three/fiber';
import { Edges, Html } from '@react-three/drei';
import { useDesignStore } from '../../store/useDesignStore';
import { degToRad, getPartDesignMatrixMm } from '../../engine/kinematics';
import { resolveProfileResizeLengthMm } from '../../engine/snapping';
import { M_TO_MM, MM_TO_M, Part, Vec3 } from '../../types/design';

interface PanelFaceHandlesProps {
  part: Part;
  onDraggingChange: (dragging: boolean) => void;
  /** Optional: hide ±Y vertical handles (e.g. for floor-to-ceiling bathroom) */
  horizontalOnly?: boolean;
}

interface FaceDef {
  key: string;
  axisIdx: 0 | 1 | 2;
  sign: 1 | -1;
  label: string;
  localNormal: [number, number, number];
  /** Rotation to point a Y-up cone along this face's outward normal */
  coneRot: [number, number, number];
}

const SIX_FACES: FaceDef[] = [
  {
    key: '+x',
    axisIdx: 0,
    sign: 1,
    label: '宽 X',
    localNormal: [1, 0, 0],
    coneRot: [0, 0, -Math.PI / 2],
  },
  {
    key: '-x',
    axisIdx: 0,
    sign: -1,
    label: '宽 X',
    localNormal: [-1, 0, 0],
    coneRot: [0, 0, Math.PI / 2],
  },
  {
    key: '+y',
    axisIdx: 1,
    sign: 1,
    label: '高 Y',
    localNormal: [0, 1, 0],
    coneRot: [0, 0, 0],
  },
  {
    key: '-y',
    axisIdx: 1,
    sign: -1,
    label: '高 Y',
    localNormal: [0, -1, 0],
    coneRot: [Math.PI, 0, 0],
  },
  {
    key: '+z',
    axisIdx: 2,
    sign: 1,
    label: '深 Z',
    localNormal: [0, 0, 1],
    coneRot: [Math.PI / 2, 0, 0],
  },
  {
    key: '-z',
    axisIdx: 2,
    sign: -1,
    label: '深 Z',
    localNormal: [0, 0, -1],
    coneRot: [-Math.PI / 2, 0, 0],
  },
];

interface FaceResizeDragState {
  partId: string;
  faceKey: string;
  axisIdx: 0 | 1 | 2;
  fixedFaceMm: THREE.Vector3;
  outDir: THREE.Vector3;
}

/**
 * Renders 6 clickable face handles (+X/-X/+Y/-Y/+Z/-Z) on a selected panel/cushion.
 * Dragging any face resizes that dimension while keeping the opposite face fixed.
 * Supports part/floor/wall snapping and Alt-key 2mm fine adjustment.
 */
export const PanelFaceHandles: React.FC<PanelFaceHandlesProps> = ({
  part,
  onDraggingChange,
  horizontalOnly = false,
}) => {
  const { camera, gl } = useThree();
  const updatePart = useDesignStore((s) => s.updatePart);
  const commitHistorySnapshot = useDesignStore((s) => s.commitHistorySnapshot);

  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [snapBadge, setSnapBadge] = useState<string | null>(null);
  const dragRef = useRef<FaceResizeDragState | null>(null);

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
        drag.fixedFaceMm,
        drag.outDir,
        rayMm,
        state.project.parts,
        {
          enablePartSnap: isAltFine ? false : state.enablePartSnap,
          gridSnapMm: isAltFine ? 2 : state.snapMm,
          van: state.project.van,
          minLengthMm: 6,
        }
      );

      const newCenter = drag.fixedFaceMm
        .clone()
        .addScaledVector(drag.outDir, lengthMm / 2);

      const nextSize = [...targetPart.size] as Vec3;
      nextSize[drag.axisIdx] = lengthMm;

      const nextPos: Vec3 = [
        Math.round(newCenter.x * 10) / 10,
        Math.round(newCenter.y * 10) / 10,
        Math.round(newCenter.z * 10) / 10,
      ];

      setSnapBadge(
        isAltFine ? 'Alt 2mm 精细' : snapped && snapLabel ? snapLabel : null
      );

      updatePart(
        drag.partId,
        {
          size: nextSize,
          position: nextPos,
        },
        false,
        false
      );
    };

    const onPointerUp = () => {
      if (!dragRef.current) return;
      dragRef.current = null;
      setActiveKey(null);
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

  const handleFacePointerDown = (
    face: FaceDef,
    e: ThreeEvent<PointerEvent>
  ) => {
    e.stopPropagation();
    const mat = getPartDesignMatrixMm(part);
    const rot = new THREE.Matrix4().extractRotation(mat);
    const outDir = new THREE.Vector3(...face.localNormal)
      .applyMatrix4(rot)
      .normalize();
    const center = new THREE.Vector3(...part.position);
    const fixedFaceMm = center
      .clone()
      .addScaledVector(outDir, -part.size[face.axisIdx] / 2);

    commitHistorySnapshot();
    dragRef.current = {
      partId: part.id,
      faceKey: face.key,
      axisIdx: face.axisIdx,
      fixedFaceMm,
      outDir,
    };
    setActiveKey(face.key);
    onDraggingChange(true);
    document.body.style.cursor = 'grabbing';
  };

  const sx = part.size[0] * MM_TO_M;
  const sy = part.size[1] * MM_TO_M;
  const sz = part.size[2] * MM_TO_M;
  const padThick = 0.007;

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
      {(horizontalOnly
        ? SIX_FACES.filter((f) => f.axisIdx !== 1)
        : SIX_FACES
      ).map((face) => {
        const isHovered = hoveredKey === face.key;
        const isDragging = activeKey === face.key;

        const halfDim =
          (face.axisIdx === 0 ? sx : face.axisIdx === 1 ? sy : sz) / 2;
        const offsetDist = halfDim + padThick / 2;
        const pos: [number, number, number] = [
          face.localNormal[0] * offsetDist,
          face.localNormal[1] * offsetDist,
          face.localNormal[2] * offsetDist,
        ];

        // Fit pad neatly inside the face dimensions (especially for thin 18mm edges)
        const padX =
          face.axisIdx === 0
            ? padThick
            : Math.max(0.014, Math.min(0.055, sx * 0.65));
        const padY =
          face.axisIdx === 1
            ? padThick
            : Math.max(0.014, Math.min(0.055, sy * 0.65));
        const padZ =
          face.axisIdx === 2
            ? padThick
            : Math.max(0.014, Math.min(0.055, sz * 0.65));

        const conePos: [number, number, number] = [
          face.localNormal[0] * 0.016,
          face.localNormal[1] * 0.016,
          face.localNormal[2] * 0.016,
        ];

        return (
          <group key={face.key} position={pos}>
            <mesh
              onPointerOver={(e) => {
                e.stopPropagation();
                setHoveredKey(face.key);
                if (!dragRef.current) {
                  document.body.style.cursor = 'grab';
                }
              }}
              onPointerOut={(e) => {
                e.stopPropagation();
                setHoveredKey(null);
                if (!dragRef.current) {
                  document.body.style.cursor = 'auto';
                }
              }}
              onPointerDown={(e) => handleFacePointerDown(face, e)}
            >
              <boxGeometry args={[padX, padY, padZ]} />
              <meshStandardMaterial
                color={isDragging ? '#34d399' : isHovered ? '#fbbf24' : '#38bdf8'}
                emissive={
                  isDragging ? '#059669' : isHovered ? '#d97706' : '#0284c7'
                }
                emissiveIntensity={isDragging || isHovered ? 0.65 : 0.3}
                roughness={0.3}
                metalness={0.35}
              />
              <Edges color="#ffffff" threshold={15} />
            </mesh>

            <mesh
              position={conePos}
              rotation={face.coneRot}
              onPointerOver={(e) => {
                e.stopPropagation();
                setHoveredKey(face.key);
                if (!dragRef.current) {
                  document.body.style.cursor = 'grab';
                }
              }}
              onPointerOut={(e) => {
                e.stopPropagation();
                setHoveredKey(null);
                if (!dragRef.current) {
                  document.body.style.cursor = 'auto';
                }
              }}
              onPointerDown={(e) => handleFacePointerDown(face, e)}
            >
              <coneGeometry args={[0.009, 0.02, 12]} />
              <meshStandardMaterial
                color={isDragging ? '#34d399' : isHovered ? '#fbbf24' : '#7dd3fc'}
                emissive={isDragging ? '#059669' : '#0284c7'}
                emissiveIntensity={0.45}
              />
            </mesh>

            {(isHovered || isDragging) && (
              <Html
                position={[0, 0.055, 0]}
                center
                style={{ pointerEvents: 'none' }}
              >
                <div
                  className={`px-2 py-0.5 rounded text-[10px] font-mono whitespace-nowrap border shadow-lg ${
                    isDragging
                      ? 'bg-emerald-950/95 border-emerald-400 text-emerald-100'
                      : 'bg-slate-900/95 border-amber-400/70 text-amber-200'
                  }`}
                >
                  {isDragging
                    ? `${face.label} = ${Math.round(part.size[face.axisIdx])} mm${
                        snapBadge ? ` (${snapBadge})` : ''
                      }`
                    : `拖动调整${face.label}（Alt 2mm 精细）`}
                </div>
              </Html>
            )}
          </group>
        );
      })}
    </group>
  );
};

import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { ThreeEvent, useThree } from '@react-three/fiber';
import { Edges, Html } from '@react-three/drei';
import { useDesignStore } from '../../store/useDesignStore';
import { degToRad, getPartDesignMatrixMm } from '../../engine/kinematics';
import { resolveProfileResizeLengthMm } from '../../engine/snapping';
import { M_TO_MM, MM_TO_M, Part, Vec3 } from '../../types/design';

interface AngleAluminumHandlesProps {
  part: Part;
  onDraggingChange: (dragging: boolean) => void;
}

type HandleKey = '+x' | '-x' | 'shortLeg' | 'longLeg';

interface DragState {
  partId: string;
  key: HandleKey;
  axisIdx: 0 | 1 | 2;
  fixedAnchorMm: THREE.Vector3;
  outDir: THREE.Vector3;
  minLengthMm: number;
}

/**
 * Renders 4 interactive 3D resize handles on a selected angle aluminum (角铝):
 * - +X / -X end caps: drag to adjust overall length (keeping opposite end fixed)
 * - Short leg (+Y tip edge): drag to adjust shortLeg (keeping outer L-corner fixed)
 * - Long leg (+Z tip edge): drag to adjust longLeg (keeping outer L-corner fixed)
 * Supports part/van snapping and Alt-key 2mm fine adjustment.
 */
export const AngleAluminumHandles: React.FC<AngleAluminumHandlesProps> = ({
  part,
  onDraggingChange,
}) => {
  const { camera, gl } = useThree();
  const updatePart = useDesignStore((s) => s.updatePart);
  const commitHistorySnapshot = useDesignStore((s) => s.commitHistorySnapshot);

  const [hoveredKey, setHoveredKey] = useState<HandleKey | null>(null);
  const [activeKey, setActiveKey] = useState<HandleKey | null>(null);
  const [snapBadge, setSnapBadge] = useState<string | null>(null);
  const dragRef = useRef<DragState | null>(null);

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
        drag.fixedAnchorMm,
        drag.outDir,
        rayMm,
        state.project.parts,
        {
          enablePartSnap: isAltFine ? false : state.enablePartSnap,
          gridSnapMm: isAltFine ? 2 : state.snapMm,
          van: state.project.van,
          minLengthMm: drag.minLengthMm,
        }
      );

      const newCenter = drag.fixedAnchorMm
        .clone()
        .addScaledVector(drag.outDir, lengthMm / 2);

      const nextPos: Vec3 = [
        Math.round(newCenter.x * 10) / 10,
        Math.round(newCenter.y * 10) / 10,
        Math.round(newCenter.z * 10) / 10,
      ];

      setSnapBadge(
        isAltFine ? 'Alt 2mm 精细' : snapped && snapLabel ? snapLabel : null
      );

      const prevCfg = targetPart.angleAluminumConfig ?? {
        shortLeg: Math.max(5, targetPart.size[1] || 20),
        longLeg: Math.max(5, targetPart.size[2] || 30),
        thickness: 2,
      };

      if (drag.key === 'shortLeg') {
        updatePart(
          drag.partId,
          {
            angleAluminumConfig: { ...prevCfg, shortLeg: lengthMm },
            position: nextPos,
          },
          false,
          false
        );
      } else if (drag.key === 'longLeg') {
        updatePart(
          drag.partId,
          {
            angleAluminumConfig: { ...prevCfg, longLeg: lengthMm },
            position: nextPos,
          },
          false,
          false
        );
      } else {
        updatePart(
          drag.partId,
          {
            size: [lengthMm, targetPart.size[1], targetPart.size[2]],
            position: nextPos,
          },
          false,
          false
        );
      }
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

  const startDrag = (
    key: HandleKey,
    axisIdx: 0 | 1 | 2,
    localNormal: [number, number, number],
    minLengthMm: number,
    e: ThreeEvent<PointerEvent>
  ) => {
    e.stopPropagation();
    const mat = getPartDesignMatrixMm(part);
    const rot = new THREE.Matrix4().extractRotation(mat);
    const outDir = new THREE.Vector3(...localNormal)
      .applyMatrix4(rot)
      .normalize();
    const center = new THREE.Vector3(...part.position);
    const fixedAnchorMm = center
      .clone()
      .addScaledVector(outDir, -part.size[axisIdx] / 2);

    commitHistorySnapshot();
    dragRef.current = {
      partId: part.id,
      key,
      axisIdx,
      fixedAnchorMm,
      outDir,
      minLengthMm,
    };
    setActiveKey(key);
    onDraggingChange(true);
    document.body.style.cursor = 'grabbing';
  };

  const sx = Math.max(part.size[0], 1) * MM_TO_M;
  const sy = Math.max(part.size[1], 1) * MM_TO_M;
  const sz = Math.max(part.size[2], 1) * MM_TO_M;
  const thicknessMm = Math.max(0.5, part.angleAluminumConfig?.thickness ?? 2);
  const tM = Math.min(thicknessMm * MM_TO_M, sy, sz);
  const minLegMm = Math.max(5, Math.ceil(thicknessMm));

  const capThick = 0.008;
  const legPadThick = 0.007;
  const legPadSpanX = Math.max(0.022, Math.min(0.055, sx * 0.25));
  const legPadCross = Math.max(0.009, tM * 1.4);

  const legHandles: Array<{
    key: 'shortLeg' | 'longLeg';
    axisIdx: 1 | 2;
    label: string;
    localNormal: [number, number, number];
    pos: [number, number, number];
    padArgs: [number, number, number];
    conePos: [number, number, number];
    coneRot: [number, number, number];
    idleColor: string;
    idleEmissive: string;
  }> = [
    {
      key: 'shortLeg',
      axisIdx: 1,
      label: '短边',
      localNormal: [0, 1, 0],
      pos: [0, sy / 2 + legPadThick / 2, -sz / 2 + tM / 2],
      padArgs: [legPadSpanX, legPadThick, legPadCross],
      conePos: [0, 0.015, 0],
      coneRot: [0, 0, 0],
      idleColor: '#a78bfa',
      idleEmissive: '#7c3aed',
    },
    {
      key: 'longLeg',
      axisIdx: 2,
      label: '长边',
      localNormal: [0, 0, 1],
      pos: [0, -sy / 2 + tM / 2, sz / 2 + legPadThick / 2],
      padArgs: [legPadSpanX, legPadCross, legPadThick],
      conePos: [0, 0, 0.015],
      coneRot: [Math.PI / 2, 0, 0],
      idleColor: '#2dd4bf',
      idleEmissive: '#0d9488',
    },
  ];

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
      {/* +X / -X end-cap length handles */}
      {([1, -1] as const).map((endSign) => {
        const key: HandleKey = endSign === 1 ? '+x' : '-x';
        const isHovered = hoveredKey === key;
        const isDragging = activeKey === key;
        const xOffset = endSign * (sx / 2 + capThick / 2);

        return (
          <group key={key} position={[xOffset, 0, 0]}>
            <mesh
              onPointerOver={(e) => {
                e.stopPropagation();
                setHoveredKey(key);
                if (!dragRef.current) document.body.style.cursor = 'ew-resize';
              }}
              onPointerOut={(e) => {
                e.stopPropagation();
                setHoveredKey(null);
                if (!dragRef.current) document.body.style.cursor = 'auto';
              }}
              onPointerDown={(e) =>
                startDrag(key, 0, [endSign, 0, 0], 20, e)
              }
            >
              <boxGeometry args={[capThick, sy * 1.12, sz * 1.12]} />
              <meshStandardMaterial
                color={isDragging ? '#34d399' : isHovered ? '#fbbf24' : '#38bdf8'}
                emissive={
                  isDragging ? '#059669' : isHovered ? '#d97706' : '#0284c7'
                }
                emissiveIntensity={isDragging || isHovered ? 0.65 : 0.35}
                roughness={0.3}
                metalness={0.4}
              />
              <Edges color="#ffffff" threshold={15} />
            </mesh>

            <mesh
              position={[endSign * 0.018, 0, 0]}
              rotation={[0, 0, endSign === 1 ? -Math.PI / 2 : Math.PI / 2]}
              onPointerOver={(e) => {
                e.stopPropagation();
                setHoveredKey(key);
                if (!dragRef.current) document.body.style.cursor = 'ew-resize';
              }}
              onPointerOut={(e) => {
                e.stopPropagation();
                setHoveredKey(null);
                if (!dragRef.current) document.body.style.cursor = 'auto';
              }}
              onPointerDown={(e) =>
                startDrag(key, 0, [endSign, 0, 0], 20, e)
              }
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
                    ? `长度 = ${Math.round(part.size[0])} mm${
                        snapBadge ? ` (${snapBadge})` : ''
                      }`
                    : '拖动截面调整长度（Alt 2mm 精细）'}
                </div>
              </Html>
            )}
          </group>
        );
      })}

      {/* Short leg (+Y) & Long leg (+Z) resize handles */}
      {legHandles.map((h) => {
        const isHovered = hoveredKey === h.key;
        const isDragging = activeKey === h.key;

        return (
          <group key={h.key} position={h.pos}>
            <mesh
              onPointerOver={(e) => {
                e.stopPropagation();
                setHoveredKey(h.key);
                if (!dragRef.current) document.body.style.cursor = 'grab';
              }}
              onPointerOut={(e) => {
                e.stopPropagation();
                setHoveredKey(null);
                if (!dragRef.current) document.body.style.cursor = 'auto';
              }}
              onPointerDown={(e) =>
                startDrag(h.key, h.axisIdx, h.localNormal, minLegMm, e)
              }
            >
              <boxGeometry args={h.padArgs} />
              <meshStandardMaterial
                color={
                  isDragging ? '#34d399' : isHovered ? '#fbbf24' : h.idleColor
                }
                emissive={
                  isDragging ? '#059669' : isHovered ? '#d97706' : h.idleEmissive
                }
                emissiveIntensity={isDragging || isHovered ? 0.65 : 0.35}
                roughness={0.3}
                metalness={0.35}
              />
              <Edges color="#ffffff" threshold={15} />
            </mesh>

            <mesh
              position={h.conePos}
              rotation={h.coneRot}
              onPointerOver={(e) => {
                e.stopPropagation();
                setHoveredKey(h.key);
                if (!dragRef.current) document.body.style.cursor = 'grab';
              }}
              onPointerOut={(e) => {
                e.stopPropagation();
                setHoveredKey(null);
                if (!dragRef.current) document.body.style.cursor = 'auto';
              }}
              onPointerDown={(e) =>
                startDrag(h.key, h.axisIdx, h.localNormal, minLegMm, e)
              }
            >
              <coneGeometry args={[0.008, 0.018, 12]} />
              <meshStandardMaterial
                color={
                  isDragging ? '#34d399' : isHovered ? '#fbbf24' : h.idleColor
                }
                emissive={isDragging ? '#059669' : h.idleEmissive}
                emissiveIntensity={0.45}
              />
            </mesh>

            {(isHovered || isDragging) && (
              <Html
                position={[0, 0.05, 0]}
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
                    ? `${h.label} = ${Math.round(part.size[h.axisIdx])} mm${
                        snapBadge ? ` (${snapBadge})` : ''
                      }`
                    : `拖动调整${h.label}长度（Alt 2mm 精细）`}
                </div>
              </Html>
            )}
          </group>
        );
      })}
    </group>
  );
};

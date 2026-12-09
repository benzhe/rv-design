import React, { useState } from 'react';
import * as THREE from 'three';
import { Edges, Html } from '@react-three/drei';
import {
  MM_TO_M,
  VAN_FACE_LABELS,
  VanBounds,
  VanFaceKey,
} from '../../types/design';
import { useDesignStore } from '../../store/useDesignStore';

interface VanReferenceBoxProps {
  van: VanBounds;
}

export const VanReferenceBox: React.FC<VanReferenceBoxProps> = ({ van }) => {
  const mode = useDesignStore((s) => s.mode);
  const activeTool = useDesignStore((s) => s.activeTool);
  const annotateTool = useDesignStore((s) => s.annotateTool);
  const pendingMeasureTarget = useDesignStore((s) => s.pendingMeasureTarget);
  const pendingAnnotateMeasureTarget = useDesignStore(
    (s) => s.pendingAnnotateMeasureTarget
  );
  const measurePair = useDesignStore((s) => s.measurePair);
  const selectMeasureVanFace = useDesignStore((s) => s.selectMeasureVanFace);
  const selectAnnotateMeasureTarget = useDesignStore(
    (s) => s.selectAnnotateMeasureTarget
  );

  const [hoveredFace, setHoveredFace] = useState<VanFaceKey | null>(null);

  const isDesignMeasuring = mode === 'design' && activeTool === 'measure';
  const isAnnotateMeasuring =
    mode === 'annotate' && annotateTool === 'add-measure';
  const isMeasuring = isDesignMeasuring || isAnnotateMeasuring;
  if (!van.visible && !isMeasuring) return null;

  const w = van.width * MM_TO_M;
  const h = van.height * MM_TO_M;
  const l = van.length * MM_TO_M;

  const activePending = isAnnotateMeasuring
    ? pendingAnnotateMeasureTarget
    : pendingMeasureTarget;

  const isFaceSelected = (face: VanFaceKey) =>
    (activePending?.kind === 'van-face' && activePending.face === face) ||
    (!isAnnotateMeasuring &&
      Boolean(
        measurePair?.some((t) => t.kind === 'van-face' && t.face === face)
      ));

  const faces: Array<{
    key: VanFaceKey;
    pos: [number, number, number];
    rot: [number, number, number];
    planeSize: [number, number];
  }> = [
    { key: 'floor', pos: [0, -h / 2 + 0.002, 0], rot: [-Math.PI / 2, 0, 0], planeSize: [w, l] },
    { key: 'ceiling', pos: [0, h / 2 - 0.002, 0], rot: [Math.PI / 2, 0, 0], planeSize: [w, l] },
    { key: 'left', pos: [-w / 2 + 0.002, 0, 0], rot: [0, Math.PI / 2, 0], planeSize: [l, h] },
    { key: 'right', pos: [w / 2 - 0.002, 0, 0], rot: [0, -Math.PI / 2, 0], planeSize: [l, h] },
    { key: 'front', pos: [0, 0, -l / 2 + 0.002], rot: [0, 0, 0], planeSize: [w, h] },
    { key: 'rear', pos: [0, 0, l / 2 - 0.002], rot: [0, Math.PI, 0], planeSize: [w, h] },
  ];

  return (
    <group position={[0, h / 2, 0]}>
      {/* Semi-transparent cabin boundary wireframe */}
      <mesh raycast={() => null}>
        <boxGeometry args={[w, h, l]} />
        <meshBasicMaterial
          color="#38bdf8"
          transparent
          opacity={0.03}
          depthWrite={false}
        />
        <Edges color="#38bdf8" threshold={15} transparent opacity={0.45} />
      </mesh>

      {/* Floor subtle highlight */}
      <mesh
        position={[0, -h / 2 + 0.001, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        raycast={() => null}
      >
        <planeGeometry args={[w, l]} />
        <meshBasicMaterial
          color="#0ea5e9"
          transparent
          opacity={0.06}
          depthWrite={false}
        />
      </mesh>

      {/* Front direction indicator */}
      <Html
        position={[0, -h / 2 + 0.02, -l / 2 - 0.14]}
        center
        style={{ pointerEvents: 'none' }}
      >
        <div className="px-2 py-0.5 rounded bg-sky-950/80 border border-sky-500/40 text-[10px] text-sky-300 whitespace-nowrap tracking-wide">
          ▲ 车头方向 ({van.length} × {van.width} × {van.height} mm)
        </div>
      </Html>

      {/* Clickable 6 van-face targets when Ruler tool is active */}
      {isMeasuring &&
        faces.map((f) => {
          const selected = isFaceSelected(f.key);
          const hovered = hoveredFace === f.key;
          return (
            <group key={f.key}>
              {(selected || hovered) && (
                <mesh
                  position={f.pos}
                  rotation={f.rot}
                  raycast={() => null}
                >
                  <planeGeometry args={f.planeSize} />
                  <meshBasicMaterial
                    color="#e879f9"
                    transparent
                    opacity={selected ? 0.14 : 0.09}
                    side={THREE.DoubleSide}
                    depthWrite={false}
                  />
                </mesh>
              )}

              <Html position={f.pos} center style={{ pointerEvents: 'auto' }}>
                <button
                  type="button"
                  onMouseEnter={() => setHoveredFace(f.key)}
                  onMouseLeave={() => setHoveredFace(null)}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (isAnnotateMeasuring) {
                      selectAnnotateMeasureTarget({ kind: 'van-face', face: f.key });
                    } else {
                      selectMeasureVanFace(f.key);
                    }
                  }}
                  className={`px-2 py-0.5 rounded-full text-[10px] font-medium whitespace-nowrap border shadow-md transition ${
                    selected
                      ? 'bg-fuchsia-600 border-fuchsia-200 text-white scale-105'
                      : 'bg-slate-900/85 border-fuchsia-400/60 text-fuchsia-200 hover:bg-fuchsia-700/90 hover:text-white'
                  }`}
                >
                  📏 {VAN_FACE_LABELS[f.key]}
                </button>
              </Html>
            </group>
          );
        })}
    </group>
  );
};

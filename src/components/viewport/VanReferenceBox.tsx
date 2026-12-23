import React, { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { ThreeEvent } from '@react-three/fiber';
import { Edges, Html } from '@react-three/drei';
import {
  MM_TO_M,
  VAN_FACE_LABELS,
  VanBounds,
  VanFaceKey,
} from '../../types/design';
import { useDesignStore } from '../../store/useDesignStore';
import { DEFAULT_VAN_BOUNDS } from '../../data/presets';
import { FloorLabelMesh } from './FloorLabelMesh';

interface VanReferenceBoxProps {
  van: VanBounds;
}

export const VanReferenceBox: React.FC<VanReferenceBoxProps> = ({ van }) => {
  const mode = useDesignStore((s) => s.mode);
  const activeTool = useDesignStore((s) => s.activeTool);
  const annotateTool = useDesignStore((s) => s.annotateTool);
  const activeZoneId = useDesignStore((s) => s.activeZoneId);
  const setActiveZone = useDesignStore((s) => s.setActiveZone);
  const pendingMeasureTarget = useDesignStore((s) => s.pendingMeasureTarget);
  const pendingAnnotateMeasureTarget = useDesignStore(
    (s) => s.pendingAnnotateMeasureTarget
  );
  const measurePair = useDesignStore((s) => s.measurePair);
  const selectMeasureVanFace = useDesignStore((s) => s.selectMeasureVanFace);
  const selectAnnotateMeasureTarget = useDesignStore(
    (s) => s.selectAnnotateMeasureTarget
  );
  const addSocket86OnVanWall = useDesignStore((s) => s.addSocket86OnVanWall);

  const [hoveredFace, setHoveredFace] = useState<VanFaceKey | null>(null);

  const isDesignMeasuring = mode === 'design' && activeTool === 'measure';
  const isAnnotateMeasuring =
    mode === 'annotate' && annotateTool === 'add-measure';
  const isMeasuring = isDesignMeasuring || isAnnotateMeasuring;
  const isAddingSocket = mode === 'design' && activeTool === 'add-socket-86';

  const w = van.width * MM_TO_M;
  const h = van.height * MM_TO_M;
  const l = van.length * MM_TO_M;

  const waRearDist =
    Math.max(
      0,
      van.wheelArchRearDistance ?? DEFAULT_VAN_BOUNDS.wheelArchRearDistance
    ) * MM_TO_M;
  const waLen =
    Math.min(
      l,
      Math.max(0, van.wheelArchLength ?? DEFAULT_VAN_BOUNDS.wheelArchLength) *
        MM_TO_M
    );
  const waTopLen =
    Math.min(
      l,
      Math.max(
        0,
        van.wheelArchTopLength ?? DEFAULT_VAN_BOUNDS.wheelArchTopLength
      ) * MM_TO_M
    );
  const waH =
    Math.min(
      h,
      Math.max(0, van.wheelArchHeight ?? DEFAULT_VAN_BOUNDS.wheelArchHeight) *
        MM_TO_M
    );
  const waW =
    Math.min(
      w / 2,
      Math.max(0, van.wheelArchWidth ?? DEFAULT_VAN_BOUNDS.wheelArchWidth) *
        MM_TO_M
    );
  const hasWheelArch = (waLen > 0 || waTopLen > 0) && waH > 0 && waW > 0;
  const waZ = l / 2 - waRearDist - waLen / 2;

  const wheelArchGeometry = useMemo(() => {
    if (!hasWheelArch) return null;
    const hx = waW / 2;
    const zb = waLen / 2;
    const zt = waTopLen / 2;

    const b00: [number, number, number] = [-hx, 0, -zb];
    const b10: [number, number, number] = [hx, 0, -zb];
    const b11: [number, number, number] = [hx, 0, zb];
    const b01: [number, number, number] = [-hx, 0, zb];

    const t00: [number, number, number] = [-hx, waH, -zt];
    const t10: [number, number, number] = [hx, waH, -zt];
    const t11: [number, number, number] = [hx, waH, zt];
    const t01: [number, number, number] = [-hx, waH, zt];

    const positions: number[] = [];
    const pushQuad = (
      a: [number, number, number],
      b: [number, number, number],
      c: [number, number, number],
      d: [number, number, number]
    ) => {
      positions.push(...a, ...b, ...c, ...a, ...c, ...d);
    };

    // Left cap (-X), Right cap (+X)
    pushQuad(b01, t01, t00, b00);
    pushQuad(b10, t10, t11, b11);
    // Top (+Y), Bottom (-Y)
    pushQuad(t00, t01, t11, t10);
    pushQuad(b01, b00, b10, b11);
    // Front slope (-Z), Rear slope (+Z)
    pushQuad(b00, t00, t10, b10);
    pushQuad(b11, t11, t01, b01);

    const geom = new THREE.BufferGeometry();
    geom.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(positions, 3)
    );
    geom.computeVertexNormals();
    return geom;
  }, [hasWheelArch, waLen, waTopLen, waH, waW]);

  useEffect(() => {
    return () => {
      wheelArchGeometry?.dispose();
    };
  }, [wheelArchGeometry]);

  const showFrame = van.visible;
  const showWheelArch = van.wheelArchVisible ?? true;
  const isVanActive = activeZoneId === null;
  const disableFloorRaycast = mode === 'annotate' && annotateTool === 'add-text';

  const handleFloorClick = (e: ThreeEvent<MouseEvent>) => {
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
  };
  if (!showFrame && !showWheelArch && !isMeasuring && !isAddingSocket) {
    return null;
  }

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
      {showFrame && (
        <>
          {/* Semi-transparent cabin boundary wireframe */}
          <mesh raycast={() => null}>
            <boxGeometry args={[w, h, l]} />
            <meshBasicMaterial
              color="#38bdf8"
              transparent
              opacity={isVanActive ? 0.03 : 0.012}
              depthWrite={false}
            />
            <Edges
              color="#38bdf8"
              threshold={15}
              transparent
              opacity={isVanActive ? 0.45 : 0.16}
            />
          </mesh>

          {/* Floor subtle highlight (double-click to switch to van cabin) */}
          <mesh
            position={[0, -h / 2 + 0.001, 0]}
            rotation={[-Math.PI / 2, 0, 0]}
            raycast={disableFloorRaycast ? () => null : undefined}
            onClick={handleFloorClick}
            onDoubleClick={(e) => {
              e.stopPropagation();
              setActiveZone(null);
            }}
          >
            <planeGeometry args={[w, l]} />
            <meshBasicMaterial
              color="#0ea5e9"
              transparent
              opacity={isVanActive ? 0.07 : 0.025}
              depthWrite={false}
            />
          </mesh>
        </>
      )}

      {/* Left & Right Rear Wheel Arches (opaque solid trapezoidal prism) */}
      {showWheelArch &&
        wheelArchGeometry &&
        ([-1, 1] as const).map((side) => (
          <mesh
            key={side}
            geometry={wheelArchGeometry}
            position={[side * (w / 2 - waW / 2), -h / 2, waZ]}
            castShadow={isVanActive}
            receiveShadow
            raycast={() => null}
          >
            <meshStandardMaterial
              color="#334155"
              roughness={0.75}
              metalness={0.18}
              side={THREE.DoubleSide}
              transparent={!isVanActive}
              opacity={isVanActive ? 1 : 0.22}
              depthWrite={isVanActive}
            />
            <Edges
              color="#64748b"
              threshold={15}
              transparent={!isVanActive}
              opacity={isVanActive ? 1 : 0.25}
            />
          </mesh>
        ))}

      {/* Front direction indicator printed flat on the front floor */}
      {showFrame && (
        <FloorLabelMesh
          text="▲ 车头方向"
          subtext={`${van.length} × ${van.width} × ${van.height} mm`}
          color="#7dd3fc"
          position={[0, -h / 2 + 0.004, -l / 2 - 0.18]}
          widthM={Math.max(1.1, Math.min(w * 0.95, 1.8))}
          opacity={isVanActive ? 0.92 : 0.32}
          onClick={disableFloorRaycast ? undefined : handleFloorClick}
          onDoubleClick={
            disableFloorRaycast ? undefined : () => setActiveZone(null)
          }
        />
      )}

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

      {/* Clickable Left & Right van walls when add-socket-86 tool is active */}
      {isAddingSocket &&
        faces
          .filter((f) => f.key === 'left' || f.key === 'right')
          .map((f) => {
            const hovered = hoveredFace === f.key;
            const side = f.key === 'left' ? 'van-left' : 'van-right';
            return (
              <group key={`sock-${f.key}`}>
                {hovered && (
                  <mesh
                    position={f.pos}
                    rotation={f.rot}
                    raycast={() => null}
                  >
                    <planeGeometry args={f.planeSize} />
                    <meshBasicMaterial
                      color="#38bdf8"
                      transparent
                      opacity={0.12}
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
                      setHoveredFace(null);
                      addSocket86OnVanWall(side);
                    }}
                    className="px-2.5 py-0.5 rounded-full text-[10px] font-medium whitespace-nowrap border shadow-md transition bg-slate-900/90 border-sky-400/70 text-sky-200 hover:bg-sky-600 hover:text-white"
                  >
                    🔌 安装到{VAN_FACE_LABELS[f.key]}
                  </button>
                </Html>
              </group>
            );
          })}
    </group>
  );
};

import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useThree } from '@react-three/fiber';
import { Html, Line } from '@react-three/drei';
import { useDesignStore } from '../../store/useDesignStore';
import { MM_TO_M } from '../../types/design';
import {
  collectSceneMeasureEdges,
  computeParallelEdgeDistanceMm,
  MeasureEdge,
} from '../../engine/measure';

function toM(v: [number, number, number]): [number, number, number] {
  return [v[0] * MM_TO_M, v[1] * MM_TO_M, v[2] * MM_TO_M];
}

function pointToSegmentDist2D(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): { dist: number; t: number } {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) {
    return { dist: Math.hypot(px - ax, py - ay), t: 0 };
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  const cx = ax + t * dx;
  const cy = ay + t * dy;
  return { dist: Math.hypot(px - cx, py - cy), t };
}

/**
 * Interactive edge-to-edge Ruler tool in Design Mode (`activeTool === 'measure'`).
 * Lets the user hover & pick any edge of visible parts (or van cabin boundary)
 * as start and end edges, then computes perpendicular distance if parallel.
 */
export const EdgeMeasureTool: React.FC = () => {
  const { camera, gl } = useThree();
  const mode = useDesignStore((s) => s.mode);
  const activeTool = useDesignStore((s) => s.activeTool);
  const project = useDesignStore((s) => s.project);
  const activeZoneId = useDesignStore((s) => s.activeZoneId);
  const pendingMeasureEdge = useDesignStore((s) => s.pendingMeasureEdge);
  const measureEdgePair = useDesignStore((s) => s.measureEdgePair);
  const selectMeasureEdge = useDesignStore((s) => s.selectMeasureEdge);

  const isActive = mode === 'design' && activeTool === 'measure';

  const edges = useMemo(() => {
    if (!isActive) return [];
    return collectSceneMeasureEdges(project.parts, project.van, activeZoneId);
  }, [isActive, project.parts, project.van, activeZoneId]);

  const [hoveredEdge, setHoveredEdge] = useState<MeasureEdge | null>(null);
  const hoveredEdgeRef = useRef<MeasureEdge | null>(null);
  const pointerDownRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (!isActive) {
      setHoveredEdge(null);
      hoveredEdgeRef.current = null;
      return;
    }

    const dom = gl.domElement;
    const vA = new THREE.Vector3();
    const vB = new THREE.Vector3();

    const pickClosestEdge = (clientX: number, clientY: number): MeasureEdge | null => {
      const rect = dom.getBoundingClientRect();
      if (
        clientX < rect.left ||
        clientX > rect.right ||
        clientY < rect.top ||
        clientY > rect.bottom
      ) {
        return null;
      }
      const mx = clientX - rect.left;
      const my = clientY - rect.top;
      const w = rect.width;
      const h = rect.height;

      const PICK_RADIUS_PX = 16;
      let best: MeasureEdge | null = null;
      let bestScore = Infinity;

      for (const edge of edges) {
        vA.set(
          edge.startMm[0] * MM_TO_M,
          edge.startMm[1] * MM_TO_M,
          edge.startMm[2] * MM_TO_M
        ).project(camera);
        vB.set(
          edge.endMm[0] * MM_TO_M,
          edge.endMm[1] * MM_TO_M,
          edge.endMm[2] * MM_TO_M
        ).project(camera);

        // Skip edges completely behind or outside camera frustum depth
        if ((vA.z > 1 && vB.z > 1) || (vA.z < -1 && vB.z < -1)) continue;

        const ax = (vA.x * 0.5 + 0.5) * w;
        const ay = (-vA.y * 0.5 + 0.5) * h;
        const bx = (vB.x * 0.5 + 0.5) * w;
        const by = (-vB.y * 0.5 + 0.5) * h;

        const { dist, t } = pointToSegmentDist2D(mx, my, ax, ay, bx, by);
        if (dist > PICK_RADIUS_PX) continue;

        const ndcZ = vA.z + (vB.z - vA.z) * t;
        if (ndcZ < -1 || ndcZ > 1) continue;

        // Combine pixel distance with slight depth bias so foreground edges win
        const score = dist + ndcZ * 4;
        if (score < bestScore) {
          bestScore = score;
          best = edge;
        }
      }
      return best;
    };

    const onPointerMove = (e: PointerEvent) => {
      const picked = pickClosestEdge(e.clientX, e.clientY);
      hoveredEdgeRef.current = picked;
      setHoveredEdge((prev) => (prev?.id === picked?.id ? prev : picked));
      dom.style.cursor = picked ? 'crosshair' : 'auto';
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      pointerDownRef.current = { x: e.clientX, y: e.clientY };
    };

    const onPointerUp = (e: PointerEvent) => {
      if (e.button !== 0 || !pointerDownRef.current) return;
      const dx = e.clientX - pointerDownRef.current.x;
      const dy = e.clientY - pointerDownRef.current.y;
      pointerDownRef.current = null;
      if (Math.hypot(dx, dy) > 5) return;

      const picked = pickClosestEdge(e.clientX, e.clientY);
      if (picked) {
        selectMeasureEdge(picked);
      }
    };

    dom.addEventListener('pointermove', onPointerMove);
    dom.addEventListener('pointerdown', onPointerDown);
    dom.addEventListener('pointerup', onPointerUp);
    return () => {
      dom.removeEventListener('pointermove', onPointerMove);
      dom.removeEventListener('pointerdown', onPointerDown);
      dom.removeEventListener('pointerup', onPointerUp);
      dom.style.cursor = 'auto';
    };
  }, [isActive, edges, camera, gl.domElement, selectMeasureEdge]);

  const measureResult = useMemo(() => {
    if (!measureEdgePair) return null;
    const res = computeParallelEdgeDistanceMm(
      measureEdgePair[0],
      measureEdgePair[1]
    );
    return res.parallel ? res : null;
  }, [measureEdgePair]);

  const hoveredIsNonParallel = useMemo(() => {
    if (!pendingMeasureEdge || !hoveredEdge) return false;
    if (pendingMeasureEdge.id === hoveredEdge.id) return false;
    const chk = computeParallelEdgeDistanceMm(pendingMeasureEdge, hoveredEdge);
    return !chk.parallel;
  }, [pendingMeasureEdge, hoveredEdge]);

  if (!isActive) return null;

  const startEdge = pendingMeasureEdge ?? measureEdgePair?.[0] ?? null;
  const endEdge = measureEdgePair?.[1] ?? null;

  return (
    <group>
      {/* Hovered edge highlight */}
      {hoveredEdge &&
        hoveredEdge.id !== startEdge?.id &&
        hoveredEdge.id !== endEdge?.id && (
          <group>
            <Line
              points={[toM(hoveredEdge.startMm), toM(hoveredEdge.endMm)]}
              color={hoveredIsNonParallel ? '#fb7185' : '#fbbf24'}
              lineWidth={3.5}
              depthTest={false}
              renderOrder={20}
            />
            <Html
              position={[
                ((hoveredEdge.startMm[0] + hoveredEdge.endMm[0]) / 2) * MM_TO_M,
                ((hoveredEdge.startMm[1] + hoveredEdge.endMm[1]) / 2) * MM_TO_M +
                  0.04,
                ((hoveredEdge.startMm[2] + hoveredEdge.endMm[2]) / 2) * MM_TO_M,
              ]}
              center
              style={{ pointerEvents: 'none' }}
            >
              <div
                className={`px-1.5 py-0.5 rounded text-[10px] whitespace-nowrap border shadow ${
                  hoveredIsNonParallel
                    ? 'bg-rose-950/95 border-rose-400 text-rose-200'
                    : 'bg-slate-900/95 border-amber-400/80 text-amber-200'
                }`}
              >
                {hoveredIsNonParallel
                  ? `${hoveredEdge.label}（不平行，无法测量）`
                  : pendingMeasureEdge
                    ? `点击选为终点：${hoveredEdge.label}`
                    : `点击选为起点：${hoveredEdge.label}`}
              </div>
            </Html>
          </group>
        )}

      {/* Selected start edge */}
      {startEdge && (
        <group>
          <Line
            points={[toM(startEdge.startMm), toM(startEdge.endMm)]}
            color="#38bdf8"
            lineWidth={4}
            depthTest={false}
            renderOrder={21}
          />
          <mesh position={toM(startEdge.startMm)} raycast={() => null}>
            <sphereGeometry args={[0.009, 12, 12]} />
            <meshBasicMaterial color="#38bdf8" depthTest={false} />
          </mesh>
          <mesh position={toM(startEdge.endMm)} raycast={() => null}>
            <sphereGeometry args={[0.009, 12, 12]} />
            <meshBasicMaterial color="#38bdf8" depthTest={false} />
          </mesh>
        </group>
      )}

      {/* Selected end edge */}
      {endEdge && (
        <group>
          <Line
            points={[toM(endEdge.startMm), toM(endEdge.endMm)]}
            color="#e879f9"
            lineWidth={4}
            depthTest={false}
            renderOrder={21}
          />
          <mesh position={toM(endEdge.startMm)} raycast={() => null}>
            <sphereGeometry args={[0.009, 12, 12]} />
            <meshBasicMaterial color="#e879f9" depthTest={false} />
          </mesh>
          <mesh position={toM(endEdge.endMm)} raycast={() => null}>
            <sphereGeometry args={[0.009, 12, 12]} />
            <meshBasicMaterial color="#e879f9" depthTest={false} />
          </mesh>
        </group>
      )}

      {/* Measured perpendicular distance dimension line */}
      {measureResult && (
        <group>
          {measureResult.extAMm && (
            <Line
              points={[
                toM(measureResult.extAMm[0]),
                toM(measureResult.extAMm[1]),
              ]}
              color="#38bdf8"
              lineWidth={1.5}
              dashed
              dashSize={0.025}
              gapSize={0.015}
              depthTest={false}
              renderOrder={21}
            />
          )}
          {measureResult.extBMm && (
            <Line
              points={[
                toM(measureResult.extBMm[0]),
                toM(measureResult.extBMm[1]),
              ]}
              color="#e879f9"
              lineWidth={1.5}
              dashed
              dashSize={0.025}
              gapSize={0.015}
              depthTest={false}
              renderOrder={21}
            />
          )}

          <Line
            points={[toM(measureResult.pointAMm), toM(measureResult.pointBMm)]}
            color="#e879f9"
            lineWidth={3}
            depthTest={false}
            renderOrder={22}
          />
          <mesh position={toM(measureResult.pointAMm)} raycast={() => null}>
            <sphereGeometry args={[0.012, 14, 14]} />
            <meshBasicMaterial color="#f0abfc" depthTest={false} />
          </mesh>
          <mesh position={toM(measureResult.pointBMm)} raycast={() => null}>
            <sphereGeometry args={[0.012, 14, 14]} />
            <meshBasicMaterial color="#f0abfc" depthTest={false} />
          </mesh>

          <Html
            position={[
              ((measureResult.pointAMm[0] + measureResult.pointBMm[0]) / 2) *
                MM_TO_M,
              ((measureResult.pointAMm[1] + measureResult.pointBMm[1]) / 2) *
                MM_TO_M +
                0.045,
              ((measureResult.pointAMm[2] + measureResult.pointBMm[2]) / 2) *
                MM_TO_M,
            ]}
            center
            style={{ pointerEvents: 'none' }}
          >
            <div className="px-2 py-0.5 rounded-full bg-fuchsia-700/95 border border-fuchsia-300 text-white text-[11px] font-mono font-semibold whitespace-nowrap shadow-lg">
              📏 {measureResult.distanceMm} mm
              {measureResult.isTouchingOrOverlapping ? ' (重合)' : ''}
            </div>
          </Html>
        </group>
      )}
    </group>
  );
};

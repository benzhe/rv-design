import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useThree } from '@react-three/fiber';
import { Html, Line } from '@react-three/drei';
import {
  Annotation,
  M_TO_MM,
  MM_TO_M,
  Part,
  VanBounds,
  Vec3,
} from '../../types/design';
import { useDesignStore } from '../../store/useDesignStore';
import {
  addVec3,
  normalizeAnnotationFontSize,
  resolveMeasureAnnotation,
  round1Vec3,
} from '../../engine/annotations';

interface AnnotationLayerProps {
  partsById: Map<string, Part>;
  van: VanBounds;
  isCapturing: boolean;
  onDraggingChange: (dragging: boolean) => void;
}

function mmToM(v: Vec3): [number, number, number] {
  return [v[0] * MM_TO_M, v[1] * MM_TO_M, v[2] * MM_TO_M];
}

const EMPTY_ANNOTATIONS: Annotation[] = [];

type ActiveDrag =
  | {
      kind: 'measure-line';
      id: string;
      plane: THREE.Plane;
      hit0: THREE.Vector3;
      startLineOffsetMm: Vec3;
      startClientX: number;
      startClientY: number;
      moved: boolean;
    }
  | {
      kind: 'measure-label-axial';
      id: string;
      lineOriginM: THREE.Vector3;
      axisDir: THREE.Vector3;
      t0M: number;
      startAxialOffsetMm: number;
      startClientX: number;
      startClientY: number;
      moved: boolean;
    }
  | {
      kind: 'text-label' | 'text-anchor';
      id: string;
      plane: THREE.Plane;
      hit0: THREE.Vector3;
      startPosMm: Vec3;
      startClientX: number;
      startClientY: number;
      moved: boolean;
    };

/**
 * Computes the closest parameter `t` (meters) along the 3D line `L(t) = lineOrigin + axisDir * t`
 * to a camera ray `R(s) = rayOrigin + rayDir * s`.
 */
function closestPointParamOnLineToRay(
  lineOrigin: THREE.Vector3,
  axisDir: THREE.Vector3,
  ray: THREE.Ray
): number | null {
  const u = axisDir;
  const v = ray.direction;
  const w0 = lineOrigin.clone().sub(ray.origin);
  const b = u.dot(v);
  const d = u.dot(w0);
  const e = v.dot(w0);
  const denom = 1 - b * b;
  if (Math.abs(denom) < 1e-5) return null;
  return (b * e - d) / denom;
}

export const AnnotationLayer: React.FC<AnnotationLayerProps> = ({
  partsById,
  van,
  isCapturing,
  onDraggingChange,
}) => {
  const { camera, gl } = useThree();
  const annotations = useDesignStore(
    (s) => s.project.annotations ?? EMPTY_ANNOTATIONS
  );
  const annotationFontSizeRaw = useDesignStore(
    (s) => s.project.annotationFontSize
  );
  const fontSizePx = normalizeAnnotationFontSize(annotationFontSizeRaw);
  const subFontSizePx = Math.max(8, Math.round(fontSizePx * 0.85));
  const padX = Math.round(fontSizePx * 0.72);
  const padY = Math.round(fontSizePx * 0.36);
  const selectedAnnotationId = useDesignStore((s) => s.selectedAnnotationId);
  const selectAnnotation = useDesignStore((s) => s.selectAnnotation);
  const updateAnnotation = useDesignStore((s) => s.updateAnnotation);
  const commitHistorySnapshot = useDesignStore((s) => s.commitHistorySnapshot);

  const dragRef = useRef<ActiveDrag | null>(null);
  const raycasterRef = useRef(new THREE.Raycaster());

  const resolvedMeasures = useMemo(() => {
    const map = new Map<string, ReturnType<typeof resolveMeasureAnnotation>>();
    for (const ann of annotations) {
      if (ann.kind === 'measure') {
        map.set(ann.id, resolveMeasureAnnotation(ann, partsById, van));
      }
    }
    return map;
  }, [annotations, partsById, van]);

  const getRayFromClient = (clientX: number, clientY: number): THREE.Ray => {
    const rect = gl.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    raycasterRef.current.setFromCamera(ndc, camera);
    return raycasterRef.current.ray;
  };

  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag) return;

      const distPx = Math.hypot(
        e.clientX - drag.startClientX,
        e.clientY - drag.startClientY
      );
      if (!drag.moved && distPx < 3) return;
      if (!drag.moved) {
        drag.moved = true;
        commitHistorySnapshot();
      }

      const ray = getRayFromClient(e.clientX, e.clientY);

      if (drag.kind === 'measure-label-axial') {
        const t1 = closestPointParamOnLineToRay(
          drag.lineOriginM,
          drag.axisDir,
          ray
        );
        if (t1 === null) return;
        const nextAxialMm =
          Math.round((drag.startAxialOffsetMm + (t1 - drag.t0M) * M_TO_MM) * 10) /
          10;
        const nextLabelOffset: Vec3 = round1Vec3([
          drag.axisDir.x * nextAxialMm,
          drag.axisDir.y * nextAxialMm,
          drag.axisDir.z * nextAxialMm,
        ]);
        updateAnnotation(drag.id, { labelOffsetMm: nextLabelOffset }, false);
        return;
      }

      const hit = new THREE.Vector3();
      if (!ray.intersectPlane(drag.plane, hit)) return;
      const deltaMm: Vec3 = [
        (hit.x - drag.hit0.x) * M_TO_MM,
        (hit.y - drag.hit0.y) * M_TO_MM,
        (hit.z - drag.hit0.z) * M_TO_MM,
      ];

      if (drag.kind === 'measure-line') {
        updateAnnotation(
          drag.id,
          { lineOffsetMm: round1Vec3(addVec3(drag.startLineOffsetMm, deltaMm)) },
          false
        );
      } else if (drag.kind === 'text-label') {
        updateAnnotation(
          drag.id,
          { labelPosMm: round1Vec3(addVec3(drag.startPosMm, deltaMm)) },
          false
        );
      } else if (drag.kind === 'text-anchor') {
        updateAnnotation(
          drag.id,
          { anchorMm: round1Vec3(addVec3(drag.startPosMm, deltaMm)) },
          false
        );
      }
    };

    const handlePointerUp = () => {
      if (!dragRef.current) return;
      dragRef.current = null;
      onDraggingChange(false);
      document.body.style.cursor = 'auto';
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [camera, gl, updateAnnotation, commitHistorySnapshot, onDraggingChange]);

  const startCameraPlaneDrag = (
    kind: 'measure-line' | 'text-label' | 'text-anchor',
    id: string,
    worldPosMm: Vec3,
    startValMm: Vec3,
    clientX: number,
    clientY: number
  ) => {
    const worldPosM = new THREE.Vector3(...mmToM(worldPosMm));
    const normal = camera.getWorldDirection(new THREE.Vector3()).negate();
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(
      normal,
      worldPosM
    );
    const ray = getRayFromClient(clientX, clientY);
    const hit0 = new THREE.Vector3();
    if (!ray.intersectPlane(plane, hit0)) {
      hit0.copy(worldPosM);
    }
    if (kind === 'measure-line') {
      dragRef.current = {
        kind,
        id,
        plane,
        hit0,
        startLineOffsetMm: [...startValMm] as Vec3,
        startClientX: clientX,
        startClientY: clientY,
        moved: false,
      };
    } else {
      dragRef.current = {
        kind,
        id,
        plane,
        hit0,
        startPosMm: [...startValMm] as Vec3,
        startClientX: clientX,
        startClientY: clientY,
        moved: false,
      };
    }
    onDraggingChange(true);
    document.body.style.cursor = 'grabbing';
  };

  const startMeasureAxialDrag = (
    id: string,
    dimMidMm: Vec3,
    axisDirVec: Vec3,
    startAxialOffsetMm: number,
    clientX: number,
    clientY: number
  ) => {
    const lineOriginM = new THREE.Vector3(...mmToM(dimMidMm));
    const axisDir = new THREE.Vector3(...axisDirVec).normalize();
    const ray = getRayFromClient(clientX, clientY);
    const t0M = closestPointParamOnLineToRay(lineOriginM, axisDir, ray);
    if (t0M === null) return;
    dragRef.current = {
      kind: 'measure-label-axial',
      id,
      lineOriginM,
      axisDir,
      t0M,
      startAxialOffsetMm,
      startClientX: clientX,
      startClientY: clientY,
      moved: false,
    };
    onDraggingChange(true);
    document.body.style.cursor = 'grabbing';
  };

  return (
    <group>
      {annotations.map((ann) => {
        if (!ann.visible) return null;
        const isSelected = ann.id === selectedAnnotationId;

        if (ann.kind === 'measure') {
          const resolved = resolvedMeasures.get(ann.id);
          if (!resolved) return null;

          const pAM = mmToM(resolved.pointAMm);
          const pBM = mmToM(resolved.pointBMm);
          const dimAM = mmToM(resolved.dimAMm);
          const dimBM = mmToM(resolved.dimBMm);
          const dimMidM = mmToM(resolved.dimMidMm);
          const labelM = mmToM(resolved.labelPosMm);

          return (
            <group key={ann.id}>
              {/* Original measured points on targets */}
              <mesh position={pAM} raycast={() => null}>
                <sphereGeometry args={[0.003, 14, 14]} />
                <meshBasicMaterial color={ann.color} />
              </mesh>
              <mesh position={pBM} raycast={() => null}>
                <sphereGeometry args={[0.003, 14, 14]} />
                <meshBasicMaterial color={ann.color} />
              </mesh>

              {/* CAD Extension lines when dimension line is offset */}
              {resolved.hasExtensionLines && (
                <>
                  <Line
                    points={[pAM, dimAM]}
                    color={ann.color}
                    lineWidth={1.3}
                    dashed
                    dashSize={0.028}
                    gapSize={0.018}
                    transparent
                    opacity={0.75}
                  />
                  <Line
                    points={[pBM, dimBM]}
                    color={ann.color}
                    lineWidth={1.3}
                    dashed
                    dashSize={0.028}
                    gapSize={0.018}
                    transparent
                    opacity={0.75}
                  />
                  <mesh position={dimAM} raycast={() => null}>
                    <sphereGeometry args={[0.0025, 12, 12]} />
                    <meshBasicMaterial color={ann.color} />
                  </mesh>
                  <mesh position={dimBM} raycast={() => null}>
                    <sphereGeometry args={[0.0025, 12, 12]} />
                    <meshBasicMaterial color={ann.color} />
                  </mesh>
                </>
              )}

              {/* Main CAD Dimension Line */}
              <Line
                points={[dimAM, dimBM]}
                color={ann.color}
                lineWidth={isSelected ? 3.2 : 2.3}
              />

              {/* Axial extension line if label is slid outside [dimA, dimB] */}
              {resolved.axisExtension && (
                <Line
                  points={[
                    mmToM(resolved.axisExtension[0]),
                    mmToM(resolved.axisExtension[1]),
                  ]}
                  color={ann.color}
                  lineWidth={1.6}
                />
              )}

              {/* Direct-drag dimension-line handle (hidden during screenshot) */}
              {!isCapturing && (
                <mesh
                  position={dimMidM}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    selectAnnotation(ann.id, 'line');
                    startCameraPlaneDrag(
                      'measure-line',
                      ann.id,
                      resolved.dimMidMm,
                      ann.lineOffsetMm,
                      e.clientX,
                      e.clientY
                    );
                  }}
                  onPointerOver={(e) => {
                    e.stopPropagation();
                    if (!dragRef.current) document.body.style.cursor = 'grab';
                  }}
                  onPointerOut={() => {
                    if (!dragRef.current) document.body.style.cursor = 'auto';
                  }}
                >
                  <sphereGeometry args={[isSelected ? 0.005 : 0.0035, 16, 16]} />
                  <meshBasicMaterial color={isSelected ? '#ffffff' : ann.color} />
                </mesh>
              )}

              {/* Measure label badge: auto-fit width, constrained strictly to dimension line axis */}
              {!isCapturing && (
                <Html position={labelM} center>
                  <div
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      selectAnnotation(ann.id, 'label');
                      startMeasureAxialDrag(
                        ann.id,
                        resolved.dimMidMm,
                        resolved.axisDir,
                        resolved.axialOffsetMm,
                        e.clientX,
                        e.clientY
                      );
                    }}
                    className={`w-max cursor-grab active:cursor-grabbing select-none rounded-md bg-slate-950/92 font-mono whitespace-nowrap shadow-xl border transition ${
                      isSelected
                        ? 'ring-2 ring-white/80 scale-[1.03]'
                        : 'hover:brightness-125'
                    }`}
                    style={{
                      borderColor: ann.color,
                      color: '#f8fafc',
                      fontSize: `${fontSizePx}px`,
                      padding: `${padY}px ${padX}px`,
                      lineHeight: 1.35,
                    }}
                    title="按住拖动可沿测量轴线滑动标签；拖动线条圆点可平移测量线"
                  >
                    {resolved.lines.map((line, i) => (
                      <div
                        key={i}
                        className={i === 0 ? 'font-semibold' : 'opacity-80 mt-0.5'}
                        style={
                          i > 0 ? { fontSize: `${subFontSizePx}px` } : undefined
                        }
                      >
                        {line}
                      </div>
                    ))}
                  </div>
                </Html>
              )}
            </group>
          );
        }

        // Text Annotation
        const anchorM = mmToM(ann.anchorMm);
        const labelM = mmToM(ann.labelPosMm);

        return (
          <group key={ann.id}>
            {/* Anchor point (direct-drag) */}
            {ann.showLeader && (
              <>
                {!isCapturing && (
                  <mesh
                    position={anchorM}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      selectAnnotation(ann.id, 'anchor');
                      startCameraPlaneDrag(
                        'text-anchor',
                        ann.id,
                        ann.anchorMm,
                        ann.anchorMm,
                        e.clientX,
                        e.clientY
                      );
                    }}
                    onPointerOver={(e) => {
                      e.stopPropagation();
                      if (!dragRef.current) document.body.style.cursor = 'grab';
                    }}
                    onPointerOut={() => {
                      if (!dragRef.current) document.body.style.cursor = 'auto';
                    }}
                  >
                    <sphereGeometry
                      args={[isSelected ? 0.005 : 0.0035, 16, 16]}
                    />
                    <meshBasicMaterial
                      color={isSelected ? '#ffffff' : ann.color}
                    />
                  </mesh>
                )}
                {isCapturing && (
                  <mesh position={anchorM} raycast={() => null}>
                    <sphereGeometry args={[0.003, 14, 14]} />
                    <meshBasicMaterial color={ann.color} />
                  </mesh>
                )}
                <Line
                  points={[anchorM, labelM]}
                  color={ann.color}
                  lineWidth={isSelected ? 2.6 : 1.8}
                />
              </>
            )}

            {/* Text label badge: auto-fit width, direct-drag */}
            {!isCapturing && (
              <Html position={labelM} center>
                <div
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    selectAnnotation(ann.id, 'label');
                    startCameraPlaneDrag(
                      'text-label',
                      ann.id,
                      ann.labelPosMm,
                      ann.labelPosMm,
                      e.clientX,
                      e.clientY
                    );
                  }}
                  className={`w-max cursor-grab active:cursor-grabbing select-none rounded-md bg-slate-950/92 whitespace-pre shadow-xl border transition ${
                    isSelected
                      ? 'ring-2 ring-white/80 scale-[1.03]'
                      : 'hover:brightness-125'
                  }`}
                  style={{
                    borderColor: ann.color,
                    color: '#f8fafc',
                    fontSize: `${fontSizePx}px`,
                    padding: `${padY}px ${padX}px`,
                    lineHeight: 1.35,
                  }}
                  title="按住拖动可移动文本框；拖动引线起点圆球可移动锚点"
                >
                  {ann.name}
                </div>
              </Html>
            )}
          </group>
        );
      })}
    </group>
  );
};

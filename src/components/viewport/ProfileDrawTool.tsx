import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { useThree } from '@react-three/fiber';
import { Edges, Html, Line } from '@react-three/drei';
import { useDesignStore } from '../../store/useDesignStore';
import {
  computeProfileTransformFromPoints,
  PointSnapResult,
  resolveProfileEndPointMm,
  resolveProfileStartPointMm,
} from '../../engine/snapping';
import { degToRad } from '../../engine/kinematics';
import { M_TO_MM, MM_TO_M, PROFILE_SECTION_SIZE } from '../../types/design';

/**
 * Interactive 2-click aluminum profile drawing tool inside the 3D viewport:
 * - Click 1: select start point (snaps to existing profile endpoints, panel corners, or floor grid)
 * - Move: live 3D ghost preview of aluminum profile + length readout + axis/face/endpoint snapping
 * - Click 2: commit length & create aluminum profile
 * (Dragging > 5px still orbits the camera seamlessly!)
 */
export const ProfileDrawTool: React.FC = () => {
  const { camera, gl } = useThree();
  const mode = useDesignStore((s) => s.mode);
  const activeTool = useDesignStore((s) => s.activeTool);
  const parts = useDesignStore((s) => s.project.parts);
  const enablePartSnap = useDesignStore((s) => s.enablePartSnap);
  const snapMm = useDesignStore((s) => s.snapMm);
  const newProfileSection = useDesignStore((s) => s.newProfileSection);
  const profileDrawStartMm = useDesignStore((s) => s.profileDrawStartMm);

  const setProfileDrawStartMm = useDesignStore((s) => s.setProfileDrawStartMm);
  const addProfileByPoints = useDesignStore((s) => s.addProfileByPoints);

  const [hoverSnap, setHoverSnap] = useState<PointSnapResult | null>(null);
  const hoverSnapRef = useRef<PointSnapResult | null>(null);
  const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null);

  const isActive = mode === 'design' && activeTool === 'add-profile';

  useEffect(() => {
    if (!isActive) {
      setHoverSnap(null);
      hoverSnapRef.current = null;
      return;
    }

    const dom = gl.domElement;
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();

    const makeRayMm = (clientX: number, clientY: number): THREE.Ray => {
      const rect = dom.getBoundingClientRect();
      ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(ndc, camera);
      return new THREE.Ray(
        raycaster.ray.origin.clone().multiplyScalar(M_TO_MM),
        raycaster.ray.direction.clone().normalize()
      );
    };

    const updateHover = (clientX: number, clientY: number, altKey: boolean) => {
      const rayMm = makeRayMm(clientX, clientY);
      const state = useDesignStore.getState();
      const startPt = state.profileDrawStartMm;
      const activeZoneParts = state.project.parts.filter(
        (p) => (p.zoneId ?? null) === state.activeZoneId
      );

      let res: PointSnapResult | null;
      if (!startPt) {
        res = resolveProfileStartPointMm(rayMm, activeZoneParts, {
          enablePartSnap: altKey ? false : state.enablePartSnap,
          gridSnapMm: altKey ? 2 : state.snapMm,
          van: state.activeZoneId === null ? state.project.van : undefined,
          newProfileSection: state.newProfileSection,
        });
      } else {
        res = resolveProfileEndPointMm(startPt, rayMm, activeZoneParts, {
          enablePartSnap: altKey ? false : state.enablePartSnap,
          gridSnapMm: altKey ? 2 : state.snapMm,
          van: state.activeZoneId === null ? state.project.van : undefined,
          fineLengthStepMm: altKey ? 2 : undefined,
          newProfileSection: state.newProfileSection,
        });
      }

      hoverSnapRef.current = res;
      setHoverSnap(res);
    };

    const onPointerMove = (e: PointerEvent) => {
      updateHover(e.clientX, e.clientY, e.altKey);
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      pointerDownPosRef.current = { x: e.clientX, y: e.clientY };
    };

    const onPointerUp = (e: PointerEvent) => {
      if (e.button !== 0 || !pointerDownPosRef.current) return;
      const dx = e.clientX - pointerDownPosRef.current.x;
      const dy = e.clientY - pointerDownPosRef.current.y;
      pointerDownPosRef.current = null;

      // Ignore if user was orbiting the camera
      if (Math.hypot(dx, dy) > 5) return;

      updateHover(e.clientX, e.clientY, e.altKey);
      const snap = hoverSnapRef.current;
      if (!snap) return;

      const state = useDesignStore.getState();
      if (!state.profileDrawStartMm) {
        setProfileDrawStartMm(snap.pointMm);
      } else {
        addProfileByPoints(state.profileDrawStartMm, snap.pointMm);
      }
    };

    dom.style.cursor = 'crosshair';
    dom.addEventListener('pointermove', onPointerMove);
    dom.addEventListener('pointerdown', onPointerDown);
    dom.addEventListener('pointerup', onPointerUp);

    return () => {
      dom.style.cursor = 'auto';
      dom.removeEventListener('pointermove', onPointerMove);
      dom.removeEventListener('pointerdown', onPointerDown);
      dom.removeEventListener('pointerup', onPointerUp);
    };
  }, [
    isActive,
    camera,
    gl,
    parts,
    enablePartSnap,
    snapMm,
    setProfileDrawStartMm,
    addProfileByPoints,
  ]);

  if (!isActive) return null;

  const [secYMm, secZMm] = PROFILE_SECTION_SIZE[newProfileSection];
  const secYM = secYMm * MM_TO_M;
  const secZM = secZMm * MM_TO_M;

  const preview =
    profileDrawStartMm && hoverSnap
      ? computeProfileTransformFromPoints(profileDrawStartMm, hoverSnap.pointMm)
      : null;

  const axisLineColor =
    hoverSnap?.lockedAxis === 'x'
      ? '#f43f5e'
      : hoverSnap?.lockedAxis === 'y'
      ? '#22c55e'
      : hoverSnap?.lockedAxis === 'z'
      ? '#38bdf8'
      : '#f59e0b';

  return (
    <group>
      {/* Start point marker (semi-transparent sphere) */}
      {profileDrawStartMm && (
        <mesh
          position={[
            profileDrawStartMm[0] * MM_TO_M,
            profileDrawStartMm[1] * MM_TO_M,
            profileDrawStartMm[2] * MM_TO_M,
          ]}
          raycast={() => null}
        >
          <sphereGeometry args={[0.02, 16, 16]} />
          <meshBasicMaterial
            color="#38bdf8"
            transparent
            opacity={0.45}
            depthWrite={false}
          />
        </mesh>
      )}

      {/* Current hover snap marker + label (semi-transparent sphere) */}
      {hoverSnap && (
        <group
          position={[
            hoverSnap.pointMm[0] * MM_TO_M,
            hoverSnap.pointMm[1] * MM_TO_M,
            hoverSnap.pointMm[2] * MM_TO_M,
          ]}
        >
          <mesh raycast={() => null}>
            <sphereGeometry args={[hoverSnap.snapped ? 0.022 : 0.016, 16, 16]} />
            <meshBasicMaterial
              color={hoverSnap.snapped ? '#34d399' : '#38bdf8'}
              transparent
              opacity={0.45}
              depthWrite={false}
            />
          </mesh>
          <Html position={[0, 0.055, 0]} center style={{ pointerEvents: 'none' }}>
            <div
              className={`px-1.5 py-0.5 rounded text-[10px] whitespace-nowrap border shadow ${
                hoverSnap.snapped
                  ? 'bg-emerald-950/90 border-emerald-400/70 text-emerald-200'
                  : 'bg-slate-900/90 border-sky-500/60 text-sky-200'
              }`}
            >
              {hoverSnap.snapped ? '◎ ' : ''}
              {hoverSnap.snapLabel}
            </div>
          </Html>
        </group>
      )}

      {/* Live 3D ghost preview of aluminum profile + length badge */}
      {profileDrawStartMm && hoverSnap && preview && preview.length >= 10 && (
        <group>
          <Line
            points={[
              [
                profileDrawStartMm[0] * MM_TO_M,
                profileDrawStartMm[1] * MM_TO_M,
                profileDrawStartMm[2] * MM_TO_M,
              ],
              [
                hoverSnap.pointMm[0] * MM_TO_M,
                hoverSnap.pointMm[1] * MM_TO_M,
                hoverSnap.pointMm[2] * MM_TO_M,
              ],
            ]}
            color={axisLineColor}
            lineWidth={2}
            dashed
            dashSize={0.04}
            gapSize={0.02}
          />

          <mesh
            position={[
              preview.position[0] * MM_TO_M,
              preview.position[1] * MM_TO_M,
              preview.position[2] * MM_TO_M,
            ]}
            rotation={[
              degToRad(preview.rotation[0]),
              degToRad(preview.rotation[1]),
              degToRad(preview.rotation[2]),
            ]}
            raycast={() => null}
          >
            <boxGeometry args={[preview.length * MM_TO_M, secYM, secZM]} />
            <meshStandardMaterial
              color="#38bdf8"
              transparent
              opacity={0.42}
              roughness={0.35}
              metalness={0.5}
              depthWrite={false}
            />
            <Edges color="#7dd3fc" threshold={15} />
          </mesh>

          <Html
            position={[
              preview.position[0] * MM_TO_M,
              preview.position[1] * MM_TO_M + 0.06,
              preview.position[2] * MM_TO_M,
            ]}
            center
            style={{ pointerEvents: 'none' }}
          >
            <div className="px-2 py-0.5 rounded bg-sky-950/95 border border-sky-400/70 text-[11px] font-mono text-sky-100 whitespace-nowrap shadow-lg">
              {newProfileSection} · L = {Math.round(preview.length)} mm
              {hoverSnap.lockedAxis
                ? ` (${hoverSnap.lockedAxis.toUpperCase()})`
                : ''}
            </div>
          </Html>
        </group>
      )}
    </group>
  );
};

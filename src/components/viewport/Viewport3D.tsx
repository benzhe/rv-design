import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas, ThreeEvent, useThree } from '@react-three/fiber';
import {
  GizmoHelper,
  GizmoViewport,
  Grid,
  Html,
  Line,
  OrbitControls,
  TransformControls,
} from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { useDesignStore } from '../../store/useDesignStore';
import { isMobileUserAgent } from '../../utils/mobile';
import {
  buildKinematicGraph,
  clamp,
  getCabinetDoorLocalAxes,
  getConnectedAssemblyPartIds,
  getDrawerLocalAxes,
  getHinge180EndPointsDesignMm,
  getHingeDesignAxis,
  getHingeDesignPivotMm,
  getPanelCabinetDoorCutout,
  getProfilePivotWorldPoseMm,
  PanelCutoutRect,
  radToDeg,
  solveForwardKinematics,
} from '../../engine/kinematics';
import { M_TO_MM, MM_TO_M, Vec3 } from '../../types/design';
import { SnapGuide, snapPartPositionMm } from '../../engine/snapping';
import { computeShortestDistanceMm } from '../../engine/measure';
import { VanReferenceBox } from './VanReferenceBox';
import { AccessoryZoneBoxes } from './AccessoryZoneBoxes';
import { PartMesh } from './PartMesh';
import {
  buildLinkedPartMap,
  computeAccessoryZoneLayouts,
  getAccessoryZoneSpacingMm,
  getZoneHeightForPart,
  isPartVisibleInScene,
} from '../../engine/accessoryZones';
import { HingeVisual } from './HingeVisual';
import { ProfilePivotVisual } from './ProfilePivotVisual';
import { FastenerBadges } from './FastenerBadges';
import { ProfileDrawTool } from './ProfileDrawTool';
import { EdgeMeasureTool } from './EdgeMeasureTool';
import { ProfileEndHandles } from './ProfileEndHandles';
import { AngleAluminumHandles } from './AngleAluminumHandles';
import { PanelFaceHandles } from './PanelFaceHandles';
import { AnnotationLayer } from './AnnotationLayer';
import { getVisibleAnnotationBadges } from '../../engine/annotations';

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function wrapAngle180(deg: number): number {
  return ((((deg + 180) % 360) + 360) % 360) - 180;
}

type AssemblyDragState =
  | {
      kind: 'hinge';
      hingeId: string;
      sign: 1 | -1;
      maxAngle: number;
      pivotM: THREE.Vector3;
      axisWorld: THREE.Vector3;
      startAngle: number;
      hit0M: THREE.Vector3;
      startClientX: number;
      startClientY: number;
    }
  | {
      kind: 'cabinet-door';
      partId: string;
      sign: 1 | -1;
      maxAngle: number;
      pivotM: THREE.Vector3;
      axisWorld: THREE.Vector3;
      startAngle: number;
      hit0M: THREE.Vector3;
      startClientX: number;
      startClientY: number;
    }
  | {
      kind: 'drawer';
      partId: string;
      pullDirWorld: THREE.Vector3;
      startPullMm: number;
      maxTravelMm: number;
      hit0M: THREE.Vector3;
      startClientX: number;
      startClientY: number;
    }
  | {
      kind: 'profile-pivot';
      pivotId: string;
      pivotM: THREE.Vector3;
      axisWorld: THREE.Vector3;
      basisA: THREE.Vector3;
      basisB: THREE.Vector3;
      currentAngle: number;
      lastPointerAngleRad: number | null;
      useScreenDrag: boolean;
      hit0M: THREE.Vector3;
      lastClientX: number;
      lastClientY: number;
    };

const CameraRig: React.FC<{
  orbitRef: React.RefObject<OrbitControlsImpl | null>;
}> = ({ orbitRef }) => {
  const { camera } = useThree();
  const project = useDesignStore((s) => s.project);
  const activeZoneId = useDesignStore((s) => s.activeZoneId);
  const cameraPreset = useDesignStore((s) => s.cameraPreset);
  const cameraPresetTick = useDesignStore((s) => s.cameraPresetTick);
  const cameraFocusZoneId = useDesignStore((s) => s.cameraFocusZoneId);
  const cameraFocusZoneTick = useDesignStore((s) => s.cameraFocusZoneTick);

  const getZoneCenterXM = (zoneId: string | null) => {
    if (!zoneId) return 0;
    const layouts = computeAccessoryZoneLayouts(
      project.van,
      project.accessoryZones ?? [],
      getAccessoryZoneSpacingMm(project)
    );
    const lay = layouts.get(zoneId);
    return lay ? lay.centerX * MM_TO_M : 0;
  };

  useEffect(() => {
    if (cameraPresetTick === 0) return;
    const cx = getZoneCenterXM(activeZoneId);
    const target = new THREE.Vector3(cx, 0.55, 0);
    if (cameraPreset === 'iso') {
      camera.position.set(cx + 2.4, 2.0, 2.7);
    } else if (cameraPreset === 'top') {
      camera.position.set(cx, 4.2, 0.01);
    } else if (cameraPreset === 'front') {
      camera.position.set(cx, 0.85, 3.6);
    } else if (cameraPreset === 'side') {
      camera.position.set(cx + 3.6, 0.85, 0);
    }
    camera.lookAt(target);
    if (orbitRef.current) {
      orbitRef.current.target.copy(target);
      orbitRef.current.update();
    }
  }, [cameraPreset, cameraPresetTick, camera, orbitRef]);

  useEffect(() => {
    if (cameraFocusZoneTick === 0) return;
    const cx = getZoneCenterXM(cameraFocusZoneId);
    const target = new THREE.Vector3(cx, 0.55, 0);
    camera.position.set(cx + 2.4, 2.0, 2.7);
    camera.lookAt(target);
    if (orbitRef.current) {
      orbitRef.current.target.copy(target);
      orbitRef.current.update();
    }
  }, [cameraFocusZoneId, cameraFocusZoneTick, camera, orbitRef]);

  return null;
};

const SceneContent: React.FC = () => {
  const { camera, gl, scene } = useThree();
  const orbitRef = useRef<OrbitControlsImpl | null>(null);
  const partRefs = useRef<Map<string, THREE.Object3D>>(new Map());
  const [selectedObject, setSelectedObject] = useState<THREE.Object3D | null>(
    null
  );
  const [gizmoDragging, setGizmoDragging] = useState(false);
  const [endCapDragging, setEndCapDragging] = useState(false);
  const [annotationDragging, setAnnotationDragging] = useState(false);
  const [isCapturing, setIsCapturing] = useState(false);
  const [activeSnapGuides, setActiveSnapGuides] = useState<SnapGuide[]>([]);
  const assemblyDragRef = useRef<AssemblyDragState | null>(null);

  const project = useDesignStore((s) => s.project);
  const mode = useDesignStore((s) => s.mode);
  const activeTool = useDesignStore((s) => s.activeTool);
  const annotateTool = useDesignStore((s) => s.annotateTool);
  const pendingAnnotateMeasureTarget = useDesignStore(
    (s) => s.pendingAnnotateMeasureTarget
  );
  const screenshotRequest = useDesignStore((s) => s.screenshotRequest);
  const gizmoMode = useDesignStore((s) => s.gizmoMode);
  const snapMm = useDesignStore((s) => s.snapMm);
  const enablePartSnap = useDesignStore((s) => s.enablePartSnap);
  const selectedPartId = useDesignStore((s) => s.selectedPartId);
  const selectedPartIds = useDesignStore((s) => s.selectedPartIds);
  const selectedHingeId = useDesignStore((s) => s.selectedHingeId);
  const selectedProfilePivotId = useDesignStore((s) => s.selectedProfilePivotId);
  const activeZoneId = useDesignStore((s) => s.activeZoneId);
  const setActiveZone = useDesignStore((s) => s.setActiveZone);
  const pendingFirstPartId = useDesignStore((s) => s.pendingFirstPartId);
  const pendingMeasureTarget = useDesignStore((s) => s.pendingMeasureTarget);
  const measurePair = useDesignStore((s) => s.measurePair);
  const showFasteners = useDesignStore((s) => s.showFasteners);
  const showHinges = useDesignStore((s) => s.showHinges);
  const hingeAngles = useDesignStore((s) => s.hingeAngles);
  const profilePivotAngles = useDesignStore((s) => s.profilePivotAngles);
  const drawerPulls = useDesignStore((s) => s.drawerPulls);
  const cabinetDoorAngles = useDesignStore((s) => s.cabinetDoorAngles);
  const isDraggingAssembly = useDesignStore((s) => s.isDraggingAssembly);

  const selectPart = useDesignStore((s) => s.selectPart);
  const selectHinge = useDesignStore((s) => s.selectHinge);
  const selectProfilePivot = useDesignStore((s) => s.selectProfilePivot);
  const handlePartClickInDesign = useDesignStore(
    (s) => s.handlePartClickInDesign
  );
  const selectAnnotateMeasureTarget = useDesignStore(
    (s) => s.selectAnnotateMeasureTarget
  );
  const addTextAnnotation = useDesignStore((s) => s.addTextAnnotation);
  const clearScreenshotRequest = useDesignStore(
    (s) => s.clearScreenshotRequest
  );
  const updatePart = useDesignStore((s) => s.updatePart);
  const batchMoveParts = useDesignStore((s) => s.batchMoveParts);
  const commitHistorySnapshot = useDesignStore((s) => s.commitHistorySnapshot);
  const setHingeAngle = useDesignStore((s) => s.setHingeAngle);
  const setProfilePivotAngle = useDesignStore((s) => s.setProfilePivotAngle);
  const setDrawerPull = useDesignStore((s) => s.setDrawerPull);
  const setCabinetDoorAngle = useDesignStore((s) => s.setCabinetDoorAngle);
  const setIsDraggingAssembly = useDesignStore((s) => s.setIsDraggingAssembly);
  const showToast = useDesignStore((s) => s.showToast);

  // Build kinematic graph whenever parts, hinges, or fasteners change
  const kinematicGraph = useMemo(
    () => buildKinematicGraph(project.parts, project.hinges, project.fasteners),
    [project.parts, project.hinges, project.fasteners]
  );

  // Rigid group IDs that contain at least one ProfilePivot
  const profilePivotGroupIds = useMemo(() => {
    const set = new Set<string>();
    for (const pv of project.profilePivots ?? []) {
      const gid = kinematicGraph.partToGroupId.get(pv.partId);
      if (gid) set.add(gid);
    }
    return set;
  }, [project.profilePivots, kinematicGraph]);

  // Solve FK in assembly mode
  const solvedAssembly = useMemo(() => {
    if (mode !== 'assembly') return null;
    return solveForwardKinematics(
      kinematicGraph,
      project.parts,
      hingeAngles,
      project.profilePivots ?? [],
      profilePivotAngles
    );
  }, [
    mode,
    kinematicGraph,
    project.parts,
    hingeAngles,
    project.profilePivots,
    profilePivotAngles,
  ]);

  // Parts map for design-mode hinge pivots
  const partsById = useMemo(() => {
    const m = new Map<string, (typeof project.parts)[number]>();
    for (const p of project.parts) m.set(p.id, p);
    return m;
  }, [project.parts]);

  const zonesById = useMemo(() => {
    const m = new Map<string, NonNullable<typeof project.accessoryZones>[number]>();
    for (const z of project.accessoryZones ?? []) m.set(z.id, z);
    return m;
  }, [project.accessoryZones]);

  const linkedPartMap = useMemo(
    () => buildLinkedPartMap(project.partLinks),
    [project.partLinks]
  );

  const selectedPartIdSet = useMemo(() => {
    const s = new Set(selectedPartIds);
    if (selectedPartId) s.add(selectedPartId);
    return s;
  }, [selectedPartIds, selectedPartId]);

  const linkedHighlightIdSet = useMemo(() => {
    const s = new Set<string>();
    for (const id of selectedPartIdSet) {
      const partner = linkedPartMap.get(id);
      if (partner) s.add(partner);
    }
    return s;
  }, [selectedPartIdSet, linkedPartMap]);

  const isPartHosted = (part?: (typeof project.parts)[number]): boolean => {
    if (!part) return false;
    if (part.type === 'slide-rail' && part.slideRailConfig) {
      return partsById.has(part.slideRailConfig.hostPanelId);
    }
    if (part.type === 'socket-86' && part.socket86Config) {
      return (
        part.socket86Config.hostKind === 'van-left' ||
        part.socket86Config.hostKind === 'van-right' ||
        partsById.has(part.socket86Config.hostPanelId)
      );
    }
    if (part.type === 'sink' && part.sinkConfig) {
      return partsById.has(part.sinkConfig.hostPanelId);
    }
    if (part.type === 'drawer' && part.drawerConfig) {
      return (
        partsById.has(part.drawerConfig.panelAId) &&
        partsById.has(part.drawerConfig.panelBId)
      );
    }
    if (part.type === 'cabinet-door' && part.cabinetDoorConfig) {
      return part.cabinetDoorConfig.mountMode === 'panel'
        ? partsById.has(part.cabinetDoorConfig.panelAId)
        : partsById.has(part.cabinetDoorConfig.panelAId) &&
            partsById.has(part.cabinetDoorConfig.panelBId);
    }
    return false;
  };

  const cutoutsByHostId = useMemo(() => {
    const m = new Map<string, PanelCutoutRect[]>();
    for (const p of project.parts) {
      if (p.type === 'sink' && p.visible && p.sinkConfig) {
        const list = m.get(p.sinkConfig.hostPanelId) ?? [];
        list.push({
          offsetU: p.sinkConfig.offsetU,
          offsetV: p.sinkConfig.offsetV,
          sizeU: p.sinkConfig.cutoutWidth,
          sizeV: p.sinkConfig.cutoutLength,
        });
        m.set(p.sinkConfig.hostPanelId, list);
      } else if (
        p.type === 'cabinet-door' &&
        p.cabinetDoorConfig?.mountMode === 'panel'
      ) {
        const host = partsById.get(p.cabinetDoorConfig.panelAId);
        if (host) {
          const list = m.get(host.id) ?? [];
          list.push(getPanelCabinetDoorCutout(host, p.cabinetDoorConfig));
          m.set(host.id, list);
        }
      }
    }
    return m;
  }, [project.parts, partsById]);

  // Current part center positions (mm) for fastener badges (only visible parts in active zone)
  const partPositionsMm = useMemo(() => {
    const map = new Map<string, Vec3>();
    if (mode === 'assembly' && solvedAssembly) {
      for (const [id, pose] of solvedAssembly.partPoses.entries()) {
        const p = partsById.get(id);
        if (
          p &&
          isPartVisibleInScene(p, zonesById) &&
          (p.zoneId ?? null) === activeZoneId
        ) {
          map.set(id, pose.positionMm);
        }
      }
    } else {
      for (const p of project.parts) {
        if (
          isPartVisibleInScene(p, zonesById) &&
          (p.zoneId ?? null) === activeZoneId
        ) {
          map.set(p.id, p.position);
        }
      }
    }
    return map;
  }, [mode, solvedAssembly, project.parts, partsById, zonesById, activeZoneId]);

  // Global pointermove / pointerup listeners for Assembly Mode dragging
  useEffect(() => {
    if (mode !== 'assembly') {
      assemblyDragRef.current = null;
      return;
    }

    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const plane = new THREE.Plane();
    const hitPoint = new THREE.Vector3();

    const onPointerMove = (ev: PointerEvent) => {
      const drag = assemblyDragRef.current;
      if (!drag) return;

      const rect = gl.domElement.getBoundingClientRect();
      ndc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(ndc, camera);

      if (drag.kind === 'drawer') {
        // Closest point parameter t along L(t) = hit0M + t * pullDirWorld to camera ray
        const u = drag.pullDirWorld;
        const o = raycaster.ray.origin;
        const d = raycaster.ray.direction;
        const w0 = drag.hit0M.clone().sub(o);
        const b = u.dot(d);
        const denom = 1 - b * b;

        if (denom > 0.04) {
          const tM = (b * d.dot(w0) - u.dot(w0)) / denom;
          const nextPull = clamp(
            drag.startPullMm + tM * M_TO_MM,
            0,
            drag.maxTravelMm
          );
          setDrawerPull(drag.partId, nextPull);
        } else {
          // Head-on view fallback: project pull direction to screen pixels
          const p0 = drag.hit0M.clone().project(camera);
          const p1 = drag.hit0M
            .clone()
            .addScaledVector(u, 0.2)
            .project(camera);
          const screenDir = new THREE.Vector2(
            (p1.x - p0.x) * rect.width * 0.5,
            -(p1.y - p0.y) * rect.height * 0.5
          );
          const dx = ev.clientX - drag.startClientX;
          const dy = ev.clientY - drag.startClientY;
          const projPx =
            screenDir.lengthSq() > 1e-4
              ? (dx * screenDir.x + dy * screenDir.y) / screenDir.length()
              : -dy;
          const nextPull = clamp(
            drag.startPullMm + projPx * 1.5,
            0,
            drag.maxTravelMm
          );
          setDrawerPull(drag.partId, nextPull);
        }
        return;
      }

      const rayDotAxis = Math.abs(raycaster.ray.direction.dot(drag.axisWorld));

      if (drag.kind === 'profile-pivot') {
        let rotatedByPlane = false;
        if (!drag.useScreenDrag && rayDotAxis >= 0.18) {
          plane.setFromNormalAndCoplanarPoint(drag.axisWorld, drag.hit0M);
          if (raycaster.ray.intersectPlane(plane, hitPoint)) {
            const v1 = hitPoint.clone().sub(drag.pivotM);
            v1.addScaledVector(drag.axisWorld, -v1.dot(drag.axisWorld));
            if (v1.lengthSq() > 0.025 * 0.025) {
              v1.normalize();
              const angleRad = Math.atan2(
                v1.dot(drag.basisB),
                v1.dot(drag.basisA)
              );
              if (drag.lastPointerAngleRad !== null) {
                let dRad = angleRad - drag.lastPointerAngleRad;
                if (dRad > Math.PI) dRad -= Math.PI * 2;
                if (dRad < -Math.PI) dRad += Math.PI * 2;
                drag.currentAngle = wrapAngle180(
                  drag.currentAngle + radToDeg(dRad)
                );
                setProfilePivotAngle(drag.pivotId, drag.currentAngle);
              }
              drag.lastPointerAngleRad = angleRad;
              rotatedByPlane = true;
            }
          }
        }

        if (!rotatedByPlane) {
          // Screen-space tangent drag: works smoothly even for small cross-sections or edge-on views
          const toCam = camera.position.clone().sub(drag.pivotM);
          toCam.addScaledVector(
            drag.axisWorld,
            -toCam.dot(drag.axisWorld)
          );
          if (toCam.lengthSq() > 1e-6) {
            toCam.normalize();
            const tangent3D = new THREE.Vector3()
              .crossVectors(drag.axisWorld, toCam)
              .normalize();
            const refPt = drag.pivotM.clone().addScaledVector(toCam, 0.05);
            const p0 = refPt.clone().project(camera);
            const p1 = refPt
              .clone()
              .addScaledVector(tangent3D, 0.1)
              .project(camera);
            const screenDir = new THREE.Vector2(
              (p1.x - p0.x) * rect.width * 0.5,
              -(p1.y - p0.y) * rect.height * 0.5
            );
            if (screenDir.lengthSq() > 1e-4) {
              screenDir.normalize();
              const dx = ev.clientX - drag.lastClientX;
              const dy = ev.clientY - drag.lastClientY;
              const projPx = dx * screenDir.x + dy * screenDir.y;
              const deltaDeg = projPx * 0.6;
              drag.currentAngle = wrapAngle180(drag.currentAngle + deltaDeg);
              setProfilePivotAngle(drag.pivotId, drag.currentAngle);
            }
          }
        }

        drag.lastClientX = ev.clientX;
        drag.lastClientY = ev.clientY;
        return;
      }

      const applyHingeAngle = (nextAngle: number) => {
        if (drag.kind === 'hinge') {
          setHingeAngle(drag.hingeId, nextAngle);
        } else {
          setCabinetDoorAngle(drag.partId, nextAngle);
        }
      };

      if (rayDotAxis >= 0.18) {
        plane.setFromNormalAndCoplanarPoint(drag.axisWorld, drag.hit0M);
        if (raycaster.ray.intersectPlane(plane, hitPoint)) {
          const v0 = drag.hit0M.clone().sub(drag.pivotM);
          v0.addScaledVector(drag.axisWorld, -v0.dot(drag.axisWorld));
          const v1 = hitPoint.clone().sub(drag.pivotM);
          v1.addScaledVector(drag.axisWorld, -v1.dot(drag.axisWorld));

          if (v0.lengthSq() > 1e-6 && v1.lengthSq() > 1e-6) {
            v0.normalize();
            v1.normalize();
            const cross = new THREE.Vector3().crossVectors(v0, v1);
            const sinA = cross.dot(drag.axisWorld);
            const cosA = clamp(v0.dot(v1), -1, 1);
            const deltaDeg = radToDeg(Math.atan2(sinA, cosA));
            const nextAngle = clamp(
              drag.startAngle + deltaDeg * drag.sign,
              0,
              drag.maxAngle
            );
            applyHingeAngle(nextAngle);
          }
        }
      } else {
        // Edge-on view fallback: map pointer movement onto screen-space tangent
        const arm = drag.hit0M.clone().sub(drag.pivotM);
        const tangent = new THREE.Vector3()
          .crossVectors(drag.axisWorld, arm)
          .normalize();
        const p0 = drag.hit0M.clone().project(camera);
        const p1 = drag.hit0M
          .clone()
          .add(tangent.multiplyScalar(0.2))
          .project(camera);
        const screenDir = new THREE.Vector2(
          (p1.x - p0.x) * rect.width * 0.5,
          -(p1.y - p0.y) * rect.height * 0.5
        );
        if (screenDir.lengthSq() > 1e-4) {
          screenDir.normalize();
          const dx = ev.clientX - drag.startClientX;
          const dy = ev.clientY - drag.startClientY;
          const projPx = dx * screenDir.x + dy * screenDir.y;
          const deltaDeg = projPx * 0.45;
          const nextAngle = clamp(
            drag.startAngle + deltaDeg * drag.sign,
            0,
            drag.maxAngle
          );
          applyHingeAngle(nextAngle);
        }
      }
    };

    const onPointerUp = () => {
      if (assemblyDragRef.current) {
        assemblyDragRef.current = null;
        setIsDraggingAssembly(false);
        document.body.style.cursor = 'auto';
      }
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, [
    mode,
    camera,
    gl.domElement,
    setHingeAngle,
    setProfilePivotAngle,
    setDrawerPull,
    setCabinetDoorAngle,
    setIsDraggingAssembly,
  ]);

  const handleAssemblyPointerDown = (
    partId: string,
    e: ThreeEvent<PointerEvent>
  ) => {
    if (mode !== 'assembly' || !solvedAssembly) return;
    const part = partsById.get(partId);
    if (!part) return;

    // Direct 3D drag for Drawers (pull along slide rail axis)
    if (part.type === 'drawer') {
      selectPart(partId);
      const solvedPose = solvedAssembly.partPoses.get(part.id);
      const partQuat = solvedPose
        ? new THREE.Quaternion(...solvedPose.quaternion)
        : new THREE.Quaternion().setFromEuler(
            new THREE.Euler(
              (part.rotation[0] * Math.PI) / 180,
              (part.rotation[1] * Math.PI) / 180,
              (part.rotation[2] * Math.PI) / 180
            )
          );
      const hostPanel = part.drawerConfig?.panelAId
        ? partsById.get(part.drawerConfig.panelAId)
        : undefined;
      const { pullAxis } = hostPanel
        ? getDrawerLocalAxes(hostPanel)
        : { pullAxis: 2 as const };
      const pullSign = part.drawerConfig?.pullSign ?? 1;
      const localPull = new THREE.Vector3();
      localPull.setComponent(pullAxis, pullSign);
      const pullDirWorld = localPull.applyQuaternion(partQuat).normalize();

      setIsDraggingAssembly(true);
      document.body.style.cursor = 'grabbing';
      assemblyDragRef.current = {
        kind: 'drawer',
        partId: part.id,
        pullDirWorld,
        startPullMm: drawerPulls[part.id] ?? 0,
        maxTravelMm: part.drawerConfig?.pullTravel ?? 400,
        hit0M: e.point.clone(),
        startClientX: e.nativeEvent.clientX,
        startClientY: e.nativeEvent.clientY,
      };
      return;
    }

    // Direct 3D drag for Cabinet Doors (swing around door hinge edge)
    if (part.type === 'cabinet-door') {
      selectPart(partId);
      const solvedPose = solvedAssembly.partPoses.get(part.id);
      const partPosM = new THREE.Vector3(
        ...(solvedPose ? solvedPose.positionMm : part.position)
      ).multiplyScalar(MM_TO_M);
      const partQuat = solvedPose
        ? new THREE.Quaternion(...solvedPose.quaternion)
        : new THREE.Quaternion().setFromEuler(
            new THREE.Euler(
              (part.rotation[0] * Math.PI) / 180,
              (part.rotation[1] * Math.PI) / 180,
              (part.rotation[2] * Math.PI) / 180
            )
          );

      const cfg = part.cabinetDoorConfig;
      const hostPanel = cfg?.panelAId ? partsById.get(cfg.panelAId) : undefined;
      const { widthAxis, depthAxis, heightAxis } = hostPanel
        ? getCabinetDoorLocalAxes(hostPanel, cfg)
        : { widthAxis: 0 as const, depthAxis: 2 as const, heightAxis: 1 as const };
      const W = Math.max(part.size[widthAxis], 1) * MM_TO_M;
      const T = Math.max(part.size[depthAxis], 1) * MM_TO_M;
      const H = Math.max(part.size[heightAxis], 1) * MM_TO_M;
      const hingeSide = cfg?.hingeSide ?? 'left';
      const faceSign = cfg?.faceSign ?? 1;

      const makeVec = (wVal: number, dVal: number, hVal: number) => {
        const vec = new THREE.Vector3();
        vec.setComponent(widthAxis, wVal);
        vec.setComponent(depthAxis, dVal);
        vec.setComponent(heightAxis, hVal);
        return vec;
      };

      let pivotT = 0;
      let pivotV = 0;
      const pivotP = faceSign * (T / 2);
      if (hingeSide === 'left') pivotT = -W / 2;
      else if (hingeSide === 'right') pivotT = W / 2;
      else if (hingeSide === 'top') pivotV = H / 2;
      else pivotV = -H / 2;

      const pivotLocalM = makeVec(pivotT, pivotP, pivotV);
      const freeDir = makeVec(-pivotT, 0, -pivotV);
      if (freeDir.lengthSq() < 1e-8) freeDir.set(1, 0, 0);
      freeDir.normalize();
      const outDir = makeVec(0, faceSign, 0).normalize();
      const rotAxisLocal = new THREE.Vector3()
        .crossVectors(freeDir, outDir)
        .normalize();

      const pivotM = pivotLocalM
        .clone()
        .applyQuaternion(partQuat)
        .add(partPosM);
      const axisWorld = rotAxisLocal
        .clone()
        .applyQuaternion(partQuat)
        .normalize();

      setIsDraggingAssembly(true);
      document.body.style.cursor = 'grabbing';
      assemblyDragRef.current = {
        kind: 'cabinet-door',
        partId: part.id,
        sign: 1,
        maxAngle: cfg?.maxOpenAngle ?? 110,
        pivotM,
        axisWorld,
        startAngle: cabinetDoorAngles[part.id] ?? 0,
        hit0M: e.point.clone(),
        startClientX: e.nativeEvent.clientX,
        startClientY: e.nativeEvent.clientY,
      };
      return;
    }

    const gid = solvedAssembly.graph.partToGroupId.get(partId);
    if (!gid) return;
    const group = solvedAssembly.graph.groupsById.get(gid);
    if (!group) return;

    selectPart(partId);

    if (group.isFixedToVan) {
      showToast('该构件已固定到车体，无法旋转', 'warn');
      if (!isMobileUserAgent()) {
        showToast('该构件已固定到车体，无法旋转', 'warn');
      }
      return;
    }

    const oh = group.parentHingeId
      ? solvedAssembly.graph.orientedHingesById.get(group.parentHingeId)
      : undefined;
    const hp = group.parentHingeId
      ? solvedAssembly.hingePoses.get(group.parentHingeId)
      : undefined;
    const hasUnlockedHinge = Boolean(oh && hp && !oh.isLocked);

    const groupPivots = (project.profilePivots ?? []).filter((pv) =>
      group.partIds.includes(pv.partId)
    );
    const selectedGroupPivot = groupPivots.find(
      (pv) => pv.id === selectedProfilePivotId
    );
    const directPivot = groupPivots.find((pv) => pv.partId === partId);
    const targetPivot =
      selectedHingeId && hasUnlockedHinge && oh?.hinge.id === selectedHingeId
        ? undefined
        : selectedGroupPivot ??
          directPivot ??
          (!hasUnlockedHinge ? groupPivots[0] : undefined);

    if (targetPivot) {
      const pp = solvedAssembly.profilePivotPoses.get(targetPivot.id);
      if (!pp) return;
      if (pp.isLocked) {
        showToast('该截面旋转加工件所在组件已被固定到车体，无法转动', 'warn');
        return;
      }

      const pivotM = pp.pivotWorldMm.clone().multiplyScalar(MM_TO_M);
      const axisWorld = pp.axisWorld.clone().normalize();
      const refUp =
        Math.abs(axisWorld.y) < 0.9
          ? new THREE.Vector3(0, 1, 0)
          : new THREE.Vector3(1, 0, 0);
      const basisA = new THREE.Vector3()
        .crossVectors(refUp, axisWorld)
        .normalize();
      const basisB = new THREE.Vector3()
        .crossVectors(axisWorld, basisA)
        .normalize();

      const v0 = e.point.clone().sub(pivotM);
      v0.addScaledVector(axisWorld, -v0.dot(axisWorld));
      const useScreenDrag = v0.lengthSq() < 0.04 * 0.04;
      const lastPointerAngleRad = useScreenDrag
        ? null
        : Math.atan2(v0.dot(basisB), v0.dot(basisA));

      if (!isMobileUserAgent()) {
        selectProfilePivot(targetPivot.id);
      }
      setIsDraggingAssembly(true);
      document.body.style.cursor = 'grabbing';
      assemblyDragRef.current = {
        kind: 'profile-pivot',
        pivotId: targetPivot.id,
        pivotM,
        axisWorld,
        basisA,
        basisB,
        currentAngle: pp.currentAngle,
        lastPointerAngleRad,
        useScreenDrag,
        hit0M: e.point.clone(),
        lastClientX: e.nativeEvent.clientX,
        lastClientY: e.nativeEvent.clientY,
      };
      return;
    }

    if (!group.parentHingeId || !oh || !hp) {
      showToast(
        '装配模式下仅支持拖动带有合页或截面旋转加工件的构件进行旋转',
        'info'
      );
      if (!isMobileUserAgent()) {
        showToast(
          '装配模式下仅支持拖动带有合页或截面旋转加工件的构件进行旋转',
          'info'
        );
      }
      return;
    }

    if (oh.isLocked) {
      showToast('该 90° 合页连接件已被刚性固定件锁死，无法转动', 'warn');
      return;
    }

    if (!isMobileUserAgent()) {
      selectHinge(oh.hinge.id);
    }
    setIsDraggingAssembly(true);
    document.body.style.cursor = 'grabbing';
    assemblyDragRef.current = {
      kind: 'hinge',
      hingeId: oh.hinge.id,
      sign: oh.sign,
      maxAngle: oh.hinge.maxAngle ?? 90,
      pivotM: hp.pivotWorldMm.clone().multiplyScalar(MM_TO_M),
      axisWorld: hp.axisWorld.clone().normalize(),
      startAngle: hp.currentAngle,
      hit0M: e.point.clone(),
      startClientX: e.nativeEvent.clientX,
      startClientY: e.nativeEvent.clientY,
    };
  };

  // Measure result between two selected targets (parts and/or van faces)
  const measureResult = useMemo(() => {
    if (!measurePair) return null;
    return computeShortestDistanceMm(
      measurePair[0],
      measurePair[1],
      partsById,
      project.van
    );
  }, [measurePair, partsById, project.van]);

  // Screenshot capture in Annotate mode:
  // Hides ground Grid, Orientation Gizmo, and edit handles; composites WebGL + crisp 2D annotation labels.
  useEffect(() => {
    if (!screenshotRequest) return;
    let cancelled = false;
    setIsCapturing(true);

    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(async () => {
        if (cancelled) return;
        try {
          gl.render(scene, camera);
          const webglCanvas = gl.domElement;
          const outCanvas = document.createElement('canvas');
          outCanvas.width = webglCanvas.width;
          outCanvas.height = webglCanvas.height;
          const ctx = outCanvas.getContext('2d');
          if (!ctx) throw new Error('无法创建 2D 画布');

          ctx.drawImage(webglCanvas, 0, 0);

          const dpr =
            webglCanvas.width / Math.max(1, webglCanvas.clientWidth);

          if (mode === 'annotate') {
            const badges = getVisibleAnnotationBadges(
              project.annotations ?? [],
              partsById,
              project.van,
              project.annotationFontSize
            );
            const proj = new THREE.Vector3();

            for (const badge of badges) {
              proj.set(
                badge.positionMm[0] * MM_TO_M,
                badge.positionMm[1] * MM_TO_M,
                badge.positionMm[2] * MM_TO_M
              );
              proj.project(camera);
              if (proj.z < -1 || proj.z > 1) continue;

              const px = (proj.x * 0.5 + 0.5) * outCanvas.width;
              const py = (-proj.y * 0.5 + 0.5) * outCanvas.height;

              const baseFontPx = badge.fontSizePx;
              const fontPx = baseFontPx * dpr;
              const subFontPx = Math.max(8, Math.round(baseFontPx * 0.85)) * dpr;
              const lineHeight = fontPx * 1.38;
              const padX = Math.round(baseFontPx * 0.72) * dpr;
              const padY = Math.round(baseFontPx * 0.36) * dpr;
              const radius = 6 * dpr;

              const mainFont = badge.isMeasure
                ? `600 ${fontPx}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`
                : `500 ${fontPx}px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
              const subFont = `400 ${subFontPx}px ui-monospace, SFMono-Regular, Menlo, monospace`;

              const maxLineW = Math.max(
                ...badge.lines.map((l, idx) => {
                  ctx.font = badge.isMeasure && idx > 0 ? subFont : mainFont;
                  return ctx.measureText(l).width;
                }),
                20 * dpr
              );
              const boxW = maxLineW + padX * 2;
              const boxH = badge.lines.length * lineHeight + padY * 2;
              const bx = px - boxW / 2;
              const by = py - boxH / 2;

              ctx.save();
              ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
              ctx.shadowBlur = 10 * dpr;
              ctx.shadowOffsetY = 3 * dpr;
              drawRoundedRect(ctx, bx, by, boxW, boxH, radius);
              ctx.fillStyle = 'rgba(2, 6, 23, 0.92)';
              ctx.fill();
              ctx.restore();

              drawRoundedRect(ctx, bx, by, boxW, boxH, radius);
              ctx.strokeStyle = badge.color;
              ctx.lineWidth = 1.5 * dpr;
              ctx.stroke();

              ctx.fillStyle = '#f8fafc';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              badge.lines.forEach((line, idx) => {
                const ly = by + padY + lineHeight * (idx + 0.5);
                if (badge.isMeasure && idx > 0) {
                  ctx.font = subFont;
                  ctx.fillStyle = 'rgba(248, 250, 252, 0.82)';
                } else {
                  ctx.font = mainFont;
                  ctx.fillStyle = '#f8fafc';
                }
                ctx.fillText(line, px, ly);
              });
            }
          }

          const blob = await new Promise<Blob | null>((resolve) =>
            outCanvas.toBlob((b) => resolve(b), 'image/png')
          );
          if (!blob) throw new Error('生成 PNG 图片失败');

          if (screenshotRequest.action === 'clipboard') {
            if (navigator.clipboard && typeof ClipboardItem !== 'undefined') {
              await navigator.clipboard.write([
                new ClipboardItem({ 'image/png': blob }),
              ]);
              showToast('截图已复制到剪贴板', 'success');
            } else {
              throw new Error('当前浏览器不支持直接复制图片到剪贴板，请使用下载 PNG');
            }
          } else {
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            const safeName = (project.name || 'van-design').replace(
              /[\\/:*?"<>|]/g,
              '_'
            );
            const now = new Date();
            const ts = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(
              now.getDate()
            ).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}${String(
              now.getMinutes()
            ).padStart(2, '0')}${String(now.getSeconds()).padStart(2, '0')}`;
            a.href = url;
            a.download = `${safeName}_标注_${ts}.png`;
            a.click();
            URL.revokeObjectURL(url);
            showToast(`已下载截图：${safeName}_标注_${ts}.png`, 'success');
          }
        } catch (err) {
          showToast(
            err instanceof Error ? err.message : '截图失败，请重试',
            'warn'
          );
        } finally {
          if (!cancelled) {
            setIsCapturing(false);
            clearScreenshotRequest();
          }
        }
      });
    });

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
    };
  }, [
    screenshotRequest,
    gl,
    scene,
    camera,
    mode,
    project,
    partsById,
    showToast,
    clearScreenshotRequest,
  ]);

  // Sync selected Object3D whenever selection or parts list changes (ensures TransformControls
  // mounts immediately after duplicating or creating a new part!)
  useEffect(() => {
    if (mode !== 'design' || !selectedPartId) {
      setSelectedObject(null);
      return;
    }
    setSelectedObject(partRefs.current.get(selectedPartId) ?? null);
  }, [mode, selectedPartId, project.parts]);

  // Multi-select collective translation anchor (active workspace only)
  const [multiGizmoObj, setMultiGizmoObj] = useState<THREE.Group | null>(null);
  const multiDragStateRef = useRef<{
    originMm: Vec3;
    lastAppliedDeltaMm: Vec3;
  } | null>(null);

  const multiActiveSelectedParts = useMemo(() => {
    if (selectedPartIds.length <= 1) return [];
    const idSet = new Set(selectedPartIds);
    return project.parts.filter(
      (p) => idSet.has(p.id) && (p.zoneId ?? null) === activeZoneId
    );
  }, [selectedPartIds, project.parts, activeZoneId]);

  const multiActiveSelectedIds = useMemo(
    () => multiActiveSelectedParts.map((p) => p.id),
    [multiActiveSelectedParts]
  );

  const multiSelectionCentroidMm = useMemo<Vec3 | null>(() => {
    if (multiActiveSelectedParts.length <= 1) return null;
    let sx = 0;
    let sy = 0;
    let sz = 0;
    for (const p of multiActiveSelectedParts) {
      sx += p.position[0];
      sy += p.position[1];
      sz += p.position[2];
    }
    const n = multiActiveSelectedParts.length;
    return [
      Math.round((sx / n) * 10) / 10,
      Math.round((sy / n) * 10) / 10,
      Math.round((sz / n) * 10) / 10,
    ];
  }, [multiActiveSelectedParts]);

  useEffect(() => {
    if (!multiGizmoObj || !multiSelectionCentroidMm || gizmoDragging) return;
    multiGizmoObj.position.set(
      multiSelectionCentroidMm[0] * MM_TO_M,
      multiSelectionCentroidMm[1] * MM_TO_M,
      multiSelectionCentroidMm[2] * MM_TO_M
    );
  }, [multiGizmoObj, multiSelectionCentroidMm, gizmoDragging]);

  const snapValue = (v: number) =>
    snapMm > 0 ? Math.round(v / snapMm) * snapMm : Math.round(v * 10) / 10;

  return (
    <>
      <color attach="background" args={['#0b1120']} />
      <ambientLight intensity={0.72} />
      <directionalLight
        position={[4, 7, 5]}
        intensity={1.15}
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-near={0.5}
        shadow-camera-far={18}
        shadow-camera-left={-3}
        shadow-camera-right={3}
        shadow-camera-top={3}
        shadow-camera-bottom={-3}
      />
      <directionalLight position={[-4, 3, -4]} intensity={0.4} />

      <OrbitControls
        ref={orbitRef}
        makeDefault
        enabled={
          !gizmoDragging &&
          !endCapDragging &&
          !annotationDragging &&
          !isDraggingAssembly
        }
        target={[0, 0.55, 0]}
        minDistance={0.5}
        maxDistance={32}
        maxPolarAngle={Math.PI * 0.495}
      />

      <CameraRig orbitRef={orbitRef} />

      {/* Floor reference grid (hidden during screenshot) */}
      {!isCapturing && (
        <Grid
          position={[0, 0, 0]}
          args={[8, 8]}
          cellSize={0.1}
          cellThickness={0.5}
          cellColor="#1e293b"
          sectionSize={0.5}
          sectionThickness={1}
          sectionColor="#334155"
          fadeDistance={26}
          infiniteGrid
        />
      )}

      {/* Invisible floor hit-plane when placing text annotations in empty space */}
      {mode === 'annotate' && annotateTool === 'add-text' && (
        <mesh
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0, 0.001, 0]}
          onClick={(e) => {
            e.stopPropagation();
            addTextAnnotation([
              e.point.x * M_TO_MM,
              e.point.y * M_TO_MM,
              e.point.z * M_TO_MM,
            ]);
          }}
        >
          <planeGeometry args={[12, 12]} />
          <meshBasicMaterial visible={false} />
        </mesh>
      )}

      {/* Van interior reference boundary */}
      <VanReferenceBox van={project.van} />

      {/* Accessory zone reference boundaries */}
      <AccessoryZoneBoxes />

      {/* Parts */}
      {project.parts.map((part) => {
        if (!isPartVisibleInScene(part, zonesById)) return null;
        const partZoneId = part.zoneId ?? null;
        const isInActiveZone = partZoneId === activeZoneId;
        const isLinkedHighlight = linkedHighlightIdSet.has(part.id);
        const isPartSelected = selectedPartIdSet.has(part.id);
        const isDimmed = !isInActiveZone && !isLinkedHighlight;
        // Inactive accessory zones are non-interactive (only double-click switches zone).
        // Inactive van cabin parts remain clickable in design mode so user can quick-create them into the active accessory zone.
        const isInteractive =
          isInActiveZone ||
          (mode === 'design' && partZoneId === null && activeZoneId !== null);

        const gid = kinematicGraph.partToGroupId.get(part.id);
        const group = gid ? kinematicGraph.groupsById.get(gid) : undefined;
        const solvedPose =
          mode === 'assembly' && solvedAssembly
            ? solvedAssembly.partPoses.get(part.id)
            : undefined;

        return (
          <PartMesh
            key={part.id}
            part={part}
            mode={mode}
            positionMm={solvedPose ? solvedPose.positionMm : part.position}
            quaternion={solvedPose ? solvedPose.quaternion : undefined}
            isSelected={isPartSelected}
            isLinkedHighlight={isLinkedHighlight}
            dimmed={isDimmed}
            interactive={isInteractive}
            onDoubleClickZone={
              !isInActiveZone ? () => setActiveZone(partZoneId) : undefined
            }
            isPendingFirst={
              pendingFirstPartId === part.id ||
              (pendingMeasureTarget?.kind === 'part' &&
                pendingMeasureTarget.partId === part.id) ||
              (mode === 'annotate' &&
                pendingAnnotateMeasureTarget?.kind === 'part' &&
                pendingAnnotateMeasureTarget.partId === part.id)
            }
            isFixedToVan={Boolean(group?.isFixedToVan)}
            hasParentHinge={Boolean(group?.parentHingeId)}
            hasProfilePivot={Boolean(gid && profilePivotGroupIds.has(gid))}
            drawerPullMm={
              part.type === 'drawer' ? drawerPulls[part.id] ?? 0 : 0
            }
            cabinetDoorAngleDeg={
              part.type === 'cabinet-door'
                ? cabinetDoorAngles[part.id] ?? 0
                : 0
            }
            drawerHostPanel={
              part.type === 'drawer' && part.drawerConfig
                ? partsById.get(part.drawerConfig.panelAId)
                : part.type === 'cabinet-door' && part.cabinetDoorConfig
                ? partsById.get(part.cabinetDoorConfig.panelAId)
                : undefined
            }
            panelCutouts={
              part.type === 'panel' ? cutoutsByHostId.get(part.id) : undefined
            }
            onDesignClick={(pid) => {
              if (activeTool === 'add-profile') return;
              handlePartClickInDesign(pid);
            }}
            onAssemblyPointerDown={handleAssemblyPointerDown}
            onAnnotateClick={(pid, hitPointMm) => {
              if (annotateTool === 'add-measure') {
                selectAnnotateMeasureTarget({ kind: 'part', partId: pid });
              } else if (annotateTool === 'add-text') {
                addTextAnnotation(hitPointMm);
              }
            }}
            meshRef={(obj) => {
              if (obj) {
                partRefs.current.set(part.id, obj);
                if (part.id === selectedPartId) {
                  setSelectedObject((prev) => (prev === obj ? prev : obj));
                }
              } else {
                partRefs.current.delete(part.id);
              }
            }}
          />
        );
      })}

      {/* Design-mode Transform Gizmo (only for single-selected part in the active workspace) */}
      {mode === 'design' &&
        activeTool === 'select' &&
        !endCapDragging &&
        selectedPartId &&
        selectedPartIds.length <= 1 &&
        selectedObject &&
        (partsById.get(selectedPartId)?.zoneId ?? null) === activeZoneId && (
        <TransformControls
          object={selectedObject}
          mode={
            isPartHosted(partsById.get(selectedPartId))
              ? 'translate'
              : gizmoMode
          }
          size={0.75}
          translationSnap={
            !enablePartSnap && snapMm > 0 ? snapMm * MM_TO_M : null
          }
          rotationSnap={THREE.MathUtils.degToRad(5)}
          onMouseDown={() => {
            setGizmoDragging(true);
            setActiveSnapGuides([]);
            commitHistorySnapshot();
          }}
          onMouseUp={() => {
            setGizmoDragging(false);
            setActiveSnapGuides([]);
          }}
          onObjectChange={() => {
            if (!selectedPartId || !selectedObject) return;
            const p = selectedObject.position;
            const r = selectedObject.rotation;
            const curPart = partsById.get(selectedPartId);
            const rawPosMm: Vec3 = [
              p.x * M_TO_MM,
              p.y * M_TO_MM,
              p.z * M_TO_MM,
            ];

            if (isPartHosted(curPart)) {
              updatePart(selectedPartId, { position: rawPosMm }, false, false);
              const clamped = useDesignStore
                .getState()
                .project.parts.find((x) => x.id === selectedPartId);
              if (clamped) {
                selectedObject.position.set(
                  clamped.position[0] * MM_TO_M,
                  clamped.position[1] * MM_TO_M,
                  clamped.position[2] * MM_TO_M
                );
              }
              return;
            }

            let finalPosMm: Vec3 = [
              snapValue(rawPosMm[0]),
              snapValue(rawPosMm[1]),
              snapValue(rawPosMm[2]),
            ];

            if (gizmoMode === 'translate' && curPart) {
              const connectedIds = getConnectedAssemblyPartIds(
                selectedPartId,
                project.hinges,
                project.fasteners
              );
              const snapped = snapPartPositionMm(
                curPart,
                rawPosMm,
                project.parts,
                {
                  gridSnapMm: snapMm,
                  enablePartSnap,
                  excludePartIds: connectedIds,
                  van: project.van,
                }
              );
              finalPosMm = snapped.positionMm;
              setActiveSnapGuides(snapped.guides);

              if (curPart.type === 'overhead-bag') {
                const zH = getZoneHeightForPart(curPart, project);
                finalPosMm[1] =
                  Math.round((zH - curPart.size[1] / 2) * 10) / 10;
              } else if (curPart.type === 'bathroom') {
                finalPosMm[1] = Math.round((curPart.size[1] / 2) * 10) / 10;
              }

              // Apply snapped coordinates back to the live Three.js object so gizmo feels magnetic
              selectedObject.position.set(
                finalPosMm[0] * MM_TO_M,
                finalPosMm[1] * MM_TO_M,
                finalPosMm[2] * MM_TO_M
              );
            }

            updatePart(
              selectedPartId,
              {
                position: finalPosMm,
                rotation: [
                  Math.round(radToDeg(r.x)),
                  Math.round(radToDeg(r.y)),
                  Math.round(radToDeg(r.z)),
                ],
              },
              false
            );
          }}
        />
      )}

      {/* Invisible anchor group for multi-select collective translation gizmo */}
      <group ref={setMultiGizmoObj} />

      {/* Design-mode Multi-Select Transform Gizmo (collective translation for 2+ selected parts) */}
      {mode === 'design' &&
        activeTool === 'select' &&
        !endCapDragging &&
        multiActiveSelectedParts.length > 1 &&
        multiSelectionCentroidMm &&
        multiGizmoObj && (
          <TransformControls
            object={multiGizmoObj}
            mode="translate"
            size={0.85}
            translationSnap={snapMm > 0 ? snapMm * MM_TO_M : null}
            onMouseDown={() => {
              setGizmoDragging(true);
              setActiveSnapGuides([]);
              commitHistorySnapshot();
              const pos = multiGizmoObj.position;
              multiDragStateRef.current = {
                originMm: [pos.x * M_TO_MM, pos.y * M_TO_MM, pos.z * M_TO_MM],
                lastAppliedDeltaMm: [0, 0, 0],
              };
            }}
            onMouseUp={() => {
              setGizmoDragging(false);
              setActiveSnapGuides([]);
              multiDragStateRef.current = null;
            }}
            onObjectChange={() => {
              const drag = multiDragStateRef.current;
              if (!drag || !multiGizmoObj) return;
              const p = multiGizmoObj.position;
              const rawDelta: Vec3 = [
                p.x * M_TO_MM - drag.originMm[0],
                p.y * M_TO_MM - drag.originMm[1],
                p.z * M_TO_MM - drag.originMm[2],
              ];
              const snappedDelta: Vec3 = [
                snapValue(rawDelta[0]),
                snapValue(rawDelta[1]),
                snapValue(rawDelta[2]),
              ];

              multiGizmoObj.position.set(
                (drag.originMm[0] + snappedDelta[0]) * MM_TO_M,
                (drag.originMm[1] + snappedDelta[1]) * MM_TO_M,
                (drag.originMm[2] + snappedDelta[2]) * MM_TO_M
              );

              const stepDelta: Vec3 = [
                Math.round((snappedDelta[0] - drag.lastAppliedDeltaMm[0]) * 10) /
                  10,
                Math.round((snappedDelta[1] - drag.lastAppliedDeltaMm[1]) * 10) /
                  10,
                Math.round((snappedDelta[2] - drag.lastAppliedDeltaMm[2]) * 10) /
                  10,
              ];

              if (
                Math.abs(stepDelta[0]) > 1e-6 ||
                Math.abs(stepDelta[1]) > 1e-6 ||
                Math.abs(stepDelta[2]) > 1e-6
              ) {
                batchMoveParts(multiActiveSelectedIds, stepDelta, false);
                drag.lastAppliedDeltaMm = snappedDelta;
              }
            }}
          />
        )}

      {/* Visual snap guide lines while dragging in Design Mode */}
      {gizmoDragging &&
        activeSnapGuides.map((g, idx) => {
          const c = g.guideCenterMm;
          const halfSpan = (g.guideSpanMm / 2) * MM_TO_M;
          const cx = c[0] * MM_TO_M;
          const cy = c[1] * MM_TO_M;
          const cz = c[2] * MM_TO_M;
          const line1: [[number, number, number], [number, number, number]] =
            g.axis === 0
              ? [
                  [cx, cy - halfSpan, cz],
                  [cx, cy + halfSpan, cz],
                ]
              : g.axis === 1
              ? [
                  [cx - halfSpan, cy, cz],
                  [cx + halfSpan, cy, cz],
                ]
              : [
                  [cx - halfSpan, cy, cz],
                  [cx + halfSpan, cy, cz],
                ];
          const line2: [[number, number, number], [number, number, number]] =
            g.axis === 0
              ? [
                  [cx, cy, cz - halfSpan],
                  [cx, cy, cz + halfSpan],
                ]
              : g.axis === 1
              ? [
                  [cx, cy, cz - halfSpan],
                  [cx, cy, cz + halfSpan],
                ]
              : [
                  [cx, cy - halfSpan, cz],
                  [cx, cy + halfSpan, cz],
                ];

          return (
            <group key={`${g.axis}-${idx}`}>
              <Line
                points={line1}
                color="#34d399"
                lineWidth={2}
                dashed
                dashSize={0.04}
                gapSize={0.02}
              />
              <Line
                points={line2}
                color="#34d399"
                lineWidth={2}
                dashed
                dashSize={0.04}
                gapSize={0.02}
              />
            </group>
          );
        })}

      {/* 90° Hinges (only in active workspace) */}
      {showHinges &&
        project.hinges.map((hinge) => {
          const partA = partsById.get(hinge.partAId);
          const partB = partsById.get(hinge.partBId);
          if (
            !partA ||
            !partB ||
            !isPartVisibleInScene(partA, zonesById) ||
            !isPartVisibleInScene(partB, zonesById) ||
            (partA.zoneId ?? null) !== activeZoneId
          ) {
            return null;
          }

          if (mode === 'assembly' && solvedAssembly) {
            const hp = solvedAssembly.hingePoses.get(hinge.id);
            if (!hp) return null;
            return (
              <HingeVisual
                key={hinge.id}
                hinge={hinge}
                pivotWorldMm={hp.pivotWorldMm}
                axisWorld={hp.axisWorld}
                endPointsWorldMm={hp.endPointsWorldMm}
                currentAngle={hp.currentAngle}
                isSelected={selectedHingeId === hinge.id}
                isLocked={hp.isLocked}
                mode={mode}
                onSelect={selectHinge}
              />
            );
          }

          const pivotMm = getHingeDesignPivotMm(hinge, partsById);
          const axisVec = getHingeDesignAxis(hinge, partsById);
          const endPointsMm = getHinge180EndPointsDesignMm(hinge, partsById);
          const oh = kinematicGraph.orientedHingesById.get(hinge.id);
          return (
            <HingeVisual
              key={hinge.id}
              hinge={hinge}
              pivotWorldMm={pivotMm}
              axisWorld={axisVec}
              endPointsWorldMm={endPointsMm}
              currentAngle={hinge.designAngle}
              isSelected={selectedHingeId === hinge.id}
              isLocked={Boolean(oh?.isLocked)}
              mode={mode}
              onSelect={selectHinge}
            />
          );
        })}

      {/* Aluminum Profile Cross-Section Pivots (only in active workspace) */}
      {showHinges &&
        (project.profilePivots ?? []).map((pivot) => {
          const part = partsById.get(pivot.partId);
          if (
            !part ||
            !isPartVisibleInScene(part, zonesById) ||
            (part.zoneId ?? null) !== activeZoneId
          ) {
            return null;
          }

          if (mode === 'assembly' && solvedAssembly) {
            const pp = solvedAssembly.profilePivotPoses.get(pivot.id);
            if (!pp) return null;
            return (
              <ProfilePivotVisual
                key={pivot.id}
                pivot={pivot}
                pivotWorldMm={pp.pivotWorldMm}
                axisWorld={pp.axisWorld}
                startWorldMm={pp.startWorldMm}
                endWorldMm={pp.endWorldMm}
                lengthMm={pp.lengthMm}
                currentAngle={pp.currentAngle}
                isSelected={selectedProfilePivotId === pivot.id}
                isLocked={pp.isLocked}
                mode={mode}
                onSelect={selectProfilePivot}
              />
            );
          }

          const pose = getProfilePivotWorldPoseMm(pivot, part);
          const gid = kinematicGraph.partToGroupId.get(part.id);
          const group = gid ? kinematicGraph.groupsById.get(gid) : undefined;
          return (
            <ProfilePivotVisual
              key={pivot.id}
              pivot={pivot}
              pivotWorldMm={pose.pivotWorldMm}
              axisWorld={pose.axisWorld}
              startWorldMm={pose.startWorldMm}
              endWorldMm={pose.endWorldMm}
              lengthMm={pose.lengthMm}
              currentAngle={pivot.designAngle}
              isSelected={selectedProfilePivotId === pivot.id}
              isLocked={Boolean(group?.isFixedToVan)}
              mode={mode}
              onSelect={selectProfilePivot}
            />
          );
        })}

      {/* 3D Ruler shortest-distance visualization */}
      {mode === 'design' && measureResult && (
        <group>
          <mesh
            position={[
              measureResult.pointAMm[0] * MM_TO_M,
              measureResult.pointAMm[1] * MM_TO_M,
              measureResult.pointAMm[2] * MM_TO_M,
            ]}
            raycast={() => null}
          >
            <sphereGeometry args={[0.02, 16, 16]} />
            <meshBasicMaterial color="#e879f9" />
          </mesh>
          <mesh
            position={[
              measureResult.pointBMm[0] * MM_TO_M,
              measureResult.pointBMm[1] * MM_TO_M,
              measureResult.pointBMm[2] * MM_TO_M,
            ]}
            raycast={() => null}
          >
            <sphereGeometry args={[0.02, 16, 16]} />
            <meshBasicMaterial color="#e879f9" />
          </mesh>
          <Line
            points={[
              [
                measureResult.pointAMm[0] * MM_TO_M,
                measureResult.pointAMm[1] * MM_TO_M,
                measureResult.pointAMm[2] * MM_TO_M,
              ],
              [
                measureResult.pointBMm[0] * MM_TO_M,
                measureResult.pointBMm[1] * MM_TO_M,
                measureResult.pointBMm[2] * MM_TO_M,
              ],
            ]}
            color="#e879f9"
            lineWidth={2.5}
          />
          <Html
            position={[
              ((measureResult.pointAMm[0] + measureResult.pointBMm[0]) / 2) *
                MM_TO_M,
              ((measureResult.pointAMm[1] + measureResult.pointBMm[1]) / 2) *
                MM_TO_M +
                0.06,
              ((measureResult.pointAMm[2] + measureResult.pointBMm[2]) / 2) *
                MM_TO_M,
            ]}
            center
            style={{ pointerEvents: 'none' }}
          >
            <div className="px-2.5 py-1 rounded-md bg-fuchsia-950/95 border border-fuchsia-400 text-fuchsia-100 text-[11px] font-mono whitespace-nowrap shadow-xl">
              📏 {measureResult.distanceMm} mm
              {measureResult.isTouchingOrOverlapping ? ' (接触/重叠)' : ''}
            </div>
          </Html>
        </group>
      )}

      {/* Fastener Annotations (pure annotation, no 3D solids) */}
      <FastenerBadges
        fasteners={project.fasteners}
        partPositionsMm={partPositionsMm}
        selectedPartId={selectedPartId}
        visible={showFasteners}
      />

      {/* Cross-section end-cap length handles for selected aluminum profile (active workspace, single-select only) */}
      {mode === 'design' &&
        activeTool === 'select' &&
        selectedPartId &&
        selectedPartIds.length <= 1 &&
        partsById.get(selectedPartId)?.type === 'profile' &&
        (partsById.get(selectedPartId)?.zoneId ?? null) === activeZoneId && (
          <ProfileEndHandles
            part={partsById.get(selectedPartId)!}
            onDraggingChange={setEndCapDragging}
          />
        )}

      {/* Length + short-leg / long-leg drag handles for selected angle aluminum (active workspace, single-select only) */}
      {mode === 'design' &&
        activeTool === 'select' &&
        selectedPartId &&
        selectedPartIds.length <= 1 &&
        partsById.get(selectedPartId)?.type === 'angle-aluminum' &&
        (partsById.get(selectedPartId)?.zoneId ?? null) === activeZoneId && (
          <AngleAluminumHandles
            part={partsById.get(selectedPartId)!}
            onDraggingChange={setEndCapDragging}
          />
        )}

      {/* Face push/pull dimension handles for panel, cushion, bathroom (4 sides), overhead-bag (5 sides, top locked) */}
      {mode === 'design' &&
        activeTool === 'select' &&
        selectedPartId &&
        selectedPartIds.length <= 1 &&
        (partsById.get(selectedPartId)?.zoneId ?? null) === activeZoneId &&
        (() => {
          const sp = partsById.get(selectedPartId);
          if (
            !sp ||
            (sp.type !== 'panel' &&
              sp.type !== 'cushion' &&
              sp.type !== 'bathroom' &&
              sp.type !== 'overhead-bag')
          ) {
            return null;
          }
          const lockedFaces =
            sp.type === 'bathroom'
              ? ['+y', '-y']
              : sp.type === 'overhead-bag'
              ? ['+y']
              : [];
          return (
            <PanelFaceHandles
              part={sp}
              onDraggingChange={setEndCapDragging}
              lockedFaces={lockedFaces}
            />
          );
        })()}

      {/* Interactive 2-click Aluminum Profile Drawing Tool */}
      <ProfileDrawTool />

      {/* Interactive Edge-to-Edge Parallel Measure Tool */}
      <EdgeMeasureTool />

      {/* Annotate Mode Layer (strictly isolated to annotate mode) */}
      {mode === 'annotate' && (
        <AnnotationLayer
          partsById={partsById}
          van={project.van}
          isCapturing={isCapturing}
          onDraggingChange={setAnnotationDragging}
        />
      )}

      {/* Orientation Gizmo (hidden during screenshot) */}
      {!isCapturing && (
        <GizmoHelper alignment="bottom-right" margin={[72, 72]}>
          <GizmoViewport
            axisColors={['#f43f5e', '#22c55e', '#38bdf8']}
            labelColor="#f8fafc"
          />
        </GizmoHelper>
      )}
    </>
  );
};

export const Viewport3D: React.FC = () => {
  const selectPart = useDesignStore((s) => s.selectPart);
  const selectAnnotation = useDesignStore((s) => s.selectAnnotation);

  return (
    <div className="relative w-full h-full">
      <Canvas
        shadows
        dpr={[1, 2]}
        gl={{ preserveDrawingBuffer: true, antialias: true }}
        camera={{ position: [2.4, 2.0, 2.7], fov: 42, near: 0.05, far: 50 }}
        onPointerMissed={() => {
          const st = useDesignStore.getState();
          if (st.mode === 'annotate') {
            if (st.annotateTool === 'select') selectAnnotation(null);
          } else {
            selectPart(null);
          }
        }}
      >
        <SceneContent />
      </Canvas>
    </div>
  );
};

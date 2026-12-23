import React, { useMemo } from 'react';
import { ThreeEvent } from '@react-three/fiber';
import {
  DEFAULT_ACCESSORY_ZONE_FLOOR_COLOR,
  MM_TO_M,
} from '../../types/design';
import { useDesignStore } from '../../store/useDesignStore';
import {
  computeAccessoryZoneLayouts,
  getAccessoryZoneSpacingMm,
} from '../../engine/accessoryZones';
import { FloorLabelMesh } from './FloorLabelMesh';

export const AccessoryZoneBoxes: React.FC = () => {
  const project = useDesignStore((s) => s.project);
  const mode = useDesignStore((s) => s.mode);
  const annotateTool = useDesignStore((s) => s.annotateTool);
  const activeZoneId = useDesignStore((s) => s.activeZoneId);
  const setActiveZone = useDesignStore((s) => s.setActiveZone);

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

  const zones = project.accessoryZones ?? [];
  const spacingMm = getAccessoryZoneSpacingMm(project);
  const disableFloorRaycast = mode === 'annotate' && annotateTool === 'add-text';

  const layouts = useMemo(
    () => computeAccessoryZoneLayouts(project.van, zones, spacingMm),
    [project.van, zones, spacingMm]
  );

  if (zones.length === 0) return null;

  return (
    <group>
      {zones.map((zone) => {
        if (!zone.visible) return null;
        const layout = layouts.get(zone.id);
        if (!layout) return null;

        const w = zone.width * MM_TO_M;
        const l = zone.length * MM_TO_M;
        const cx = layout.centerX * MM_TO_M;
        const isActive = activeZoneId === zone.id;
        const floorColor = zone.floorColor || DEFAULT_ACCESSORY_ZONE_FLOOR_COLOR;
        const labelWidthM = Math.max(1.0, Math.min(w * 0.95, 1.8));

        return (
          <group key={zone.id} position={[cx, 0, 0]}>
            {/* Semi-transparent floor area (no wireframe box) */}
            <mesh
              position={[0, 0.002, 0]}
              rotation={[-Math.PI / 2, 0, 0]}
              raycast={disableFloorRaycast ? () => null : undefined}
              onClick={handleFloorClick}
              onDoubleClick={(e) => {
                e.stopPropagation();
                setActiveZone(zone.id);
              }}
            >
              <planeGeometry args={[w, l]} />
              <meshBasicMaterial
                color={floorColor}
                transparent
                opacity={isActive ? 0.2 : 0.07}
                depthWrite={false}
              />
            </mesh>

            {/* Zone name printed flat on the front floor */}
            <FloorLabelMesh
              text={zone.name}
              subtext={`${zone.length} × ${zone.width} × ${zone.height} mm`}
              color={floorColor}
              position={[0, 0.004, -l / 2 - 0.18]}
              widthM={labelWidthM}
              opacity={isActive ? 0.95 : 0.32}
              onClick={disableFloorRaycast ? undefined : handleFloorClick}
              onDoubleClick={
                disableFloorRaycast ? undefined : () => setActiveZone(zone.id)
              }
            />
          </group>
        );
      })}
    </group>
  );
};

import * as THREE from 'three';
import {
  AccessoryZone,
  computeSeatBoundingSizeMm,
  DEFAULT_ACCESSORY_ZONE_SPACING_MM,
  Part,
  PartLink,
  ProjectData,
  VanBounds,
  Vec3,
} from '../types/design';
import {
  clamp,
  computeCabinetDoorBetweenPanels,
  computeCabinetDoorOnPanel,
  computeDrawerBetweenPanels,
  computeEmbeddedSlideRailPose,
  computeMountedSinkPose,
  computeMountedSocket86OnVanWall,
  computeMountedSocket86Pose,
  getPartDesignMatrixMm,
} from './kinematics';

export interface AccessoryZoneLayout {
  zone: AccessoryZone;
  index: number;
  centerX: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export function getAccessoryZoneSpacingMm(project: ProjectData): number {
  const raw = project.accessoryZoneSpacingMm;
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0) {
    return raw;
  }
  return DEFAULT_ACCESSORY_ZONE_SPACING_MM;
}

export function computeAccessoryZoneLayouts(
  van: VanBounds,
  zones: AccessoryZone[] = [],
  spacingMm: number = DEFAULT_ACCESSORY_ZONE_SPACING_MM
): Map<string, AccessoryZoneLayout> {
  const map = new Map<string, AccessoryZoneLayout>();
  const spacing = Math.max(0, spacingMm);
  let cursorX = van.width / 2;

  zones.forEach((zone, index) => {
    const w = Math.max(200, zone.width);
    const h = Math.max(200, zone.height);
    const l = Math.max(200, zone.length);
    const minX = cursorX + spacing;
    const centerX = minX + w / 2;
    const maxX = minX + w;
    map.set(zone.id, {
      zone,
      index,
      centerX,
      minX,
      maxX,
      minY: 0,
      maxY: h,
      minZ: -l / 2,
      maxZ: l / 2,
    });
    cursorX = maxX;
  });

  return map;
}

export function isPartVisibleInScene(
  part: Part,
  zonesById: Map<string, AccessoryZone>
): boolean {
  if (!part.visible) return false;
  if (!part.zoneId) return true;
  const zone = zonesById.get(part.zoneId);
  return zone ? zone.visible : true;
}

export function buildLinkedPartMap(
  partLinks?: PartLink[]
): Map<string, string> {
  const map = new Map<string, string>();
  if (!partLinks) return map;
  for (const link of partLinks) {
    map.set(link.vanPartId, link.accessoryPartId);
    map.set(link.accessoryPartId, link.vanPartId);
  }
  return map;
}

function approxEq(a: number | undefined, b: number | undefined, tol = 0.5): boolean {
  const na = a ?? 0;
  const nb = b ?? 0;
  return Math.abs(na - nb) <= tol;
}

function sortedUnique(arr?: string[]): string[] {
  if (!arr || arr.length === 0) return [];
  return Array.from(new Set(arr)).sort();
}

export function comparePartKeyAttributes(
  a: Part,
  b: Part
): { equal: boolean; diffs: string[] } {
  const diffs: string[] = [];

  if (a.type !== b.type) {
    diffs.push('构件类型');
    return { equal: false, diffs };
  }

  if (a.name.trim() !== b.name.trim()) {
    diffs.push('名称');
  }

  if (a.color.trim().toLowerCase() !== b.color.trim().toLowerCase()) {
    diffs.push('颜色');
  }

  switch (a.type) {
    case 'profile': {
      const secA = a.profileSection ?? '3030';
      const secB = b.profileSection ?? '3030';
      if (secA !== secB) diffs.push('型材截面');
      if (!approxEq(a.size[0], b.size[0])) diffs.push('长度');
      const facesA = sortedUnique(a.profileSealedFaces);
      const facesB = sortedUnique(b.profileSealedFaces);
      if (
        facesA.length !== facesB.length ||
        facesA.some((f, idx) => f !== facesB[idx])
      ) {
        diffs.push('封槽面');
      }
      break;
    }
    case 'angle-aluminum': {
      if (!approxEq(a.size[0], b.size[0])) diffs.push('长度');
      const ca = a.angleAluminumConfig;
      const cb = b.angleAluminumConfig;
      if (
        !approxEq(ca?.shortLeg ?? a.size[1], cb?.shortLeg ?? b.size[1]) ||
        !approxEq(ca?.longLeg ?? a.size[2], cb?.longLeg ?? b.size[2])
      ) {
        diffs.push('角铝边长');
      }
      if (!approxEq(ca?.thickness ?? 2, cb?.thickness ?? 2, 0.05)) {
        diffs.push('厚度');
      }
      break;
    }
    case 'seat-single':
    case 'seat-double': {
      const sa = a.seatConfig;
      const sb = b.seatConfig;
      if (sa && sb) {
        if (
          !approxEq(sa.seatWidth, sb.seatWidth) ||
          !approxEq(sa.seatHeight, sb.seatHeight) ||
          !approxEq(sa.seatDepth, sb.seatDepth) ||
          !approxEq(sa.backrestHeight, sb.backrestHeight)
        ) {
          diffs.push('座椅尺寸');
        }
        if (Boolean(sa.foldedFlat) !== Boolean(sb.foldedFlat)) {
          diffs.push('趴平状态');
        }
      } else if (
        !approxEq(a.size[0], b.size[0]) ||
        !approxEq(a.size[1], b.size[1]) ||
        !approxEq(a.size[2], b.size[2])
      ) {
        diffs.push('尺寸');
      }
      break;
    }
    case 'bathroom': {
      if (
        !approxEq(a.size[0], b.size[0]) ||
        !approxEq(a.size[1], b.size[1]) ||
        !approxEq(a.size[2], b.size[2])
      ) {
        diffs.push('尺寸');
      }
      const ca = a.bathroomConfig?.curtainState ?? 'expanded';
      const cb = b.bathroomConfig?.curtainState ?? 'expanded';
      if (ca !== cb) diffs.push('浴帘状态');
      break;
    }
    case 'slide-rail': {
      const ra = a.slideRailConfig;
      const rb = b.slideRailConfig;
      if (ra && rb) {
        if (!approxEq(ra.length, rb.length) || !approxEq(ra.width, rb.width)) {
          diffs.push('滑轨规格');
        }
      }
      break;
    }
    case 'drawer': {
      const da = a.drawerConfig;
      const db = b.drawerConfig;
      if (da && db) {
        if (Boolean(da.hasWalls) !== Boolean(db.hasWalls)) {
          diffs.push('抽屉样式');
        }
        if (
          !approxEq(da.height, db.height) ||
          !approxEq(da.depth, db.depth) ||
          !approxEq(da.pullTravel, db.pullTravel)
        ) {
          diffs.push('抽屉尺寸');
        }
      }
      break;
    }
    case 'cabinet-door': {
      const ca = a.cabinetDoorConfig;
      const cb = b.cabinetDoorConfig;
      if (ca && cb) {
        if (ca.hingeSide !== cb.hingeSide) diffs.push('铰链方向');
        if (
          !approxEq(ca.height, cb.height) ||
          !approxEq(ca.thickness, cb.thickness) ||
          (ca.width !== undefined &&
            cb.width !== undefined &&
            !approxEq(ca.width, cb.width))
        ) {
          diffs.push('柜门尺寸');
        }
        if (!approxEq(ca.maxOpenAngle, cb.maxOpenAngle)) {
          diffs.push('最大开角');
        }
      }
      break;
    }
    case 'socket-86': {
      const sa = a.socket86Config;
      const sb = b.socket86Config;
      if (sa && sb) {
        if (
          (sa.gbCount ?? 2) !== (sb.gbCount ?? 2) ||
          (sa.dcCount ?? 1) !== (sb.dcCount ?? 1) ||
          Boolean(sa.flipped) !== Boolean(sb.flipped)
        ) {
          diffs.push('插座配置');
        }
      }
      break;
    }
    case 'sink': {
      const sa = a.sinkConfig;
      const sb = b.sinkConfig;
      if (sa && sb) {
        if (
          !approxEq(sa.outerWidth, sb.outerWidth) ||
          !approxEq(sa.outerLength, sb.outerLength) ||
          !approxEq(sa.cutoutWidth, sb.cutoutWidth) ||
          !approxEq(sa.cutoutLength, sb.cutoutLength) ||
          !approxEq(sa.height, sb.height)
        ) {
          diffs.push('水槽尺寸');
        }
        if (
          sa.faucetSide !== sb.faucetSide ||
          Boolean(sa.showFaucet) !== Boolean(sb.showFaucet)
        ) {
          diffs.push('龙头配置');
        }
      }
      break;
    }
    default: {
      if (
        !approxEq(a.size[0], b.size[0]) ||
        !approxEq(a.size[1], b.size[1]) ||
        !approxEq(a.size[2], b.size[2])
      ) {
        diffs.push('尺寸');
      }
      break;
    }
  }

  return { equal: diffs.length === 0, diffs };
}

export function getZoneHeightForPart(part: Part, project: ProjectData): number {
  if (!part.zoneId) return project.van.height;
  const zone = (project.accessoryZones ?? []).find((z) => z.id === part.zoneId);
  return zone ? zone.height : project.van.height;
}

/**
 * Propagates all key attributes (name, color, size, structural config) from `source`
 * to its linked `partner` inside `draft`, while preserving `partner`'s position,
 * rotation, visibility, groupId, zoneId, and host panel bindings.
 */
export function syncKeyAttributesToLinkedPartner(
  draft: ProjectData,
  sourceId: string
): void {
  const links = draft.partLinks;
  if (!links || links.length === 0) return;

  const link = links.find(
    (l) => l.vanPartId === sourceId || l.accessoryPartId === sourceId
  );
  if (!link) return;

  const partnerId =
    link.vanPartId === sourceId ? link.accessoryPartId : link.vanPartId;
  const source = draft.parts.find((p) => p.id === sourceId);
  const partner = draft.parts.find((p) => p.id === partnerId);
  if (!source || !partner || source.type !== partner.type) return;

  partner.name = source.name;
  partner.color = source.color;

  switch (source.type) {
    case 'profile': {
      partner.profileSection = source.profileSection;
      partner.profileSealedFaces = source.profileSealedFaces
        ? [...source.profileSealedFaces]
        : undefined;
      partner.size = [...source.size] as Vec3;
      break;
    }
    case 'angle-aluminum': {
      partner.angleAluminumConfig = source.angleAluminumConfig
        ? { ...source.angleAluminumConfig }
        : undefined;
      partner.size = [...source.size] as Vec3;
      break;
    }
    case 'seat-single':
    case 'seat-double': {
      if (source.seatConfig) {
        const oldSize = [...partner.size] as Vec3;
        const nextCfg = { ...source.seatConfig };
        const newSize = computeSeatBoundingSizeMm(nextCfg);
        const localShift = new THREE.Vector3(
          0,
          (newSize[1] - oldSize[1]) / 2,
          (newSize[2] - oldSize[2]) / 2
        );
        const rotMat = new THREE.Matrix4().extractRotation(
          getPartDesignMatrixMm(partner)
        );
        const worldShift = localShift.applyMatrix4(rotMat);
        partner.seatConfig = nextCfg;
        partner.size = newSize;
        partner.position = [
          Math.round((partner.position[0] + worldShift.x) * 10) / 10,
          Math.round((partner.position[1] + worldShift.y) * 10) / 10,
          Math.round((partner.position[2] + worldShift.z) * 10) / 10,
        ];
      }
      break;
    }
    case 'bathroom': {
      partner.bathroomConfig = source.bathroomConfig
        ? { ...source.bathroomConfig }
        : undefined;
      partner.size = [...source.size] as Vec3;
      partner.position = [
        partner.position[0],
        Math.round((partner.size[1] / 2) * 10) / 10,
        partner.position[2],
      ];
      break;
    }
    case 'overhead-bag': {
      const zoneH = getZoneHeightForPart(partner, draft);
      partner.size = [...source.size] as Vec3;
      partner.position = [
        partner.position[0],
        Math.round((zoneH - partner.size[1] / 2) * 10) / 10,
        partner.position[2],
      ];
      break;
    }
    case 'slide-rail': {
      if (source.slideRailConfig && partner.slideRailConfig) {
        const nextCfg = {
          ...partner.slideRailConfig,
          length: source.slideRailConfig.length,
          width: source.slideRailConfig.width,
        };
        const host = draft.parts.find((p) => p.id === nextCfg.hostPanelId);
        if (host) {
          const solved = computeEmbeddedSlideRailPose(host, nextCfg);
          partner.slideRailConfig = solved.config;
          partner.position = solved.position;
          partner.rotation = solved.rotation;
          partner.size = solved.size;
        } else {
          partner.slideRailConfig = nextCfg;
          partner.size = [...source.size] as Vec3;
        }
      }
      break;
    }
    case 'drawer': {
      if (source.drawerConfig && partner.drawerConfig) {
        const nextCfg = {
          ...partner.drawerConfig,
          hasWalls: source.drawerConfig.hasWalls,
          height: source.drawerConfig.height,
          depth: source.drawerConfig.depth,
          pullTravel: source.drawerConfig.pullTravel,
        };
        const panelA = draft.parts.find((p) => p.id === nextCfg.panelAId);
        const panelB = draft.parts.find((p) => p.id === nextCfg.panelBId);
        if (panelA && panelB) {
          const solved = computeDrawerBetweenPanels(panelA, panelB, nextCfg);
          partner.drawerConfig = solved.config;
          partner.position = solved.position;
          partner.rotation = solved.rotation;
          partner.size = solved.size;
        } else {
          partner.drawerConfig = nextCfg;
          partner.size = [...source.size] as Vec3;
        }
      }
      break;
    }
    case 'cabinet-door': {
      if (source.cabinetDoorConfig && partner.cabinetDoorConfig) {
        const nextCfg = {
          ...partner.cabinetDoorConfig,
          hingeSide: source.cabinetDoorConfig.hingeSide,
          width: source.cabinetDoorConfig.width,
          height: source.cabinetDoorConfig.height,
          thickness: source.cabinetDoorConfig.thickness,
          maxOpenAngle: source.cabinetDoorConfig.maxOpenAngle,
        };
        if (nextCfg.mountMode === 'panel') {
          const host = draft.parts.find((p) => p.id === nextCfg.panelAId);
          if (host) {
            const solved = computeCabinetDoorOnPanel(host, nextCfg);
            partner.cabinetDoorConfig = solved.config;
            partner.position = solved.position;
            partner.rotation = solved.rotation;
            partner.size = solved.size;
          } else {
            partner.cabinetDoorConfig = nextCfg;
            partner.size = [...source.size] as Vec3;
          }
        } else {
          const panelA = draft.parts.find((p) => p.id === nextCfg.panelAId);
          const panelB = draft.parts.find((p) => p.id === nextCfg.panelBId);
          if (panelA && panelB) {
            const solved = computeCabinetDoorBetweenPanels(panelA, panelB, nextCfg);
            partner.cabinetDoorConfig = solved.config;
            partner.position = solved.position;
            partner.rotation = solved.rotation;
            partner.size = solved.size;
          } else {
            partner.cabinetDoorConfig = nextCfg;
            partner.size = [...source.size] as Vec3;
          }
        }
      }
      break;
    }
    case 'socket-86': {
      if (source.socket86Config && partner.socket86Config) {
        const nextCfg = {
          ...partner.socket86Config,
          gbCount: source.socket86Config.gbCount,
          dcCount: source.socket86Config.dcCount,
          flipped: source.socket86Config.flipped,
        };
        if (
          nextCfg.hostKind === 'van-left' ||
          nextCfg.hostKind === 'van-right'
        ) {
          const solved = computeMountedSocket86OnVanWall(draft.van, nextCfg);
          partner.socket86Config = solved.config;
          partner.position = solved.position;
          partner.rotation = solved.rotation;
          partner.size = solved.size;
        } else {
          const host = draft.parts.find((p) => p.id === nextCfg.hostPanelId);
          if (host) {
            const solved = computeMountedSocket86Pose(host, nextCfg);
            partner.socket86Config = solved.config;
            partner.position = solved.position;
            partner.rotation = solved.rotation;
            partner.size = solved.size;
          } else {
            partner.socket86Config = nextCfg;
            partner.size = [...source.size] as Vec3;
          }
        }
      }
      break;
    }
    case 'sink': {
      if (source.sinkConfig && partner.sinkConfig) {
        const nextCfg = {
          ...partner.sinkConfig,
          outerWidth: source.sinkConfig.outerWidth,
          outerLength: source.sinkConfig.outerLength,
          cutoutWidth: source.sinkConfig.cutoutWidth,
          cutoutLength: source.sinkConfig.cutoutLength,
          height: source.sinkConfig.height,
          faucetSide: source.sinkConfig.faucetSide,
          showFaucet: source.sinkConfig.showFaucet,
        };
        const host = draft.parts.find((p) => p.id === nextCfg.hostPanelId);
        if (host) {
          const solved = computeMountedSinkPose(host, nextCfg);
          partner.sinkConfig = solved.config;
          partner.position = solved.position;
          partner.rotation = solved.rotation;
          partner.size = solved.size;
        } else {
          partner.sinkConfig = nextCfg;
          partner.size = [...source.size] as Vec3;
        }
      }
      break;
    }
    default: {
      partner.size = [...source.size] as Vec3;
      break;
    }
  }
}

export function buildAccessoryCloneFromVanPart(
  vanPart: Part,
  layout: AccessoryZoneLayout,
  newId: string
): Part {
  const clone: Part = JSON.parse(JSON.stringify(vanPart));
  clone.id = newId;
  clone.zoneId = layout.zone.id;
  clone.groupId = null;
  clone.visible = true;

  // Detach host panel references so host-dependent parts stand freely in the accessory zone
  if (clone.slideRailConfig) {
    clone.slideRailConfig.hostPanelId = '';
  }
  if (clone.drawerConfig) {
    clone.drawerConfig.panelAId = '';
    clone.drawerConfig.panelBId = '';
  }
  if (clone.cabinetDoorConfig) {
    clone.cabinetDoorConfig.panelAId = '';
    clone.cabinetDoorConfig.panelBId = '';
  }
  if (clone.socket86Config) {
    clone.socket86Config.hostKind = 'panel';
    clone.socket86Config.hostPanelId = '';
  }
  if (clone.sinkConfig) {
    clone.sinkConfig.hostPanelId = '';
  }

  const halfW = layout.zone.width / 2;
  const halfL = layout.zone.length / 2;
  const relX = clamp(
    vanPart.position[0],
    -Math.max(0, halfW - 40),
    Math.max(0, halfW - 40)
  );
  const relZ = clamp(
    vanPart.position[2],
    -Math.max(0, halfL - 40),
    Math.max(0, halfL - 40)
  );
  const minY = Math.min(layout.zone.height / 2, vanPart.size[1] / 2);
  const maxY = Math.max(minY, layout.zone.height - vanPart.size[1] / 2);
  let posY = clamp(vanPart.position[1], minY, maxY);
  if (clone.type === 'bathroom') {
    posY = clone.size[1] / 2;
  } else if (clone.type === 'overhead-bag') {
    posY = layout.zone.height - clone.size[1] / 2;
  }

  clone.position = [
    Math.round((layout.centerX + relX) * 10) / 10,
    Math.round(posY * 10) / 10,
    Math.round(relZ * 10) / 10,
  ];

  return clone;
}

export function buildVanCloneFromAccessoryPart(
  accessoryPart: Part,
  layout: AccessoryZoneLayout | undefined,
  van: VanBounds,
  newId: string
): Part {
  const clone: Part = JSON.parse(JSON.stringify(accessoryPart));
  clone.id = newId;
  clone.zoneId = null;
  clone.groupId = null;
  clone.visible = true;

  // Detach host panel references so host-dependent parts stand freely in the van cabin
  if (clone.slideRailConfig) {
    clone.slideRailConfig.hostPanelId = '';
  }
  if (clone.drawerConfig) {
    clone.drawerConfig.panelAId = '';
    clone.drawerConfig.panelBId = '';
  }
  if (clone.cabinetDoorConfig) {
    clone.cabinetDoorConfig.panelAId = '';
    clone.cabinetDoorConfig.panelBId = '';
  }
  if (clone.socket86Config) {
    clone.socket86Config.hostKind = 'panel';
    clone.socket86Config.hostPanelId = '';
  }
  if (clone.sinkConfig) {
    clone.sinkConfig.hostPanelId = '';
  }

  const halfW = van.width / 2;
  const halfL = van.length / 2;
  const srcRelX = layout ? accessoryPart.position[0] - layout.centerX : 0;
  const relX = clamp(
    srcRelX,
    -Math.max(0, halfW - 40),
    Math.max(0, halfW - 40)
  );
  const relZ = clamp(
    accessoryPart.position[2],
    -Math.max(0, halfL - 40),
    Math.max(0, halfL - 40)
  );
  const minY = Math.min(van.height / 2, accessoryPart.size[1] / 2);
  const maxY = Math.max(minY, van.height - accessoryPart.size[1] / 2);
  let posY = clamp(accessoryPart.position[1], minY, maxY);
  if (clone.type === 'bathroom') {
    posY = clone.size[1] / 2;
  } else if (clone.type === 'overhead-bag') {
    posY = van.height - clone.size[1] / 2;
  }

  clone.position = [
    Math.round(relX * 10) / 10,
    Math.round(posY * 10) / 10,
    Math.round(relZ * 10) / 10,
  ];

  return clone;
}

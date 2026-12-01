import { ProjectData } from '../types/design';

export const DEFAULT_VAN_BOUNDS = {
  visible: true,
  width: 1750,
  height: 1900,
  length: 3000,
};

export function createEmptyProject(name = '未命名房车设计'): ProjectData {
  return {
    schemaVersion: 1,
    name,
    van: { ...DEFAULT_VAN_BOUNDS },
    groups: [],
    parts: [],
    hinges: [],
    fasteners: [],
  };
}

/**
 * Built-in demo project:
 * - Left fixed aluminum bed base + 2-stage 90° folding bed extension & folding legs
 * - Right fixed storage cabinet
 * - Free-moving unfixed ottoman/stool with cushion
 */
export function createSampleProject(): ProjectData {
  const project: ProjectData = {
    schemaVersion: 1,
    name: '卡座折叠床与储物柜示例',
    van: { ...DEFAULT_VAN_BOUNDS },
    groups: [
      { id: 'grp-bed', name: '左侧卡座折叠床', collapsed: false },
      { id: 'grp-cab', name: '右侧储物柜', collapsed: false },
      { id: 'grp-stool', name: '过道活动储物凳', collapsed: false },
    ],
    parts: [
      // === 1. 左侧固定铝型材床架底座 (3030) ===
      {
        id: 'bed-front-beam',
        name: '床架前纵梁 (3030)',
        type: 'profile',
        profileSection: '3030',
        size: [1300, 30, 30],
        position: [-255, 385, -450],
        rotation: [0, 90, 0],
        color: '#cbd5e1',
        visible: true,
      },
      {
        id: 'bed-rear-beam',
        name: '床架靠墙纵梁 (3030)',
        type: 'profile',
        profileSection: '3030',
        size: [1300, 30, 30],
        position: [-825, 385, -450],
        rotation: [0, 90, 0],
        color: '#cbd5e1',
        visible: true,
      },
      {
        id: 'bed-cross-1',
        name: '床架后横梁 (3030)',
        type: 'profile',
        profileSection: '3030',
        size: [540, 30, 30],
        position: [-540, 385, -1085],
        rotation: [0, 0, 0],
        color: '#cbd5e1',
        visible: true,
      },
      {
        id: 'bed-cross-2',
        name: '床架前横梁 (3030)',
        type: 'profile',
        profileSection: '3030',
        size: [540, 30, 30],
        position: [-540, 385, 185],
        rotation: [0, 0, 0],
        color: '#cbd5e1',
        visible: true,
      },
      {
        id: 'bed-leg-fl',
        name: '床架立柱-前内',
        type: 'profile',
        profileSection: '3030',
        size: [370, 30, 30],
        position: [-255, 185, 185],
        rotation: [0, 0, 90],
        color: '#cbd5e1',
        visible: true,
      },
      {
        id: 'bed-leg-rl',
        name: '床架立柱-后内',
        type: 'profile',
        profileSection: '3030',
        size: [370, 30, 30],
        position: [-255, 185, -1085],
        rotation: [0, 0, 90],
        color: '#cbd5e1',
        visible: true,
      },
      {
        id: 'bed-leg-fr',
        name: '床架立柱-前墙',
        type: 'profile',
        profileSection: '3030',
        size: [370, 30, 30],
        position: [-825, 185, 185],
        rotation: [0, 0, 90],
        color: '#cbd5e1',
        visible: true,
      },
      {
        id: 'bed-leg-rr',
        name: '床架立柱-后墙',
        type: 'profile',
        profileSection: '3030',
        size: [370, 30, 30],
        position: [-825, 185, -1085],
        rotation: [0, 0, 90],
        color: '#cbd5e1',
        visible: true,
      },
      {
        id: 'bed-fixed-panel',
        name: '固定床板 (18mm)',
        type: 'panel',
        size: [600, 18, 1300],
        position: [-540, 409, -450],
        rotation: [0, 0, 0],
        color: '#d6a976',
        visible: true,
      },
      {
        id: 'bed-fixed-cushion',
        name: '固定床垫软垫',
        type: 'cushion',
        size: [590, 80, 1290],
        position: [-540, 458, -450],
        rotation: [0, 0, 0],
        color: '#475569',
        visible: true,
      },

      // === 2. 一级翻折扩展床架 (通过 90° 合页连接件铰接在床架前纵梁) ===
      {
        id: 'fold-arm-1',
        name: '翻折摆臂-后 (3030)',
        type: 'profile',
        profileSection: '3030',
        size: [500, 30, 30],
        position: [10, 385, -1050],
        rotation: [0, 0, 0],
        color: '#93c5fd',
        visible: true,
      },
      {
        id: 'fold-arm-2',
        name: '翻折摆臂-前 (3030)',
        type: 'profile',
        profileSection: '3030',
        size: [500, 30, 30],
        position: [10, 385, 150],
        rotation: [0, 0, 0],
        color: '#93c5fd',
        visible: true,
      },
      {
        id: 'fold-outer-beam',
        name: '翻折外纵梁 (3030)',
        type: 'profile',
        profileSection: '3030',
        size: [1230, 30, 30],
        position: [245, 385, -450],
        rotation: [0, 90, 0],
        color: '#93c5fd',
        visible: true,
      },
      {
        id: 'fold-panel',
        name: '翻折床板 (18mm)',
        type: 'panel',
        size: [485, 18, 1260],
        position: [12, 409, -450],
        rotation: [0, 0, 0],
        color: '#e2bc8e',
        visible: true,
      },
      {
        id: 'fold-cushion',
        name: '翻折软垫',
        type: 'cushion',
        size: [475, 80, 1250],
        position: [12, 458, -450],
        rotation: [0, 0, 0],
        color: '#64748b',
        visible: true,
      },

      // === 3. 二级折叠支撑腿 (铰接在翻折外纵梁) ===
      {
        id: 'fold-leg-1',
        name: '折叠支腿-后 (3030)',
        type: 'profile',
        profileSection: '3030',
        size: [370, 30, 30],
        position: [245, 185, -950],
        rotation: [0, 0, 90],
        color: '#6ee7b7',
        visible: true,
      },
      {
        id: 'fold-leg-2',
        name: '折叠支腿-前 (3030)',
        type: 'profile',
        profileSection: '3030',
        size: [370, 30, 30],
        position: [245, 185, 50],
        rotation: [0, 0, 90],
        color: '#6ee7b7',
        visible: true,
      },
      {
        id: 'fold-leg-bar',
        name: '折叠支腿连杆 (3030)',
        type: 'profile',
        profileSection: '3030',
        size: [1030, 30, 30],
        position: [245, 100, -450],
        rotation: [0, 90, 0],
        color: '#6ee7b7',
        visible: true,
      },

      // === 4. 右侧储物柜体 (板材拼装，固定到车体) ===
      {
        id: 'cab-bottom',
        name: '储物柜底板',
        type: 'panel',
        size: [400, 18, 1300],
        position: [655, 9, -450],
        rotation: [0, 0, 0],
        color: '#c99763',
        visible: true,
      },
      {
        id: 'cab-top',
        name: '储物柜台面板',
        type: 'panel',
        size: [410, 22, 1320],
        position: [650, 840, -450],
        rotation: [0, 0, 0],
        color: '#f1f5f9',
        visible: true,
      },
      {
        id: 'cab-back',
        name: '储物柜背板',
        type: 'panel',
        size: [18, 811, 1300],
        position: [846, 423.5, -450],
        rotation: [0, 0, 0],
        color: '#b88754',
        visible: true,
      },
      {
        id: 'cab-side-f',
        name: '储物柜前侧板',
        type: 'panel',
        size: [382, 811, 18],
        position: [646, 423.5, 191],
        rotation: [0, 0, 0],
        color: '#c99763',
        visible: true,
      },
      {
        id: 'cab-side-r',
        name: '储物柜后侧板',
        type: 'panel',
        size: [382, 811, 18],
        position: [646, 423.5, -1091],
        rotation: [0, 0, 0],
        color: '#c99763',
        visible: true,
      },
      {
        id: 'cab-shelf',
        name: '储物柜中层隔板',
        type: 'panel',
        size: [382, 18, 1264],
        position: [646, 430, -450],
        rotation: [0, 0, 0],
        color: '#d6a976',
        visible: true,
      },

      // === 5. 过道可移动储物凳 (未固定到车体，装配模式可自由拖动) ===
      {
        id: 'stool-body',
        name: '活动储物凳箱体',
        type: 'panel',
        size: [420, 320, 420],
        position: [120, 160, 780],
        rotation: [0, 0, 0],
        color: '#c99763',
        visible: true,
      },
      {
        id: 'stool-cushion',
        name: '活动凳软垫',
        type: 'cushion',
        size: [420, 70, 420],
        position: [120, 355, 780],
        rotation: [0, 0, 0],
        color: '#0f766e',
        visible: true,
      },
    ],
    hinges: [
      {
        id: 'hinge-bed-fold',
        name: '床架翻折合页 (90°)',
        partAId: 'bed-front-beam',
        partBId: 'fold-arm-1',
        rotatingPart: 'B',
        // bed-front-beam is at [-255, 385, -450], rot [0,90,0] => local +Z is world +X
        pivotLocalA: [0, 0, 15],
        axis: 'z',
        direction: 1,
        minAngle: 0,
        maxAngle: 90,
        designAngle: 0,
      },
      {
        id: 'hinge-leg-fold',
        name: '支腿折叠合页 (90°)',
        partAId: 'fold-outer-beam',
        partBId: 'fold-leg-1',
        rotatingPart: 'B',
        // fold-outer-beam is at [245, 385, -450], rot [0,90,0] => local -Y is world -Y
        pivotLocalA: [0, -15, 0],
        axis: 'z',
        direction: -1,
        minAngle: 0,
        maxAngle: 90,
        designAngle: 0,
      },
    ],
    fasteners: [
      // 固定床架底座 -> 车体
      { id: 'f-bed-van', kind: 'van', partAId: 'bed-front-beam', label: 'M8穿地板螺栓×4' },
      { id: 'f-bed-1', kind: 'link', partAId: 'bed-front-beam', partBId: 'bed-rear-beam', label: '3030内置连接件' },
      { id: 'f-bed-2', kind: 'link', partAId: 'bed-front-beam', partBId: 'bed-cross-1', label: '3030角码' },
      { id: 'f-bed-3', kind: 'link', partAId: 'bed-front-beam', partBId: 'bed-cross-2', label: '3030角码' },
      { id: 'f-bed-4', kind: 'link', partAId: 'bed-front-beam', partBId: 'bed-leg-fl', label: '3030角码' },
      { id: 'f-bed-5', kind: 'link', partAId: 'bed-front-beam', partBId: 'bed-leg-rl', label: '3030角码' },
      { id: 'f-bed-6', kind: 'link', partAId: 'bed-rear-beam', partBId: 'bed-leg-fr', label: '3030角码' },
      { id: 'f-bed-7', kind: 'link', partAId: 'bed-rear-beam', partBId: 'bed-leg-rr', label: '3030角码' },
      { id: 'f-bed-8', kind: 'link', partAId: 'bed-front-beam', partBId: 'bed-fixed-panel', label: 'M6沉头螺丝×6' },
      { id: 'f-bed-9', kind: 'link', partAId: 'bed-fixed-panel', partBId: 'bed-fixed-cushion', label: '魔术贴固定' },

      // 一级翻折床架内部刚性固定
      { id: 'f-fold-1', kind: 'link', partAId: 'fold-arm-1', partBId: 'fold-arm-2', label: '框架联动' },
      { id: 'f-fold-2', kind: 'link', partAId: 'fold-arm-1', partBId: 'fold-outer-beam', label: '3030角码' },
      { id: 'f-fold-3', kind: 'link', partAId: 'fold-arm-1', partBId: 'fold-panel', label: 'M6沉头螺丝×6' },
      { id: 'f-fold-4', kind: 'link', partAId: 'fold-panel', partBId: 'fold-cushion', label: '魔术贴固定' },

      // 二级折叠支腿内部刚性固定
      { id: 'f-leg-1', kind: 'link', partAId: 'fold-leg-1', partBId: 'fold-leg-2', label: '支腿连杆刚性连接' },
      { id: 'f-leg-2', kind: 'link', partAId: 'fold-leg-1', partBId: 'fold-leg-bar', label: '3030角码×2' },

      // 右侧储物柜 -> 车体 + 柜体内部刚性固定
      { id: 'f-cab-van', kind: 'van', partAId: 'cab-bottom', label: 'L型角铁固定至地板与侧壁' },
      { id: 'f-cab-1', kind: 'link', partAId: 'cab-bottom', partBId: 'cab-top', label: '三合一连接件' },
      { id: 'f-cab-2', kind: 'link', partAId: 'cab-bottom', partBId: 'cab-back', label: '自攻螺丝' },
      { id: 'f-cab-3', kind: 'link', partAId: 'cab-bottom', partBId: 'cab-side-f', label: '三合一连接件' },
      { id: 'f-cab-4', kind: 'link', partAId: 'cab-bottom', partBId: 'cab-side-r', label: '三合一连接件' },
      { id: 'f-cab-5', kind: 'link', partAId: 'cab-bottom', partBId: 'cab-shelf', label: '层板托' },

      // 活动储物凳 (仅构件间固定，未固定到车体)
      { id: 'f-stool-1', kind: 'link', partAId: 'stool-body', partBId: 'stool-cushion', label: '魔术贴固定' },
    ],
  };

  for (const p of project.parts) {
    if (p.id.startsWith('bed-') || p.id.startsWith('fold-')) {
      p.groupId = 'grp-bed';
    } else if (p.id.startsWith('cab-')) {
      p.groupId = 'grp-cab';
    } else if (p.id.startsWith('stool-')) {
      p.groupId = 'grp-stool';
    }
  }

  return project;
}

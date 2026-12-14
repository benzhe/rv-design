import { ProjectData } from '../types/design';
import defaultLayout from '../../samples/default.json';

export const DEFAULT_VAN_BOUNDS = {
  visible: true,
  wheelArchVisible: true,
  width: 1750,
  height: 1900,
  length: 3000,
  wheelArchRearDistance: 350,
  wheelArchLength: 850,
  wheelArchTopLength: 600,
  wheelArchHeight: 300,
  wheelArchWidth: 220,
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
 * Default built-in layout loaded from samples/default.json.
 */
export function createSampleProject(): ProjectData {
  return JSON.parse(JSON.stringify(defaultLayout)) as ProjectData;
}

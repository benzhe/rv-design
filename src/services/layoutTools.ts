import { useDesignStore } from '../store/useDesignStore';
import {
  CameraViewPreset,
  Part,
  PartType,
  ProfileSection,
  Vec3,
} from '../types/design';

export interface RealtimeToolDefinition {
  type: 'function';
  name: string;
  description: string;
  parameters: {
    type: 'object';
    properties: Record<string, unknown>;
    required?: string[];
  };
}

export interface ToolExecutionResult {
  ok: boolean;
  summary: string;
  data?: unknown;
  error?: string;
}

export const LAYOUT_TOOLS: RealtimeToolDefinition[] = [
  {
    type: 'function',
    name: 'get_layout_state',
    description:
      '获取当前房车3D布局的完整状态，包括车厢尺寸(mm)、当前选中的构件、以及所有构件的ID、名称、类型、中心位置[x,y,z]、尺寸[x,y,z]、旋转角度[rx,ry,rz]和特殊配置。在修改、移动、删除或查询现有布局前请先调用此工具。',
    parameters: {
      type: 'object',
      properties: {},
    },
  },
  {
    type: 'function',
    name: 'add_part',
    description:
      '向房车布局中添加一个新构件。支持板材(panel)、铝型材(profile)、角铝(angle-aluminum)、软垫(cushion)、单人座椅(seat-single)、双人座椅(seat-double)、卫生间(bathroom)、吊顶收纳包(overhead-bag)。单位均为毫米(mm)和度(deg)。',
    parameters: {
      type: 'object',
      properties: {
        type: {
          type: 'string',
          enum: [
            'panel',
            'profile',
            'angle-aluminum',
            'cushion',
            'seat-single',
            'seat-double',
            'bathroom',
            'overhead-bag',
          ],
          description: '构件类型',
        },
        name: {
          type: 'string',
          description: '构件名称，如"床板"、"左侧吊柜"、"厨房台面"',
        },
        position: {
          type: 'array',
          items: { type: 'number' },
          description:
            '中心点坐标 [x, y, z] (mm)。X负左正右，Y为距地板高度(0为地板)，Z负车头正车尾。贴地时 y = size[1]/2。',
        },
        size: {
          type: 'array',
          items: { type: 'number' },
          description: '尺寸 [宽X, 高Y, 深Z] (mm)',
        },
        rotation: {
          type: 'array',
          items: { type: 'number' },
          description: '欧拉角旋转 [rx, ry, rz] (度)',
        },
        color: {
          type: 'string',
          description: '十六进制颜色值，如 #d6a976',
        },
        profileSection: {
          type: 'string',
          enum: ['2020', '3030', '3060', '4040'],
          description: '仅当 type 为 profile 时有效，铝型材截面规格',
        },
        angleAluminumConfig: {
          type: 'object',
          properties: {
            shortLeg: { type: 'number', description: '短边长度 (mm)' },
            longLeg: { type: 'number', description: '长边长度 (mm)' },
            thickness: { type: 'number', description: '厚度 (mm)' },
          },
          description: '仅当 type 为 angle-aluminum 时有效，角铝截面与厚度参数',
        },
      },
      required: ['type'],
    },
  },
  {
    type: 'function',
    name: 'move_part',
    description:
      '移动指定构件的位置。支持绝对坐标 position 或相对偏移 delta（单位 mm）。可通过 partId 或 partName 指定目标构件。',
    parameters: {
      type: 'object',
      properties: {
        partId: { type: 'string', description: '构件ID' },
        partName: { type: 'string', description: '构件名称（支持模糊匹配）' },
        position: {
          type: 'array',
          items: { type: 'number' },
          description: '新的绝对中心点坐标 [x, y, z] (mm)',
        },
        delta: {
          type: 'array',
          items: { type: 'number' },
          description:
            '相对位移 [dx, dy, dz] (mm)。左移为 -X，右移为 +X，上移为 +Y，下移为 -Y，前移(向车头)为 -Z，后移(向车尾)为 +Z',
        },
        moveConnected: {
          type: 'boolean',
          description: '是否联动移动刚性连接的构件，默认 true',
        },
      },
    },
  },
  {
    type: 'function',
    name: 'resize_part',
    description:
      '修改指定构件的尺寸（单位 mm）。可提供完整 size [x, y, z]，或仅提供要修改的 widthX / heightY / depthZ。',
    parameters: {
      type: 'object',
      properties: {
        partId: { type: 'string', description: '构件ID' },
        partName: { type: 'string', description: '构件名称（支持模糊匹配）' },
        size: {
          type: 'array',
          items: { type: 'number' },
          description: '完整尺寸 [宽X, 高Y, 深Z] (mm)',
        },
        widthX: { type: 'number', description: 'X方向尺寸 (mm)' },
        heightY: { type: 'number', description: 'Y方向尺寸 (mm)' },
        depthZ: { type: 'number', description: 'Z方向尺寸 (mm)' },
      },
    },
  },
  {
    type: 'function',
    name: 'rotate_part',
    description:
      '旋转指定构件（单位：度）。可提供绝对旋转角度 rotation [rx, ry, rz] 或相对旋转增量 deltaRotation [drx, dry, drz]。绕Y轴水平旋转通常修改中间值 ry。',
    parameters: {
      type: 'object',
      properties: {
        partId: { type: 'string', description: '构件ID' },
        partName: { type: 'string', description: '构件名称（支持模糊匹配）' },
        rotation: {
          type: 'array',
          items: { type: 'number' },
          description: '绝对旋转角度 [rx, ry, rz] (度)',
        },
        deltaRotation: {
          type: 'array',
          items: { type: 'number' },
          description: '相对旋转增量 [drx, dry, drz] (度)',
        },
      },
    },
  },
  {
    type: 'function',
    name: 'update_part_properties',
    description:
      '修改构件的名称、颜色、可见性，或切换座椅趴平状态、卫生间浴帘展开/折叠状态。',
    parameters: {
      type: 'object',
      properties: {
        partId: { type: 'string', description: '构件ID' },
        partName: { type: 'string', description: '构件名称（支持模糊匹配）' },
        newName: { type: 'string', description: '新的构件名称' },
        color: { type: 'string', description: '十六进制颜色值，如 #3b82f6' },
        visible: { type: 'boolean', description: '是否可见' },
        seatFoldedFlat: {
          type: 'boolean',
          description: '仅座椅有效：true 为趴平模式，false 为正常坐姿',
        },
        bathroomCurtainState: {
          type: 'string',
          enum: ['expanded', 'folded'],
          description: '仅卫生间有效：expanded 展开浴帘，folded 折叠浴帘',
        },
        profileSealedFaces: {
          type: 'array',
          items: {
            type: 'string',
            enum: ['posY', 'negY', 'posZ', 'negZ'],
          },
          description:
            '仅铝型材有效：需要封槽的局部面列表（posY/negY/posZ/negZ），如 1 个面为 N1，2 个面为 N2，空数组为四面开槽',
        },
      },
    },
  },
  {
    type: 'function',
    name: 'delete_part',
    description: '删除指定构件。',
    parameters: {
      type: 'object',
      properties: {
        partId: { type: 'string', description: '构件ID' },
        partName: { type: 'string', description: '构件名称（支持模糊匹配）' },
      },
    },
  },
  {
    type: 'function',
    name: 'duplicate_part',
    description: '复制指定构件。',
    parameters: {
      type: 'object',
      properties: {
        partId: { type: 'string', description: '构件ID' },
        partName: { type: 'string', description: '构件名称（支持模糊匹配）' },
      },
    },
  },
  {
    type: 'function',
    name: 'select_part',
    description: '在3D视图中选中指定构件（或取消选中）。',
    parameters: {
      type: 'object',
      properties: {
        partId: { type: 'string', description: '构件ID，不传或传空则取消选中' },
        partName: { type: 'string', description: '构件名称（支持模糊匹配）' },
      },
    },
  },
  {
    type: 'function',
    name: 'update_van_bounds',
    description: '修改房车车厢的内部尺寸（宽、高、长，单位 mm）或车厢参考框显示状态。',
    parameters: {
      type: 'object',
      properties: {
        width: { type: 'number', description: '车厢内宽 X (mm)' },
        height: { type: 'number', description: '车厢内高 Y (mm)' },
        length: { type: 'number', description: '车厢内长 Z (mm)' },
        visible: { type: 'boolean', description: '是否显示车厢参考框' },
      },
    },
  },
  {
    type: 'function',
    name: 'set_camera_view',
    description: '切换3D视口相机视角。',
    parameters: {
      type: 'object',
      properties: {
        preset: {
          type: 'string',
          enum: ['iso', 'top', 'front', 'side'],
          description: 'iso=3D等轴测, top=俯视, front=正视, side=侧视',
        },
      },
      required: ['preset'],
    },
  },
  {
    type: 'function',
    name: 'undo_redo',
    description: '撤销(undo)或重做(redo)上一步布局操作。',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['undo', 'redo'],
          description: 'undo 撤销，redo 重做',
        },
      },
      required: ['action'],
    },
  },
];

export function buildLayoutSystemPrompt(): string {
  const { project } = useDesignStore.getState();
  const { van } = project;
  return [
    '你是 VanCraft 3D 房车布局设计助手，通过文字或语音帮助用户实时操作房车内部3D布局。',
    '请始终使用简洁、自然的中文回复。',
    '',
    '【坐标系与单位规范】',
    '- 长度/坐标单位均为毫米 (mm)，旋转角度单位为度 (°)。',
    `- 当前车厢内尺寸：宽(X)=${van.width}mm，高(Y)=${van.height}mm，长(Z)=${van.length}mm。`,
    '- X 轴：左右方向，0 为车厢中心，负值(-X)为左侧，正值(+X)为右侧。',
    '- Y 轴：高度方向，0 为地板，向上为正(+Y)，顶棚在 van.height。',
    '- Z 轴：前后方向，0 为中心，负值(-Z)朝车头(前)，正值(+Z)朝车尾(后)。',
    '- 构件 position 为中心点坐标。例如：贴地放置时 y = size[1]/2；贴左壁时 x = -van.width/2 + size[0]/2；贴右壁时 x = van.width/2 - size[0]/2。',
    '',
    '【工作准则】',
    '1. 当用户要查看、移动、缩放、旋转、修改或删除已有构件，且你不确定其 ID/坐标/尺寸时，先调用 get_layout_state 获取最新状态。',
    '2. 收到布局操作指令后，直接调用对应工具执行操作，不要只口头描述。一次请求需要多步操作时可连续调用多个工具。',
    '3. 执行完毕后，用简短的一两句话向用户确认已完成的操作和关键数值。',
  ].join('\n');
}

function toVec3(val: unknown): Vec3 | null {
  if (!Array.isArray(val) || val.length !== 3) return null;
  const nums = val.map((n) => Number(n));
  if (nums.some((n) => !Number.isFinite(n))) return null;
  return [nums[0], nums[1], nums[2]];
}

function findPart(parts: Part[], partId?: unknown, partName?: unknown): Part | null {
  if (typeof partId === 'string' && partId.trim()) {
    const exact = parts.find((p) => p.id === partId.trim());
    if (exact) return exact;
  }
  if (typeof partName === 'string' && partName.trim()) {
    const q = partName.trim().toLowerCase();
    const exactName = parts.find((p) => p.name.toLowerCase() === q);
    if (exactName) return exactName;
    const partial = parts.find((p) => p.name.toLowerCase().includes(q));
    if (partial) return partial;
  }
  const selectedId = useDesignStore.getState().selectedPartId;
  if (!partId && !partName && selectedId) {
    return parts.find((p) => p.id === selectedId) ?? null;
  }
  return null;
}

export function executeLayoutTool(
  toolName: string,
  rawArgs: Record<string, unknown>
): ToolExecutionResult {
  const store = useDesignStore.getState();

  try {
    switch (toolName) {
      case 'get_layout_state': {
        const { project, mode, selectedPartId } = store;
        return {
          ok: true,
          summary: `已读取当前布局（共 ${project.parts.length} 个构件）`,
          data: {
            projectName: project.name,
            mode,
            selectedPartId,
            van: project.van,
            groups: project.groups ?? [],
            parts: project.parts.map((p) => ({
              id: p.id,
              name: p.name,
              type: p.type,
              position: p.position,
              size: p.size,
              rotation: p.rotation,
              color: p.color,
              visible: p.visible,
              groupId: p.groupId ?? null,
              profileSection: p.profileSection,
              profileSealedFaces: p.profileSealedFaces,
              angleAluminumConfig: p.angleAluminumConfig,
              seatConfig: p.seatConfig,
              bathroomConfig: p.bathroomConfig,
            })),
          },
        };
      }

      case 'add_part': {
        const type = rawArgs.type as PartType;
        const validTypes: PartType[] = [
          'panel',
          'profile',
          'angle-aluminum',
          'cushion',
          'seat-single',
          'seat-double',
          'bathroom',
          'overhead-bag',
        ];
        if (!validTypes.includes(type)) {
          return { ok: false, summary: '添加构件失败', error: `不支持的构件类型: ${String(type)}` };
        }
        const options: Partial<Part> = {};
        if (typeof rawArgs.name === 'string' && rawArgs.name.trim()) {
          options.name = rawArgs.name.trim();
        }
        const pos = toVec3(rawArgs.position);
        if (pos) options.position = pos;
        const size = toVec3(rawArgs.size);
        if (size) {
          options.size = [
            Math.max(10, size[0]),
            Math.max(10, size[1]),
            Math.max(10, size[2]),
          ];
        }
        const rot = toVec3(rawArgs.rotation);
        if (rot) options.rotation = rot;
        if (typeof rawArgs.color === 'string' && rawArgs.color.trim()) {
          options.color = rawArgs.color.trim();
        }
        if (
          type === 'profile' &&
          typeof rawArgs.profileSection === 'string' &&
          ['2020', '3030', '3060', '4040'].includes(rawArgs.profileSection)
        ) {
          options.profileSection = rawArgs.profileSection as ProfileSection;
        }
        if (
          type === 'angle-aluminum' &&
          rawArgs.angleAluminumConfig &&
          typeof rawArgs.angleAluminumConfig === 'object'
        ) {
          const ac = rawArgs.angleAluminumConfig as Record<string, unknown>;
          options.angleAluminumConfig = {
            shortLeg: typeof ac.shortLeg === 'number' ? ac.shortLeg : 20,
            longLeg: typeof ac.longLeg === 'number' ? ac.longLeg : 30,
            thickness: typeof ac.thickness === 'number' ? ac.thickness : 2,
          };
        }

        const newId = store.addPart(type, options);
        const created = useDesignStore.getState().project.parts.find((p) => p.id === newId);
        return {
          ok: true,
          summary: `已添加「${created?.name ?? type}」`,
          data: created,
        };
      }

      case 'move_part': {
        const target = findPart(store.project.parts, rawArgs.partId, rawArgs.partName);
        if (!target) {
          return { ok: false, summary: '未找到目标构件', error: '请提供有效的 partId 或 partName' };
        }
        const absPos = toVec3(rawArgs.position);
        const delta = toVec3(rawArgs.delta);
        if (!absPos && !delta) {
          return { ok: false, summary: '缺少移动参数', error: '请提供 position 或 delta' };
        }
        const nextPos: Vec3 = absPos
          ? absPos
          : [
              Math.round((target.position[0] + delta![0]) * 10) / 10,
              Math.round((target.position[1] + delta![1]) * 10) / 10,
              Math.round((target.position[2] + delta![2]) * 10) / 10,
            ];
        const moveConnected =
          typeof rawArgs.moveConnected === 'boolean' ? rawArgs.moveConnected : true;
        store.updatePart(target.id, { position: nextPos }, true, moveConnected);
        store.selectPart(target.id);
        return {
          ok: true,
          summary: `已将「${target.name}」移动至 [${nextPos.join(', ')}] mm`,
          data: { id: target.id, name: target.name, position: nextPos },
        };
      }

      case 'resize_part': {
        const target = findPart(store.project.parts, rawArgs.partId, rawArgs.partName);
        if (!target) {
          return { ok: false, summary: '未找到目标构件', error: '请提供有效的 partId 或 partName' };
        }
        const fullSize = toVec3(rawArgs.size);
        const nextSize: Vec3 = fullSize
          ? [Math.max(10, fullSize[0]), Math.max(10, fullSize[1]), Math.max(10, fullSize[2])]
          : [
              typeof rawArgs.widthX === 'number' && Number.isFinite(rawArgs.widthX)
                ? Math.max(10, rawArgs.widthX)
                : target.size[0],
              typeof rawArgs.heightY === 'number' && Number.isFinite(rawArgs.heightY)
                ? Math.max(10, rawArgs.heightY)
                : target.size[1],
              typeof rawArgs.depthZ === 'number' && Number.isFinite(rawArgs.depthZ)
                ? Math.max(10, rawArgs.depthZ)
                : target.size[2],
            ];
        store.updatePart(target.id, { size: nextSize }, true, false);
        store.selectPart(target.id);
        return {
          ok: true,
          summary: `已调整「${target.name}」尺寸为 ${nextSize[0]}×${nextSize[1]}×${nextSize[2]} mm`,
          data: { id: target.id, name: target.name, size: nextSize },
        };
      }

      case 'rotate_part': {
        const target = findPart(store.project.parts, rawArgs.partId, rawArgs.partName);
        if (!target) {
          return { ok: false, summary: '未找到目标构件', error: '请提供有效的 partId 或 partName' };
        }
        const absRot = toVec3(rawArgs.rotation);
        const deltaRot = toVec3(rawArgs.deltaRotation);
        if (!absRot && !deltaRot) {
          return { ok: false, summary: '缺少旋转参数', error: '请提供 rotation 或 deltaRotation' };
        }
        const nextRot: Vec3 = absRot
          ? absRot
          : [
              Math.round((target.rotation[0] + deltaRot![0]) * 10) / 10,
              Math.round((target.rotation[1] + deltaRot![1]) * 10) / 10,
              Math.round((target.rotation[2] + deltaRot![2]) * 10) / 10,
            ];
        store.updatePart(target.id, { rotation: nextRot }, true, true);
        store.selectPart(target.id);
        return {
          ok: true,
          summary: `已将「${target.name}」旋转至 [${nextRot.join('°, ')}°]`,
          data: { id: target.id, name: target.name, rotation: nextRot },
        };
      }

      case 'update_part_properties': {
        const target = findPart(store.project.parts, rawArgs.partId, rawArgs.partName);
        if (!target) {
          return { ok: false, summary: '未找到目标构件', error: '请提供有效的 partId 或 partName' };
        }
        const patch: Partial<Part> = {};
        if (typeof rawArgs.newName === 'string' && rawArgs.newName.trim()) {
          patch.name = rawArgs.newName.trim();
        }
        if (typeof rawArgs.color === 'string' && rawArgs.color.trim()) {
          patch.color = rawArgs.color.trim();
        }
        if (typeof rawArgs.visible === 'boolean') {
          patch.visible = rawArgs.visible;
        }
        if (
          target.type === 'bathroom' &&
          (rawArgs.bathroomCurtainState === 'expanded' ||
            rawArgs.bathroomCurtainState === 'folded')
        ) {
          patch.bathroomConfig = { curtainState: rawArgs.bathroomCurtainState };
        }
        if (target.type === 'profile' && Array.isArray(rawArgs.profileSealedFaces)) {
          const validFaces = ['posY', 'negY', 'posZ', 'negZ'] as const;
          patch.profileSealedFaces = Array.from(
            new Set(
              rawArgs.profileSealedFaces.filter((f): f is (typeof validFaces)[number] =>
                (validFaces as readonly string[]).includes(String(f))
              )
            )
          );
        }
        if (Object.keys(patch).length > 0) {
          store.updatePart(target.id, patch, true, false);
        }
        if (
          (target.type === 'seat-single' || target.type === 'seat-double') &&
          typeof rawArgs.seatFoldedFlat === 'boolean'
        ) {
          store.updateSeatConfig(target.id, { foldedFlat: rawArgs.seatFoldedFlat });
        }
        return {
          ok: true,
          summary: `已更新「${patch.name ?? target.name}」属性`,
          data: { id: target.id, patch },
        };
      }

      case 'delete_part': {
        const target = findPart(store.project.parts, rawArgs.partId, rawArgs.partName);
        if (!target) {
          return { ok: false, summary: '未找到目标构件', error: '请提供有效的 partId 或 partName' };
        }
        store.deletePart(target.id);
        return {
          ok: true,
          summary: `已删除「${target.name}」`,
          data: { deletedId: target.id, name: target.name },
        };
      }

      case 'duplicate_part': {
        const target = findPart(store.project.parts, rawArgs.partId, rawArgs.partName);
        if (!target) {
          return { ok: false, summary: '未找到目标构件', error: '请提供有效的 partId 或 partName' };
        }
        store.duplicatePart(target.id);
        return {
          ok: true,
          summary: `已复制「${target.name}」`,
        };
      }

      case 'select_part': {
        if (!rawArgs.partId && !rawArgs.partName) {
          store.selectPart(null);
          return { ok: true, summary: '已取消构件选中' };
        }
        const target = findPart(store.project.parts, rawArgs.partId, rawArgs.partName);
        if (!target) {
          return { ok: false, summary: '未找到目标构件', error: '无法选中指定构件' };
        }
        store.selectPart(target.id);
        return {
          ok: true,
          summary: `已选中「${target.name}」`,
          data: { id: target.id, name: target.name },
        };
      }

      case 'update_van_bounds': {
        const patch: Partial<typeof store.project.van> = {};
        if (typeof rawArgs.width === 'number' && Number.isFinite(rawArgs.width)) {
          patch.width = Math.max(800, rawArgs.width);
        }
        if (typeof rawArgs.height === 'number' && Number.isFinite(rawArgs.height)) {
          patch.height = Math.max(800, rawArgs.height);
        }
        if (typeof rawArgs.length === 'number' && Number.isFinite(rawArgs.length)) {
          patch.length = Math.max(1200, rawArgs.length);
        }
        if (typeof rawArgs.visible === 'boolean') {
          patch.visible = rawArgs.visible;
        }
        store.updateVanBounds(patch);
        const updated = useDesignStore.getState().project.van;
        return {
          ok: true,
          summary: `已更新车厢尺寸为 ${updated.width}×${updated.height}×${updated.length} mm`,
          data: updated,
        };
      }

      case 'set_camera_view': {
        const preset = rawArgs.preset as CameraViewPreset;
        if (!['iso', 'top', 'front', 'side'].includes(preset)) {
          return { ok: false, summary: '视角参数无效', error: `未知视角: ${String(preset)}` };
        }
        store.triggerCameraPreset(preset);
        const labels: Record<CameraViewPreset, string> = {
          iso: '3D 视角',
          top: '俯视图',
          front: '正视图',
          side: '侧视图',
        };
        return {
          ok: true,
          summary: `已切换至${labels[preset]}`,
        };
      }

      case 'undo_redo': {
        if (rawArgs.action === 'undo') {
          store.undo();
          return { ok: true, summary: '已撤销上一步操作' };
        }
        if (rawArgs.action === 'redo') {
          store.redo();
          return { ok: true, summary: '已重做操作' };
        }
        return { ok: false, summary: '无效的操作', error: 'action 需为 undo 或 redo' };
      }

      default:
        return {
          ok: false,
          summary: `未知工具: ${toolName}`,
          error: `Unsupported tool: ${toolName}`,
        };
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      summary: `执行 ${toolName} 失败`,
      error: message,
    };
  }
}

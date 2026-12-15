import type {
  GraphCustomNode,
  GraphEdge,
  GraphPort,
  Lang,
  SkillNodeInfo,
  StudioServerState,
  StudioStage,
} from '../../types/studio';

export interface Point2D {
  x: number;
  y: number;
}

export interface NodePortConfig {
  inputs: GraphPort[];
  outputs: GraphPort[];
}

export interface NodeTemplateSpec {
  title: string;
  title_en: string;
  category: string;
  accent: string;
  endpoint: string;
  inLabel: string;
  inKind: string;
  outLabel: string;
  outKind: string;
}

export interface GraphNodeModel {
  id: string;
  code: string;
  accent: string;
  title: string;
  status: 'idle' | 'ready' | 'running' | 'review' | 'done';
  statusText: string;
  isActiveStage?: boolean;
  thumb: string;
  progress?: number | null;
  endpoint?: string;
  isCustom?: boolean;
  isSkill?: boolean;
  skillId?: string;
  rows: Array<[string, string]>;
  actions: Array<{ label: string; act: string; primary?: boolean }>;
  ports: NodePortConfig;
}

export const PORT_KIND_COLORS: Record<string, string> = {
  any: '#94a3b8',
  prompt: '#a78bfa',
  image: '#38bdf8',
  mesh: '#f59e0b',
  json: '#34d399',
  control: '#ec4899',
};

export const DEFAULT_POSITIONS: Record<string, Point2D> = {
  n_brief: { x: 24, y: 24 },
  n_turnaround: { x: 326, y: 24 },
  n_modeling: { x: 628, y: 24 },
  n_blender: { x: 24, y: 318 },
  n_mcp_pins: { x: 326, y: 318 },
  n_gate: { x: 628, y: 318 },
  m1_turnaround: { x: 18, y: 20 },
  m2_hidden: { x: 280, y: 20 },
  m3_units: { x: 542, y: 20 },
  m4_model: { x: 804, y: 20 },
  m5_assemble: { x: 120, y: 312 },
  m6_heatmap: { x: 410, y: 312 },
  m7_repair: { x: 700, y: 312 },
  g1_capture: { x: 24, y: 24 },
  g2_sfm: { x: 324, y: 24 },
  g3_splat: { x: 624, y: 24 },
  g4_extract: { x: 174, y: 316 },
  g5_deliver: { x: 474, y: 316 },
};

export const GAUSSIAN_PORTS: Record<string, NodePortConfig> = {
  g1_capture: {
    inputs: [],
    outputs: [{ id: 'out_frames', label: 'Frames', kind: 'image', custom: false }],
  },
  g2_sfm: {
    inputs: [{ id: 'in_frames', label: 'Frames', kind: 'image', custom: false }],
    outputs: [{ id: 'out_sparse', label: 'SfM Cams', kind: 'json', custom: false }],
  },
  g3_splat: {
    inputs: [
      { id: 'in_sparse', label: 'SfM Cams', kind: 'json', custom: false },
      { id: 'in_refine', label: 'De-Float', kind: 'control', custom: false },
    ],
    outputs: [{ id: 'out_ply', label: '3DGS PLY', kind: 'mesh', custom: false }],
  },
  g4_extract: {
    inputs: [{ id: 'in_ply', label: '3DGS PLY', kind: 'mesh', custom: false }],
    outputs: [
      { id: 'out_mesh', label: 'Van Mesh', kind: 'mesh', custom: false },
      { id: 'out_refine', label: 'De-Float', kind: 'control', custom: false },
    ],
  },
  g5_deliver: {
    inputs: [{ id: 'in_mesh', label: 'Van Mesh', kind: 'mesh', custom: false }],
    outputs: [{ id: 'out_pack', label: 'Release', kind: 'mesh', custom: false }],
  },
};

export const GAUSSIAN_EDGES: GraphEdge[] = [
  { id: 'ge1', from: 'g1_capture', fromPort: 'out_frames', to: 'g2_sfm', toPort: 'in_frames', label: '多视角帧', loop: false, custom: false },
  { id: 'ge2', from: 'g2_sfm', fromPort: 'out_sparse', to: 'g3_splat', toPort: 'in_sparse', label: 'COLMAP 位姿', loop: false, custom: false },
  { id: 'ge3', from: 'g3_splat', fromPort: 'out_ply', to: 'g4_extract', toPort: 'in_ply', label: '高斯场 .ply', loop: false, custom: false },
  { id: 'ge4', from: 'g4_extract', fromPort: 'out_mesh', to: 'g5_deliver', toPort: 'in_mesh', label: '提取网格', loop: false, custom: false },
  { id: 'ge5', from: 'g4_extract', fromPort: 'out_refine', to: 'g3_splat', toPort: 'in_refine', label: '噪点回修', loop: true, custom: false },
];

export const MODULAR_PORTS: Record<string, NodePortConfig> = {
  m1_turnaround: {
    inputs: [],
    outputs: [{ id: 'out_views', label: '3×Views', kind: 'image', custom: false }],
  },
  m2_hidden: {
    inputs: [{ id: 'in_views', label: '3×Views', kind: 'image', custom: false }],
    outputs: [{ id: 'out_struct', label: 'Hidden Plan', kind: 'image', custom: false }],
  },
  m3_units: {
    inputs: [{ id: 'in_struct', label: 'Hidden Plan', kind: 'image', custom: false }],
    outputs: [{ id: 'out_units', label: 'R0 Units', kind: 'json', custom: false }],
  },
  m4_model: {
    inputs: [{ id: 'in_units', label: 'R0 Units', kind: 'json', custom: false }],
    outputs: [{ id: 'out_quads', label: 'Quad Parts', kind: 'mesh', custom: false }],
  },
  m5_assemble: {
    inputs: [{ id: 'in_quads', label: 'Quad Parts', kind: 'mesh', custom: false }],
    outputs: [{ id: 'out_asm', label: 'Assembled', kind: 'mesh', custom: false }],
  },
  m6_heatmap: {
    inputs: [
      { id: 'in_asm', label: 'Assembled', kind: 'mesh', custom: false },
      { id: 'in_recheck', label: 'Re-Verify', kind: 'control', custom: false },
    ],
    outputs: [{ id: 'out_errata', label: 'Red Zones', kind: 'control', custom: false }],
  },
  m7_repair: {
    inputs: [{ id: 'in_errata', label: 'Red Zones', kind: 'control', custom: false }],
    outputs: [{ id: 'out_recheck', label: 'Local Patch', kind: 'control', custom: false }],
  },
};

export const MODULAR_EDGES: GraphEdge[] = [
  { id: 'me1', from: 'm1_turnaround', fromPort: 'out_views', to: 'm2_hidden', toPort: 'in_views', label: '三视图', loop: false, custom: false },
  { id: 'me2', from: 'm2_hidden', fromPort: 'out_struct', to: 'm3_units', toPort: 'in_struct', label: '隐藏结构图', loop: false, custom: false },
  { id: 'me3', from: 'm3_units', fromPort: 'out_units', to: 'm4_model', toPort: 'in_units', label: 'R0 最小单元', loop: false, custom: false },
  { id: 'me4', from: 'm4_model', fromPort: 'out_quads', to: 'm5_assemble', toPort: 'in_quads', label: '原生四边面', loop: false, custom: false },
  { id: 'me5', from: 'm5_assemble', fromPort: 'out_asm', to: 'm6_heatmap', toPort: 'in_asm', label: '接口环总装', loop: false, custom: false },
  { id: 'me6', from: 'm6_heatmap', fromPort: 'out_errata', to: 'm7_repair', toPort: 'in_errata', label: '红区勘误', loop: false, custom: false },
  { id: 'me7', from: 'm7_repair', fromPort: 'out_recheck', to: 'm6_heatmap', toPort: 'in_recheck', label: '复验闭环', loop: true, custom: false },
];

export function getActiveGraphEdges(preset: string | undefined, storeEdges: GraphEdge[]): GraphEdge[] {
  if (preset === 'gaussian_van') return GAUSSIAN_EDGES;
  if (preset === 'modular_7' || preset === 'agent_scratch') return MODULAR_EDGES;
  return storeEdges;
}

export const DEFAULT_PORTS: Record<string, NodePortConfig> = {
  n_brief: {
    inputs: [],
    outputs: [{ id: 'out_prompt', label: 'Prompt', kind: 'prompt', custom: false }],
  },
  n_turnaround: {
    inputs: [{ id: 'in_prompt', label: 'Prompt', kind: 'prompt', custom: false }],
    outputs: [{ id: 'out_views', label: '3×Views', kind: 'image', custom: false }],
  },
  n_modeling: {
    inputs: [{ id: 'in_views', label: '3×Views', kind: 'image', custom: false }],
    outputs: [{ id: 'out_glb', label: 'Raw GLB', kind: 'mesh', custom: false }],
  },
  n_blender: {
    inputs: [
      { id: 'in_glb', label: 'Raw GLB', kind: 'mesh', custom: false },
      { id: 'in_fix', label: 'Fix Loop', kind: 'control', custom: false },
    ],
    outputs: [
      { id: 'out_renders', label: 'Renders', kind: 'image', custom: false },
      { id: 'out_mesh', label: 'Clean Mesh', kind: 'mesh', custom: false },
    ],
  },
  n_mcp_pins: {
    inputs: [{ id: 'in_renders', label: 'Renders', kind: 'image', custom: false }],
    outputs: [
      { id: 'out_fix', label: 'Fix Loop', kind: 'control', custom: false },
      { id: 'out_tickets', label: 'Tickets', kind: 'json', custom: false },
    ],
  },
  n_gate: {
    inputs: [
      { id: 'in_mesh', label: 'Clean Mesh', kind: 'mesh', custom: false },
      { id: 'in_tickets', label: 'Tickets', kind: 'json', custom: false },
    ],
    outputs: [{ id: 'out_delivery', label: 'Delivery', kind: 'mesh', custom: false }],
  },
};

export const DEFAULT_EDGES: GraphEdge[] = [
  { id: 'e1', from: 'n_brief', fromPort: 'out_prompt', to: 'n_turnaround', toPort: 'in_prompt', label: 'Prompt', loop: false, custom: false },
  { id: 'e2', from: 'n_turnaround', fromPort: 'out_views', to: 'n_modeling', toPort: 'in_views', label: '3×Views', loop: false, custom: false },
  { id: 'e3', from: 'n_modeling', fromPort: 'out_glb', to: 'n_blender', toPort: 'in_glb', label: 'Raw GLB', loop: false, custom: false },
  { id: 'e4', from: 'n_blender', fromPort: 'out_renders', to: 'n_mcp_pins', toPort: 'in_renders', label: 'Renders', loop: false, custom: false },
  { id: 'e5', from: 'n_mcp_pins', fromPort: 'out_fix', to: 'n_blender', toPort: 'in_fix', label: 'Fix Loop', loop: true, custom: false },
  { id: 'e6', from: 'n_blender', fromPort: 'out_mesh', to: 'n_gate', toPort: 'in_mesh', label: 'Clean Mesh', loop: false, custom: false },
  { id: 'e7', from: 'n_mcp_pins', fromPort: 'out_tickets', to: 'n_gate', toPort: 'in_tickets', label: 'Tickets', loop: false, custom: false },
];

export const NODE_TEMPLATES: Record<string, NodeTemplateSpec> = {
  image_2d: {
    title: '2D 风格参考 / 生图',
    title_en: '2D Ref / Image Gen',
    category: 'image_2d',
    accent: '#38bdf8',
    endpoint: 'ComfyUI / Image API',
    inLabel: 'Prompt',
    inKind: 'prompt',
    outLabel: 'Image',
    outKind: 'image',
  },
  ai_3d: {
    title: '外部 AI 3D 接口',
    title_en: 'External AI 3D API',
    category: 'ai_3d',
    accent: '#f59e0b',
    endpoint: 'Tripo / Meshy / Rodin HTTP',
    inLabel: 'Ref Image',
    inKind: 'image',
    outLabel: '3D Mesh',
    outKind: 'mesh',
  },
  blender: {
    title: 'Blender 自定义加工',
    title_en: 'Custom Blender Worker',
    category: 'blender',
    accent: '#5b69f5',
    endpoint: 'blender --background --python',
    inLabel: 'Input Mesh',
    inKind: 'mesh',
    outLabel: 'Baked GLB',
    outKind: 'mesh',
  },
  mcp: {
    title: 'MCP / Agent 协同节点',
    title_en: 'MCP / Agent Bridge',
    category: 'mcp',
    accent: '#ec4899',
    endpoint: 'MCP JSON-RPC Tool',
    inLabel: 'Context',
    inKind: 'json',
    outLabel: 'Action',
    outKind: 'control',
  },
  webhook: {
    title: 'Webhook / 外部接入',
    title_en: 'Webhook / External Hook',
    category: 'webhook',
    accent: '#34d399',
    endpoint: '/api/custom-hook',
    inLabel: 'Payload',
    inKind: 'json',
    outLabel: 'Response',
    outKind: 'json',
  },
  custom: {
    title: '自定义处理节点',
    title_en: 'Custom Node',
    category: 'custom',
    accent: '#a78bfa',
    endpoint: '',
    inLabel: 'Input',
    inKind: 'any',
    outLabel: 'Output',
    outKind: 'any',
  },
};

export const NODE_SWATCH_COLORS = ['#38bdf8', '#a78bfa', '#f59e0b', '#34d399', '#ec4899', '#5b69f5'];

export function cloneGraphValue<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj)) as T;
}

export function mapSkillPortKind(dtype: string): string {
  if (dtype === 'mesh') return 'mesh';
  if (dtype === 'image') return 'image';
  if (dtype === 'ticket' || dtype === 'report') return 'control';
  if (dtype === 'json') return 'json';
  return 'any';
}

/**
 * Computes SVG path + midpoint pill coordinate for an edge between two world-space ports.
 * Supports feedback loops, rounded r=16 inter-row orthogonal routing, and smooth forward cubic beziers.
 */
export function buildEdgeGeometry(p1: Point2D, p2: Point2D, isLoop: boolean): { d: string; mid: Point2D } {
  if (isLoop) {
    const midY = Math.max(p1.y, p2.y) + 96;
    const d = `M ${p1.x} ${p1.y} C ${p1.x + 70} ${midY}, ${p2.x - 70} ${midY}, ${p2.x} ${p2.y}`;
    return {
      d,
      mid: { x: (p1.x + p2.x) * 0.5, y: (p1.y + p2.y) * 0.5 + 72 },
    };
  }
  if (p2.x < p1.x - 40 && Math.abs(p2.y - p1.y) > 80) {
    const midY = Math.round((p1.y + p2.y) * 0.5);
    const r = 16;
    const outX = p1.x + 26;
    const inX = p2.x - 26;
    const dirY = p2.y > p1.y ? 1 : -1;
    const d = [
      `M ${p1.x} ${p1.y}`,
      `L ${outX - r} ${p1.y}`,
      `Q ${outX} ${p1.y} ${outX} ${p1.y + dirY * r}`,
      `L ${outX} ${midY - dirY * r}`,
      `Q ${outX} ${midY} ${outX - r} ${midY}`,
      `L ${inX + r} ${midY}`,
      `Q ${inX} ${midY} ${inX} ${midY + dirY * r}`,
      `L ${inX} ${p2.y - dirY * r}`,
      `Q ${inX} ${p2.y} ${inX + r} ${p2.y}`,
      `L ${p2.x} ${p2.y}`,
    ].join(' ');
    return { d, mid: { x: (outX + inX) * 0.5, y: midY } };
  }
  const dx = Math.max(54, Math.abs(p2.x - p1.x) * 0.45);
  const d = `M ${p1.x} ${p1.y} C ${p1.x + dx} ${p1.y}, ${p2.x - dx} ${p2.y}, ${p2.x} ${p2.y}`;
  return {
    d,
    mid: { x: (p1.x + p2.x) * 0.5, y: (p1.y + p2.y) * 0.5 },
  };
}

export function fallbackPortPoint(
  nodeId: string,
  side: 'in' | 'out',
  positions: Record<string, Point2D>,
  width = 256,
  height = 196,
): Point2D {
  const pos = positions[nodeId] || DEFAULT_POSITIONS[nodeId] || { x: 40, y: 40 };
  return {
    x: side === 'out' ? pos.x + width : pos.x,
    y: pos.y + Math.min(64, height * 0.35),
  };
}

export function computeFitTransform(
  viewportWidth: number,
  viewportHeight: number,
  boxes: Array<{ x: number; y: number; width: number; height: number }>,
): { zoom: number; panX: number; panY: number } {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const b of boxes) {
    minX = Math.min(minX, b.x);
    minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.width);
    maxY = Math.max(maxY, b.y + b.height);
  }
  if (!Number.isFinite(minX)) {
    minX = 24;
    minY = 24;
    maxX = 884;
    maxY = 560;
  }
  const contentW = Math.max(300, maxX - minX);
  const contentH = Math.max(240, maxY - minY);
  const scaleX = (viewportWidth - 56) / contentW;
  const scaleY = (viewportHeight - 64) / contentH;
  const zoom = Math.max(0.38, Math.min(1.06, Math.min(scaleX, scaleY)));
  const panX = Math.round((viewportWidth - contentW * zoom) * 0.5 - minX * zoom);
  const panY = Math.round((viewportHeight - contentH * zoom) * 0.5 - minY * zoom);
  return { zoom, panX, panY };
}

export function nextCustomNodeCode(customNodes: GraphCustomNode[]): string {
  const used = new Set(['N1', 'N2', 'N3', 'N4', 'N5', 'N6']);
  for (const n of customNodes) {
    used.add(String(n.code || '').toUpperCase());
  }
  let num = 7;
  while (used.has(`N${num}`)) num += 1;
  return `N${num}`;
}

export function resolvePortsForNode(
  nodePorts: Record<string, NodePortConfig>,
  nodeId: string,
): NodePortConfig {
  const existing = nodePorts[nodeId];
  if (existing) return existing;
  const def = DEFAULT_PORTS[nodeId] || MODULAR_PORTS[nodeId] || GAUSSIAN_PORTS[nodeId];
  if (def) return cloneGraphValue(def);
  return {
    inputs: [{ id: 'in_0', label: 'Input', kind: 'any', custom: true }],
    outputs: [{ id: 'out_0', label: 'Output', kind: 'any', custom: true }],
  };
}

function findTurnaroundBundle(S: StudioServerState, st: StudioStage | null) {
  if (st?.turnaround_bundle) return st.turnaround_bundle;
  if (!S?.stages) return null;
  for (const s of Object.values(S.stages)) {
    if (s?.turnaround_bundle) return s.turnaround_bundle;
  }
  return null;
}

function findLatestJob(S: StudioServerState, category: string) {
  const jobs = Array.isArray(S?.active_jobs) ? S.active_jobs : [];
  for (let i = jobs.length - 1; i >= 0; i -= 1) {
    if (jobs[i].category === category) return jobs[i];
  }
  return null;
}

const STAGE_EN_MAP: Record<string, string> = {
  s0_2d: '2D Turnaround',
  s1_gen: 'AI 3D Gen',
  s2_mesh: 'Retopo & Clean',
  s3_tex: 'UV & Material',
  s4_qc: 'Rig & Final QC',
  s1: 'Mesh & Retopo',
  s2: 'UV & Material',
  s3: 'Rig & Delivery',
};

const MODEL_PROVIDER_NAMES: Record<string, string> = {
  hunyuan3d: 'Hunyuan3D',
  tripo3d: 'Tripo3D v3',
  meshy: 'Meshy v2',
  rodin_cli: 'Rodin CLI',
  generic_http: 'Open HTTP',
};

function enrichStageNode(
  node: Omit<GraphNodeModel, 'ports'>,
  S: StudioServerState,
  isEn: boolean,
): Omit<GraphNodeModel, 'ports'> {
  const stage = S.stages?.[node.id];
  if (!stage) return node;
  const units = Array.isArray(S.modular_units) ? S.modular_units : [];
  const passedUnits = units.filter((u) => u.status === 'passed');
  const alert = /^m[4-7]_/.test(node.id) && units.some((u) => u.status === 'alert');
  const unresolved = (stage.tickets || []).some(
    (tk) => !['resolved', 'wont_fix'].includes(tk.status || 'open'),
  );
  const metrics = (stage.metrics || []).filter(
    (m) =>
      m.val != null &&
      !['', '-', '—', 'pending', 'n/a'].includes(String(m.val).trim().toLowerCase()),
  );
  const failed = metrics.some((m) => m.ok === false);
  const passed = stage.status === 'passed' || stage.status === 'done';
  const review =
    alert ||
    failed ||
    unresolved ||
    ['review', 'blocked', 'rejected', 'failed'].includes(stage.status) ||
    (passed && Boolean(stage.approval_blocker));

  const activeJobs = Array.isArray(S.active_jobs) ? S.active_jobs : [];
  const runningJob = activeJobs.find(
    (j) => j && j.status === 'running' && (j.stage_id === node.id || (!j.stage_id && S.active_stage === node.id)),
  );
  const lr = stage.latest_render || null;
  const renderUrls = lr?.urls && typeof lr.urls === 'object' ? lr.urls : {};
  const viewKeys = Object.keys(renderUrls);
  const viewCount = viewKeys.length;
  const hasRender = viewCount > 0;
  const rawAsset = String(stage.asset_path || '').trim();
  const assetName = rawAsset ? rawAsset.split(/[\\/]/).pop() || rawAsset : '';
  const hasAsset = Boolean(assetName);
  const tb = stage.turnaround_bundle || null;
  const hasBundle = Boolean(tb && (tb.overview_url || tb.source_url));
  const hasUnitWork = (node.id === 'm3_units' || node.id === 'm4_model') && passedUnits.length > 0;
  const hasEvidence = hasAsset || hasRender || hasBundle || hasUnitWork;

  const status: GraphNodeModel['status'] = review
    ? 'review'
    : passed
      ? 'done'
      : S.active_stage === node.id || Boolean(runningJob) || ['running', 'in_progress'].includes(stage.status)
        ? 'running'
        : hasEvidence
          ? 'ready'
          : 'idle';

  const readyLabel = hasRender
    ? isEn
      ? `${viewCount} Views`
      : `${viewCount}视图实拍`
    : hasAsset
      ? isEn
        ? 'Asset Bound'
        : '已挂载模型'
      : hasBundle
        ? isEn
          ? '2D Ready'
          : '已出图'
        : isEn
          ? `${passedUnits.length}/${units.length} OK`
          : `${passedUnits.length}/${units.length} 通过`;

  const statusText =
    node.status === status && node.statusText
      ? node.statusText
      : status === 'done'
        ? 'PASS'
        : status === 'review'
          ? isEn
            ? 'Review'
            : '待复核'
          : status === 'running'
            ? isEn
              ? 'Running'
              : '执行中'
            : status === 'ready'
              ? readyLabel
              : isEn
                ? 'Idle'
                : '待命';

  const thumb =
    (hasRender ? renderUrls.front || renderUrls.three_quarter || renderUrls[viewKeys[0]] : '') ||
    (hasBundle ? String(tb?.overview_url || tb?.source_url || '') : '') ||
    node.thumb;

  const rows: Array<[string, string]> = [...node.rows];
  if (hasRender && lr?.summary) {
    const s = lr.summary as Record<string, unknown>;
    const faces = Number(s.face_count || 0);
    const quadPct = s.quad_pct != null ? `${s.quad_pct}%` : '-';
    if (faces > 0) {
      rows[0] = [isEn ? 'Live Mesh' : '实测网格', `${faces.toLocaleString()} · ${quadPct} Quad`];
    }
  } else if (hasAsset) {
    rows[0] = [isEn ? 'Asset' : '绑定资产', assetName.slice(0, 22)];
  }
  if (unresolved) {
    const openCnt = (stage.tickets || []).filter(
      (tk) => !['resolved', 'wont_fix'].includes(tk.status || 'open'),
    ).length;
    rows[1] = [isEn ? 'Open Pins' : '待修图钉', `${openCnt}`];
  }

  return {
    ...node,
    status,
    statusText,
    isActiveStage: S.active_stage === node.id,
    thumb,
    rows,
  };
}

function getStageMetricValue(stage: StudioStage | undefined, label: string): string | null {
  const list = Array.isArray(stage?.metrics) ? stage.metrics : [];
  const hit = list.find((m) => m && m.label === label);
  if (!hit) return null;
  const val = String(hit.val ?? '').trim();
  if (!val || val === '-' || val === '—') return null;
  return val;
}

function deriveStageNodeStatus(
  stage: StudioStage | undefined,
  isActive: boolean,
  hasAlert = false,
): GraphNodeModel['status'] {
  const raw = String(stage?.status || 'pending').toLowerCase();
  const openCount = Array.isArray(stage?.tickets)
    ? stage.tickets.filter((tk) => (tk.status || 'open') !== 'resolved').length
    : 0;
  if (hasAlert || raw === 'rejected' || raw === 'review' || openCount > 0) return 'review';
  if (raw === 'passed' || raw === 'done') return 'done';
  if (isActive || raw === 'in_progress' || raw === 'running') return 'running';
  return 'idle';
}

function stageStatusBadgeText(
  stage: StudioStage | undefined,
  isEn: boolean,
  pendingLabel: string,
): string {
  const raw = String(stage?.status || 'pending').toLowerCase();
  if (raw === 'passed' || raw === 'done') return isEn ? 'Passed' : '已签收';
  if (raw === 'rejected') return isEn ? 'Rejected' : '待返修';
  if (raw === 'review') return isEn ? 'Review' : '待复核';
  if (raw === 'in_progress' || raw === 'running') return isEn ? 'Running' : '进行中';
  return pendingLabel;
}

export function buildNodeModels(
  S: StudioServerState,
  st: StudioStage | null,
  customNodes: GraphCustomNode[],
  nodePorts: Record<string, NodePortConfig>,
  edges: GraphEdge[],
  opts: { lang: Lang; briefDraft?: string; modelingProvider?: string },
): GraphNodeModel[] {
  const isEn = opts.lang === 'en';
  const bundle = findTurnaroundBundle(S, st);
  const modJob = findLatestJob(S, 'ai_3d_api');
  const blJob = findLatestJob(S, 'blender_geom');
  const lr = st ? st.latest_render : null;
  const sum = (lr?.summary || {}) as Record<string, unknown>;
  const tickets = st && Array.isArray(st.tickets) ? st.tickets : [];
  const openTickets = tickets.filter((tk) => (tk.status || 'open') !== 'resolved').length;
  const checks = st && Array.isArray(st.gate_checks) ? st.gate_checks : [];
  const passedChecks = checks.filter((c) => c.ok).length;
  const briefVal = (opts.briefDraft || '').trim() || bundle?.brief || '';
  const activeAg = (S.agents || []).find((a) => a.id === S.active_agent);
  const hold = Boolean(S.mcp_dispatch_hold);

  const rawModProvider = modJob?.provider || opts.modelingProvider || 'hunyuan3d';
  const modProviderLabel = MODEL_PROVIDER_NAMES[rawModProvider] || rawModProvider;

  const stShort = st?.short || '-';
  const stLabel = st ? (isEn ? STAGE_EN_MAP[st.id] || st.label : st.label) : '';

  if (S.workflow_preset === 'gaussian_van') {
    const activeId = S.active_stage;
    const g1 = S.stages?.g1_capture;
    const g2 = S.stages?.g2_sfm;
    const g3 = S.stages?.g3_splat;
    const g4 = S.stages?.g4_extract;
    const g5 = S.stages?.g5_deliver;
    const gsBuiltins: Array<Omit<GraphNodeModel, 'ports'>> = [
      {
        id: 'g1_capture',
        code: 'G1',
        accent: '#38bdf8',
        title: isEn ? 'Vintage Van Orbit Capture' : '老式小面包 · 多视角采集',
        status: deriveStageNodeStatus(g1, activeId === 'g1_capture'),
        statusText: stageStatusBadgeText(g1, isEn, isEn ? 'Pending' : '待导入实拍'),
        thumb: '',
        rows: [
          [
            isEn ? 'Frames' : '采集帧数',
            getStageMetricValue(g1, 'Source Frames') || (isEn ? 'Pending (80-150)' : '待导入（80–150 帧）'),
          ],
          [isEn ? 'Coverage' : '覆盖角度', getStageMetricValue(g1, 'Coverage') || (isEn ? 'Pending' : '待检测')],
        ],
        actions: [
          { label: isEn ? 'Select G1' : '切到采集', act: 'mod_stage:g1_capture:turnaround2d', primary: true },
        ],
      },
      {
        id: 'g2_sfm',
        code: 'G2',
        accent: '#a78bfa',
        title: isEn ? 'COLMAP / SfM Calibration' : 'COLMAP 位姿与稀疏点云',
        status: deriveStageNodeStatus(g2, activeId === 'g2_sfm'),
        statusText: stageStatusBadgeText(g2, isEn, isEn ? 'Pending' : '待标定'),
        thumb: '',
        rows: [
          [isEn ? 'Registered' : '注册机位', getStageMetricValue(g2, 'Registered Cams') || (isEn ? 'Pending' : '待求解')],
          [isEn ? 'Reproj Err' : '重投影误差', getStageMetricValue(g2, 'Reproj Error') || (isEn ? 'Pending' : '待检测')],
        ],
        actions: [
          { label: isEn ? 'Open G2' : '切到标定', act: 'mod_stage:g2_sfm:nodegraph', primary: true },
        ],
      },
      {
        id: 'g3_splat',
        code: 'G3',
        accent: '#c084fc',
        title: isEn ? '3D Gaussian Splatting' : '3DGS 高斯泼溅训练',
        status: deriveStageNodeStatus(g3, activeId === 'g3_splat'),
        statusText: stageStatusBadgeText(g3, isEn, isEn ? 'Pending' : '待训练'),
        thumb: '',
        rows: [
          [isEn ? 'PSNR' : '重建 PSNR', getStageMetricValue(g3, 'PSNR') || (isEn ? 'Pending' : '待训练')],
          [isEn ? 'Floaters' : '浮空噪点', getStageMetricValue(g3, 'Floaters') || (isEn ? 'Pending' : '待清理')],
        ],
        actions: [
          { label: isEn ? 'Van Preview' : 'WebGL2 小面包', act: 'mod_stage:g3_splat:viewport3d:van', primary: true },
        ],
      },
      {
        id: 'g4_extract',
        code: 'G4',
        accent: '#f59e0b',
        title: isEn ? 'Surface Extraction & Patch' : '网格提取与漆面补洞',
        status: deriveStageNodeStatus(g4, activeId === 'g4_extract'),
        statusText: stageStatusBadgeText(g4, isEn, isEn ? 'Pending' : '待提取'),
        thumb: '',
        rows: [
          [isEn ? 'Method' : '提取方式', getStageMetricValue(g4, 'Surface Method') || (isEn ? 'Pending' : '待提取')],
          [isEn ? 'Glass/Base' : '玻璃/封底', getStageMetricValue(g4, 'Glass / Chrome') || (isEn ? 'Pending' : '待修补')],
        ],
        actions: [
          { label: isEn ? 'Inspect 3D' : '3D 检视', act: 'mod_stage:g4_extract:viewport3d:van', primary: true },
        ],
      },
      {
        id: 'g5_deliver',
        code: 'G5',
        accent: '#34d399',
        title: isEn ? 'Blender Audit & Release' : '无头实拍复核与交付',
        status: deriveStageNodeStatus(g5, activeId === 'g5_deliver'),
        statusText: stageStatusBadgeText(g5, isEn, isEn ? 'Pending' : '待验收'),
        thumb: g5?.latest_render?.urls?.front || '',
        rows: [
          [isEn ? 'Audit' : '实拍复核', getStageMetricValue(g5, 'Lighting Check') || (isEn ? 'Pending' : '待实拍')],
          [isEn ? 'Export Pack' : '交付产物', getStageMetricValue(g5, 'Export Pack') || (isEn ? 'Pending' : '待打包')],
        ],
        actions: [
          { label: isEn ? 'Live Render' : '无头实拍', act: 'mod_stage:g5_deliver:blender_live', primary: true },
        ],
      },
    ];
    return gsBuiltins.map((n) => ({
      ...enrichStageNode(n, S, isEn),
      isCustom: false,
      ports: resolvePortsForNode(nodePorts, n.id),
    }));
  }

  if (S.workflow_preset === 'modular_7' || S.workflow_preset === 'agent_scratch') {
    const units = Array.isArray(S.modular_units) ? S.modular_units : [];
    const alertUnits = units.filter((u) => u.status === 'alert');
    const passedUnits = units.filter((u) => u.status === 'passed').length;
    const unitsWithLoops = units.filter((u) => Number(u.seam_loops) > 0).length;
    const activeId = S.active_stage;

    const m1 = S.stages?.m1_turnaround;
    const m2 = S.stages?.m2_hidden;
    const m3 = S.stages?.m3_units;
    const m4 = S.stages?.m4_model;
    const m5 = S.stages?.m5_assemble;
    const m6 = S.stages?.m6_heatmap;
    const m7 = S.stages?.m7_repair;

    const m1Bundle = m1?.turnaround_bundle || bundle;
    const m4Sum = (m4?.latest_render?.summary || {}) as Record<string, unknown>;
    const m4QuadPct = typeof m4Sum.quad_pct === 'number' ? m4Sum.quad_pct : null;
    const m6Passed = m6?.status === 'passed' || m6?.status === 'done';
    const m7Passed = m7?.status === 'passed' || m7?.status === 'done';

    const measuredStretches = units
      .filter((u) => u.status === 'passed' && typeof u.stretch === 'number' && Number.isFinite(u.stretch) && u.stretch > 0)
      .map((u) => Number(u.stretch));
    const maxPassedStretch = measuredStretches.length > 0 ? Math.max(...measuredStretches) : null;
    const m6PeakMetric = getStageMetricValue(m6, 'Peak Stretch');
    const m6PeakDisplay =
      alertUnits.length > 0
        ? `${alertUnits[0].stretch}× (!)`
        : m6PeakMetric
          ? m6PeakMetric
          : m6Passed && maxPassedStretch !== null
            ? `${maxPassedStretch.toFixed(2)}× OK`
            : m6Passed
              ? isEn
                ? 'Verified'
                : '已验收'
              : isEn
                ? 'Pending'
                : '待检测';

    const modBuiltins: Array<Omit<GraphNodeModel, 'ports'>> = [
      {
        id: 'm1_turnaround',
        code: 'M1',
        accent: '#e5b82e',
        title: isEn ? 'Turnaround Sheet' : '三视图定型',
        status: deriveStageNodeStatus(m1, activeId === 'm1_turnaround'),
        statusText:
          m1?.status === 'passed' || m1?.status === 'done'
            ? isEn
              ? 'Passed'
              : '已签收'
            : m1Bundle
              ? isEn
                ? 'Sliced'
                : '已切图'
              : stageStatusBadgeText(m1, isEn, isEn ? 'Step 1' : '步骤 1'),
        thumb: m1Bundle ? String(m1Bundle.overview_url || m1Bundle.source_url || '') : '',
        rows: [
          [isEn ? 'Pose' : '标准姿态', '40° A-Pose'],
          [
            isEn ? 'Views' : '正交切片',
            m1Bundle ? `${(m1Bundle.views || []).length} / 3` : isEn ? 'Pending' : '待导入',
          ],
        ],
        actions: [
          { label: isEn ? 'Open 2D' : '打开三视图', act: 'mod_stage:m1_turnaround:turnaround2d', primary: true },
          { label: isEn ? 'Upload' : '上传', act: 'upload_2d' },
        ],
      },
      {
        id: 'm2_hidden',
        code: 'M2',
        accent: '#e06b26',
        title: isEn ? 'ImageGen Hidden / UV Die-Cut' : 'ImageGen 隐藏结构 / UV 刀图',
        status: deriveStageNodeStatus(m2, activeId === 'm2_hidden'),
        statusText: stageStatusBadgeText(m2, isEn, isEn ? 'Die-Cut' : '刀版打样'),
        thumb: '',
        rows: [
          [isEn ? 'UV Die-Cut' : 'UV 刀版图', getStageMetricValue(m2, 'UV Die-Cut') || 'Auto ImageGen'],
          [isEn ? 'HD Reproj' : '高清反投', getStageMetricValue(m2, 'HD Reproject') || 'Default ON'],
        ],
        actions: [
          { label: isEn ? 'Complete' : '去补全/刀图', act: 'mod_stage:m2_hidden:turnaround2d', primary: true },
        ],
      },
      {
        id: 'm3_units',
        code: 'M3',
        accent: '#4b9349',
        title: isEn ? 'Minimal Modeling Units' : '最小建模单元拆分',
        status: deriveStageNodeStatus(m3, activeId === 'm3_units'),
        statusText:
          units.length > 0
            ? `${units.length} ${isEn ? 'units' : '单元'}`
            : stageStatusBadgeText(m3, isEn, isEn ? 'Pending' : '待拆分'),
        thumb: '',
        rows: [
          [
            isEn ? 'Anchor' : '冻结骨架',
            getStageMetricValue(m3, 'R0 Skeleton') || (units.length > 0 ? 'R0 Skeleton' : isEn ? 'Pending' : '待锁定'),
          ],
          [
            isEn ? 'Boundary' : '边界接口环',
            getStageMetricValue(m3, 'Interface Rings') ||
              (units.length > 0
                ? `${unitsWithLoops}/${units.length} ${isEn ? 'bound' : '已绑定'}`
                : isEn
                  ? 'Pending'
                  : '待拆分'),
          ],
        ],
        actions: [
          { label: isEn ? 'Explode 3D' : 'WebGL 拆解视图', act: 'mod_stage:m3_units:viewport3d:seam:55:0', primary: true },
        ],
      },
      {
        id: 'm4_model',
        code: 'M4',
        accent: '#0e8f8b',
        title: isEn ? 'Independent Quad Modeling' : '独立四边面建模',
        status: deriveStageNodeStatus(m4, activeId === 'm4_model'),
        statusText: getStageMetricValue(m4, 'Route Winner') || stageStatusBadgeText(m4, isEn, isEn ? 'Pending' : '待建模'),
        thumb: m4?.latest_render?.urls?.front || '',
        rows: [
          [
            isEn ? 'Quad Ratio' : '四边面率',
            getStageMetricValue(m4, 'Quad Ratio') ||
              (m4QuadPct !== null ? `${m4QuadPct}%` : isEn ? 'Pending' : '待实测'),
          ],
          [
            isEn ? 'Cavity' : '袖腔验收',
            getStageMetricValue(m4, 'Cavity Open') || (isEn ? 'Pending' : '待检测'),
          ],
        ],
        actions: [
          { label: isEn ? 'Clay View' : '白模检视', act: 'mod_stage:m4_model:viewport3d:clay:15:45', primary: true },
          { label: isEn ? 'Blender' : '无头实拍', act: 'run_blender' },
        ],
      },
      {
        id: 'm5_assemble',
        code: 'M5',
        accent: '#2456b0',
        title: isEn ? 'Seam Ring Assembly' : '接口环拼接总装',
        status: deriveStageNodeStatus(m5, activeId === 'm5_assemble'),
        statusText:
          units.length > 0
            ? `${passedUnits}/${units.length}`
            : stageStatusBadgeText(m5, isEn, isEn ? 'Pending' : '待总装'),
        thumb: '',
        rows: [
          [isEn ? 'Seam Gap' : '共边间隙', getStageMetricValue(m5, 'Seam Loop Gap') || (isEn ? 'Pending' : '待测')],
          [isEn ? 'Cross-Clip' : '跨件穿插', getStageMetricValue(m5, 'Cross-Clip') || (isEn ? 'Pending' : '待测')],
        ],
        actions: [
          { label: isEn ? 'Seam View' : '接缝高亮', act: 'mod_stage:m5_assemble:viewport3d:seam:0:0', primary: true },
        ],
      },
      {
        id: 'm6_heatmap',
        code: 'M6',
        accent: '#6d4ec2',
        title: isEn ? 'Dynamic Stretch Heatmap' : '动态形变热力图',
        status: deriveStageNodeStatus(m6, activeId === 'm6_heatmap', alertUnits.length > 0),
        statusText:
          alertUnits.length > 0
            ? isEn
              ? `${alertUnits.length} Red Zone`
              : `${alertUnits.length} 红区`
            : m6Passed
              ? 'PASS'
              : stageStatusBadgeText(m6, isEn, isEn ? 'Pending' : '待检测'),
        thumb: '',
        rows: [
          [
            isEn ? 'Pose' : '极限姿态',
            getStageMetricValue(m6, 'Critical Frame') || (isEn ? 'Pending ROM' : '待跑极限姿态'),
          ],
          [isEn ? 'Peak Stretch' : '峰值拉伸', m6PeakDisplay],
        ],
        actions: [
          { label: isEn ? 'Live Heatmap' : '动态热力图', act: 'mod_stage:m6_heatmap:viewport3d:heat:0:85', primary: true },
          { label: isEn ? 'Pin Red Zone' : '打红区钉', act: 'open_pin' },
        ],
      },
      {
        id: 'm7_repair',
        code: 'M7',
        accent: '#d63b2f',
        title: isEn ? 'Targeted Local Repair' : '局部外科返修',
        status: deriveStageNodeStatus(m7, activeId === 'm7_repair', alertUnits.length > 0),
        statusText:
          alertUnits.length > 0
            ? isEn
              ? `${alertUnits.length} Open`
              : `${alertUnits.length} 待修`
            : m7Passed
              ? isEn
                ? 'Verified'
                : '已复验'
              : activeId === 'm7_repair'
                ? activeAg
                  ? activeAg.name.slice(0, 12)
                  : 'Agent'
                : stageStatusBadgeText(m7, isEn, isEn ? 'Standby' : '待命'),
        thumb: '',
        rows: [
          [
            isEn ? 'Open Errata' : '待修红区',
            getStageMetricValue(m7, 'Open Errata') ||
              (alertUnits.length > 0 ? String(alertUnits.length) : m7Passed ? '0' : isEn ? 'Pending' : '待检'),
          ],
          [isEn ? 'Loop' : '闭环复验', 'M7 → M6'],
        ],
        actions: [
          { label: isEn ? 'Open Repair' : '去局部返修', act: 'mod_stage:m7_repair:viewport3d:heat:0:85', primary: true },
          { label: isEn ? 'Approve' : '签收锁定', act: 'open_gate' },
        ],
      },
    ];
    return modBuiltins.map((n) => ({
      ...enrichStageNode(n, S, isEn),
      isCustom: false,
      ports: resolvePortsForNode(nodePorts, n.id),
    }));
  }

  const builtins: Array<Omit<GraphNodeModel, 'ports'>> = [
    {
      id: 'n_brief',
      code: 'N1',
      accent: '#a78bfa',
      title: isEn ? 'Brief & 125+ Glossary' : '简报与 125+ 术语库',
      status: briefVal ? 'done' : 'idle',
      statusText: briefVal ? (isEn ? 'Ready' : '已填写') : (isEn ? 'Draft' : '待输入'),
      thumb: '',
      rows: [
        [isEn ? 'Glossary' : '内置词库', '125 terms'],
        [
          isEn ? 'Brief' : '当前简报',
          briefVal ? `${briefVal.slice(0, 18)}${briefVal.length > 18 ? '…' : ''}` : (isEn ? 'Empty' : '未填写'),
        ],
      ],
      actions: [
        { label: isEn ? 'Glossary (K)' : '查术语 (K)', act: 'open_glossary', primary: true },
        { label: isEn ? 'Edit Brief' : '写简报', act: 'open_2d' },
      ],
    },
    {
      id: 'n_turnaround',
      code: 'N2',
      accent: '#38bdf8',
      title: isEn ? '2D Turnaround Studio' : '2D 三视图制造工坊',
      status: bundle ? (bundle.ready_for_3d ? 'done' : 'review') : 'idle',
      statusText: bundle
        ? bundle.ready_for_3d
          ? isEn
            ? '3D Ready'
            : '体检通过'
          : isEn
            ? 'Review'
            : '待核验'
        : isEn
          ? 'Pending'
          : '待上传',
      thumb: bundle ? String(bundle.overview_url || bundle.source_url || '') : '',
      rows: [
        [isEn ? 'Views' : '切片数量', bundle ? `${(bundle.views || []).length} / 3` : '0 / 3'],
        [
          isEn ? 'White BG' : '白底纯度',
          bundle?.preflight && typeof bundle.preflight.white_bg_ratio === 'number'
            ? `${Math.round(bundle.preflight.white_bg_ratio * 100)}%`
            : '-',
        ],
      ],
      actions: [
        { label: isEn ? 'Upload / Slice' : '上传切图', act: 'upload_2d', primary: true },
        { label: isEn ? 'Open 2D' : '打开 2D', act: 'open_2d' },
      ],
    },
    {
      id: 'n_modeling',
      code: 'N3',
      accent: '#f59e0b',
      title: isEn ? 'AI 3D Modeling API' : 'AI 3D 建模接口',
      status: modJob
        ? modJob.status === 'running'
          ? 'running'
          : modJob.status === 'completed'
            ? 'done'
            : 'review'
        : 'idle',
      statusText: modJob ? modJob.status : (isEn ? 'Standby' : '待命'),
      thumb: '',
      progress: modJob?.progress && typeof modJob.progress.percent === 'number' ? modJob.progress.percent : null,
      rows: [
        [isEn ? 'Provider' : '模型通道', modProviderLabel],
        ['External ID', modJob?.external_id ? modJob.external_id.slice(0, 14) : '-'],
      ],
      actions: [
        { label: isEn ? 'Run / Dry-Run' : '预演/生成 3D', act: 'run_3d', primary: true },
        { label: isEn ? 'Monitor' : '看进度', act: 'open_monitor' },
      ],
    },
    {
      id: 'n_blender',
      code: 'N4',
      accent: '#5b69f5',
      title: isEn ? 'Headless Blender & Retopo' : '无头 Blender 实拍与拓扑',
      status: blJob?.status === 'running' ? 'running' : lr ? 'done' : 'idle',
      statusText:
        blJob?.status === 'running'
          ? isEn
            ? 'Running'
            : '渲染中'
          : lr
            ? isEn
              ? 'Rendered'
              : '已实拍'
            : S.blender?.available
              ? isEn
                ? 'Ready'
                : '就绪'
              : isEn
                ? 'Missing'
                : '未配置',
      thumb: lr?.urls?.front ? lr.urls.front : '',
      rows: [
        [isEn ? 'Faces / Quad' : '面数 / 四边', lr ? `${sum.face_count || 0} · ${sum.quad_pct || 0}%` : '-'],
        ['Cycles', S.blender?.cycles_device || 'AUTO'],
      ],
      actions: [
        { label: isEn ? 'Live Render' : '无头实拍', act: 'run_blender', primary: true },
        { label: isEn ? 'Inspect' : '看实拍图', act: 'open_live' },
      ],
    },
    {
      id: 'n_mcp_pins',
      code: 'N5',
      accent: '#ec4899',
      title: isEn ? 'Visual Pins & MCP Agent' : '视觉打点与 MCP 协同',
      status: hold ? 'running' : openTickets > 0 ? 'review' : tickets.length > 0 ? 'done' : 'idle',
      statusText: hold ? 'HOLD' : openTickets > 0 ? `${openTickets} open` : (isEn ? 'Synced' : '已同步'),
      thumb: '',
      rows: [
        [isEn ? 'Active Agent' : '当前引擎', activeAg ? activeAg.name : S.active_agent],
        [isEn ? 'Pin Tickets' : '图钉工单', `${tickets.length} (${openTickets} open)`],
      ],
      actions: [
        { label: isEn ? 'Pin Mode (P)' : '去打图钉', act: 'open_pin', primary: true },
        { label: isEn ? 'MCP Stream' : 'MCP 监控', act: 'open_monitor' },
      ],
    },
    {
      id: 'n_gate',
      code: 'N6',
      accent: '#34d399',
      title: isEn ? 'Approval Gate & Delivery' : '人工审核门与锁定交付',
      status:
        st && (st.status === 'passed' || st.status === 'done')
          ? 'done'
          : checks.length && passedChecks === checks.length
            ? 'review'
            : 'idle',
      statusText:
        st && (st.status === 'passed' || st.status === 'done')
          ? isEn
            ? 'Locked'
            : '已锁定'
          : `${passedChecks}/${checks.length}`,
      thumb: '',
      rows: [
        [isEn ? 'Stage' : '当前阶段', `${stShort}${stLabel ? ` · ${stLabel}` : ''}`],
        [isEn ? 'Snapshots' : '回滚快照', `${(st?.snapshots || []).length}`],
      ],
      actions: [
        { label: isEn ? 'Approve' : '验收锁定', act: 'approve_gate', primary: true },
        { label: isEn ? 'Open Gate' : '看审核门', act: 'open_gate' },
      ],
    },
  ];

  const skillCatalog = Array.isArray(S.skill_nodes) ? S.skill_nodes : [];
  const skillById: Record<string, SkillNodeInfo> = Object.fromEntries(skillCatalog.map((item) => [item.id, item]));

  const customs: Array<Omit<GraphNodeModel, 'ports'>> = customNodes.map((cn) => {
    const ports = resolvePortsForNode(nodePorts, cn.id);
    const inLinks = edges.filter((e) => e.to === cn.id).length;
    const outLinks = edges.filter((e) => e.from === cn.id).length;
    const sk = cn.skill_id ? skillById[cn.skill_id] : null;
    if (sk) {
      const docNames = (sk.skill_docs || []).map((d) => d.short_name).filter(Boolean);
      const primaryDoc = docNames[docNames.length - 1] || 'SKILL.md';
      return {
        id: cn.id,
        code: cn.code || sk.code || 'SK',
        accent: cn.accent || sk.accent || '#5b69f5',
        title: isEn ? sk.name_en || cn.title : sk.name_zh || cn.title,
        status: inLinks + outLinks > 0 ? 'done' : 'review',
        statusText: 'SKILL',
        isCustom: true,
        isSkill: true,
        skillId: sk.id,
        endpoint: primaryDoc,
        thumb: '',
        rows: [
          ['Skill', primaryDoc],
          [isEn ? 'Mode' : '模式', isEn ? 'Agent reads Skill' : '模型读 Skill 修复'],
        ],
        actions: [
          { label: isEn ? 'Run Skill Repair' : '读 Skill 修复', act: `run_skill:${cn.id}`, primary: true },
          { label: isEn ? 'Read Skill' : '看手册', act: `view_skill:${cn.id}` },
        ],
      };
    }
    return {
      id: cn.id,
      code: cn.code || 'C',
      accent: cn.accent || '#38bdf8',
      title: cn.title || (isEn ? 'Custom Node' : '自定义节点'),
      status: inLinks + outLinks > 0 ? 'done' : 'idle',
      statusText:
        inLinks + outLinks > 0
          ? isEn
            ? `${inLinks} in / ${outLinks} out`
            : `${inLinks}入/${outLinks}出`
          : isEn
            ? 'Custom'
            : '自定义',
      isCustom: true,
      endpoint: cn.endpoint || cn.note || '',
      thumb: '',
      rows: [[isEn ? 'Ports' : '接入点', `${ports.inputs.length} IN · ${ports.outputs.length} OUT`]],
      actions: [
        { label: isEn ? '+ Port' : '+ 接入点', act: `add_port:${cn.id}` },
        { label: isEn ? 'Edit' : '编辑', act: `edit_node:${cn.id}` },
      ],
    };
  });

  return [...builtins, ...customs].map((n) => ({
    ...n,
    ports: resolvePortsForNode(nodePorts, n.id),
  }));
}

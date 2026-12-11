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
  status: 'idle' | 'running' | 'review' | 'done';
  statusText: string;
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
};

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
  const def = DEFAULT_PORTS[nodeId];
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

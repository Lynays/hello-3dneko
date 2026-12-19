export type Lang = 'zh' | 'en';
export type ThemeMode = 'dark' | 'light';
export type WorkflowPreset = 'classic_3' | 'gaussian_van' | 'agent_scratch' | 'lifecycle_5' | 'modular_7';
export type CenterMode = 'nodegraph' | 'turnaround2d' | 'blender_live' | 'viewport3d';
export type RightTab = 'dispatch' | 'gate' | 'stream' | 'glossary' | 'memory';
export type MonitorFilter = 'all' | 'mcp' | 'logs';
export type EffortLevel = '' | 'low' | 'medium' | 'high' | 'xhigh' | 'ultra' | 'max' | 'infinite';
export type TicketStatus = 'open' | 'in_progress' | 'resolved' | 'wont_fix';
export type StageKind =
  | 'concept_2d'
  | 'model_3d'
  | 'mesh_qc'
  | 'texture_polish'
  | 'export_qc'
  | 'hidden_structure'
  | 'unit_split'
  | 'unit_model'
  | 'unit_assemble'
  | 'dynamic_heatmap'
  | 'gs_capture'
  | 'gs_sfm'
  | 'gs_splat'
  | 'gs_extract'
  | 'gs_deliver'
  | 'local_repair';

export interface ModularUnit {
  id: string;
  name: string;
  name_en?: string;
  anchor?: string;
  quads?: number;
  seam_loops?: number;
  has_stretch?: boolean;
  stretch?: number;
  status: 'pending' | 'modeling' | 'assembled' | 'alert' | 'passed' | string;
  note?: string;
}

export type ModelingProviderId =
  | 'hunyuan3d'
  | 'tripo3d'
  | 'meshy'
  | 'rodin_cli'
  | 'generic_http';

export type CredentialProviderId = ModelingProviderId | 'image_2d';

export interface CredentialFieldInfo {
  set: boolean;
  secret: boolean;
  masked?: string;
  value?: string;
}

export type CredentialsSummary = Partial<
  Record<CredentialProviderId, Record<string, CredentialFieldInfo>>
>;

export interface ModelingProviderInfo {
  id: string;
  name?: string;
  name_zh?: string;
  name_en?: string;
  available: boolean;
  protocol?: string;
  reason?: string;
  [key: string]: unknown;
}

export interface SkillDocSummary {
  path: string;
  short_name: string;
  exists: boolean;
  size?: number;
}

export interface SkillPortSpec {
  id: string;
  label: string;
  dtype: string;
}

export interface SkillNodeInfo {
  id: string;
  code: string;
  category: string;
  accent: string;
  name_zh: string;
  name_en: string;
  summary_zh: string;
  summary_en: string;
  cli_template: string;
  skill_files: string[];
  skill_docs: SkillDocSummary[];
  recommended_stage: string;
  inputs: SkillPortSpec[];
  outputs: SkillPortSpec[];
  connect_from: [string, string];
  connect_to: [string, string];
  gates_zh: string;
  gates_en: string;
}

export interface SkillReadDocument {
  path: string;
  rel_path?: string;
  short_name: string;
  exists: boolean;
  content: string;
  truncated?: boolean;
}

export interface SkillReadResponse {
  skill: SkillNodeInfo;
  documents: SkillReadDocument[];
  repair_prompt_preview?: string;
}

export interface Ticket {
  id: string;
  part: string;
  pose: string;
  yaw: number;
  pitch: number;
  x: number;
  y: number;
  note: string;
  status: TicketStatus;
  resolution: string;
  author: string;
  checked: boolean;
  created_at: string;
  updated_at: string;
}

export interface StageMetric {
  label: string;
  val: string;
  ref: string;
  ok: boolean;
}

export interface GateCheck {
  text: string;
  ok: boolean;
}

export interface StageSnapshot {
  id: string;
  label: string;
  time: string;
  asset_path?: string;
  external_id?: string;
  [key: string]: unknown;
}

export interface RenderBundle {
  run_id: string;
  source: string | null;
  blender_version: string | null;
  cycles_device: string | null;
  elapsed_seconds: number | null;
  summary: Record<string, unknown>;
  parts: Array<Record<string, unknown>>;
  urls: Record<string, string>;
  rendered_at: string;
}

export interface TurnaroundView {
  role?: string;
  name?: string;
  view?: string;
  label?: string;
  path?: string;
  url?: string;
  [key: string]: unknown;
}

export interface TurnaroundPreflightCheck {
  label: string;
  val: string;
  ok: boolean;
}

export interface TurnaroundBundle {
  run_id?: string;
  brief?: string;
  pose_preset?: string;
  source_url?: string;
  overview_url?: string;
  ready_for_3d?: boolean;
  preflight?: {
    white_bg_ratio?: number;
    checks?: TurnaroundPreflightCheck[];
    [key: string]: unknown;
  };
  views?: TurnaroundView[];
  contact_sheet_url?: string;
  white_bg_pct?: number;
  [key: string]: unknown;
}

export interface TriageSummary {
  run_id: string;
  schema_version: string;
  source_path: string;
  work_dir: string;
  mesh_count: number;
  total_faces_raw: number;
  shells_welded: number;
  welded_non_manifold_edges: number;
  has_existing_uv: boolean;
  asset_tags: string[];
  recommended_retopo_route: string;
  routes_by_part: Record<string, string>;
  route_counts: Record<string, number>;
  available_backends: Record<string, unknown>;
  triaged_at: string;
}

export interface StudioStage {
  id: string;
  short: string;
  label: string;
  title: string;
  note: string;
  kind: StageKind | string;
  asset_path: string;
  status: string;
  status_text: string;
  default_yaw: number;
  default_pitch: number;
  default_pose: string;
  metrics: StageMetric[];
  snapshots: StageSnapshot[];
  tickets: Ticket[];
  gate_checks: GateCheck[];
  latest_render: RenderBundle | null;
  latest_triage: TriageSummary | null;
  turnaround_bundle: TurnaroundBundle | null;
  approval_blocker?: string;
}

export interface StudioAgent {
  id: string;
  name: string;
  kind: string;
  protocol: string;
  command?: string;
  desc?: string;
  builtin: boolean;
  available: boolean;
  models?: string[];
  official_models?: string[];
  probed_models?: string[];
  effort_levels?: string[];
  supported_efforts?: string[];
  resolved_label?: string;
  endpoint?: string;
  [key: string]: unknown;
}

export interface BlenderInfo {
  available: boolean;
  executable_label: string;
  version: string;
  cycles_device: string;
  compute_device_type?: string;
  python_version?: string;
  probed: boolean;
  last_probe_at: string | null;
}

export interface OnboardingChecks {
  blender_ok: boolean;
  agent_ok: boolean;
  ready: boolean;
}

export interface HandshakeInfo {
  ok: boolean;
  agent_id: string;
  agent_name: string;
  latency_ms: number;
  reply: string;
  tested_at?: string;
}

export interface StudioJob {
  id: string;
  kind: string;
  category: string;
  provider: string;
  source: string;
  external_id: string;
  stage_id?: string;
  status: string;
  started_at?: string;
  finished_at?: string | null;
  input_path?: string;
  work_dir?: string;
  output_asset?: string;
  progress: {
    phase: string;
    percent?: number;
    detail?: string;
    [key: string]: unknown;
  };
  result?: unknown;
  error?: string | null;
  log_tail?: string[];
  [key: string]: unknown;
}

export interface LogEntry {
  ts: string;
  tag: string;
  msg: string;
}

export interface McpActivityEntry {
  call_id: string;
  ts: string;
  tool_name: string;
  stage_id: string;
  status: string;
  duration_ms: number;
  linked_job_id: string;
  args_summary: string;
  result_summary: string;
}

export interface CircuitBreakerStatus {
  tripped: boolean;
  consecutive_failures: number;
  max_consecutive_failures?: number;
  [key: string]: unknown;
}

export interface GraphPort {
  id: string;
  label: string;
  kind?: string;
  [key: string]: unknown;
}

export interface GraphCustomNode {
  id: string;
  code: string;
  title: string;
  category?: string;
  accent: string;
  endpoint?: string;
  note?: string;
  skill_id?: string;
  cli_template?: string;
}

export interface GraphEdge {
  id: string;
  from: string;
  fromPort: string;
  to: string;
  toPort: string;
  label?: string;
  loop?: boolean;
  custom?: boolean;
}

export interface GraphLayout {
  workflow_preset?: string;
  nodes: Record<string, { x: number; y: number }>;
  custom_nodes: GraphCustomNode[];
  node_ports: Record<string, { inputs?: GraphPort[]; outputs?: GraphPort[] }>;
  edges: GraphEdge[];
  edges_customized: boolean;
  custom_edges: GraphEdge[];
}

export interface StudioServerState {
  workflow_preset: WorkflowPreset | string;
  active_stage: string;
  active_agent: string;
  active_models: Record<string, string>;
  active_efforts: Record<string, string>;
  lang: Lang;
  onboarding_completed: boolean;
  onboarding_checks: OnboardingChecks;
  blender: BlenderInfo;
  agents: StudioAgent[];
  stages: Record<string, StudioStage>;
  modular_units?: ModularUnit[];
  active_unit_id?: string;
  turnaround_presets: Record<string, unknown>;
  modeling_providers: ModelingProviderInfo[];
  credentials_summary: CredentialsSummary;
  skill_nodes: SkillNodeInfo[];
  logs: LogEntry[];
  mcp_queue_len: number;
  mcp_dispatch_hold: boolean;
  memory_sandbox?: boolean;
  memory_enabled?: boolean;
  pipeline_defaults?: {
    uv_hd_reprojection?: boolean;
    imggen_uv_diecut_sheet?: boolean;
    studio_live_showcase?: boolean;
  };
  mcp_activity: McpActivityEntry[];
  graph_layout: GraphLayout;
  circuit_breaker: CircuitBreakerStatus;
  last_handshake: HandshakeInfo | null;
  active_jobs: StudioJob[];
}

export interface GlossaryItem {
  id?: string;
  term_zh?: string;
  term_en: string;
  category?: string;
  domain: string;
  visual_cue?: string;
  mechanism?: string;
  qa_hint?: string;
  prompt_token?: string;
  definition_zh?: string;
  definition_en?: string;
  prompt_snippet?: string;
  [key: string]: unknown;
}

export interface GlossaryCategoryInfo {
  id: string;
  index: number;
  title_zh: string;
  title_en: string;
}

export interface GlossaryPresetInfo {
  id: string;
  title_zh: string;
  title_en: string;
  prompt_template: string;
}

export interface GlossarySearchResponse {
  total_catalog: number;
  matched: number;
  categories: Array<GlossaryCategoryInfo | string>;
  domains: string[];
  presets: Array<GlossaryPresetInfo & { label_zh?: string; label_en?: string; snippet?: string; [key: string]: unknown }>;
  items: GlossaryItem[];
}

export interface HealthResponse {
  ok: boolean;
  status: string;
  service: string;
  version: string;
}

export interface BackendInfo {
  isDesktop: boolean;
  baseUrl: string;
  displayUrl: string;
  mcpUrl: string;
  sessionAuth: string;
  workspaceDir?: string;
}

export interface SSEEventMap {
  state: StudioServerState | null;
  render_complete: { stage_id: string; render: RenderBundle } | null;
  log: LogEntry | null;
  mcp_activity: McpActivityEntry | null;
  job: StudioJob | null;
  turnaround_ready: Record<string, unknown> | null;
}

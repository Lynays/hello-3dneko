import type {
  BlenderInfo,
  CredentialProviderId,
  CredentialsSummary,
  GlossarySearchResponse,
  GraphLayout,
  HandshakeInfo,
  HealthResponse,
  ModelingProviderInfo,
  ModularUnit,
  SkillReadResponse,
  StudioAgent,
  StudioJob,
  StudioServerState,
  StudioStage,
  Ticket,
} from '../types/studio';
import { buildAuthHeaders } from './apiBase';
import { resolveApiUrl } from './urlResolver';

export async function api<T = unknown>(path: string, opts: RequestInit = {}): Promise<T> {
  const url = resolveApiUrl(path);
  const extraHeaders =
    opts.headers && typeof opts.headers === 'object' && !Array.isArray(opts.headers)
      ? (opts.headers as Record<string, string>)
      : {};
  const res = await fetch(url, {
    ...opts,
    headers: buildAuthHeaders({
      'Content-Type': 'application/json',
      ...extraHeaders,
    }),
  });
  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data?.error || `HTTP ${res.status}`);
  }
  return data;
}

const post = <T = unknown>(path: string, body: unknown = {}) =>
  api<T>(path, { method: 'POST', body: JSON.stringify(body) });

const patch = <T = unknown>(path: string, body: unknown = {}) =>
  api<T>(path, { method: 'PATCH', body: JSON.stringify(body) });

const del = <T = unknown>(path: string) => api<T>(path, { method: 'DELETE' });

export const StudioAPI = {
  getHealth: () => api<HealthResponse>('/api/health'),
  getState: () => api<StudioServerState>('/api/state'),
  setPreferences: (payload: {
    lang?: 'zh' | 'en';
    agent_id?: string;
    model?: string;
    effort?: string;
  }) => post<StudioServerState>('/api/preferences', payload),

  completeOnboarding: () => post<StudioServerState>('/api/onboarding/complete', {}),
  resetOnboarding: () => post<StudioServerState>('/api/onboarding/reset', {}),

  selectStage: (stageId: string) => post<StudioServerState>('/api/stage/select', { stage_id: stageId }),
  createStage: (payload: { title?: string; name?: string; note?: string }) =>
    post<StudioStage>('/api/stages', payload),
  updateStage: (stageId: string, payload: { title?: string; note?: string }) =>
    patch<StudioStage>(`/api/stages/${encodeURIComponent(stageId)}`, payload),
  deleteStage: (stageId: string) =>
    del<{ deleted: string; active_stage: string }>(`/api/stages/${encodeURIComponent(stageId)}`),
  applyWorkflowPreset: (preset: string) => post<StudioServerState>('/api/workflow/preset', { preset }),

  upsertModularUnit: (payload: Partial<ModularUnit> & { name?: string }) =>
    post<{ unit: ModularUnit; state: StudioServerState }>('/api/modular/units', payload),
  selectModularUnit: (unitId: string) =>
    post<StudioServerState>('/api/modular/units/select', { unit_id: unitId }),
  deleteModularUnit: (unitId: string) =>
    del<StudioServerState>(`/api/modular/units/${encodeURIComponent(unitId)}`),
  fetchStageGlb: async (stageId: string): Promise<ArrayBuffer | null> => {
    const url = resolveApiUrl(`/api/stage/glb/${encodeURIComponent(stageId)}`);
    const res = await fetch(url, { headers: buildAuthHeaders() });
    if (!res.ok) return null;
    return res.arrayBuffer();
  },
  fetchStageAsset: async (stageId: string): Promise<{ blob: Blob; filename: string } | null> => {
    const url = resolveApiUrl(`/api/stage/asset/${encodeURIComponent(stageId)}`);
    const res = await fetch(url, { headers: buildAuthHeaders() });
    if (!res.ok) return null;
    const disp = res.headers.get('Content-Disposition') || '';
    const utf8Match = /filename\*=UTF-8''([^;]+)/i.exec(disp);
    const asciiMatch = /filename="([^"]+)"/i.exec(disp);
    const filename = utf8Match
      ? decodeURIComponent(utf8Match[1])
      : asciiMatch
        ? asciiMatch[1]
        : 'model.glb';
    return { blob: await res.blob(), filename };
  },
  fetchRenderFile: async (urlPath: string): Promise<Blob> => {
    const url = resolveApiUrl(urlPath);
    const res = await fetch(url, { headers: buildAuthHeaders() });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.blob();
  },

  selectAgent: (agentId: string) => post<StudioAgent>('/api/agents/select', { agent_id: agentId }),
  upsertCustomAgent: (payload: Record<string, unknown>) => post<StudioAgent>('/api/agents', payload),
  deleteCustomAgent: (agentId: string) =>
    del<{ deleted: boolean }>(`/api/agents/${encodeURIComponent(agentId)}`),
  pingAgent: (payload: { agent_id?: string; message?: string }) =>
    post<HandshakeInfo>('/api/agents/ping', payload),
  probeModels: () =>
    post<{ probed: Record<string, string[]>; state: StudioServerState }>('/api/models/probe', {}),

  probeBlender: () => post<BlenderInfo>('/api/blender/probe', {}),
  setBlenderPath: (path: string) =>
    post<{ ok: boolean; blender: BlenderInfo; state: StudioServerState }>('/api/blender/set-path', { path }),
  renderBlender: (payload: Record<string, unknown>) => post<StudioJob>('/api/blender/render', payload),

  buildTurnaroundPrompt: (payload: Record<string, unknown>) =>
    post<{ prompt: string }>('/api/turnaround/prompt', payload),
  ingestTurnaround: (payload: Record<string, unknown>) =>
    post<Record<string, unknown>>('/api/turnaround/ingest', payload),
  generateTurnaround: (payload: Record<string, unknown>) =>
    post<Record<string, unknown>>('/api/turnaround/generate', payload),

  verifyModeling: (provider: CredentialProviderId) =>
    post<{
      ok: boolean;
      verified: boolean;
      status: string;
      check_scope?: 'local_cli' | 'http';
      message: string;
      latency_ms: number;
      http_status?: number;
    }>('/api/modeling/verify', { provider }),
  verifyMcp: (server = '') =>
    post<{
      ok: boolean;
      status: 'ok' | 'warn' | 'err';
      studio_port_ok: boolean;
      studio_tool_count: number;
      external_host_connected: boolean;
      target: { verified: boolean; status: string; tool_count?: number };
      latency_ms: number;
      reply: string;
    }>('/api/mcp/verify', /^https?:\/\//i.test(server) ? { server_url: server } : { server_name: server }),
  startModelingJob: (payload: Record<string, unknown>) =>
    post<Record<string, unknown>>('/api/modeling/generate', payload),
  resumeModelingJob: (jobId: string) =>
    post<Record<string, unknown>>(`/api/modeling/jobs/${encodeURIComponent(jobId)}/resume`, {}),
  getCredentials: () =>
    api<{ credentials: CredentialsSummary; providers: ModelingProviderInfo[] }>('/api/credentials'),
  saveCredentials: (payload: {
    provider: CredentialProviderId;
    values?: Record<string, string>;
    clear?: boolean;
  }) =>
    post<{
      provider: string;
      cleared: boolean;
      credentials: CredentialsSummary;
      providers: ModelingProviderInfo[];
    }>('/api/credentials', payload),

  createTicket: (payload: Record<string, unknown>) => post<Ticket>('/api/tickets', payload),
  updateTicket: (stageId: string, ticketId: string, payload: Record<string, unknown>) =>
    patch<Ticket>(`/api/tickets/${encodeURIComponent(stageId)}/${encodeURIComponent(ticketId)}`, payload),
  deleteTicket: (stageId: string, ticketId: string) =>
    del<{ deleted: boolean }>(`/api/tickets/${encodeURIComponent(stageId)}/${encodeURIComponent(ticketId)}`),

  dispatchToAgent: (payload: Record<string, unknown>) =>
    post<{ job: StudioJob; prompt: string; payload: Record<string, unknown> }>('/api/dispatch', payload),
  updateGate: (payload: Record<string, unknown>) => post<StudioStage>('/api/gate', payload),
  cancelJob: (jobId: string) =>
    post<{ cancelled: boolean }>(`/api/jobs/${encodeURIComponent(jobId)}/cancel`, {}),
  setMcpHold: (hold: boolean) => post<{ mcp_dispatch_hold: boolean }>('/api/mcp/hold', { hold: Boolean(hold) }),
  resetCircuitBreaker: () => post<Record<string, unknown>>('/api/circuit-breaker/reset', {}),

  saveGraphLayout: (layout: Partial<GraphLayout>) => post<GraphLayout>('/api/graph/layout', layout),
  listSkills: () => api<{ skills: StudioServerState['skill_nodes'] }>('/api/skills'),
  readSkill: (skillId: string) => api<SkillReadResponse>(`/api/skills/${encodeURIComponent(skillId)}`),
  dispatchSkillRepair: (payload: Record<string, unknown>) =>
    post<Record<string, unknown>>('/api/skills/dispatch', payload),

  searchGlossary: (params: URLSearchParams) =>
    api<GlossarySearchResponse>(`/api/glossary?${params.toString()}`),
};

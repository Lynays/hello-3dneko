import { create } from 'zustand';
import { translate } from '../i18n/dict';
import type {
  BackendInfo,
  Lang,
  LogEntry,
  McpActivityEntry,
  StudioAgent,
  StudioJob,
  StudioServerState,
  StudioStage,
} from '../types/studio';
import { useUiStore } from './uiStore';

const PRESET_DEFAULT_TITLES: Record<string, string> = {
  s1: 'S1',
  s2: 'S2',
  s3: 'S3',
  s0_2d: '2D 三视图定型',
  s1_gen: 'AI 3D 建模生成',
  s2_mesh: '几何重拓扑与清理',
  s3_tex: 'UV 烘焙与高清精修',
  s4_qc: '绑骨物理与导出终验',
};

export function isCustomStageTitle(stage: Pick<StudioStage, 'id' | 'title'> | null | undefined): boolean {
  if (!stage) return false;
  const title = String(stage.title || '').trim();
  if (!title) return false;
  const def = PRESET_DEFAULT_TITLES[stage.id];
  if (!def) return true;
  return title !== def;
}

export function getStageDisplayTitle(
  stage: Pick<StudioStage, 'id' | 'short' | 'title'> | null | undefined,
  lang: Lang,
): string {
  if (!stage) return '';
  if (isCustomStageTitle(stage)) return stage.title || stage.short || stage.id;
  const stNames = translate(lang, 'stageNames') as Record<string, string>;
  if (
    stNames &&
    typeof stNames === 'object' &&
    Object.prototype.hasOwnProperty.call(stNames, stage.id) &&
    stNames[stage.id]
  ) {
    return stNames[stage.id];
  }
  return stage.title || stage.short || stage.id;
}

export type SseConnectionStatus = 'connecting' | 'online' | 'reconnecting';

interface ServerStoreState {
  serverState: StudioServerState | null;
  sseStatus: SseConnectionStatus;
  backendInfo: BackendInfo;
  transportReady: boolean;
  bootError: string | null;
  lastRenderedStage: string | null;
  setServerState: (state: StudioServerState | null) => void;
  applyLogEntry: (row: LogEntry | null) => void;
  applyMcpActivity: (entry: McpActivityEntry | null) => void;
  applyJobUpdate: (job: StudioJob | null) => void;
  setSseStatus: (status: SseConnectionStatus) => void;
  setBackendInfo: (info: BackendInfo) => void;
  setTransportReady: (ready: boolean) => void;
  setBootError: (err: string | null) => void;
}

export const useServerStore = create<ServerStoreState>((set) => ({
  serverState: null,
  sseStatus: 'connecting',
  backendInfo: {
    isDesktop: false,
    baseUrl: '',
    displayUrl: typeof window !== 'undefined' && window.location ? window.location.origin : '',
    mcpUrl: typeof window !== 'undefined' && window.location ? `${window.location.origin}/mcp` : '/mcp',
    sessionAuth: '',
  },
  transportReady: false,
  bootError: null,
  lastRenderedStage: null,

  setServerState: (next) => {
    if (!next || typeof next !== 'object' || !next.stages || typeof next.stages !== 'object' || Array.isArray(next.stages)) {
      return;
    }
    if (next.lang === 'en' || next.lang === 'zh') {
      const ui = useUiStore.getState();
      if (ui.lang !== next.lang) {
        ui.setLang(next.lang);
      }
    }
    set((prev) => {
      if (prev.lastRenderedStage && !Object.prototype.hasOwnProperty.call(next.stages, prev.lastRenderedStage)) {
        useUiStore.getState().setFocusedTicketId(null);
      }
      return {
        serverState: next,
        lastRenderedStage: next.active_stage,
        bootError: null,
      };
    });
  },

  applyLogEntry: (row) => {
    if (!row) return;
    set((prev) => {
      if (!prev.serverState) return prev;
      return {
        serverState: {
          ...prev.serverState,
          logs: [row, ...(prev.serverState.logs || [])].slice(0, 80),
        },
      };
    });
  },

  applyMcpActivity: (entry) => {
    if (!entry) return;
    set((prev) => {
      if (!prev.serverState) return prev;
      const existing = prev.serverState.mcp_activity || [];
      return {
        serverState: {
          ...prev.serverState,
          mcp_activity: [entry, ...existing.filter((item) => item.call_id !== entry.call_id)].slice(0, 30),
        },
      };
    });
  },

  applyJobUpdate: (job) => {
    if (!job) return;
    set((prev) => {
      if (!prev.serverState) return prev;
      const jobs = prev.serverState.active_jobs || [];
      const idx = jobs.findIndex((item) => item.id === job.id);
      const nextJobs = idx >= 0 ? jobs.map((item, i) => (i === idx ? job : item)) : [...jobs, job].slice(-16);
      return {
        serverState: {
          ...prev.serverState,
          active_jobs: nextJobs,
        },
      };
    });
  },

  setSseStatus: (sseStatus) => set({ sseStatus }),
  setBackendInfo: (backendInfo) => set({ backendInfo, transportReady: true }),
  setTransportReady: (transportReady) => set({ transportReady }),
  setBootError: (bootError) => set({ bootError }),
}));

export function selectActiveStage(state: StudioServerState | null): StudioStage | null {
  if (!state) return null;
  return state.stages[state.active_stage] || Object.values(state.stages)[0] || null;
}

export function selectActiveAgent(state: StudioServerState | null): StudioAgent | null {
  if (!state) return null;
  return state.agents.find((a) => a.id === state.active_agent) || state.agents[0] || null;
}

import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import type { BackendInfo } from '../types/studio';

export interface PickFileOptions {
  title?: string;
  multiple?: boolean;
  filters?: Array<{ name: string; extensions: string[] }>;
}

export interface PickedAudioResult {
  name: string;
  dataUrl: string;
}

export interface DesktopBridge {
  isDesktop: () => boolean;
  initBackend: () => Promise<BackendInfo>;
  retryBackendStart: () => Promise<BackendInfo>;
  pickFile: (opts?: PickFileOptions) => Promise<string | null>;
  pickAudioFile: () => Promise<PickedAudioResult | null>;
  pickDirectory: (title?: string) => Promise<string | null>;
  openPathInOS: (targetPath: string) => Promise<boolean>;
  openExternalUrl: (url: string) => Promise<boolean>;
  copyText: (text: string) => Promise<boolean>;
  onFileDrop: (cb: (paths: string[]) => void) => () => void;
}

interface TauriInternals {
  invoke?: <T = unknown>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
}

interface RawTauriBackendInfo {
  baseUrl?: string;
  base_url?: string;
  displayUrl?: string;
  display_url?: string;
  mcpUrl?: string;
  mcp_url?: string;
  authToken?: string;
  auth_token?: string;
  sessionAuth?: string;
  workspaceDir?: string;
  workspace_dir?: string;
}

function getTauriInternals(): TauriInternals | null {
  if (typeof window === 'undefined') return null;
  const internals = (window as unknown as { __TAURI_INTERNALS__?: TauriInternals }).__TAURI_INTERNALS__;
  return internals && typeof internals.invoke === 'function' ? internals : null;
}

async function tauriInvoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const internals = getTauriInternals();
  if (!internals?.invoke) {
    throw new Error('Tauri IPC unavailable');
  }
  return internals.invoke<T>(cmd, args);
}

function normalizeTauriBackendInfo(raw: RawTauriBackendInfo): BackendInfo {
  const baseUrl = String(raw.baseUrl ?? raw.base_url ?? '').replace(/\/+$/, '');
  const displayUrl = String(raw.displayUrl ?? raw.display_url ?? baseUrl);
  const mcpUrl = String(raw.mcpUrl ?? raw.mcp_url ?? `${displayUrl}/mcp`);
  const sessionAuth = String(raw.sessionAuth ?? raw.authToken ?? raw.auth_token ?? '');
  const workspaceDir = raw.workspaceDir ?? raw.workspace_dir;
  return {
    isDesktop: true,
    baseUrl,
    displayUrl,
    mcpUrl,
    sessionAuth,
    workspaceDir,
  };
}

export const desktopBridge: DesktopBridge = {
  isDesktop(): boolean {
    return getTauriInternals() !== null;
  },

  async initBackend(): Promise<BackendInfo> {
    if (getTauriInternals()) {
      const raw = await tauriInvoke<RawTauriBackendInfo>('get_backend_info');
      return normalizeTauriBackendInfo(raw);
    }
    const origin = typeof window !== 'undefined' && window.location ? window.location.origin : '';
    return {
      isDesktop: false,
      baseUrl: '',
      displayUrl: origin,
      mcpUrl: origin ? `${origin}/mcp` : '/mcp',
      sessionAuth: '',
    };
  },

  async retryBackendStart(): Promise<BackendInfo> {
    if (getTauriInternals()) {
      const raw = await tauriInvoke<RawTauriBackendInfo>('retry_backend_start');
      return normalizeTauriBackendInfo(raw);
    }
    return this.initBackend();
  },

  async pickFile(opts?: PickFileOptions): Promise<string | null> {
    if (!getTauriInternals()) return null;
    const res = await tauriInvoke<string | string[] | null>('pick_file', { options: opts || {} });
    if (Array.isArray(res)) return res[0] ?? null;
    return typeof res === 'string' && res ? res : null;
  },

  async pickAudioFile(): Promise<PickedAudioResult | null> {
    if (!getTauriInternals()) return null;
    const res = await tauriInvoke<PickedAudioResult | null>('pick_audio_file');
    return res && res.dataUrl ? res : null;
  },

  async pickDirectory(title?: string): Promise<string | null> {
    if (!getTauriInternals()) return null;
    const res = await tauriInvoke<string | null>('pick_directory', { title: title || '' });
    return typeof res === 'string' && res ? res : null;
  },

  async openPathInOS(targetPath: string): Promise<boolean> {
    if (!getTauriInternals() || !targetPath) return false;
    try {
      await tauriInvoke('open_path_in_os', { path: targetPath });
      return true;
    } catch {
      return false;
    }
  },

  async openExternalUrl(url: string): Promise<boolean> {
    if (!/^https?:\/\//i.test(url)) return false;
    if (getTauriInternals()) {
      try {
        await tauriInvoke('open_external_url', { url });
        return true;
      } catch {
        return false;
      }
    }
    if (typeof window !== 'undefined' && typeof window.open === 'function') {
      window.open(url, '_blank', 'noopener,noreferrer');
      return true;
    }
    return false;
  },

  async copyText(text: string): Promise<boolean> {
    if (getTauriInternals()) {
      try {
        await tauriInvoke('copy_text', { text });
        return true;
      } catch {
        // Fallback to browser clipboard below
      }
    }
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // Clipboard API unavailable
    }
    return false;
  },

  onFileDrop(cb: (paths: string[]) => void): () => void {
    if (!getTauriInternals()) return () => {};
    let active = true;
    let unlistenTauri: UnlistenFn | null = null;

    const listener = (ev: Event) => {
      if (!active) return;
      const custom = ev as CustomEvent<{ paths?: string[] }>;
      if (Array.isArray(custom.detail?.paths) && custom.detail.paths.length > 0) {
        cb(custom.detail.paths);
      }
    };
    window.addEventListener('hello-3dneko:file-drop', listener);

    try {
      void listen<string[]>('hello-3dneko:file-drop', (event) => {
        if (!active) return;
        if (Array.isArray(event.payload) && event.payload.length > 0) {
          cb(event.payload);
        }
      })
        .then((unlisten) => {
          if (!active) {
            void Promise.resolve(unlisten()).catch(() => {});
          } else {
            unlistenTauri = unlisten;
          }
        })
        .catch(() => {
          // Ignore in mocked/headless environments without Tauri event plugin
        });
    } catch {
      // Ignore if __TAURI_INTERNALS__.transformCallback is absent in partial test mocks
    }

    return () => {
      active = false;
      window.removeEventListener('hello-3dneko:file-drop', listener);
      if (unlistenTauri) {
        const fn = unlistenTauri;
        unlistenTauri = null;
        void Promise.resolve(fn()).catch(() => {});
      }
    };
  },
};

import { create } from 'zustand';
import type { CenterMode, Lang, MonitorFilter, RightTab, ThemeMode } from '../types/studio';

export interface ToastState {
  msg: string;
  isErr: boolean;
  key: number;
}

export type ActiveInputTarget = 'pin_note' | 'ta_brief' | 'dispatch_note' | string | null;

interface UiStoreState {
  theme: ThemeMode;
  lang: Lang;
  centerMode: CenterMode;
  rightTab: RightTab;
  monitorFilter: MonitorFilter;
  pinMode: boolean;
  pinsVisible: boolean;
  activeAngle: string;
  focusedTicketId: string | null;
  activeInputTarget: ActiveInputTarget;
  taBriefDraft: string;
  boundModelingImages: string[];
  modelingPromptDraft: string;
  blenderInputPath: string;
  dispatchMode: 'dry_run' | 'live';
  toastMessage: ToastState | null;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => ThemeMode;
  setLang: (lang: Lang) => void;
  setCenterMode: (mode: CenterMode) => void;
  setRightTab: (tab: RightTab) => void;
  setMonitorFilter: (flt: MonitorFilter) => void;
  setPinMode: (on: boolean) => void;
  setPinsVisible: (vis: boolean) => void;
  setActiveAngle: (angle: string) => void;
  setFocusedTicketId: (id: string | null) => void;
  setActiveInputTarget: (target: ActiveInputTarget) => void;
  setTaBriefDraft: (brief: string) => void;
  setBoundModelingImages: (paths: string[]) => void;
  setModelingPromptDraft: (prompt: string) => void;
  setBlenderInputPath: (path: string) => void;
  setDispatchMode: (mode: 'dry_run' | 'live') => void;
  showToast: (msg: string, isErr?: boolean) => void;
  clearToast: () => void;
}

let _toastTimer: ReturnType<typeof setTimeout> | null = null;
let _toastCounter = 0;

function applyThemeToDocument(theme: ThemeMode): void {
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.setAttribute('data-theme', theme);
  }
}

function applyLangToDocument(lang: Lang): void {
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.lang = lang === 'en' ? 'en' : 'zh-CN';
  }
}

export const useUiStore = create<UiStoreState>((set, get) => ({
  theme: 'dark',
  lang: 'zh',
  centerMode: 'nodegraph',
  rightTab: 'dispatch',
  monitorFilter: 'all',
  pinMode: false,
  pinsVisible: true,
  activeAngle: 'front',
  focusedTicketId: null,
  activeInputTarget: null,
  taBriefDraft: '',
  boundModelingImages: [],
  modelingPromptDraft: '',
  blenderInputPath: '',
  dispatchMode: 'dry_run',
  toastMessage: null,

  setTheme: (theme) => {
    applyThemeToDocument(theme);
    set({ theme });
  },

  toggleTheme: () => {
    const next: ThemeMode = get().theme === 'dark' ? 'light' : 'dark';
    applyThemeToDocument(next);
    set({ theme: next });
    return next;
  },

  setLang: (lang) => {
    applyLangToDocument(lang);
    set({ lang });
  },

  setCenterMode: (centerMode) => set({ centerMode }),
  setRightTab: (rightTab) => set({ rightTab }),
  setMonitorFilter: (monitorFilter) => set({ monitorFilter }),
  setPinMode: (pinMode) => set({ pinMode }),
  setPinsVisible: (pinsVisible) => set({ pinsVisible }),
  setActiveAngle: (activeAngle) => set({ activeAngle }),
  setFocusedTicketId: (focusedTicketId) => set({ focusedTicketId }),
  setActiveInputTarget: (activeInputTarget) => set({ activeInputTarget }),
  setTaBriefDraft: (taBriefDraft) => set({ taBriefDraft }),
  setBoundModelingImages: (boundModelingImages) => set({ boundModelingImages }),
  setModelingPromptDraft: (modelingPromptDraft) => set({ modelingPromptDraft }),
  setBlenderInputPath: (blenderInputPath) => set({ blenderInputPath }),
  setDispatchMode: (dispatchMode) => set({ dispatchMode }),

  showToast: (msg, isErr = false) => {
    if (_toastTimer) {
      clearTimeout(_toastTimer);
      _toastTimer = null;
    }
    _toastCounter += 1;
    const nextToast: ToastState = { msg, isErr, key: _toastCounter };
    set({ toastMessage: nextToast });
    _toastTimer = setTimeout(() => {
      set((state) => (state.toastMessage?.key === nextToast.key ? { toastMessage: null } : state));
      _toastTimer = null;
    }, 3400);
  },

  clearToast: () => {
    if (_toastTimer) {
      clearTimeout(_toastTimer);
      _toastTimer = null;
    }
    set({ toastMessage: null });
  },
}));

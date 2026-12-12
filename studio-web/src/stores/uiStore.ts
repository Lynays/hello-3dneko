import { create } from 'zustand';
import type { CenterMode, Lang, MonitorFilter, RightTab, ThemeMode } from '../types/studio';

export interface ToastState {
  msg: string;
  isErr: boolean;
  key: number;
}

export type ActiveInputTarget = 'pin_note' | 'ta_brief' | 'dispatch_note' | 'mod_prompt' | string | null;
export type ViewportPose = 'rest' | 'arms_up' | 'twist' | 'back';
export type ViewportShader = 'toon' | 'wire' | 'heat';

export interface PendingPinCoord {
  x: number;
  y: number;
  pose: string;
}

interface UiStoreState {
  onboardingDoor: 'idle' | 'requesting' | 'opening';
  setOnboardingDoor: (state: UiStoreState['onboardingDoor']) => void;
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
  dispatchNote: string;
  pinNoteDraft: string;
  pendingPin: PendingPinCoord | null;
  pose: ViewportPose;
  shader: ViewportShader;
  targetYaw: number;
  targetPitch: number;
  zoom3d: number;
  liveYaw: number;
  livePitch: number;
  glossaryQuery: string;
  glossaryOpenNonce: number;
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
  setDispatchNote: (note: string) => void;
  setPinNoteDraft: (note: string) => void;
  setPendingPin: (pin: PendingPinCoord | null) => void;
  setPose: (pose: ViewportPose) => void;
  setShader: (shader: ViewportShader) => void;
  setTargetOrbit: (yaw: number, pitch: number) => void;
  setZoom3d: (zoom: number) => void;
  setLiveOrbit: (yaw: number, pitch: number) => void;
  openGlossary: (query?: string) => void;
  showToast: (msg: string, isErr?: boolean) => void;
  clearToast: () => void;
}

let _toastTimer: ReturnType<typeof setTimeout> | null = null;
let _toastCounter = 0;

export const THEME_STORAGE_KEY = 'hello_3dneko_theme';

function loadSavedTheme(): ThemeMode {
  try {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'light' || saved === 'dark') {
        return saved;
      }
    }
  } catch {
    // Ignore storage access restrictions
  }
  return 'dark';
}

function saveThemeToStorage(theme: ThemeMode): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    }
  } catch {
    // Ignore storage access restrictions
  }
}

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

const initialTheme = loadSavedTheme();
applyThemeToDocument(initialTheme);

export const useUiStore = create<UiStoreState>((set, get) => ({
  onboardingDoor: 'idle',
  setOnboardingDoor: (onboardingDoor) => set({ onboardingDoor }),
  theme: initialTheme,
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
  dispatchNote: '',
  pinNoteDraft: '',
  pendingPin: null,
  pose: 'back',
  shader: 'toon',
  targetYaw: 205,
  targetPitch: 10,
  zoom3d: 1.0,
  liveYaw: 205,
  livePitch: 10,
  glossaryQuery: '',
  glossaryOpenNonce: 0,
  toastMessage: null,

  setTheme: (theme) => {
    applyThemeToDocument(theme);
    saveThemeToStorage(theme);
    set({ theme });
  },

  toggleTheme: () => {
    const next: ThemeMode = get().theme === 'dark' ? 'light' : 'dark';
    applyThemeToDocument(next);
    saveThemeToStorage(next);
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
  setDispatchNote: (dispatchNote) => set({ dispatchNote }),
  setPinNoteDraft: (pinNoteDraft) => set({ pinNoteDraft }),
  setPendingPin: (pendingPin) => set({ pendingPin }),
  setPose: (pose) => set({ pose }),
  setShader: (shader) => set({ shader }),
  setTargetOrbit: (targetYaw, targetPitch) => set({ targetYaw, targetPitch }),
  setZoom3d: (zoom3d) => set({ zoom3d }),
  setLiveOrbit: (liveYaw, livePitch) => set({ liveYaw, livePitch }),
  openGlossary: (query) =>
    set((s) => ({
      rightTab: 'glossary',
      glossaryQuery: typeof query === 'string' ? query : s.glossaryQuery,
      glossaryOpenNonce: s.glossaryOpenNonce + 1,
    })),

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

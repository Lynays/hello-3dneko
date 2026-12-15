import { create } from 'zustand';
import type { CenterMode, Lang, MonitorFilter, RightTab, ThemeMode } from '../types/studio';

export interface ToastState {
  msg: string;
  isErr: boolean;
  key: number;
}

export type ActiveInputTarget = 'pin_note' | 'ta_brief' | 'dispatch_note' | 'mod_prompt' | string | null;
export type ViewportPose = 'rest' | 'elbow' | 'arms_up' | 'twist' | 'back';
export type ViewportShader = 'pbr' | 'clay' | 'wire' | 'seam' | 'heat' | 'toon';
export type MurmurDockMode = 'compact' | 'expanded' | 'minimized';
export type FocusZone = '' | 'rail' | 'folio' | 'stage' | 'inspector';

export interface LocalGlbEntry {
  name: string;
  blob: Blob;
}

export interface ViewportMeshRequest {
  kind: 'clear' | 'modular' | 'vintage_van';
  nonce: number;
}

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
  explode: number;
  poseDeg: number;
  focusUnitPart: number;
  emptyOverlayDismissed: boolean;
  localGlb: LocalGlbEntry | null;
  modelConfigModalOpen: boolean;
  viewportMeshRequest: ViewportMeshRequest;
  targetYaw: number;
  targetPitch: number;
  zoom3d: number;
  liveYaw: number;
  livePitch: number;
  leftColumnCollapsed: boolean;
  collapsedSections: Record<string, boolean>;
  murmurMode: MurmurDockMode;
  focusZone: FocusZone;
  folioTransitionNonce: number;
  authorEggOpen: boolean;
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
  setExplode: (explode: number) => void;
  setPoseDeg: (deg: number) => void;
  setFocusUnitPart: (part: number) => void;
  setEmptyOverlayDismissed: (dismissed: boolean) => void;
  setLocalGlb: (glb: LocalGlbEntry | null) => void;
  setModelConfigModalOpen: (open: boolean) => void;
  requestViewportMesh: (kind: 'clear' | 'modular' | 'vintage_van') => void;
  setTargetOrbit: (yaw: number, pitch: number) => void;
  setZoom3d: (zoom: number) => void;
  setLiveOrbit: (yaw: number, pitch: number) => void;
  setLeftColumnCollapsed: (collapsed: boolean) => void;
  toggleLeftColumnCollapsed: () => boolean;
  toggleSectionCollapsed: (key: string) => boolean;
  setMurmurMode: (mode: MurmurDockMode) => void;
  setFocusZone: (zone: FocusZone) => void;
  triggerFolioTransition: () => void;
  setAuthorEggOpen: (open: boolean) => void;
  openGlossary: (query?: string) => void;
  showToast: (msg: string, isErr?: boolean) => void;
  clearToast: () => void;
}

let _toastTimer: ReturnType<typeof setTimeout> | null = null;
let _toastCounter = 0;
let _leftColResizeTimer: ReturnType<typeof setTimeout> | null = null;
let _murmurResizeTimer: ReturnType<typeof setTimeout> | null = null;

function dispatchWindowResize(): void {
  if (typeof window !== 'undefined' && typeof Event !== 'undefined') {
    window.dispatchEvent(new Event('resize'));
  }
}

function scheduleLayoutResize(slot: 'leftCol' | 'murmur', delayMs: number): void {
  if (typeof window === 'undefined') return;
  dispatchWindowResize();
  if (slot === 'leftCol') {
    if (_leftColResizeTimer !== null) {
      clearTimeout(_leftColResizeTimer);
    }
    _leftColResizeTimer = setTimeout(() => {
      _leftColResizeTimer = null;
      dispatchWindowResize();
    }, delayMs);
    return;
  }
  if (_murmurResizeTimer !== null) {
    clearTimeout(_murmurResizeTimer);
  }
  _murmurResizeTimer = setTimeout(() => {
    _murmurResizeTimer = null;
    dispatchWindowResize();
  }, delayMs);
}

export const THEME_STORAGE_KEY = 'hello_3dneko_theme';
export const LEFT_COL_STORAGE_KEY = 'hello3dneko.leftCollapsed';
export const LEFT_SEC_STORAGE_KEY = 'hello3dneko.collapsedSecs';
export const MURMUR_MODE_STORAGE_KEY = 'hello3dneko.murmurMode';

function loadSavedLeftCollapsed(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(LEFT_COL_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function loadSavedCollapsedSecs(): Record<string, boolean> {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = JSON.parse(localStorage.getItem(LEFT_SEC_STORAGE_KEY) || '{}') as unknown;
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

function loadSavedMurmurMode(): MurmurDockMode {
  try {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem(MURMUR_MODE_STORAGE_KEY);
      if (saved === 'compact' || saved === 'expanded' || saved === 'minimized') {
        return saved;
      }
    }
  } catch {
    // Ignore storage restrictions
  }
  return 'compact';
}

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
  pose: 'rest',
  shader: 'pbr',
  explode: 0,
  poseDeg: 0,
  focusUnitPart: -1,
  emptyOverlayDismissed: false,
  localGlb: null,
  modelConfigModalOpen: false,
  viewportMeshRequest: { kind: 'clear', nonce: 0 },
  targetYaw: 24,
  targetPitch: 12,
  zoom3d: 1.0,
  liveYaw: 24,
  livePitch: 12,
  leftColumnCollapsed: loadSavedLeftCollapsed(),
  collapsedSections: loadSavedCollapsedSecs(),
  murmurMode: loadSavedMurmurMode(),
  focusZone: '',
  folioTransitionNonce: 0,
  authorEggOpen: false,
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
  setExplode: (explode) => set({ explode: Math.max(0, Math.min(1, explode)) }),
  setPoseDeg: (poseDeg) => set({ poseDeg: Math.max(0, Math.min(105, poseDeg)) }),
  setFocusUnitPart: (focusUnitPart) => set({ focusUnitPart }),
  setEmptyOverlayDismissed: (emptyOverlayDismissed) => set({ emptyOverlayDismissed }),
  setLocalGlb: (localGlb) => set({ localGlb }),
  setModelConfigModalOpen: (modelConfigModalOpen) => set({ modelConfigModalOpen }),
  requestViewportMesh: (kind) =>
    set((s) => ({
      viewportMeshRequest: { kind, nonce: s.viewportMeshRequest.nonce + 1 },
      ...(kind === 'vintage_van'
        ? { shader: 'pbr' as ViewportShader, poseDeg: 0, explode: 0, targetYaw: 38, targetPitch: 14 }
        : { targetYaw: 24, targetPitch: 12, zoom3d: 1.0, focusUnitPart: -1, emptyOverlayDismissed: false }),
    })),
  setTargetOrbit: (targetYaw, targetPitch) => set({ targetYaw, targetPitch }),
  setZoom3d: (zoom3d) => set({ zoom3d }),
  setLiveOrbit: (liveYaw, livePitch) => set({ liveYaw, livePitch }),
  setLeftColumnCollapsed: (collapsed) => {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(LEFT_COL_STORAGE_KEY, collapsed ? '1' : '0');
      }
    } catch {
      // Ignore storage restrictions
    }
    set({ leftColumnCollapsed: Boolean(collapsed) });
    scheduleLayoutResize('leftCol', 320);
  },
  toggleLeftColumnCollapsed: () => {
    const next = !get().leftColumnCollapsed;
    get().setLeftColumnCollapsed(next);
    return next;
  },
  toggleSectionCollapsed: (key) => {
    const prev = get().collapsedSections;
    const nextVal = !prev[key];
    const nextMap = { ...prev, [key]: nextVal };
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(LEFT_SEC_STORAGE_KEY, JSON.stringify(nextMap));
      }
    } catch {
      // Ignore storage restrictions
    }
    set({ collapsedSections: nextMap });
    return nextVal;
  },
  setMurmurMode: (mode) => {
    const safe: MurmurDockMode =
      mode === 'expanded' || mode === 'minimized' || mode === 'compact' ? mode : 'compact';
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(MURMUR_MODE_STORAGE_KEY, safe);
      }
    } catch {
      // Ignore storage restrictions
    }
    set({ murmurMode: safe });
    scheduleLayoutResize('murmur', 240);
  },
  setFocusZone: (focusZone) => set({ focusZone }),
  triggerFolioTransition: () => set((s) => ({ folioTransitionNonce: s.folioTransitionNonce + 1 })),
  setAuthorEggOpen: (authorEggOpen) => set({ authorEggOpen }),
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

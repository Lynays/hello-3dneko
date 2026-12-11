import { create } from 'zustand';
import { splashAudioEngine } from '../audio/splashAudioEngine';

export type SplashPhase =
  | 'hidden'
  | 'act1_dark'
  | 'act2_horizon'
  | 'act3_word_rise'
  | 'act4_bloom_sound'
  | 'act5_exit'
  | 'act5_quick_skip';

export type UnderlayPhase = 'none' | 'pre' | 'reveal' | 'reveal-quick';
export type HorizonState = 'idle' | 'expanding' | 'vanishing';
export type WordState = 'idle' | 'rising' | 'settled' | 'parting';

export const SPLASH_SESSION_KEY = 'hello_3dneko_splashed';

export interface SplashTimings {
  T_LINE_START: number;
  T_WORD_RISE: number;
  T_BLOOM_LINE: number;
  T_PART_EXIT: number;
  T_EXIT_DUR: number;
  T_SKIP_DUR: number;
}

export function getSplashTimings(reducedMotion: boolean): SplashTimings {
  if (reducedMotion) {
    return {
      T_LINE_START: 80,
      T_WORD_RISE: 240,
      T_BLOOM_LINE: 650,
      T_PART_EXIT: 1650,
      T_EXIT_DUR: 420,
      T_SKIP_DUR: 360,
    };
  }
  return {
    T_LINE_START: 500,
    T_WORD_RISE: 1900,
    T_BLOOM_LINE: 3780,
    T_PART_EXIT: 6380,
    T_EXIT_DUR: 2480,
    T_SKIP_DUR: 750,
  };
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

interface SplashStoreState {
  phase: SplashPhase;
  underlayPhase: UnderlayPhase;
  replayKey: number;
  sparking: boolean;
  horizonState: HorizonState;
  wordState: WordState;
  auraLit: boolean;
  auraParting: boolean;
  bloomed: boolean;
  skipVisible: boolean;
  quickSkip: boolean;
  soundPopoverOpen: boolean;
  play: (force?: boolean) => void;
  skip: () => void;
  reset: () => void;
  setSoundPopoverOpen: (open: boolean) => void;
  toggleSoundPopover: () => void;
}

let _timers: Array<ReturnType<typeof setTimeout>> = [];

function clearAllTimers(): void {
  for (const id of _timers) {
    clearTimeout(id);
  }
  _timers = [];
}

function scheduleTimer(fn: () => void, ms: number): void {
  const id = setTimeout(fn, ms);
  _timers.push(id);
}

export const useSplashStore = create<SplashStoreState>((set, get) => {
  const triggerExit = (immediateSkip: boolean) => {
    const cur = get();
    if (cur.phase === 'act5_exit' || cur.phase === 'act5_quick_skip' || cur.phase === 'hidden') {
      return;
    }
    try {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem(SPLASH_SESSION_KEY, '1');
      }
    } catch {
      // Ignore storage restrictions
    }
    clearAllTimers();
    if (immediateSkip) {
      splashAudioEngine.stopActiveSound();
    }

    const timings = getSplashTimings(prefersReducedMotion());
    const nextWordState: WordState =
      cur.wordState === 'rising' || cur.wordState === 'settled' ? 'parting' : cur.wordState;

    set({
      phase: immediateSkip ? 'act5_quick_skip' : 'act5_exit',
      underlayPhase: immediateSkip ? 'reveal-quick' : 'reveal',
      wordState: nextWordState,
      auraParting: cur.auraLit ? true : cur.auraParting,
      horizonState: cur.horizonState === 'expanding' ? 'vanishing' : cur.horizonState,
      quickSkip: immediateSkip,
    });

    scheduleTimer(
      () => {
        set({
          phase: 'hidden',
          underlayPhase: 'none',
          quickSkip: false,
          sparking: false,
          horizonState: 'idle',
          wordState: 'idle',
          auraLit: false,
          auraParting: false,
          bloomed: false,
          skipVisible: false,
        });
      },
      immediateSkip ? timings.T_SKIP_DUR : timings.T_EXIT_DUR,
    );
  };

  return {
    phase: 'hidden',
    underlayPhase: 'none',
    replayKey: 0,
    sparking: false,
    horizonState: 'idle',
    wordState: 'idle',
    auraLit: false,
    auraParting: false,
    bloomed: false,
    skipVisible: false,
    quickSkip: false,
    soundPopoverOpen: false,

    play: (force = false) => {
      if (!force) {
        try {
          if (typeof sessionStorage !== 'undefined' && sessionStorage.getItem(SPLASH_SESSION_KEY) === '1') {
            return;
          }
        } catch {
          // Ignore storage restrictions
        }
      }

      clearAllTimers();
      splashAudioEngine.stopActiveSound();
      if (force) {
        splashAudioEngine.unlockAudio();
      }

      const timings = getSplashTimings(prefersReducedMotion());
      const nextReplayKey = get().replayKey + 1;

      set({
        phase: 'act1_dark',
        underlayPhase: 'pre',
        replayKey: nextReplayKey,
        sparking: false,
        horizonState: 'idle',
        wordState: 'idle',
        auraLit: false,
        auraParting: false,
        bloomed: false,
        skipVisible: false,
        quickSkip: false,
        soundPopoverOpen: false,
      });

      // Act 2: Center spark + luminous hairline unfurls
      scheduleTimer(() => {
        set({
          phase: 'act2_horizon',
          sparking: true,
          horizonState: 'expanding',
        });
      }, timings.T_LINE_START);

      // Act 3: Hello Neko AND behind-glow emerge strictly together
      scheduleTimer(() => {
        set({
          phase: 'act3_word_rise',
          wordState: 'rising',
          auraLit: true,
        });
      }, timings.T_WORD_RISE);

      // Act 4: Words 100% surfaced -> play Neko Bell + bloom + line dissolves + skip hint
      scheduleTimer(() => {
        set({
          phase: 'act4_bloom_sound',
          wordState: 'settled',
          bloomed: true,
          horizonState: 'vanishing',
          skipVisible: true,
        });
        splashAudioEngine.playSplashSound();
      }, timings.T_BLOOM_LINE);

      // Act 5: Unified calm soft-focus exit & synchronized underlay reveal
      scheduleTimer(() => {
        triggerExit(false);
      }, timings.T_PART_EXIT);
    },

    skip: () => {
      splashAudioEngine.unlockAudio();
      triggerExit(true);
    },

    reset: () => {
      clearAllTimers();
      splashAudioEngine.stopActiveSound();
      set({
        phase: 'hidden',
        underlayPhase: 'none',
        sparking: false,
        horizonState: 'idle',
        wordState: 'idle',
        auraLit: false,
        auraParting: false,
        bloomed: false,
        skipVisible: false,
        quickSkip: false,
        soundPopoverOpen: false,
      });
    },

    setSoundPopoverOpen: (soundPopoverOpen) => set({ soundPopoverOpen }),
    toggleSoundPopover: () => set((state) => ({ soundPopoverOpen: !state.soundPopoverOpen })),
  };
});

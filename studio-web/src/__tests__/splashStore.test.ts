import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { splashAudioEngine } from '../audio/splashAudioEngine';
import { SPLASH_SESSION_KEY, getSplashTimings, useSplashStore } from '../stores/splashStore';

describe('splashStore 5-act state machine', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    sessionStorage.clear();
    useSplashStore.getState().reset();
    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: false }));
  });

  afterEach(() => {
    useSplashStore.getState().reset();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('progresses deterministically through all 5 acts and underlay reveal', () => {
    const playSoundSpy = vi.spyOn(splashAudioEngine, 'playSplashSound').mockImplementation(() => {});

    useSplashStore.getState().play(true);
    let st = useSplashStore.getState();
    expect(st.phase).toBe('act1_dark');
    expect(st.underlayPhase).toBe('pre');
    expect(st.replayKey).toBe(1);
    expect(st.auraLit).toBe(false);

    vi.advanceTimersByTime(500);
    st = useSplashStore.getState();
    expect(st.phase).toBe('act2_horizon');
    expect(st.sparking).toBe(true);
    expect(st.horizonState).toBe('expanding');
    expect(st.auraLit).toBe(false);

    vi.advanceTimersByTime(1400); // 1900ms total
    st = useSplashStore.getState();
    expect(st.phase).toBe('act3_word_rise');
    expect(st.wordState).toBe('rising');
    expect(st.auraLit).toBe(true);

    vi.advanceTimersByTime(1880); // 3780ms total
    st = useSplashStore.getState();
    expect(st.phase).toBe('act4_bloom_sound');
    expect(st.wordState).toBe('settled');
    expect(st.bloomed).toBe(true);
    expect(st.horizonState).toBe('vanishing');
    expect(st.skipVisible).toBe(true);
    expect(playSoundSpy).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(2600); // 6380ms total
    st = useSplashStore.getState();
    expect(st.phase).toBe('act5_exit');
    expect(st.underlayPhase).toBe('reveal');
    expect(st.wordState).toBe('parting');
    expect(st.auraParting).toBe(true);

    vi.advanceTimersByTime(2480); // +2480ms
    st = useSplashStore.getState();
    expect(st.phase).toBe('hidden');
    expect(st.underlayPhase).toBe('none');
  });

  it('supports prefers-reduced-motion timings', () => {
    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: true }));
    expect(getSplashTimings(true)).toEqual({
      T_LINE_START: 80,
      T_WORD_RISE: 240,
      T_BLOOM_LINE: 650,
      T_PART_EXIT: 1650,
      T_EXIT_DUR: 420,
      T_SKIP_DUR: 360,
    });
    vi.spyOn(splashAudioEngine, 'playSplashSound').mockImplementation(() => {});

    useSplashStore.getState().play(true);
    vi.advanceTimersByTime(80);
    expect(useSplashStore.getState().phase).toBe('act2_horizon');
    vi.advanceTimersByTime(160);
    expect(useSplashStore.getState().phase).toBe('act3_word_rise');
    vi.advanceTimersByTime(410);
    expect(useSplashStore.getState().phase).toBe('act4_bloom_sound');
    vi.advanceTimersByTime(1000);
    expect(useSplashStore.getState().phase).toBe('act5_exit');
    vi.advanceTimersByTime(420);
    expect(useSplashStore.getState().phase).toBe('hidden');
  });

  it('quick-skips cleanly in 750ms, stops sound, and reveals underlay', () => {
    const stopSpy = vi.spyOn(splashAudioEngine, 'stopActiveSound').mockImplementation(() => {});
    vi.spyOn(splashAudioEngine, 'unlockAudio').mockImplementation(() => {});

    useSplashStore.getState().play(true);
    vi.advanceTimersByTime(2000); // Inside Act 3
    useSplashStore.getState().skip();

    const mid = useSplashStore.getState();
    expect(mid.phase).toBe('act5_quick_skip');
    expect(mid.quickSkip).toBe(true);
    expect(mid.underlayPhase).toBe('reveal-quick');
    expect(mid.wordState).toBe('parting');
    expect(stopSpy).toHaveBeenCalled();

    vi.advanceTimersByTime(750);
    expect(useSplashStore.getState().phase).toBe('hidden');
    expect(useSplashStore.getState().underlayPhase).toBe('none');
  });

  it('commits sessionStorage on exit/completion so StrictMode remount plays cleanly while reload suppresses replay', () => {
    const playSoundSpy = vi.spyOn(splashAudioEngine, 'playSplashSound').mockImplementation(() => {});

    // Simulate StrictMode mount #1 -> cleanup -> remount #2
    useSplashStore.getState().play(false);
    expect(sessionStorage.getItem(SPLASH_SESSION_KEY)).toBeNull();
    useSplashStore.getState().reset();
    expect(sessionStorage.getItem(SPLASH_SESSION_KEY)).toBeNull();

    useSplashStore.getState().play(false);
    expect(useSplashStore.getState().phase).toBe('act1_dark');
    const secondKey = useSplashStore.getState().replayKey;

    vi.advanceTimersByTime(6380); // reaches Act 5 exit -> commits sessionStorage
    expect(useSplashStore.getState().phase).toBe('act5_exit');
    expect(sessionStorage.getItem(SPLASH_SESSION_KEY)).toBe('1');
    expect(playSoundSpy).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(2480);
    expect(useSplashStore.getState().phase).toBe('hidden');

    // Subsequent non-forced play (e.g. reload) respects sessionStorage
    useSplashStore.getState().play(false);
    expect(useSplashStore.getState().phase).toBe('hidden');
    expect(useSplashStore.getState().replayKey).toBe(secondKey);

    // Forced replay overrides sessionStorage and increments replayKey
    useSplashStore.getState().play(true);
    expect(useSplashStore.getState().phase).toBe('act1_dark');
    expect(useSplashStore.getState().replayKey).toBe(secondKey + 1);
  });

  it('cleans up timers safely on reset() (StrictMode double-invoke guard)', () => {
    const playSoundSpy = vi.spyOn(splashAudioEngine, 'playSplashSound').mockImplementation(() => {});
    useSplashStore.getState().play(true);
    useSplashStore.getState().reset();
    vi.advanceTimersByTime(10000);
    expect(useSplashStore.getState().phase).toBe('hidden');
    expect(playSoundSpy).not.toHaveBeenCalled();
  });
});

import { useEffect, useState, type CSSProperties } from 'react';
import { splashAudioEngine } from '../../audio/splashAudioEngine';

type Scene = 'blank' | 'left-rise' | 'left-guide' | 'left-cue' | 'right-rise' | 'right-guide' | 'right-cue' | 'settle' | 'enter';
export const GLYPH_FADE_MS = 680;
const PRE_OPEN_MS = Math.round(3360 * .87);
const PULL_MS = 3640;
export const UNLOCK_MS = Math.round(PRE_OPEN_MS * .8542);
// The rail recording has 3.276 s between the latch and the buffered stop.
const IMPACT_MS = UNLOCK_MS + 3276;
export const DOOR_OPEN_MS = PRE_OPEN_MS + PULL_MS;
export const doorTiming = {
  '--ob-pre-open': `${PRE_OPEN_MS}ms`,
  '--ob-unlock': `${UNLOCK_MS}ms`,
  '--ob-impact': `${IMPACT_MS}ms`,
  '--ob-pull': `${PULL_MS}ms`,
} as CSSProperties;

export function useOnboardingChoreography(
  awake: boolean, blenderOk: boolean, ready: boolean, leftMs: number, rightMs: number,
) {
  const [scene, setScene] = useState<Scene>('blank');
  const [reduced, setReduced] = useState(() => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const query = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(!!query?.matches);
    query?.addEventListener?.('change', update);
    return () => query?.removeEventListener?.('change', update);
  }, []);

  useEffect(() => {
    if (!awake) {
      setScene('blank');
      return;
    }
    let next: Scene;
    let delay: number;
    if (!blenderOk && (scene.startsWith('right') || scene === 'settle' || scene === 'enter')) {
      next = 'left-guide';
      delay = 0;
    } else {
      switch (scene) {
        case 'blank': next = 'left-rise'; delay = 600; break;
        case 'left-rise': next = 'left-guide'; delay = 2400; break;
        case 'right-rise': next = 'right-guide'; delay = 2400; break;
        case 'left-guide': next = 'left-cue'; delay = leftMs; break;
        case 'right-guide': next = 'right-cue'; delay = rightMs; break;
        case 'left-cue':
          if (!blenderOk) return;
          next = 'right-rise'; delay = 1500; break;
        case 'right-cue':
          if (!ready) return;
          next = 'settle'; delay = 1500; break;
        case 'settle':
          next = ready ? 'enter' : 'right-guide'; delay = ready ? 2500 : 0; break;
        case 'enter':
          if (ready) return;
          next = 'right-guide'; delay = 0; break;
      }
    }
    const timer = window.setTimeout(() => setScene(next), reduced ? 1 : delay);
    return () => window.clearTimeout(timer);
  }, [awake, blenderOk, ready, scene, reduced, leftMs, rightMs]);

  useEffect(() => {
    if (awake && (scene === 'left-cue' || scene === 'right-cue')) {
      void splashAudioEngine.playButtonLift(scene === 'left-cue' ? 'left' : 'right');
    }
  }, [awake, scene]);
  return { scene, reduced };
}

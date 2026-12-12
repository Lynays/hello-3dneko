import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MAX_PERSIST_BYTES,
  STORAGE_AUDIO_KEY,
  STORAGE_MODE_KEY,
  STORAGE_NAME_KEY,
  createSplashAudioEngine,
} from '../audio/splashAudioEngine';

function makeMockAudioContext(state: AudioContextState = 'running') {
  const mkNode = () => ({
    type: 'sine',
    context: { currentTime: 0 },
    playbackRate: { value: 1, setTargetAtTime: vi.fn() },
    frequency: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn(), value: 0 },
    Q: { value: 0 },
    gain: {
      setTargetAtTime: vi.fn(),
      value: 0,
      setValueAtTime: vi.fn(),
      linearRampToValueAtTime: vi.fn(),
      exponentialRampToValueAtTime: vi.fn(),
    },
    buffer: null as unknown,
    connect: vi.fn(),
    disconnect: vi.fn(),
    start: vi.fn(),
    stop: vi.fn(),
    setPeriodicWave: vi.fn(),
  });
  const resume = vi.fn().mockResolvedValue(undefined);
  const ctx = {
    state,
    currentTime: 0,
    baseLatency: .005,
    outputLatency: .012,
    sampleRate: 44100,
    destination: {},
    resume,
    createOscillator: vi.fn(() => mkNode()),
    createGain: vi.fn(() => mkNode()),
    createBiquadFilter: vi.fn(() => mkNode()),
    createConvolver: vi.fn(() => mkNode()),
    createPeriodicWave: vi.fn(() => ({})),
    createBuffer: vi.fn((count: number, len: number) => {
      const channels = Array.from({ length: count }, () => new Float32Array(len));
      return { getChannelData: (channel: number) => channels[channel] };
    }),
    decodeAudioData: vi.fn(async (input: ArrayBuffer) => ({
      sampleRate: 44100,
      getChannelData: () => new Float32Array(input),
    })),
    createBufferSource: vi.fn(() => mkNode()),
  };
  return { ctx, resume };
}

describe('splashAudioEngine', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('supports built-in modes, persistence, and suspended AudioContext cold start', () => {
    const { ctx, resume } = makeMockAudioContext('suspended');
    vi.stubGlobal(
      'AudioContext',
      vi.fn(() => ctx),
    );
    const engine = createSplashAudioEngine();
    engine.loadSavedSoundPrefs();
    expect(engine.getSnapshot().soundMode).toBe('nekobell');

    // Cold-start suspended context resumes gracefully without throwing
    expect(() => engine.playSplashSound()).not.toThrow();
    expect(resume).toHaveBeenCalledTimes(1);

    // Running context synthesizes nekobell, kitten, chirp and respects off
    ctx.state = 'running';
    engine.setSoundMode('kitten');
    expect(localStorage.getItem(STORAGE_MODE_KEY)).toBe('kitten');
    engine.playSplashSound('kitten');
    expect(ctx.createOscillator).toHaveBeenCalled();

    const callsBeforeChirp = ctx.createOscillator.mock.calls.length;
    engine.setSoundMode('chirp');
    engine.playSplashSound('chirp');
    expect(ctx.createOscillator.mock.calls.length).toBeGreaterThan(callsBeforeChirp);

    const callsBeforeOff = ctx.createOscillator.mock.calls.length;
    engine.setSoundMode('off');
    engine.playSplashSound();
    expect(ctx.createOscillator.mock.calls.length).toBe(callsBeforeOff);
  });

  it('loads local recordings once and aligns their individual peaks with contact', async () => {
    const fetchAudio = vi.fn(async (url: string) => {
      const samples = new Float32Array(2000);
      samples[url.endsWith('sink.wav') ? 560 : 415] = -.1;
      return { ok: true, arrayBuffer: async () => samples.buffer };
    });
    vi.stubGlobal('fetch', fetchAudio);
    const { ctx } = makeMockAudioContext();
    vi.stubGlobal('AudioContext', vi.fn(() => ctx));
    const engine = createSplashAudioEngine();
    engine.playKeySound('sink');
    expect(ctx.createBufferSource).not.toHaveBeenCalled();
    engine.unlockAudio();
    engine.unlockAudio();
    await vi.waitFor(() => expect(ctx.decodeAudioData).toHaveBeenCalledTimes(4));
    expect(fetchAudio.mock.calls).toEqual([
      ['./audio/mx-brown-sink.wav'], ['./audio/mx-brown-lock.wav'],
      ['./audio/gate-unlock-rail.wav'], ['./audio/gear-drive.wav'],
    ]);
    engine.playKeySound('sink', 95);
    engine.playKeySound('lock', 95);
    engine.playKeySound('sink');
    const buffers = ctx.createBufferSource.mock.results.map(r => r.value.buffer);
    expect(buffers[0]).not.toBe(buffers[1]);
    expect(buffers[2]).toBe(buffers[0]);
    for (const [index, buffer] of buffers.slice(0, 2).entries()) {
      const samples = buffer.getChannelData(0).map(Math.abs);
      const peak = Math.max(...samples);
      const start = ctx.createBufferSource.mock.results[index].value.start.mock.calls[0][0];
      const heard = start + samples.indexOf(peak) / ctx.sampleRate + ctx.baseLatency + ctx.outputLatency;
      expect(heard).toBeCloseTo(.095, 5);
    }
    engine.setSoundMode('off');
    engine.playKeySound('lock');
    expect(ctx.createBufferSource).toHaveBeenCalledTimes(3);
  });

  it('shares a gear loop across moving controls and stops both loop and door on mute', async () => {
    const { ctx } = makeMockAudioContext();
    vi.stubGlobal('AudioContext', vi.fn(() => ctx));
    // A stronger stop at the end of the track must not shift the unlock cue.
    const track = new Float32Array(ctx.sampleRate * 4);
    track[4410] = .15;
    track[ctx.sampleRate * 3] = .18;
    vi.stubGlobal('fetch', async () => ({ ok: true, arrayBuffer: async () => track.buffer }));
    vi.stubGlobal('requestAnimationFrame', vi.fn());
    class Motion {
      playState = 'running';
      currentTime = 400;
      effect = { getComputedTiming: () => ({ duration: 1000, delay: 0 }) };
    }
    vi.stubGlobal('CSSTransition', Motion);
    const engine = createSplashAudioEngine();
    engine.unlockAudio();
    await engine.followGear(new Motion() as unknown as Animation);
    await engine.followGear(new Motion() as unknown as Animation);
    engine.playDoorSound(500);
    expect(ctx.createBufferSource).toHaveBeenCalledTimes(2);
    const [drive, door] = ctx.createBufferSource.mock.results.map(r => r.value);
    expect(drive.loop).toBe(true);
    expect(drive.playbackRate.setTargetAtTime).toHaveBeenCalledOnce();
    expect(drive.playbackRate.setTargetAtTime.mock.calls[0][0]).toBeLessThan(drive.playbackRate.value);
    expect(door.start.mock.calls[0][0]).toBeCloseTo(.383);
    engine.setSoundMode('off');
    expect(drive.stop).toHaveBeenCalledOnce();
    expect(door.stop).toHaveBeenCalledOnce();
    engine.playDoorSound(500);
    expect(ctx.createBufferSource).toHaveBeenCalledTimes(2);
  });

  it('uses a softened release recording for lift and a quieter second enter accent', async () => {
    const { ctx } = makeMockAudioContext();
    vi.stubGlobal('AudioContext', vi.fn(() => ctx));
    vi.stubGlobal('fetch', async () => ({ ok: true, arrayBuffer: async () => new Float32Array([1]).buffer }));
    const engine = createSplashAudioEngine();
    await engine.playButtonLift('left');
    await engine.playButtonLift('right');
    await engine.playButtonLift('enter');
    const sources = ctx.createBufferSource.mock.results.map(r => r.value);
    expect(sources).toHaveLength(4);
    expect(ctx.createOscillator).not.toHaveBeenCalled();
    expect(sources.every(s => s.buffer === sources[0].buffer && s.playbackRate.value < .65)).toBe(true);
    for (let i = 1; i < sources.length; i++) {
      expect(sources[i].playbackRate.value).toBeLessThan(sources[i - 1].playbackRate.value);
    }
    expect(sources[0].start.mock.calls[0][0]).toBeCloseTo(.207);
    expect(ctx.createGain.mock.results.at(-1)?.value.gain.value).toBeLessThan(.5);
    engine.setSoundMode('off');
    await engine.playButtonLift('enter');
    expect(ctx.createBufferSource).toHaveBeenCalledTimes(4);
  });

  it('persists <= 2MB audio in localStorage and falls back to object URL above 2MB', async () => {
    const playMock = vi.fn().mockResolvedValue(undefined);
    const pauseMock = vi.fn();
    vi.stubGlobal(
      'Audio',
      vi.fn((src: string) => ({
        src,
        currentTime: 0,
        volume: 1,
        play: playMock,
        pause: pauseMock,
      })),
    );
    const createObjectUrlSpy = vi.fn(() => 'blob:mock-audio');
    const revokeObjectUrlSpy = vi.fn();
    vi.stubGlobal('URL', {
      createObjectURL: createObjectUrlSpy,
      revokeObjectURL: revokeObjectUrlSpy,
    });

    const engine = createSplashAudioEngine();
    engine.loadSavedSoundPrefs();

    const smallFile = new File([new Uint8Array([1, 2, 3, 4])], 'bell.wav', { type: 'audio/wav' });
    const smallRes = await engine.importAudioFile(smallFile);
    expect(smallRes.persisted).toBe(true);
    expect(localStorage.getItem(STORAGE_NAME_KEY)).toBe('bell.wav');
    expect(localStorage.getItem(STORAGE_AUDIO_KEY)?.startsWith('data:audio/')).toBe(true);
    expect(engine.getSnapshot().soundMode).toBe('custom');

    const bigBytes = new Uint8Array(MAX_PERSIST_BYTES + 64);
    const bigFile = new File([bigBytes], 'huge_voice.ogg', { type: 'audio/ogg' });
    const bigRes = await engine.importAudioFile(bigFile);
    expect(bigRes.persisted).toBe(false);
    expect(createObjectUrlSpy).toHaveBeenCalledWith(bigFile);
    expect(engine.getSnapshot().customName).toBe('huge_voice.ogg');

    engine.clearCustomAudio();
    expect(revokeObjectUrlSpy).toHaveBeenCalledWith('blob:mock-audio');
    expect(engine.getSnapshot().hasCustomAudio).toBe(false);
    expect(engine.getSnapshot().soundMode).toBe('nekobell');
  });

  it('honors maintainer switches (SHOW_SOUND_PICKER, BUNDLED_AUDIO_URL, DEFAULT_SOUND_MODE)', () => {
    const playMock = vi.fn().mockResolvedValue(undefined);
    const audioCtor = vi.fn((src: string) => ({
      src,
      currentTime: 0,
      volume: 1,
      play: playMock,
      pause: vi.fn(),
    }));
    vi.stubGlobal('Audio', audioCtor);
    localStorage.setItem(STORAGE_MODE_KEY, 'off');

    const engine = createSplashAudioEngine({
      SHOW_SOUND_PICKER: false,
      BUNDLED_AUDIO_URL: '/audio/splash_meow.ogg',
      DEFAULT_SOUND_MODE: 'chirp',
    });
    engine.loadSavedSoundPrefs();

    const snap = engine.getSnapshot();
    expect(snap.showSoundPicker).toBe(false);
    // Ignores localStorage when SHOW_SOUND_PICKER is false
    expect(snap.soundMode).toBe('chirp');
    expect(audioCtor).toHaveBeenCalledWith('/audio/splash_meow.ogg');

    engine.playSplashSound();
    expect(playMock).toHaveBeenCalledTimes(1);
  });
});

/* Hello 3DNeko Studio — Web Audio Synthesizer & Local Splash Sound Engine */

export type SplashSoundMode = 'nekobell' | 'kitten' | 'chirp' | 'custom' | 'off';

export interface MaintainerAudioConfig {
  SHOW_SOUND_PICKER: boolean;
  BUNDLED_AUDIO_URL: string;
  DEFAULT_SOUND_MODE: Exclude<SplashSoundMode, 'custom'>;
}

export const MAINTAINER_AUDIO_CONFIG: MaintainerAudioConfig = {
  SHOW_SOUND_PICKER: true,
  BUNDLED_AUDIO_URL: '',
  DEFAULT_SOUND_MODE: 'nekobell',
};

export const STORAGE_MODE_KEY = 'hello_3dneko_splash_sound_mode';
export const STORAGE_AUDIO_KEY = 'hello_3dneko_splash_custom_audio';
export const STORAGE_NAME_KEY = 'hello_3dneko_splash_custom_name';
export const MAX_PERSIST_BYTES = 2 * 1024 * 1024; // 2 MB cap for localStorage persistence

const VALID_MODES = new Set<SplashSoundMode>(['nekobell', 'kitten', 'chirp', 'custom', 'off']);

export interface AudioSnapshot {
  soundMode: SplashSoundMode;
  hasCustomAudio: boolean;
  customName: string;
  showSoundPicker: boolean;
}

type AudioListener = (snap: AudioSnapshot) => void;

export interface ImportAudioOutcome {
  persisted: boolean;
  name: string;
}

export function createSplashAudioEngine(configOverride?: Partial<MaintainerAudioConfig>) {
  let config: MaintainerAudioConfig = {
    ...MAINTAINER_AUDIO_CONFIG,
    ...(configOverride || {}),
  };

  let _audioCtx: AudioContext | null = null;
  let _reverbNode: ConvolverNode | null = null;
  let _glottalWave: PeriodicWave | null = null;
  let _noiseBuffer: AudioBuffer | null = null;
  let _activeNodes: AudioScheduledSourceNode[] = [];
  let _bundledAudioEl: HTMLAudioElement | null = null;
  let _customAudioEl: HTMLAudioElement | null = null;
  let _customObjectUrl: string | null = null;
  let _soundMode: SplashSoundMode = config.DEFAULT_SOUND_MODE;
  let _customName = '';
  const _listeners = new Set<AudioListener>();

  function getSnapshot(): AudioSnapshot {
    return {
      soundMode: _soundMode,
      hasCustomAudio: Boolean(_customAudioEl),
      customName: _customName,
      showSoundPicker: config.SHOW_SOUND_PICKER,
    };
  }

  function notify(): void {
    const snap = getSnapshot();
    for (const listener of _listeners) {
      try {
        listener(snap);
      } catch {
        // Ignore subscriber errors
      }
    }
  }

  function subscribe(listener: AudioListener): () => void {
    _listeners.add(listener);
    return () => {
      _listeners.delete(listener);
    };
  }

  function loadSavedSoundPrefs(): void {
    if (config.BUNDLED_AUDIO_URL && typeof Audio !== 'undefined') {
      _bundledAudioEl = new Audio(config.BUNDLED_AUDIO_URL);
    } else {
      _bundledAudioEl = null;
    }
    _soundMode = config.DEFAULT_SOUND_MODE;
    _customAudioEl = null;
    _customName = '';
    if (!config.SHOW_SOUND_PICKER) {
      notify();
      return;
    }

    try {
      if (typeof localStorage === 'undefined') {
        notify();
        return;
      }
      const savedMode = localStorage.getItem(STORAGE_MODE_KEY) as SplashSoundMode | null;
      const savedData = localStorage.getItem(STORAGE_AUDIO_KEY);
      const savedName = localStorage.getItem(STORAGE_NAME_KEY) || '';
      if (savedData && savedData.startsWith('data:audio/') && typeof Audio !== 'undefined') {
        _customAudioEl = new Audio(savedData);
        _customName = savedName || 'custom-audio';
      }
      if (savedMode && VALID_MODES.has(savedMode)) {
        _soundMode = savedMode === 'custom' && !_customAudioEl ? config.DEFAULT_SOUND_MODE : savedMode;
      }
    } catch {
      _soundMode = config.DEFAULT_SOUND_MODE;
    }
    notify();
  }

  function setSoundMode(mode: SplashSoundMode): void {
    if (mode === 'custom' && !_customAudioEl) return;
    _soundMode = VALID_MODES.has(mode) ? mode : config.DEFAULT_SOUND_MODE;
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STORAGE_MODE_KEY, _soundMode);
      }
    } catch {
      // Ignore storage quota / privacy mode errors
    }
    notify();
  }

  function ensureAudioEngine(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AC =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    if (!_audioCtx) {
      _audioCtx = new AC();

      // Warm glottal PeriodicWave for short kitten/chirp synth options (20 harmonics)
      const harmonics = 20;
      const real = new Float32Array(harmonics + 1);
      const imag = new Float32Array(harmonics + 1);
      for (let k = 1; k <= harmonics; k++) {
        imag[k] = 1 / Math.pow(k, 1.55);
      }
      _glottalWave = _audioCtx.createPeriodicWave(real, imag, { disableNormalization: false });

      const sr = _audioCtx.sampleRate;
      _noiseBuffer = _audioCtx.createBuffer(1, Math.floor(sr * 0.5), sr);
      const nd = _noiseBuffer.getChannelData(0);
      for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

      // Short airy hall tail (~0.58s) so bell/meow feels spatial yet crisp
      const irLen = Math.floor(sr * 0.58);
      const irBuf = _audioCtx.createBuffer(2, irLen, sr);
      for (let ch = 0; ch < 2; ch++) {
        const data = irBuf.getChannelData(ch);
        let lp = 0;
        for (let i = 0; i < irLen; i++) {
          const env = Math.pow(1 - i / irLen, 3.1);
          const raw = (Math.random() * 2 - 1) * env;
          lp = lp * 0.72 + raw * 0.28;
          data[i] = lp;
        }
      }
      _reverbNode = _audioCtx.createConvolver();
      _reverbNode.buffer = irBuf;
      _reverbNode.connect(_audioCtx.destination);
    }
    return _audioCtx;
  }

  function unlockAudio(): void {
    const ctx = ensureAudioEngine();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
  }

  function stopActiveSound(): void {
    for (const n of _activeNodes) {
      try {
        n.stop();
      } catch {
        // Ignore already-stopped nodes
      }
      try {
        n.disconnect();
      } catch {
        // Ignore disconnect errors
      }
    }
    _activeNodes = [];
    for (const el of [_customAudioEl, _bundledAudioEl]) {
      if (!el) continue;
      try {
        el.pause();
        el.currentTime = 0;
      } catch {
        // Ignore media reset errors
      }
    }
  }

  function synthesizeSplashSound(ctx: AudioContext, mode: SplashSoundMode): void {
    if (mode === 'off' || mode === 'custom') return;
    const now = ctx.currentTime + 0.012;

    // Default: Anime Neko Bell (B5 / E6 / B6 + triangle overtones + 0.58s hall reverb)
    if (mode === 'nekobell') {
      const bellNotes = [
        { freq: 987.77, overtone: 2963.3, delay: 0.0, peak: 0.14, tail: 0.24 },
        { freq: 1318.51, overtone: 3955.5, delay: 0.075, peak: 0.18, tail: 0.56 },
        { freq: 1975.53, overtone: 3951.1, delay: 0.115, peak: 0.08, tail: 0.42 },
      ];
      for (const n of bellNotes) {
        const t0 = now + n.delay;
        const main = ctx.createOscillator();
        main.type = 'sine';
        main.frequency.setValueAtTime(n.freq, t0);
        main.frequency.exponentialRampToValueAtTime(n.freq * 1.006, t0 + 0.04);

        const ov = ctx.createOscillator();
        ov.type = 'triangle';
        ov.frequency.setValueAtTime(n.overtone, t0);

        const gMain = ctx.createGain();
        gMain.gain.setValueAtTime(0.0001, t0);
        gMain.gain.linearRampToValueAtTime(n.peak, t0 + 0.01);
        gMain.gain.exponentialRampToValueAtTime(0.0001, t0 + n.tail);

        const gOv = ctx.createGain();
        gOv.gain.setValueAtTime(0.0001, t0);
        gOv.gain.linearRampToValueAtTime(n.peak * 0.22, t0 + 0.008);
        gOv.gain.exponentialRampToValueAtTime(0.0001, t0 + n.tail * 0.45);

        main.connect(gMain);
        ov.connect(gOv);
        gMain.connect(ctx.destination);
        gOv.connect(ctx.destination);
        if (_reverbNode) {
          const wet = ctx.createGain();
          wet.gain.value = 0.28;
          gMain.connect(wet);
          wet.connect(_reverbNode);
        }
        main.start(t0);
        ov.start(t0);
        main.stop(t0 + n.tail + 0.04);
        ov.stop(t0 + n.tail + 0.04);
        _activeNodes.push(main, ov);
      }
      return;
    }

    // Optional built-in short kitten & perky chirp synths (20-harmonic glottal + 3 formants + breath noise)
    const isChirp = mode === 'chirp';
    const dur = isChirp ? 0.26 : 0.3;

    const voiceGain = ctx.createGain();
    voiceGain.gain.setValueAtTime(0.0001, now);
    voiceGain.gain.linearRampToValueAtTime(0.2, now + 0.032);
    voiceGain.gain.linearRampToValueAtTime(0.4, now + dur * 0.34);
    voiceGain.gain.exponentialRampToValueAtTime(0.22, now + dur * 0.72);
    voiceGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    const warmth = ctx.createBiquadFilter();
    warmth.type = 'lowpass';
    warmth.frequency.setValueAtTime(5200, now);
    warmth.Q.value = 0.7;

    const dryGain = ctx.createGain();
    dryGain.gain.value = 0.84;
    const wetGain = ctx.createGain();
    wetGain.gain.value = 0.18;

    voiceGain.connect(warmth);
    warmth.connect(dryGain);
    warmth.connect(wetGain);
    dryGain.connect(ctx.destination);
    if (_reverbNode) wetGain.connect(_reverbNode);

    const osc = ctx.createOscillator();
    if (_glottalWave) osc.setPeriodicWave(_glottalWave);
    if (isChirp) {
      osc.frequency.setValueAtTime(690, now);
      osc.frequency.exponentialRampToValueAtTime(910, now + 0.06);
      osc.frequency.exponentialRampToValueAtTime(1120, now + 0.14);
      osc.frequency.exponentialRampToValueAtTime(1240, now + dur * 0.82);
      osc.frequency.exponentialRampToValueAtTime(1060, now + dur);
    } else {
      osc.frequency.setValueAtTime(710, now);
      osc.frequency.exponentialRampToValueAtTime(980, now + 0.055);
      osc.frequency.exponentialRampToValueAtTime(1160, now + dur * 0.38);
      osc.frequency.exponentialRampToValueAtTime(970, now + dur * 0.74);
      osc.frequency.exponentialRampToValueAtTime(840, now + dur);
    }

    const vib = ctx.createOscillator();
    const vibDepth = ctx.createGain();
    vib.frequency.value = 8.4;
    vibDepth.gain.setValueAtTime(0, now);
    vibDepth.gain.linearRampToValueAtTime(10, now + 0.08);
    vibDepth.gain.linearRampToValueAtTime(4, now + dur);
    vib.connect(vibDepth);
    vibDepth.connect(osc.frequency);

    const formants: Array<{ q: number; gain: number; curve: Array<[number, number]> }> = isChirp
      ? [
          {
            q: 3.8,
            gain: 1.05,
            curve: [
              [0, 380],
              [0.04, 620],
              [0.13, 1080],
              [dur, 720],
            ],
          },
          {
            q: 5.0,
            gain: 0.9,
            curve: [
              [0, 1450],
              [0.05, 2900],
              [0.15, 2350],
              [dur, 1780],
            ],
          },
          {
            q: 6.0,
            gain: 0.3,
            curve: [
              [0, 3200],
              [0.12, 3750],
              [dur, 3300],
            ],
          },
        ]
      : [
          {
            q: 3.8,
            gain: 1.05,
            curve: [
              [0, 360],
              [0.045, 580],
              [dur * 0.36, 1060],
              [dur * 0.75, 720],
              [dur, 520],
            ],
          },
          {
            q: 5.0,
            gain: 0.9,
            curve: [
              [0, 1380],
              [0.05, 2820],
              [dur * 0.44, 1980],
              [dur, 1220],
            ],
          },
          {
            q: 6.0,
            gain: 0.28,
            curve: [
              [0, 3150],
              [dur * 0.35, 3680],
              [dur, 2950],
            ],
          },
        ];

    for (const f of formants) {
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = f.q;
      bp.frequency.setValueAtTime(f.curve[0][1], now);
      for (let i = 1; i < f.curve.length; i++) {
        bp.frequency.exponentialRampToValueAtTime(f.curve[i][1], now + f.curve[i][0]);
      }
      const fg = ctx.createGain();
      fg.gain.value = f.gain;
      osc.connect(bp);
      bp.connect(fg);
      fg.connect(voiceGain);
    }

    const breath = ctx.createBufferSource();
    breath.buffer = _noiseBuffer;
    const breathBp = ctx.createBiquadFilter();
    breathBp.type = 'bandpass';
    breathBp.frequency.value = 2850;
    breathBp.Q.value = 1.9;
    const breathGain = ctx.createGain();
    breathGain.gain.setValueAtTime(0.0001, now);
    breathGain.gain.linearRampToValueAtTime(0.042, now + 0.028);
    breathGain.gain.exponentialRampToValueAtTime(0.0001, now + dur * 0.78);
    breath.connect(breathBp);
    breathBp.connect(breathGain);
    breathGain.connect(voiceGain);

    osc.start(now);
    vib.start(now);
    breath.start(now);
    osc.stop(now + dur + 0.04);
    vib.stop(now + dur + 0.04);
    breath.stop(now + dur + 0.04);
    _activeNodes.push(osc, vib, breath);
  }

  const keySounds = new Map<'sink' | 'lock', AudioBuffer>();
  const latchLead = .024;

  function makeKeySound(ctx: AudioContext, action: 'sink' | 'lock'): AudioBuffer {
    const rate = ctx.sampleRate;
    const buffer = ctx.createBuffer(1, Math.ceil(rate * .13), rate);
    const samples = buffer.getChannelData(0);
    // Each strike excites a handful of short, inharmonic metal resonances.
    // Frequency in Hz, relative strength and decay in milliseconds.
    type Mode = [number, number, number];
    const housing: Mode[] = [
      [286, .76, 13], [473, .52, 10], [817, .48, 8], [1463, .32, 5], [2561, .18, 3],
    ];
    const pawl: Mode[] = [
      [641, .46, 9], [1217, .55, 11], [1931, .62, 7], [3127, .36, 5], [4381, .16, 3],
    ];
    const strike = (offset: number, level: number, modes: Mode[]) => {
      const start = Math.round(offset * rate);
      for (const [hz, weight, decay] of modes) {
        for (let i = start; i < samples.length; i++) {
          const t = (i - start) / rate;
          const envelope = (1 - Math.exp(-3700 * t)) * Math.exp(-1000 * t / decay);
          samples[i] += level * weight * envelope * Math.sin(2 * Math.PI * hz * t);
        }
      }
    };
    if (action === 'sink') {
      strike(0, 1, housing);
      strike(.009, .23, pawl);
    } else {
      // The pawl brushes the catch before it snaps home.
      strike(0, .32, pawl);
      strike(latchLead, 1, pawl);
      strike(latchLead + .001, .48, housing);
    }
    let peak = 0;
    for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
    const gain = (action === 'sink' ? .082 : .078) / peak;
    for (let i = 0; i < samples.length; i++) samples[i] *= gain;
    return buffer;
  }

  function playKeySound(action: 'sink' | 'lock', msToImpact = 0): void {
    const ctx = _audioCtx;
    if (_soundMode === 'off' || !ctx || ctx.state !== 'running') return;
    const latency = Math.min(.075, (ctx.baseLatency || 0) + (ctx.outputLatency || 0));
    const impact = ctx.currentTime + msToImpact / 1000 - latency;
    const source = ctx.createBufferSource();
    if (!keySounds.has(action)) keySounds.set(action, makeKeySound(ctx, action));
    source.buffer = keySounds.get(action)!;
    source.connect(ctx.destination);
    source.onended = () => source.disconnect();
    source.start(Math.max(ctx.currentTime, impact - (action === 'lock' ? latchLead : 0)));
  }

  function playDropletSound(step: 'left' | 'right' | 'enter'): void {
    if (_soundMode === 'off') return;
    const ctx = ensureAudioEngine();
    if (!ctx || ctx.state !== 'running') return;
    const hz = { left: 580, right: 660, enter: 760 }[step];
    const notes = step === 'enter' ? [0, 0.16] : [0];
    for (const offset of notes) {
      const time = ctx.currentTime + offset;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const wet = ctx.createGain();
      osc.frequency.setValueAtTime(hz * (1 + offset), time);
      osc.frequency.exponentialRampToValueAtTime(hz * 2.15, time + 0.06);
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(0.09, time + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.15);
      wet.gain.value = 0.22;
      osc.connect(gain);
      gain.connect(ctx.destination);
      gain.connect(wet);
      if (_reverbNode) wet.connect(_reverbNode);
      osc.onended = () => { osc.disconnect(); gain.disconnect(); wet.disconnect(); };
      osc.start(time);
      osc.stop(time + 0.16);
    }
  }

  function playSplashSound(modeOverride?: SplashSoundMode): void {
    const mode = modeOverride || _soundMode;
    if (mode === 'off') return;
    stopActiveSound();

    if (mode === 'custom' && _customAudioEl) {
      _customAudioEl.currentTime = 0;
      _customAudioEl.volume = 0.68;
      Promise.resolve(_customAudioEl.play()).catch(() => {});
      return;
    }

    if (!modeOverride && _bundledAudioEl) {
      _bundledAudioEl.currentTime = 0;
      _bundledAudioEl.volume = 0.68;
      Promise.resolve(_bundledAudioEl.play()).catch(() => {});
      return;
    }

    const ctx = ensureAudioEngine();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx
        .resume()
        .then(() => {
          if (ctx.state === 'running') synthesizeSplashSound(ctx, mode);
        })
        .catch(() => {});
      return;
    }
    synthesizeSplashSound(ctx, mode);
  }

  function applyCustomAudioDataUrl(dataUrl: string, name: string): boolean {
    if (_customObjectUrl) {
      URL.revokeObjectURL(_customObjectUrl);
      _customObjectUrl = null;
    }
    _customName = name;
    let persisted = false;
    if (dataUrl.startsWith('data:audio/') && dataUrl.length <= MAX_PERSIST_BYTES * 1.4) {
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(STORAGE_AUDIO_KEY, dataUrl);
          localStorage.setItem(STORAGE_NAME_KEY, name);
          persisted = true;
        }
      } catch {
        persisted = false;
      }
    }
    _customAudioEl = typeof Audio !== 'undefined' ? new Audio(dataUrl) : null;
    setSoundMode('custom');
    playSplashSound('custom');
    return persisted;
  }

  function importAudioFile(file: File): Promise<ImportAudioOutcome> {
    if (_customObjectUrl) {
      URL.revokeObjectURL(_customObjectUrl);
      _customObjectUrl = null;
    }
    _customName = file.name;

    if (file.size <= MAX_PERSIST_BYTES && typeof FileReader !== 'undefined') {
      return new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () => {
          const dataUrl = typeof reader.result === 'string' ? reader.result : '';
          if (!dataUrl.startsWith('data:audio/')) {
            _customObjectUrl = URL.createObjectURL(file);
            _customAudioEl = typeof Audio !== 'undefined' ? new Audio(_customObjectUrl) : null;
            setSoundMode('custom');
            playSplashSound('custom');
            resolve({ persisted: false, name: file.name });
            return;
          }
          const persisted = applyCustomAudioDataUrl(dataUrl, file.name);
          resolve({ persisted, name: file.name });
        };
        reader.onerror = () => {
          _customObjectUrl = URL.createObjectURL(file);
          _customAudioEl = typeof Audio !== 'undefined' ? new Audio(_customObjectUrl) : null;
          setSoundMode('custom');
          playSplashSound('custom');
          resolve({ persisted: false, name: file.name });
        };
        reader.readAsDataURL(file);
      });
    }

    _customObjectUrl = URL.createObjectURL(file);
    _customAudioEl = typeof Audio !== 'undefined' ? new Audio(_customObjectUrl) : null;
    setSoundMode('custom');
    playSplashSound('custom');
    return Promise.resolve({ persisted: false, name: file.name });
  }

  function clearCustomAudio(): void {
    stopActiveSound();
    if (_customObjectUrl) {
      URL.revokeObjectURL(_customObjectUrl);
      _customObjectUrl = null;
    }
    _customAudioEl = null;
    _customName = '';
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(STORAGE_AUDIO_KEY);
        localStorage.removeItem(STORAGE_NAME_KEY);
      }
    } catch {
      // Ignore storage errors
    }
    setSoundMode(config.DEFAULT_SOUND_MODE);
  }

  function configureForTest(nextConfig: Partial<MaintainerAudioConfig>): void {
    config = { ...MAINTAINER_AUDIO_CONFIG, ...nextConfig };
    _audioCtx = null;
    keySounds.clear();
    _reverbNode = null;
    _glottalWave = null;
    _noiseBuffer = null;
    _activeNodes = [];
    loadSavedSoundPrefs();
  }

  return {
    getSnapshot,
    subscribe,
    loadSavedSoundPrefs,
    setSoundMode,
    unlockAudio,
    stopActiveSound,
    playSplashSound,
    playDropletSound,
    playKeySound,
    importAudioFile,
    applyCustomAudioDataUrl,
    clearCustomAudio,
    configureForTest,
  };
}

export const splashAudioEngine = createSplashAudioEngine();

import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { splashAudioEngine, type AudioSnapshot, type SplashSoundMode } from '../../audio/splashAudioEngine';
import { useI18n } from '../../i18n/useI18n';
import { desktopBridge } from '../../platform/desktopBridge';
import { useSplashStore } from '../../stores/splashStore';
import { useUiStore } from '../../stores/uiStore';

export function SplashSoundPopover() {
  const { t } = useI18n();
  const isOpen = useSplashStore((s) => s.soundPopoverOpen);
  const setSoundPopoverOpen = useSplashStore((s) => s.setSoundPopoverOpen);
  const playSplash = useSplashStore((s) => s.play);
  const showToast = useUiStore((s) => s.showToast);

  const [audioSnap, setAudioSnap] = useState<AudioSnapshot>(() => splashAudioEngine.getSnapshot());
  const [statusMsg, setStatusMsg] = useState<string>('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const statusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setAudioSnap(splashAudioEngine.getSnapshot());
    return splashAudioEngine.subscribe(setAudioSnap);
  }, []);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (!isOpen) return;
      const target = e.target as Element | null;
      if (target?.closest('#splash-sound-popover') || target?.closest('#ob-btn-splash-sound')) {
        return;
      }
      setSoundPopoverOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        setSoundPopoverOpen(false);
      }
    };
    document.addEventListener('click', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('click', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, setSoundPopoverOpen]);

  useEffect(() => {
    return () => {
      if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
    };
  }, []);

  if (!audioSnap.showSoundPicker) {
    return null;
  }

  const announceStatus = (msg: string, isErr = false) => {
    setStatusMsg(msg);
    if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
    statusTimerRef.current = setTimeout(() => setStatusMsg(''), 3200);
    showToast(msg, isErr);
  };

  const handleSelectMode = (mode: SplashSoundMode) => {
    splashAudioEngine.unlockAudio();
    if (mode === 'custom' && !audioSnap.hasCustomAudio) return;
    splashAudioEngine.setSoundMode(mode);
    if (mode !== 'off') {
      splashAudioEngine.playSplashSound(mode);
    }
  };

  const handleUploadClick = async () => {
    splashAudioEngine.unlockAudio();
    if (desktopBridge.isDesktop()) {
      try {
        const picked = await desktopBridge.pickAudioFile();
        if (picked) {
          const persisted = splashAudioEngine.applyCustomAudioDataUrl(picked.dataUrl, picked.name);
          announceStatus(`${t(persisted ? 'splashSndLoaded' : 'splashSndLoadedSession')}: ${picked.name}`);
        }
      } catch (err) {
        announceStatus(err instanceof Error ? err.message : String(err), true);
      }
      return;
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
      fileInputRef.current.click();
    }
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const outcome = await splashAudioEngine.importAudioFile(file);
    announceStatus(
      `${t(outcome.persisted ? 'splashSndLoaded' : 'splashSndLoadedSession')}: ${outcome.name}`,
    );
  };

  const handleTest = () => {
    splashAudioEngine.unlockAudio();
    if (audioSnap.soundMode === 'off') {
      splashAudioEngine.setSoundMode('nekobell');
    }
    splashAudioEngine.playSplashSound();
  };

  const handleReplay = () => {
    splashAudioEngine.unlockAudio();
    setSoundPopoverOpen(false);
    playSplash(true);
  };

  return (
    <div
      id="splash-sound-popover"
      className={`splash-sound-pop ${isOpen ? '' : 'hidden'}`.trim()}
      role="dialog"
      aria-label="Splash Sound Settings"
    >
      <div className="splash-sound-head">
        <span id="splash-snd-title" className="splash-sound-title">
          {t('splashSndTitle')}
        </span>
        <button
          id="btn-splash-snd-close"
          type="button"
          className="btn splash-sound-close"
          aria-label="Close"
          onClick={() => setSoundPopoverOpen(false)}
        >
          ✕
        </button>
      </div>

      <div className="splash-sound-grid">
        <button
          type="button"
          className={`btn splash-snd-opt ${audioSnap.soundMode === 'nekobell' ? 'is-active' : ''}`.trim()}
          data-splash-sound="nekobell"
          id="splash-snd-opt-bell"
          onClick={() => handleSelectMode('nekobell')}
        >
          {t('splashSndBell')}
        </button>
        <button
          type="button"
          className={`btn splash-snd-opt ${audioSnap.soundMode === 'kitten' ? 'is-active' : ''}`.trim()}
          data-splash-sound="kitten"
          id="splash-snd-opt-kitten"
          onClick={() => handleSelectMode('kitten')}
        >
          {t('splashSndKitten')}
        </button>
        <button
          type="button"
          className={`btn splash-snd-opt ${audioSnap.soundMode === 'chirp' ? 'is-active' : ''}`.trim()}
          data-splash-sound="chirp"
          id="splash-snd-opt-chirp"
          onClick={() => handleSelectMode('chirp')}
        >
          {t('splashSndChirp')}
        </button>
        <button
          type="button"
          className={`btn splash-snd-opt ${audioSnap.soundMode === 'off' ? 'is-active' : ''}`.trim()}
          data-splash-sound="off"
          id="splash-snd-opt-off"
          onClick={() => handleSelectMode('off')}
        >
          {t('splashSndOff')}
        </button>
      </div>

      <div className="splash-sound-import">
        <button
          id="btn-splash-snd-upload"
          type="button"
          className="btn btn-full"
          onClick={() => {
            void handleUploadClick();
          }}
        >
          {t('splashSndUpload')}
        </button>
        <input
          ref={fileInputRef}
          id="splash-snd-file"
          type="file"
          accept="audio/*"
          className="hidden"
          onChange={(e) => {
            void handleFileChange(e);
          }}
        />
        <div
          id="splash-snd-custom-bar"
          className={`splash-sound-custom ${audioSnap.hasCustomAudio ? '' : 'hidden'} ${
            audioSnap.hasCustomAudio && audioSnap.soundMode === 'custom' ? 'is-active' : ''
          }`.trim()}
        >
          <button
            type="button"
            id="splash-snd-opt-custom"
            className="splash-sound-custom-name"
            data-splash-sound="custom"
            onClick={() => handleSelectMode('custom')}
          >
            <span>🎵</span>
            <span id="splash-snd-custom-name" className="mono">
              {audioSnap.customName}
            </span>
          </button>
          <button
            id="btn-splash-snd-clear"
            type="button"
            className="btn splash-sound-clear"
            onClick={() => splashAudioEngine.clearCustomAudio()}
          >
            {t('splashSndClear')}
          </button>
        </div>
      </div>

      <div className="splash-sound-actions">
        <button id="btn-splash-snd-test" type="button" className="btn" onClick={handleTest}>
          {t('splashSndTest')}
        </button>
        <button id="btn-splash-snd-replay" type="button" className="btn btn-primary" onClick={handleReplay}>
          {t('splashSndReplay')}
        </button>
      </div>

      <div
        id="splash-snd-status"
        className={`splash-sound-status ${statusMsg ? '' : 'hidden'}`.trim()}
        aria-live="polite"
      >
        {statusMsg}
      </div>

      <div id="splash-snd-hint" className="splash-sound-hint">
        {t('splashSndHint')}
      </div>
    </div>
  );
}

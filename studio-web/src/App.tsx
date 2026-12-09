import { useEffect } from 'react';
import { splashAudioEngine } from './audio/splashAudioEngine';
import { StudioIcon } from './components/icons/StudioIcons';
import { ToastBanner } from './components/shared/ToastBanner';
import { SplashSoundPopover } from './components/splash/SplashSoundPopover';
import { SplashStage } from './components/splash/SplashStage';
import { useI18n } from './i18n/useI18n';
import { desktopBridge } from './platform/desktopBridge';
import { useServerStore } from './stores/serverStore';
import { useSplashStore, type UnderlayPhase } from './stores/splashStore';
import { useUiStore } from './stores/uiStore';
import { configureTransport } from './transport/apiBase';
import { connectStudioSSE } from './transport/sseClient';
import { StudioAPI } from './transport/studioApi';

function underlayClassName(phase: UnderlayPhase): string {
  if (phase === 'pre') return 'splash-underlay-pre';
  if (phase === 'reveal') return 'splash-underlay-reveal';
  if (phase === 'reveal-quick') return 'splash-underlay-reveal is-quick-skip';
  return '';
}

export function App() {
  const { t } = useI18n();
  const serverState = useServerStore((s) => s.serverState);
  const sseStatus = useServerStore((s) => s.sseStatus);
  const backendInfo = useServerStore((s) => s.backendInfo);
  const bootError = useServerStore((s) => s.bootError);
  const setServerState = useServerStore((s) => s.setServerState);
  const applyLogEntry = useServerStore((s) => s.applyLogEntry);
  const applyMcpActivity = useServerStore((s) => s.applyMcpActivity);
  const applyJobUpdate = useServerStore((s) => s.applyJobUpdate);
  const setSseStatus = useServerStore((s) => s.setSseStatus);
  const setBackendInfo = useServerStore((s) => s.setBackendInfo);
  const setBootError = useServerStore((s) => s.setBootError);

  const underlayPhase = useSplashStore((s) => s.underlayPhase);
  const soundPopoverOpen = useSplashStore((s) => s.soundPopoverOpen);
  const toggleSoundPopover = useSplashStore((s) => s.toggleSoundPopover);
  const playSplash = useSplashStore((s) => s.play);

  const lang = useUiStore((s) => s.lang);
  const toggleTheme = useUiStore((s) => s.toggleTheme);
  const showToast = useUiStore((s) => s.showToast);

  useEffect(() => {
    splashAudioEngine.loadSavedSoundPrefs();
    playSplash(false);

    let active = true;
    let closeSse: (() => void) | null = null;

    const boot = async () => {
      try {
        const info = await desktopBridge.initBackend();
        if (!active) return;
        setBackendInfo(info);
        configureTransport({
          baseUrl: info.baseUrl,
          sessionAuth: info.sessionAuth,
        });

        try {
          const initialState = await StudioAPI.getState();
          if (!active) return;
          setServerState(initialState);
        } catch (err) {
          if (active) {
            setBootError(err instanceof Error ? err.message : String(err));
          }
        }

        if (!active) return;
        closeSse = connectStudioSSE({
          onOpen: () => setSseStatus('online'),
          onError: () => setSseStatus('reconnecting'),
          state: (data) => {
            if (data) setServerState(data);
          },
          log: (row) => applyLogEntry(row),
          mcp_activity: (entry) => applyMcpActivity(entry),
          job: (job) => applyJobUpdate(job),
        });
      } catch (err) {
        if (active) {
          setBootError(err instanceof Error ? err.message : String(err));
        }
      }
    };

    void boot();

    return () => {
      active = false;
      if (closeSse) closeSse();
      useSplashStore.getState().reset();
    };
  }, [applyJobUpdate, applyLogEntry, applyMcpActivity, playSplash, setBackendInfo, setBootError, setServerState, setSseStatus]);

  const showGate = !serverState?.onboarding_completed;
  const underlayCls = underlayClassName(underlayPhase);
  const showSoundPicker = splashAudioEngine.getSnapshot().showSoundPicker;

  const handleToggleLang = async () => {
    const next = lang === 'zh' ? 'en' : 'zh';
    try {
      const updated = await StudioAPI.setPreferences({ lang: next });
      setServerState(updated);
    } catch {
      useUiStore.getState().setLang(next);
    }
  };

  return (
    <>
      <SplashStage />
      <SplashSoundPopover />

      <div id="onboarding-view" className={`gate-screen ${showGate ? '' : 'hidden'} ${underlayCls}`.trim()}>
        <header className="gate-topbar">
          <div className="brand">
            <div className="brand-mark">
              <StudioIcon name="cube" />
            </div>
            <div>
              <div className="row" style={{ gap: 6 }}>
                <h1 className="brand-title">Hello 3DNeko Studio</h1>
                <span className="frame-tag frame-tag-accent">v0.2.1 · BY GuanXuanCS</span>
              </div>
              <div id="ob-subtitle" className="brand-sub">
                {t('obSubtitle')}
              </div>
            </div>
          </div>

          <div className="row" style={{ gap: 6 }}>
            <button
              id="ob-btn-replay"
              type="button"
              className="btn"
              onClick={() => playSplash(true)}
            >
              Hello Neko
            </button>
            {showSoundPicker && (
              <button
                id="ob-btn-splash-sound"
                type="button"
                className="btn"
                aria-expanded={soundPopoverOpen}
                onClick={(e) => {
                  e.stopPropagation();
                  splashAudioEngine.unlockAudio();
                  toggleSoundPopover();
                }}
              >
                {t('splashSoundBtn')}
              </button>
            )}
            <button id="ob-btn-lang" type="button" className="btn" onClick={() => void handleToggleLang()}>
              {t('langBtn')}
            </button>
            <button
              id="ob-btn-theme"
              type="button"
              className="btn"
              onClick={() => {
                const next = toggleTheme();
                showToast(next === 'light' ? 'Light Theme' : 'Dark Theme');
              }}
            >
              {t('themeBtn')}
            </button>
          </div>
        </header>

        <main className="gate-main">
          <section className="agent-prompt-box">
            <div className="between" style={{ flexWrap: 'wrap' }}>
              <h2 id="ob-ai-headline" className="agent-prompt-headline">
                {t('obHeadline')}
              </h2>
              <span className={`badge ${sseStatus === 'online' ? 'badge-ok' : 'badge-warn'}`}>
                {sseStatus === 'online' ? t('sseOnline') : t('sseReconn')}
              </span>
            </div>
            <div className="howto-strip">
              <span id="ob-howto-line">{t('obHowTo')}</span>
              <span className="badge mono">{backendInfo.mcpUrl || '/mcp'}</span>
            </div>
            {bootError && (
              <div className="badge badge-warn mono" role="status">
                {bootError}
              </div>
            )}
          </section>
        </main>
      </div>

      <div id="studio-view" className={`shell ${showGate ? 'hidden' : ''} ${underlayCls}`.trim()} />
      <ToastBanner />
    </>
  );
}

export default App;

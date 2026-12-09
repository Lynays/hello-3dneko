import { useEffect } from 'react';
import { splashAudioEngine } from './audio/splashAudioEngine';
import { LeftRail } from './components/left-rail/LeftRail';
import { OnboardingGate } from './components/onboarding/OnboardingGate';
import { ToastBanner } from './components/shared/ToastBanner';
import { SplashSoundPopover } from './components/splash/SplashSoundPopover';
import { SplashStage } from './components/splash/SplashStage';
import { Topbar } from './components/topbar/Topbar';
import { useI18n } from './i18n/useI18n';
import { desktopBridge } from './platform/desktopBridge';
import { selectActiveStage, useServerStore } from './stores/serverStore';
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
  const setServerState = useServerStore((s) => s.setServerState);
  const applyLogEntry = useServerStore((s) => s.applyLogEntry);
  const applyMcpActivity = useServerStore((s) => s.applyMcpActivity);
  const applyJobUpdate = useServerStore((s) => s.applyJobUpdate);
  const setSseStatus = useServerStore((s) => s.setSseStatus);
  const setBackendInfo = useServerStore((s) => s.setBackendInfo);
  const setBootError = useServerStore((s) => s.setBootError);

  const underlayPhase = useSplashStore((s) => s.underlayPhase);
  const playSplash = useSplashStore((s) => s.play);
  const centerMode = useUiStore((s) => s.centerMode);
  const setCenterMode = useUiStore((s) => s.setCenterMode);
  const rightTab = useUiStore((s) => s.rightTab);
  const setRightTab = useUiStore((s) => s.setRightTab);

  useEffect(() => {
    splashAudioEngine.loadSavedSoundPrefs();
    playSplash(false);

    let active = true;
    let closeSse: (() => void) | null = null;
    const unsubDrop = desktopBridge.onFileDrop((paths) => {
      const first = paths[0];
      if (!first) return;
      if (/\.(glb|gltf|blend)$/i.test(first)) {
        useUiStore.getState().setBlenderInputPath(first);
        useUiStore.getState().showToast(`Bound 3D asset: ${first.split(/[\\/]/).pop() || first}`);
      } else if (/\.(png|jpe?g|webp)$/i.test(first)) {
        const activeStage = selectActiveStage(useServerStore.getState().serverState);
        void StudioAPI.ingestTurnaround({
          stage_id: activeStage?.id,
          image_path: first,
          brief: useUiStore.getState().taBriefDraft.trim(),
          source_kind: 'drop',
        })
          .then(async () => {
            useUiStore.getState().setCenterMode('turnaround2d');
            const fresh = await StudioAPI.getState();
            useServerStore.getState().setServerState(fresh);
            useUiStore.getState().showToast(`Bound 2D sheet: ${first.split(/[\\/]/).pop() || first}`);
          })
          .catch((err) => {
            useUiStore.getState().showToast(err instanceof Error ? err.message : String(err), true);
          });
      }
    });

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
          render_complete: () => {
            setCenterMode('blender_live');
          },
          turnaround_ready: () => {
            setCenterMode('turnaround2d');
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
      unsubDrop();
      if (closeSse) closeSse();
      useSplashStore.getState().reset();
    };
  }, [
    applyJobUpdate,
    applyLogEntry,
    applyMcpActivity,
    playSplash,
    setBackendInfo,
    setBootError,
    setCenterMode,
    setServerState,
    setSseStatus,
  ]);

  const showGate = !serverState?.onboarding_completed;
  const underlayCls = underlayClassName(underlayPhase);

  return (
    <>
      <SplashStage />
      <SplashSoundPopover />
      <OnboardingGate />

      <div id="studio-view" className={`shell ${showGate ? 'hidden' : ''} ${underlayCls}`.trim()}>
        <Topbar />
        <main className="workspace">
          <LeftRail />

          <section className="col-center">
            <div className="stage-bar">
              <div className="row" style={{ flexWrap: 'wrap' }} role="tablist">
                <button
                  type="button"
                  data-mode="nodegraph"
                  className={`btn mode-btn ${centerMode === 'nodegraph' ? 'btn-active' : ''}`.trim()}
                  onClick={() => setCenterMode('nodegraph')}
                >
                  <span className="frame-tag" style={{ padding: '0 4px' }}>
                    FLOW
                  </span>
                  <span id="t-mode-graph">{t('modeGraph')}</span>
                </button>
                <button
                  type="button"
                  data-mode="turnaround2d"
                  className={`btn mode-btn ${centerMode === 'turnaround2d' ? 'btn-active' : ''}`.trim()}
                  onClick={() => setCenterMode('turnaround2d')}
                >
                  <span id="t-mode-2d">{t('mode2d')}</span>
                </button>
                <button
                  type="button"
                  data-mode="blender_live"
                  className={`btn mode-btn ${centerMode === 'blender_live' ? 'btn-active' : ''}`.trim()}
                  onClick={() => setCenterMode('blender_live')}
                >
                  <span id="t-mode-live">{t('modeLive')}</span>
                </button>
                <button
                  type="button"
                  data-mode="viewport3d"
                  className={`btn mode-btn ${centerMode === 'viewport3d' ? 'btn-active' : ''}`.trim()}
                  onClick={() => setCenterMode('viewport3d')}
                >
                  <span id="t-mode-3d">{t('mode3d')}</span>
                </button>
              </div>
            </div>

            <div id="panel-nodegraph" className={`ng-shell ${centerMode === 'nodegraph' ? '' : 'hidden'}`.trim()} />
            <div id="panel-turnaround2d" className={`stack ${centerMode === 'turnaround2d' ? '' : 'hidden'}`.trim()} />
            <div id="panel-blender-live" className={`stack ${centerMode === 'blender_live' ? '' : 'hidden'}`.trim()} />
            <div id="panel-viewport3d" className={`stack ${centerMode === 'viewport3d' ? '' : 'hidden'}`.trim()} />
          </section>

          <aside className="col-right">
            <div className="tabs" role="tablist">
              <button
                type="button"
                data-rtab="dispatch"
                className={`tab ${rightTab === 'dispatch' ? 'active' : ''}`.trim()}
                onClick={() => setRightTab('dispatch')}
              >
                {t('tabDispatch')}
              </button>
              <button
                type="button"
                data-rtab="gate"
                className={`tab ${rightTab === 'gate' ? 'active' : ''}`.trim()}
                onClick={() => setRightTab('gate')}
              >
                {t('tabGate')}
              </button>
              <button
                type="button"
                data-rtab="stream"
                className={`tab ${rightTab === 'stream' ? 'active' : ''}`.trim()}
                onClick={() => setRightTab('stream')}
              >
                {t('tabStream')}
              </button>
              <button
                type="button"
                data-rtab="glossary"
                className={`tab ${rightTab === 'glossary' ? 'active' : ''}`.trim()}
                onClick={() => setRightTab('glossary')}
              >
                {t('tabGlossary')}
              </button>
            </div>
            <section id="rpanel-dispatch" className={`panel-sec ${rightTab === 'dispatch' ? '' : 'hidden'}`.trim()} />
            <section id="rpanel-gate" className={`panel-sec ${rightTab === 'gate' ? '' : 'hidden'}`.trim()} />
            <section id="rpanel-stream" className={`panel-sec ${rightTab === 'stream' ? '' : 'hidden'}`.trim()} />
            <section id="rpanel-glossary" className={`panel-sec ${rightTab === 'glossary' ? '' : 'hidden'}`.trim()} />
          </aside>
        </main>
      </div>

      <ToastBanner />
    </>
  );
}

export default App;

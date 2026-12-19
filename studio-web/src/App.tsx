import { useEffect, useRef } from 'react';
import { splashAudioEngine } from './audio/splashAudioEngine';
import { CenterStage } from './components/center-stage/CenterStage';
import { LeftRail } from './components/left-rail/LeftRail';
import { OnboardingGate } from './components/onboarding/OnboardingGate';
import { doorTiming } from './components/onboarding/useOnboardingChoreography';
import { RightRail } from './components/right-rail/RightRail';
import { BootDiagnosticOverlay } from './components/shared/BootDiagnosticOverlay';
import { AuthorEasterEgg } from './components/shared/AuthorEasterEgg';
import { ToastBanner } from './components/shared/ToastBanner';
import { SplashSoundPopover } from './components/splash/SplashSoundPopover';
import { SplashStage } from './components/splash/SplashStage';
import { StageRail } from './components/stage-rail/StageRail';
import { Topbar } from './components/topbar/Topbar';
import { useStudioHotkeys } from './hooks/useStudioHotkeys';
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
  useStudioHotkeys();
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
  const setCenterMode = useUiStore((s) => s.setCenterMode);
  const leftColumnCollapsed = useUiStore((s) => s.leftColumnCollapsed);
  const focusZone = useUiStore((s) => s.focusZone);
  const lastStageRef = useRef<string | null>(null);
  const lastPresetRef = useRef<string | null>(null);
  const retryBootRef = useRef<(() => Promise<void>) | null>(null);

  // Clear pending/focused pins if the active stage vanished, and show Node Graph when switching into 3DGS / Agent Scratch presets
  useEffect(() => {
    if (!serverState) return;
    if (
      lastStageRef.current &&
      !Object.prototype.hasOwnProperty.call(serverState.stages || {}, lastStageRef.current)
    ) {
      const ui = useUiStore.getState();
      ui.setPendingPin(null);
      ui.setFocusedTicketId(null);
      ui.setPinNoteDraft('');
    }
    lastStageRef.current = serverState.active_stage || null;

    if (lastPresetRef.current !== null && lastPresetRef.current !== serverState.workflow_preset) {
      if (
        serverState.workflow_preset === 'gaussian_van' ||
        serverState.workflow_preset === 'agent_scratch' ||
        serverState.workflow_preset === 'modular_7'
      ) {
        setCenterMode('nodegraph');
      }
    }
    lastPresetRef.current = serverState.workflow_preset || null;
  }, [serverState, setCenterMode]);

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

    const boot = async (isRetry = false) => {
      try {
        setBootError(null);
        const info = isRetry
          ? await desktopBridge.retryBackendStart()
          : await desktopBridge.initBackend();
        if (!active) return;
        configureTransport({
          baseUrl: info.baseUrl,
          sessionAuth: info.sessionAuth,
        });
        setBackendInfo(info);

        try {
          const initialState = await StudioAPI.getState();
          if (!active) return;
          setServerState(initialState);
          if (initialState.memory_sandbox) {
            useUiStore.getState().setRightTab('memory');
            setCenterMode('viewport3d');
            useSplashStore.getState().skip();
          }
        } catch (err) {
          if (active) {
            setBootError(err instanceof Error ? err.message : String(err));
            useSplashStore.getState().skip();
          }
          return;
        }

        if (!active) return;
        if (closeSse) {
          closeSse();
          closeSse = null;
        }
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
          useSplashStore.getState().skip();
        }
      }
    };

    retryBootRef.current = () => boot(true);
    void boot(false);

    return () => {
      active = false;
      retryBootRef.current = null;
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

  const door = useUiStore((s) => s.onboardingDoor);
  const showGate = !serverState?.onboarding_completed || door !== 'idle';
  const underlayCls = underlayClassName(underlayPhase);

  return (
    <>
      <SplashStage />
      <SplashSoundPopover />
      {showGate && <OnboardingGate />}

      <div
        id="studio-view"
        data-sandbox={serverState?.memory_sandbox || undefined}
        inert={showGate}
        data-focus-zone={focusZone || undefined}
        style={door === 'opening' ? doorTiming : undefined}
        className={`shell ${door === 'opening' ? 'ob-studio-reveal' : showGate ? 'hidden' : ''} ${underlayCls}`.trim()}
      >
        <Topbar />
        <main className={`workspace ${leftColumnCollapsed ? 'is-left-collapsed' : ''}`.trim()}>
          <StageRail />
          <LeftRail />
          <CenterStage />
          <RightRail />
        </main>
      </div>

      <AuthorEasterEgg />
      <BootDiagnosticOverlay onRetry={() => (retryBootRef.current ? retryBootRef.current() : Promise.resolve())} />
      <ToastBanner />
    </>
  );
}

export default App;

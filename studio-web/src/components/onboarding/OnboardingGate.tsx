import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { splashAudioEngine } from '../../audio/splashAudioEngine';
import { useI18n } from '../../i18n/useI18n';
import { desktopBridge } from '../../platform/desktopBridge';
import { selectActiveAgent, useServerStore } from '../../stores/serverStore';
import { useSplashStore, type UnderlayPhase } from '../../stores/splashStore';
import { useUiStore } from '../../stores/uiStore';
import { StudioAPI } from '../../transport/studioApi';
import { fmtMs } from '../../utils/studioFormat';
import { CubeIcon, PlayIcon, SendIcon } from '../icons/StudioIcons';
import { ModelPicker } from '../shared/ModelPicker';

import { useOnboardingChoreography, DOOR_OPEN_MS, IMPACT_MS, doorTiming } from './useOnboardingChoreography';
import { GuideText, guideDuration } from './GuideText';
import { OnboardingAgentSelect } from './OnboardingAgentSelect';

function underlayClassName(phase: UnderlayPhase): string {
  if (phase === 'pre') return 'splash-underlay-pre';
  if (phase === 'reveal') return 'splash-underlay-reveal';
  if (phase === 'reveal-quick') return 'splash-underlay-reveal is-quick-skip';
  return '';
}

function syncMechanics(target: EventTarget, property: string) {
  if (property !== 'transform' || !(target instanceof Element) ||
      !target.matches(':is(.model-chip,.ob-status) > span:first-child')) return;
  const stroke = target.getAnimations().find(a => a instanceof CSSTransition && a.transitionProperty === property);
  if (!stroke?.effect) return;
  const key = target.parentElement!;
  const { duration, delay = 0 } = stroke.effect.getComputedTiming();
  if (typeof duration !== 'number' || duration < 450) return;
  const impact = delay + duration * .8;
  const action = key.matches('.is-selected,[data-passed="true"]') ? 'lock' : 'sink';
  const cue = () => {
    if (stroke.playState !== 'running' || !key.isConnected || document.hidden ||
        key.closest('[data-opening="true"]')) return;
    const ms = impact - Number(stroke.currentTime);
    if (ms > 100) requestAnimationFrame(cue);
    else if (ms > -25) splashAudioEngine.playKeySound(action, ms);
  };
  requestAnimationFrame(cue);
}

function bounceOnClick(target: EventTarget) {
  const button = target instanceof Element ? target.closest('button') : null;
  if (!button || button.disabled || !button.animate || button.matches('.model-chip, .effort-tick-btn, [role="combobox"]')) return;

  // Pick up an in-flight cue or a rapid second click without snapping to rest.
  const start = getComputedStyle(button).transform;
  for (const motion of button.getAnimations()) {
    if (motion.id === 'ob-click' || (motion instanceof CSSAnimation && motion.animationName === 'ob-rebound')) {
      motion.cancel();
    }
  }
  const lift = button.matches('.ob-action, .ob-actions button, .ob-enter') ? 11 : 5;
  button.animate([
    { transform: start, offset: 0, easing: 'ease-out' },
    { transform: 'translateY(3px) scale(1.04,.87)', offset: .13, easing: 'cubic-bezier(.27,0,.5,.74)' },
    { transform: `translateY(-${lift * .42}px) scale(.975,1.075)`, offset: .23, easing: 'cubic-bezier(.24,.68,.52,1)' },
    { transform: `translateY(-${lift}px) scale(.995,1.01)`, offset: .42, easing: 'cubic-bezier(.44,0,.81,.54)' },
    { transform: 'translateY(1.8px) scale(1.02,.94)', offset: .66, easing: 'ease-out' },
    { transform: `translateY(-${lift * .24}px) scale(.994,1.016)`, offset: .81, easing: 'ease-in' },
    { transform: 'translateY(.5px) scale(1.005,.99)', offset: .93, easing: 'ease-out' },
    { offset: 1 },
  ], { id: 'ob-click', duration: 740 });
}

function MistRim({ lit }: { lit: boolean }) {
  return <span className="ob-halo" data-lit={lit} aria-hidden="true">
    <i className="ob-ray" />
  </span>;
}

function EnterDock({ lang, label, disabled, onEnter }: {
  lang: 'zh' | 'en'; label: string; disabled: boolean; onEnter: () => void;
}) {
  const prefix = lang === 'en' ? 'Now, welcome to ' : '现在，欢迎来到 ';
  const brand = 'Hello Neko';
  const pace = lang === 'en' ? 56 : 86;
  const glyphs = (words: string, start: number) => Array.from(words, (ch, i) =>
    <span key={i} style={{ '--glyph-offset': `${(start + i) * pace}ms` } as CSSProperties}>{ch}</span>);
  return <div className="ob-enter-dock" style={{
    '--welcome-duration': `${(Array.from(prefix + brand).length - 1) * pace + 680}ms`,
  } as CSSProperties}>
    <p className="ob-welcome" id="ob-welcome" key={lang}>
      <span className="ob-welcome-accessible">{prefix}{brand}</span>
      <span aria-hidden="true">{glyphs(prefix, 0)}<b>{glyphs(brand, Array.from(prefix).length)}</b></span>
    </p>
    <div className="ob-enter-stage">
      <button className="ob-enter" type="button" id="ob-btn-enter" aria-describedby="ob-welcome"
        disabled={disabled} onClick={onEnter}>
        <MistRim lit />
        {label} <span aria-hidden="true">↗</span>
      </button>
    </div>
  </div>;
}

export function OnboardingGate() {
  const { lang, t } = useI18n();
  const serverState = useServerStore((s) => s.serverState);
  const setServerState = useServerStore((s) => s.setServerState);

  const underlayPhase = useSplashStore((s) => s.underlayPhase);
  const soundPopoverOpen = useSplashStore((s) => s.soundPopoverOpen);
  const toggleSoundPopover = useSplashStore((s) => s.toggleSoundPopover);
  const playSplash = useSplashStore((s) => s.play);

  const toggleTheme = useUiStore((s) => s.toggleTheme);
  const showToast = useUiStore((s) => s.showToast);

  const [probingBlender, setProbingBlender] = useState(false);
  const [browsingBlender, setBrowsingBlender] = useState(false);
  const [manualPath, setManualPath] = useState('');
  const [testingHello, setTestingHello] = useState(false);
  const [testingMcp, setTestingMcp] = useState(false);
  const westWing = useRef<HTMLDivElement>(null);
  const door = useUiStore(s => s.onboardingDoor);
  const setDoor = useUiStore(s => s.setOnboardingDoor);
  const splashHidden = useSplashStore(s => s.phase === 'hidden');
  const underlayCls = underlayClassName(underlayPhase);
  const showSoundPicker = splashAudioEngine.getSnapshot().showSoundPicker;
  const isDesktop = desktopBridge.isDesktop();

  const ag = selectActiveAgent(serverState);
  const chk = serverState?.onboarding_checks || { blender_ok: false, agent_ok: false, ready: false };
  const bl = serverState?.blender;
  const hs = serverState?.last_handshake;
  const activeModel = (ag && serverState?.active_models?.[ag.id]) || '';
  const activeEffort = (ag && serverState?.active_efforts?.[ag.id]) || '';
  const leftTitle = t('obGuideLeftTitle'), rightTitle = t('obGuideRightTitle');
  const leftText = t('obGuideLeft'), rightText = t('obGuideRight');
  const pace = lang === 'zh' ? 82 : 43;
  const { scene, reduced } = useOnboardingChoreography(
    splashHidden && !!serverState, chk.blender_ok, chk.ready,
    guideDuration(leftTitle, leftText, pace), guideDuration(rightTitle, rightText, pace),
  );
  const left = scene.startsWith('left');
  const right = scene.startsWith('right');
  const entering = scene === 'enter';
  const doorsAtRest = scene === 'settle' || entering;
  const opening = door === 'opening';
  const focus = opening ? 'wide' : scene.includes('rise') ? 'rising' : left ? 'left' : right ? 'right' : scene;

  useEffect(() => {
    if (!opening) return;
    // A quick entry can interrupt the button's scheduled water drop.
    splashAudioEngine.stopMechanics();
    const timer = setTimeout(() => setDoor('idle'), reduced ? 80 : DOOR_OPEN_MS);
    const openingAt = performance.now();
    const cue = reduced ? undefined : setTimeout(() => {
      if (document.hidden) return;
      const recoil = westWing.current?.getAnimations?.().find(a => a instanceof CSSAnimation && a.animationName === 'ob-recoil');
      // CSS currentTime can be a frame behind during a stall. The document
      // timeline and performance.now() share an origin, including between frames.
      const start = recoil?.startTime == null ? openingAt : Number(recoil.startTime);
      const remaining = start + IMPACT_MS - performance.now();
      if (remaining > 0) splashAudioEngine.playDoorStop(remaining);
    }, IMPACT_MS - 500);
    return () => {
      clearTimeout(timer);
      clearTimeout(cue);
      splashAudioEngine.stopMechanics();
    };
  }, [opening, reduced, setDoor]);

  const blVerDisplay = bl?.probed
    ? `v${bl.version} · ${bl.cycles_device}`
    : bl?.version === 'pending_probe'
      ? t('blPendingProbe')
      : bl?.version || '-';

  const handleToggleLang = async () => {
    const next = lang === 'zh' ? 'en' : 'zh';
    try {
      const updated = await StudioAPI.setPreferences({ lang: next });
      setServerState(updated);
    } catch {
      useUiStore.getState().setLang(next);
    }
  };

  const handleProbeBlender = async () => {
    setProbingBlender(true);
    try {
      const res = await StudioAPI.probeBlender();
      showToast(`Blender v${res.version} (${res.cycles_device})`);
      const fresh = await StudioAPI.getState();
      setServerState(fresh);
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    } finally {
      setProbingBlender(false);
    }
  };

  const applyBlenderPath = async (path: string) => {
    if (!path.trim()) return;
    setBrowsingBlender(true);
    try {
      const res = await StudioAPI.setBlenderPath(path.trim());
      if (res.state) setServerState(res.state);
      showToast(`Blender v${res.blender.version} (${res.blender.cycles_device})`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    } finally {
      setBrowsingBlender(false);
    }
  };

  const handleBrowseBlender = async () => {
    try {
      const picked = await desktopBridge.pickFile({
        title: lang === 'en' ? 'Select Blender Executable' : '选择 Blender 可执行文件',
        filters: [{ name: 'Blender', extensions: ['exe', 'app', '*'] }],
      });
      if (picked) await applyBlenderPath(picked);
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    }
  };

  const handleHelloPing = async () => {
    if (!ag) return;
    setTestingHello(true);
    try {
      const res = await StudioAPI.pingAgent({ agent_id: ag.id, message: t('helloPrompt') });
      showToast(res.ok ? `${res.agent_name}: ${fmtMs(res.latency_ms)}` : res.reply, !res.ok);
      const fresh = await StudioAPI.getState();
      setServerState(fresh);
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    } finally {
      setTestingHello(false);
    }
  };

  const handleMcpPing = async () => {
    setTestingMcp(true);
    try {
      const res = await StudioAPI.pingAgent({ agent_id: 'mcp_bridge' });
      showToast(`${res.agent_name} · ${fmtMs(res.latency_ms)}`, !res.ok);
      const fresh = await StudioAPI.getState();
      setServerState(fresh);
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    } finally {
      setTestingMcp(false);
    }
  };

  const handleEnterStudio = async () => {
    if (!chk.ready || door !== 'idle') return;
    setDoor('requesting');
    try {
      const updated = await StudioAPI.completeOnboarding();
      setServerState(updated);
      setDoor('opening');
    } catch (err) {
      setDoor('idle');
      showToast(err instanceof Error ? err.message : String(err), true);
    }
  };

  const selectAgent = async (id: string) => {
    try {
      await StudioAPI.selectAgent(id);
      setServerState(await StudioAPI.getState());
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    }
  };

  const guideSide = (left && scene !== 'left-rise') || scene === 'right-rise' ? 'left'
    : right || doorsAtRest ? 'right' : null;
  const guide = guideSide && <GuideText key={guideSide + lang}
    title={guideSide === 'left' ? leftTitle : rightTitle}
    body={guideSide === 'left' ? leftText : rightText} pace={pace} />;

  const titleBlock = (side: 'left' | 'right', passed: boolean) => {
    const blender = side === 'left';
    const n = blender ? '1' : '2';
    return <header className="ob-panel-head">
      <div className="ob-specimen" aria-hidden="true">
        <div className="ob-orbit" />
        <img src={`/assets/onboarding/${blender ? 'torus' : 'link'}.webp`} alt="" />
      </div>
      <h2 id={`ob-chk${n}-title`}>{t(blender ? 'obChk1' : 'obChk2')}</h2>
      <span id={`ob-chk${n}-badge`} className="ob-status" data-passed={passed}>
        <span>{passed ? t('obPassed') : t(blender ? 'obUnchecked' : 'obNotHandshaked')}</span>
      </span>
    </header>;
  };

  return <div id="onboarding-view" className={`gate-screen ${underlayCls}`}
    data-scene={scene} data-focus={focus} data-opening={opening} lang={lang}
    style={doorTiming} onClickCapture={reduced ? undefined : event => bounceOnClick(event.target)}
    onAnimationStart={event => {
      if (!reduced && door === 'idle' && event.animationName === 'ob-rebound' &&
          event.target instanceof HTMLButtonElement && !event.target.disabled) {
        void splashAudioEngine.playButtonLift();
      }
    }}
    onTransitionStart={event => {
      if (!reduced && !opening) syncMechanics(event.target, event.nativeEvent.propertyName);
    }}
    onPointerDownCapture={splashAudioEngine.unlockAudio} onKeyDownCapture={splashAudioEngine.unlockAudio}>
    <header className="gate-topbar" inert={scene === 'blank' || opening}>
      <div className="ob-brand"><CubeIcon sizeClass="md" /><h1>Hello 3DNeko Studio</h1></div>
      <div className="ob-tools">
        <button id="ob-btn-replay" type="button" onClick={() => playSplash(true)}>Hello Neko</button>
        {showSoundPicker && <button id="ob-btn-splash-sound" type="button" aria-expanded={soundPopoverOpen}
          aria-controls="splash-sound-popover" onClick={e => { e.stopPropagation(); toggleSoundPopover(); }}>
          {t('splashSoundBtn').replace(/^🔔\s*/, '')}
        </button>}
        <button id="ob-btn-lang" type="button" onClick={() => void handleToggleLang()}>{t('langBtn')}</button>
        <button id="ob-btn-theme" type="button" onClick={toggleTheme}>{t('themeBtn')}</button>
      </div>
    </header>

    <div className="ob-corner-shade" aria-hidden="true" />
    <main className="ob-camera">
      <div ref={westWing} className="ob-wing ob-west">
        <section id="ob-card-blender" aria-labelledby="ob-chk1-title" className="ob-panel"
          data-visible={scene !== 'blank'} inert={scene === 'blank' || right || scene === 'settle' || opening}>
          <MistRim lit={focus === 'left'} />
          <div className="ob-interior">
            {titleBlock('left', chk.blender_ok && (!left || scene === 'left-cue'))}
            {guideSide === 'left' && <div className="ob-mobile-guide">{guide}</div>}
            <dl className="ob-readout">
              <div><dt>{t('obBlExe')}</dt><dd id="ob-bl-exe">{bl?.executable_label || '—'}</dd></div>
              <div><dt>{t('obBlVer')}</dt><dd id="ob-bl-ver">{blVerDisplay}</dd></div>
            </dl>
            <button id="ob-btn-probe" className="ob-action" type="button" disabled={probingBlender}
              onClick={() => void handleProbeBlender()}>
              <PlayIcon /> {probingBlender ? t('obProbing') : t('obProbeBtn')}
            </button>
            {!isDesktop && <details className="ob-path">
              <summary>{lang === 'en' ? 'Specify a path' : '手动指定路径'}</summary>
              <form onSubmit={e => { e.preventDefault(); void applyBlenderPath(manualPath); }}>
                <input value={manualPath} onChange={e => setManualPath(e.target.value)} aria-label={t('obBlExe')} placeholder="…/blender" />
                <button type="submit" disabled={browsingBlender || !manualPath.trim()}>{lang === 'en' ? 'Apply' : '应用'}</button>
              </form>
            </details>}
            {isDesktop && <div className="ob-actions">
              <button id="ob-btn-browse-blender" type="button" disabled={browsingBlender} onClick={() => void handleBrowseBlender()}>
                {lang === 'en' ? 'Browse blender.exe' : '浏览选择 blender.exe'}
              </button>
              <button id="ob-btn-download-blender" type="button" onClick={() => void desktopBridge.openExternalUrl('https://www.blender.org/download/')}>
                {lang === 'en' ? 'Download Blender' : '前往官网下载'}
              </button>
            </div>}
          </div>
        </section>
      </div>
      <div className="ob-wing ob-east">
        <section id="ob-card-agent" aria-labelledby="ob-chk2-title" className="ob-panel"
          data-visible={right || doorsAtRest} inert={!right && !entering || opening}>
          <MistRim lit={focus === 'right'} />
          <div className="ob-interior">
            {titleBlock('right', chk.agent_ok && (scene === 'right-cue' || doorsAtRest))}
            {guideSide === 'right' && <div className="ob-mobile-guide">{guide}</div>}
            <OnboardingAgentSelect agents={serverState?.agents || []} value={ag?.id || ''} onSelect={selectAgent} />
            <ModelPicker variant="onboarding" agent={ag} activeModel={activeModel} activeEffort={activeEffort} />
            {hs && <output className="ob-reply">[{hs.agent_name} · {fmtMs(hs.latency_ms)}] {hs.reply}</output>}
            <div className="ob-actions">
              <button className="ob-action" id="ob-btn-hello" type="button" disabled={testingHello || !ag} onClick={() => void handleHelloPing()}>
                <SendIcon /> {testingHello ? t('obTesting') : t('obHelloBtn')}
              </button>
              <button id="ob-btn-mcp" type="button" disabled={testingMcp} onClick={() => void handleMcpPing()}>
                {testingMcp ? t('obTesting') : t('obMcpBtn')}
              </button>
            </div>
          </div>
        </section>
      </div>
    </main>

    {guideSide && <div className={`ob-caption ob-caption-${guideSide}`}>{guide}</div>}
    <footer className="ob-progress" aria-label={t('obSubtitle')}>
      <span>{t('obSubtitle')}</span>
      <i data-on={scene !== 'blank'} /><i data-on={right || doorsAtRest} /><i data-on={entering} />
    </footer>
    {entering && <EnterDock lang={lang} label={t('obEnterReady')} disabled={!chk.ready || door !== 'idle'}
      onEnter={() => void handleEnterStudio()} />}
  </div>;
}

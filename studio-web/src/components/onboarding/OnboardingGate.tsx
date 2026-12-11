import { useEffect, useRef, useState } from 'react';
import { splashAudioEngine } from '../../audio/splashAudioEngine';
import { useI18n } from '../../i18n/useI18n';
import { desktopBridge } from '../../platform/desktopBridge';
import { selectActiveAgent, useServerStore } from '../../stores/serverStore';
import { useSplashStore, type UnderlayPhase } from '../../stores/splashStore';
import { useUiStore } from '../../stores/uiStore';
import { StudioAPI } from '../../transport/studioApi';
import type { BackendInfo, Lang, StudioServerState } from '../../types/studio';
import { fmtMs } from '../../utils/studioFormat';
import { CopyIcon, CubeIcon, PlayIcon, SendIcon } from '../icons/StudioIcons';
import { ModelPicker } from '../shared/ModelPicker';

function underlayClassName(phase: UnderlayPhase): string {
  if (phase === 'pre') return 'splash-underlay-pre';
  if (phase === 'reveal') return 'splash-underlay-reveal';
  if (phase === 'reveal-quick') return 'splash-underlay-reveal is-quick-skip';
  return '';
}

function buildOnboardingPrompt(S: StudioServerState | null, backendInfo: BackendInfo, lang: Lang): string {
  const chk = S?.onboarding_checks || { blender_ok: false, agent_ok: false, ready: false };
  const bl = S?.blender;
  const ag = selectActiveAgent(S);
  const studioUrl = backendInfo.displayUrl || (typeof window !== 'undefined' ? window.location.origin : '');
  const mcpUrl = backendInfo.mcpUrl || `${studioUrl}/mcp`;
  const activeModel = (ag && S?.active_models?.[ag.id]) || '';

  if (lang === 'en') {
    return [
      'If you are an AI Agent, please complete the deployment of this Hello 3DNeko Studio:',
      `- Studio URL: ${studioUrl}  |  MCP Endpoint: ${mcpUrl}`,
      `- Check 1 [Headless Blender]: ${
        chk.blender_ok && bl
          ? `PASS (v${bl.version}, ${bl.cycles_device})`
          : 'INCOMPLETE — ensure Blender 4.x/5.x is installed and HELLO_3DNEKO_BLENDER_EXE is exported, then call POST /api/blender/probe.'
      }`,
      `- Check 2 [Agent / MCP Handshake]: ${
        chk.agent_ok && S?.last_handshake
          ? `PASS (${S.last_handshake.agent_name}, ${fmtMs(S.last_handshake.latency_ms)})`
          : 'INCOMPLETE — select an installed CLI (codex/claude/gemini) or connect via MCP (python run_pipeline.py studio-mcp), then verify POST /api/agents/ping.'
      }`,
      `- Active Agent: ${ag ? `${ag.name} (${ag.protocol})` : '-'}  |  Selected Model: ${activeModel || 'default'}`,
      'Once both checks return PASS, the Studio unlocks automatically.',
    ].join('\n');
  }

  return [
    '如果你是 AI Agent，请协助用户完成此 Hello 3DNeko Studio 的本地部署与联调：',
    `- Studio 地址：${studioUrl}  |  MCP 端点：${mcpUrl}`,
    `- 检验 1 [无头 Blender]：${
      chk.blender_ok && bl
        ? `已通过（v${bl.version} · ${bl.cycles_device}）`
        : '未通过 — 请确认本机已安装 Blender 4.x/5.x 并设置环境变量 HELLO_3DNEKO_BLENDER_EXE，然后调用 POST /api/blender/probe 验证。'
    }`,
    `- 检验 2 [Agent / MCP 握手]：${
      chk.agent_ok && S?.last_handshake
        ? `已通过（${S.last_handshake.agent_name} · ${fmtMs(S.last_handshake.latency_ms)}）`
        : '未通过 — 请确认已安装可用 CLI（codex / claude / gemini）或通过 MCP 接入（python run_pipeline.py studio-mcp），并完成 POST /api/agents/ping 握手。'
    }`,
    `- 当前选中 Agent：${ag ? `${ag.name}（${ag.protocol}）` : '-'} |  当前模型：${activeModel || '默认配置'}`,
    '两项检验全部亮绿灯后，点击「进入工作台」即可解锁使用。',
  ].join('\n');
}

export function OnboardingGate() {
  const { lang, t } = useI18n();
  const serverState = useServerStore((s) => s.serverState);
  const backendInfo = useServerStore((s) => s.backendInfo);
  const setServerState = useServerStore((s) => s.setServerState);

  const underlayPhase = useSplashStore((s) => s.underlayPhase);
  const soundPopoverOpen = useSplashStore((s) => s.soundPopoverOpen);
  const toggleSoundPopover = useSplashStore((s) => s.toggleSoundPopover);
  const playSplash = useSplashStore((s) => s.play);

  const toggleTheme = useUiStore((s) => s.toggleTheme);
  const showToast = useUiStore((s) => s.showToast);

  const [copiedGuide, setCopiedGuide] = useState(false);
  const [probingBlender, setProbingBlender] = useState(false);
  const [browsingBlender, setBrowsingBlender] = useState(false);
  const [testingHello, setTestingHello] = useState(false);
  const [testingMcp, setTestingMcp] = useState(false);
  const [entering, setEntering] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const showGate = !serverState?.onboarding_completed;
  const underlayCls = underlayClassName(underlayPhase);
  const showSoundPicker = splashAudioEngine.getSnapshot().showSoundPicker;
  const isDesktop = desktopBridge.isDesktop();

  const ag = selectActiveAgent(serverState);
  const chk = serverState?.onboarding_checks || { blender_ok: false, agent_ok: false, ready: false };
  const bl = serverState?.blender;
  const hs = serverState?.last_handshake;
  const activeModel = (ag && serverState?.active_models?.[ag.id]) || '';
  const activeEffort = (ag && serverState?.active_efforts?.[ag.id]) || '';
  const passCount = (chk.blender_ok ? 1 : 0) + (chk.agent_ok ? 1 : 0);
  const promptText = buildOnboardingPrompt(serverState, backendInfo, lang);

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

  const handleCopyGuide = async () => {
    await desktopBridge.copyText(promptText);
    setCopiedGuide(true);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopiedGuide(false), 1800);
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

  const handleBrowseBlender = async () => {
    try {
      const picked = await desktopBridge.pickFile({
        title: lang === 'en' ? 'Select Blender Executable' : '选择 Blender 可执行文件',
        filters: [{ name: 'Blender', extensions: ['exe', 'app', '*'] }],
      });
      if (!picked) return;
      setBrowsingBlender(true);
      const res = await StudioAPI.setBlenderPath(picked);
      if (res.state) setServerState(res.state);
      showToast(`Blender v${res.blender.version} (${res.blender.cycles_device})`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    } finally {
      setBrowsingBlender(false);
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
    setEntering(true);
    try {
      const updated = await StudioAPI.completeOnboarding();
      setServerState(updated);
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    } finally {
      setEntering(false);
    }
  };

  return (
    <div id="onboarding-view" className={`gate-screen ${showGate ? '' : 'hidden'} ${underlayCls}`.trim()}>
      <div className="gate-topbar">
        <div className="brand">
          <div className="brand-mark">
            <CubeIcon sizeClass="md" />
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
        <div className="row">
          <button id="ob-btn-replay" type="button" className="btn" onClick={() => playSplash(true)}>
            Hello Neko
          </button>
          {showSoundPicker && (
            <button
              id="ob-btn-splash-sound"
              type="button"
              className="btn"
              aria-expanded={soundPopoverOpen}
              aria-controls="splash-sound-popover"
              onClick={(e) => {
                e.stopPropagation();
                splashAudioEngine.unlockAudio();
                toggleSoundPopover();
              }}
            >
              {t('splashSoundBtn')}
            </button>
          )}
          <button id="ob-btn-lang" type="button" className="btn mono" onClick={() => void handleToggleLang()}>
            {t('langBtn')}
          </button>
          <button id="ob-btn-theme" type="button" className="btn" onClick={() => toggleTheme()}>
            {t('themeBtn')}
          </button>
        </div>
      </div>

      <main className="gate-main">
        <section className="agent-prompt-box">
          <div className="between" style={{ flexWrap: 'wrap' }}>
            <h2 id="ob-ai-headline" className="agent-prompt-headline">
              {t('obHeadline')}
            </h2>
            <button id="ob-btn-copy-guide" type="button" className="btn" onClick={() => void handleCopyGuide()}>
              <CopyIcon />
              <span id="ob-copy-guide-text">{copiedGuide ? t('obCopied') : t('obCopyGuide')}</span>
            </button>
          </div>

          <div className="howto-strip">
            <span id="ob-howto-line">{t('obHowTo')}</span>
            <span id="ob-gate-summary" className={`badge mono ${chk.ready ? 'badge-ok' : 'badge-warn'}`}>
              {passCount} / 2 {lang === 'en' ? 'Passed' : '通过'}
            </span>
          </div>

          <pre id="ob-agent-instructions" className="prompt-code">
            {promptText}
          </pre>
        </section>

        <section className="check-grid">
          <div id="ob-card-blender" className={`check-card ${chk.blender_ok ? 'ok' : ''}`.trim()}>
            <div className="between">
              <div style={{ fontSize: 14, fontWeight: 600 }} id="ob-chk1-title">
                {t('obChk1')}
              </div>
              <span id="ob-chk1-badge" className={`badge ${chk.blender_ok ? 'badge-ok' : 'badge-warn'}`}>
                {chk.blender_ok ? t('obPassed') : t('obUnchecked')}
              </span>
            </div>
            <div style={{ fontSize: 12, color: 'var(--fg-secondary)', display: 'flex', flexDirection: 'column', gap: 5 }}>
              <div className="between">
                <span id="ob-lbl-blexe">{t('obBlExe')}</span>
                <span id="ob-bl-exe" className="mono">
                  {bl?.executable_label || '-'}
                </span>
              </div>
              <div className="between">
                <span id="ob-lbl-blver">{t('obBlVer')}</span>
                <span id="ob-bl-ver" className="mono">
                  {blVerDisplay}
                </span>
              </div>
            </div>
            <div className="stack" style={{ marginTop: 'auto', gap: 6 }}>
              <button
                id="ob-btn-probe"
                type="button"
                className="btn btn-primary btn-full"
                disabled={probingBlender}
                onClick={() => void handleProbeBlender()}
              >
                <PlayIcon />
                <span id="ob-btn-probe-text">{probingBlender ? t('obProbing') : t('obProbeBtn')}</span>
              </button>
              {isDesktop && (
                <div className="grid-2" style={{ gap: 6 }}>
                  <button
                    id="ob-btn-browse-blender"
                    type="button"
                    className="btn"
                    disabled={browsingBlender}
                    onClick={() => void handleBrowseBlender()}
                  >
                    {lang === 'en' ? 'Browse blender.exe' : '浏览选择 blender.exe'}
                  </button>
                  <button
                    id="ob-btn-download-blender"
                    type="button"
                    className="btn"
                    onClick={() => void desktopBridge.openExternalUrl('https://www.blender.org/download/')}
                  >
                    {lang === 'en' ? 'Download Blender' : '前往官网下载'}
                  </button>
                </div>
              )}
            </div>
          </div>

          <div id="ob-card-agent" className={`check-card ${chk.agent_ok ? 'ok' : ''}`.trim()}>
            <div className="between">
              <div style={{ fontSize: 14, fontWeight: 600 }} id="ob-chk2-title">
                {t('obChk2')}
              </div>
              <span id="ob-chk2-badge" className={`badge mono ${chk.agent_ok ? 'badge-ok' : 'badge-warn'}`}>
                {chk.agent_ok && hs ? `${t('obPassed')} · ${fmtMs(hs.latency_ms)}` : t('obNotHandshaked')}
              </span>
            </div>
            <div>
              <label
                htmlFor="ob-agent-select"
                id="ob-lbl-agent"
                style={{ display: 'block', fontSize: 12, color: 'var(--fg-secondary)', marginBottom: 4 }}
              >
                {t('obAgentLbl')}
              </label>
              <select
                id="ob-agent-select"
                className="select"
                value={ag?.id || ''}
                onChange={(e) => {
                  const agentId = e.target.value;
                  void StudioAPI.selectAgent(agentId)
                    .then(() => StudioAPI.getState())
                    .then(setServerState)
                    .catch((err) => showToast(err instanceof Error ? err.message : String(err), true));
                }}
              >
                {(serverState?.agents || []).map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.available ? t('avail') : t('unavail')})
                  </option>
                ))}
              </select>
            </div>
            <div id="ob-prism-mount">
              <ModelPicker agent={ag} activeModel={activeModel} activeEffort={activeEffort} />
            </div>
            <div
              id="ob-hs-reply"
              className={hs ? '' : 'hidden'}
              style={{
                fontSize: 12,
                padding: '8px 10px',
                borderRadius: 8,
                background: 'var(--code-bg)',
                border: '1px solid var(--border)',
                color: 'var(--fg-secondary)',
              }}
            >
              {hs ? `[${hs.agent_name} · ${fmtMs(hs.latency_ms)}] ${hs.reply}` : ''}
            </div>
            <div className="grid-2" style={{ marginTop: 'auto' }}>
              <button
                id="ob-btn-hello"
                type="button"
                className="btn btn-primary"
                disabled={testingHello || !ag}
                onClick={() => void handleHelloPing()}
              >
                <SendIcon />
                <span id="ob-btn-hello-text">{testingHello ? t('obTesting') : t('obHelloBtn')}</span>
              </button>
              <button
                id="ob-btn-mcp"
                type="button"
                className="btn"
                disabled={testingMcp}
                onClick={() => void handleMcpPing()}
              >
                <span id="ob-btn-mcp-text">{t('obMcpBtn')}</span>
              </button>
            </div>
          </div>
        </section>

        <div className="gate-footer">
          <span id="ob-lock-hint" className="sec-text" style={{ fontSize: 13 }}>
            {chk.ready ? t('obLockHintReady') : t('obLockHintLocked')}
          </span>
          <button
            id="ob-btn-enter"
            type="button"
            className="btn btn-primary btn-lg"
            disabled={!chk.ready || entering}
            onClick={() => void handleEnterStudio()}
          >
            <span id="ob-btn-enter-text">{chk.ready ? t('obEnterReady') : t('obEnterLocked')}</span>
            <svg className="ic ic-sm" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M5 12h14" />
              <path d="m12 5 7 7-7 7" />
            </svg>
          </button>
        </div>
      </main>
    </div>
  );
}

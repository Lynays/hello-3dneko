import { useEffect, useRef, useState } from 'react';
import { version } from '../../../package.json';
import { useI18n } from '../../i18n/useI18n';
import { isCustomStageTitle, selectActiveAgent, useServerStore } from '../../stores/serverStore';
import { useUiStore } from '../../stores/uiStore';
import { StudioAPI } from '../../transport/studioApi';
import { fireTactileFeedback } from '../../utils/tactileFeedback';
import { ChevronIcon, CubeIcon } from '../icons/StudioIcons';
import { effortLabel } from '../shared/ModelPicker';
import { AgentDrawer } from './AgentDrawer';

export interface TopbarProps {
  onOpenGlossary?: () => void;
  onOpenMonitor?: () => void;
}

export function Topbar({ onOpenGlossary, onOpenMonitor }: TopbarProps) {
  const { lang, t } = useI18n();
  const isEn = lang === 'en';
  const serverState = useServerStore((s) => s.serverState);
  const sseStatus = useServerStore((s) => s.sseStatus);
  const setServerState = useServerStore((s) => s.setServerState);

  const toggleTheme = useUiStore((s) => s.toggleTheme);
  const setRightTab = useUiStore((s) => s.setRightTab);
  const openGlossary = useUiStore((s) => s.openGlossary);
  const showToast = useUiStore((s) => s.showToast);
  const triggerFolioTransition = useUiStore((s) => s.triggerFolioTransition);
  const setAuthorEggOpen = useUiStore((s) => s.setAuthorEggOpen);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [eggCharging, setEggCharging] = useState(false);
  const eggClicksRef = useRef(0);
  const eggTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (eggTimerRef.current) clearTimeout(eggTimerRef.current);
    };
  }, []);

  const ag = selectActiveAgent(serverState);
  const bl = serverState?.blender;
  const activeModel = (ag && serverState?.active_models?.[ag.id]) || '';
  const activeEffort = (ag && serverState?.active_efforts?.[ag.id]) || '';
  const stageList = Object.values(serverState?.stages || {});
  const preset = serverState?.workflow_preset || 'classic_3';
  const isClassicPreset = preset === 'classic_3';
  const isGaussianPreset = preset === 'gaussian_van' || preset === 'lifecycle_5';
  const isModularPreset = preset === 'agent_scratch' || preset === 'modular_7';

  const runningCount = (serverState?.active_jobs || []).filter((j) => j.status === 'running').length;
  const mcpHold = Boolean(serverState?.mcp_dispatch_hold);
  const monitorLabel = `${isEn ? 'Monitor' : '监控'}${
    mcpHold ? (isEn ? ' · HOLD' : ' · 暂停') : runningCount > 0 ? ` (${runningCount})` : ''
  }`;

  const handleToggleLang = async () => {
    const next = lang === 'zh' ? 'en' : 'zh';
    try {
      const updated = await StudioAPI.setPreferences({ lang: next });
      setServerState(updated);
    } catch {
      useUiStore.getState().setLang(next);
    }
  };

  const handlePreset = async (
    nextPreset: 'classic_3' | 'gaussian_van' | 'agent_scratch',
    el: HTMLButtonElement,
  ) => {
    fireTactileFeedback(el, 'key');
    try {
      const updated = await StudioAPI.applyWorkflowPreset(nextPreset);
      setServerState(updated);
      triggerFolioTransition();
      if (nextPreset === 'classic_3') {
        showToast(isEn ? 'Switched to Blank Release Canvas' : '已切换至「空白画布」');
      } else if (nextPreset === 'gaussian_van') {
        showToast(
          isEn
            ? 'Loaded Preset 1: Vintage Van (3DGS)'
            : '已载入预设 1：老式小面包（3DGS 高斯泼溅）',
        );
      } else {
        showToast(
          isEn
            ? 'Loaded Preset 2: Agent From-Scratch Modular Pipeline'
            : '已载入预设 2：Agent 平地起模（从零 7 步拼装）',
        );
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    }
  };

  const handleAuthorEggClick = () => {
    eggClicksRef.current += 1;
    if (eggTimerRef.current) clearTimeout(eggTimerRef.current);
    eggTimerRef.current = setTimeout(() => {
      eggClicksRef.current = 0;
      setEggCharging(false);
    }, 2000);
    if (eggClicksRef.current >= 3 && eggClicksRef.current < 5) {
      setEggCharging(true);
    }
    if (eggClicksRef.current >= 5) {
      eggClicksRef.current = 0;
      setEggCharging(false);
      setAuthorEggOpen(true);
    }
  };

  const handleOpenGlossary = () => {
    if (onOpenGlossary) {
      onOpenGlossary();
    } else {
      openGlossary();
    }
  };

  const handleOpenMonitor = () => {
    if (onOpenMonitor) {
      onOpenMonitor();
    } else {
      setRightTab('stream');
    }
  };

  return (
    <header className="topbar">
      <div className="topbar-inner">
        <div className="brand">
          <div className="brand-mark">
            <CubeIcon sizeClass="md" />
          </div>
          <div>
            <h1 className="brand-title">Hello 3DNeko Studio</h1>
            <div className="brand-sub">
              <button
                id="btn-author-egg"
                type="button"
                className={`ac-ver-tag st-egg-trigger ${eggCharging ? 'is-charging' : ''}`.trim()}
                title={`Hello 3DNeko Studio v${version} · BY GuanXuanCS`}
                onClick={handleAuthorEggClick}
              >
                {`v${version} · BY GuanXuanCS`}
              </button>
              <span
                id="top-blender-badge"
                className={`badge ${bl?.available ? 'badge-ok' : 'badge-err'}`}
              >
                {bl?.available
                  ? `Blender: ${bl.probed ? `v${bl.version} · ${bl.cycles_device}` : bl.executable_label}`
                  : 'Blender Missing'}
              </span>
              <span
                id="top-sse-badge"
                className={`badge ${sseStatus === 'online' ? 'badge-ok' : 'badge-warn'}`}
              >
                {sseStatus === 'online' ? t('sseOnline') : t('sseReconn')}
              </span>
            </div>
          </div>
        </div>

        <div className="ac-route-switch" role="group" aria-label="Workflow Presets">
          <button
            id="btn-preset-classic"
            type="button"
            className={`ac-route-btn ${isClassicPreset ? 'btn-active' : ''}`.trim()}
            title="空空如也 · 极简空白起始画布"
            onClick={(e) => void handlePreset('classic_3', e.currentTarget)}
          >
            {t('presetClassic')}
          </button>
          <button
            id="btn-preset-lifecycle"
            type="button"
            className={`ac-route-btn ${isGaussianPreset ? 'btn-active' : ''}`.trim()}
            title="预设 1 · 老式小面包（多视角采集 → COLMAP → 3DGS 高斯泼溅 → 网格提取 → 交付）"
            onClick={(e) => void handlePreset('gaussian_van', e.currentTarget)}
          >
            {t('presetLife')}
          </button>
          <button
            id="btn-preset-modular"
            type="button"
            className={`ac-route-btn ${isModularPreset ? 'btn-active' : ''}`.trim()}
            title="预设 2 · Agent 平地起模（三视图 → 补全隐藏结构 → 最小单元 → 独立起模 → 拼接 → 热力图 → 局部返修）"
            onClick={(e) => void handlePreset('agent_scratch', e.currentTarget)}
          >
            {t('presetModular')}
          </button>
        </div>

        {/* Kept as hidden semantic mirror for existing scripts/tests */}
        <nav className="stepper hidden" id="stage-stepper" aria-hidden="true">
          {stageList.map((s) => {
            const displayLabel = isCustomStageTitle(s) ? s.title || s.short : s.short;
            const isActive = s.id === serverState?.active_stage;
            return (
              <button
                key={s.id}
                type="button"
                data-st={s.id}
                className={`step-btn ${isActive ? 'active' : ''}`.trim()}
                aria-pressed={isActive}
                title={s.note ? `${s.title || s.short}\n${s.note}` : s.title || s.short}
                onClick={() => {
                  void StudioAPI.selectStage(s.id)
                    .then(setServerState)
                    .catch((err) => showToast(err instanceof Error ? err.message : String(err), true));
                }}
              >
                <span className="mono stage-text">{displayLabel}</span>
              </button>
            );
          })}
        </nav>

        <div className="ac-top-actions">
          <button
            id="btn-open-glossary"
            type="button"
            className="btn"
            title="125+ 图形学与 3D 术语库（快捷键 K）"
            onClick={handleOpenGlossary}
          >
            {isEn ? 'Glossary' : '术语库'}
          </button>
          <button
            id="btn-open-monitor"
            type="button"
            className={`btn ${runningCount > 0 || mcpHold ? 'btn-active' : ''}`.trim()}
            title="AI API 与 MCP 实时任务监控"
            onClick={handleOpenMonitor}
          >
            {monitorLabel}
          </button>
          <button
            id="btn-open-setup"
            type="button"
            className="btn"
            title="重新打开部署向导"
            onClick={() => {
              void StudioAPI.resetOnboarding()
                .then(setServerState)
                .catch((err) => showToast(err instanceof Error ? err.message : String(err), true));
            }}
          >
            {isEn ? 'Guide' : '引导'}
          </button>
          <button
            id="btn-lang"
            type="button"
            className="btn mono"
            onClick={() => void handleToggleLang()}
          >
            {isEn ? '中/EN' : '中/EN'}
          </button>
          <button id="btn-theme" type="button" className="btn" onClick={() => toggleTheme()}>
            {isEn ? 'Theme' : '明/暗'}
          </button>
          <button
            id="btn-agent-dock"
            type="button"
            className={`btn ${drawerOpen ? 'is-open' : ''}`.trim()}
            aria-expanded={drawerOpen}
            onClick={(e) => {
              fireTactileFeedback(e.currentTarget, 'key');
              setDrawerOpen((v) => !v);
            }}
          >
            <span id="dock-dot" className={`ac-dock-dot ${ag?.available ? '' : 'warn'}`.trim()} />
            <span id="dock-active-name">{ag?.name || 'MCP Agent Bridge'}</span>
            <span id="dock-model-pill" className="ac-dock-model mono">
              {activeModel || 'default'}
            </span>
            <span id="dock-effort-pill" className="badge mono">
              {effortLabel(activeEffort, lang)}
            </span>
            <span
              id="dock-active-state"
              className={`badge ${ag?.available ? 'badge-ok' : 'badge-warn'}`}
            >
              {ag?.available ? (ag.kind === 'mcp' ? t('mcpOnline') : t('ready')) : t('notInstalled')}
            </span>
            <ChevronIcon open={drawerOpen} />
          </button>
        </div>
      </div>

      <AgentDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} />
    </header>
  );
}

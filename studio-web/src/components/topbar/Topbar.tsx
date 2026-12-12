import { useState } from 'react';
import { version } from '../../../package.json';
import { useI18n } from '../../i18n/useI18n';
import { isCustomStageTitle, selectActiveAgent, useServerStore } from '../../stores/serverStore';
import { useUiStore } from '../../stores/uiStore';
import { StudioAPI } from '../../transport/studioApi';
import { ChevronIcon, CubeIcon, LinkIcon } from '../icons/StudioIcons';
import { effortLabel } from '../shared/ModelPicker';
import { AgentDrawer } from './AgentDrawer';

export interface TopbarProps {
  onOpenGlossary?: () => void;
  onOpenMonitor?: () => void;
}

export function Topbar({ onOpenGlossary, onOpenMonitor }: TopbarProps) {
  const { lang, t } = useI18n();
  const serverState = useServerStore((s) => s.serverState);
  const sseStatus = useServerStore((s) => s.sseStatus);
  const setServerState = useServerStore((s) => s.setServerState);

  const toggleTheme = useUiStore((s) => s.toggleTheme);
  const setRightTab = useUiStore((s) => s.setRightTab);
  const openGlossary = useUiStore((s) => s.openGlossary);
  const showToast = useUiStore((s) => s.showToast);

  const [drawerOpen, setDrawerOpen] = useState(false);

  const ag = selectActiveAgent(serverState);
  const bl = serverState?.blender;
  const activeModel = (ag && serverState?.active_models?.[ag.id]) || '';
  const activeEffort = (ag && serverState?.active_efforts?.[ag.id]) || '';
  const stageList = Object.values(serverState?.stages || {});
  const isLifePreset = serverState?.workflow_preset === 'lifecycle_5';
  const runningCount = (serverState?.active_jobs || []).filter((j) => j.status === 'running').length;
  const mcpHold = Boolean(serverState?.mcp_dispatch_hold);
  const monitorLabel = `${lang === 'en' ? 'Monitor' : '任务监控'}${
    mcpHold ? (lang === 'en' ? ' · HOLD' : ' · 已暂停') : runningCount > 0 ? ` (${runningCount})` : ''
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

  const handlePreset = async (preset: 'classic_3' | 'lifecycle_5') => {
    try {
      const updated = await StudioAPI.applyWorkflowPreset(preset);
      setServerState(updated);
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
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
              <span className="frame-tag frame-tag-accent">v{version} · BY GuanXuanCS</span>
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

        <div className="box-group">
          <nav className="stepper" id="stage-stepper" aria-label="Pipeline Stages">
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
          <div className="row" style={{ gap: 3 }}>
            <button
              id="btn-preset-classic"
              type="button"
              className={`btn ${!isLifePreset ? 'btn-active' : ''}`.trim()}
              style={{ padding: '3px 7px', fontSize: 11 }}
              title="经典 S1-S3 通用槽位"
              onClick={() => void handlePreset('classic_3')}
            >
              {t('presetClassic')}
            </button>
            <button
              id="btn-preset-lifecycle"
              type="button"
              className={`btn ${isLifePreset ? 'btn-active' : ''}`.trim()}
              style={{ padding: '3px 7px', fontSize: 11 }}
              title="2D三视图 -> AI 3D -> 拓扑 -> UV -> 终验"
              onClick={() => void handlePreset('lifecycle_5')}
            >
              {t('presetLife')}
            </button>
          </div>
        </div>

        <div className="box-group" style={{ flexWrap: 'wrap' }}>
          <button
            id="btn-open-glossary"
            type="button"
            className="btn"
            title="125+ 图形学与 3D 术语库（快捷键 K）"
            onClick={handleOpenGlossary}
          >
            {t('glossaryBtn')}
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
            title="打开首次部署检测页"
            onClick={() => {
              void StudioAPI.resetOnboarding()
                .then(setServerState)
                .catch((err) => showToast(err instanceof Error ? err.message : String(err), true));
            }}
          >
            {t('setupBtn')}
          </button>
          <button
            id="btn-lang"
            type="button"
            className="btn mono"
            onClick={() => void handleToggleLang()}
          >
            {t('langBtn')}
          </button>
          <button id="btn-theme" type="button" className="btn" onClick={() => toggleTheme()}>
            {t('themeBtn')}
          </button>
          <button
            id="btn-agent-dock"
            type="button"
            className={`btn ${drawerOpen ? 'is-open' : ''}`.trim()}
            aria-expanded={drawerOpen}
            onClick={() => setDrawerOpen((v) => !v)}
          >
            <LinkIcon style={{ color: 'var(--primary)' }} />
            <span id="dock-active-name">{ag?.name || 'MCP Agent Bridge'}</span>
            <span
              id="dock-model-pill"
              className="badge mono"
              style={{ maxWidth: 128, overflow: 'hidden', textOverflow: 'ellipsis' }}
            >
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

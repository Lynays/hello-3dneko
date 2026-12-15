import type { CSSProperties } from 'react';
import { useI18n } from '../../i18n/useI18n';
import { getStageDisplayTitle, useServerStore } from '../../stores/serverStore';
import { useUiStore } from '../../stores/uiStore';
import { StudioAPI } from '../../transport/studioApi';
import { fireTactileFeedback, routeStageIntoBestView } from '../../utils/tactileFeedback';

const STAGE_HUES = [
  'var(--hue-1)',
  'var(--hue-2)',
  'var(--hue-3)',
  'var(--hue-4)',
  'var(--hue-5)',
  'var(--hue-6)',
  'var(--hue-7)',
] as const;

export function StageRail() {
  const { lang } = useI18n();
  const isEn = lang === 'en';
  const serverState = useServerStore((s) => s.serverState);
  const setServerState = useServerStore((s) => s.setServerState);

  const leftColumnCollapsed = useUiStore((s) => s.leftColumnCollapsed);
  const toggleLeftColumnCollapsed = useUiStore((s) => s.toggleLeftColumnCollapsed);
  const setCenterMode = useUiStore((s) => s.setCenterMode);
  const setFocusZone = useUiStore((s) => s.setFocusZone);
  const triggerFolioTransition = useUiStore((s) => s.triggerFolioTransition);
  const showToast = useUiStore((s) => s.showToast);

  const stages = Object.values(serverState?.stages || {});
  const preset = serverState?.workflow_preset || 'classic_3';
  const presetLabel =
    preset === 'gaussian_van'
      ? isEn
        ? 'VAN · 3DGS'
        : '老式小面包'
      : preset === 'agent_scratch' || preset === 'modular_7'
        ? isEn
          ? 'AGENT SCRATCH'
          : '平地起模 7 步'
        : preset === 'lifecycle_5'
          ? isEn
            ? 'FULL 5'
            : '全流程 5 步'
          : isEn
            ? 'BLANK CANVAS'
            : '空白画布';

  const alertUnits = (serverState?.modular_units || []).filter((u) => u.status === 'alert');

  const handleSelectStage = async (stageId: string, el: HTMLButtonElement) => {
    fireTactileFeedback(el, 'key');
    triggerFolioTransition();
    try {
      const updated = await StudioAPI.selectStage(stageId);
      setServerState(updated);
      const nextSt = updated?.stages?.[stageId] || useServerStore.getState().serverState?.stages?.[stageId] || null;
      if (nextSt) {
        routeStageIntoBestView(updated || useServerStore.getState().serverState, nextSt);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    }
  };

  return (
    <nav
      id="acetate-stage-rail"
      className="ac-stage-rail"
      aria-label="Pipeline Stage Index"
      onPointerEnter={() => setFocusZone('rail')}
    >
      <div className="ac-rail-head">
        <span>{presetLabel}</span>
        <span className="mono">{stages.length}</span>
      </div>

      {stages.map((s, idx) => {
        const hue = STAGE_HUES[idx % STAGE_HUES.length];
        const active = s.id === serverState?.active_stage;
        const hasAlert =
          Boolean(s.tickets?.some((tk) => (tk.status || 'open') !== 'resolved')) ||
          ((s.kind === 'dynamic_heatmap' || s.kind === 'local_repair') && alertUnits.length > 0);
        const shortTitle = s.label || getStageDisplayTitle(s, lang) || s.short;
        return (
          <button
            key={s.id}
            type="button"
            className={`ac-stage-tab ${active ? 'is-active' : ''}`.trim()}
            data-ac-stage={s.id}
            style={{ '--tab-hue': hue } as CSSProperties}
            title={s.title || shortTitle}
            aria-pressed={active}
            onClick={(e) => void handleSelectStage(s.id, e.currentTarget)}
          >
            <span className="ac-tab-swatch" />
            <span className="ac-tab-label">{shortTitle}</span>
            <span className="ac-tab-code">{s.short}</span>
            {hasAlert && <span className="ac-tab-alert" title={isEn ? 'Open errata' : '存在待处理勘误'} />}
          </button>
        );
      })}

      <div className="ac-rail-foot">
        <button
          type="button"
          id="btn-rail-toggle-left"
          className="btn ac-rail-foot-btn"
          aria-pressed={!leftColumnCollapsed}
          title={isEn ? 'Toggle Left Panel (Shortcut [)' : '折叠或展开左侧详情面板（快捷键 [）'}
          onClick={(e) => {
            fireTactileFeedback(e.currentTarget, 'key');
            toggleLeftColumnCollapsed();
          }}
        >
          {leftColumnCollapsed
            ? isEn
              ? 'Expand Panel »'
              : '展开左侧栏 »'
            : isEn
              ? '« Hide Panel'
              : '« 折叠左侧栏'}
        </button>
        <button
          type="button"
          id="btn-rail-graph"
          className="btn ac-rail-foot-btn"
          onClick={() => setCenterMode('nodegraph')}
        >
          {isEn ? 'Node Graph' : '总览节点流'}
        </button>
        <button
          type="button"
          id="btn-rail-webgl"
          className="btn ac-rail-foot-btn"
          onClick={() => setCenterMode('viewport3d')}
        >
          {isEn ? 'WebGL2 Stage' : 'WebGL2 视口'}
        </button>
      </div>
    </nav>
  );
}

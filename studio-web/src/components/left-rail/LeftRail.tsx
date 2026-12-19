import { useEffect, useRef } from 'react';
import { useI18n } from '../../i18n/useI18n';
import { getStageDisplayTitle, selectActiveStage, useServerStore } from '../../stores/serverStore';
import { useUiStore } from '../../stores/uiStore';
import { fireTactileFeedback } from '../../utils/tactileFeedback';
import { BlenderCard } from './BlenderCard';
import { GaussianVanCard } from './GaussianVanCard';
import { HiddenStructureCard } from './HiddenStructureCard';
import { LocalRepairCard } from './LocalRepairCard';
import { ModelingCard } from './ModelingCard';
import { ModularUnitsCard } from './ModularUnitsCard';
import { SnapshotsCard } from './SnapshotsCard';
import { StagesCard } from './StagesCard';
import { TurnaroundCard } from './TurnaroundCard';

export function LeftRail() {
  const { lang } = useI18n();
  const isEn = lang === 'en';
  const serverState = useServerStore((s) => s.serverState);
  const activeStage = selectActiveStage(serverState);

  const toggleLeftColumnCollapsed = useUiStore((s) => s.toggleLeftColumnCollapsed);
  const setFocusZone = useUiStore((s) => s.setFocusZone);
  const folioTransitionNonce = useUiStore((s) => s.folioTransitionNonce);

  const asideRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (folioTransitionNonce === 0) return;
    const col = asideRef.current;
    if (!col) return;
    col.classList.remove('is-transitioning');
    void col.offsetWidth;
    col.classList.add('is-transitioning');
  }, [folioTransitionNonce]);

  const stageList = Object.values(serverState?.stages || {});
  const idx = activeStage ? stageList.findIndex((x) => x.id === activeStage.id) : -1;
  const prev = idx > 0 ? stageList[idx - 1] : null;
  const next = idx >= 0 && idx < stageList.length - 1 ? stageList[idx + 1] : null;

  const prevTxt = prev ? `${prev.short} ${prev.label || prev.title}` : isEn ? 'Input' : '源输入';
  const nextTxt = next ? `${next.short} ${next.label || next.title}` : isEn ? 'Release' : '终验交付';

  // Live Progress Bar 1: Overall Pipeline Completion
  const totalStages = stageList.length || 1;
  const doneStages = stageList.filter((s) => s.status === 'passed' || s.status === 'done').length;
  const activeBonus = stageList.some((s) => s.status === 'review') ? 0.5 : 0;
  const pipePct = Math.min(100, Math.round(((doneStages + activeBonus) / totalStages) * 100));

  const stageTitle = activeStage
    ? getStageDisplayTitle(activeStage, lang) || activeStage.label || activeStage.short
    : isEn
      ? 'Stage'
      : '阶段';

  return (
    <aside
      ref={asideRef}
      className="col-left"
      id="left-folio-panel"
      onPointerEnter={() => setFocusZone('folio')}
    >
      {/* Active Stage Context, Collapse Toggle & Pipeline Progress */}
      <div id="ac-handoff-bar" className="ac-handoff-bar">
        <div className="ac-handoff-title">
          <strong id="ac-folio-stage-title">{stageTitle}</strong>
          <div className="row" style={{ gap: 5, flexShrink: 0 }}>
            <span id="ac-folio-stage-code" className="badge mono">
              {activeStage?.short || activeStage?.id || 'S1'}
            </span>
            <button
              id="btn-collapse-left"
              type="button"
              className="st-collapse-col-btn"
              title={isEn ? 'Collapse left panel (Shortcut [)' : '折叠左侧面板（快捷键 [）'}
              aria-label={isEn ? 'Collapse left panel' : '折叠左侧面板'}
              onClick={() => {
                fireTactileFeedback(null, 'key');
                toggleLeftColumnCollapsed();
              }}
            >
              <svg
                width="13"
                height="13"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="m11 17-5-5 5-5" />
                <path d="m18 17-5-5 5-5" />
              </svg>
            </button>
          </div>
        </div>
        <div id="ac-handoff-flow" className="ac-handoff-flow">
          <span className="ac-handoff-pill">{prevTxt}</span>
          <span>→</span>
          <strong style={{ color: 'var(--ac-paper-ink)' }}>{activeStage?.short || '-'}</strong>
          <span>→</span>
          <span className="ac-handoff-pill">{nextTxt}</span>
        </div>

        {/* Live Progress Bar 1: Overall Pipeline Completion */}
        <div className="st-prog-block" id="ac-pipe-progress">
          <div className="st-prog-head">
            <span id="ac-pipe-prog-lbl">{isEn ? 'Pipeline Progress' : '管线推进'}</span>
            <span id="ac-pipe-prog-val" className="mono">{`${doneStages}/${totalStages} · ${pipePct}%`}</span>
          </div>
          <div className="st-prog-track">
            <div
              id="ac-pipe-prog-fill"
              className={`st-prog-fill ${pipePct >= 100 ? 'is-ok' : ''}`.trim()}
              style={{ width: `${pipePct}%` }}
            />
          </div>
        </div>
      </div>

      {serverState?.memory_sandbox ? <>
        <section className="frame-box memory-intro">
          <h3>{isEn ? 'Local memory sandbox' : '本地记忆沙盒'}</h3>
          <p>{isEn ? 'Save a split percentage in Craft, then try it on a new tuft. Switch stages to compare.' :
            '在右侧工艺页填入试做参数，保存后点击「试做发束」。切换节点，对比不同分叉位置。'}</p>
          <p>{isEn ? 'Imported GLBs stay local. Blender and external generation are off.' :
            '导入的 GLB 保存在沙盒内。此处已关闭 Blender 和外部生成。'}</p>
        </section>
        <ModularUnitsCard />
        <StagesCard />
      </> : <>
        <GaussianVanCard />
        <TurnaroundCard />
        <HiddenStructureCard />
        <ModularUnitsCard />
        <LocalRepairCard />
        <ModelingCard />
        <BlenderCard />
        <StagesCard />
        <SnapshotsCard />
      </>}
    </aside>
  );
}

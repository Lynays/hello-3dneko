import { useI18n } from '../../i18n/useI18n';
import { selectActiveStage, useServerStore } from '../../stores/serverStore';
import { useUiStore } from '../../stores/uiStore';
import { StudioAPI } from '../../transport/studioApi';
import { DispatchTab } from './DispatchTab';
import { MemoryTab } from './MemoryTab';
import { GateTab } from './GateTab';
import { GlossaryTab } from './GlossaryTab';
import { MonitorStreamTab } from './MonitorStreamTab';

export function RightRail() {
  const { lang, t } = useI18n();
  const isEn = lang === 'en';
  const serverState = useServerStore((s) => s.serverState);
  const setServerState = useServerStore((s) => s.setServerState);
  const activeStage = selectActiveStage(serverState);

  const rightTab = useUiStore((s) => s.rightTab);
  const setRightTab = useUiStore((s) => s.setRightTab);
  const setCenterMode = useUiStore((s) => s.setCenterMode);
  const setShader = useUiStore((s) => s.setShader);
  const setPoseDeg = useUiStore((s) => s.setPoseDeg);
  const setDispatchNote = useUiStore((s) => s.setDispatchNote);
  const setFocusZone = useUiStore((s) => s.setFocusZone);
  const showToast = useUiStore((s) => s.showToast);

  const logsCount = serverState?.logs?.length || 0;
  const isModular =
    serverState?.workflow_preset === 'modular_7' || serverState?.workflow_preset === 'agent_scratch';
  const openTickets = (activeStage?.tickets || []).filter((tk) => (tk.status || 'open') !== 'resolved');
  const alertUnits = (serverState?.modular_units || []).filter((u) => u.status === 'alert');
  const showErrata = openTickets.length > 0 || (isModular && alertUnits.length > 0);

  const stretchLabel = (u: { has_stretch?: boolean; stretch?: number }) =>
    u.has_stretch && Number.isFinite(u.stretch)
      ? `${Number(u.stretch).toFixed(2)}×`
      : isEn
        ? 'Unmeasured'
        : '未测';

  const errataText =
    openTickets.length > 0
      ? isEn
        ? `ERRATA · ${openTickets.length} pinned defect(s) open`
        : `勘误签 · ${openTickets.length} 条视觉图钉待局部返修`
      : alertUnits.length > 0
        ? isEn
          ? `ERRATA · ${alertUnits[0].name_en || alertUnits[0].name} (${stretchLabel(alertUnits[0])} stretch)`
          : `勘误签 · ${alertUnits[0].name} (${stretchLabel(alertUnits[0])} 红区)`
        : '';

  const errataBtnText = isModular
    ? activeStage?.id === 'm7_repair'
      ? isEn
        ? 'Re-check M6'
        : '回 M6 复验'
      : isEn
        ? 'M7 Local Repair →'
        : 'M7 局部返修 →'
    : isEn
      ? 'Inspect Pins'
      : '定位勘误';

  const handleErrataJump = async () => {
    if (!serverState) return;
    if (isModular) {
      if (serverState.active_stage === 'm7_repair' && serverState.stages?.m6_heatmap) {
        try {
          const updated = await StudioAPI.selectStage('m6_heatmap');
          setServerState(updated);
          setShader('heat');
          setPoseDeg(85);
          setCenterMode('viewport3d');
        } catch (err) {
          showToast(err instanceof Error ? err.message : String(err), true);
        }
        return;
      }
      if (serverState.stages?.m7_repair) {
        try {
          const updated = await StudioAPI.selectStage('m7_repair');
          setServerState(updated);
          const u = alertUnits[0];
          if (u) {
            setDispatchNote(
              `局部返修「${u.name}」：${u.note || '消除 1.42x 前袖窿红带拉伸并复验 F37 抬臂热力图。'}`,
            );
          }
          setRightTab('dispatch');
        } catch (err) {
          showToast(err instanceof Error ? err.message : String(err), true);
        }
        return;
      }
    }
    setRightTab('dispatch');
  };

  return (
    <aside className="col-right" onPointerEnter={() => setFocusZone('inspector')}>
      {/* Signature Vermilion Errata Strip */}
      <div id="acetate-errata-strip" className={`ac-errata-strip ${showErrata ? '' : 'hidden'}`.trim()}>
        <span id="ac-errata-text">{errataText}</span>
        <button
          id="btn-ac-errata-jump"
          type="button"
          className="ac-errata-btn"
          onClick={() => void handleErrataJump()}
        >
          {errataBtnText}
        </button>
      </div>

      <div className="tabs" role="tablist">
        <button
          type="button"
          data-rtab="dispatch"
          className={`tab ${rightTab === 'dispatch' ? 'active' : ''}`.trim()}
          id="t-tab-dispatch"
          onClick={() => setRightTab('dispatch')}
        >
          {t('tabDispatch')}
        </button>
        <button
          type="button"
          data-rtab="gate"
          className={`tab ${rightTab === 'gate' ? 'active' : ''}`.trim()}
          id="t-tab-gate"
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
          <span id="t-tab-stream">{t('tabStream')}</span>{' '}
          <span id="stream-count" className="mono muted-text">
            {logsCount ? `(${logsCount})` : ''}
          </span>
        </button>
        <button
          type="button"
          data-rtab="glossary"
          className={`tab ${rightTab === 'glossary' ? 'active' : ''}`.trim()}
          id="t-tab-glossary"
          onClick={() => setRightTab('glossary')}
        >
          {t('tabGlossary')}
        </button>
        <button type="button" data-rtab="memory"
          className={rightTab === 'memory' ? 'tab active' : 'tab'}
          onClick={() => setRightTab('memory')}>
          {isEn ? 'Memory' : '记忆'}
        </button>
      </div>

      {rightTab === 'memory' && <MemoryTab />}
      <DispatchTab />
      <GateTab />
      <MonitorStreamTab />
      <GlossaryTab />
    </aside>
  );
}

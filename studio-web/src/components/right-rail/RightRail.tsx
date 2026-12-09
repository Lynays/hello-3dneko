import { useI18n } from '../../i18n/useI18n';
import { useServerStore } from '../../stores/serverStore';
import { useUiStore } from '../../stores/uiStore';
import { DispatchTab } from './DispatchTab';
import { GateTab } from './GateTab';
import { GlossaryTab } from './GlossaryTab';
import { MonitorStreamTab } from './MonitorStreamTab';

export function RightRail() {
  const { t } = useI18n();
  const serverState = useServerStore((s) => s.serverState);
  const rightTab = useUiStore((s) => s.rightTab);
  const setRightTab = useUiStore((s) => s.setRightTab);

  const logsCount = serverState?.logs?.length || 0;

  return (
    <aside className="col-right">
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
      </div>

      <DispatchTab />
      <GateTab />
      <MonitorStreamTab />
      <GlossaryTab />
    </aside>
  );
}

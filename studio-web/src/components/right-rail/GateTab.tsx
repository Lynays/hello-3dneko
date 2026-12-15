import { useI18n } from '../../i18n/useI18n';
import { selectActiveStage, useServerStore } from '../../stores/serverStore';
import { useUiStore } from '../../stores/uiStore';
import { StudioAPI } from '../../transport/studioApi';
import { RotateIcon, ShieldIcon } from '../icons/StudioIcons';

export function GateTab() {
  const { t } = useI18n();
  const serverState = useServerStore((s) => s.serverState);
  const setServerState = useServerStore((s) => s.setServerState);
  const activeStage = selectActiveStage(serverState);

  const rightTab = useUiStore((s) => s.rightTab);
  const showToast = useUiStore((s) => s.showToast);

  const isVisible = rightTab === 'gate';
  const checks = activeStage?.gate_checks || [];
  const blocker = activeStage?.approval_blocker || '';
  const allOk = !blocker && checks.length > 0 && checks.every((g) => g.ok);

  const handleDecision = async (decision: 'approve' | 'reject' | 'rollback') => {
    if (!activeStage) return;
    try {
      await StudioAPI.updateGate({ stage_id: activeStage.id, decision });
      const fresh = await StudioAPI.getState();
      setServerState(fresh);
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    }
  };

  const handleToggleCheck = async (checkIndex: number, checked: boolean) => {
    if (!activeStage) return;
    try {
      await StudioAPI.updateGate({
        stage_id: activeStage.id,
        check_index: checkIndex,
        check_val: checked,
      });
      const fresh = await StudioAPI.getState();
      setServerState(fresh);
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    }
  };

  return (
    <div
      id="rpanel-gate"
      className={`panel-sec stack ${isVisible ? '' : 'hidden'}`.trim()}
      style={{ flex: 1, minHeight: 0, padding: '12px 14px', gap: 10 }}
    >
      <div className="between">
        <h3 id="t-gate-title" className="sec-title">
          {t('gateTitle')}
        </h3>
        <span id="gate-tag" className={`badge ${allOk ? 'badge-ok' : 'badge-warn'}`.trim()}>
          {blocker || (allOk ? t('gateReady') : t('gatePending'))}
        </span>
      </div>

      <p id="t-gate-desc" style={{ fontSize: 12, color: 'var(--fg-secondary)', margin: 0 }}>
        {t('gateDesc')}
      </p>

      <div
        id="gate-list"
        className="stack"
        style={{ gap: 8, flex: '1 1 0', minHeight: 140, overflowY: 'auto' }}
      >
        {checks.map((g, idx) => (
          <label
            key={`${idx}_${g.text}`}
            className="ticket-item"
            style={{ flexDirection: 'row', alignItems: 'flex-start', cursor: 'pointer' }}
          >
            <input
              type="checkbox"
              data-gidx={idx}
              checked={Boolean(g.ok)}
              style={{ marginTop: 3 }}
              onChange={(e) => {
                void handleToggleCheck(idx, e.target.checked);
              }}
            />
            <span style={{ fontSize: 12, color: 'var(--fg)' }}>{g.text}</span>
          </label>
        ))}
      </div>

      <div
        className="stack"
        style={{ marginTop: 'auto', paddingTop: 10, borderTop: '1px solid var(--border)', gap: 6 }}
      >
        <button
          id="btn-gate-approve"
          type="button"
          className="btn btn-primary btn-full"
          disabled={Boolean(blocker)}
          title={blocker}
          onClick={() => void handleDecision('approve')}
        >
          <ShieldIcon />
          <span id="t-gate-approve">{t('gateApprove')}</span>
        </button>
        <div className="grid-2" style={{ gap: 6 }}>
          <button
            id="btn-gate-reject"
            type="button"
            className="btn"
            onClick={() => void handleDecision('reject')}
          >
            {t('gateReject')}
          </button>
          <button
            id="btn-gate-rollback"
            type="button"
            className="btn"
            onClick={() => void handleDecision('rollback')}
          >
            <RotateIcon />
            <span id="t-gate-rollback">{t('gateRollback')}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

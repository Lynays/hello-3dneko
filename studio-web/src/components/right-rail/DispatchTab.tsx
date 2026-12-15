import { useState } from 'react';
import { useI18n } from '../../i18n/useI18n';
import { desktopBridge } from '../../platform/desktopBridge';
import { selectActiveAgent, selectActiveStage, useServerStore } from '../../stores/serverStore';
import { useUiStore } from '../../stores/uiStore';
import { StudioAPI } from '../../transport/studioApi';
import { badgeCls, ticketBadgeCls } from '../../utils/studioFormat';
import { fireTactileFeedback } from '../../utils/tactileFeedback';
import { CheckIcon, CopyIcon } from '../icons/StudioIcons';
import { ConicHalo } from '../shared/ConicHalo';

const METRIC_GLOSSARY_MAP: Record<string, string> = {
  'Mesh Faces': 'Quad Topology',
  'Quad Ratio': 'Quad Topology',
  'Non-Manifold': 'Non-Manifold',
  'Render Engine': 'Path Tracing',
  'Texel Density': 'Texel Density',
};

export function DispatchTab() {
  const { t, tMap } = useI18n();
  const serverState = useServerStore((s) => s.serverState);
  const setServerState = useServerStore((s) => s.setServerState);
  const activeStage = selectActiveStage(serverState);
  const activeAgent = selectActiveAgent(serverState);

  const rightTab = useUiStore((s) => s.rightTab);
  const setRightTab = useUiStore((s) => s.setRightTab);
  const focusedTicketId = useUiStore((s) => s.focusedTicketId);
  const setFocusedTicketId = useUiStore((s) => s.setFocusedTicketId);
  const setPinsVisible = useUiStore((s) => s.setPinsVisible);
  const setTargetOrbit = useUiStore((s) => s.setTargetOrbit);
  const setActiveAngle = useUiStore((s) => s.setActiveAngle);
  const setCenterMode = useUiStore((s) => s.setCenterMode);
  const dispatchNote = useUiStore((s) => s.dispatchNote);
  const setDispatchNote = useUiStore((s) => s.setDispatchNote);
  const dispatchMode = useUiStore((s) => s.dispatchMode);
  const setDispatchMode = useUiStore((s) => s.setDispatchMode);
  const openGlossary = useUiStore((s) => s.openGlossary);
  const showToast = useUiStore((s) => s.showToast);

  const [copiedPack, setCopiedPack] = useState(false);

  const isVisible = rightTab === 'dispatch';
  const statusNames = tMap('statusNames');
  const tkStatuses = tMap('ticketStatuses');
  const metrics = activeStage?.metrics || [];
  const tickets = activeStage?.tickets || [];
  const activeModel = (activeAgent && serverState?.active_models?.[activeAgent.id]) || '';
  const runningJob = (serverState?.active_jobs || []).find((j) => j.status === 'running') || null;

  const handleLocateTicket = (tkId: string) => {
    const tk = tickets.find((x) => x.id === tkId);
    if (!tk) return;
    setFocusedTicketId(tk.id);
    setPinsVisible(true);
    setTargetOrbit(tk.yaw || 0, tk.pitch || 10);
    const urls = activeStage?.latest_render?.urls || {};
    if (Object.prototype.hasOwnProperty.call(urls, tk.pose)) {
      setActiveAngle(tk.pose);
      setCenterMode('blender_live');
    } else if (tk.pose === 'front' || tk.pose === 'three_quarter' || tk.pose === 'back') {
      setActiveAngle(tk.pose);
    }
  };

  const handleDispatch = async () => {
    if (!activeStage || !activeAgent) return;
    try {
      const res = (await StudioAPI.dispatchToAgent({
        stage_id: activeStage.id,
        agent_id: activeAgent.id,
        instruction: dispatchNote.trim(),
        mode: dispatchMode,
      })) as { error?: string; job?: { status?: string } };
      setRightTab('stream');
      if (res.error) showToast(res.error, true);
      else showToast(res.job?.status || 'dispatched');
      const fresh = await StudioAPI.getState();
      setServerState(fresh);
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    }
  };

  const handleCopyPack = async () => {
    if (!activeStage) return;
    try {
      const res = (await StudioAPI.dispatchToAgent({
        stage_id: activeStage.id,
        agent_id: 'manual_pack',
        instruction: dispatchNote.trim(),
        mode: 'dry_run',
      })) as { prompt?: string };
      const ok = await desktopBridge.copyText(res.prompt || '');
      if (!ok) {
        showToast('Clipboard unavailable', true);
        return;
      }
      setCopiedPack(true);
      setTimeout(() => setCopiedPack(false), 1800);
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    }
  };

  const mTag = activeModel ? ` [${activeModel}]` : '';

  return (
    <div
      id="rpanel-dispatch"
      className={`panel-sec stack ${isVisible ? '' : 'hidden'}`.trim()}
      style={{ flex: 1, minHeight: 0 }}
    >
      <div className="frame-box">
        <div className="between">
          <h3 id="t-metrics" className="sec-title">
            {t('metrics')}
          </h3>
          <span
            id="stage-status-badge"
            className={`badge ${badgeCls(activeStage?.status || 'pending')}`.trim()}
          >
            {activeStage ? statusNames[activeStage.status] || activeStage.status_text : ''}
          </span>
        </div>

        <div id="metrics-grid" className="metrics-grid">
          {metrics.map((m, idx) => {
            const glosTerm = METRIC_GLOSSARY_MAP[m.label];
            return (
              <div key={`${m.label}_${idx}`} className="metric-cell">
                <div className="between" style={{ gap: 4 }}>
                  <div className="metric-label">{m.label}</div>
                  {glosTerm && (
                    <button
                      type="button"
                      data-mglos={glosTerm}
                      className="btn"
                      style={{ padding: '0 5px', fontSize: 10, lineHeight: 1.4 }}
                      title={t('glossaryTitle')}
                      onClick={() => openGlossary(glosTerm)}
                    >
                      ?
                    </button>
                  )}
                </div>
                <div
                  className={`metric-val mono ${
                    [null, undefined, '', '-', '—', 'Pending'].includes(m.val)
                      ? ''
                      : m.ok
                        ? 'ok-text'
                        : 'err-text'
                  }`.trim()}
                >
                  {m.val}
                </div>
                <div className="metric-ref mono">{m.ref}</div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="frame-box" style={{ flex: 1, minHeight: 110 }}>
        <div className="between">
          <h3 id="t-tickets" className="sec-title">
            {t('tickets')}
          </h3>
          <span id="tickets-count" className="mono sec-text" style={{ fontSize: 12 }}>
            {tickets.length}
          </span>
        </div>

        <div
          id="tickets-list"
          className="stack"
          style={{ gap: 7, flex: '1 1 0', minHeight: 90, overflowY: 'auto' }}
        >
          {tickets.length === 0 ? (
            <div
              style={{
                fontSize: 12,
                color: 'var(--fg-secondary)',
                padding: 10,
                border: '1px dashed var(--border)',
                borderRadius: 8,
              }}
            >
              {t('noTickets')}
            </div>
          ) : (
            tickets.map((tk) => {
              const tkSt = tk.status || 'open';
              const stLabel = Object.prototype.hasOwnProperty.call(tkStatuses, tkSt)
                ? tkStatuses[tkSt]
                : tkSt;
              const resText = String(tk.resolution ?? '').trim();
              const isResolved = tkSt === 'resolved';
              return (
                <div
                  key={tk.id}
                  className={`ticket-item ${tk.id === focusedTicketId ? 'focused' : ''}`.trim()}
                >
                  <div className="between">
                    <label className="row" style={{ cursor: 'pointer', minWidth: 0 }}>
                      <input
                        type="checkbox"
                        data-tchk={tk.id}
                        checked={Boolean(tk.checked)}
                        onChange={(e) => {
                          if (!activeStage) return;
                          void StudioAPI.updateTicket(activeStage.id, tk.id, { checked: e.target.checked })
                            .then(() => StudioAPI.getState())
                            .then(setServerState)
                            .catch((err) => showToast(err instanceof Error ? err.message : String(err), true));
                        }}
                      />
                      <span
                        className="mono"
                        style={{
                          fontSize: 12,
                          fontWeight: 600,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {`${tk.id} · ${tk.part}`}
                      </span>
                      <span
                        className={`badge ${ticketBadgeCls(tkSt)}`.trim()}
                        style={{ fontSize: 11, padding: '1px 6px' }}
                      >
                        {stLabel}
                      </span>
                    </label>
                    <div className="row" style={{ gap: 6 }}>
                      <button
                        type="button"
                        data-tfoc={tk.id}
                        className="btn"
                        style={{ padding: '2px 7px' }}
                        onClick={() => handleLocateTicket(tk.id)}
                      >
                        {t('locate')}
                      </button>
                      <button
                        type="button"
                        data-tdel={tk.id}
                        className="btn"
                        style={{ padding: '2px 7px' }}
                        onClick={() => {
                          if (!activeStage) return;
                          void StudioAPI.deleteTicket(activeStage.id, tk.id)
                            .then(() => StudioAPI.getState())
                            .then(setServerState)
                            .catch((err) => showToast(err instanceof Error ? err.message : String(err), true));
                        }}
                      >
                        {t('del')}
                      </button>
                    </div>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--fg)', opacity: isResolved ? 0.78 : undefined }}>
                    {tk.note}
                  </div>
                  {resText && (
                    <div style={{ fontSize: 11, color: 'var(--success)', marginTop: 2 }}>
                      {`${t('ticketResolutionPrefix')}${resText}`}
                    </div>
                  )}
                  <div
                    className="mono muted-text"
                    style={{ fontSize: 12, opacity: isResolved ? 0.78 : undefined }}
                  >
                    {`${tk.pose} · (${tk.x}%, ${tk.y}%)`}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      <div className="frame-box" style={{ marginTop: 'auto' }}>
        <label htmlFor="dispatch-note" id="t-extra-lbl" className="sec-title">
          {t('extraLbl')}
        </label>
        <textarea
          id="dispatch-note"
          className="textarea"
          rows={2}
          placeholder={t('extraPh')}
          value={dispatchNote}
          onChange={(e) => setDispatchNote(e.target.value)}
        />

        <div className="between" style={{ fontSize: 12, color: 'var(--fg-secondary)' }}>
          <span id="t-run-mode">{t('runMode')}</span>
          <div className="row" style={{ gap: 10 }}>
            <label className="row" style={{ gap: 4, cursor: 'pointer' }}>
              <input
                type="radio"
                name="dmode"
                value="dry_run"
                checked={dispatchMode === 'dry_run'}
                onChange={() => setDispatchMode('dry_run')}
              />{' '}
              <span id="t-dry-run">{t('dryRun')}</span>
            </label>
            <label className="row" style={{ gap: 4, cursor: 'pointer' }}>
              <input
                type="radio"
                name="dmode"
                value="live"
                checked={dispatchMode === 'live'}
                onChange={() => setDispatchMode('live')}
              />{' '}
              <span id="t-live-run">{t('liveRun')}</span>
            </label>
          </div>
        </div>

        <button
          id="btn-dispatch"
          type="button"
          className="btn btn-primary btn-full"
          onClick={(e) => {
            fireTactileFeedback(e.currentTarget, 'lift');
            void handleDispatch();
          }}
        >
          <ConicHalo />
          <span id="dispatch-btn-label">
            {activeAgent ? `${t('dispatchPrefix')} ${activeAgent.name}${mTag}` : t('dispatchPrefix')}
          </span>
        </button>

        <div className="grid-2" style={{ gap: 6 }}>
          <button
            id="btn-copy-pack"
            type="button"
            className="btn"
            onClick={() => void handleCopyPack()}
          >
            <span id="copy-ic-slot">
              {copiedPack ? <CheckIcon className="ic ic-sm ic-check ok-text" /> : <CopyIcon />}
            </span>
            <span id="copy-label">{copiedPack ? t('copied') : t('copyPack')}</span>
          </button>
          <button
            id="btn-cancel-job"
            type="button"
            className={`btn btn-danger ${runningJob ? '' : 'hidden'}`.trim()}
            data-jid={runningJob?.id || ''}
            onClick={() => {
              if (!runningJob) return;
              void StudioAPI.cancelJob(runningJob.id).catch((err) =>
                showToast(err instanceof Error ? err.message : String(err), true),
              );
            }}
          >
            {t('cancelJob')}
          </button>
        </div>
      </div>
    </div>
  );
}

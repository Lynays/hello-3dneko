import { useI18n } from '../../i18n/useI18n';
import { useServerStore } from '../../stores/serverStore';
import { useUiStore } from '../../stores/uiStore';
import { StudioAPI } from '../../transport/studioApi';
import type { StudioJob } from '../../types/studio';

function statusBadge(st: string): string {
  if (st === 'completed' || st === 'delivered' || st === 'ok') return 'badge-ok';
  if (
    st === 'running' ||
    st === 'queued' ||
    st === 'queued_mcp' ||
    st === 'interrupted_recoverable' ||
    st === 'blocked'
  ) {
    return 'badge-warn';
  }
  if (st === 'failed' || st === 'error' || st === 'cancelled' || st === 'interrupted') {
    return 'badge-err';
  }
  return '';
}

function computePercent(job: StudioJob): number {
  const p = job.progress;
  if (p && typeof p.percent === 'number' && Number.isFinite(p.percent)) {
    return Math.max(0, Math.min(100, Math.round(p.percent)));
  }
  if (
    p &&
    typeof p.max_iters === 'number' &&
    p.max_iters > 0 &&
    typeof p.completed_iters === 'number'
  ) {
    return Math.max(5, Math.min(100, Math.round((p.completed_iters / p.max_iters) * 100)));
  }
  if (job.status === 'completed' || job.status === 'delivered') return 100;
  if (job.status === 'running') return 40;
  return 0;
}

export function MonitorStreamTab() {
  const { lang, t } = useI18n();
  const isEn = lang === 'en';
  const serverState = useServerStore((s) => s.serverState);
  const setServerState = useServerStore((s) => s.setServerState);

  const rightTab = useUiStore((s) => s.rightTab);
  const monitorFilter = useUiStore((s) => s.monitorFilter);
  const setMonitorFilter = useUiStore((s) => s.setMonitorFilter);
  const setBlenderInputPath = useUiStore((s) => s.setBlenderInputPath);
  const showToast = useUiStore((s) => s.showToast);

  const isVisible = rightTab === 'stream';
  const jobs = Array.isArray(serverState?.active_jobs) ? [...serverState.active_jobs].reverse() : [];
  const runningJob = jobs.find((j) => j.status === 'running') || null;
  const hold = Boolean(serverState?.mcp_dispatch_hold);
  const cb = (serverState?.circuit_breaker || {}) as {
    tripped?: boolean;
    consecutive_failures?: number;
    recent_calls?: number;
    max_calls_in_window?: number;
  };
  const tripped = Boolean(cb.tripped);
  const mcpItems = Array.isArray(serverState?.mcp_activity) ? serverState.mcp_activity : [];
  const logs = Array.isArray(serverState?.logs) ? serverState.logs : [];

  const showMcp = monitorFilter === 'all' || monitorFilter === 'mcp';
  const showLogs = monitorFilter !== 'mcp';

  const handleToggleHold = async () => {
    try {
      const res = await StudioAPI.setMcpHold(!hold);
      if (serverState) {
        setServerState({ ...serverState, mcp_dispatch_hold: Boolean(res.mcp_dispatch_hold) });
      }
      const fresh = await StudioAPI.getState();
      setServerState(fresh);
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    }
  };

  const handleResetBreaker = async () => {
    try {
      await StudioAPI.resetCircuitBreaker();
      const fresh = await StudioAPI.getState();
      setServerState(fresh);
      showToast(isEn ? 'Circuit breaker reset' : '已复位付费熔断器');
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    }
  };

  return (
    <div
      id="rpanel-stream"
      className={`panel-sec stack ${isVisible ? '' : 'hidden'}`.trim()}
      style={{ flex: 1, minHeight: 0, gap: 8 }}
    >
      <div className="frame-box">
        <div className="between" style={{ flexWrap: 'wrap', gap: 6 }}>
          <div className="row" style={{ gap: 6 }}>
            <span className="frame-tag frame-tag-accent">CTRL</span>
            <h3 id="t-stream-title" className="sec-title">
              {isEn ? 'Jobs & Live MCP Monitor' : '任务进度与 MCP 实时监控'}
            </h3>
          </div>
          <span
            id="running-job-pill"
            className={`badge ${runningJob ? '' : 'hidden'}`.trim()}
          >
            {runningJob ? runningJob.id : t('runningPill')}
          </span>
        </div>

        <div className="between" style={{ flexWrap: 'wrap', gap: 6 }}>
          <button
            id="btn-mcp-hold"
            type="button"
            className={`btn ${hold ? 'btn-danger' : ''}`.trim()}
            style={{ padding: '3px 8px', fontSize: 11 }}
            onClick={() => void handleToggleHold()}
          >
            {hold
              ? isEn
                ? 'MCP Hold: ON (Resume)'
                : 'MCP 派发已暂停（点击恢复）'
              : isEn
                ? 'MCP Hold: OFF'
                : 'MCP 派发：运行中'}
          </button>

          <div className="row" style={{ gap: 4 }}>
            <span
              id="cb-status-pill"
              className={`badge mono ${tripped ? 'badge-err' : 'badge-ok'}`.trim()}
              style={{ fontSize: 10 }}
            >
              {tripped
                ? isEn
                  ? `Breaker Tripped (${cb.consecutive_failures || 0})`
                  : `付费熔断中 (${cb.consecutive_failures || 0})`
                : isEn
                  ? `API Guard OK (${cb.recent_calls || 0}/${cb.max_calls_in_window || 10})`
                  : `付费护栏正常 (${cb.recent_calls || 0}/${cb.max_calls_in_window || 10})`}
            </span>
            <button
              id="btn-cb-reset"
              type="button"
              className={`btn ${tripped ? '' : 'hidden'}`.trim()}
              style={{ padding: '2px 6px', fontSize: 10 }}
              onClick={() => void handleResetBreaker()}
            >
              {t('cbReset')}
            </button>
          </div>
        </div>
      </div>

      <div className="frame-box">
        <div className="row" style={{ gap: 6 }}>
          <span className="frame-tag">JOBS</span>
          <span id="t-jobs-title" style={{ fontSize: 11, fontWeight: 600, color: 'var(--fg)' }}>
            {t('jobsTitle')}
          </span>
        </div>

        <div
          id="monitor-jobs-list"
          className="stack"
          style={{ gap: 6, maxHeight: 150, overflowY: 'auto' }}
        >
          {!jobs.length ? (
            <div
              style={{
                fontSize: 12,
                color: 'var(--fg-secondary)',
                padding: 10,
                border: '1px dashed var(--border)',
                borderRadius: 8,
              }}
            >
              {isEn
                ? 'No active or recent jobs yet.'
                : '暂无进行中或历史任务，触发三视图、AI 3D 建模、Blender 或 MCP 任务后会实时显示在这里。'}
            </div>
          ) : (
            jobs.slice(0, 8).map((job) => {
              const pct = computePercent(job);
              const phase = job.progress?.detail || job.progress?.phase || job.status;
              const canCancel = job.status === 'running';
              const canResume = job.status === 'interrupted_recoverable' && Boolean(job.external_id);
              const jobResult = (job.result || {}) as { primary_asset?: string };
              const outAsset = job.output_asset || jobResult.primary_asset || '';

              return (
                <div key={job.id} className="ticket-item" style={{ gap: 5 }}>
                  <div className="between" style={{ gap: 6 }}>
                    <div className="row" style={{ gap: 5, minWidth: 0, flexWrap: 'wrap' }}>
                      <span className="mono" style={{ fontSize: 11, fontWeight: 700 }}>
                        {job.id}
                      </span>
                      <span className="badge" style={{ fontSize: 10, padding: '1px 5px' }}>
                        {job.provider || job.kind}
                      </span>
                      <span className="badge" style={{ fontSize: 10, padding: '1px 5px' }}>
                        {job.source || 'ui'}
                      </span>
                    </div>
                    <span
                      className={`badge ${statusBadge(job.status)}`.trim()}
                      style={{ fontSize: 10, padding: '1px 6px' }}
                    >
                      {job.status}
                    </span>
                  </div>

                  <div style={{ height: 5, background: 'var(--border)', borderRadius: 999, overflow: 'hidden' }}>
                    <div
                      style={{
                        width: `${pct}%`,
                        height: '100%',
                        background: 'var(--primary)',
                        transition: 'width 0.25s ease',
                      }}
                    />
                  </div>

                  <div className="between" style={{ fontSize: 11, color: 'var(--fg-secondary)' }}>
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {String(phase)}
                    </span>
                    <span className="mono">{pct}%</span>
                  </div>

                  {job.external_id && (
                    <div className="mono muted-text" style={{ fontSize: 10 }}>
                      {`ID: ${job.external_id}`}
                    </div>
                  )}
                  {job.error && (
                    <div style={{ fontSize: 11, color: 'var(--error)', wordBreak: 'break-word' }}>
                      {job.error}
                    </div>
                  )}

                  <div className="row" style={{ justifyContent: 'flex-end', gap: 5 }}>
                    {canCancel && (
                      <button
                        type="button"
                        data-mcancel={job.id}
                        className="btn btn-danger"
                        style={{ padding: '2px 7px', fontSize: 11 }}
                        onClick={() => {
                          void StudioAPI.cancelJob(job.id).catch((err) =>
                            showToast(err instanceof Error ? err.message : String(err), true),
                          );
                        }}
                      >
                        {isEn ? 'Cancel' : '中止'}
                      </button>
                    )}
                    {canResume && (
                      <button
                        type="button"
                        data-mresume={job.id}
                        className="btn btn-primary"
                        style={{ padding: '2px 7px', fontSize: 11 }}
                        onClick={() => {
                          void StudioAPI.resumeModelingJob(job.id)
                            .then(() => showToast(isEn ? 'Resumed polling' : '已恢复轮询'))
                            .catch((err) =>
                              showToast(err instanceof Error ? err.message : String(err), true),
                            );
                        }}
                      >
                        {isEn ? 'Resume Poll' : '恢复拉取'}
                      </button>
                    )}
                    {outAsset && (
                      <button
                        type="button"
                        data-mbind={outAsset}
                        data-mstage={job.stage_id || ''}
                        className="btn"
                        style={{ padding: '2px 7px', fontSize: 11 }}
                        onClick={() => {
                          setBlenderInputPath(outAsset);
                          showToast(
                            isEn ? 'Asset path loaded into stage input' : '产物路径已填入舞台模型输入框',
                          );
                        }}
                      >
                        {isEn ? 'Load Asset' : '载入舞台'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      <div className="frame-box" style={{ flex: 1, minHeight: 0 }}>
        <div className="between" style={{ gap: 4 }}>
          <span className="frame-tag">STREAM</span>
          <div className="row" style={{ gap: 4 }}>
            <button
              type="button"
              data-mflt="all"
              id="t-mflt-all"
              className={`btn ${monitorFilter === 'all' ? 'btn-active' : ''}`.trim()}
              style={{ padding: '2px 7px', fontSize: 11 }}
              onClick={() => setMonitorFilter('all')}
            >
              {t('mfltAll')}
            </button>
            <button
              type="button"
              data-mflt="mcp"
              id="t-mflt-mcp"
              className={`btn ${monitorFilter === 'mcp' ? 'btn-active' : ''}`.trim()}
              style={{ padding: '2px 7px', fontSize: 11 }}
              onClick={() => setMonitorFilter('mcp')}
            >
              {t('mfltMcp')}
            </button>
            <button
              type="button"
              data-mflt="logs"
              id="t-mflt-logs"
              className={`btn ${monitorFilter === 'logs' ? 'btn-active' : ''}`.trim()}
              style={{ padding: '2px 7px', fontSize: 11 }}
              onClick={() => setMonitorFilter('logs')}
            >
              {t('mfltLogs')}
            </button>
          </div>
        </div>

        <div
          id="monitor-mcp-list"
          className={`stack mono ${showMcp ? '' : 'hidden'}`.trim()}
          style={{ gap: 5, maxHeight: 150, flexShrink: 0, overflowY: 'auto' }}
        >
          {!mcpItems.length ? (
            <div
              style={{
                fontSize: 11,
                color: 'var(--fg-secondary)',
                padding: 8,
                border: '1px dashed var(--border)',
                borderRadius: 8,
              }}
            >
              {isEn ? 'No MCP tool calls recorded yet.' : '暂无外部 MCP 工具调用记录。'}
            </div>
          ) : (
            mcpItems.slice(0, 20).map((ev, idx) => (
              <div key={ev.call_id || `${ev.tool_name}_${idx}`} className="log-item">
                <div className="between" style={{ marginBottom: 2, gap: 6 }}>
                  <span className="mono" style={{ fontWeight: 600, color: 'var(--primary)' }}>
                    {`MCP · ${ev.tool_name}`}
                  </span>
                  <div className="row" style={{ gap: 4 }}>
                    <span
                      className={`badge ${statusBadge(ev.status)}`.trim()}
                      style={{ fontSize: 10, padding: '0 5px' }}
                    >
                      {ev.status}
                    </span>
                    <span className="muted-text mono" style={{ fontSize: 10 }}>
                      {`${ev.duration_ms}ms · ${ev.ts}`}
                    </span>
                  </div>
                </div>
                {ev.linked_job_id && (
                  <div className="mono" style={{ fontSize: 10, color: 'var(--fg-secondary)' }}>
                    {`Job: ${ev.linked_job_id}`}
                  </div>
                )}
                <div style={{ fontSize: 11, color: 'var(--fg-secondary)', wordBreak: 'break-word' }}>
                  {ev.result_summary || ev.args_summary || ''}
                </div>
              </div>
            ))
          )}
        </div>

        <div
          id="stream-list"
          className={`stack mono ${showLogs ? '' : 'hidden'}`.trim()}
          style={{ gap: 6, flex: '1 1 0', minHeight: 240, overflowY: 'auto' }}
        >
          {logs.map((row, idx) => (
            <div key={`${row.ts}_${row.tag}_${idx}`} className="log-item">
              <div className="between muted-text" style={{ marginBottom: 2 }}>
                <span>{`[${row.tag}]`}</span>
                <span>{row.ts}</span>
              </div>
              <div style={{ color: 'var(--fg)' }}>{row.msg}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

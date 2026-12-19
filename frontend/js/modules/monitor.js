/* Hello 3DNeko Studio — Unified Job & MCP Live Monitor Module */

import { StudioAPI } from '../core/api.js';
import { translate } from '../core/i18n.js';
import { $, StudioApp, escHtml, onRender, onSSE, toast, ui } from '../core/store.js';

const state = {
  filter: 'all', // all | mcp | logs
  submitting: false,
  accepted: null,
  feedback: '',
  draftStage: null,
  cancelling: new Set(),
};

const actionKeys = { triage: 'pipelineTriage', retopo: 'pipelineRetopo', 'uv-bake': 'pipelineUvBake' };
const localBlenderKinds = new Set(['blender_preview', 'retopo', 'triage']);
const isPipeline = (job) => job.source === 'pipeline_action';
const pipelineRunning = (S) => Boolean(
  state.accepted || S?.active_jobs?.some((j) => (isPipeline(j) || localBlenderKinds.has(j.kind)) && j.status === 'running'),
);
const tr = (key) => translate(ui.lang, key);
const pipelineKey = (name) => 'pipeline' + name[0].toUpperCase() + name.slice(1);

function renderPipelineControls(S) {
  const asset = S.stages?.[S.active_stage]?.asset_path || '';
  if (state.draftStage && S.active_stage !== state.draftStage) {
    $('pipeline-uv-form').classList.add('hidden');
    state.draftStage = null;
  }
  const disabled = state.submitting || pipelineRunning(S);
  document.querySelectorAll('[data-pipeline-text]').forEach((el) => { el.textContent = tr(el.dataset.pipelineText); });
  document.querySelectorAll('[data-pipeline-action]').forEach((b) => { b.disabled = disabled || !asset; });
  $('pipeline-uv-form').querySelector('button').disabled = disabled || !asset;
  $('pipeline-asset').textContent = asset ? `${tr('pipelineAsset')}: ${asset}` : tr('pipelineAssetRequired');
  $('pipeline-feedback').textContent = state.feedback ? tr(state.feedback) : '';
}

async function submitPipeline(payload) {
  const S = ui.serverState;
  if (!S || state.submitting || pipelineRunning(S)) return;
  state.submitting = true;
  state.feedback = '';
  renderMonitor(S);
  try {
    const { job } = await StudioAPI.startPipelineAction({ stage_id: S.active_stage, ...payload });
    // A fast terminal SSE update can arrive before the POST response.
    if (job.status === 'running' && !ui.serverState?.active_jobs?.some((j) => j.id === job.id)) state.accepted = job;
    $('pipeline-uv-form').classList.add('hidden');
    state.draftStage = null;
  } catch (err) {
    state.feedback = err.message;
  } finally {
    state.submitting = false;
    renderMonitor(ui.serverState);
    if (state.accepted) {
      // Reconcile if the SSE connection missed the start/finish events.
      try {
        const snapshot = await StudioAPI.getState();
        const confirmed = snapshot.active_jobs?.find((j) => j.id === state.accepted?.id);
        const jobs = ui.serverState?.active_jobs;
        if (confirmed && Array.isArray(jobs) && !jobs.some((j) => j.id === confirmed.id)) jobs.push(confirmed);
        if (snapshot.active_jobs) state.accepted = null;
        renderMonitor(ui.serverState);
      } catch { /* The SSE reconnect snapshot will reconcile the job. */ }
    }
  }
}

function pipelineJobDetails(job, expanded) {
  const phase = job.progress?.phase || job.status;
  const files = [job.result?.report_path, ...Object.values(job.result?.artifacts || {})].filter(Boolean);
  const metrics = Object.entries(job.result?.metrics || {}).map(([name, value]) =>
    `<div>${escHtml(tr(pipelineKey(name)))}: ${escHtml(value == null ? tr('pipelineMetricUnknown') : value)}</div>`).join('');
  return `${job.status === 'running' ? `<progress class='pipeline-progress' aria-label='${escHtml(tr(pipelineKey(phase)))}'></progress>` : ''}
    ${job.work_dir ? `<div class='pipeline-path mono muted-text'>${escHtml(tr('pipelineOutput'))}: ${escHtml(job.work_dir)}</div>` : ''}
    ${metrics ? `<div class='muted-text'>${metrics}</div>` : ''}
    ${files.length ? `<details class="pipeline-path" data-job-files="${escHtml(job.id)}" ${expanded ? 'open' : ''}><summary>${escHtml(tr('pipelineFiles'))}</summary>
      ${files.map((path) => `<div class="mono">${escHtml(path)}</div>`).join('')}</details>` : ''}
    ${[job.error_key, job.history_error_key].filter(Boolean).map((key) => `<div class='muted-text'>${escHtml(tr(key))}</div>`).join('')}`;
}

function statusBadge(st) {
  if (['completed', 'delivered', 'ok'].includes(st)) return 'badge-ok';
  if (['running', 'queued', 'queued_mcp', 'interrupted_recoverable', 'blocked'].includes(st)) return 'badge-warn';
  if (['failed', 'error', 'cancelled', 'interrupted'].includes(st)) return 'badge-err';
  return '';
}

function computePercent(job) {
  const p = job.progress || {};
  if (typeof p.percent === 'number' && Number.isFinite(p.percent)) {
    return Math.max(0, Math.min(100, Math.round(p.percent)));
  }
  if (typeof p.max_iters === 'number' && p.max_iters > 0 && typeof p.completed_iters === 'number') {
    return Math.max(5, Math.min(100, Math.round((p.completed_iters / p.max_iters) * 100)));
  }
  if (['completed', 'delivered'].includes(job.status)) return 100;
  if (job.status === 'running') return 40;
  return 0;
}

function renderMonitor(S) {
  if (!S) return;
  const isEn = ui.lang === 'en';
  const jobs = Array.isArray(S.active_jobs) ? [...S.active_jobs].reverse() : [];
  if (state.accepted && jobs.some((j) => j.id === state.accepted.id)) state.accepted = null;
  if (state.accepted) jobs.unshift(state.accepted);
  renderPipelineControls(S);
  const runningCount = jobs.filter((j) => j.status === 'running').length;
  const hold = Boolean(S.mcp_dispatch_hold);
  const cb = S.circuit_breaker || {};

  // Topbar monitor button badge
  const topBtn = $('btn-open-monitor');
  if (topBtn) {
    const label = isEn ? 'Monitor' : '任务监控';
    const suffix = hold
      ? (isEn ? ' · HOLD' : ' · 已暂停')
      : (runningCount > 0 ? ` (${runningCount})` : '');
    topBtn.textContent = label + suffix;
    topBtn.classList.toggle('btn-active', runningCount > 0 || hold);
  }

  // Hold toggle & circuit breaker bar
  const holdBtn = $('btn-mcp-hold');
  if (holdBtn) {
    holdBtn.textContent = hold
      ? (isEn ? 'MCP Hold: ON (Resume)' : 'MCP 派发已暂停（点击恢复）')
      : (isEn ? 'MCP Hold: OFF' : 'MCP 派发：运行中');
    holdBtn.className = `btn ${hold ? 'btn-danger' : ''}`;
  }

  const cbPill = $('cb-status-pill');
  const cbResetBtn = $('btn-cb-reset');
  if (cbPill) {
    const tripped = Boolean(cb.tripped);
    cbPill.textContent = tripped
      ? (isEn ? `Breaker Tripped (${cb.consecutive_failures || 0})` : `付费熔断中 (${cb.consecutive_failures || 0})`)
      : (isEn ? `API Guard OK (${cb.recent_calls || 0}/${cb.max_calls_in_window || 10})` : `付费护栏正常 (${cb.recent_calls || 0}/${cb.max_calls_in_window || 10})`);
    cbPill.className = `badge mono ${tripped ? 'badge-err' : 'badge-ok'}`;
    if (cbResetBtn) cbResetBtn.classList.toggle('hidden', !tripped);
  }

  // Job cards
  const jobsWrap = $('monitor-jobs-list');
  if (jobsWrap) {
    if (!jobs.length) {
      jobsWrap.innerHTML = `<div style="font-size:12px;color:var(--fg-secondary);padding:10px;border:1px dashed var(--border);border-radius:8px">${isEn ? 'No active or recent jobs yet.' : '暂无进行中或历史任务，触发三视图、AI 3D 建模、Blender 或 MCP 任务后会实时显示在这里。'}</div>`;
    } else {
      const visible = jobs.filter((j, i) => i < 8 || (isPipeline(j) && j.status === 'running'));
      const expanded = new Set(Array.from(jobsWrap.querySelectorAll('details[open][data-job-files]'), (el) => el.dataset.jobFiles));
      jobsWrap.innerHTML = visible.map((job) => {
        const pipeline = isPipeline(job);
        const pct = pipeline ? null : computePercent(job);
        const phase = (job.progress && (job.progress.detail || job.progress.phase)) || job.status;
        const canCancel = pipeline
          ? (job.status === 'running' && phase !== 'cancelling' && job.can_cancel !== false)
          : job.can_cancel === true;
        const canResume = job.status === 'interrupted_recoverable' && job.external_id;
        const outAsset = job.output_asset || (job.result && job.result.primary_asset) || '';
        return `
          <div class="ticket-item" style="gap:5px">
            <div class="between" style="gap:6px">
              <div class="row" style="gap:5px;min-width:0;flex-wrap:wrap">
                <span class="mono" style="font-size:11px;font-weight:700">${escHtml(job.id)}</span>
                <span class="badge" style="font-size:10px;padding:1px 5px">${escHtml(pipeline ? tr(actionKeys[job.kind]) : job.provider || job.kind)}</span>
                <span class="badge" style="font-size:10px;padding:1px 5px">${escHtml(job.source || 'ui')}</span>
              </div>
              <span class="badge ${statusBadge(job.status)}" style="font-size:10px;padding:1px 6px">${escHtml(pipeline ? tr(pipelineKey(phase)) : job.status)}</span>
            </div>
            ${pipeline ? pipelineJobDetails(job, expanded.has(job.id)) : `<div style="height:5px;background:var(--border);border-radius:999px;overflow:hidden">
              <div style="width:${pct}%;height:100%;background:var(--primary);transition:width 0.25s ease"></div>
            </div>
            <div class="between" style="font-size:11px;color:var(--fg-secondary)">
              <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escHtml(phase)}</span>
              <span class="mono">${pct}%</span>
            </div>`}
            ${job.external_id ? `<div class="mono muted-text" style="font-size:10px">ID: ${escHtml(job.external_id)}</div>` : ''}
            ${job.error ? `<div style="font-size:11px;color:var(--error);word-break:break-word">${escHtml(job.error)}</div>` : ''}
            <div class="row" style="justify-content:flex-end;gap:5px">
              ${canCancel ? `<button type="button" data-mcancel="${escHtml(job.id)}" class="btn btn-danger" style="padding:2px 7px;font-size:11px" ${state.cancelling.has(job.id) ? 'disabled' : ''}>${escHtml(tr('cancelJob'))}</button>` : ''}
              ${canResume ? `<button type="button" data-mresume="${escHtml(job.id)}" class="btn btn-primary" style="padding:2px 7px;font-size:11px">${isEn ? 'Resume Poll' : '恢复拉取'}</button>` : ''}
              ${outAsset ? `<button type="button" data-mbind="${escHtml(outAsset)}" data-mstage="${escHtml(job.stage_id || '')}" class="btn" style="padding:2px 7px;font-size:11px">${isEn ? 'Load Asset' : '载入舞台'}</button>` : ''}
              ${pipeline && job.work_dir ? `<button type='button' class='btn' data-pipeline-copy='${escHtml(job.work_dir)}'>${escHtml(tr('pipelineCopy'))}</button>` : ''}
            </div>
          </div>
        `;
      }).join('');

      jobsWrap.querySelectorAll('[data-mcancel]').forEach((b) => {
        b.addEventListener('click', async () => {
          const id = b.dataset.mcancel;
          if (state.cancelling.has(id)) return;
          state.cancelling.add(id);
          b.disabled = true;
          try {
            const response = await StudioAPI.cancelJob(id);
            // A 202 is an acknowledgement, not a terminal cancellation. Keep any newer SSE state.
            if (response.cancel_requested && response.job) {
              const current = ui.serverState?.active_jobs?.find((j) => j.id === id) || state.accepted;
              if (current?.id === id && current.status === 'running') current.progress = response.job.progress;
            } else if (response.cancelled === false) {
              toast(isEn ? 'This job can no longer be cancelled.' : '该任务已结束或无法中止', true);
            }
          }
          catch (e) { toast(tr(e.message), true); }
          finally { state.cancelling.delete(id); renderMonitor(ui.serverState); }
        });
      });
      jobsWrap.querySelectorAll('[data-pipeline-copy]').forEach((b) => b.addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(b.dataset.pipelineCopy); toast(tr('pipelineCopied')); }
        catch { toast(tr('pipelineCopyFailed'), true); }
      }));
      jobsWrap.querySelectorAll('[data-mresume]').forEach((b) => {
        b.addEventListener('click', () => StudioAPI.resumeModelingJob(b.dataset.mresume).then(() => toast(isEn ? 'Resumed polling' : '已恢复轮询')).catch((e) => toast(e.message, true)));
      });
      jobsWrap.querySelectorAll('[data-mbind]').forEach((b) => {
        b.addEventListener('click', () => {
          const input = $('bl-input-path');
          if (input) input.value = b.dataset.mbind || '';
          toast(isEn ? 'Asset path loaded into stage input' : '产物路径已填入舞台模型输入框');
        });
      });
    }
  }

  // MCP activity & SSE logs timeline
  const mcpItems = Array.isArray(S.mcp_activity) ? S.mcp_activity : [];

  document.querySelectorAll('[data-mflt]').forEach((b) => {
    b.classList.toggle('btn-active', b.dataset.mflt === state.filter);
  });

  const mcpWrap = $('monitor-mcp-list');
  if (mcpWrap) {
    const showMcp = state.filter === 'all' || state.filter === 'mcp';
    mcpWrap.classList.toggle('hidden', !showMcp);
    if (showMcp) {
      mcpWrap.innerHTML = mcpItems.length
        ? mcpItems.slice(0, 20).map((ev) => `
            <div class="log-item">
              <div class="between" style="margin-bottom:2px;gap:6px">
                <span class="mono" style="font-weight:600;color:var(--primary)">MCP · ${escHtml(ev.tool_name)}</span>
                <div class="row" style="gap:4px">
                  <span class="badge ${statusBadge(ev.status)}" style="font-size:10px;padding:0 5px">${escHtml(ev.status)}</span>
                  <span class="muted-text mono" style="font-size:10px">${ev.duration_ms}ms · ${escHtml(ev.ts)}</span>
                </div>
              </div>
              ${ev.linked_job_id ? `<div class="mono" style="font-size:10px;color:var(--fg-secondary)">Job: ${escHtml(ev.linked_job_id)}</div>` : ''}
              <div style="font-size:11px;color:var(--fg-secondary);word-break:break-word">${escHtml(ev.result_summary || ev.args_summary || '')}</div>
            </div>
          `).join('')
        : `<div style="font-size:11px;color:var(--fg-secondary);padding:8px;border:1px dashed var(--border);border-radius:8px">${isEn ? 'No MCP tool calls recorded yet.' : '暂无外部 MCP 工具调用记录。'}</div>`;
    }
  }

  const streamWrap = $('stream-list');
  if (streamWrap) {
    streamWrap.classList.toggle('hidden', state.filter === 'mcp');
  }
}

export function initMonitor() {
  document.querySelectorAll('[data-pipeline-action]').forEach((b) => b.addEventListener('click', () => {
    const action = b.dataset.pipelineAction;
    const S = ui.serverState;
    if (action !== 'uv-bake') { submitPipeline({ action }); return; }
    if (!S || pipelineRunning(S)) return;
    if (state.draftStage !== S.active_stage) {
      $('pipeline-low').value = S.stages[S.active_stage].asset_path || '';
      $('pipeline-high').value = '';
    }
    state.draftStage = S.active_stage;
    $('pipeline-uv-form').classList.remove('hidden');
    $('pipeline-high').focus();
  }));
  $('pipeline-uv-form').addEventListener('submit', (ev) => {
    ev.preventDefault();
    if (state.draftStage !== ui.serverState?.active_stage) return;
    const high_path = $('pipeline-high').value.trim();
    const low_path = $('pipeline-low').value.trim();
    if (!high_path || !low_path) {
      state.feedback = !high_path ? 'pipelineHighRequired' : 'pipelineLowRequired';
      renderMonitor(ui.serverState);
      return;
    }
    submitPipeline({ action: 'uv-bake', high_path, low_path });
  });

  $('btn-open-monitor')?.addEventListener('click', () => StudioApp.switchRightTab('stream'));

  $('btn-mcp-hold')?.addEventListener('click', async () => {
    const cur = Boolean(ui.serverState?.mcp_dispatch_hold);
    try { await StudioAPI.setMcpHold(!cur); } catch (e) { toast(e.message, true); }
  });

  $('btn-cb-reset')?.addEventListener('click', async () => {
    try {
      await StudioAPI.resetCircuitBreaker();
      toast(ui.lang === 'en' ? 'Circuit breaker reset' : '已复位付费熔断器');
    } catch (e) { toast(e.message, true); }
  });

  document.querySelectorAll('[data-mflt]').forEach((b) => {
    b.addEventListener('click', () => {
      state.filter = b.dataset.mflt || 'all';
      renderMonitor(ui.serverState);
    });
  });

  onSSE('mcp_activity', (ev) => {
    const S = ui.serverState;
    if (!S || !ev) return;
    if (!Array.isArray(S.mcp_activity)) S.mcp_activity = [];
    S.mcp_activity.unshift(ev);
    S.mcp_activity = S.mcp_activity.slice(0, 50);
    renderMonitor(S);
  });

  onSSE('job', (job) => {
    const S = ui.serverState;
    if (!S || !job) return;
    if (!Array.isArray(S.active_jobs)) S.active_jobs = [];
    const idx = S.active_jobs.findIndex((j) => j.id === job.id);
    if (idx >= 0) S.active_jobs[idx] = job;
    else S.active_jobs.push(job);
    S.active_jobs = S.active_jobs.slice(-16);
    renderMonitor(S);
  });

  onRender((S) => renderMonitor(S));
}

import { useI18n } from '../../i18n/useI18n';
import { selectActiveAgent, useServerStore } from '../../stores/serverStore';
import { useUiStore } from '../../stores/uiStore';
import { fireTactileFeedback } from '../../utils/tactileFeedback';
import { effortLabel } from '../shared/ModelPicker';

interface MurmurItem {
  ts: string;
  tag: string;
  msg: string;
  fresh: boolean;
}

export function AgentMurmurDock() {
  const { lang } = useI18n();
  const isEn = lang === 'en';
  const serverState = useServerStore((s) => s.serverState);
  const murmurMode = useUiStore((s) => s.murmurMode);
  const setMurmurMode = useUiStore((s) => s.setMurmurMode);
  const setRightTab = useUiStore((s) => s.setRightTab);

  const ag = selectActiveAgent(serverState);
  const activeModel = (ag && serverState?.active_models?.[ag.id]) || 'default';
  const activeEffort = (ag && serverState?.active_efforts?.[ag.id]) || '';
  const isInfinite = activeEffort === 'infinite';

  const jobs = Array.isArray(serverState?.active_jobs) ? serverState.active_jobs : [];
  const runningJob = jobs.find((j) => j.status === 'running' || j.status === 'queued') || null;
  const isBusy = Boolean(runningJob);

  const pct = runningJob?.progress?.percent;
  const pctTxt = typeof pct === 'number' && Number.isFinite(pct) ? ` ${pct}%` : '';
  const stateText = isBusy
    ? isInfinite
      ? isEn
        ? `∞ Thinking${pctTxt}...`
        : `∞ 无限思考中${pctTxt}...`
      : isEn
        ? `Thinking${pctTxt}...`
        : `叽里咕噜中${pctTxt}...`
    : isEn
      ? 'Idle · Ready'
      : '待命中 · 实时监听';

  const items: MurmurItem[] = [];
  if (runningJob && Array.isArray(runningJob.log_tail)) {
    for (let i = runningJob.log_tail.length - 1; i >= 0; i -= 1) {
      const line = String(runningJob.log_tail[i] || '').trim();
      if (line) items.push({ ts: 'LIVE', tag: 'THINK', msg: line, fresh: true });
    }
  }
  const mcpActivity = Array.isArray(serverState?.mcp_activity) ? serverState.mcp_activity : [];
  for (const ev of mcpActivity.slice(0, 4)) {
    const summary = ev.result_summary || ev.args_summary || ev.tool_name || 'MCP activity';
    items.push({ ts: ev.ts || '--:--', tag: 'MCP', msg: `${ev.tool_name}: ${summary}`, fresh: true });
  }
  const logs = Array.isArray(serverState?.logs) ? serverState.logs : [];
  for (const row of logs.slice(0, 18)) {
    if (!row?.msg) continue;
    items.push({ ts: row.ts || '--:--', tag: row.tag || 'LOG', msg: row.msg, fresh: false });
  }

  const limit = murmurMode === 'expanded' ? 18 : 5;
  const shown = items.slice(0, limit);
  const first = shown[0];
  const inlinePreview = first
    ? `[${first.tag}] ${first.msg}`
    : isEn
      ? 'Waiting for model output or MCP tool calls...'
      : '等待模型推理、握手或 MCP 工具调用...';

  return (
    <div
      id="agent-murmur-dock"
      className={`st-murmur-dock ${murmurMode === 'expanded' ? 'is-expanded' : ''} ${murmurMode === 'minimized' ? 'is-minimized' : ''}`.trim()}
      aria-live="polite"
    >
      <div className="st-murmur-head">
        <div className="st-murmur-head-l">
          <span
            id="murmur-pulse"
            className={`st-murmur-dot ${isBusy ? 'is-busy' : ''} ${isInfinite ? 'is-infinite' : ''}`.trim()}
          />
          <span id="murmur-title" className="st-murmur-title">
            {isEn ? 'Agent Thought Stream' : '模型思考流'}
          </span>
          <span id="murmur-agent-tag" className={`st-murmur-chip mono ${isInfinite ? 'is-infinite' : ''}`.trim()}>
            {`${ag ? ag.name : 'Agent'} · ${activeModel} · ${effortLabel(activeEffort, lang)}`}
          </span>
          <span
            id="murmur-latest-inline"
            className={`st-murmur-inline-preview mono ${murmurMode === 'minimized' ? '' : 'hidden'}`.trim()}
          >
            {inlinePreview}
          </span>
        </div>
        <div className="st-murmur-actions">
          <span
            id="murmur-state-pill"
            className={`st-murmur-state mono ${isBusy ? 'is-busy' : ''} ${isBusy && isInfinite ? 'is-infinite' : ''}`.trim()}
          >
            {stateText}
          </span>
          <button
            id="btn-murmur-expand"
            type="button"
            className="st-murmur-btn"
            title={isEn ? 'Expand / Normal height' : '展开/标准高度'}
            onClick={(e) => {
              fireTactileFeedback(e.currentTarget, 'key');
              setMurmurMode(murmurMode === 'expanded' ? 'compact' : 'expanded');
            }}
          >
            {murmurMode === 'expanded' ? (isEn ? 'Normal' : '还原') : isEn ? 'Expand' : '展开'}
          </button>
          <button
            id="btn-murmur-min"
            type="button"
            className="st-murmur-btn"
            title={isEn ? 'Fold to single line' : '收成单行'}
            onClick={(e) => {
              fireTactileFeedback(e.currentTarget, 'key');
              setMurmurMode(murmurMode === 'minimized' ? 'compact' : 'minimized');
            }}
          >
            {murmurMode === 'minimized' ? (isEn ? 'Show' : '打开') : isEn ? 'Fold' : '收起'}
          </button>
          <button
            id="btn-murmur-stream"
            type="button"
            className="st-murmur-btn"
            title={isEn ? 'Switch to full live stream tab' : '切换到右侧完整实时流'}
            onClick={() => setRightTab('stream')}
          >
            {isEn ? 'All Stream →' : '全部流 →'}
          </button>
        </div>
      </div>

      <div id="murmur-feed" className="st-murmur-feed mono">
        {shown.length === 0 ? (
          <div className="st-murmur-empty">
            {isEn
              ? 'Quiet for now — switch models, test handshake, or dispatch a stage to watch live model thoughts & CLI output stream here.'
              : '安静待命中 — 切换模型、发「你好」握手或派发任务后，模型的实时思考与 CLI 输出会在这里滚起来。'}
          </div>
        ) : (
          shown.map((it, i) => (
            <div
              key={`${it.ts}-${it.tag}-${i}`}
              className={`st-murmur-line ${i === 0 ? 'is-latest' : ''} ${it.fresh ? 'is-live' : ''}`.trim()}
            >
              <span className="st-murmur-ts">{it.ts}</span>
              <span className="st-murmur-tag">{it.tag}</span>
              <span className="st-murmur-msg">{it.msg}</span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

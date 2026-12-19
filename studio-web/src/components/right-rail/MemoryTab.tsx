import { useEffect, useState } from 'react';
import { useI18n } from '../../i18n/useI18n';
import { selectActiveStage, useServerStore } from '../../stores/serverStore';
import { useUiStore } from '../../stores/uiStore';
import { api, StudioAPI } from '../../transport/studioApi';
import {
  importMemoryGlb, memoryRequest, type Draft, type Head, type Layer,
  type MemoryState, type MemoryView, type Revision, type Scope,
} from '../../transport/memory';

const layers: Layer[] = ['craft', 'rework', 'taste', 'desk'];
const scopes: Scope[] = ['unit', 'character', 'project', 'style', 'profile'];
const empty = (layer: Layer): Draft => ({ layer, scope: 'unit', feature: '', body: '' });
const branchName = (run: string) => run.split('.')[1] || 'main';

export function MemoryTab() {
  const server = useServerStore(s => s.serverState);
  const stage = selectActiveStage(server);
  // Remount on context changes so a delayed response cannot edit a different stage.
  const identity = JSON.stringify([server?.workflow_preset, server?.active_unit_id,
    stage?.id, stage?.title, stage?.asset_path, stage?.tickets, server?.modular_units?.map(u => u.name)]);
  return <MemoryPanel key={identity} sandbox={!!server?.memory_sandbox} />;
}

function MemoryPanel({ sandbox }: { sandbox: boolean }) {
  const en = useI18n().lang === 'en';
  const t = (zh: string, english: string) => en ? english : zh;
  const [view, setView] = useState<MemoryState>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [closed, setClosed] = useState(false);
  const [confirmOff, setConfirmOff] = useState(false);
  const toast = useUiStore(s => s.showToast);

  useEffect(() => {
    let active = true;
    memoryRequest<MemoryState>('view')
      .then(data => { if (active) setView(data); })
      .catch(e => { if (active) setError(String(e)); });
    return () => { active = false; };
  }, [reload]);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError('');
    try { await fn(); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }

  function refresh() {
    setView(undefined);
    setError('');
    setReload(x => x + 1);
  }

  async function apply(op: string, data: object = {}) {
    const next = await memoryRequest(op, { version: view?.enabled ? view.version : '', ...data });
    setView(next);
    if (op === 'study') useUiStore.getState().setCenterMode('viewport3d');
    if (['study', 'create_ticket', 'hold'].includes(op)) {
      useServerStore.getState().setServerState(await StudioAPI.getState());
    }
  }

  if (closed) return <p>{t('沙盒已关闭，可以关闭此页面。', 'Sandbox stopped. You can close this page.')}</p>;
  return <section className="panel-sec memory" aria-busy={busy}>
    <fieldset disabled={busy}>
      <div className="mem-row">
        <strong>{sandbox ? t('记忆沙盒', 'Memory sandbox') : t('创作记忆', 'Creative memory')}</strong>
        <span className="mem-grow" />
        <button onClick={refresh}>{t('刷新', 'Refresh')}</button>
        {view?.enabled && <button onClick={() => run(() => apply('hold', { value: !view.stopped }))}>
          {view.stopped ? t('恢复', 'Resume') : t('暂停', 'Pause')}</button>}
      </div>
      {error && <p role="alert">{error}</p>}
      {!view && !error && <p>{t('读取本地记忆…', 'Reading local memory…')}</p>}
      {view && !view.enabled && <>
        <p>{t('按部件记录工艺、返工经验和审美偏好，也可以保存进度，在下次打开时续接。',
          'Keep techniques, revisions, preferences and checkpoints for each part.')}</p>
        <p>{t('仅在本工作区保存。启用后，已采纳的记录会加入派给 Agent 的任务包，也可由本机 MCP 客户端查询。请勿填写密钥。',
          'Stored in this workspace. Approved records are included in agent task packs and accessible to local MCP clients. Keep secrets out.')}</p>
        <button className="mem-primary" onClick={() => run(() => apply('enable'))}>
          {t('启用工作区记忆', 'Enable workspace memory')}</button>
      </>}
      {view?.enabled && <>
        {view.stopped && <p role="status">{t('记忆写入与新派单已暂停。', 'Memory writes and new task packs are paused.')}</p>}
        <MemoryEditor key={view.version} v={view} apply={apply} run={run} en={en} />
        <div className="mem-row mem-tools">
          <label className="mem-file">{t('导入 GLB', 'Import GLB')}
            <input type="file" accept=".glb" disabled={view.stopped} onChange={e => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void run(async () => {
                if (file.size > 64 * 1024 * 1024) throw Error('GLB ≤ 64 MiB');
                setView(await importMemoryGlb(file));
                useUiStore.getState().setCenterMode('viewport3d');
                useServerStore.getState().setServerState(await StudioAPI.getState());
              });
            }} />
          </label>
          <button onClick={() => run(async () => {
            const result = await memoryRequest<{ backup: string }>('backup');
            toast(t('已备份至 ', 'Saved to ') + 'backups/' + result.backup);
          })}>{t('本机备份', 'Backup')}</button>
          {!sandbox && <button onClick={() => {
            if (!confirmOff) return setConfirmOff(true);
            void run(async () => {
              setView(await memoryRequest<MemoryState>('disable'));
              setConfirmOff(false);
            });
          }}>{confirmOff ? t('确认停用并保留数据', 'Confirm and keep data') : t('停用', 'Disable')}</button>}
          {confirmOff && <button onClick={() => setConfirmOff(false)}>{t('取消', 'Cancel')}</button>}
          {sandbox && <button onClick={() => run(async () => {
            await api('/local/quit', { method: 'POST', body: '{}' });
            setClosed(true);
          })}>{t('关闭沙盒', 'Stop sandbox')}</button>}
        </div>
      </>}
    </fieldset>
  </section>;
}

interface EditorProps {
  v: MemoryView;
  apply: (op: string, data?: object) => Promise<void>;
  run: (fn: () => Promise<void>) => Promise<void>;
  en: boolean;
}

function MemoryEditor({ v, apply, run, en }: EditorProps) {
  const t = (zh: string, english: string) => en ? english : zh;
  const names = en ? ['Craft', 'Rework', 'Taste', 'Desk'] : ['工艺', '返工', '审美', '工作台'];
  const ranges = en ? ['Unit', 'Asset', 'Workspace', 'Style', 'Library'] :
    ['当前单元', '相同资产', '当前工作区', '相同风格', '本库同部件'];
  const [page, setPage] = useState(0);
  const [draft, setDraft] = useState<Draft>(empty('craft'));
  const [history, setHistory] = useState<{ head: Head; rows: Revision[] }>();
  const [search, setSearch] = useState('');
  const [issue, setIssue] = useState('');
  const [packet, setPacket] = useState('');
  useEffect(() => setPacket(''), [v]);
  const [part, setPart] = useState(v.ctx.part);
  const [style, setStyle] = useState(v.ctx.style);
  const records = v.heads.filter(row => row.layer === draft.layer &&
    (row.feature + ' ' + row.body).toLowerCase().includes(search.trim().toLowerCase()));
  const old = v.heads.find(row => row.layer === draft.layer &&
    row.feature === draft.feature.trim() && row.scope === draft.scope);

  function edit(next: Draft) {
    setDraft(next);
    setHistory(undefined);
    setPage(0);
    setSearch('');
  }

  function save() {
    void run(async () => {
      await apply('write', { ...draft, event: crypto.randomUUID(), expected: old?.seq });
      edit(empty(draft.layer));
    });
  }

  function changeView(action: 'side_first' | 'front_first') {
    const ui = useUiStore.getState();
    ui.setCenterMode('viewport3d');
    ui.setTargetOrbit(action === 'side_first' ? 90 : 0, 0);
    if (v.learning) void run(() => apply('learn', { action }));
  }

  return <>
    <details className="mem-context">
      <summary>{v.ctx.part} · {v.ctx.style}　{t('范围', 'Scope')}</summary>
      <small>{v.source.title}</small>
      <input aria-label={t('部件', 'Part')} value={part} maxLength={48} disabled={!!v.source.unit}
        onChange={e => setPart(e.target.value)} />
      <input aria-label={t('风格', 'Style')} value={style} maxLength={48} onChange={e => setStyle(e.target.value)} />
      <button disabled={v.stopped} onClick={() => run(() => apply('context', { part, style }))}>
        {t('应用范围', 'Apply scope')}</button>
    </details>
    <nav>{[t('记录', 'Notes'), t('待采纳', 'Inbox') + (v.inbox.length ? ' ' + v.inbox.length : ''),
      t('续接', 'Resume'), t('任务包', 'Pack')].map((name, i) =>
        <button key={i} aria-pressed={page === i} onClick={() => { setPage(i); setPacket(''); }}>{name}</button>)}</nav>
    {page === 0 && <>
      <nav>{layers.map((layer, i) => <button key={layer} aria-pressed={draft.layer === layer}
        onClick={() => edit(empty(layer))}>{names[i]}</button>)}</nav>
      {draft.layer === 'desk' && <div className="mem-row">
        <button onClick={() => changeView('front_first')}>{t('正视', 'Front')}</button>
        <button onClick={() => changeView('side_first')}>{t('侧视', 'Side')}</button>
        <label><input type="checkbox" checked={v.learning} disabled={v.stopped}
          onChange={() => run(() => apply('learn', { enabled: !v.learning }))} /> {t('学习视角', 'Learn views')}</label>
        {v.suggestion && <p>{t('建议优先', 'Suggested first')} {v.suggestion.candidate === 'side_first' ? t('侧视', 'Side') : t('正视', 'Front')}
          {' '}({v.suggestion.support}/{v.suggestion.total})</p>}
      </div>}
      <div className="mem-row">
        <input placeholder={t('主题', 'Topic')} disabled={!!draft.restored} value={draft.feature} maxLength={64}
          onChange={e => setDraft({ ...draft, feature: e.target.value })} />
        <select aria-label={t('作用域', 'Scope')} value={draft.scope} disabled={!!draft.proposal || !!draft.restored}
          onChange={e => setDraft({ ...draft, scope: e.target.value as Scope })}>
          {scopes.map((scope, i) => <option key={scope} value={scope}>{ranges[i]}</option>)}
        </select>
      </div>
      <textarea rows={3} maxLength={1000} placeholder={t('记录做法、依据或偏好…', 'Method, evidence or preference…')}
        value={draft.body} onChange={e => setDraft({ ...draft, body: e.target.value })} />
      <div className="mem-row">
        <button className="mem-primary" disabled={v.stopped || !draft.feature.trim() || !draft.body.trim()} onClick={save}>
          {old ? t('保存新版', 'Save revision') : t('保存记忆', 'Save memory')}</button>
        {draft.layer === 'craft' && !draft.proposal && <button onClick={() => edit({
          ...empty('craft'), scope: 'style', feature: '分叉起点', body: '78%',
        })}>{t('填入试做参数', 'Sample values')}</button>}
        <button onClick={() => edit(empty(draft.layer))}>{t('清空', 'Clear')}</button>
      </div>
      <input type="search" placeholder={t('搜索本层记录', 'Search this layer')} value={search}
        onChange={e => setSearch(e.target.value)} />
      {records.length === 0 && <small>{t('当前范围暂无匹配记录', 'No matching records in this scope')}</small>}
      {records.map(row => {
        const live = v.active.some(x => x.seq === row.seq);
        const ignored = v.excluded.includes(row.seq);
        const gone = row.kind === 'revoke';
        return <article key={row.seq}>
          <strong>{row.feature}</strong>
          <small className={live ? 'mem-live' : ''}>#{row.seq} · {ranges[scopes.indexOf(row.scope)]} · {
            gone ? t('已撤回', 'Revoked') : live ? t('生效', 'Active') : ignored ? t('已忽略', 'Ignored') : t('未采用', 'Inactive')}</small>
          <p>{row.body}</p>
          <div className="mem-row">
            {live && row.layer === 'craft' && row.feature === '分叉起点' && <button disabled={v.stopped}
              onClick={() => run(() => apply('study', { seq: row.seq }))}>{t('试做发束', 'Try tuft')}</button>}
            <button onClick={() => run(async () => setHistory(history?.head.seq === row.seq ? undefined :
              { head: row, rows: await memoryRequest<Revision[]>('history', { version: v.version, seq: row.seq }) }))}>
              {t('版本与依据', 'History')}</button>
            {!gone && <>
              <button onClick={() => edit(row)}>{t('编辑', 'Edit')}</button>
              <button onClick={() => run(() => apply('ignore', { seqs: ignored ?
                v.excluded.filter(x => x !== row.seq) : [...v.excluded, row.seq] }))}>
                {ignored ? t('取消忽略', 'Include') : t('忽略', 'Ignore')}</button>
              <button className="mem-danger" onClick={() => {
                if (window.confirm(t('撤回后将停止召回，仍保留历史。确定撤回？', 'Revoke this record and retain history?')))
                  void run(() => apply('revoke', { ...row, event: crypto.randomUUID(), expected: row.seq, body: '创作者撤回' }));
              }}>{t('撤回', 'Revoke')}</button>
            </>}
          </div>
          {history?.head.seq === row.seq && history.rows.map(h => <section key={h.seq}>
            <small>#{h.seq} · {new Date(h.recorded).toLocaleString()}</small>
            <p>{h.body}</p>
            <small>{h.proof.missing ? t('依据缺失', 'Evidence missing') :
              h.proof.ticket?.note || h.proof.proposal?.body || h.proof.asset?.slice(0, 12)}</small>
            {h.kind === 'put' && h.seq !== row.seq && !h.proof.missing &&
              <button onClick={() => edit({ ...row, body: h.body, restored: h.seq })}>{t('取回此版', 'Restore draft')}</button>}
          </section>)}
        </article>;
      })}
    </>}
    {page === 1 && <>
      <strong>{t('Agent 建议', 'Agent proposals')}</strong>
      {!v.inbox.length && <small>{t('暂无建议。刷新可获取最新提案。', 'No proposals. Refresh to check again.')}</small>}
      {v.inbox.map(item => <article key={item.id}>
        <strong>{item.feature}</strong>
        <small>{names[layers.indexOf(item.layer)]} · {ranges[scopes.indexOf(item.scope)]} · {item.context?.style}</small>
        <p>{item.body}</p>
        {item.version !== v.version && <p>{t('原场景已变化，请重新提案。', 'Context changed. Request a new proposal.')}</p>}
        <div className="mem-row">
          <button disabled={v.stopped || item.version !== v.version}
            onClick={() => edit({ layer: item.layer, scope: item.scope, feature: item.feature, body: item.body,
              proposal: item.id, ticket: item.ticket })}>{t('审阅', 'Review')}</button>
          <button onClick={() => run(() => apply('discard', { id: item.id }))}>{t('拒绝', 'Reject')}</button>
        </div>
      </article>)}
      <strong>{t('当前工单', 'Stage tickets')}</strong>
      <textarea rows={2} maxLength={900} value={issue} placeholder={t('返工意见', 'Rework note')}
        onChange={e => setIssue(e.target.value)} />
      <button disabled={v.stopped || !issue.trim()}
        onClick={() => run(() => apply('create_ticket', { body: issue }))}>{t('新建工单', 'Create ticket')}</button>
      {v.source.tickets.map(ticket => <article key={ticket.id}>
        <strong>{ticket.part}</strong><p>{ticket.note}</p>
        <button onClick={() => edit({ ...empty('rework'), ticket: ticket.id,
          feature: (ticket.part + ' · ' + ticket.id).slice(0, 64),
          body: [ticket.note, ticket.resolution].filter(Boolean).join(' / ').slice(0, 1000) })}>
          {t('整理为返工记忆', 'Draft rework record')}</button>
      </article>)}
    </>}
    {page === 2 && <Checkpoint key={v.run + '/' + v.tip} {...{ v, run, apply, en }} />}
    {page === 3 && <>
      <strong>{t('有效记忆', 'Active records')} · {v.active.length}</strong>
      {v.active.map(r => <div key={r.seq}><small>{names[layers.indexOf(r.layer)]} · {r.feature}</small><p>{r.body}</p></div>)}
      <button disabled={v.stopped} className="mem-primary" onClick={() => run(async () => {
        const result = await memoryRequest<{ payload: object }>('packet', { version: v.version });
        setPacket(JSON.stringify(result.payload, null, 2));
      })}>{t('生成任务包', 'Build task pack')}</button>
      {packet && !v.stopped && <>
        <textarea rows={10} readOnly value={packet} />
        <div className="mem-row">
          <button onClick={() => run(() => navigator.clipboard.writeText(packet))}>{t('复制', 'Copy')}</button>
          <button onClick={() => {
            const link = document.createElement('a');
            link.href = URL.createObjectURL(new Blob([packet], { type: 'application/json' }));
            link.download = 'neko-task.json';
            link.click();
            setTimeout(() => URL.revokeObjectURL(link.href), 1000);
          }}>{t('下载 JSON', 'Download JSON')}</button>
        </div>
      </>}
    </>}
  </>;
}

function Checkpoint({ v, en, run, apply }: EditorProps) {
  const t = (zh: string, english: string) => en ? english : zh;
  const state = v.resume?.state;
  const [goal, setGoal] = useState(state?.goal || '');
  const [cursor, setCursor] = useState(state?.cursor || '');
  const [next, setNext] = useState(state?.next || '');
  const holds: Record<string, string> = {
    user_stop: t('已暂停', 'Paused'),
    reconcile_effects: t('待核账', 'Reconcile actions'),
    damaged_tip: t('检查点损坏', 'Damaged checkpoint'),
    no_intact_checkpoint: t('没有可恢复的检查点，请重新保存进度', 'No intact checkpoint. Save a new one.'),
    context_changed: t('范围已变化', 'Scope changed'),
    memory_changed: t('记忆已变化，请复核', 'Memory changed. Review before continuing.'),
  };
  return <>
    <small>{t('当前分支', 'Branch')} · {branchName(v.run)} · #{v.resume?.checkpoint ?? '—'}</small>
    {v.branches.length > 1 && <select aria-label={t('分支', 'Branch')} value={v.run} disabled={v.stopped}
      onChange={e => run(() => apply('branch', { run: e.target.value }))}>
      {v.branches.map(b => <option key={b.run} value={b.run}>{branchName(b.run)} · #{b.tip}</option>)}
    </select>}
    {v.resume?.holds.map(h => <p role="status" key={h}>{holds[h] || h}</p>)}
    <textarea rows={2} maxLength={500} placeholder={t('目标', 'Goal')} value={goal} onChange={e => setGoal(e.target.value)} />
    <input maxLength={240} placeholder={t('做到哪里', 'Current progress')} value={cursor} onChange={e => setCursor(e.target.value)} />
    <input maxLength={240} placeholder={t('下一步', 'Next step')} value={next} onChange={e => setNext(e.target.value)} />
    <button disabled={v.stopped || !goal.trim() || !cursor.trim() || !next.trim()} className="mem-primary"
      onClick={() => run(() => apply('pin', { run: v.run, tip: v.tip, goal, cursor, next }))}>
      {t('保存续接点', 'Save checkpoint')}</button>
    <small>{t('分支共享记忆。续接仅恢复进度，模型保持不变。', 'Branches share memory. Resuming restores progress and leaves the model intact.')}</small>
    {v.points.map(point => <div className="mem-row" key={point.checkpoint}>
      <small>#{point.checkpoint} · {new Date(point.recorded).toLocaleString()}</small>
      <button disabled={v.stopped} onClick={() => run(() => apply('fork', { cp: point.checkpoint }))}>
        {t('分叉', 'Fork')}</button>
    </div>)}
  </>;
}

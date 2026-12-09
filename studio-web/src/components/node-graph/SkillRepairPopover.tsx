import { useEffect, useState } from 'react';
import { useI18n } from '../../i18n/useI18n';
import { desktopBridge } from '../../platform/desktopBridge';
import { useGraphStore } from '../../stores/graphStore';
import { selectActiveAgent, selectActiveStage, useServerStore } from '../../stores/serverStore';
import { useUiStore } from '../../stores/uiStore';
import { StudioAPI } from '../../transport/studioApi';
import type { SkillReadResponse } from '../../types/studio';

export function SkillRepairPopover() {
  const { lang } = useI18n();
  const isEn = lang === 'en';
  const serverState = useServerStore((s) => s.serverState);
  const activeStage = selectActiveStage(serverState);
  const activeAgent = selectActiveAgent(serverState);
  const setRightTab = useUiStore((s) => s.setRightTab);
  const showToast = useUiStore((s) => s.showToast);

  const openPopover = useGraphStore((s) => s.openPopover);
  const activeSkillRunId = useGraphStore((s) => s.activeSkillRunId);
  const closePopovers = useGraphStore((s) => s.closePopovers);

  const [assetInput, setAssetInput] = useState('');
  const [mode, setMode] = useState<'dry_run' | 'live'>('dry_run');
  const [noteInput, setNoteInput] = useState('');
  const [docData, setDocData] = useState<SkillReadResponse | null>(null);
  const [docText, setDocText] = useState('');
  const [loadingDoc, setLoadingDoc] = useState(false);

  const isOpen = openPopover === 'skill_run' && Boolean(activeSkillRunId);
  const catalog = Array.isArray(serverState?.skill_nodes) ? serverState.skill_nodes : [];
  const sk = activeSkillRunId ? catalog.find((c) => c.id === activeSkillRunId) || null : null;

  useEffect(() => {
    if (!isOpen || !activeSkillRunId) return;
    let alive = true;
    setAssetInput(activeStage?.asset_path || '');
    setNoteInput('');
    setDocData(null);
    setDocText(isEn ? 'Loading Skill Markdown...' : '正在读取仓库 Skill 手册原文...');
    setLoadingDoc(true);

    void StudioAPI.readSkill(activeSkillRunId)
      .then((res) => {
        if (!alive) return;
        setDocData(res);
        const merged = (res.documents || [])
          .filter((d) => d.exists && d.content)
          .map((d) => `=== ${d.rel_path || d.path} ===\n${d.content}`)
          .join('\n\n');
        setDocText(merged || (isEn ? 'No Skill content found.' : '未找到 Skill 文档内容'));
      })
      .catch((err) => {
        if (!alive) return;
        setDocText(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (alive) setLoadingDoc(false);
      });

    return () => {
      alive = false;
    };
    // Re-fetch when skill run popover opens or skill ID changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, activeSkillRunId]);

  const handleDispatch = async () => {
    if (!activeSkillRunId) return;
    try {
      const res = (await StudioAPI.dispatchSkillRepair({
        skill_id: activeSkillRunId,
        stage_id: activeStage?.id,
        asset_path: assetInput.trim(),
        instruction: noteInput.trim(),
        mode,
      })) as { skill?: { name_en?: string; name_zh?: string } };
      closePopovers();
      setRightTab('stream');
      const skName = res.skill ? (isEn ? res.skill.name_en : res.skill.name_zh) : activeSkillRunId;
      showToast(
        isEn
          ? `Dispatched [${skName || activeSkillRunId}] with SKILL.md (${mode})`
          : `已派发模型读 Skill 修复「${skName || activeSkillRunId}」(${mode === 'live' ? '实机执行' : '通道校验'})`,
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    }
  };

  const handleCopy = async () => {
    if (!activeSkillRunId) return;
    try {
      const data = docData || (await StudioAPI.readSkill(activeSkillRunId));
      const extra = noteInput.trim();
      const preview = data.repair_prompt_preview || '';
      const text = extra ? `${preview}\n\nAdditional Note:\n${extra}` : preview;
      const ok = await desktopBridge.copyText(text);
      showToast(
        ok
          ? isEn
            ? 'Copied Skill-guided repair prompt'
            : '已复制带完整 Skill 指南的修复任务包'
          : isEn
            ? 'Clipboard unavailable'
            : '剪贴板不可用',
        !ok,
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    }
  };

  return (
    <div
      id="ng-pop-skill-run"
      className={`ng-popover ng-popover-skill ${isOpen ? '' : 'hidden'}`.trim()}
      role="dialog"
      aria-label={isEn ? 'Read Skill and Dispatch Repair' : '读 Skill 并派发模型修复'}
    >
      <div className="ng-pop-head">
        <div className="row" style={{ gap: 6, minWidth: 0 }}>
          <span id="ng-sr-code" className="frame-tag frame-tag-accent mono">
            {sk?.code || 'SKILL'}
          </span>
          <span id="ng-sr-title" className="ng-pop-title">
            {sk ? (isEn ? sk.name_en : sk.name_zh) : activeSkillRunId || ''}
          </span>
        </div>
        <button
          id="btn-ng-pop-sr-close"
          type="button"
          className="ng-pop-x"
          title={isEn ? 'Close' : '关闭'}
          onClick={closePopovers}
        >
          ✕
        </button>
      </div>

      <div id="ng-sr-files" className="row" style={{ gap: 5, flexWrap: 'wrap' }}>
        {(docData?.documents || []).map((d) => (
          <span key={d.path || d.short_name} className="ng-skill-pill">
            {d.rel_path || d.short_name}
            {d.exists ? ' ✓' : ' !'}
          </span>
        ))}
      </div>

      <div id="ng-sr-gate" className="ng-sr-gate">
        {sk ? `${isEn ? 'Gate: ' : '验收门禁：'}${isEn ? sk.gates_en : sk.gates_zh}` : ''}
      </div>

      <div className="ng-pop-grid">
        <label className="ng-field" style={{ flex: 2 }}>
          <span id="t-ng-sr-asset">
            {isEn ? 'Target Asset Path (blank = active stage asset)' : '目标模型路径（留空则使用当前阶段资产）'}
          </span>
          <input
            id="ng-sr-asset"
            type="text"
            className="mono"
            placeholder={
              isEn
                ? 'Leave blank for active stage asset, or local .glb/.blend'
                : '留空 = 当前阶段资产，或填本地 .glb/.blend'
            }
            value={assetInput}
            onChange={(e) => setAssetInput(e.target.value)}
          />
        </label>
        <label className="ng-field" style={{ flex: '0 0 132px' }}>
          <span id="t-ng-sr-mode">{isEn ? 'Execution Mode' : '执行模式'}</span>
          <select
            id="ng-sr-mode"
            className="select"
            style={{ padding: '5px 24px 5px 8px', fontSize: 11 }}
            value={mode}
            onChange={(e) => setMode(e.target.value === 'live' ? 'live' : 'dry_run')}
          >
            <option value="dry_run" id="opt-sr-dry">
              {isEn ? 'Dry-Run Preflight' : '通道校验 (零风险)'}
            </option>
            <option value="live" id="opt-sr-live">
              {isEn ? 'Live Skill Repair' : '实机读 Skill 修复'}
            </option>
          </select>
        </label>
      </div>

      <label className="ng-field">
        <span id="t-ng-sr-note">
          {isEn
            ? 'Focus / Repair Note (optional, merged with visual pins)'
            : '附加修复重点（可选，自动与视觉图钉一并交给模型）'}
        </span>
        <input
          id="ng-sr-note"
          type="text"
          maxLength={240}
          placeholder={
            isEn
              ? 'e.g. Repaint blurry eyes & fix cuff clipping, then re-render via Blender'
              : '例：优先修复眼部模糊贴图与袖口穿模，修完重新无头渲染回传'
          }
          value={noteInput}
          onChange={(e) => setNoteInput(e.target.value)}
        />
      </label>

      <details className="ng-sr-details" open>
        <summary id="t-ng-sr-doc-summary" className="ng-sr-summary">
          {isEn ? 'Bound Skill Runbook (Mandatory Read for Agent)' : '对应 Skill 手册原文（模型执行前必读）'}
        </summary>
        <pre id="ng-sr-doc-content" className="ng-skill-doc-viewer mono">
          {loadingDoc ? (isEn ? 'Loading Skill Markdown...' : '正在读取仓库 Skill 手册原文...') : docText}
        </pre>
      </details>

      <div className="row-between" style={{ gap: 8, alignItems: 'center' }}>
        <span id="ng-sr-agent-lbl" className="left-field-lbl mono" style={{ fontSize: 11 }}>
          {`Agent: ${activeAgent ? activeAgent.name : serverState?.active_agent || '-'}`}
        </span>
        <div className="row" style={{ gap: 6 }}>
          <button
            id="btn-ng-sr-copy"
            type="button"
            className="btn"
            style={{ padding: '4px 9px', fontSize: 11 }}
            onClick={() => void handleCopy()}
          >
            {isEn ? 'Copy Skill Pack' : '复制带 Skill 任务包'}
          </button>
          <button
            id="btn-ng-sr-dispatch"
            type="button"
            className="btn btn-primary"
            style={{ padding: '4px 12px', fontSize: 11 }}
            onClick={() => void handleDispatch()}
          >
            {isEn ? 'Dispatch Agent to Read Skill & Fix' : '派发模型读 Skill 修复'}
          </button>
        </div>
      </div>
    </div>
  );
}

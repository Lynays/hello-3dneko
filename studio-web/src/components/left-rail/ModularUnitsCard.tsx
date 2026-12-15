import { useState } from 'react';
import { useI18n } from '../../i18n/useI18n';
import { selectActiveStage, useServerStore } from '../../stores/serverStore';
import { useUiStore } from '../../stores/uiStore';
import { StudioAPI } from '../../transport/studioApi';
import { fireTactileFeedback } from '../../utils/tactileFeedback';
import { CollapsibleSection } from './CollapsibleSection';

const UNIT_PART_INDEX: Record<string, number> = {
  u_bodice: 0,
  u_armhole_r: 1,
  u_sleeve_r: 2,
  u_cuff_r: 3,
  u_coat: 0,
  u_obi: 0,
};

const MODULAR_UNIT_STAGE_KINDS = new Set([
  'unit_split',
  'unit_model',
  'unit_assemble',
  'dynamic_heatmap',
  'local_repair',
]);

export function ModularUnitsCard() {
  const { lang } = useI18n();
  const isEn = lang === 'en';
  const serverState = useServerStore((s) => s.serverState);
  const setServerState = useServerStore((s) => s.setServerState);
  const activeStage = selectActiveStage(serverState);

  const focusUnitPart = useUiStore((s) => s.focusUnitPart);
  const setFocusUnitPart = useUiStore((s) => s.setFocusUnitPart);
  const setShader = useUiStore((s) => s.setShader);
  const setCenterMode = useUiStore((s) => s.setCenterMode);
  const showToast = useUiStore((s) => s.showToast);

  const [newName, setNewName] = useState('');

  const isModular =
    serverState?.workflow_preset === 'modular_7' || serverState?.workflow_preset === 'agent_scratch';
  const hidden = !isModular || !activeStage || !MODULAR_UNIT_STAGE_KINDS.has(activeStage.kind);

  const units = Array.isArray(serverState?.modular_units) ? serverState.modular_units : [];
  const okUnits = units.filter((u) => u.status !== 'alert').length;
  const unitPct = units.length ? Math.round((okUnits / units.length) * 100) : 0;
  const fillCls = unitPct >= 100 ? 'is-ok' : okUnits < units.length ? 'is-warn' : '';
  const ordered = [...units].sort((a, b) => (a.status === 'alert' ? -1 : 0) - (b.status === 'alert' ? -1 : 0));

  const handleSelectUnit = async (uid: string, el: HTMLElement) => {
    fireTactileFeedback(el, 'key');
    const idx = Object.prototype.hasOwnProperty.call(UNIT_PART_INDEX, uid) ? UNIT_PART_INDEX[uid] : -1;
    setFocusUnitPart(focusUnitPart === idx ? -1 : idx);
    try {
      const updated = await StudioAPI.selectModularUnit(uid);
      setServerState(updated);
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    }
  };

  const handleAddUnit = async () => {
    const name = newName.trim();
    if (!name) {
      showToast(isEn ? 'Enter a minimal unit name first' : '请先输入最小建模单元名称', true);
      return;
    }
    try {
      const res = await StudioAPI.upsertModularUnit({
        name,
        anchor: 'R0_Custom_Ring',
        quads: 1200,
        seam_loops: 24,
        status: 'pending',
      });
      if (res.state) setServerState(res.state);
      setNewName('');
      showToast(isEn ? `Added R0 minimal unit: ${name}` : `已加入 R0 最小建模单元：${name}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    }
  };

  const handleToggleAlert = async () => {
    const u = units.find((x) => x.id === serverState?.active_unit_id);
    if (!u) return;
    const nextAlert = u.status !== 'alert';
    try {
      const res = await StudioAPI.upsertModularUnit({
        id: u.id,
        status: nextAlert ? 'alert' : 'passed',
        stretch: nextAlert ? 1.42 : 1.12,
      });
      if (res.state) setServerState(res.state);
      showToast(
        nextAlert
          ? isEn
            ? `Marked "${u.name}" as red-zone errata`
            : `已标记「${u.name}」为红区勘误`
          : isEn
            ? `Marked "${u.name}" local repair passed`
            : `已标记「${u.name}」局部返修通过`,
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    }
  };

  return (
    <CollapsibleSection
      id="left-modular-units-card"
      sectionKey="modular_units"
      title={isEn ? 'R0 Minimal Modeling Units' : 'R0 最小建模单元清单'}
      headerRight={
        <span id="mod-units-count" className="mono left-field-lbl">
          {isEn ? `${units.length} units` : `${units.length} 单元`}
        </span>
      }
      hidden={hidden}
      bodyGap={6}
    >
      <div className="st-prog-block" id="ac-units-health-progress">
        <div className="st-prog-head">
          <span>{isEn ? 'Unit Pass Rate' : '单元达标率'}</span>
          <span id="ac-units-prog-val" className="mono">{`${okUnits}/${units.length} · ${unitPct}%`}</span>
        </div>
        <div className="st-prog-track">
          <div id="ac-units-prog-fill" className={`st-prog-fill ${fillCls}`.trim()} style={{ width: `${unitPct}%` }} />
        </div>
      </div>

      <div className="left-field-lbl">
        {isEn
          ? 'Click any unit to isolate it in the WebGL2 viewport and bind repair target'
          : '点击单元可在 WebGL2 视口中单独高亮并绑定返修目标'}
      </div>

      <div id="ac-units-list" className="ac-unit-list">
        {ordered.length === 0 ? (
          <div className="left-empty-hint">
            {isEn
              ? 'Empty canvas — add your first minimal modeling unit below or let the Agent decompose from turnaround views.'
              : '当前为空画布 · 在下方添加首个最小建模单元，或让 Agent 从三视图自动拆分。'}
          </div>
        ) : (
          ordered.map((u) => {
            const isAct = u.id === serverState?.active_unit_id;
            const isAlert = u.status === 'alert';
            const stTxt = isAlert
              ? `${Number(u.stretch || 1.35).toFixed(2)}× ${isEn ? 'ERR' : '勘误'}`
              : u.status === 'passed'
                ? 'PASS'
                : String(u.status || 'pending').toUpperCase();
            return (
              <div
                key={u.id}
                className={`ac-unit-row ${isAct ? 'is-active' : ''} ${isAlert ? 'is-alert' : ''}`.trim()}
                data-unit-id={u.id}
                role="button"
                tabIndex={0}
                title={u.note || ''}
                onClick={(e) => void handleSelectUnit(u.id, e.currentTarget)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    void handleSelectUnit(u.id, e.currentTarget);
                  }
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div className="ac-unit-name">{isEn ? u.name_en || u.name : u.name}</div>
                  <div className="ac-unit-meta mono">
                    {`${u.quads || 0} Q · ${u.seam_loops || 0} ${isEn ? 'loops' : '环'} · ${u.anchor || ''}`}
                  </div>
                </div>
                <span className={`ac-unit-st ${isAlert ? 'alert' : 'ok'}`}>{stTxt}</span>
              </div>
            );
          })
        )}
      </div>

      <div className="row" style={{ gap: 5, marginTop: 4 }}>
        <input
          id="ac-unit-new-name"
          className="input"
          placeholder={isEn ? 'New unit, e.g. Left Hair Strand / Ribbon...' : '新增单元，如：左侧发束 / 蝴蝶结...'}
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void handleAddUnit();
            }
          }}
        />
        <button id="btn-ac-unit-add" type="button" className="btn btn-primary" onClick={() => void handleAddUnit()}>
          {isEn ? '+ Add' : '+ 添加'}
        </button>
      </div>

      <div className="grid-2" style={{ gap: 6 }}>
        <button id="btn-ac-unit-toggle" type="button" className="btn" onClick={() => void handleToggleAlert()}>
          {isEn ? 'Toggle Red / Pass' : '切换红区 / 通过'}
        </button>
        <button
          id="btn-ac-unit-webgl"
          type="button"
          className="btn"
          onClick={() => {
            setShader(serverState?.active_stage === 'm6_heatmap' ? 'heat' : 'seam');
            setCenterMode('viewport3d');
          }}
        >
          {isEn ? 'Open WebGL2' : '打开 WebGL2 检视'}
        </button>
      </div>
    </CollapsibleSection>
  );
}

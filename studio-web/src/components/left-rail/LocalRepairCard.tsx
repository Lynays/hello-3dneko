import { useI18n } from '../../i18n/useI18n';
import { selectActiveStage, useServerStore } from '../../stores/serverStore';
import { useUiStore } from '../../stores/uiStore';
import { StudioAPI } from '../../transport/studioApi';
import { CollapsibleSection } from './CollapsibleSection';

export function LocalRepairCard() {
  const { lang } = useI18n();
  const isEn = lang === 'en';
  const serverState = useServerStore((s) => s.serverState);
  const setServerState = useServerStore((s) => s.setServerState);
  const activeStage = selectActiveStage(serverState);

  const setCenterMode = useUiStore((s) => s.setCenterMode);
  const setRightTab = useUiStore((s) => s.setRightTab);
  const setShader = useUiStore((s) => s.setShader);
  const setPoseDeg = useUiStore((s) => s.setPoseDeg);
  const setExplode = useUiStore((s) => s.setExplode);
  const showToast = useUiStore((s) => s.showToast);

  const isModular =
    serverState?.workflow_preset === 'modular_7' || serverState?.workflow_preset === 'agent_scratch';
  const hidden = !isModular || activeStage?.kind !== 'local_repair';

  const units = Array.isArray(serverState?.modular_units) ? serverState.modular_units : [];
  const activeUnit = units.find((u) => u.id === serverState?.active_unit_id) || units[0] || null;

  const summary = activeUnit
    ? isEn
      ? `Locked repair unit: ${activeUnit.name_en || activeUnit.name} (${activeUnit.anchor || 'R0'} · peak ${Number(activeUnit.stretch || 1).toFixed(2)}×). ${activeUnit.note || ''}`
      : `当前锁定返修单元：${activeUnit.name}（${activeUnit.anchor || 'R0'} · 峰值 ${Number(activeUnit.stretch || 1).toFixed(2)}×）。${activeUnit.note || ''}`
    : isEn
      ? 'No units locked yet — pin any red stretch zone or add a unit in M3 to run surgical local repair.'
      : '尚未锁定返修单元 · 可先在 M3 添加单元或在 M6 圈注红区，仅局部修补不推倒整模。';

  const handleDispatch = async () => {
    const extra = `[M7 局部外科返修] 仅针对目标单元「${activeUnit ? activeUnit.name : '右袖筒'}」(${activeUnit ? activeUnit.anchor : 'R0'}) 局部修补接缝红带、扩宽腋下菱形插角并平滑权重过渡，严禁整模重拓扑，修完回到 M6 复验热力图。`;
    try {
      await StudioAPI.dispatchToAgent({
        stage_id: serverState?.active_stage,
        agent_id: serverState?.active_agent,
        instruction: extra,
        mode: 'dry_run',
      });
      showToast(isEn ? 'Dispatched M7 local surgical repair' : '已派发 M7 局部外科返修任务');
      setRightTab('stream');
      const fresh = await StudioAPI.getState();
      setServerState(fresh);
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    }
  };

  const handleRecheck = async () => {
    if (!serverState?.stages?.m6_heatmap) return;
    try {
      const updated = await StudioAPI.selectStage('m6_heatmap');
      setServerState(updated);
      setShader('heat');
      setPoseDeg(85);
      setExplode(0);
      setCenterMode('viewport3d');
      showToast(isEn ? 'Jumped back to M6 dynamic heatmap loop' : '已回跳 M6 动态热力图复验闭环');
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    }
  };

  return (
    <CollapsibleSection
      id="left-local-repair-card"
      sectionKey="local_repair"
      title={isEn ? 'Local Surgical Repair Loop' : '局部外科返修闭环'}
      headerRight={<span className="badge badge-err mono">M7 → M6</span>}
      hidden={hidden}
      bodyGap={6}
    >
      <p id="ac-repair-summary" className="left-field-lbl" style={{ margin: 0 }}>
        {summary}
      </p>
      <div className="grid-2" style={{ gap: 6 }}>
        <button
          id="btn-ac-repair-dispatch"
          type="button"
          className="btn btn-danger"
          onClick={() => void handleDispatch()}
        >
          {isEn ? 'Dispatch Repair' : '派发局部返修'}
        </button>
        <button id="btn-ac-repair-recheck" type="button" className="btn" onClick={() => void handleRecheck()}>
          {isEn ? '← Re-check M6' : '← 回 M6 复验热力图'}
        </button>
      </div>
    </CollapsibleSection>
  );
}

import { useState } from 'react';
import { useI18n } from '../../i18n/useI18n';
import { selectActiveStage, useServerStore } from '../../stores/serverStore';
import { useUiStore } from '../../stores/uiStore';
import { StudioAPI } from '../../transport/studioApi';
import { CollapsibleSection } from './CollapsibleSection';

export function HiddenStructureCard() {
  const { lang } = useI18n();
  const isEn = lang === 'en';
  const serverState = useServerStore((s) => s.serverState);
  const setServerState = useServerStore((s) => s.setServerState);
  const activeStage = selectActiveStage(serverState);

  const setCenterMode = useUiStore((s) => s.setCenterMode);
  const setRightTab = useUiStore((s) => s.setRightTab);
  const setShader = useUiStore((s) => s.setShader);
  const setExplode = useUiStore((s) => s.setExplode);
  const showToast = useUiStore((s) => s.showToast);

  const [focusText, setFocusText] = useState('袖窿对位锚点、腋下菱形插角、内外双层袖口滚边与被外袍遮挡的交领内裙');

  const isModular =
    serverState?.workflow_preset === 'modular_7' || serverState?.workflow_preset === 'agent_scratch';
  const hidden = !isModular || activeStage?.kind !== 'hidden_structure';

  const handleDispatch = async () => {
    const focus = focusText.trim();
    const note = `[M2 GPT ImageGen 补全隐藏结构] 基于 M1 三视图生成被遮挡内层结构打版概念图，重点补全：${focus || '袖窿锚点、腋下菱形插角、内外双层滚边截面'}。`;
    try {
      await StudioAPI.dispatchToAgent({
        stage_id: serverState?.active_stage,
        agent_id: serverState?.active_agent,
        instruction: note,
        mode: 'dry_run',
      });
      showToast(
        isEn
          ? 'Dispatched M2 Hidden-Structure task (dry-run check)'
          : '已向当前 Agent 派发 M2 隐藏结构补全任务（通道校验）',
      );
      setRightTab('stream');
      const fresh = await StudioAPI.getState();
      setServerState(fresh);
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    }
  };

  const handleNext = async () => {
    if (!serverState?.stages?.m3_units) return;
    try {
      const updated = await StudioAPI.selectStage('m3_units');
      setServerState(updated);
      setShader('seam');
      setExplode(0.55);
      setCenterMode('viewport3d');
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    }
  };

  return (
    <CollapsibleSection
      id="left-hidden-structure-card"
      sectionKey="hidden_structure"
      title={isEn ? 'GPT ImageGen Hidden Structure' : 'GPT ImageGen 补全隐藏结构'}
      headerRight={<span className="badge mono">M2</span>}
      hidden={hidden}
      bodyGap={6}
    >
      <p className="left-field-lbl" style={{ margin: 0 }}>
        {isEn
          ? 'Completes occluded inner bodice layers, armhole anchor rings, underarm diamond gussets, and double-walled cuff cross-sections from M1.'
          : '承接 M1 三视图，自动补全被遮挡的内层衣身、袖窿对位锚点、腋下菱形插角（Gusset）与双层包边截面图。'}
      </p>
      <label htmlFor="hs-focus" className="left-field-lbl">
        {isEn ? 'Completion Focus' : '重点补全部位'}
      </label>
      <input
        id="hs-focus"
        className="input"
        value={focusText}
        onChange={(e) => setFocusText(e.target.value)}
      />
      <div className="grid-2" style={{ gap: 6 }}>
        <button id="btn-hs-dispatch" type="button" className="btn btn-primary" onClick={() => void handleDispatch()}>
          {isEn ? 'Dispatch M2' : '派发补全隐藏结构'}
        </button>
        <button id="btn-hs-next" type="button" className="btn" onClick={() => void handleNext()}>
          {isEn ? 'Next: M3 Units →' : '进入 M3 拆单元 →'}
        </button>
      </div>
    </CollapsibleSection>
  );
}

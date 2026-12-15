import { useState } from 'react';
import { useI18n } from '../../i18n/useI18n';
import { selectActiveStage, useServerStore } from '../../stores/serverStore';
import { useUiStore } from '../../stores/uiStore';
import { StudioAPI } from '../../transport/studioApi';
import { CollapsibleSection } from './CollapsibleSection';

export function GaussianVanCard() {
  const { lang } = useI18n();
  const isEn = lang === 'en';
  const serverState = useServerStore((s) => s.serverState);
  const setServerState = useServerStore((s) => s.setServerState);
  const activeStage = selectActiveStage(serverState);

  const setCenterMode = useUiStore((s) => s.setCenterMode);
  const setRightTab = useUiStore((s) => s.setRightTab);
  const requestViewportMesh = useUiStore((s) => s.requestViewportMesh);
  const showToast = useUiStore((s) => s.showToast);

  const [sourcePath, setSourcePath] = useState('');
  const [iters, setIters] = useState('15000');
  const [extract, setExtract] = useState('2dgs');

  const isGaussian = serverState?.workflow_preset === 'gaussian_van';

  const handleDispatch = async () => {
    const src = sourcePath.trim();
    const note = `[老式小面包 · 3DGS 高斯泼溅 · ${activeStage?.short || 'G3'}] 数据源：${src || '(待挂载本地视频/图像集)'}；训练步数：${iters}；表面提取：${extract}。请重点剔除浮空噪点并修补反光风挡与底盘。`;
    try {
      await StudioAPI.dispatchToAgent({
        stage_id: serverState?.active_stage,
        agent_id: serverState?.active_agent,
        instruction: note,
        mode: 'dry_run',
      });
      showToast(
        isEn
          ? 'Dispatched Vintage Van 3DGS task (dry-run check)'
          : '已派发「老式小面包 · 3DGS」任务（通道校验）',
      );
      setRightTab('stream');
      const fresh = await StudioAPI.getState();
      setServerState(fresh);
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    }
  };

  const handlePreview = () => {
    setCenterMode('viewport3d');
    requestViewportMesh('vintage_van');
    showToast(
      isEn
        ? 'Loaded Vintage Van WebGL2 preview (drag Explode slider to inspect parts!)'
        : '已载入复古老式小面包 WebGL2 预览（可拖「单元拆解」滑块炸开车身！）',
    );
  };

  return (
    <CollapsibleSection
      id="left-gaussian-card"
      sectionKey="gaussian_van"
      title={isEn ? 'Vintage Van · 3DGS' : '老式小面包 · 3DGS 高斯泼溅'}
      headerRight={<span className="badge mono">3DGS</span>}
      hidden={!isGaussian}
      bodyGap={7}
    >
      <p className="left-field-lbl" style={{ margin: 0 }}>
        {isEn
          ? '3D Gaussian Splatting pipeline for classic retro van capture: multi-view frames → COLMAP SfM → 3DGS floater cleanup → 2DGS/SuGaR mesh extraction.'
          : '面向经典复古微面/实景扫模的高斯泼溅管线：多视角抽帧 → COLMAP 位姿 → 3DGS 训练去浮空噪点 → 2DGS/SuGaR 网格提取。'}
      </p>
      <input
        id="gs-source-path"
        className="input mono"
        placeholder={
          isEn
            ? 'Orbit video or image folder path (blank = Agent guided)'
            : '输入环绕视频或图像文件夹路径（留空则由 Agent 引导）'
        }
        value={sourcePath}
        onChange={(e) => setSourcePath(e.target.value)}
      />
      <div className="grid-2" style={{ gap: 6 }}>
        <select id="gs-iters" className="select" value={iters} onChange={(e) => setIters(e.target.value)}>
          <option value="7000">{isEn ? '7k iters (Fast)' : '7k 步 (快速预览)'}</option>
          <option value="15000">{isEn ? '15k iters (Balanced)' : '15k 步 (均衡)'}</option>
          <option value="30000">{isEn ? '30k iters (Fine)' : '30k 步 (精修)'}</option>
        </select>
        <select id="gs-extract" className="select" value={extract} onChange={(e) => setExtract(e.target.value)}>
          <option value="2dgs">{isEn ? '2DGS Surface' : '2DGS 表面提取'}</option>
          <option value="sugar">{isEn ? 'SuGaR Mesh Bind' : 'SuGaR 网格绑定'}</option>
          <option value="ply_only">{isEn ? '.ply / .splat Only' : '仅保留 .ply/.splat'}</option>
        </select>
      </div>
      <div className="grid-2" style={{ gap: 6 }}>
        <button id="btn-gs-dispatch" type="button" className="btn btn-primary" onClick={() => void handleDispatch()}>
          {isEn ? 'Dispatch 3DGS' : '派发本步 3DGS'}
        </button>
        <button id="btn-gs-preview" type="button" className="btn" onClick={handlePreview}>
          {isEn ? 'WebGL2 Van' : 'WebGL2 小面包'}
        </button>
      </div>
    </CollapsibleSection>
  );
}

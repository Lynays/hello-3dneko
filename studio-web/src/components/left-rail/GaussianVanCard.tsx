import { useState } from 'react';
import { useI18n } from '../../i18n/useI18n';
import { selectActiveStage, useServerStore } from '../../stores/serverStore';
import { useUiStore } from '../../stores/uiStore';
import { CollapsibleSection } from './CollapsibleSection';

export function GaussianVanCard() {
  const { lang } = useI18n();
  const isEn = lang === 'en';
  const serverState = useServerStore((s) => s.serverState);
  const activeStage = selectActiveStage(serverState);

  const setCenterMode = useUiStore((s) => s.setCenterMode);
  const setRightTab = useUiStore((s) => s.setRightTab);
  const dispatchNote = useUiStore((s) => s.dispatchNote);
  const setDispatchNote = useUiStore((s) => s.setDispatchNote);
  const setModelConfigModalOpen = useUiStore((s) => s.setModelConfigModalOpen);
  const showToast = useUiStore((s) => s.showToast);

  const [sourcePath, setSourcePath] = useState('');
  const [iters, setIters] = useState('15000');
  const [extract, setExtract] = useState('2dgs');

  const isGaussian = serverState?.workflow_preset === 'gaussian_van';

  const handleDispatch = () => {
    const src = sourcePath.trim();
    const note = `[老式小面包 · 3DGS 高斯泼溅 · ${activeStage?.short || 'G3'}] 数据源：${src || '(待挂载本地视频/图像集)'}；训练步数：${iters}；表面提取：${extract}。请重点剔除浮空噪点并修补反光风挡与底盘。`;
    if (
      dispatchNote.trim() &&
      dispatchNote !== note &&
      typeof window !== 'undefined' &&
      !window.confirm(isEn ? 'Replace the current draft?' : '替换当前附加指令草稿？')
    ) {
      return;
    }
    setDispatchNote(note);
    setRightTab('dispatch');
    showToast(
      isEn
        ? 'Draft ready. Review execution mode before sending.'
        : '指令已填入右栏，检查执行模式后再派发',
    );
  };

  const handlePreview = () => {
    setCenterMode('viewport3d');
    showToast(
      isEn
        ? 'Switched to WebGL2 stage — drag or choose a local .glb file to inspect'
        : '已切到 WebGL2 空舞台 · 可直接拖入或选择本地 .glb 检视',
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
        <button
          id="btn-gs-config"
          type="button"
          className="btn"
          onClick={() => setModelConfigModalOpen(true)}
        >
          {isEn ? 'Model / Test' : '配置模型 / 测连通'}
        </button>
        <button id="btn-gs-dispatch" type="button" className="btn btn-primary" onClick={handleDispatch}>
          {isEn ? 'Draft 3DGS' : '拟定 3DGS 指令'}
        </button>
      </div>
      <button id="btn-gs-preview" type="button" className="btn btn-full" onClick={handlePreview}>
        {isEn ? 'Load Local .glb in WebGL2' : '载入本地 .glb 检视'}
      </button>
    </CollapsibleSection>
  );
}

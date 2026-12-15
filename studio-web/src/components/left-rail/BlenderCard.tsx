import { useState } from 'react';
import { useI18n } from '../../i18n/useI18n';
import { desktopBridge } from '../../platform/desktopBridge';
import { selectActiveStage, useServerStore } from '../../stores/serverStore';
import { useUiStore } from '../../stores/uiStore';
import { StudioAPI } from '../../transport/studioApi';
import { CollapsibleSection } from './CollapsibleSection';

export function BlenderCard() {
  const { lang, t } = useI18n();
  const serverState = useServerStore((s) => s.serverState);
  const setServerState = useServerStore((s) => s.setServerState);

  const blenderInputPath = useUiStore((s) => s.blenderInputPath);
  const setBlenderInputPath = useUiStore((s) => s.setBlenderInputPath);
  const setRightTab = useUiStore((s) => s.setRightTab);
  const showToast = useUiStore((s) => s.showToast);

  const [probing, setProbing] = useState(false);
  const [resVal, setResVal] = useState('512');
  const [sppVal, setSppVal] = useState('12');
  const [submittingRender, setSubmittingRender] = useState(false);

  const activeStage = selectActiveStage(serverState);
  const bl = serverState?.blender;
  const isDesktop = desktopBridge.isDesktop();
  const isEn = lang === 'en';
  const isModular =
    serverState?.workflow_preset === 'modular_7' || serverState?.workflow_preset === 'agent_scratch';
  const hideBlender =
    isModular && (activeStage?.kind === 'concept_2d' || activeStage?.kind === 'hidden_structure');
  const jobs = Array.isArray(serverState?.active_jobs) ? serverState.active_jobs : [];
  const activeJob =
    jobs.find((j) => j.status === 'running' || j.status === 'queued') ||
    jobs.find((j) => j.kind === 'blender_preview' || j.kind === 'blender_render' || j.kind === 'retopo');
  const runningRender = jobs.some((j) => j.kind === 'blender_preview' && j.status === 'running');
  const isRendering = submittingRender || runningRender;

  // Live Progress Bar 2: Headless Blender & Worker Job Progress
  let blProgLabel = isEn ? 'Blender Not Configured' : '未检测到 Blender';
  let blProgPct = 0;
  let blProgCls = 'is-err';
  if (activeJob && (activeJob.status === 'running' || activeJob.status === 'queued')) {
    blProgPct = Math.max(8, Math.min(99, Number(activeJob.progress?.percent ?? 35)));
    blProgLabel = activeJob.progress?.detail || (isEn ? 'Rendering / Processing...' : '实机运算中...');
    blProgCls = 'is-running';
  } else if (activeStage?.latest_render) {
    blProgLabel = isEn ? 'Rendered (Latest Pass)' : '已完成实拍（最新轮次）';
    blProgPct = 100;
    blProgCls = 'is-ok';
  } else if (bl?.available && bl.probed) {
    blProgLabel = isEn ? `Blender Ready · ${bl.cycles_device || 'CPU'}` : `实机就绪 · ${bl.cycles_device || 'CPU'}`;
    blProgPct = 50;
    blProgCls = '';
  } else if (bl?.available) {
    blProgLabel = isEn ? 'Binary Found · Pending Probe' : '已发现程序 · 待探针校验';
    blProgPct = 25;
    blProgCls = '';
  }

  const handleProbe = async () => {
    setProbing(true);
    try {
      const res = await StudioAPI.probeBlender();
      showToast(`Blender v${res.version} (${res.cycles_device})`);
      const fresh = await StudioAPI.getState();
      setServerState(fresh);
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    } finally {
      setProbing(false);
    }
  };

  const handleBrowseBlenderExe = async () => {
    try {
      const picked = await desktopBridge.pickFile({
        title: lang === 'en' ? 'Select Blender Executable' : '选择 Blender 可执行文件',
        filters: [{ name: 'Blender', extensions: ['exe', 'app', '*'] }],
      });
      if (!picked) return;
      setProbing(true);
      const res = await StudioAPI.setBlenderPath(picked);
      if (res.state) setServerState(res.state);
      showToast(`Blender v${res.blender.version} (${res.blender.cycles_device})`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    } finally {
      setProbing(false);
    }
  };

  const handleBrowseMesh = async () => {
    try {
      const picked = await desktopBridge.pickFile({
        title: lang === 'en' ? 'Select 3D Mesh (.glb / .gltf / .blend)' : '选择 3D 模型文件',
        filters: [{ name: '3D Assets', extensions: ['glb', 'gltf', 'blend'] }],
      });
      if (picked) setBlenderInputPath(picked);
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    }
  };

  const handleRender = async () => {
    if (!activeStage) return;
    setSubmittingRender(true);
    setRightTab('stream');
    try {
      await StudioAPI.renderBlender({
        stage_id: activeStage.id,
        input_path: blenderInputPath.trim(),
        res: Number(resVal || 512),
        samples: Number(sppVal || 12),
        sync: false,
      });
      const fresh = await StudioAPI.getState();
      setServerState(fresh);
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    } finally {
      setSubmittingRender(false);
    }
  };

  return (
    <CollapsibleSection
      id="left-blender-card"
      sectionKey="blender"
      titleId="t-bl-panel"
      title={t('blPanel')}
      hidden={hideBlender}
      bodyGap={8}
      headerRight={
        <div className="row" style={{ gap: 4, flexShrink: 0 }}>
          {isDesktop && (
            <button
              id="btn-blender-set-path"
              type="button"
              className="btn"
              disabled={probing}
              onClick={() => void handleBrowseBlenderExe()}
            >
              {t('locate')}
            </button>
          )}
          <button
            id="btn-blender-probe"
            type="button"
            className="btn"
            disabled={probing}
            onClick={() => void handleProbe()}
          >
            {probing ? '...' : t('blProbe')}
          </button>
        </div>
      }
    >
      <div className="bl-specs-strip">
        <div className="bl-spec-cell">
          <span id="t-bl-exe" className="bl-spec-k">
            {t('blExe')}
          </span>
          <span id="bl-exe" className="bl-spec-v mono">
            {bl?.executable_label || '-'}
          </span>
        </div>
        <div className="bl-spec-cell">
          <span id="t-bl-ver" className="bl-spec-k">
            {t('blVer')}
          </span>
          <span id="bl-ver" className="bl-spec-v mono">
            {bl?.version === 'pending_probe' ? t('blPendingProbe') : bl?.version || '-'}
          </span>
        </div>
        <div className="bl-spec-cell">
          <span id="t-bl-dev" className="bl-spec-k">
            {t('blDev')}
          </span>
          <span id="bl-dev" className="bl-spec-v mono">
            {bl?.cycles_device || '-'}
          </span>
        </div>
      </div>

      {/* Live Progress Bar 2: Headless Blender & Worker Job Progress */}
      <div className="st-prog-block" id="ac-bl-progress">
        <div className="st-prog-head">
          <span id="ac-bl-prog-lbl">{blProgLabel}</span>
          <span id="ac-bl-prog-val" className="mono">{`${blProgPct}%`}</span>
        </div>
        <div className="st-prog-track">
          <div
            id="ac-bl-prog-fill"
            className={`st-prog-fill ${blProgCls}`.trim()}
            style={{ width: `${blProgPct}%` }}
          />
        </div>
      </div>

      <div className="stack" style={{ gap: 7 }}>
        <div className="stack" style={{ gap: 4 }}>
          <label htmlFor="bl-input-path" id="t-bl-path-lbl" className="left-field-lbl">
            {t('blPathLbl')}
          </label>
          <div className="row" style={{ gap: 5 }}>
            <input
              id="bl-input-path"
              className="input mono"
              placeholder={t('blPathPh')}
              value={blenderInputPath}
              onChange={(e) => setBlenderInputPath(e.target.value)}
            />
            {isDesktop && (
              <button
                id="btn-bl-browse-mesh"
                type="button"
                className="btn"
                style={{ flexShrink: 0, padding: '6px 9px' }}
                onClick={() => void handleBrowseMesh()}
              >
                {lang === 'en' ? 'Browse' : '选择'}
              </button>
            )}
          </div>
        </div>
        <div className="grid-2" style={{ gap: 6 }}>
          <select id="bl-res" className="select" value={resVal} onChange={(e) => setResVal(e.target.value)}>
            <option value="384">384px</option>
            <option value="512">512px</option>
            <option value="768">768px</option>
          </select>
          <select id="bl-spp" className="select" value={sppVal} onChange={(e) => setSppVal(e.target.value)}>
            <option value="8">8 spp</option>
            <option value="12">12 spp</option>
            <option value="24">24 spp</option>
          </select>
        </div>
        <button
          id="btn-blender-render"
          type="button"
          className="btn btn-soft-primary btn-full"
          disabled={isRendering}
          onClick={() => void handleRender()}
        >
          <span id="bl-render-text">{isRendering ? t('blRendering') : t('blRenderBtn')}</span>
        </button>
      </div>
    </CollapsibleSection>
  );
}

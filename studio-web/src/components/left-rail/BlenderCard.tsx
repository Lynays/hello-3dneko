import { useState } from 'react';
import { useI18n } from '../../i18n/useI18n';
import { desktopBridge } from '../../platform/desktopBridge';
import { selectActiveStage, useServerStore } from '../../stores/serverStore';
import { useUiStore } from '../../stores/uiStore';
import { StudioAPI } from '../../transport/studioApi';
import { PlayIcon } from '../icons/StudioIcons';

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
  const runningRender = (serverState?.active_jobs || []).some(
    (j) => j.kind === 'blender_preview' && j.status === 'running',
  );
  const isRendering = submittingRender || runningRender;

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
    <section className="panel-sec stack">
      <div className="sec-head" style={{ marginBottom: 0 }}>
        <div className="row" style={{ gap: 6, minWidth: 0 }}>
          <span className="frame-tag">N4</span>
          <h2 id="t-bl-panel" className="sec-title" style={{ whiteSpace: 'nowrap' }}>
            {t('blPanel')}
          </h2>
        </div>
        <div className="row" style={{ gap: 4, flexShrink: 0 }}>
          {isDesktop && (
            <button
              id="btn-blender-set-path"
              type="button"
              className="btn"
              style={{ padding: '3px 8px', fontSize: 11 }}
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
            style={{ padding: '3px 9px', fontSize: 11, flexShrink: 0 }}
            disabled={probing}
            onClick={() => void handleProbe()}
          >
            {probing ? '...' : t('blProbe')}
          </button>
        </div>
      </div>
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
          <span id="bl-dev" className="bl-spec-v mono ok-text">
            {bl?.cycles_device || '-'}
          </span>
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
          <PlayIcon />
          <span id="bl-render-text">{isRendering ? t('blRendering') : t('blRenderBtn')}</span>
        </button>
      </div>
    </section>
  );
}

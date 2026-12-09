import { useI18n } from '../../i18n/useI18n';
import { useUiStore } from '../../stores/uiStore';
import { CubeIcon, LayersIcon, PinIcon } from '../icons/StudioIcons';
import { NodeGraphCanvas } from '../node-graph/NodeGraphCanvas';
import { BlenderLiveStage } from './BlenderLiveStage';
import { PinComposer } from './PinComposer';
import { TurnaroundStage } from './TurnaroundStage';
import { Viewport3DCanvas } from './Viewport3DCanvas';

export function CenterStage() {
  const { t } = useI18n();
  const centerMode = useUiStore((s) => s.centerMode);
  const setCenterMode = useUiStore((s) => s.setCenterMode);
  const pinMode = useUiStore((s) => s.pinMode);
  const setPinMode = useUiStore((s) => s.setPinMode);
  const pinsVisible = useUiStore((s) => s.pinsVisible);
  const setPinsVisible = useUiStore((s) => s.setPinsVisible);
  const setPendingPin = useUiStore((s) => s.setPendingPin);

  const togglePinMode = () => {
    const next = !pinMode;
    setPinMode(next);
    if (!next) setPendingPin(null);
  };

  return (
    <section className="col-center">
      <div className="stage-bar">
        <div className="row" style={{ flexWrap: 'wrap' }} role="tablist">
          <button
            type="button"
            data-mode="nodegraph"
            className={`btn mode-btn ${centerMode === 'nodegraph' ? 'btn-primary' : ''}`.trim()}
            onClick={() => setCenterMode('nodegraph')}
          >
            <span className="frame-tag" style={{ padding: '0 4px' }}>
              FLOW
            </span>
            <span id="t-mode-graph">{t('modeGraph')}</span>
          </button>
          <button
            type="button"
            data-mode="turnaround2d"
            className={`btn mode-btn ${centerMode === 'turnaround2d' ? 'btn-primary' : ''}`.trim()}
            onClick={() => setCenterMode('turnaround2d')}
          >
            <span id="t-mode-2d">{t('mode2d')}</span>
          </button>
          <button
            type="button"
            data-mode="blender_live"
            className={`btn mode-btn ${centerMode === 'blender_live' ? 'btn-primary' : ''}`.trim()}
            onClick={() => setCenterMode('blender_live')}
          >
            <LayersIcon />
            <span id="t-mode-live">{t('modeLive')}</span>
          </button>
          <button
            type="button"
            data-mode="viewport3d"
            className={`btn mode-btn ${centerMode === 'viewport3d' ? 'btn-primary' : ''}`.trim()}
            onClick={() => setCenterMode('viewport3d')}
          >
            <CubeIcon />
            <span id="t-mode-3d">{t('mode3d')}</span>
          </button>
        </div>

        <div className="row" style={{ flexWrap: 'wrap' }}>
          <button
            id="btn-pin-mode"
            type="button"
            className={`btn ${pinMode ? 'btn-active' : ''}`.trim()}
            onClick={togglePinMode}
          >
            <PinIcon />
            <span id="pin-mode-label">{pinMode ? t('pinOn') : t('pinOff')}</span>
          </button>
          <button
            id="btn-pins-vis"
            type="button"
            className="btn"
            onClick={() => setPinsVisible(!pinsVisible)}
          >
            {pinsVisible ? t('hidePins') : t('showPins')}
          </button>
        </div>
      </div>

      <NodeGraphCanvas />
      <TurnaroundStage />
      <BlenderLiveStage />
      <Viewport3DCanvas rendererMode="canvas" />

      <PinComposer />
    </section>
  );
}

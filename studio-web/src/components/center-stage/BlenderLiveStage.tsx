import { type MouseEvent as ReactMouseEvent } from 'react';
import { useI18n } from '../../i18n/useI18n';
import { selectActiveStage, useServerStore } from '../../stores/serverStore';
import { useUiStore } from '../../stores/uiStore';
import { StudioAPI } from '../../transport/studioApi';
import { resolveMediaUrl } from '../../transport/urlResolver';
import { PlayIcon } from '../icons/StudioIcons';
import { PinOverlay } from './PinOverlay';

const ANGLES = [
  { id: 'front', labelKey: 'front', btnId: 't-ang-front' },
  { id: 'three_quarter', labelKey: 'q34', btnId: 't-ang-34' },
  { id: 'back', labelKey: 'back', btnId: 't-ang-back' },
] as const;

export function BlenderLiveStage() {
  const { lang, t } = useI18n();
  const isEn = lang === 'en';
  const serverState = useServerStore((s) => s.serverState);
  const setServerState = useServerStore((s) => s.setServerState);
  const activeStage = selectActiveStage(serverState);

  const centerMode = useUiStore((s) => s.centerMode);
  const activeAngle = useUiStore((s) => s.activeAngle);
  const setActiveAngle = useUiStore((s) => s.setActiveAngle);
  const pinMode = useUiStore((s) => s.pinMode);
  const setPendingPin = useUiStore((s) => s.setPendingPin);
  const blenderInputPath = useUiStore((s) => s.blenderInputPath);
  const showToast = useUiStore((s) => s.showToast);

  const isVisible = centerMode === 'blender_live';
  const lr = activeStage?.latest_render || null;
  const imgUrl = lr?.urls ? lr.urls[activeAngle] || lr.urls.front || '' : '';
  const sum = (lr?.summary || {}) as Record<string, unknown>;

  const handleQuickRender = async () => {
    try {
      await StudioAPI.renderBlender({
        stage_id: activeStage?.id,
        input_path: blenderInputPath.trim() || activeStage?.asset_path || '',
        res: 512,
        samples: 12,
        sync: false,
      });
      const fresh = await StudioAPI.getState();
      setServerState(fresh);
      showToast(isEn ? 'Headless Blender render dispatched' : '已启动无头 Blender 实拍渲染');
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    }
  };

  const handleStageBoxClick = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (!pinMode) return;
    if ((e.target as HTMLElement | null)?.closest('button')) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const x = Math.round(((e.clientX - rect.left) / rect.width) * 100);
    const y = Math.round(((e.clientY - rect.top) / rect.height) * 100);
    setPendingPin({ x, y, pose: activeAngle });
  };

  return (
    <div
      id="panel-blender-live"
      className={`stack ${isVisible ? '' : 'hidden'}`.trim()}
      style={{ flex: 1, gap: 0 }}
    >
      <div className="sub-bar">
        <div className="row" id="live-angle-tabs">
          {ANGLES.map((ang) => (
            <button
              key={ang.id}
              type="button"
              data-ang={ang.id}
              id={ang.btnId}
              className={`btn ang-btn ${activeAngle === ang.id ? 'btn-active' : ''}`.trim()}
              onClick={() => setActiveAngle(ang.id)}
            >
              {t(ang.labelKey)}
            </button>
          ))}
        </div>
        <div id="live-render-meta" className="mono sec-text" style={{ fontSize: 12 }}>
          {lr && lr.urls
            ? `${lr.source || 'blender'} · ${sum.face_count || 0} faces (${sum.quad_pct || 0}% Quads) · Blender ${lr.blender_version || '-'} (${lr.cycles_device || 'CPU'}) · ${lr.elapsed_seconds ?? '-'}s`
            : t('noRenderYet')}
        </div>
      </div>

      <div className="viewport-box" id="live-stage-box" onClick={handleStageBoxClick}>
        <div
          id="live-empty"
          style={{ textAlign: 'center', maxWidth: 440, padding: 24 }}
          className={`stack ${lr && imgUrl ? 'hidden' : ''}`.trim()}
        >
          <div id="t-empty-title" style={{ fontSize: 15, fontWeight: 600 }}>
            {t('emptyTitle')}
          </div>
          <p id="t-empty-desc" style={{ fontSize: 13, color: 'var(--fg-secondary)', margin: 0 }}>
            {t('emptyDesc')}
          </p>
          <div>
            <button
              id="btn-quick-render"
              type="button"
              className="btn btn-primary"
              onClick={() => void handleQuickRender()}
            >
              <PlayIcon />
              <span id="t-quick-render">{t('quickRender')}</span>
            </button>
          </div>
        </div>

        {imgUrl ? (
          <img
            id="live-img"
            src={resolveMediaUrl(imgUrl)}
            alt="Headless Blender Render"
            style={{ maxWidth: '100%', maxHeight: 540, objectFit: 'contain', display: 'block' }}
            draggable={false}
          />
        ) : (
          <img
            id="live-img"
            alt="Headless Blender Render"
            className="hidden"
            style={{ maxWidth: '100%', maxHeight: 540, objectFit: 'contain', display: 'block' }}
            draggable={false}
          />
        )}

        <PinOverlay id="live-pins-layer" tickets={activeStage?.tickets || []} />
      </div>
    </div>
  );
}

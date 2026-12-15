import { useEffect, useRef, type MouseEvent as ReactMouseEvent } from 'react';
import { useI18n } from '../../i18n/useI18n';
import { selectActiveStage, useServerStore } from '../../stores/serverStore';
import { useUiStore } from '../../stores/uiStore';
import { StudioAPI } from '../../transport/studioApi';
import { resolveMediaUrl } from '../../transport/urlResolver';
import { downloadStageOrLocalModel, triggerBlobDownload } from '../../utils/download';
import { PlayIcon } from '../icons/StudioIcons';
import { PinOverlay } from './PinOverlay';

const CAMERA_VIEWS: ReadonlyArray<{ id: string; zh: string; en: string }> = [
  { id: 'front', zh: '正面', en: 'Front' },
  { id: 'three_quarter', zh: '左前', en: 'Front L' },
  { id: 'left', zh: '左侧', en: 'Left' },
  { id: 'rear_left', zh: '左后', en: 'Rear L' },
  { id: 'back', zh: '背面', en: 'Back' },
  { id: 'rear_right', zh: '右后', en: 'Rear R' },
  { id: 'right', zh: '右侧', en: 'Right' },
  { id: 'front_right', zh: '右前', en: 'Front R' },
  { id: 'top', zh: '俯视', en: 'Top' },
  { id: 'bottom', zh: '仰视', en: 'Bottom' },
];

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
  const localGlb = useUiStore((s) => s.localGlb);
  const showToast = useUiStore((s) => s.showToast);

  const photoRef = useRef<HTMLDivElement | null>(null);
  const stripRef = useRef<HTMLDivElement | null>(null);

  const isVisible = centerMode === 'blender_live';
  const lr = activeStage?.latest_render || null;
  const availableKeys = CAMERA_VIEWS.filter((v) => Boolean(lr?.urls?.[v.id])).map((v) => v.id);
  const isLive = availableKeys.length > 0;
  const resolvedAngle = isLive
    ? availableKeys.includes(activeAngle)
      ? activeAngle
      : availableKeys[0]
    : activeAngle;
  const imgUrl = isLive && lr?.urls ? lr.urls[resolvedAngle] || '' : '';
  const sum = (lr?.summary || {}) as Record<string, unknown>;
  const busy = (serverState?.active_jobs || []).some(
    (j) => j.kind === 'blender_preview' && j.status === 'running',
  );

  const boundPath = String(activeStage?.asset_path || '').trim();
  const boundName = boundPath ? boundPath.split(/[\\/]/).pop() || 'model.glb' : '';
  const hasModel = Boolean(boundPath || localGlb);
  const modelName = boundName || localGlb?.name || '';

  const labelFor = (key: string) => {
    const found = CAMERA_VIEWS.find((v) => v.id === key);
    return found ? (isEn ? found.en : found.zh) : key;
  };

  useEffect(() => {
    if (isLive && !availableKeys.includes(activeAngle)) {
      setActiveAngle(availableKeys[0]);
    }
  }, [isLive, availableKeys.join(','), activeAngle, setActiveAngle]);

  useEffect(() => {
    const strip = stripRef.current;
    if (!strip || !isLive) return;
    const activeBtn = strip.querySelector<HTMLButtonElement>(`[data-ang="${resolvedAngle}"]`);
    if (
      activeBtn &&
      strip.clientWidth &&
      (activeBtn.offsetLeft < strip.scrollLeft ||
        activeBtn.offsetLeft + activeBtn.offsetWidth > strip.scrollLeft + strip.clientWidth)
    ) {
      strip.scrollLeft = activeBtn.offsetLeft - (strip.clientWidth - activeBtn.offsetWidth) / 2;
    }
  }, [resolvedAngle, isLive]);

  const stepView = (delta: number) => {
    if (availableKeys.length < 2) return;
    const idx = availableKeys.indexOf(resolvedAngle);
    const next = availableKeys[(idx + availableKeys.length + delta) % availableKeys.length];
    setActiveAngle(next);
  };

  const triggerRender = async (sourcePath?: string) => {
    try {
      await StudioAPI.renderBlender({
        stage_id: activeStage?.id,
        input_path: sourcePath !== undefined ? sourcePath : blenderInputPath.trim() || activeStage?.asset_path || '',
        res: 512,
        samples: 12,
        sync: false,
      });
      const fresh = await StudioAPI.getState();
      setServerState(fresh);
      showToast(isEn ? 'Headless Blender 10-view render dispatched' : '已启动无头 Blender 十视图实拍渲染');
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    }
  };

  const handleReshoot = () => {
    if (!lr) return;
    const isDemo = lr.source === 'procedural_open_demo';
    const path = isDemo ? '' : boundPath;
    if (!isDemo && (!path || path.split(/[\\/]/).pop() !== lr.source)) {
      showToast(
        isEn ? 'Choose the source file in the left panel.' : '原模型路径不匹配，请在左栏指定模型后实拍',
        true,
      );
      return;
    }
    void triggerRender(path);
  };

  const handleExportPhotoSet = async (archive: boolean) => {
    if (!lr || !isLive) return;
    const runId = lr.run_id || 'render';
    const path = archive ? `/api/renders/${encodeURIComponent(runId)}/views.zip` : lr.urls[resolvedAngle];
    if (!path) return;
    try {
      const blob = await StudioAPI.fetchRenderFile(path);
      const filename = archive ? `${runId}_views.zip` : `${runId}_${resolvedAngle}.png`;
      triggerBlobDownload(blob, filename);
      showToast(isEn ? `Saved ${filename}` : `已导出：${filename}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    }
  };

  const handleDownloadModel = async () => {
    try {
      const name = await downloadStageOrLocalModel({
        stageId: activeStage?.id,
        assetPath: activeStage?.asset_path,
        localGlb,
        isEn,
      });
      showToast(isEn ? `Downloading ${name}` : `正在下载模型：${name}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    }
  };

  const handleStageBoxClick = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (!pinMode) return;
    if ((e.target as HTMLElement | null)?.closest('button')) return;
    const photoRect = isLive && photoRef.current ? photoRef.current.getBoundingClientRect() : null;
    const rect =
      photoRect && photoRect.width > 0 && photoRect.height > 0
        ? photoRect
        : e.currentTarget.getBoundingClientRect();
    if (
      rect.width <= 0 ||
      rect.height <= 0 ||
      e.clientX < rect.left ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom
    ) {
      return;
    }
    const x = Math.round(((e.clientX - rect.left) / rect.width) * 100);
    const y = Math.round(((e.clientY - rect.top) / rect.height) * 100);
    setPendingPin({ x, y, pose: resolvedAngle });
  };

  const captionText = isLive
    ? `${labelFor(resolvedAngle)}  ${availableKeys.indexOf(resolvedAngle) + 1}/${availableKeys.length}`
    : isEn
      ? '10 views'
      : '十视图';

  return (
    <div
      id="panel-blender-live"
      className={`stack ${isVisible ? '' : 'hidden'}`.trim()}
      style={{ flex: 1, minHeight: 0, gap: 0 }}
    >
      <div className="sub-bar" id="live-toolbar">
        <div className="row" style={{ gap: 6 }}>
          <button
            type="button"
            id="live-prev"
            className="btn"
            disabled={availableKeys.length < 2}
            title={isEn ? 'Previous view' : '上一角度'}
            onClick={() => stepView(-1)}
          >
            ‹
          </button>
          <strong id="live-caption" aria-live="polite">
            {captionText}
          </strong>
          <button
            type="button"
            id="live-next"
            className="btn"
            disabled={availableKeys.length < 2}
            title={isEn ? 'Next view' : '下一角度'}
            onClick={() => stepView(1)}
          >
            ›
          </button>
        </div>
        <div className="row" style={{ gap: 6 }}>
          <button
            type="button"
            id="live-rerender"
            className={`btn ${isLive ? '' : 'hidden'}`.trim()}
            disabled={busy}
            onClick={handleReshoot}
          >
            {busy ? (isEn ? 'Rendering…' : '实拍中…') : isEn ? 'Reshoot 10' : '重拍十视图'}
          </button>
          <button
            type="button"
            id="live-download"
            className="btn"
            disabled={!isLive}
            onClick={() => void handleExportPhotoSet(false)}
          >
            {isEn ? 'Save PNG' : '导出 PNG'}
          </button>
          <button
            type="button"
            id="live-archive"
            className="btn"
            disabled={!isLive}
            title={isEn ? 'Original PNGs and topology report' : '原始 PNG 和拓扑报告，不含图钉'}
            onClick={() => void handleExportPhotoSet(true)}
          >
            {isEn ? 'All ZIP' : '整组 ZIP'}
          </button>
          <button
            type="button"
            id="live-download-model"
            className="btn btn-primary"
            disabled={!hasModel}
            title={
              hasModel
                ? isEn
                  ? `Download ${modelName}`
                  : `下载模型文件：${modelName}`
                : isEn
                  ? 'No bound or loaded 3D model on this stage yet'
                  : '当前阶段尚未挂载或载入 3D 模型'
            }
            onClick={() => void handleDownloadModel()}
          >
            {isEn ? 'Download Model' : '下载模型'}
          </button>
        </div>
      </div>

      <div className="viewport-box" id="live-stage-box" onClick={handleStageBoxClick}>
        <div
          id="live-empty"
          style={{ textAlign: 'center', maxWidth: 440, padding: 24 }}
          className={`stack ${isLive ? 'hidden' : ''}`.trim()}
        >
          <div id="t-empty-title" style={{ fontSize: 15, fontWeight: 600 }}>
            {t('emptyTitle')}
          </div>
          <p id="t-empty-desc" style={{ fontSize: 13, color: 'var(--fg-secondary)', margin: 0 }}>
            {isEn
              ? 'Click below to launch headless Blender (Cycles) in a separate process, render 10 orthographic views with topology telemetry, and place visual pin tickets directly on any angle.'
              : '点击下方按钮将真正跨进程拉起本机无头 Blender（Cycles），渲染十个角度并回传拓扑统计，之后可直接在实拍图上打图钉发给 Agent。'}
          </p>
          <div>
            <button
              id="btn-quick-render"
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={() => void triggerRender()}
            >
              <PlayIcon />
              <span id="t-quick-render">{isEn ? 'Render 10 Views' : '开始十视图实拍'}</span>
            </button>
          </div>
        </div>

        <div ref={photoRef} id="live-photo" className={isLive ? '' : 'hidden'}>
          {imgUrl ? (
            <img id="live-img" src={resolveMediaUrl(imgUrl)} alt={labelFor(resolvedAngle)} draggable={false} />
          ) : (
            <img id="live-img" alt="Headless Blender Render" className="hidden" draggable={false} />
          )}
          <PinOverlay id="live-pins-layer" tickets={activeStage?.tickets || []} />
        </div>
      </div>

      <div ref={stripRef} id="live-angle-tabs" role="group" aria-label="Camera views">
        {availableKeys.map((k) => (
          <button
            key={k}
            type="button"
            data-ang={k}
            aria-pressed={resolvedAngle === k}
            onClick={() => setActiveAngle(k)}
          >
            <img src={resolveMediaUrl(lr?.urls?.[k] || '')} alt="" />
            {labelFor(k)}
          </button>
        ))}
      </div>

      <div id="live-render-meta" className="mono sec-text">
        {isLive && lr
          ? `${lr.source || 'blender'} · ${sum.face_count || 0} faces (${sum.quad_pct || 0}% Quads) · Blender ${lr.blender_version || '-'} (${lr.cycles_device || 'CPU'}) · ${lr.elapsed_seconds ?? '-'}s`
          : busy
            ? t('blRendering')
            : t('noRenderYet')}
      </div>
    </div>
  );
}

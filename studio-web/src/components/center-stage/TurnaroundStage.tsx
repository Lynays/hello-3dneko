import { useState, type MouseEvent as ReactMouseEvent } from 'react';
import { useI18n } from '../../i18n/useI18n';
import { selectActiveStage, useServerStore } from '../../stores/serverStore';
import { useUiStore } from '../../stores/uiStore';
import { StudioAPI } from '../../transport/studioApi';
import { resolveMediaUrl } from '../../transport/urlResolver';
import { PinOverlay } from './PinOverlay';

export function TurnaroundStage() {
  const { lang, t } = useI18n();
  const isEn = lang === 'en';
  const serverState = useServerStore((s) => s.serverState);
  const setServerState = useServerStore((s) => s.setServerState);
  const activeStage = selectActiveStage(serverState);

  const centerMode = useUiStore((s) => s.centerMode);
  const setCenterMode = useUiStore((s) => s.setCenterMode);
  const pinMode = useUiStore((s) => s.pinMode);
  const setPendingPin = useUiStore((s) => s.setPendingPin);
  const setBoundModelingImages = useUiStore((s) => s.setBoundModelingImages);
  const modelingPromptDraft = useUiStore((s) => s.modelingPromptDraft);
  const setModelingPromptDraft = useUiStore((s) => s.setModelingPromptDraft);
  const showToast = useUiStore((s) => s.showToast);

  const [selectedView, setSelectedView] = useState('source');

  const isVisible = centerMode === 'turnaround2d';
  const bundle = activeStage?.turnaround_bundle || null;
  const views = Array.isArray(bundle?.views) ? bundle.views : [];
  const checks = Array.isArray(bundle?.preflight?.checks) ? bundle.preflight.checks : [];

  let activeUrl = bundle?.source_url || '';
  if (selectedView !== 'source') {
    const found = views.find((v) => v.role === selectedView);
    if (found?.url) activeUrl = found.url;
  }

  const stripItems = bundle
    ? [
        { role: 'source', label: isEn ? 'Source Sheet' : '三视图原图', url: bundle.source_url || '' },
        ...views.map((v) => {
          const role = v.role || v.view || 'view';
          const lbl =
            role === 'front'
              ? isEn
                ? 'Front 1024'
                : '正面 1024'
              : role === 'side'
                ? isEn
                  ? 'Side 1024'
                  : '侧面 1024'
                : role === 'back'
                  ? isEn
                    ? 'Back 1024'
                    : '背面 1024'
                  : v.name || v.label || role;
          return { role, label: lbl, url: v.url || '' };
        }),
      ]
    : [];

  const handleStageBoxClick = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (!pinMode) return;
    if ((e.target as HTMLElement | null)?.closest('button')) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const x = Math.round(((e.clientX - rect.left) / rect.width) * 100);
    const y = Math.round(((e.clientY - rect.top) / rect.height) * 100);
    setPendingPin({ x, y, pose: `2d_${selectedView}` });
  };

  const handleSendTo3D = async () => {
    if (!views.length) return;
    const paths = views.map((v) => String(v.path || '')).filter(Boolean);
    try {
      if (
        (serverState?.workflow_preset === 'modular_7' || serverState?.workflow_preset === 'agent_scratch') &&
        serverState?.stages?.m2_hidden
      ) {
        const updated = await StudioAPI.selectStage('m2_hidden');
        setServerState(updated);
        showToast(
          isEn
            ? 'Sent turnaround to M2 Hidden-Structure Completion'
            : '已将三视图送入 M2 补全隐藏结构',
        );
        return;
      }
      if (serverState?.stages?.s1_gen) {
        const updated = await StudioAPI.selectStage('s1_gen');
        setServerState(updated);
      }
      setBoundModelingImages(paths);
      if (bundle?.brief && !modelingPromptDraft.trim()) {
        setModelingPromptDraft(bundle.brief);
      }
      setCenterMode('blender_live');
      showToast(
        isEn
          ? `Loaded ${paths.length} slices into AI 3D console`
          : `已带入 ${paths.length} 张切片到 AI 3D 建模台`,
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    }
  };

  return (
    <div
      id="panel-turnaround2d"
      className={`stack ${isVisible ? '' : 'hidden'}`.trim()}
      style={{ flex: 1, gap: 0 }}
    >
      <div className="sub-bar" style={{ flexWrap: 'wrap', gap: 6 }}>
        <div id="ta-checks-bar" className="row" style={{ flexWrap: 'wrap', gap: 5 }}>
          {!bundle ? (
            <span className="sec-text" style={{ fontSize: 12 }}>
              {isEn
                ? 'Upload a turnaround PNG or generate via Agent / API to auto-slice & preflight.'
                : '上传三视图 PNG 或通过 Agent / API 生成，自动切片并检查纯白底与头脚对齐。'}
            </span>
          ) : (
            checks.map((c, idx) => (
              <span
                key={`${c.label}_${idx}`}
                className={`badge ${c.ok ? 'badge-ok' : 'badge-warn'} mono`.trim()}
                style={{ fontSize: 11 }}
              >
                {`${c.label}: ${c.val}`}
              </span>
            ))
          )}
        </div>

        <button
          id="btn-ta-send-3d"
          type="button"
          className={`btn btn-primary ${bundle && views.length > 0 ? '' : 'hidden'}`.trim()}
          style={{ padding: '4px 10px', fontSize: 12 }}
          onClick={() => void handleSendTo3D()}
        >
          {isEn ? 'Send Slices to AI 3D →' : '送入 AI 3D 建模 →'}
        </button>
      </div>

      <div
        className="viewport-box"
        id="ta-stage-box"
        style={{ flexDirection: 'column', gap: 10, padding: 12 }}
        onClick={handleStageBoxClick}
      >
        <div
          id="ta-empty"
          style={{ textAlign: 'center', maxWidth: 440, padding: 24 }}
          className={`stack ${bundle ? 'hidden' : ''}`.trim()}
        >
          <div id="t-ta-empty-title" style={{ fontSize: 15, fontWeight: 600 }}>
            {t('taEmptyTitle')}
          </div>
          <p id="t-ta-empty-desc" style={{ fontSize: 13, color: 'var(--fg-secondary)', margin: 0 }}>
            {t('taEmptyDesc')}
          </p>
        </div>

        <div
          id="ta-gallery"
          className={`stack ${bundle ? '' : 'hidden'}`.trim()}
          style={{ width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center', gap: 10 }}
        >
          {activeUrl ? (
            <img
              id="ta-main-img"
              src={resolveMediaUrl(activeUrl)}
              alt="2D Turnaround View"
              style={{
                maxWidth: '100%',
                maxHeight: 430,
                objectFit: 'contain',
                background: '#fff',
                borderRadius: 8,
                border: '1px solid var(--border)',
              }}
              draggable={false}
            />
          ) : (
            <img
              id="ta-main-img"
              alt="2D Turnaround View"
              className="hidden"
              draggable={false}
            />
          )}
          <div id="ta-slices-strip" className="row" style={{ flexWrap: 'wrap', justifyContent: 'center', gap: 6 }}>
            {stripItems.map((it) => (
              <button
                key={it.role}
                type="button"
                data-taview={it.role}
                className={`btn ${selectedView === it.role ? 'btn-active' : ''}`.trim()}
                style={{ padding: '4px 8px', display: 'flex', alignItems: 'center', gap: 6 }}
                onClick={() => setSelectedView(it.role)}
              >
                {it.url && (
                  <img
                    src={resolveMediaUrl(it.url)}
                    alt={it.label}
                    style={{
                      width: 28,
                      height: 28,
                      objectFit: 'contain',
                      background: '#fff',
                      borderRadius: 4,
                      border: '1px solid var(--border)',
                    }}
                  />
                )}
                <span style={{ fontSize: 11 }}>{it.label}</span>
              </button>
            ))}
          </div>
        </div>

        <PinOverlay id="ta-pins-layer" tickets={activeStage?.tickets || []} />
      </div>
    </div>
  );
}

import { useI18n } from '../../i18n/useI18n';
import { desktopBridge } from '../../platform/desktopBridge';
import { isCustomStageTitle, selectActiveStage, useServerStore } from '../../stores/serverStore';
import { useUiStore } from '../../stores/uiStore';

export function SnapshotsCard() {
  const { lang, t } = useI18n();
  const serverState = useServerStore((s) => s.serverState);
  const setBlenderInputPath = useUiStore((s) => s.setBlenderInputPath);
  const showToast = useUiStore((s) => s.showToast);

  const st = selectActiveStage(serverState);
  const snapshots = st?.snapshots || [];
  const isDesktop = desktopBridge.isDesktop();

  const tagText = st ? (isCustomStageTitle(st) ? st.title || st.short : st.short) : 'S1';

  return (
    <section className="panel-sec">
      <div className="sec-head">
        <div className="row" style={{ gap: 6 }}>
          <span className="frame-tag">SNAP</span>
          <h2 id="t-snaps" className="sec-title">
            {t('snaps')}
          </h2>
        </div>
        <span
          id="left-snap-tag"
          className="mono muted-text stage-text"
          style={{ fontSize: 12 }}
          title={st ? st.note || st.title || st.short : ''}
        >
          {tagText}
        </span>
      </div>
      <div id="left-snaps" className="stack" style={{ gap: 4 }}>
        {snapshots.length > 0 ? (
          snapshots.map((sn, idx) => {
            const name = String(sn.name || sn.label || sn.id || `snap-${idx + 1}`);
            const meta = String(sn.meta || sn.time || '');
            const isActive = Boolean(sn.active);
            const assetPath = typeof sn.asset_path === 'string' ? sn.asset_path : '';
            return (
              <div
                key={sn.id || `${name}-${idx}`}
                className={`list-item ${isActive ? 'active' : ''}`.trim()}
                style={{ cursor: assetPath ? 'pointer' : 'default' }}
                onClick={() => {
                  if (assetPath) {
                    setBlenderInputPath(assetPath);
                    showToast(
                      lang === 'en' ? `Loaded snapshot asset: ${name}` : `已载入快照资产路径：${name}`,
                    );
                  }
                }}
              >
                <div className="between" style={{ width: '100%', gap: 6 }}>
                  <span className="mono" style={{ fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {name}
                  </span>
                  <div className="row" style={{ gap: 4, flexShrink: 0 }}>
                    {isActive && <span className="badge badge-ok">{t('current')}</span>}
                    {isDesktop && assetPath && (
                      <button
                        type="button"
                        className="btn"
                        style={{ padding: '1px 6px', fontSize: 10 }}
                        onClick={(e) => {
                          e.stopPropagation();
                          void desktopBridge.openPathInOS(assetPath);
                        }}
                      >
                        {lang === 'en' ? 'Reveal' : '打开'}
                      </button>
                    )}
                  </div>
                </div>
                {meta && <span style={{ fontSize: 12, color: 'var(--fg-secondary)' }}>{meta}</span>}
              </div>
            );
          })
        ) : (
          <div className="left-empty-hint">
            {lang === 'en'
              ? 'No snapshots yet — saved after render or approval'
              : '暂无快照 · 实拍或验收后自动存档'}
          </div>
        )}
      </div>
    </section>
  );
}

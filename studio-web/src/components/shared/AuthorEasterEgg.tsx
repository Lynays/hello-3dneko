import { useEffect } from 'react';
import { version } from '../../../package.json';
import { useI18n } from '../../i18n/useI18n';
import { useUiStore } from '../../stores/uiStore';
import { fireTactileFeedback } from '../../utils/tactileFeedback';

export function spawnStarlightShower(): void {
  if (typeof document === 'undefined') return;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return;
  const layer = document.createElement('div');
  layer.className = 'st-egg-shower';
  layer.setAttribute('aria-hidden', 'true');
  const glyphs = ['✦', '★', '✧', '🐾', '⋆'];
  for (let i = 0; i < 26; i += 1) {
    const sp = document.createElement('span');
    sp.className = 'st-egg-spark';
    sp.textContent = glyphs[i % glyphs.length];
    sp.style.left = `${4 + Math.random() * 92}%`;
    sp.style.setProperty('--dur', `${1.6 + Math.random() * 1.4}s`);
    sp.style.setProperty('--dl', `${Math.random() * 0.45}s`);
    sp.style.setProperty('--drift', `${(Math.random() - 0.5) * 90}px`);
    sp.style.fontSize = `${12 + Math.round(Math.random() * 12)}px`;
    layer.append(sp);
  }
  document.body.append(layer);
  window.setTimeout(() => layer.remove(), 3400);
}

export function AuthorEasterEgg() {
  const { lang } = useI18n();
  const isEn = lang === 'en';
  const authorEggOpen = useUiStore((s) => s.authorEggOpen);
  const setAuthorEggOpen = useUiStore((s) => s.setAuthorEggOpen);
  const setCenterMode = useUiStore((s) => s.setCenterMode);
  const requestViewportMesh = useUiStore((s) => s.requestViewportMesh);
  const showToast = useUiStore((s) => s.showToast);

  useEffect(() => {
    if (!authorEggOpen) return;
    fireTactileFeedback(document.getElementById('btn-author-egg'), 'lift');
    spawnStarlightShower();
  }, [authorEggOpen]);

  return (
    <div
      id="st-author-egg-modal"
      className={`st-egg-backdrop ${authorEggOpen ? '' : 'hidden'}`.trim()}
      onClick={(e) => {
        if (e.target === e.currentTarget) setAuthorEggOpen(false);
      }}
    >
      <div className="st-egg-card" role="dialog" aria-modal="true" aria-label="GuanXuanCS Secret Card">
        <div className="st-egg-badge mono">{`★ SECRET EDITION · v${version} ★`}</div>
        <h3 className="st-egg-title">Hello 3DNeko Studio · BY GuanXuanCS</h3>
        <p className="st-egg-quote">
          「每一条干净的四边面布线、每一束老式小面包的高斯星尘，都藏着一只认真守在工作台旁的星光小猫。
          <br />
          感谢你打开这份空空如也的开源画布——去捏出属于你的世界吧。」
        </p>
        <div className="st-egg-meta mono">
          Crafted by GuanXuanCS · Starlight Neko Edition · Apache-2.0 + GPL Process Isolation
        </div>
        <div className="st-egg-actions">
          <button
            type="button"
            id="btn-egg-van"
            className="st-dr-pill-btn"
            onClick={() => {
              setAuthorEggOpen(false);
              setCenterMode('viewport3d');
              requestViewportMesh('vintage_van');
              showToast(
                isEn
                  ? '★ Easter Egg unlocked: Vintage Van entered WebGL2 viewport!'
                  : '★ 彩蛋解锁：老式小面包已驶入 WebGL2 视口！',
              );
            }}
          >
            {isEn ? 'Summon Vintage Van 3D' : '召唤老式小面包 3D'}
          </button>
          <button
            type="button"
            id="btn-egg-stars"
            className="st-dr-pill-btn"
            onClick={(e) => {
              fireTactileFeedback(e.currentTarget, 'key');
              spawnStarlightShower();
            }}
          >
            {isEn ? 'More Starlight ✦' : '再撒一把星光 ✦'}
          </button>
          <button
            type="button"
            id="btn-egg-close"
            className="btn btn-primary"
            onClick={() => setAuthorEggOpen(false)}
          >
            {isEn ? 'Close' : '收进星盒'}
          </button>
        </div>
      </div>
    </div>
  );
}

import { useCallback, useEffect, useRef, useState } from 'react';
import { useI18n } from '../../i18n/useI18n';
import { desktopBridge } from '../../platform/desktopBridge';
import { useServerStore } from '../../stores/serverStore';
import { useUiStore } from '../../stores/uiStore';
import { StudioAPI } from '../../transport/studioApi';
import type { GlossaryCategoryInfo, GlossarySearchResponse } from '../../types/studio';
import { insertTextIntoBestTarget } from '../../utils/glossaryInsert';

const DOMAIN_EN_MAP: Record<string, string> = {
  '3D管线': '3D Pipeline',
  '生图': '2D Gen',
  '引擎': 'Engine',
  '渲染': 'Rendering',
  '着色': 'Shading',
  '通用': 'General',
  '材质': 'Materials',
  '灯光': 'Lighting',
  '几何': 'Geometry',
};

function domainBadgeClass(domain: string): string {
  if (domain === '3D管线') return 'badge-ok';
  if (domain === '生图') return 'badge-warn';
  return '';
}

export function GlossaryTab() {
  const { lang, t } = useI18n();
  const isEn = lang === 'en';
  const transportReady = useServerStore((s) => s.transportReady || Boolean(s.serverState));
  const rightTab = useUiStore((s) => s.rightTab);
  const glossaryQuery = useUiStore((s) => s.glossaryQuery);
  const glossaryOpenNonce = useUiStore((s) => s.glossaryOpenNonce);
  const showToast = useUiStore((s) => s.showToast);

  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [domain, setDomain] = useState('');
  const [data, setData] = useState<GlossarySearchResponse | null>(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const initialLoadedRef = useRef(false);

  const isVisible = rightTab === 'glossary';

  const fetchGlossary = useCallback(
    async (qVal: string, catVal: string, domVal: string) => {
      const params = new URLSearchParams();
      if (qVal) params.set('q', qVal);
      if (catVal) params.set('category', catVal);
      if (domVal) params.set('domain', domVal);
      params.set('limit', '60');
      try {
        const res = await StudioAPI.searchGlossary(params);
        setData(res);
      } catch (err) {
        showToast(err instanceof Error ? err.message : String(err), true);
      }
    },
    [showToast],
  );

  // Initial catalog fetch waits until transport (initBackend/configureTransport or serverState) is ready
  useEffect(() => {
    if (!transportReady || initialLoadedRef.current) return;
    initialLoadedRef.current = true;
    void fetchGlossary('', '', '');
  }, [transportReady, fetchGlossary]);

  // Triggered when openGlossary(query) is invoked via shortcut (K), metric `?`, or N1/PinComposer
  useEffect(() => {
    if (glossaryOpenNonce === 0 || !transportReady) return;
    setQuery(glossaryQuery);
    setCategory('');
    setDomain('');
    void fetchGlossary(glossaryQuery, '', '');
    const timer = setTimeout(() => searchInputRef.current?.focus(), 40);
    return () => clearTimeout(timer);
  }, [glossaryOpenNonce, glossaryQuery, transportReady, fetchGlossary]);

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  const domainLabel = (d: string) => (isEn ? DOMAIN_EN_MAP[d] || d : d);

  const categories = Array.isArray(data?.categories) ? data.categories : [];
  const domains = Array.isArray(data?.domains) ? data.domains : [];
  const presets = Array.isArray(data?.presets) ? data.presets : [];
  const items = Array.isArray(data?.items) ? data.items : [];

  return (
    <div
      id="rpanel-glossary"
      className={`panel-sec stack ${isVisible ? '' : 'hidden'}`.trim()}
      style={{ flex: 1, minHeight: 0, gap: 8 }}
    >
      <div className="frame-box">
        <div className="between">
          <div className="row" style={{ gap: 6 }}>
            <span className="frame-tag frame-tag-accent">N1</span>
            <h3 id="t-glossary-title" className="sec-title">
              {t('glossaryTitle')}
            </h3>
          </div>
          <span id="glossary-count-badge" className="badge mono">
            {data ? `${data.matched} / ${data.total_catalog}` : '125'}
          </span>
        </div>

        <input
          ref={searchInputRef}
          id="glossary-search"
          className="input"
          placeholder={t('glossarySearchPh')}
          value={query}
          onChange={(e) => {
            const next = e.target.value;
            setQuery(next);
            if (debounceRef.current) clearTimeout(debounceRef.current);
            debounceRef.current = setTimeout(() => {
              void fetchGlossary(next.trim(), category, domain);
            }, 120);
          }}
        />

        <select
          id="glossary-cat-select"
          className="select"
          value={category}
          onChange={(e) => {
            const nextCat = e.target.value;
            setCategory(nextCat);
            void fetchGlossary(query.trim(), nextCat, domain);
          }}
        >
          <option value="">{isEn ? 'All 10 Categories' : '全部 10 大分类'}</option>
          {categories.map((c, idx) => {
            if (typeof c === 'string') {
              return (
                <option key={c} value={c}>
                  {c}
                </option>
              );
            }
            const cat = c as GlossaryCategoryInfo;
            return (
              <option key={cat.id} value={cat.id}>
                {`${cat.index ?? idx + 1}. ${isEn ? cat.title_en : cat.title_zh}`}
              </option>
            );
          })}
        </select>

        <div id="glossary-domain-pills" className="row" style={{ flexWrap: 'wrap', gap: 4 }}>
          <button
            type="button"
            data-gdom=""
            className={`btn ${domain === '' ? 'btn-active' : ''}`.trim()}
            style={{ padding: '3px 8px', fontSize: 11 }}
            onClick={() => {
              setDomain('');
              void fetchGlossary(query.trim(), category, '');
            }}
          >
            {isEn ? 'All' : '全部'}
          </button>
          {domains.map((d) => (
            <button
              key={d}
              type="button"
              data-gdom={d}
              className={`btn ${domain === d ? 'btn-active' : ''}`.trim()}
              style={{ padding: '3px 8px', fontSize: 11 }}
              onClick={() => {
                setDomain(d);
                void fetchGlossary(query.trim(), category, d);
              }}
            >
              {domainLabel(d)}
            </button>
          ))}
        </div>
      </div>

      <div className="frame-box">
        <div className="row" style={{ gap: 6 }}>
          <span className="frame-tag">COMBO</span>
          <span id="t-combo-title" style={{ fontSize: 11, color: 'var(--fg-secondary)' }}>
            {t('comboTitle')}
          </span>
        </div>
        <div id="glossary-presets" className="row" style={{ flexWrap: 'wrap', gap: 4 }}>
          {presets.map((p, idx) => {
            const tpl = String(p.prompt_template || p.snippet || '');
            const lbl = isEn
              ? String(p.title_en || p.label_en || p.id || idx)
              : String(p.title_zh || p.label_zh || p.id || idx);
            return (
              <button
                key={p.id || `preset_${idx}`}
                type="button"
                data-gpreset={p.id || ''}
                className="btn"
                style={{ padding: '4px 8px', fontSize: 11, textAlign: 'left' }}
                title={tpl}
                onClick={() => insertTextIntoBestTarget(tpl)}
              >
                {`+ ${lbl}`}
              </button>
            );
          })}
        </div>
      </div>

      <div className="frame-box" style={{ flex: 1, minHeight: 0 }}>
        <div
          id="glossary-list"
          className="stack"
          style={{ gap: 6, flex: '1 1 0', minHeight: 240, overflowY: 'auto' }}
        >
          {items.length === 0 ? (
            <div
              style={{
                fontSize: 12,
                color: 'var(--fg-secondary)',
                padding: 12,
                border: '1px dashed var(--border)',
                borderRadius: 8,
              }}
            >
              {isEn
                ? 'No matching terms found. Try visual cues like sheen, shimmer, or manifold.'
                : '没有找到匹配词条，试试搜“塑料”“闪烁”“穿模”“白底”或英文术语。'}
            </div>
          ) : (
            items.map((item, idx) => {
              const token = String(item.prompt_token || item.prompt_snippet || item.term_en || '');
              const visual = String(item.visual_cue || item.definition_zh || item.definition_en || '');
              const mech = String(item.mechanism || '');
              return (
                <div key={item.id || `${item.term_en}_${idx}`} className="ticket-item" style={{ gap: 5 }}>
                  <div className="between" style={{ alignItems: 'flex-start', gap: 6 }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--fg)' }}>
                        {item.term_en}
                      </div>
                      {item.term_zh && (
                        <div style={{ fontSize: 11, color: 'var(--fg-secondary)' }}>{item.term_zh}</div>
                      )}
                    </div>
                    <span
                      className={`badge ${domainBadgeClass(item.domain)}`.trim()}
                      style={{ fontSize: 10, padding: '1px 6px', flexShrink: 0 }}
                    >
                      {domainLabel(item.domain)}
                    </span>
                  </div>

                  {visual && (
                    <div style={{ fontSize: 12, color: 'var(--fg)' }}>
                      <strong>{isEn ? 'Visual:' : '画面表现：'}</strong>
                      {visual}
                    </div>
                  )}
                  {mech && (
                    <div style={{ fontSize: 11, color: 'var(--fg-secondary)' }}>
                      <strong>{isEn ? 'Mechanism:' : '核心机制：'}</strong>
                      {mech}
                    </div>
                  )}
                  {item.qa_hint && (
                    <div style={{ fontSize: 11, color: 'var(--primary)' }}>
                      <strong>3DNeko：</strong>
                      {item.qa_hint}
                    </div>
                  )}

                  <div className="row" style={{ justifyContent: 'flex-end', gap: 6, marginTop: 2 }}>
                    <button
                      type="button"
                      data-gins={token}
                      className="btn btn-primary"
                      style={{ padding: '2px 8px', fontSize: 11 }}
                      onClick={() => insertTextIntoBestTarget(token)}
                    >
                      {isEn ? 'Insert' : '插入当前框'}
                    </button>
                    <button
                      type="button"
                      data-gcopy={item.term_en}
                      className="btn"
                      style={{ padding: '2px 8px', fontSize: 11 }}
                      onClick={() => {
                        void desktopBridge.copyText(item.term_en).then((ok) => {
                          showToast(
                            ok
                              ? isEn
                                ? `Copied: ${item.term_en}`
                                : `已复制：${item.term_en}`
                              : isEn
                                ? 'Clipboard unavailable'
                                : '剪贴板不可用',
                            !ok,
                          );
                        });
                      }}
                    >
                      {isEn ? 'Copy EN' : '复制英文'}
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

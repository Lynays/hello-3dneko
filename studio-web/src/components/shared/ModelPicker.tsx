import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useI18n } from '../../i18n/useI18n';
import { useServerStore } from '../../stores/serverStore';
import { useUiStore } from '../../stores/uiStore';
import { StudioAPI } from '../../transport/studioApi';
import type { Lang, StudioAgent } from '../../types/studio';
import { RotateIcon } from '../icons/StudioIcons';

export const EFFORT_LEVELS = [
  { id: '', zh: '自动', en: 'Auto' },
  { id: 'low', zh: '低思考', en: 'Low' },
  { id: 'medium', zh: '中思考', en: 'Medium' },
  { id: 'high', zh: '高思考', en: 'High' },
  { id: 'xhigh', zh: '极高', en: 'Max' },
] as const;

export function effortLabel(val: string | undefined, lang: Lang): string {
  const found = EFFORT_LEVELS.find((e) => e.id === (val || '')) || EFFORT_LEVELS[0];
  return lang === 'en' ? found.en : found.zh;
}

export interface ModelMeta {
  num: string;
  sym: string;
  rgb: string;
  fam: string;
}

export function resolveModelMeta(modelId: string): ModelMeta {
  const id = String(modelId || '').toLowerCase();
  if (!id) return { num: '00', sym: 'Auto', rgb: '90, 148, 248', fam: 'Default' };
  const verMatch = id.match(/(\d+(?:[.-]\d+)?)/);
  const ver = verMatch ? verMatch[1].replace('-', '.') : 'ID';
  if (id.includes('hydrogen')) return { num: '01', sym: 'H', rgb: '56, 189, 248', fam: 'Gemini 4' };
  if (id.includes('carbon')) return { num: '06', sym: 'C', rgb: '90, 148, 248', fam: 'Gemini 4' };
  if (id.includes('neon')) return { num: '10', sym: 'Ne', rgb: '236, 126, 82', fam: 'Gemini 4' };
  if (id.includes('argon')) return { num: '18', sym: 'Ar', rgb: '150, 116, 246', fam: 'Gemini 4' };
  if (id.includes('flash') && id.includes('gemini')) return { num: ver, sym: 'Fl', rgb: '56, 189, 248', fam: 'Gemini Flash' };
  if (id.includes('sol')) return { num: ver, sym: 'Sol', rgb: '56, 189, 248', fam: 'GPT-6' };
  if (id.includes('astra')) return { num: ver, sym: 'Ast', rgb: '90, 148, 248', fam: 'GPT-6' };
  if (id.includes('terra')) return { num: ver, sym: 'Ter', rgb: '236, 126, 82', fam: 'GPT-6' };
  if (id.includes('luna')) return { num: ver, sym: 'Lun', rgb: '150, 116, 246', fam: 'GPT-6' };
  if (id.includes('opus')) return { num: ver, sym: 'Op', rgb: '224, 138, 91', fam: 'Claude' };
  if (id.includes('sonnet')) return { num: ver, sym: 'So', rgb: '236, 126, 82', fam: 'Claude' };
  if (id.includes('haiku')) return { num: ver, sym: 'Ha', rgb: '56, 189, 248', fam: 'Claude' };
  if (id.includes('fable')) return { num: ver, sym: 'Fa', rgb: '150, 116, 246', fam: 'Claude' };
  if (id.includes('deepseek')) return { num: ver, sym: 'DS', rgb: '52, 211, 153', fam: 'DeepSeek' };
  return { num: ver, sym: id.slice(0, 3).toUpperCase(), rgb: '150, 116, 246', fam: 'Custom' };
}

export interface ModelPickerProps {
  variant?: 'default' | 'onboarding';
  agent: StudioAgent | null;
  activeModel: string;
  activeEffort: string;
}

export function ModelPicker({ variant = 'default', agent, activeModel, activeEffort }: ModelPickerProps) {
  const { lang, t } = useI18n();
  const setServerState = useServerStore((s) => s.setServerState);
  const showToast = useUiStore((s) => s.showToast);

  const [customInput, setCustomInput] = useState('');
  const [draggingIdx, setDraggingIdx] = useState<number | null>(null);
  const [probing, setProbing] = useState(false);
  const effortRequest = useRef(0);
  const isPointerDraggingRef = useRef(false);
  const draggingIdxRef = useRef<number | null>(null);

  useEffect(() => {
    // Reset local drag state when switching active agent
    effortRequest.current++;
    isPointerDraggingRef.current = false;
    draggingIdxRef.current = null;
    setDraggingIdx(null);
  }, [agent?.id]);

  const { shown, probedSet } = useMemo(() => {
    if (!agent) return { shown: [] as string[], probedSet: new Set<string>() };
    const probed = Array.isArray(agent.probed_models) ? agent.probed_models.filter(Boolean) : [];
    const pSet = new Set(probed);
    const rawModels = (Array.isArray(agent.models) ? agent.models : []).filter(Boolean);
    const deduped: string[] = [];
    for (const m of ['', ...probed, ...rawModels]) {
      if (!deduped.includes(m)) deduped.push(m);
    }
    if (activeModel && !deduped.includes(activeModel)) deduped.push(activeModel);
    return { shown: deduped.slice(0, 14), probedSet: pSet };
  }, [agent, activeModel]);

  if (!agent) return null;

  const meta = resolveModelMeta(activeModel);
  const serverEffIdx = Math.max(
    0,
    EFFORT_LEVELS.findIndex((e) => e.id === (activeEffort || '')),
  );
  const displayIdx = draggingIdx !== null ? draggingIdx : serverEffIdx;
  const displayEffort = EFFORT_LEVELS[displayIdx] || EFFORT_LEVELS[0];

  const effTitle = lang === 'en' ? 'Thinking Effort' : '思考强度';
  const modelTitle = lang === 'en' ? 'Model' : '模型选择';
  const customPh = lang === 'en' ? 'Custom model ID...' : '自定义模型 ID...';
  const probeLbl = t('probeModelsBtn');

  const commitEffort = async (idx: number) => {
    const request = ++effortRequest.current;
    // Keep the thumb at the released detent while the preference is saved.
    setDraggingIdx(idx);
    const lv = EFFORT_LEVELS[idx] || EFFORT_LEVELS[0];
    try {
      const updated = await StudioAPI.setPreferences({ agent_id: agent.id, effort: lv.id });
      if (request === effortRequest.current) setServerState(updated);
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    } finally {
      if (request === effortRequest.current && draggingIdxRef.current === null) setDraggingIdx(null);
    }
  };

  const handleSelectModel = async (modelId: string) => {
    try {
      const updated = await StudioAPI.setPreferences({ agent_id: agent.id, model: modelId });
      setServerState(updated);
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    }
  };

  const applyCustomModel = async () => {
    const val = customInput.trim();
    if (!val) return;
    await handleSelectModel(val);
  };

  const handleProbeModels = async () => {
    setProbing(true);
    try {
      const res = await StudioAPI.probeModels();
      setServerState(res.state);
      const total = Object.values(res.probed || {}).reduce((acc, arr) => acc + (arr ? arr.length : 0), 0);
      showToast(lang === 'en' ? `Probed ${total} local models` : `已探针发现 ${total} 个本机配置模型`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    } finally {
      setProbing(false);
    }
  };

  const releasePointerDrag = () => {
    if (!isPointerDraggingRef.current) return;
    isPointerDraggingRef.current = false;
    const finalIdx = draggingIdxRef.current;
    draggingIdxRef.current = null;
    if (finalIdx !== null) {
      void commitEffort(finalIdx);
    }
  };

  return (
    <div className={`prism-panel ${variant === 'onboarding' ? 'ob-picker' : ''}`} style={{ '--fill': `${displayIdx * 25}%`, '--prism-rgb': meta.rgb } as CSSProperties}>
      <div className="prism-top-row">
        <div className="row" style={{ gap: 6, minWidth: 0 }}>
          <span className="frame-tag">{modelTitle}</span>
          <span className="mono prism-active-name" style={{ fontSize: 12, fontWeight: 700, color: 'var(--fg)' }}>
            {activeModel || t('modelDefault')}
          </span>
          <span className="badge mono prism-active-eff" style={{ fontSize: 10, padding: '1px 6px' }}>
            {effTitle}: {effortLabel(displayEffort.id, lang)}
          </span>
        </div>
        <div className="row" style={{ gap: 6 }}>
          <div className="prism-custom-inline">
            <input
              type="text"
              className="input mono prism-custom-input"
              placeholder={customPh}
              value={customInput}
              onChange={(e) => setCustomInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  void applyCustomModel();
                }
              }}
            />
            <button
              type="button"
              className="btn prism-custom-apply"
              style={{ padding: '4px 8px', fontSize: 11 }}
              onClick={() => void applyCustomModel()}
            >
              {lang === 'en' ? 'Apply' : '应用'}
            </button>
          </div>
          <button
            type="button"
            className="btn prism-probe-btn"
            style={{ padding: '4px 8px', fontSize: 11 }}
            title={probeLbl}
            disabled={probing}
            onClick={() => void handleProbeModels()}
          >
            <RotateIcon />
            <span>{lang === 'en' ? 'Probe' : '刷新'}</span>
          </button>
        </div>
      </div>

      <div className="model-strip-row">
        <div className="model-strip">
          {shown.map((m) => {
            const tm = resolveModelMeta(m);
            const sel = m === (activeModel || '');
            const isProbed = Boolean(m && probedSet.has(m));
            const label = m || (lang === 'en' ? 'Default (Local)' : '本地默认');
            return (
              <button
                key={m || '__default__'}
                type="button"
                data-pm={m}
                aria-pressed={sel}
                className={`model-chip ${sel ? 'is-selected' : ''}`.trim()}
                style={{ '--tile-rgb': tm.rgb } as CSSProperties}
                title={label}
                onClick={() => void handleSelectModel(m)}
              >
                <span className="model-chip-dot" />
                <span>{label}</span>
                {isProbed && <span className="prism-probed-dot" title="Detected on host" />}
              </button>
            );
          })}
        </div>
      </div>

      <div className="effort-inline">
        <span className="frame-tag">{effTitle}</span>
        <div className="effort-slider-col">
          {variant === 'onboarding' && (
            <div className="ob-effort" aria-hidden="true"
              style={{ '--effort-ratio': displayIdx / (EFFORT_LEVELS.length - 1) } as CSSProperties}>
              <div className="ob-effort-track"><div className="ob-effort-fill" /></div>
              <div className="ob-effort-thumb" />
            </div>
          )}
          <input
            type="range"
            className="effort-slider"
            min={0}
            max={EFFORT_LEVELS.length - 1}
            step={1}
            value={displayIdx}
            aria-valuetext={effortLabel(displayEffort.id, lang)}
            aria-label={effTitle}
            onPointerDown={() => {
              isPointerDraggingRef.current = true;
            }}
            onMouseDown={() => {
              isPointerDraggingRef.current = true;
            }}
            onTouchStart={() => {
              isPointerDraggingRef.current = true;
            }}
            onChange={(e) => {
              const idx = Number(e.target.value);
              if (isPointerDraggingRef.current) {
                draggingIdxRef.current = idx;
                setDraggingIdx(idx);
              } else {
                void commitEffort(idx);
              }
            }}
            onPointerCancel={releasePointerDrag}
            onPointerUp={releasePointerDrag}
            onMouseUp={releasePointerDrag}
            onTouchEnd={releasePointerDrag}
            onBlur={releasePointerDrag}
          />
          <div className="effort-ticks">
            {EFFORT_LEVELS.map((lv, i) => (
              <button
                key={lv.id || 'auto'}
                type="button"
                data-pe={lv.id}
                className={`effort-tick-btn ${i === displayIdx ? 'is-active' : ''}`.trim()}
                onClick={() => {
                  draggingIdxRef.current = null;
                  void commitEffort(i);
                }}
              >
                {lang === 'en' ? lv.en : lv.zh}
              </button>
            ))}
          </div>
        </div>
        <span
          className="badge mono effort-val-badge"
          style={{ fontSize: 11, minWidth: 56, justifyContent: 'center' }}
        >
          {effortLabel(displayEffort.id, lang)}
        </span>
      </div>
    </div>
  );
}

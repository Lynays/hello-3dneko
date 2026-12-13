/* Hello 3DNeko Studio — Shared Compact Model Picker & Thinking Effort Slider Module */

import { StudioAPI } from '../core/api.js';
import { escHtml, renderAll, t, toast, ui } from '../core/store.js';

export const EFFORT_LEVELS = [
  { id: '', zh: '自动', en: 'Auto' },
  { id: 'low', zh: '低思考', en: 'Low' },
  { id: 'medium', zh: '中思考', en: 'Medium' },
  { id: 'high', zh: '高思考', en: 'High' },
  { id: 'xhigh', zh: '极高', en: 'Max' },
];

const _pickerStates = new WeakMap();

function getPickerState(mountEl, agentId) {
  let st = _pickerStates.get(mountEl);
  if (!st) {
    st = {
      agentId,
      isPointerDragging: false,
      draggingIdx: null,
      pointerIdx: null,
      effortRequest: 0,
      probing: false,
    };
    _pickerStates.set(mountEl, st);
  } else if (st.agentId !== agentId) {
    st.agentId = agentId;
    st.effortRequest++;
    st.isPointerDragging = false;
    st.draggingIdx = null;
    st.pointerIdx = null;
  }
  return st;
}

export function effortLabel(val) {
  const found = EFFORT_LEVELS.find((e) => e.id === (val || '')) || EFFORT_LEVELS[0];
  return ui.lang === 'en' ? found.en : found.zh;
}

export function resolveModelMeta(modelId) {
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

function updateEffortDom(mountEl, displayIdx, effTitle, forceSlider = false) {
  const lv = EFFORT_LEVELS[displayIdx] || EFFORT_LEVELS[0];
  const label = ui.lang === 'en' ? lv.en : lv.zh;
  const panel = mountEl.querySelector('.prism-panel');
  if (panel) panel.style.setProperty('--fill', `${displayIdx * 25}%`);
  const activeEffPill = mountEl.querySelector('.prism-active-eff');
  if (activeEffPill) activeEffPill.textContent = `${effTitle}: ${label}`;
  const obEffort = mountEl.querySelector('.ob-effort');
  if (obEffort) {
    obEffort.style.setProperty('--effort-ratio', String(displayIdx / (EFFORT_LEVELS.length - 1)));
  }
  const sl = mountEl.querySelector('.effort-slider');
  if (sl) {
    if (forceSlider || document.activeElement !== sl) sl.value = String(displayIdx);
    sl.setAttribute('aria-valuetext', label);
  }
  const vb = mountEl.querySelector('.effort-val-badge');
  if (vb) vb.textContent = label;
  mountEl.querySelectorAll('.effort-tick-btn').forEach((tb, idx) => {
    tb.classList.toggle('is-active', idx === displayIdx);
  });
}

export function renderModelPicker(mountEl, ag, activeModel, activeEffort, opts = {}) {
  if (!mountEl || !ag) return;
  const variant = opts.variant === 'onboarding' ? 'onboarding' : 'default';
  const isOnboarding = variant === 'onboarding';
  const state = getPickerState(mountEl, ag.id);

  const meta = resolveModelMeta(activeModel);
  const probed = Array.isArray(ag.probed_models) ? ag.probed_models.filter(Boolean) : [];
  const probedSet = new Set(probed);
  const rawModels = (Array.isArray(ag.models) ? ag.models : []).filter(Boolean);
  const deduped = [];
  for (const m of ['', ...probed, ...rawModels]) {
    if (!deduped.includes(m)) deduped.push(m);
  }
  if (activeModel && !deduped.includes(activeModel)) deduped.push(activeModel);
  const shown = deduped.slice(0, 14);

  const serverEffIdx = Math.max(0, EFFORT_LEVELS.findIndex((e) => e.id === (activeEffort || '')));
  const displayIdx = state.draggingIdx !== null ? state.draggingIdx : serverEffIdx;
  const displayEffort = EFFORT_LEVELS[displayIdx] || EFFORT_LEVELS[0];
  const effTitle = ui.lang === 'en' ? 'Thinking Effort' : '思考强度';
  const modelTitle = ui.lang === 'en' ? 'Model' : '模型选择';
  const customPh = ui.lang === 'en' ? 'Custom model ID...' : '自定义模型 ID...';
  const probeLbl = t('probeModelsBtn');
  const structKey = `${variant}|${ag.id}|${ui.lang}|${shown.join(',')}`;

  // In-place fast update preserves slider focus, drag state, and keycap lift/sink transitions.
  if (mountEl.dataset.structKey === structKey && mountEl.querySelector('.effort-slider')) {
    const panel = mountEl.querySelector('.prism-panel');
    if (panel) panel.style.setProperty('--prism-rgb', meta.rgb);
    const activeNameEl = mountEl.querySelector('.prism-active-name');
    if (activeNameEl) activeNameEl.textContent = activeModel || t('modelDefault');
    mountEl.querySelectorAll('[data-pm]').forEach((b) => {
      const sel = (b.dataset.pm || '') === (activeModel || '');
      b.classList.toggle('is-selected', sel);
      b.setAttribute('aria-pressed', String(sel));
    });
    updateEffortDom(mountEl, displayIdx, effTitle, false);
    const probeBtn = mountEl.querySelector('.prism-probe-btn');
    if (probeBtn) probeBtn.disabled = state.probing;
    return;
  }
  mountEl.dataset.structKey = structKey;

  const ratio = displayIdx / (EFFORT_LEVELS.length - 1);
  mountEl.innerHTML = `
    <div class="prism-panel${isOnboarding ? ' ob-picker' : ''}" style="--fill:${displayIdx * 25}%;--prism-rgb:${meta.rgb};">
      <div class="prism-top-row">
        <div class="row" style="gap:6px;min-width:0">
          <span class="frame-tag">${modelTitle}</span>
          <span class="mono prism-active-name" style="font-size:12px;font-weight:700;color:var(--fg)">${escHtml(activeModel || t('modelDefault'))}</span>
          <span class="badge mono prism-active-eff" style="font-size:10px;padding:1px 6px">${escHtml(effTitle)}: ${escHtml(effortLabel(displayEffort.id))}</span>
        </div>
        <div class="row" style="gap:6px">
          <div class="prism-custom-inline">
            <input type="text" class="input mono prism-custom-input" placeholder="${customPh}" />
            <button type="button" class="btn prism-custom-apply" style="padding:4px 8px;font-size:11px">${ui.lang === 'en' ? 'Apply' : '应用'}</button>
          </div>
          <button type="button" class="btn prism-probe-btn" style="padding:4px 8px;font-size:11px" title="${probeLbl}"${state.probing ? ' disabled' : ''}>
            <svg class="ic ic-sm ic-rot" viewBox="0 0 24 24"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg>
            <span>${ui.lang === 'en' ? 'Probe' : '刷新'}</span>
          </button>
        </div>
      </div>

      <div class="model-strip-row">
        <div class="model-strip">
          ${shown.map((m) => {
            const tm = resolveModelMeta(m);
            const sel = m === (activeModel || '');
            const isProbed = m && probedSet.has(m);
            const label = m || (ui.lang === 'en' ? 'Default (Local)' : '本地默认');
            return `
              <button type="button" data-pm="${escHtml(m)}" aria-pressed="${sel}" class="model-chip ${sel ? 'is-selected' : ''}" style="--tile-rgb:${tm.rgb};" title="${escHtml(label)}">
                <span class="model-chip-dot"></span>
                <span>${escHtml(label)}</span>
                ${isProbed ? '<span class="prism-probed-dot" title="Detected on host"></span>' : ''}
              </button>
            `;
          }).join('')}
        </div>
      </div>

      <div class="effort-inline">
        <span class="frame-tag">${effTitle}</span>
        <div class="effort-slider-col">
          ${isOnboarding ? `
            <div class="ob-effort" aria-hidden="true" style="--effort-ratio:${ratio}">
              <div class="ob-effort-track"><div class="ob-effort-fill"></div></div>
              <div class="ob-effort-thumb"></div>
            </div>
          ` : ''}
          <input type="range" class="effort-slider" min="0" max="${EFFORT_LEVELS.length - 1}" step="1" value="${displayIdx}" aria-valuetext="${escHtml(effortLabel(displayEffort.id))}" aria-label="${escHtml(effTitle)}" />
          <div class="effort-ticks">
            ${EFFORT_LEVELS.map((lv, i) => `
              <button type="button" data-pe="${lv.id}" class="effort-tick-btn ${i === displayIdx ? 'is-active' : ''}">${ui.lang === 'en' ? lv.en : lv.zh}</button>
            `).join('')}
          </div>
        </div>
        <span class="badge mono effort-val-badge" style="font-size:11px;min-width:56px;justify-content:center">${escHtml(effortLabel(displayEffort.id))}</span>
      </div>
    </div>
  `;

  const selectModel = async (modelId) => {
    try {
      const updated = await StudioAPI.setPreferences({ agent_id: ag.id, model: modelId });
      ui.serverState = updated;
      renderAll();
    } catch (e) {
      toast(e.message, true);
    }
  };

  const commitEffort = async (idx) => {
    const request = ++state.effortRequest;
    // Keep the thumb at the released detent while the preference is saved.
    state.draggingIdx = idx;
    updateEffortDom(mountEl, idx, ui.lang === 'en' ? 'Thinking Effort' : '思考强度', true);
    const lv = EFFORT_LEVELS[idx] || EFFORT_LEVELS[0];
    try {
      const updated = await StudioAPI.setPreferences({ agent_id: ag.id, effort: lv.id });
      if (request === state.effortRequest) {
        ui.serverState = updated;
        renderAll();
      }
    } catch (e) {
      toast(e.message, true);
    } finally {
      if (request === state.effortRequest && state.pointerIdx === null) {
        state.draggingIdx = null;
      }
    }
  };

  mountEl.querySelectorAll('[data-pm]').forEach((b) => {
    b.addEventListener('click', () => { void selectModel(b.dataset.pm || ''); });
  });

  const slider = mountEl.querySelector('.effort-slider');
  if (slider) {
    const startPointerDrag = () => { state.isPointerDragging = true; };
    const releasePointerDrag = () => {
      if (!state.isPointerDragging) return;
      state.isPointerDragging = false;
      const finalIdx = state.pointerIdx;
      state.pointerIdx = null;
      if (finalIdx !== null) {
        void commitEffort(finalIdx);
      }
    };
    slider.addEventListener('pointerdown', startPointerDrag);
    slider.addEventListener('mousedown', startPointerDrag);
    slider.addEventListener('touchstart', startPointerDrag, { passive: true });
    slider.addEventListener('input', () => {
      const idx = Number(slider.value);
      if (state.isPointerDragging) {
        state.pointerIdx = idx;
        state.draggingIdx = idx;
        updateEffortDom(mountEl, idx, ui.lang === 'en' ? 'Thinking Effort' : '思考强度', false);
      } else {
        void commitEffort(idx);
      }
    });
    slider.addEventListener('change', () => {
      if (state.isPointerDragging) {
        releasePointerDrag();
        return;
      }
      const idx = Number(slider.value);
      const curEffort = (ui.serverState?.active_efforts && ui.serverState.active_efforts[ag.id]) || '';
      const lv = EFFORT_LEVELS[idx] || EFFORT_LEVELS[0];
      if (lv.id !== curEffort && state.draggingIdx !== idx) {
        void commitEffort(idx);
      }
    });
    slider.addEventListener('pointercancel', releasePointerDrag);
    slider.addEventListener('pointerup', releasePointerDrag);
    slider.addEventListener('mouseup', releasePointerDrag);
    slider.addEventListener('touchend', releasePointerDrag);
    slider.addEventListener('blur', releasePointerDrag);
  }

  mountEl.querySelectorAll('[data-pe]').forEach((b, idx) => {
    b.addEventListener('click', () => {
      state.pointerIdx = null;
      state.isPointerDragging = false;
      void commitEffort(idx);
    });
  });

  const cInput = mountEl.querySelector('.prism-custom-input');
  const applyCustom = () => {
    const val = cInput.value.trim();
    if (!val) return;
    void selectModel(val);
  };
  mountEl.querySelector('.prism-custom-apply').addEventListener('click', applyCustom);
  cInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') applyCustom(); });

  const probeBtn = mountEl.querySelector('.prism-probe-btn');
  probeBtn.addEventListener('click', async () => {
    state.probing = true;
    probeBtn.disabled = true;
    try {
      const res = await StudioAPI.probeModels();
      ui.serverState = res.state;
      renderAll();
      const total = Object.values(res.probed || {}).reduce((acc, arr) => acc + (arr ? arr.length : 0), 0);
      toast(ui.lang === 'en' ? `Probed ${total} local models` : `已探针发现 ${total} 个本机配置模型`);
    } catch (e) {
      toast(e.message, true);
    } finally {
      state.probing = false;
      const curBtn = mountEl.querySelector('.prism-probe-btn');
      if (curBtn) curBtn.disabled = false;
    }
  });
}

/* Hello 3DNeko Studio — Shared Compact Model Picker & Starry Reasoning Level Slider Module */

import { StudioAPI } from '../core/api.js';
import { escHtml, renderAll, t, toast, ui } from '../core/store.js';
import { playKeySound, unlockAudio } from './splash.js';

export const EFFORT_LEVELS = [
  { id: '', zh: '自动', en: 'Auto', shortZh: '自动', shortEn: 'Auto' },
  { id: 'low', zh: '低思考', en: 'Low', shortZh: '低', shortEn: 'Low' },
  { id: 'medium', zh: '中思考', en: 'Medium', shortZh: '中', shortEn: 'Med' },
  { id: 'high', zh: '高思考', en: 'High', shortZh: '高', shortEn: 'High' },
  { id: 'xhigh', zh: '超高', en: 'XHigh', shortZh: '超高', shortEn: 'XH' },
];

export const ALL_EFFORT_MAP = {
  '': { id: '', zh: '自动', en: 'Auto', shortZh: '自动', shortEn: 'Auto' },
  low: { id: 'low', zh: '低思考', en: 'Low', shortZh: '低', shortEn: 'Low' },
  medium: { id: 'medium', zh: '中思考', en: 'Medium', shortZh: '中', shortEn: 'Med' },
  high: { id: 'high', zh: '高思考', en: 'High', shortZh: '高', shortEn: 'High' },
  xhigh: { id: 'xhigh', zh: '超高', en: 'XHigh', shortZh: '超高', shortEn: 'XH' },
  ultra: { id: 'ultra', zh: '极深', en: 'Ultra', shortZh: '极深', shortEn: 'Ult' },
  max: { id: 'max', zh: '极限', en: 'Max', shortZh: '极限', shortEn: 'Max' },
  infinite: { id: 'infinite', zh: '∞ 无限思考', en: '∞ Infinite', shortZh: '∞ 无限', shortEn: '∞ Inf' },
};

export function isAstra63Model(modelId) {
  const id = String(modelId || '').toLowerCase();
  return id.includes('6.3') && id.includes('astra');
}

export function resolveEffortProfile(ag, modelId, isOnboarding = false) {
  if (isOnboarding) {
    return { key: 'onboarding', levels: EFFORT_LEVELS, hintZh: '', hintEn: '' };
  }
  const meta = resolveModelMeta(modelId);
  const agId = String(ag?.id || '');
  const isAstra63 = isAstra63Model(modelId);
  const isGpt = meta.vendor === 'openai' || (agId === 'codex_cli' && (meta.vendor === 'default' || meta.vendor === 'custom'));
  const isClaude = meta.vendor === 'claude' || (agId === 'claude_cli' && meta.vendor === 'default');
  const isGemini = meta.vendor === 'gemini' || (agId === 'gemini_cli' && meta.vendor === 'default');

  if (isAstra63) {
    const ids = ['', 'low', 'medium', 'high', 'xhigh', 'max', 'infinite'];
    return {
      key: 'gpt63_inf',
      levels: ids.map((id) => ALL_EFFORT_MAP[id]),
      hintZh: agId === 'codex_cli' ? 'GPT-6.3 Astra 专属 · 含 ∞ 无限思考模式' : 'GPT-6.3 Astra 专属 · 支持 ∞ 无限思考',
      hintEn: agId === 'codex_cli' ? 'GPT-6.3 Astra Exclusive · ∞ Infinite Mode' : 'GPT-6.3 Astra · ∞ Infinite Enabled',
    };
  }
  if (isGpt) {
    const ids = ['', 'low', 'medium', 'high', 'xhigh', 'max'];
    return {
      key: 'gpt_std',
      levels: ids.map((id) => ALL_EFFORT_MAP[id]),
      hintZh: agId === 'codex_cli' ? 'Codex 实机透传 · 仅 6.3 Astra 含无限模式' : 'GPT 常规推理档位（low ~ max）',
      hintEn: agId === 'codex_cli' ? 'Codex CLI flag (low..max)' : 'GPT Effort (low..max)',
    };
  }
  if (isClaude) {
    const ids = ['', 'low', 'medium', 'high', 'xhigh', 'max'];
    return {
      key: 'claude_6',
      levels: ids.map((id) => ALL_EFFORT_MAP[id]),
      hintZh: agId === 'claude_cli' ? 'Claude CLI --effort 原生 5 档透传' : 'Claude 推理档位 · 5 档实机对齐',
      hintEn: agId === 'claude_cli' ? 'Claude CLI native --effort (low..max)' : 'Claude Effort · 5 native tiers',
    };
  }
  if (isGemini) {
    const ids = ['', 'low', 'medium', 'high', 'max'];
    return {
      key: 'gemini_5',
      levels: ids.map((id) => ALL_EFFORT_MAP[id]),
      hintZh: 'Gemini 思考预算 · 随任务载荷透传',
      hintEn: 'Gemini Thinking Budget · Payload pass-through',
    };
  }
  const ids = ['', 'low', 'medium', 'high', 'max'];
  return {
    key: 'generic_5',
    levels: ids.map((id) => ALL_EFFORT_MAP[id]),
    hintZh: ag?.kind === 'mcp' ? 'MCP JSON-RPC 载荷实时透传' : '通道自动透传思考强度',
    hintEn: ag?.kind === 'mcp' ? 'MCP JSON-RPC payload pass-through' : 'Channel effort pass-through',
  };
}

function findEffortIndex(levels, effortId) {
  const eff = String(effortId || '').trim().toLowerCase();
  const exact = levels.findIndex((lv) => lv.id === eff);
  if (exact >= 0) return exact;
  // Graceful fallback when switching from a model with wider range (e.g. infinite -> max)
  if (eff === 'infinite' || eff === 'ultra' || eff === 'max') return levels.length - 1;
  if (eff === 'xhigh') {
    const m = levels.findIndex((lv) => lv.id === 'max');
    return m >= 0 ? m : levels.length - 1;
  }
  return 0;
}

const _pickerStates = new WeakMap();
const _starEngines = new WeakMap();
const REDUCED_MOTION_MQ = window.matchMedia?.('(prefers-reduced-motion: reduce)') || null;

function createStarfieldEngine(canvas, trackEl) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const ambient = Array.from({ length: 38 }, (_, i) => {
    const bright = i % 5 === 0;
    return {
      u: Math.random(), // normalized [0, 1] across entire track
      v: 0.14 + Math.random() * 0.72,
      r: bright ? (1.4 + Math.random() * 1.1) : (0.65 + Math.random() * 0.95),
      vx: (0.006 + Math.random() * 0.016) * (Math.random() < 0.8 ? 1 : -0.5),
      vy: (Math.random() - 0.5) * 0.012,
      phase: Math.random() * Math.PI * 2,
      speed: 1.4 + Math.random() * 2.4,
      bright,
      hue: i % 4 === 0 ? '205, 224, 255' : (i % 4 === 1 ? '240, 212, 255' : '255, 255, 255'),
    };
  });

  const sparks = [];
  let ratio = 0;
  let targetRatio = 0;
  let dragging = false;
  let infiniteMode = false;
  let rafId = 0;
  let lastTs = 0;
  let destroyed = false;

  const emitBurst = (atRatio, count, dirSign = 0, speedScale = 1) => {
    if (REDUCED_MOTION_MQ?.matches) return;
    const w = canvas.clientWidth || trackEl.clientWidth || 340;
    const h = canvas.clientHeight || trackEl.clientHeight || 38;
    const cx = 19 + (w - 38) * atRatio;
    const cy = h * 0.5;
    for (let i = 0; i < count; i++) {
      const spread = (Math.random() - 0.5) * Math.PI * 1.35;
      const baseAngle = dirSign !== 0 ? (dirSign > 0 ? Math.PI : 0) + spread * 0.65 : Math.random() * Math.PI * 2;
      const spd = (24 + Math.random() * 68) * speedScale;
      sparks.push({
        x: cx + (Math.random() - 0.5) * 14,
        y: cy + (Math.random() - 0.5) * (h * 0.56),
        vx: Math.cos(baseAngle) * spd,
        vy: Math.sin(baseAngle) * spd * 0.45,
        r: 0.9 + Math.random() * 1.8,
        life: 0,
        maxLife: 0.42 + Math.random() * 0.55,
        bright: Math.random() < 0.45,
        hue: Math.random() < 0.4 ? '215, 232, 255' : (Math.random() < 0.7 ? '248, 224, 255' : '255, 255, 255'),
      });
    }
    if (sparks.length > 90) sparks.splice(0, sparks.length - 90);
  };

  const drawStar = (x, y, r, alpha, rgb, cross) => {
    if (alpha <= 0.02) return;
    ctx.save();
    ctx.globalAlpha = Math.min(1, alpha);
    if (cross) {
      const glow = ctx.createRadialGradient(x, y, 0, x, y, r * 4.2);
      glow.addColorStop(0, `rgba(${rgb}, 0.95)`);
      glow.addColorStop(0.35, `rgba(216, 186, 255, 0.42)`);
      glow.addColorStop(1, `rgba(216, 186, 255, 0)`);
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(x, y, r * 4.2, 0, Math.PI * 2);
      ctx.fill();

      // Delicate 4-point sparkle flare
      const arm = r * 2.9;
      ctx.strokeStyle = `rgba(${rgb}, 0.85)`;
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.moveTo(x - arm, y);
      ctx.lineTo(x + arm, y);
      ctx.moveTo(x, y - arm);
      ctx.lineTo(x, y + arm);
      ctx.stroke();
    }
    ctx.fillStyle = `rgb(${rgb})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  const renderFrame = (ts) => {
    if (destroyed) return;
    if (!canvas.isConnected) {
      destroyed = true;
      return;
    }

    const rect = trackEl.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));

    // Pause rendering work while drawer is hidden (0x0 rect), check gently next frame only when visible
    if (w < 8 || h < 8) {
      rafId = requestAnimationFrame(renderFrame);
      return;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cw = Math.round(w * dpr);
    const ch = Math.round(h * dpr);
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }

    const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
    lastTs = ts;

    // Smoothly approach targetRatio for ambient clip synced to CSS/pointer
    const prevRatio = ratio;
    const lerp = dragging ? 0.55 : 0.22;
    ratio += (targetRatio - ratio) * lerp;
    if (Math.abs(targetRatio - ratio) < 0.0008) ratio = targetRatio;

    const velocity = (ratio - prevRatio) / Math.max(dt, 0.008);
    if (dragging && Math.abs(velocity) > 0.28 && Math.random() < Math.min(0.85, Math.abs(velocity) * 0.45)) {
      emitBurst(ratio, 2, Math.sign(velocity), Math.min(1.6, 0.7 + Math.abs(velocity) * 0.35));
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const fillW = h + (w - h) * ratio;
    const radius = h * 0.5;

    // Clip particles softly inside the filled starry capsule
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(0, 0, Math.max(h, fillW), h, radius);
    ctx.clip();

    // Subtle moving energy shimmer inside the filled bar
    const energy = 0.22 + ratio * 0.34 + (dragging ? 0.14 : 0);
    const waveX = ((ts * 0.00018) % 1.4 - 0.2) * Math.max(w * 0.65, fillW);
    const shimmer = ctx.createRadialGradient(waveX, h * 0.45, 4, waveX, h * 0.45, Math.max(70, fillW * 0.45));
    shimmer.addColorStop(0, `rgba(218, 198, 255, ${energy.toFixed(3)})`);
    shimmer.addColorStop(1, 'rgba(130, 92, 255, 0)');
    ctx.fillStyle = shimmer;
    ctx.fillRect(0, 0, fillW, h);

    // Ambient drifting & twinkling starfield
    const reduced = Boolean(REDUCED_MOTION_MQ?.matches);
    for (const st of ambient) {
      if (!reduced) {
        st.u += st.vx * dt;
        st.v += st.vy * dt;
        if (st.u > 1.02) st.u = -0.02;
        if (st.u < -0.02) st.u = 1.02;
        if (st.v < 0.14 || st.v > 0.86) st.vy *= -1;
        st.phase += st.speed * dt;
      }
      const px = st.u * w;
      if (px > fillW - 4) continue;
      const py = st.v * h;
      const edgeFade = Math.min(1, Math.max(0, (fillW - px) / 26));
      const twinkle = reduced ? 0.82 : (0.34 + 0.66 * (0.5 + 0.5 * Math.sin(st.phase)));
      const starHue = (infiniteMode && st.bright) ? '255, 224, 152' : st.hue;
      drawStar(px, py, st.r * (infiniteMode ? 1.15 : 1), twinkle * edgeFade, starHue, st.bright && (infiniteMode || twinkle > 0.72));
    }

    // Active drag & snap sparks
    for (let i = sparks.length - 1; i >= 0; i--) {
      const sp = sparks[i];
      sp.life += dt;
      if (sp.life >= sp.maxLife) {
        sparks.splice(i, 1);
        continue;
      }
      const drag = Math.pow(0.18, dt);
      sp.vx *= drag;
      sp.vy *= drag;
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      const tNorm = sp.life / sp.maxLife;
      const alpha = (1 - tNorm) * (1 - tNorm * 0.4);
      drawStar(sp.x, sp.y, sp.r * (1 - tNorm * 0.35), alpha, sp.hue, sp.bright);
    }
    ctx.restore();

    if (!reduced) {
      rafId = requestAnimationFrame(renderFrame);
    }
  };

  const api = {
    setTarget(nextRatio, immediate = false) {
      targetRatio = Math.max(0, Math.min(1, nextRatio));
      if (immediate) ratio = targetRatio;
      if (REDUCED_MOTION_MQ?.matches) renderFrame(performance.now());
    },
    setDragging(isDragging) {
      dragging = isDragging;
    },
    setInfinite(flag) {
      infiniteMode = Boolean(flag);
    },
    burst(atRatio, count = 14, dirSign = 0) {
      emitBurst(Math.max(0, Math.min(1, atRatio)), count, dirSign, 1.15);
    },
    destroy() {
      destroyed = true;
      if (rafId) cancelAnimationFrame(rafId);
    },
  };

  rafId = requestAnimationFrame(renderFrame);
  return api;
}

function getPickerState(mountEl, agentId) {
  let st = _pickerStates.get(mountEl);
  if (!st) {
    st = {
      agentId,
      isPointerDragging: false,
      draggingIdx: null,
      pointerIdx: null,
      pointerRatio: null,
      lastSoundIdx: null,
      effortRequest: 0,
      probing: false,
      customOpen: false,
    };
    _pickerStates.set(mountEl, st);
  } else if (st.agentId !== agentId) {
    st.agentId = agentId;
    st.effortRequest++;
    st.isPointerDragging = false;
    st.draggingIdx = null;
    st.pointerIdx = null;
    st.pointerRatio = null;
    st.lastSoundIdx = null;
  }
  return st;
}

export function effortLabel(val) {
  const found = ALL_EFFORT_MAP[String(val || '').trim().toLowerCase()] || ALL_EFFORT_MAP[''];
  return ui.lang === 'en' ? found.en : found.zh;
}

export function resolveModelMeta(modelId) {
  const id = String(modelId || '').toLowerCase();
  if (!id) return { num: '00', sym: 'Auto', rgb: '90, 148, 248', fam: 'Default', vendor: 'default', isNew: false };
  const verMatch = id.match(/(\d+(?:[.-]\d+)?)/);
  const ver = verMatch ? verMatch[1].replace('-', '.') : 'ID';
  if (id.includes('hydrogen')) return { num: '01', sym: 'H', rgb: '56, 189, 248', fam: 'Gemini 4', vendor: 'gemini', isNew: false };
  if (id.includes('carbon')) return { num: '06', sym: 'C', rgb: '90, 148, 248', fam: 'Gemini 4', vendor: 'gemini', isNew: false };
  if (id.includes('neon')) return { num: '10', sym: 'Ne', rgb: '236, 126, 82', fam: 'Gemini 4', vendor: 'gemini', isNew: true };
  if (id.includes('argon')) return { num: '18', sym: 'Ar', rgb: '150, 116, 246', fam: 'Gemini 4', vendor: 'gemini', isNew: true };
  if (id.includes('gemini')) return { num: ver, sym: 'Ge', rgb: '66, 133, 244', fam: 'Gemini', vendor: 'gemini', isNew: false };
  if (id.includes('sol')) return { num: ver, sym: 'Sol', rgb: '56, 189, 248', fam: 'GPT-6', vendor: 'openai', isNew: false };
  if (id.includes('astra')) return { num: ver, sym: 'Ast', rgb: '90, 148, 248', fam: 'GPT-6', vendor: 'openai', isNew: true };
  if (id.includes('terra')) return { num: ver, sym: 'Ter', rgb: '236, 126, 82', fam: 'GPT-6', vendor: 'openai', isNew: false };
  if (id.includes('luna')) return { num: ver, sym: 'Lun', rgb: '150, 116, 246', fam: 'GPT-6', vendor: 'openai', isNew: false };
  if (id.includes('gpt') || id.includes('codex') || /^o[134]/.test(id)) return { num: ver, sym: 'GPT', rgb: '96, 165, 250', fam: 'OpenAI', vendor: 'openai', isNew: false };
  if (id.includes('opus')) return { num: ver, sym: 'Op', rgb: '224, 138, 91', fam: 'Claude', vendor: 'claude', isNew: false };
  if (id.includes('sonnet')) return { num: ver, sym: 'So', rgb: '236, 126, 82', fam: 'Claude', vendor: 'claude', isNew: false };
  if (id.includes('haiku')) return { num: ver, sym: 'Ha', rgb: '56, 189, 248', fam: 'Claude', vendor: 'claude', isNew: false };
  if (id.includes('fable') || id.includes('claude')) return { num: ver, sym: 'Cl', rgb: '217, 119, 87', fam: 'Claude', vendor: 'claude', isNew: false };
  if (id.includes('deepseek')) return { num: ver, sym: 'DS', rgb: '77, 107, 254', fam: 'DeepSeek', vendor: 'deepseek', isNew: false };
  if (id.includes('qwen')) return { num: ver, sym: 'Qw', rgb: '97, 92, 237', fam: 'Qwen', vendor: 'qwen', isNew: false };
  if (id.includes('auto')) return { num: '00', sym: 'Auto', rgb: '167, 139, 250', fam: 'Auto', vendor: 'default', isNew: false };
  return { num: ver, sym: id.slice(0, 3).toUpperCase(), rgb: '150, 116, 246', fam: 'Custom', vendor: 'custom', isNew: false };
}

function formatModelDisplayName(modelId) {
  if (!modelId) return ui.lang === 'en' ? 'Default (Local)' : '本地默认';
  const raw = String(modelId).trim();
  if (/^auto\s*\(/i.test(raw)) return ui.lang === 'en' ? 'Auto (Client)' : 'Auto（客户端托管）';
  // Beautify dashed model slugs while preserving version numbers cleanly
  if (/^(gemini|claude|gpt|deepseek)-/i.test(raw)) {
    const normalized = raw.replace(/(\d+)-(\d+)(?=$|-)/g, '$1.$2');
    return normalized
      .split('-')
      .map((part) => {
        const lower = part.toLowerCase();
        if (lower === 'gpt') return 'GPT';
        if (lower === 'deepseek') return 'DeepSeek';
        if (/^v\d/.test(lower)) return part.toUpperCase();
        if (/^\d/.test(part)) return part;
        return part.charAt(0).toUpperCase() + part.slice(1);
      })
      .join(' ')
      .replace(/^GPT (\d)/, 'GPT-$1');
  }
  return raw;
}

// Official vendor SVG icons sourced from @lobehub/icons (MIT), embedded inline for 100% offline use
function renderVendorIcon(vendor, uid) {
  if (vendor === 'gemini') {
    const g0 = `gem-g0-${uid}`;
    const g1 = `gem-g1-${uid}`;
    const g2 = `gem-g2-${uid}`;
    const d = 'M20.616 10.835a14.147 14.147 0 01-4.45-3.001 14.111 14.111 0 01-3.678-6.452.503.503 0 00-.975 0 14.134 14.134 0 01-3.679 6.452 14.155 14.155 0 01-4.45 3.001c-.65.28-1.318.505-2.002.678a.502.502 0 000 .975c.684.172 1.35.397 2.002.677a14.147 14.147 0 014.45 3.001 14.112 14.112 0 013.679 6.453.502.502 0 00.975 0c.172-.685.397-1.351.677-2.003a14.145 14.145 0 013.001-4.45 14.113 14.113 0 016.453-3.678.503.503 0 000-.975 13.245 13.245 0 01-2.003-.678z';
    return `
      <svg class="st-vendor-ic" viewBox="0 0 24 24" aria-hidden="true">
        <path d="${d}" fill="#3186FF"/>
        <path d="${d}" fill="url(#${g0})"/>
        <path d="${d}" fill="url(#${g1})"/>
        <path d="${d}" fill="url(#${g2})"/>
        <defs>
          <linearGradient id="${g0}" gradientUnits="userSpaceOnUse" x1="7" x2="11" y1="15.5" y2="12">
            <stop stop-color="#08B962"/><stop offset="1" stop-color="#08B962" stop-opacity="0"/>
          </linearGradient>
          <linearGradient id="${g1}" gradientUnits="userSpaceOnUse" x1="8" x2="11.5" y1="5.5" y2="11">
            <stop stop-color="#F94543"/><stop offset="1" stop-color="#F94543" stop-opacity="0"/>
          </linearGradient>
          <linearGradient id="${g2}" gradientUnits="userSpaceOnUse" x1="3.5" x2="17.5" y1="13.5" y2="12">
            <stop stop-color="#FABC12"/><stop offset=".46" stop-color="#FABC12" stop-opacity="0"/>
          </linearGradient>
        </defs>
      </svg>`;
  }
  if (vendor === 'claude') {
    return `
      <svg class="st-vendor-ic" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4.709 15.955l4.72-2.647.08-.23-.08-.128H9.2l-.79-.048-2.698-.073-2.339-.097-2.266-.122-.571-.121L0 11.784l.055-.352.48-.321.686.06 1.52.103 2.278.158 1.652.097 2.449.255h.389l.055-.157-.134-.098-.103-.097-2.358-1.596-2.552-1.688-1.336-.972-.724-.491-.364-.462-.158-1.008.656-.722.881.06.225.061.893.686 1.908 1.476 2.491 1.833.365.304.145-.103.019-.073-.164-.274-1.355-2.446-1.446-2.49-.644-1.032-.17-.619a2.97 2.97 0 01-.104-.729L6.283.134 6.696 0l.996.134.42.364.62 1.414 1.002 2.229 1.555 3.03.456.898.243.832.091.255h.158V9.01l.128-1.706.237-2.095.23-2.695.08-.76.376-.91.747-.492.584.28.48.685-.067.444-.286 1.851-.559 2.903-.364 1.942h.212l.243-.242.985-1.306 1.652-2.064.73-.82.85-.904.547-.431h1.033l.76 1.129-.34 1.166-1.064 1.347-.881 1.142-1.264 1.7-.79 1.36.073.11.188-.02 2.856-.606 1.543-.28 1.841-.315.833.388.091.395-.328.807-1.969.486-2.309.462-3.439.813-.042.03.049.061 1.549.146.662.036h1.622l3.02.225.79.522.474.638-.079.485-1.215.62-1.64-.389-3.829-.91-1.312-.329h-.182v.11l1.093 1.068 2.006 1.81 2.509 2.33.127.578-.322.455-.34-.049-2.205-1.657-.851-.747-1.926-1.62h-.128v.17l.444.649 2.345 3.521.122 1.08-.17.353-.608.213-.668-.122-1.374-1.925-1.415-2.167-1.143-1.943-.14.08-.674 7.254-.316.37-.729.28-.607-.461-.322-.747.322-1.476.389-1.924.315-1.53.286-1.9.17-.632-.012-.042-.14.018-1.434 1.967-2.18 2.945-1.726 1.845-.414.164-.717-.37.067-.662.401-.589 2.388-3.036 1.44-1.882.93-1.086-.006-.158h-.055L4.132 18.56l-1.13.146-.487-.456.061-.746.231-.243 1.908-1.312-.006.006z" fill="#D97757" fill-rule="nonzero"/>
      </svg>`;
  }
  if (vendor === 'openai') {
    return `
      <svg class="st-vendor-ic" viewBox="0 0 24 24" fill="currentColor" fill-rule="evenodd" aria-hidden="true">
        <path d="M9.205 8.658v-2.26c0-.19.072-.333.238-.428l4.543-2.616c.619-.357 1.356-.523 2.117-.523 2.854 0 4.662 2.212 4.662 4.566 0 .167 0 .357-.024.547l-4.71-2.759a.797.797 0 00-.856 0l-5.97 3.473zm10.609 8.8V12.06c0-.333-.143-.57-.429-.737l-5.97-3.473 1.95-1.118a.433.433 0 01.476 0l4.543 2.617c1.309.76 2.189 2.378 2.189 3.948 0 1.808-1.07 3.473-2.76 4.163zM7.802 12.703l-1.95-1.142c-.167-.095-.239-.238-.239-.428V5.899c0-2.545 1.95-4.472 4.591-4.472 1 0 1.927.333 2.712.928L8.23 5.067c-.285.166-.428.404-.428.737v6.898zM12 15.128l-2.795-1.57v-3.33L12 8.658l2.795 1.57v3.33L12 15.128zm1.796 7.23c-1 0-1.927-.332-2.712-.927l4.686-2.712c.285-.166.428-.404.428-.737v-6.898l1.974 1.142c.167.095.238.238.238.428v5.233c0 2.545-1.974 4.472-4.614 4.472zm-5.637-5.303l-4.544-2.617c-1.308-.761-2.188-2.378-2.188-3.948A4.482 4.482 0 014.21 6.327v5.423c0 .333.143.571.428.738l5.947 3.449-1.95 1.118a.432.432 0 01-.476 0zm-.262 3.9c-2.688 0-4.662-2.021-4.662-4.519 0-.19.024-.38.047-.57l4.686 2.71c.286.167.571.167.856 0l5.97-3.448v2.26c0 .19-.07.333-.237.428l-4.543 2.616c-.619.357-1.356.523-2.117.523zm5.899 2.83a5.947 5.947 0 005.827-4.756C22.287 18.339 24 15.84 24 13.296c0-1.665-.713-3.282-1.998-4.448.119-.5.19-.999.19-1.498 0-3.401-2.759-5.947-5.946-5.947-.642 0-1.26.095-1.88.31A5.962 5.962 0 0010.205 0a5.947 5.947 0 00-5.827 4.757C1.713 5.447 0 7.945 0 10.49c0 1.666.713 3.283 1.998 4.448-.119.5-.19 1-.19 1.499 0 3.401 2.759 5.946 5.946 5.946.642 0 1.26-.095 1.88-.309a5.96 5.96 0 004.162 1.713z"/>
      </svg>`;
  }
  if (vendor === 'deepseek') {
    return `
      <svg class="st-vendor-ic" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M23.748 4.482c-.254-.124-.364.113-.512.234-.051.039-.094.09-.137.136-.372.397-.806.657-1.373.626-.829-.046-1.537.214-2.163.848-.133-.782-.575-1.248-1.247-1.548-.352-.156-.708-.311-.955-.65-.172-.241-.219-.51-.305-.774-.055-.16-.11-.323-.293-.35-.2-.031-.278.136-.356.276-.313.572-.434 1.202-.422 1.84.027 1.436.633 2.58 1.838 3.393.137.093.172.187.129.323-.082.28-.18.552-.266.833-.055.179-.137.217-.329.14a5.526 5.526 0 01-1.736-1.18c-.857-.828-1.631-1.742-2.597-2.458a11.365 11.365 0 00-.689-.471c-.985-.957.13-1.743.388-1.836.27-.098.093-.432-.779-.428-.872.004-1.67.295-2.687.684a3.055 3.055 0 01-.465.137 9.597 9.597 0 00-2.883-.102c-1.885.21-3.39 1.102-4.497 2.623C.082 8.606-.231 10.684.152 12.85c.403 2.284 1.569 4.175 3.36 5.653 1.858 1.533 3.997 2.284 6.438 2.14 1.482-.085 3.133-.284 4.994-1.86.47.234.962.327 1.78.397.63.059 1.236-.03 1.705-.128.735-.156.684-.837.419-.961-2.155-1.004-1.682-.595-2.113-.926 1.096-1.296 2.746-2.642 3.392-7.003.05-.347.007-.565 0-.845-.004-.17.035-.237.23-.256a4.173 4.173 0 001.545-.475c1.396-.763 1.96-2.015 2.093-3.517.02-.23-.004-.467-.247-.588zM11.581 18c-2.089-1.642-3.102-2.183-3.52-2.16-.392.024-.321.471-.235.763.09.288.207.486.371.739.114.167.192.416-.113.603-.673.416-1.842-.14-1.897-.167-1.361-.802-2.5-1.86-3.301-3.307-.774-1.393-1.224-2.887-1.298-4.482-.02-.386.093-.522.477-.592a4.696 4.696 0 011.529-.039c2.132.312 3.946 1.265 5.468 2.774.868.86 1.525 1.887 2.202 2.891.72 1.066 1.494 2.082 2.48 2.914.348.292.625.514.891.677-.802.09-2.14.11-3.054-.614zm1-6.44a.306.306 0 01.415-.287.302.302 0 01.2.288.306.306 0 01-.31.307.303.303 0 01-.304-.308zm3.11 1.596c-.2.081-.399.151-.59.16a1.245 1.245 0 01-.798-.254c-.274-.23-.47-.358-.552-.758a1.73 1.73 0 01.016-.588c.07-.327-.008-.537-.239-.727-.187-.156-.426-.199-.688-.199a.559.559 0 01-.254-.078c-.11-.054-.2-.19-.114-.358.028-.054.16-.186.192-.21.356-.202.767-.136 1.146.016.352.144.618.408 1.001.782.391.451.462.576.685.914.176.265.336.537.445.848.067.195-.019.354-.25.452z" fill="#4D6BFE"/>
      </svg>`;
  }
  if (vendor === 'qwen') {
    return `
      <svg class="st-vendor-ic" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M19.713 2.825h-5.907c0-.251-.066-.503-.196-.728L12.819.728A1.46 1.46 0 0 0 11.559 0h-1.58c-.52 0-1 .275-1.26.728l-2.42 4.19a1.45 1.45 0 0 0 0 1.453l.791 1.37c.26.448.74.727 1.26.727h11.36c.52 0 1-.275 1.26-.728l.79-1.37a1.45 1.45 0 0 0 0-1.451l-.79-1.37a1.46 1.46 0 0 0-1.26-.728zM.195 9.905l2.951 5.115a1.46 1.46 0 0 0-.531.531l-.791 1.37a1.45 1.45 0 0 0 0 1.452l.79 1.37c.26.448.74.727 1.26.727h4.84c.52 0 1-.275 1.26-.728l.79-1.37a1.45 1.45 0 0 0 0-1.451L5.086 7.083a1.46 1.46 0 0 0-1.26-.728h-1.58c-.52 0-1 .276-1.26.728l-.79 1.37a1.45 1.45 0 0 0 0 1.452m15.888 13.367 2.951-5.115c.217.125.469.196.728.196h1.582c.52 0 1-.275 1.26-.728l.79-1.37a1.45 1.45 0 0 0 0-1.451l-2.42-4.191a1.46 1.46 0 0 0-1.259-.728h-1.582c-.52 0-1 .276-1.259.728l-5.678 9.838a1.45 1.45 0 0 0 0 1.452l.79 1.37c.26.448.74.727 1.26.727h1.582c.52 0 1-.275 1.26-.728z" fill="#6366f1"/>
      </svg>`;
  }
  return `
    <svg class="st-vendor-ic" viewBox="0 0 24 24" fill="currentColor" fill-rule="evenodd" aria-hidden="true">
      <path d="M15.688 2.343a2.588 2.588 0 00-3.61 0l-9.626 9.44a.863.863 0 01-1.203 0 .823.823 0 010-1.18l9.626-9.44a4.313 4.313 0 016.016 0 4.116 4.116 0 011.204 3.54 4.3 4.3 0 013.609 1.18l.05.05a4.115 4.115 0 010 5.9l-8.706 8.537a.274.274 0 000 .393l1.788 1.754a.823.823 0 010 1.18.863.863 0 01-1.203 0l-1.788-1.753a1.92 1.92 0 010-2.754l8.706-8.538a2.47 2.47 0 000-3.54l-.05-.049a2.588 2.588 0 00-3.607-.003l-7.172 7.034-.002.002-.098.097a.863.863 0 01-1.204 0 .823.823 0 010-1.18l7.273-7.133a2.47 2.47 0 00-.003-3.537z"/>
      <path d="M14.485 4.703a.823.823 0 000-1.18.863.863 0 00-1.204 0l-7.119 6.982a4.115 4.115 0 000 5.9 4.314 4.314 0 006.016 0l7.12-6.982a.823.823 0 000-1.18.863.863 0 00-1.204 0l-7.119 6.982a2.588 2.588 0 01-3.61 0 2.47 2.47 0 010-3.54l7.12-6.982z"/>
    </svg>`;
}

function updateEffortDom(mountEl, displayIdx, effTitle, levels = EFFORT_LEVELS, forceSlider = false, overrideRatio = null) {
  const safeLevels = (Array.isArray(levels) && levels.length > 1) ? levels : EFFORT_LEVELS;
  const clampedIdx = Math.max(0, Math.min(safeLevels.length - 1, displayIdx));
  const lv = safeLevels[clampedIdx] || safeLevels[0];
  const label = ui.lang === 'en' ? lv.en : lv.zh;
  const isInfinite = lv.id === 'infinite';
  const discreteRatio = clampedIdx / (safeLevels.length - 1);
  const visualRatio = overrideRatio !== null ? Math.max(0, Math.min(1, overrideRatio)) : discreteRatio;

  const panel = mountEl.querySelector('.prism-panel');
  if (panel) panel.style.setProperty('--fill', `${Math.round(visualRatio * 100)}%`);
  const activeEffPill = mountEl.querySelector('.prism-active-eff');
  if (activeEffPill) activeEffPill.textContent = `${effTitle}: ${label}`;
  const obEffort = mountEl.querySelector('.ob-effort');
  if (obEffort) {
    obEffort.style.setProperty('--effort-ratio', String(visualRatio));
  }
  const starTrack = mountEl.querySelector('.st-star-slider');
  if (starTrack) {
    starTrack.style.setProperty('--effort-ratio', String(visualRatio));
    starTrack.dataset.level = String(clampedIdx);
    starTrack.classList.toggle('is-infinite', isInfinite);
  }
  const engine = _starEngines.get(mountEl);
  if (engine) {
    engine.setInfinite(isInfinite);
    engine.setTarget(visualRatio, false);
  }

  const starVal = mountEl.querySelector('.st-effort-val');
  if (starVal) {
    starVal.textContent = label;
    starVal.classList.toggle('is-infinite', isInfinite);
  }

  // Keep the selected model row's inline effort label in sync live while sliding
  mountEl.querySelectorAll('.st-model-row.is-selected .st-model-tier').forEach((el) => {
    el.textContent = label;
    el.classList.toggle('is-infinite', isInfinite);
  });

  const sl = mountEl.querySelector('.effort-slider');
  if (sl) {
    if (forceSlider || document.activeElement !== sl) sl.value = String(clampedIdx);
    sl.setAttribute('aria-valuetext', label);
  }
  const vb = mountEl.querySelector('.effort-val-badge');
  if (vb) vb.textContent = label;
  mountEl.querySelectorAll('.effort-tick-btn').forEach((tb, idx) => {
    tb.classList.toggle('is-active', idx === clampedIdx);
  });
}

export function renderModelPicker(mountEl, ag, activeModel, activeEffort, opts = {}) {
  if (!mountEl || !ag) return;
  const variant = opts.variant === 'onboarding' ? 'onboarding' : 'default';
  const isOnboarding = variant === 'onboarding';
  const state = getPickerState(mountEl, ag.id);

  const meta = resolveModelMeta(activeModel);
  const profile = resolveEffortProfile(ag, activeModel, isOnboarding);
  const levels = profile.levels;
  const maxIdx = Math.max(1, levels.length - 1);

  const probed = Array.isArray(ag.probed_models) ? ag.probed_models.filter(Boolean) : [];
  const probedSet = new Set(probed);
  const rawModels = (Array.isArray(ag.models) ? ag.models : []).filter(Boolean);
  const deduped = [];
  for (const m of ['', ...probed, ...rawModels]) {
    if (!deduped.includes(m)) deduped.push(m);
  }
  if (activeModel && !deduped.includes(activeModel)) deduped.push(activeModel);
  const shown = deduped.slice(0, 14);

  const serverEffIdx = findEffortIndex(levels, activeEffort);
  const displayIdx = state.draggingIdx !== null
    ? Math.max(0, Math.min(maxIdx, state.draggingIdx))
    : serverEffIdx;
  const displayEffort = levels[displayIdx] || levels[0];
  const isInfinite = displayEffort.id === 'infinite';
  const effTitle = ui.lang === 'en'
    ? (isOnboarding ? 'Thinking Effort' : 'Reasoning Level')
    : (isOnboarding ? '思考强度' : '推理等级');
  const effHint = ui.lang === 'en' ? profile.hintEn : profile.hintZh;
  const modelTitle = ui.lang === 'en'
    ? (isOnboarding ? 'Model' : 'Models')
    : (isOnboarding ? '模型选择' : '模型');
  const customPh = ui.lang === 'en' ? 'Custom model ID...' : '输入自定义模型 ID...';
  const probeLbl = t('probeModelsBtn');
  const structKey = `${variant}|${ag.id}|${profile.key}|${ui.lang}|${shown.join(',')}`;

  // In-place fast update preserves slider focus, drag state, and smooth transitions.
  if (mountEl.dataset.structKey === structKey && mountEl.querySelector('.effort-slider')) {
    const panel = mountEl.querySelector('.prism-panel');
    if (panel) panel.style.setProperty('--prism-rgb', meta.rgb);
    const activeNameEl = mountEl.querySelector('.prism-active-name');
    if (activeNameEl) activeNameEl.textContent = activeModel || t('modelDefault');
    mountEl.querySelectorAll('[data-pm]').forEach((b) => {
      const sel = (b.dataset.pm || '') === (activeModel || '');
      b.classList.toggle('is-selected', sel);
      b.setAttribute('aria-pressed', String(sel));
      const tier = b.querySelector('.st-model-tier');
      if (tier) {
        tier.textContent = sel ? effortLabel(displayEffort.id) : '';
        tier.classList.toggle('hidden', !sel);
        tier.classList.toggle('is-infinite', sel && isInfinite);
      }
    });
    updateEffortDom(mountEl, displayIdx, effTitle, levels, false, state.isPointerDragging ? state.pointerRatio : null);
    const probeBtn = mountEl.querySelector('.prism-probe-btn');
    if (probeBtn) probeBtn.disabled = state.probing;
    return;
  }
  mountEl.dataset.structKey = structKey;

  const prevEngine = _starEngines.get(mountEl);
  if (prevEngine) {
    prevEngine.destroy();
    _starEngines.delete(mountEl);
  }

  const ratio = displayIdx / maxIdx;

  if (isOnboarding) {
    // Preserve PR #32 onboarding gate picker markup & styling verbatim
    mountEl.innerHTML = `
      <div class="prism-panel ob-picker" style="--fill:${Math.round(ratio * 100)}%;--prism-rgb:${meta.rgb};">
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
            <div class="ob-effort" aria-hidden="true" style="--effort-ratio:${ratio}">
              <div class="ob-effort-track"><div class="ob-effort-fill"></div></div>
              <div class="ob-effort-thumb"></div>
            </div>
            <input type="range" class="effort-slider" min="0" max="${maxIdx}" step="1" value="${displayIdx}" aria-valuetext="${escHtml(effortLabel(displayEffort.id))}" aria-label="${escHtml(effTitle)}" />
            <div class="effort-ticks">
              ${levels.map((lv, i) => `
                <button type="button" data-pe="${lv.id}" class="effort-tick-btn ${i === displayIdx ? 'is-active' : ''}">${ui.lang === 'en' ? lv.en : lv.zh}</button>
              `).join('')}
            </div>
          </div>
          <span class="badge mono effort-val-badge" style="font-size:11px;min-width:56px;justify-content:center">${escHtml(effortLabel(displayEffort.id))}</span>
        </div>
      </div>
    `;
  } else {
    // Sleek vertical model list + model-aware starry reasoning slider (with GPT ∞ Infinite mode)
    mountEl.innerHTML = `
      <div class="prism-panel st-sleek-picker" style="--fill:${Math.round(ratio * 100)}%;--prism-rgb:${meta.rgb};">
        <div class="st-sec-row">
          <span class="st-sec-label">${modelTitle}</span>
          <button type="button" class="st-mini-action prism-probe-btn" title="${probeLbl}"${state.probing ? ' disabled' : ''}>
            <svg class="ic ic-sm ic-rot" viewBox="0 0 24 24"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg>
            <span>${ui.lang === 'en' ? 'Probe' : '刷新探针'}</span>
          </button>
        </div>

        <div class="st-model-list" role="listbox" aria-label="${modelTitle}">
          ${shown.map((m, idx) => {
            const tm = resolveModelMeta(m);
            const sel = m === (activeModel || '');
            const isProbed = Boolean(m && probedSet.has(m));
            const displayName = formatModelDisplayName(m);
            const isInfModel = isAstra63Model(m);
            const badgeText = isInfModel
              ? '∞'
              : (tm.isNew
                ? (ui.lang === 'en' ? 'New' : '新')
                : (isProbed ? (ui.lang === 'en' ? 'Local' : '本机') : ''));
            return `
              <button type="button" data-pm="${escHtml(m)}" aria-pressed="${sel}" class="st-model-row ${sel ? 'is-selected' : ''}" title="${escHtml(m || displayName)}">
                <span class="st-model-left">
                  ${renderVendorIcon(tm.vendor, `${ag.id}-${idx}`)}
                  <span class="st-model-name">${escHtml(displayName)}</span>
                  <span class="st-model-tier${sel ? '' : ' hidden'}${sel && isInfinite ? ' is-infinite' : ''}">${sel ? escHtml(effortLabel(displayEffort.id)) : ''}</span>
                  ${badgeText ? `<span class="st-model-pill${isInfModel ? ' is-inf-badge' : ''}" title="${isInfModel ? 'GPT-6.3 Astra 专属无限思考模式' : ''}">${escHtml(badgeText)}</span>` : ''}
                </span>
                <span class="st-model-check" aria-hidden="true">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                </span>
              </button>
            `;
          }).join('')}
        </div>

        <div class="st-effort-section">
          <div class="st-effort-head">
            <span class="st-effort-title">${effTitle}</span>
            <span class="st-effort-val${isInfinite ? ' is-infinite' : ''}">${escHtml(effortLabel(displayEffort.id))}</span>
          </div>

          <div class="st-star-slider${isInfinite ? ' is-infinite' : ''}" style="--effort-ratio:${ratio}" data-level="${displayIdx}">
            <div class="st-star-track" aria-hidden="true">
              <div class="st-star-detents">
                ${levels.map((_, i) => `<span class="st-detent-dot" style="--pos:${i / maxIdx}"></span>`).join('')}
              </div>
              <div class="st-star-fill">
                <div class="st-star-nebula"></div>
              </div>
              <canvas class="st-star-canvas"></canvas>
              <div class="st-star-thumb"></div>
            </div>
            <input type="range" class="effort-slider st-star-input" min="0" max="${maxIdx}" step="1" value="${displayIdx}" aria-valuetext="${escHtml(effortLabel(displayEffort.id))}" aria-label="${escHtml(effTitle)}" />
          </div>

          <div class="st-effort-ticks" style="--tick-cols:${levels.length}">
            ${levels.map((lv, i) => `
              <button type="button" data-pe="${lv.id}" class="effort-tick-btn st-effort-tick${lv.id === 'infinite' ? ' is-inf-tick' : ''} ${i === displayIdx ? 'is-active' : ''}">${ui.lang === 'en' ? lv.shortEn : lv.shortZh}</button>
            `).join('')}
          </div>

          ${effHint ? `<div class="st-effort-proto mono">${escHtml(effHint)}</div>` : ''}
        </div>

        <div class="st-utility-wrap">
          <button type="button" class="st-utility-row st-toggle-custom" aria-expanded="${state.customOpen}">
            <span class="row" style="gap:8px">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
              <span>${ui.lang === 'en' ? 'Custom model ID' : '自定义模型 ID'}</span>
            </span>
            <svg class="st-util-chev" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="m9 18 6-6-6-6"/></svg>
          </button>
          <div class="st-custom-drawer${state.customOpen ? '' : ' hidden'}">
            <input type="text" class="input mono prism-custom-input" placeholder="${customPh}" />
            <button type="button" class="st-dr-pill-btn prism-custom-apply">${ui.lang === 'en' ? 'Apply' : '应用'}</button>
          </div>
        </div>
      </div>
    `;
  }

  // Boot live Canvas starfield engine for the Studio starry slider
  const starWrap = mountEl.querySelector('.st-star-slider');
  const starTrackEl = mountEl.querySelector('.st-star-track');
  const starCanvas = mountEl.querySelector('.st-star-canvas');
  let starEngine = null;
  if (starCanvas && starTrackEl) {
    starEngine = createStarfieldEngine(starCanvas, starTrackEl);
    if (starEngine) {
      starEngine.setInfinite(isInfinite);
      starEngine.setTarget(ratio, true);
      _starEngines.set(mountEl, starEngine);
    }
  }

  const selectModel = async (modelId) => {
    try {
      unlockAudio();
      playKeySound();
      // If current effort isn't supported by the newly selected model, gracefully clamp it
      const nextProf = resolveEffortProfile(ag, modelId, isOnboarding);
      const curEff = (ui.serverState?.active_efforts && ui.serverState.active_efforts[ag.id]) || '';
      const payload = { agent_id: ag.id, model: modelId };
      if (curEff && !nextProf.levels.some((lv) => lv.id === curEff)) {
        const clamped = nextProf.levels[findEffortIndex(nextProf.levels, curEff)];
        if (clamped) payload.effort = clamped.id;
      }
      const updated = await StudioAPI.setPreferences(payload);
      ui.serverState = updated;
      renderAll();
    } catch (e) {
      toast(e.message, true);
    }
  };

  const commitEffort = async (idx) => {
    const clampedIdx = Math.max(0, Math.min(maxIdx, idx));
    const request = ++state.effortRequest;
    state.draggingIdx = clampedIdx;
    updateEffortDom(mountEl, clampedIdx, effTitle, levels, true);
    const lv = levels[clampedIdx] || levels[0];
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
  if (!isOnboarding && starWrap && starTrackEl) {
    // Smooth continuous pixel-accurate drag with magnetic detent snap & particle wake
    const ratioFromClientX = (clientX) => {
      const rect = starTrackEl.getBoundingClientRect();
      const pad = rect.height * 0.5;
      const usable = Math.max(1, rect.width - pad * 2);
      return Math.max(0, Math.min(1, (clientX - rect.left - pad) / usable));
    };

    const applyContinuous = (r, prevR) => {
      const nearestIdx = Math.round(r * maxIdx);
      state.pointerRatio = r;
      state.pointerIdx = nearestIdx;
      state.draggingIdx = nearestIdx;
      if (nearestIdx !== state.lastSoundIdx) {
        state.lastSoundIdx = nearestIdx;
        playKeySound();
        starEngine?.burst(r, 10, prevR !== null ? Math.sign(r - prevR) : 0);
      }
      updateEffortDom(mountEl, nearestIdx, effTitle, levels, false, r);
    };

    starWrap.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      e.preventDefault();
      unlockAudio();
      state.isPointerDragging = true;
      state.lastSoundIdx = Number(slider?.value ?? displayIdx);
      starWrap.classList.add('is-dragging');
      starEngine?.setDragging(true);
      try { starWrap.setPointerCapture(e.pointerId); } catch {}
      const r = ratioFromClientX(e.clientX);
      starEngine?.burst(r, 12, 0);
      applyContinuous(r, null);
    });

    starWrap.addEventListener('pointermove', (e) => {
      if (!state.isPointerDragging) return;
      const prevR = state.pointerRatio;
      const r = ratioFromClientX(e.clientX);
      applyContinuous(r, prevR);
    });

    const finishContinuous = (e) => {
      if (!state.isPointerDragging) return;
      state.isPointerDragging = false;
      starWrap.classList.remove('is-dragging');
      starEngine?.setDragging(false);
      try { if (e?.pointerId !== undefined) starWrap.releasePointerCapture(e.pointerId); } catch {}
      const finalRatio = state.pointerRatio ?? ratio;
      const finalIdx = Math.round(finalRatio * maxIdx);
      state.pointerRatio = null;
      state.pointerIdx = null;
      const snappedRatio = finalIdx / maxIdx;
      starEngine?.burst(snappedRatio, 18, Math.sign(snappedRatio - finalRatio));
      void commitEffort(finalIdx);
    };

    starWrap.addEventListener('pointerup', finishContinuous);
    starWrap.addEventListener('pointercancel', finishContinuous);

    // Keyboard accessibility via underlying range input
    if (slider) {
      slider.addEventListener('input', () => {
        if (state.isPointerDragging) return;
        const idx = Number(slider.value);
        playKeySound();
        starEngine?.burst(idx / maxIdx, 14, 0);
        void commitEffort(idx);
      });
    }
  } else if (slider) {
    // Onboarding gate slider behavior preserved verbatim
    const startPointerDrag = () => {
      state.isPointerDragging = true;
      state.lastSoundIdx = Number(slider.value);
      unlockAudio();
    };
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
      if (idx !== state.lastSoundIdx) {
        state.lastSoundIdx = idx;
        playKeySound();
      }
      if (state.isPointerDragging) {
        state.pointerIdx = idx;
        state.draggingIdx = idx;
        updateEffortDom(mountEl, idx, effTitle, levels, false);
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
      const lv = levels[idx] || levels[0];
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
      unlockAudio();
      playKeySound();
      state.pointerIdx = null;
      state.pointerRatio = null;
      state.isPointerDragging = false;
      starEngine?.burst(idx / maxIdx, 18, 0);
      void commitEffort(idx);
    });
  });

  const toggleCustomBtn = mountEl.querySelector('.st-toggle-custom');
  const customDrawer = mountEl.querySelector('.st-custom-drawer');
  if (toggleCustomBtn && customDrawer) {
    toggleCustomBtn.addEventListener('click', () => {
      state.customOpen = !state.customOpen;
      customDrawer.classList.toggle('hidden', !state.customOpen);
      toggleCustomBtn.setAttribute('aria-expanded', String(state.customOpen));
      if (state.customOpen) customDrawer.querySelector('.prism-custom-input')?.focus();
    });
  }

  const cInput = mountEl.querySelector('.prism-custom-input');
  const cApply = mountEl.querySelector('.prism-custom-apply');
  if (cInput && cApply) {
    const applyCustom = () => {
      const val = cInput.value.trim();
      if (!val) return;
      void selectModel(val);
    };
    cApply.addEventListener('click', applyCustom);
    cInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') applyCustom(); });
  }

  const probeBtn = mountEl.querySelector('.prism-probe-btn');
  if (probeBtn) {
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
}

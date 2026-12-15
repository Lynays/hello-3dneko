/* Hello 3DNeko Studio v0.3 — Center Stage, Blender Live Preview, Real WebGL2 3D/Heatmap & Visual Pin System */

import { StudioAPI } from '../core/api.js';
import {
  $,
  StudioApp,
  escHtml,
  getStage,
  onRender,
  renderAll,
  t,
  toast,
  ui,
} from '../core/store.js';
import { triggerBlenderRender } from './left_rail.js';
import { WebGL2StudioViewport } from './webgl_viewport.js';

let glViewport = null;
let glInitFailed = false;
let lastLoadedStageAsset = '';

function ensureWebGL() {
  if (glViewport || glInitFailed) return glViewport;
  const canvas = $('v3d-canvas');
  if (!canvas) return null;
  try {
    glViewport = new WebGL2StudioViewport(canvas);
    return glViewport;
  } catch (err) {
    console.warn('[Studio WebGL2] init failed:', err);
    glInitFailed = true;
    return null;
  }
}

async function maybeLoadStageGlb(st) {
  if (!st || !st.asset_path || !String(st.asset_path).toLowerCase().endsWith('.glb')) return;
  const key = `${st.id}:${st.asset_path}`;
  if (key === lastLoadedStageAsset) return;
  const vp = ensureWebGL();
  if (!vp) return;
  lastLoadedStageAsset = key;
  try {
    const res = await fetch(`/api/stage/glb/${encodeURIComponent(st.id)}`);
    if (!res.ok) return;
    const buf = await res.arrayBuffer();
    const label = vp.loadGlbArrayBuffer(buf, st.asset_path.split(/[\\/]/).pop() || 'stage.glb');
    if ($('hud-mesh-label')) $('hud-mesh-label').textContent = `WebGL2 · ${label}`;
  } catch {
    // Keep procedural R0 modular sleeve assembly if stage asset is not readable
  }
}

export function renderPins() {
  const st = getStage();
  if (!st) return;
  const drawInto = (container) => {
    if (!container) return;
    if (!ui.showPins) { container.innerHTML = ''; return; }
    let html = st.tickets.map((tk, idx) => `
      <div style="position:absolute;left:${escHtml(tk.x)}%;top:${escHtml(tk.y)}%;transform:translate(-50%,-50%)">
        ${tk.id === ui.focusedTicketId ? '<span class="pin-ripple" style="position:absolute;left:50%;top:50%;width:26px;height:26px;border-radius:999px;border:2px solid var(--ac-vermilion);pointer-events:none"></span>' : ''}
        <button type="button" data-pinid="${escHtml(tk.id)}" class="pin-dot-btn ${tk.id === ui.focusedTicketId ? 'focused' : ''}" title="${escHtml(tk.part)}: ${escHtml(tk.note)}">${idx + 1}</button>
      </div>
    `).join('');
    if (ui.pendingPin) {
      html += `<div style="position:absolute;left:${ui.pendingPin.x}%;top:${ui.pendingPin.y}%;transform:translate(-50%,-50%);width:24px;height:24px;background:var(--ac-vermilion);color:#fff;display:flex;align-items:center;justify-content:center;font-weight:700;border:2px solid #faf8f3">+</div>`;
    }
    container.innerHTML = html;
    container.querySelectorAll('[data-pinid]').forEach((b) => {
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        ui.focusedTicketId = b.dataset.pinid;
        renderAll();
      });
    });
  };
  drawInto($('live-pins-layer'));
  drawInto($('v3d-pins-layer'));
  drawInto($('ta-pins-layer'));
}

export function openPinComposer(x, y, pose) {
  ui.pendingPin = { x, y, pose };
  if ($('pin-coord-text')) $('pin-coord-text').textContent = `${pose} · (${x}%, ${y}%)`;
  $('pin-composer')?.classList.remove('hidden');
  renderPins();
  $('pin-note')?.focus();
}

function syncSliders() {
  const pSl = $('v3d-pose-slider');
  const pVal = $('v3d-pose-val');
  if (pSl && document.activeElement !== pSl) pSl.value = String(Math.round(ui.poseDeg || 0));
  if (pVal) pVal.textContent = `${Math.round(ui.poseDeg || 0)}°`;

  const eSl = $('v3d-explode-slider');
  const eVal = $('v3d-explode-val');
  const pct = Math.round((ui.explode || 0) * 100);
  if (eSl && document.activeElement !== eSl) eSl.value = String(pct);
  if (eVal) eVal.textContent = `${pct}%`;

  const peak = (1.02 + Math.min(1, Math.abs(ui.poseDeg || 0) / 95) * 0.44).toFixed(2);
  const pill = $('hud-stretch-pill');
  if (pill) {
    const isHot = Number(peak) > 1.25;
    pill.textContent = ui.lang === 'en' ? `Peak ${peak}×` : `峰值拉伸 ${peak}×`;
    pill.classList.toggle('hot', isHot);
  }
  $('v3d-heat-legend')?.classList.toggle('hidden', ui.shader !== 'heat');
}

function render3DChrome() {
  const poses = ui.lang === 'en'
    ? [['rest', 'Rest 0°', 0, 24], ['elbow', 'Elbow 45°', 45, 38], ['arms_up', 'Raise 90°', 90, 14], ['back', 'Back', 25, 195]]
    : [['rest', '静止 0°', 0, 24], ['elbow', '弯肘 45°', 45, 38], ['arms_up', '抬臂 90°', 90, 14], ['back', '背面', 25, 195]];
  const poseEl = $('pose-pills');
  if (poseEl) {
    poseEl.innerHTML = poses.map(([id, label]) => `<button type="button" data-p="${id}" class="btn ${ui.pose === id ? 'btn-active' : ''}">${label}</button>`).join('');
    poseEl.querySelectorAll('[data-p]').forEach((b) => {
      b.addEventListener('click', () => {
        const hit = poses.find((x) => x[0] === b.dataset.p);
        if (!hit) return;
        ui.pose = hit[0];
        ui.poseDeg = hit[2];
        ui.targetYaw = hit[3];
        syncSliders();
        render3DChrome();
      });
    });
  }

  const shaders = ui.lang === 'en'
    ? [['clay', 'Clay'], ['wire', 'Quad Wire'], ['seam', 'Seam'], ['heat', 'Heatmap'], ['toon', 'Toon']]
    : [['clay', '白模'], ['wire', '四边面'], ['seam', '接缝'], ['heat', '动态热力图'], ['toon', '赛璐璐']];
  const shaderEl = $('shader-pills');
  if (shaderEl) {
    shaderEl.innerHTML = shaders.map(([id, label]) => `<button type="button" data-s="${id}" class="btn ${ui.shader === id ? 'btn-active' : ''}">${label}</button>`).join('');
    shaderEl.querySelectorAll('[data-s]').forEach((b) => {
      b.addEventListener('click', () => {
        ui.shader = b.dataset.s;
        syncSliders();
        render3DChrome();
      });
    });
  }
  syncSliders();
}

function drawWebGL3D() {
  if (ui.mode !== 'viewport3d' || !ui.serverState || !ui.serverState.onboarding_completed) return;
  const vp = ensureWebGL();
  if (!vp) return;
  ui.yaw += (ui.targetYaw - ui.yaw) * 0.16;
  ui.pitch += (ui.targetPitch - ui.pitch) * 0.16;
  const camEl = $('hud-cam');
  if (camEl) {
    camEl.textContent = `Orbit ${Math.round(((ui.yaw % 360) + 360) % 360)}°/${Math.round(ui.pitch)}° · ${ui.zoom.toFixed(2)}×`;
  }
  const meshEl = $('hud-mesh-label');
  if (meshEl && vp.meshLabel) meshEl.textContent = `WebGL2 · ${vp.meshLabel}`;

  vp.render({
    yaw: ui.yaw,
    pitch: ui.pitch,
    zoom: ui.zoom,
    shader: ui.shader || 'clay',
    explode: ui.explode || 0,
    poseDeg: ui.poseDeg || 0,
    focusPart: typeof ui.focusUnitPart === 'number' ? ui.focusUnitPart : -1,
    time: ui.time,
  });
}

export function startViewportLoop() {
  const tick = () => {
    ui.time += 0.025;
    drawWebGL3D();
    requestAnimationFrame(tick);
  };
  tick();
}

function renderViewport(S, st) {
  if (!S || !st) return;

  document.querySelectorAll('.mode-btn').forEach((b) => b.classList.toggle('btn-active', b.dataset.mode === ui.mode));
  $('panel-blender-live')?.classList.toggle('hidden', ui.mode !== 'blender_live');
  $('panel-viewport3d')?.classList.toggle('hidden', ui.mode !== 'viewport3d');
  $('btn-pin-mode')?.classList.toggle('btn-active', ui.pinMode);
  if ($('pin-mode-label')) $('pin-mode-label').textContent = ui.pinMode ? t('pinOn') : t('pinOff');
  if ($('btn-pins-vis')) $('btn-pins-vis').textContent = ui.showPins ? t('hidePins') : t('showPins');

  const lr = st.latest_render;
  if (lr && lr.urls) {
    $('live-empty')?.classList.add('hidden');
    const img = $('live-img');
    if (img) {
      img.classList.remove('hidden');
      img.src = lr.urls[ui.liveAngle] || lr.urls.front || '';
    }
    const sum = lr.summary || {};
    $('live-render-meta').textContent = `${lr.source} · ${sum.face_count || 0} faces (${sum.quad_pct || 0}% Quads) · Blender ${lr.blender_version} (${lr.cycles_device}) · ${lr.elapsed_seconds}s`;
  } else {
    $('live-empty')?.classList.remove('hidden');
    $('live-img')?.classList.add('hidden');
    $('live-render-meta').textContent = t('noRenderYet');
  }
  document.querySelectorAll('.ang-btn').forEach((b) => b.classList.toggle('btn-active', b.dataset.ang === ui.liveAngle));

  if (ui.mode === 'viewport3d') {
    maybeLoadStageGlb(st);
  }
  renderPins();
  render3DChrome();
}

export function initViewport() {
  StudioApp.loadVintageVan = () => {
    const vp = ensureWebGL();
    if (vp) {
      vp.loadVintageVan();
      loadedGlbKey = 'vintage_van';
      ui.shader = 'clay';
      ui.poseDeg = 0;
      ui.explode = 0;
      ui.targetYaw = 38;
      ui.targetPitch = 14;
      render3DChrome();
    }
  };
  StudioApp.openPinComposer = openPinComposer;

  $('btn-quick-render')?.addEventListener('click', triggerBlenderRender);
  document.querySelectorAll('.mode-btn').forEach((b) => b.addEventListener('click', () => { ui.mode = b.dataset.mode; renderAll(); }));
  document.querySelectorAll('.ang-btn').forEach((b) => b.addEventListener('click', () => { ui.liveAngle = b.dataset.ang; renderAll(); }));

  $('v3d-pose-slider')?.addEventListener('input', (e) => {
    ui.poseDeg = Number(e.target.value) || 0;
    syncSliders();
  });
  $('v3d-explode-slider')?.addEventListener('input', (e) => {
    ui.explode = (Number(e.target.value) || 0) / 100;
    syncSliders();
  });

  $('btn-v3d-load-glb')?.addEventListener('click', () => $('v3d-glb-file')?.click());
  $('v3d-glb-file')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const vp = ensureWebGL();
      if (!vp) throw new Error('WebGL2 context unavailable');
      const buf = await file.arrayBuffer();
      const label = vp.loadGlbArrayBuffer(buf, file.name);
      if ($('hud-mesh-label')) $('hud-mesh-label').textContent = `WebGL2 · ${label}`;
      toast(`已加载 WebGL2 模型：${file.name}`);
    } catch (err) {
      toast(err.message, true);
    } finally {
      e.target.value = '';
    }
  });

  $('btn-v3d-reset-mesh')?.addEventListener('click', () => {
    const vp = ensureWebGL();
    if (vp) vp.loadProceduralModular();
    ui.targetYaw = 24;
    ui.targetPitch = 12;
    ui.zoom = 1.0;
    ui.focusUnitPart = -1;
    lastLoadedStageAsset = '';
    toast('已复位为 R0 双裁片袖窿模块化网格');
  });

  $('btn-pin-mode')?.addEventListener('click', () => {
    ui.pinMode = !ui.pinMode;
    if (!ui.pinMode) {
      ui.pendingPin = null;
      $('pin-composer')?.classList.add('hidden');
    }
    renderAll();
  });
  $('btn-pins-vis')?.addEventListener('click', () => { ui.showPins = !ui.showPins; renderAll(); });

  $('live-stage-box')?.addEventListener('click', (e) => {
    if (!ui.pinMode || e.target.closest('button')) return;
    const r = e.currentTarget.getBoundingClientRect();
    openPinComposer(
      Math.round(((e.clientX - r.left) / r.width) * 100),
      Math.round(((e.clientY - r.top) / r.height) * 100),
      ui.liveAngle,
    );
  });

  const v3c = $('v3d-canvas');
  if (v3c) {
    v3c.addEventListener('pointerdown', (e) => {
      ui.dragging = true;
      ui.dragMoved = false;
      ui.lastX = e.clientX;
      ui.lastY = e.clientY;
      v3c.setPointerCapture(e.pointerId);
    });
    v3c.addEventListener('pointermove', (e) => {
      if (!ui.dragging) return;
      const dx = e.clientX - ui.lastX;
      const dy = e.clientY - ui.lastY;
      if (Math.hypot(dx, dy) > 4) ui.dragMoved = true;
      ui.targetYaw += dx * 0.55;
      ui.targetPitch = Math.max(-55, Math.min(60, ui.targetPitch + dy * 0.35));
      ui.lastX = e.clientX;
      ui.lastY = e.clientY;
    });
    v3c.addEventListener('pointerup', (e) => {
      ui.dragging = false;
      if (ui.pinMode && !ui.dragMoved) {
        const r = v3c.getBoundingClientRect();
        openPinComposer(
          Math.round(((e.clientX - r.left) / r.width) * 100),
          Math.round(((e.clientY - r.top) / r.height) * 100),
          `${ui.shader}:${Math.round(ui.poseDeg || 0)}deg`,
        );
      }
    });
    v3c.addEventListener('wheel', (e) => {
      e.preventDefault();
      ui.zoom = Math.max(0.55, Math.min(2.2, ui.zoom - e.deltaY * 0.0008));
    }, { passive: false });
  }

  $('btn-pin-cancel')?.addEventListener('click', () => {
    ui.pendingPin = null;
    $('pin-composer')?.classList.add('hidden');
    renderPins();
  });

  $('btn-pin-save')?.addEventListener('click', async () => {
    if (!ui.pendingPin) return;
    const note = $('pin-note').value.trim();
    if (!note) { $('pin-note').focus(); return; }
    try {
      await StudioAPI.createTicket({
        stage_id: getStage().id,
        part: $('pin-part').value,
        pose: ui.pendingPin.pose,
        yaw: Math.round(((ui.yaw % 360) + 360) % 360),
        pitch: Math.round(ui.pitch),
        x: ui.pendingPin.x,
        y: ui.pendingPin.y,
        note,
      });
      ui.pendingPin = null;
      $('pin-note').value = '';
      $('pin-composer').classList.add('hidden');
    } catch (e) { toast(e.message, true); }
  });

  window.addEventListener('keydown', (e) => {
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName || '')) return;
    if (e.key === 'p' || e.key === 'P') $('btn-pin-mode')?.click();
    if (e.key === 'Escape') {
      ui.pendingPin = null;
      $('pin-composer')?.classList.add('hidden');
      renderPins();
    }
  });

  onRender(renderViewport);
}

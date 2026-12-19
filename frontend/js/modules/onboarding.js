/* Hello 3DNeko Studio — First-Run Onboarding Deployment Gate & Choreography Module */

import { StudioAPI } from '../core/api.js';
import {
  $,
  DOOR_OPEN_MS,
  applyDoorTiming,
  fmtMs,
  getAgent,
  onRender,
  renderAll,
  setOnboardingDoor,
  t,
  toast,
  toggleTheme,
  ui,
} from '../core/store.js';
import { createBlenderMarkController } from './blender_glass.js';
import { renderModelPicker } from './model_picker.js';
import {
  isSplashHidden,
  onSplashStateChange,
  playButtonLift,
  playHelloNekoSplash,
  playKeySound,
  stopMechanics,
  unlockAudio,
} from './splash.js';

const GLYPH_FADE_MS = 680;
const DOOR_SKIP_MS = 260;
const DOOR_SKIP_GUARD_MS = 150;
const WORD_SPLIT_RE = /[A-Za-z0-9/-]+|\s+|.[，。！？、；：）]?/gu;

const motionQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)') || null;

// Choreography & gate state
let scene = 'blank';
let welcome = 'playing'; // 'playing' | 'skipped' | 'finished'
let reduced = Boolean(motionQuery?.matches);
let sceneTimer = null;
let doorTimer = null;
let doorOpenedAt = 0;
let wasGateVisible = false;
let lastChoreoDepsKey = '';
let lastGuideKey = '';
let enterDockEl = null;
let lastWelcomeLang = '';
let blenderMark = null;

// Action busy state
let probingBlender = false;
let browsingBlender = false;
let testingHello = false;
let testingMcp = false;
let blenderError = '';

// Custom accessible Agent combobox state
let selectOpen = false;
let keyboardIndex = null;
let hoveredIndex = null;
let pickedAgentId = '';
let pickTimer = null;
let lastOptionsStructKey = '';
let currentAgents = [];
let currentAgentId = '';

function guideDuration(title, body, pace) {
  return (Array.from(title + body).length + 1) * pace + GLYPH_FADE_MS;
}

function buildGuideElement(title, body, pace) {
  let index = 0;
  const fillLine = (target, line) => {
    const srHidden = document.createElement('span');
    srHidden.setAttribute('aria-hidden', 'true');
    const tokens = line.match(WORD_SPLIT_RE) || [];
    for (const token of tokens) {
      const wordSpan = document.createElement('span');
      wordSpan.className = 'ob-word';
      for (const ch of Array.from(token)) {
        const glyph = document.createElement('span');
        glyph.className = 'ob-glyph';
        glyph.style.setProperty('--delay', `${index++ * pace}ms`);
        glyph.textContent = ch;
        wordSpan.append(glyph);
      }
      srHidden.append(wordSpan);
    }
    target.append(srHidden);
  };

  const aside = document.createElement('aside');
  aside.className = 'ob-guide';

  const h2 = document.createElement('h2');
  h2.setAttribute('aria-label', title);
  fillLine(h2, title);

  const p = document.createElement('p');
  p.setAttribute('aria-label', body);
  fillLine(p, body);

  aside.append(h2, p);
  return aside;
}

function buildWelcomeParagraph(lang) {
  const prefix = lang === 'en' ? 'Now, welcome to ' : '现在，欢迎来到 ';
  const brand = 'Hello Neko';
  const pace = lang === 'en' ? 56 : 86;
  const prefixChars = Array.from(prefix);
  const brandChars = Array.from(brand);
  const totalChars = prefixChars.length + brandChars.length;
  const durationMs = (totalChars - 1) * pace + GLYPH_FADE_MS;

  const p = document.createElement('p');
  p.className = 'ob-welcome';
  p.id = 'ob-welcome';

  const sr = document.createElement('span');
  sr.className = 'ob-welcome-accessible';
  sr.textContent = `${prefix}${brand}`;

  const visual = document.createElement('span');
  visual.setAttribute('aria-hidden', 'true');
  prefixChars.forEach((ch, i) => {
    const sp = document.createElement('span');
    sp.style.setProperty('--glyph-offset', `${i * pace}ms`);
    sp.textContent = ch;
    visual.append(sp);
  });
  const b = document.createElement('b');
  brandChars.forEach((ch, i) => {
    const sp = document.createElement('span');
    sp.style.setProperty('--glyph-offset', `${(prefixChars.length + i) * pace}ms`);
    sp.textContent = ch;
    b.append(sp);
  });
  visual.append(b);
  p.append(sr, visual);

  return { p, durationMs };
}

function syncEnterDock(entering, lang, ready, door) {
  const view = $('onboarding-view');
  if (!view) return;
  if (!entering) {
    if (enterDockEl) {
      enterDockEl.remove();
      enterDockEl = null;
      lastWelcomeLang = '';
    }
    return;
  }

  const label = t('obEnterReady');
  const disabled = !ready || door !== 'idle';

  if (!enterDockEl) {
    const dock = document.createElement('div');
    dock.className = 'ob-enter-dock';
    const { p, durationMs } = buildWelcomeParagraph(lang);
    dock.style.setProperty('--welcome-duration', `${durationMs}ms`);

    const stage = document.createElement('div');
    stage.className = 'ob-enter-stage';

    const btn = document.createElement('button');
    btn.className = 'ob-enter';
    btn.type = 'button';
    btn.id = 'ob-btn-enter';
    btn.setAttribute('aria-describedby', 'ob-welcome');
    btn.disabled = disabled;

    const halo = document.createElement('span');
    halo.className = 'ob-halo';
    halo.dataset.lit = 'true';
    halo.setAttribute('aria-hidden', 'true');
    const ray = document.createElement('i');
    ray.className = 'ob-ray';
    halo.append(ray);

    const txt = document.createElement('span');
    txt.id = 'ob-btn-enter-text';
    txt.textContent = label;

    const arrow = document.createElement('span');
    arrow.setAttribute('aria-hidden', 'true');
    arrow.textContent = '↗';

    btn.append(halo, txt, arrow);
    btn.addEventListener('click', () => { void handleEnterStudio(); });

    stage.append(btn);
    dock.append(p, stage);
    view.append(dock);
    enterDockEl = dock;
    lastWelcomeLang = lang;
    return;
  }

  if (lastWelcomeLang !== lang) {
    const oldP = enterDockEl.querySelector('#ob-welcome');
    const { p, durationMs } = buildWelcomeParagraph(lang);
    enterDockEl.style.setProperty('--welcome-duration', `${durationMs}ms`);
    if (oldP) oldP.replaceWith(p);
    else enterDockEl.prepend(p);
    lastWelcomeLang = lang;
  }

  const btn = enterDockEl.querySelector('#ob-btn-enter');
  if (btn) btn.disabled = disabled;
  const txt = enterDockEl.querySelector('#ob-btn-enter-text');
  if (txt) txt.textContent = label;
}

function syncMechanics(target, property) {
  if (
    property !== 'transform'
    || !(target instanceof Element)
    || !target.matches(':is(.model-chip,.ob-status) > span:first-child')
  ) {
    return;
  }
  const stroke = target.getAnimations().find(
    (a) => typeof CSSTransition !== 'undefined' && a instanceof CSSTransition && a.transitionProperty === property,
  );
  if (!stroke?.effect) return;
  const key = target.parentElement;
  if (!key) return;
  const { duration, delay = 0 } = stroke.effect.getComputedTiming();
  if (typeof duration !== 'number' || duration < 450) return;
  const impact = delay + duration * 0.8;
  const action = key.matches('.is-selected,[data-passed="true"]') ? 'lock' : 'sink';
  const cue = () => {
    if (
      stroke.playState !== 'running'
      || !key.isConnected
      || document.hidden
      || key.closest('[data-opening="true"]')
    ) {
      return;
    }
    const ms = impact - Number(stroke.currentTime);
    if (ms > 100) requestAnimationFrame(cue);
    else if (ms > -25) playKeySound(action, ms);
  };
  requestAnimationFrame(cue);
}

function bounceOnClick(target) {
  const button = target instanceof Element ? target.closest('button') : null;
  if (
    !button
    || button.disabled
    || !button.animate
    || button.matches('.model-chip, .effort-tick-btn, [role="combobox"], .ob-door-skip')
  ) {
    return;
  }

  // Pick up an in-flight cue or a rapid second click without snapping to rest.
  const start = getComputedStyle(button).transform;
  for (const motion of button.getAnimations()) {
    if (
      motion.id === 'ob-click'
      || (typeof CSSAnimation !== 'undefined' && motion instanceof CSSAnimation && motion.animationName === 'ob-rebound')
    ) {
      motion.cancel();
    }
  }
  const lift = button.matches('.ob-action, .ob-actions button, .ob-enter') ? 11 : 5;
  button.animate([
    { transform: start, offset: 0, easing: 'ease-out' },
    { transform: 'translateY(3px) scale(1.04,.87)', offset: 0.13, easing: 'cubic-bezier(.27,0,.5,.74)' },
    { transform: `translateY(-${lift * 0.42}px) scale(.975,1.075)`, offset: 0.23, easing: 'cubic-bezier(.24,.68,.52,1)' },
    { transform: `translateY(-${lift}px) scale(.995,1.01)`, offset: 0.42, easing: 'cubic-bezier(.44,0,.81,.54)' },
    { transform: 'translateY(1.8px) scale(1.02,.94)', offset: 0.66, easing: 'ease-out' },
    { transform: `translateY(-${lift * 0.24}px) scale(.994,1.016)`, offset: 0.81, easing: 'ease-in' },
    { transform: 'translateY(.5px) scale(1.005,.99)', offset: 0.93, easing: 'ease-out' },
    { offset: 1 },
  ], { id: 'ob-click', duration: 740 });
}

/* =====================================================================
   CUSTOM ACCESSIBLE AGENT COMBOBOX (Golden-Ratio Gradient Reversal)
   ===================================================================== */

function agentLabel(agent) {
  return `${agent.name} · ${t(agent.available ? 'avail' : 'unavail')}`;
}

function getSelectCursor() {
  const selectedIdx = currentAgents.findIndex((a) => a.id === currentAgentId);
  if (hoveredIndex !== null) return hoveredIndex;
  if (keyboardIndex !== null) return keyboardIndex;
  return Math.max(0, selectedIdx);
}

function closeAgentSelect() {
  if (!selectOpen && !pickedAgentId) return;
  selectOpen = false;
  hoveredIndex = null;
  keyboardIndex = null;
  if (pickTimer) {
    clearTimeout(pickTimer);
    pickTimer = null;
  }
  pickedAgentId = '';
  syncAgentSelectDOM();
}

function toggleAgentSelect() {
  hoveredIndex = null;
  const selectedIdx = currentAgents.findIndex((a) => a.id === currentAgentId);
  keyboardIndex = Math.max(0, selectedIdx);
  selectOpen = !selectOpen;
  syncAgentSelectDOM();
}

function chooseAgentOption(id) {
  if (pickedAgentId) return;
  if (id === currentAgentId) {
    closeAgentSelect();
    return;
  }
  pickedAgentId = id;
  syncAgentSelectDOM();
  void selectAgent(id);
  if (pickTimer) clearTimeout(pickTimer);
  pickTimer = setTimeout(() => {
    pickTimer = null;
    selectOpen = false;
    pickedAgentId = '';
    syncAgentSelectDOM();
  }, 520);
}

function syncAgentSelectDOM() {
  const trigger = $('ob-agent-select');
  const valEl = $('ob-agent-value');
  const listbox = $('ob-options');
  if (!trigger || !valEl || !listbox) return;

  const selectedIdx = currentAgents.findIndex((a) => a.id === currentAgentId);
  const current = selectedIdx >= 0 ? currentAgents[selectedIdx] : null;
  const cursor = getSelectCursor();

  trigger.disabled = !currentAgents.length;
  trigger.setAttribute('aria-expanded', String(selectOpen));
  if (selectOpen && currentAgents.length) {
    trigger.setAttribute('aria-activedescendant', `ob-option-${cursor}`);
  } else {
    trigger.removeAttribute('aria-activedescendant');
  }
  valEl.textContent = current ? agentLabel(current) : '—';

  listbox.classList.toggle('hidden', !selectOpen);
  if (!selectOpen) return;

  const structKey = `${ui.lang}|${currentAgents.map((a) => `${a.id}:${a.name}:${a.available ? 1 : 0}`).join(',')}`;
  if (lastOptionsStructKey !== structKey || listbox.children.length !== currentAgents.length) {
    lastOptionsStructKey = structKey;
    listbox.innerHTML = '';
    currentAgents.forEach((a, i) => {
      const opt = document.createElement('div');
      opt.id = `ob-option-${i}`;
      opt.setAttribute('role', 'option');
      opt.dataset.agentId = a.id;
      opt.textContent = agentLabel(a);
      opt.addEventListener('mouseenter', () => {
        hoveredIndex = i;
        keyboardIndex = null;
        syncAgentSelectDOM();
      });
      opt.addEventListener('mouseleave', () => {
        hoveredIndex = null;
        syncAgentSelectDOM();
      });
      opt.addEventListener('mousedown', (e) => e.preventDefault());
      opt.addEventListener('click', () => {
        chooseAgentOption(a.id);
        trigger.focus();
      });
      listbox.append(opt);
    });
  }

  const effectiveSelected = pickedAgentId || currentAgentId;
  Array.from(listbox.children).forEach((opt, i) => {
    const isSel = opt.dataset.agentId === effectiveSelected;
    const isCur = !pickedAgentId && cursor === i;
    opt.setAttribute('aria-selected', String(isSel));
    opt.dataset.cursor = String(isCur);
  });

  if (keyboardIndex !== null) {
    listbox.children[keyboardIndex]?.scrollIntoView?.({ block: 'nearest' });
  }
}

/* =====================================================================
   CHOREOGRAPHY STATE MACHINE & UI RENDER
   ===================================================================== */

function clearSceneTimer() {
  if (sceneTimer !== null) {
    clearTimeout(sceneTimer);
    sceneTimer = null;
  }
}

function resetOnboardingRuntime() {
  clearSceneTimer();
  if (doorTimer !== null) {
    clearTimeout(doorTimer);
    doorTimer = null;
  }
  doorOpenedAt = 0;
  closeAgentSelect();
  scene = 'blank';
  welcome = 'playing';
  lastChoreoDepsKey = '';
  lastGuideKey = '';
  blenderError = '';
  blenderMark?.setAnimate(false);
  const view = $('onboarding-view');
  if (view) {
    view.dataset.opening = 'false';
    view.dataset.doorSkipping = 'false';
  }
  $('ob-door-skip')?.classList.add('hidden');
  syncEnterDock(false, ui.lang, false, 'idle');
}

function getSkipAction(blenderOk, ready) {
  if (reduced || ui.onboardingDoor !== 'idle') return null;
  if (scene === 'left-rise') return { target: 'left-cue', labelKey: 'obSkipAnim' };
  if (scene === 'left-guide') return { target: 'left-cue', labelKey: 'obSkipCaption' };
  if (scene === 'left-cue' && blenderOk) return { target: 'right-cue', labelKey: 'obSkipAnim' };
  if (scene === 'right-rise') return { target: 'right-cue', labelKey: 'obSkipAnim' };
  if (scene === 'right-guide') return { target: 'right-cue', labelKey: 'obSkipCaption' };
  if ((scene === 'right-cue' || scene === 'settle') && ready) return { target: 'enter-skip', labelKey: 'obSkipAnim' };
  if (scene === 'enter' && welcome === 'playing') return { target: 'welcome', labelKey: 'obSkipCaption' };
  return null;
}

function skipCaption() {
  const chk = ui.serverState?.onboarding_checks || {};
  const action = getSkipAction(Boolean(chk.blender_ok), Boolean(chk.ready));
  if (!action) return;
  if (action.target === 'welcome') {
    welcome = 'skipped';
  } else if (action.target === 'enter-skip') {
    scene = 'enter';
    welcome = 'skipped';
  } else {
    scene = action.target;
  }
  syncOnboardingUI();
}

function skipDoorOpening() {
  if (ui.onboardingDoor !== 'opening') return;
  if (doorTimer !== null) {
    clearTimeout(doorTimer);
    doorTimer = null;
  }
  stopMechanics();
  setOnboardingDoor('skipping');
  doorTimer = window.setTimeout(() => {
    doorTimer = null;
    setOnboardingDoor('idle');
  }, reduced ? 1 : DOOR_SKIP_MS);
}

function finishWelcome() {
  if (welcome === 'playing') {
    welcome = 'finished';
    syncOnboardingUI();
  }
}

function scheduleChoreography(awake, blenderOk, ready, leftMs, rightMs) {
  if (scene !== 'enter') welcome = 'playing';
  if (!awake) {
    clearSceneTimer();
    lastChoreoDepsKey = '';
    if (scene !== 'blank') {
      scene = 'blank';
    }
    return;
  }

  const depsKey = `${awake}|${blenderOk}|${ready}|${scene}|${reduced}|${leftMs}|${rightMs}`;
  if (depsKey === lastChoreoDepsKey) return;
  lastChoreoDepsKey = depsKey;
  clearSceneTimer();

  let next = null;
  let delay = 0;
  if (!blenderOk && (scene.startsWith('right') || scene === 'settle' || scene === 'enter')) {
    next = 'left-guide';
    delay = 0;
  } else {
    switch (scene) {
      case 'blank': next = 'left-rise'; delay = 600; break;
      case 'left-rise': next = 'left-guide'; delay = 2400; break;
      case 'right-rise': next = 'right-guide'; delay = 2400; break;
      case 'left-guide': next = 'left-cue'; delay = leftMs; break;
      case 'right-guide': next = 'right-cue'; delay = rightMs; break;
      case 'left-cue':
        if (!blenderOk) return;
        next = 'right-rise';
        delay = 1500;
        break;
      case 'right-cue':
        if (!ready) return;
        next = 'settle';
        delay = 1500;
        break;
      case 'settle':
        next = ready ? 'enter' : 'right-guide';
        delay = ready ? 2500 : 0;
        break;
      case 'enter':
        if (ready) return;
        next = 'right-guide';
        delay = 0;
        break;
      default:
        return;
    }
  }

  sceneTimer = window.setTimeout(() => {
    sceneTimer = null;
    scene = next;
    syncOnboardingUI();
  }, reduced ? 1 : delay);
}

function syncOnboardingUI() {
  const S = ui.serverState;
  const view = $('onboarding-view');
  if (!view) return;

  const door = ui.onboardingDoor;
  const showGate = Boolean(S) && (!S.onboarding_completed || door !== 'idle');

  if (!showGate) {
    if (wasGateVisible) {
      wasGateVisible = false;
      resetOnboardingRuntime();
    }
    return;
  }
  wasGateVisible = true;

  const ag = getAgent();
  const chk = S.onboarding_checks || { blender_ok: false, agent_ok: false, ready: false };
  const bl = S.blender || {};
  const hs = S.last_handshake;
  const activeModel = (ag && S.active_models && S.active_models[ag.id]) || '';
  const activeEffort = (ag && S.active_efforts && S.active_efforts[ag.id]) || '';

  const lang = ui.lang === 'en' ? 'en' : 'zh';
  const leftTitle = t('obGuideLeftTitle');
  const rightTitle = t('obGuideRightTitle');
  const leftText = t('obGuideLeft');
  const rightText = t('obGuideRight');
  const pace = lang === 'zh' ? 82 : 43;
  const awake = isSplashHidden() && Boolean(S);

  scheduleChoreography(
    awake,
    Boolean(chk.blender_ok),
    Boolean(chk.ready),
    guideDuration(leftTitle, leftText, pace),
    guideDuration(rightTitle, rightText, pace),
  );

  const left = scene.startsWith('left');
  const right = scene.startsWith('right');
  const entering = scene === 'enter';
  const doorsAtRest = scene === 'settle' || entering;
  const opening = door === 'opening' || door === 'skipping';
  const doorSkipping = door === 'skipping';
  const focus = opening
    ? 'wide'
    : scene.includes('rise')
      ? 'rising'
      : left
        ? 'left'
        : right
          ? 'right'
          : scene;

  // Root state attributes
  view.dataset.scene = scene;
  view.dataset.focus = focus;
  view.dataset.opening = String(opening);
  view.dataset.doorSkipping = String(doorSkipping);
  view.dataset.welcomeSkipped = String(welcome === 'skipped');
  view.setAttribute('lang', lang);

  // Topbar inert state
  const topbar = $('ob-topbar');
  if (topbar) topbar.inert = scene === 'blank' || opening;

  // Left wing (Headless Blender)
  const leftCard = $('ob-card-blender');
  if (leftCard) {
    leftCard.dataset.visible = String(scene !== 'blank');
    leftCard.inert = scene === 'blank' || right || scene === 'settle' || opening;
  }
  const leftHalo = $('ob-halo-left');
  if (leftHalo) leftHalo.dataset.lit = String(focus === 'left');
  blenderMark?.setAnimate(!reduced && scene !== 'blank');

  const leftPassed = Boolean(chk.blender_ok && (!left || scene === 'left-cue'));
  const badge1 = $('ob-chk1-badge');
  const badge1Text = $('ob-chk1-badge-text');
  if (badge1) badge1.dataset.passed = String(leftPassed);
  if (badge1Text) badge1Text.textContent = leftPassed ? t('obPassed') : t('obUnchecked');

  const blExe = $('ob-bl-exe');
  if (blExe) blExe.textContent = bl.executable_label || '—';
  const blVer = $('ob-bl-ver');
  if (blVer) {
    const blVerDisplay = bl.probed
      ? `v${bl.version} · ${bl.cycles_device}`
      : (bl.version === 'pending_probe' ? t('blPendingProbe') : (bl.version || '—'));
    blVer.textContent = blVerDisplay;
  }

  const probeBtn = $('ob-btn-probe');
  const probeBtnText = $('ob-btn-probe-text');
  if (probeBtn) probeBtn.disabled = probingBlender;
  if (probeBtnText) probeBtnText.textContent = probingBlender ? t('obProbing') : t('obProbeBtn');

  const pathInput = $('ob-path-input');
  const pathApply = $('ob-path-apply');
  if (pathApply && pathInput) {
    pathApply.disabled = browsingBlender || !pathInput.value.trim();
  }
  const blReply = $('ob-bl-reply');
  if (blReply) {
    if (blenderError) {
      blReply.textContent = blenderError;
      blReply.classList.remove('hidden');
    } else {
      blReply.textContent = '';
      blReply.classList.add('hidden');
    }
  }

  // Right wing (Agent Handshake)
  const rightCard = $('ob-card-agent');
  if (rightCard) {
    rightCard.dataset.visible = String(right || doorsAtRest);
    rightCard.inert = (!right && !entering) || opening;
  }
  const rightHalo = $('ob-halo-right');
  if (rightHalo) rightHalo.dataset.lit = String(focus === 'right');

  const rightPassed = Boolean(chk.agent_ok && (scene === 'right-cue' || doorsAtRest));
  const badge2 = $('ob-chk2-badge');
  const badge2Text = $('ob-chk2-badge-text');
  if (badge2) badge2.dataset.passed = String(rightPassed);
  if (badge2Text) badge2Text.textContent = rightPassed ? t('obPassed') : t('obNotHandshaked');

  currentAgents = Array.isArray(S.agents) ? S.agents : [];
  currentAgentId = ag ? ag.id : '';
  syncAgentSelectDOM();

  if (ag) {
    renderModelPicker($('ob-prism-mount'), ag, activeModel, activeEffort, { variant: 'onboarding' });
  }

  const hsReply = $('ob-hs-reply');
  if (hsReply) {
    if (hs) {
      hsReply.classList.remove('hidden');
      hsReply.textContent = `[${hs.agent_name} · ${fmtMs(hs.latency_ms)}] ${hs.reply}`;
    } else {
      hsReply.classList.add('hidden');
    }
  }

  const helloBtn = $('ob-btn-hello');
  const helloBtnText = $('ob-btn-hello-text');
  if (helloBtn) helloBtn.disabled = testingHello || !ag;
  if (helloBtnText) helloBtnText.textContent = testingHello ? t('obTesting') : t('obHelloBtn');

  const mcpBtn = $('ob-btn-mcp');
  const mcpBtnText = $('ob-btn-mcp-text');
  if (mcpBtn) mcpBtn.disabled = testingMcp;
  if (mcpBtnText) mcpBtnText.textContent = testingMcp ? t('obTesting') : t('obMcpBtn');

  // Floating caption + mobile inline guide
  const guideSide = (left && scene !== 'left-rise') || scene === 'right-rise'
    ? 'left'
    : (right || doorsAtRest ? 'right' : null);
  const captionEl = $('ob-caption');
  const mobileLeft = $('ob-mobile-guide-left');
  const mobileRight = $('ob-mobile-guide-right');

  if (!guideSide) {
    lastGuideKey = '';
    captionEl?.classList.add('hidden');
    mobileLeft?.classList.add('hidden');
    mobileRight?.classList.add('hidden');
  } else {
    const guideKey = `${guideSide}|${lang}`;
    if (guideKey !== lastGuideKey) {
      lastGuideKey = guideKey;
      const title = guideSide === 'left' ? leftTitle : rightTitle;
      const body = guideSide === 'left' ? leftText : rightText;
      if (captionEl) {
        captionEl.className = `ob-caption ob-caption-${guideSide}`;
        captionEl.replaceChildren(buildGuideElement(title, body, pace));
      }
      if (mobileLeft) {
        if (guideSide === 'left') {
          mobileLeft.replaceChildren(buildGuideElement(title, body, pace));
          mobileLeft.classList.remove('hidden');
        } else {
          mobileLeft.replaceChildren();
          mobileLeft.classList.add('hidden');
        }
      }
      if (mobileRight) {
        if (guideSide === 'right') {
          mobileRight.replaceChildren(buildGuideElement(title, body, pace));
          mobileRight.classList.remove('hidden');
        } else {
          mobileRight.replaceChildren();
          mobileRight.classList.add('hidden');
        }
      }
    }
  }

  // Footer progress & skip button
  const step1 = $('ob-step-1');
  const step2 = $('ob-step-2');
  const step3 = $('ob-step-3');
  if (step1) step1.dataset.on = String(scene !== 'blank');
  if (step2) step2.dataset.on = String(right || doorsAtRest);
  if (step3) step3.dataset.on = String(entering);

  const skipBtn = $('ob-skip-btn');
  if (skipBtn) {
    const skipAction = getSkipAction(Boolean(chk.blender_ok), Boolean(chk.ready));
    const canSkip = Boolean(skipAction) && door === 'idle';
    skipBtn.classList.toggle('hidden', !canSkip);
    if (skipAction) skipBtn.textContent = t(skipAction.labelKey);
  }

  const doorSkipBtn = $('ob-door-skip');
  if (doorSkipBtn) {
    doorSkipBtn.classList.toggle('hidden', door !== 'opening' || reduced);
  }

  // Enter dock
  syncEnterDock(entering, lang, Boolean(chk.ready), door);
}

/* =====================================================================
   BACKEND ACTIONS
   ===================================================================== */

async function handleToggleLang() {
  const next = ui.lang === 'zh' ? 'en' : 'zh';
  try {
    const updated = await StudioAPI.setPreferences({ lang: next });
    ui.serverState = updated;
    renderAll();
  } catch {
    ui.lang = next;
    renderAll();
  }
}

async function handleProbeBlender() {
  probingBlender = true;
  blenderError = '';
  syncOnboardingUI();
  try {
    const res = await StudioAPI.probeBlender();
    toast(`Blender v${res.version} (${res.cycles_device})`);
    ui.serverState = await StudioAPI.getState();
    renderAll();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    blenderError = msg;
    toast(msg, true);
  } finally {
    probingBlender = false;
    syncOnboardingUI();
  }
}

async function applyBlenderPath(rawPath) {
  const trimmed = String(rawPath || '').trim();
  if (!trimmed) return;
  browsingBlender = true;
  blenderError = '';
  syncOnboardingUI();
  try {
    const res = await StudioAPI.setBlenderPath(trimmed);
    if (res.state) {
      ui.serverState = res.state;
      renderAll();
    } else {
      ui.serverState = await StudioAPI.getState();
      renderAll();
    }
    if (res.blender) {
      toast(`Blender v${res.blender.version} (${res.blender.cycles_device})`);
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    blenderError = msg;
    toast(msg, true);
  } finally {
    browsingBlender = false;
    syncOnboardingUI();
  }
}

async function selectAgent(id) {
  try {
    await StudioAPI.selectAgent(id);
    ui.serverState = await StudioAPI.getState();
    renderAll();
  } catch (err) {
    toast(err instanceof Error ? err.message : String(err), true);
  }
}

async function handleHelloPing() {
  const ag = getAgent();
  if (!ag) return;
  testingHello = true;
  syncOnboardingUI();
  try {
    const res = await StudioAPI.pingAgent({ agent_id: ag.id, message: t('helloPrompt') });
    toast(res.ok ? `${res.agent_name}: ${fmtMs(res.latency_ms)}` : res.reply, !res.ok);
    ui.serverState = await StudioAPI.getState();
    renderAll();
  } catch (err) {
    toast(err instanceof Error ? err.message : String(err), true);
  } finally {
    testingHello = false;
    syncOnboardingUI();
  }
}

async function handleMcpPing() {
  testingMcp = true;
  syncOnboardingUI();
  try {
    const res = await StudioAPI.pingAgent({ agent_id: 'mcp_bridge' });
    toast(`${res.agent_name} · ${fmtMs(res.latency_ms)}`, !res.ok);
    ui.serverState = await StudioAPI.getState();
    renderAll();
  } catch (err) {
    toast(err instanceof Error ? err.message : String(err), true);
  } finally {
    testingMcp = false;
    syncOnboardingUI();
  }
}

async function handleEnterStudio() {
  const chk = ui.serverState?.onboarding_checks;
  if (!chk?.ready || ui.onboardingDoor !== 'idle') return;
  setOnboardingDoor('requesting');
  try {
    const updated = await StudioAPI.completeOnboarding();
    ui.serverState = updated;
    // A quick entry can interrupt the button's scheduled water drop.
    stopMechanics();
    doorOpenedAt = performance.now();
    setOnboardingDoor('opening');
    if (doorTimer !== null) clearTimeout(doorTimer);
    doorTimer = window.setTimeout(() => {
      doorTimer = null;
      setOnboardingDoor('idle');
    }, reduced ? 80 : DOOR_OPEN_MS);
  } catch (err) {
    setOnboardingDoor('idle');
    toast(err instanceof Error ? err.message : String(err), true);
  }
}

/* =====================================================================
   INITIALIZATION
   ===================================================================== */

export function initOnboarding() {
  blenderMark = createBlenderMarkController($('ob-blender-canvas'), $('ob-blender-fallback'));
  const view = $('onboarding-view');
  if (view) {
    applyDoorTiming(view);

    // Unlock audio engine on first gesture inside onboarding
    view.addEventListener('pointerdown', unlockAudio, { capture: true });
    view.addEventListener('keydown', unlockAudio, { capture: true });

    // Capture-phase elastic button bounce on click
    view.addEventListener('click', (event) => {
      if (!reduced && ui.onboardingDoor === 'idle') bounceOnClick(event.target);
    }, { capture: true });

    // Clicking neutral backdrop advances active choreography, or skips the door reveal
    view.addEventListener('click', (event) => {
      if (ui.onboardingDoor === 'opening') {
        if (performance.now() - doorOpenedAt < DOOR_SKIP_GUARD_MS) return;
        skipDoorOpening();
        return;
      }
      if (ui.onboardingDoor !== 'idle' || !(event.target instanceof Element)) return;
      const chk = ui.serverState?.onboarding_checks || {};
      if (!getSkipAction(Boolean(chk.blender_ok), Boolean(chk.ready))) return;
      if (event.target.closest('button, a, input, select, textarea, label, .ob-path, .ob-select, .ob-picker')) return;
      skipCaption();
    });

    // Rebound cue -> water-drop audio + mark welcome finished
    view.addEventListener('animationstart', (event) => {
      if (
        !reduced
        && ui.onboardingDoor === 'idle'
        && event.animationName === 'ob-rebound'
        && event.target instanceof HTMLButtonElement
        && !event.target.disabled
      ) {
        if (event.target.id === 'ob-btn-enter') finishWelcome();
        void playButtonLift();
      }
    });

    // Keycap / status pill lift & sink -> peak-aligned Cherry MX Brown switch sound
    view.addEventListener('transitionstart', (event) => {
      if (!reduced && ui.onboardingDoor !== 'opening' && ui.onboardingDoor !== 'skipping') {
        syncMechanics(event.target, event.propertyName);
      }
    });
  }

  document.addEventListener('keydown', (event) => {
    if (ui.onboardingDoor !== 'opening' || event.repeat) return;
    if (event.key === 'Escape' || event.key === ' ' || event.key === 'Enter') {
      if (performance.now() - doorOpenedAt < DOOR_SKIP_GUARD_MS) return;
      event.preventDefault();
      skipDoorOpening();
    }
  });

  // Topbar controls
  $('ob-btn-replay')?.addEventListener('click', () => playHelloNekoSplash(true));
  $('ob-btn-theme')?.addEventListener('click', toggleTheme);
  $('ob-btn-lang')?.addEventListener('click', () => { void handleToggleLang(); });

  // Left card: Headless Blender probe & manual path
  $('ob-btn-probe')?.addEventListener('click', () => { void handleProbeBlender(); });
  const pathInput = $('ob-path-input');
  const pathApply = $('ob-path-apply');
  pathInput?.addEventListener('input', () => {
    if (pathApply) pathApply.disabled = browsingBlender || !pathInput.value.trim();
  });
  $('ob-path-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    void applyBlenderPath(pathInput ? pathInput.value : '');
  });

  // Right card: Custom Agent combobox & handshakes
  const selectTrigger = $('ob-agent-select');
  selectTrigger?.addEventListener('click', toggleAgentSelect);
  selectTrigger?.addEventListener('keydown', (e) => {
    if (!selectOpen && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      toggleAgentSelect();
      return;
    }
    if (!selectOpen) return;
    if (e.key === 'Tab') {
      closeAgentSelect();
      return;
    }
    if (!['Escape', 'Home', 'End', 'ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) return;
    e.preventDefault();
    hoveredIndex = null;
    const cursor = getSelectCursor();
    switch (e.key) {
      case 'Escape': closeAgentSelect(); break;
      case 'Home': keyboardIndex = 0; syncAgentSelectDOM(); break;
      case 'End': keyboardIndex = Math.max(0, currentAgents.length - 1); syncAgentSelectDOM(); break;
      case 'ArrowDown': keyboardIndex = Math.min(currentAgents.length - 1, cursor + 1); syncAgentSelectDOM(); break;
      case 'ArrowUp': keyboardIndex = Math.max(0, cursor - 1); syncAgentSelectDOM(); break;
      default:
        if (currentAgents[cursor]) chooseAgentOption(currentAgents[cursor].id);
        break;
    }
  });

  document.addEventListener('pointerdown', (e) => {
    if (!selectOpen) return;
    const root = $('ob-select-root');
    if (root && !root.contains(e.target)) closeAgentSelect();
  });

  $('ob-btn-hello')?.addEventListener('click', () => { void handleHelloPing(); });
  $('ob-btn-mcp')?.addEventListener('click', () => { void handleMcpPing(); });
  $('ob-skip-btn')?.addEventListener('click', skipCaption);
  $('ob-door-skip')?.addEventListener('click', (e) => {
    e.stopPropagation();
    skipDoorOpening();
  });

  motionQuery?.addEventListener?.('change', () => {
    reduced = Boolean(motionQuery.matches);
    syncOnboardingUI();
  });

  onSplashStateChange(() => {
    syncOnboardingUI();
  });

  onRender(syncOnboardingUI);
}

/* Hello 3DNeko Studio — Multi-Vendor AI 3D Modeling API Console + BYOK Key Vault */

import { StudioAPI } from '../core/api.js';
import { $, StudioApp, escHtml, getStage, onRender, toast, ui } from '../core/store.js';

const ACTION_LABELS = {
  hunyuan3d: [
    { id: 'generate', zh: 'Pro 3D (多视图/单图)', en: 'Pro 3D (Multi-View)' },
    { id: 'rapid', zh: 'Rapid 3D (极速)', en: 'Rapid 3D (Fast)' },
  ],
  tripo3d: [
    { id: 'generate', zh: 'v3 多视图 / 单图 / 文生', en: 'v3 Multiview / Image / Text' },
  ],
  meshy: [
    { id: 'generate', zh: 'v2 多图 / 单图 / 文生', en: 'v2 Multi-Image / Text' },
  ],
  rodin_cli: [
    { id: 'generate', zh: 'Generate (整模)', en: 'Generate (Full)' },
    { id: 'bang', zh: 'BANG (拆件)', en: 'BANG (Split Parts)' },
    { id: 'rigging', zh: 'Rigging (绑骨)', en: 'Rigging (Auto-Rig)' },
  ],
  generic_http: [
    { id: 'generate', zh: 'Generate (通用 HTTP)', en: 'Generate (HTTP API)' },
  ],
};

const CREDENTIAL_SCHEMAS = {
  hunyuan3d: [
    { key: 'TENCENTCLOUD_SECRET_ID', secret: true, zh: 'SecretId（腾讯云）', en: 'SecretId (Tencent Cloud)', ph: 'AKID...' },
    { key: 'TENCENTCLOUD_SECRET_KEY', secret: true, zh: 'SecretKey（腾讯云）', en: 'SecretKey (Tencent Cloud)', ph: 'SecretKey...' },
    { key: 'HUNYUAN3D_REGION', secret: false, zh: '地域 Region（默认 ap-guangzhou）', en: 'Region (default ap-guangzhou)', ph: 'ap-guangzhou' },
    { key: 'HUNYUAN3D_ENDPOINT', secret: false, zh: '自定义接口域名（可选）', en: 'Custom Endpoint (optional)', ph: 'ai3d.tencentcloudapi.com' },
  ],
  tripo3d: [
    { key: 'TRIPO3D_API_KEY', secret: true, zh: 'Tripo3D API Key', en: 'Tripo3D API Key', ph: 'tsk_...' },
    { key: 'TRIPO3D_MODEL', secret: false, zh: '模型版本（默认 v3.1-20260211）', en: 'Model Version (default v3.1-20260211)', ph: 'v3.1-20260211' },
  ],
  meshy: [
    { key: 'MESHY_API_KEY', secret: true, zh: 'Meshy API Key', en: 'Meshy API Key', ph: 'msy_...' },
    { key: 'MESHY_AI_MODEL', secret: false, zh: '模型版本（默认 latest）', en: 'AI Model (default latest)', ph: 'latest' },
  ],
  rodin_cli: [
    { key: 'HELLO_3DNEKO_HYPER3D_CMD', secret: false, zh: 'Hyper3D CLI 命令或路径', en: 'Hyper3D CLI Command / Path', ph: 'hyper3d.cmd' },
  ],
  generic_http: [
    { key: 'HELLO_3DNEKO_3D_SUBMIT_URL', secret: false, zh: '提交任务 Submit URL', en: 'Submit URL', ph: 'http://127.0.0.1:8080/generate' },
    { key: 'HELLO_3DNEKO_3D_POLL_URL', secret: false, zh: '轮询状态 Poll URL（含 {id}）', en: 'Poll URL Template (with {id})', ph: 'http://127.0.0.1:8080/status/{id}' },
    { key: 'HELLO_3DNEKO_3D_API_KEY', secret: true, zh: 'Bearer Token（可选）', en: 'Bearer Token (optional)', ph: 'Bearer token...' },
  ],
};

const OFFICIAL_MCP_PRESETS = {
  hyper3d_rodin: {
    server: 'hyper3d',
    hintZh: 'Hyper3D Rodin 官方 MCP：支持图生/多视图生 3D 与 BANG 拆件，生成后自动回传 .glb 到当前阶段',
    hintEn: 'Hyper3D Rodin Official MCP: image/multiview-to-3D & BANG split, outputs .glb back to current stage',
  },
  tripo3d_mcp: {
    server: 'tripo3d',
    hintZh: 'Tripo3D 官方 MCP：支持 v3 多视图建模与低模直出，无需在本项目重复填 Key',
    hintEn: 'Tripo3D Official MCP: v3 multiview generation via host MCP session',
  },
  meshy_mcp: {
    server: 'meshy',
    hintZh: 'Meshy 官方 MCP：支持文生/多图 3D 与贴图细化，完成后将 .glb 挂载到本阶段',
    hintEn: 'Meshy Official MCP: text/multi-image-to-3D and retexturing via host MCP',
  },
  hunyuan3d_mcp: {
    server: 'hunyuan3d',
    hintZh: '腾讯混元 3D 官方 MCP：支持 Pro/Rapid 多视图出模，产出 .glb 后交由无头 Blender 质检',
    hintEn: 'Tencent Hunyuan3D Official MCP: Pro/Rapid multiview generation routed to Blender QA',
  },
  blender_mcp: {
    server: 'blender',
    hintZh: 'Blender 官方/社区 MCP：支持 generate_3d / generate_gaussian_world（高斯泼溅世界）与直接导入资产',
    hintEn: 'Blender MCP: supports generate_3d / generate_gaussian_world & direct asset import',
  },
  custom_mcp: {
    server: 'custom-3d-mcp',
    hintZh: '自定义 3D MCP Server：填写你在宿主已配置的 MCP 服务名即可透传调用指令',
    hintEn: 'Custom 3D MCP Server: enter your configured host MCP server name',
  },
};

const state = {
  boundImages: [],
  lastProviderLangKey: '',
  lastActionKey: '',
  keyPanelOpen: false,
  keyFormRenderKey: '',
  channelMode: 'byok', // 'byok' | 'mcp'
};

function syncProviderSelect(providers, isEn) {
  const provSel = $('mod-provider');
  if (!provSel || !providers.length) return;
  const key = `${isEn ? 'en' : 'zh'}:${providers.map((p) => `${p.id}:${p.available ? 1 : 0}`).join('|')}`;
  if (state.lastProviderLangKey === key) return;
  state.lastProviderLangKey = key;
  const prev = provSel.value || providers[0].id;
  provSel.innerHTML = providers.map((p) => {
    const label = isEn ? (p.name_en || p.name || p.id) : (p.name_zh || p.name || p.id);
    const dot = p.available ? '● ' : '';
    return `<option value="${escHtml(p.id)}">${escHtml(dot + label)}</option>`;
  }).join('');
  provSel.value = providers.some((p) => p.id === prev) ? prev : providers[0].id;
}

function syncActionSelect(providerId, isEn) {
  const actSel = $('mod-action');
  if (!actSel) return;
  const opts = ACTION_LABELS[providerId] || ACTION_LABELS.generic_http;
  const key = `${providerId}:${isEn ? 'en' : 'zh'}`;
  if (state.lastActionKey === key) return;
  state.lastActionKey = key;
  const prev = actSel.value || opts[0].id;
  actSel.innerHTML = opts.map((o) => (
    `<option value="${escHtml(o.id)}">${escHtml(isEn ? o.en : o.zh)}</option>`
  )).join('');
  actSel.value = opts.some((o) => o.id === prev) ? prev : opts[0].id;
}

function renderCredentialFields(providerId, credSummary, isEn) {
  const panel = $('mod-key-panel');
  const fieldsWrap = $('mod-key-fields');
  if (!panel || !fieldsWrap) return;
  panel.classList.toggle('hidden', !state.keyPanelOpen);

  const toggleBtn = $('btn-mod-key-toggle');
  if (toggleBtn) {
    toggleBtn.textContent = state.keyPanelOpen
      ? (isEn ? 'Close' : '收起')
      : (isEn ? 'API Key' : '配置密钥');
    toggleBtn.classList.toggle('btn-active', state.keyPanelOpen);
  }
  const noteEl = $('mod-key-note');
  if (noteEl) {
    noteEl.textContent = isEn
      ? 'Saved locally in workspace (.studio_secrets.json) · never echoed in plaintext'
      : '仅保存在本机工作区 .studio_secrets.json，不上传、不回显明文';
  }
  const saveBtn = $('btn-mod-key-save');
  if (saveBtn) saveBtn.textContent = isEn ? 'Save Key' : '保存密钥';
  const cancelBtn = $('btn-mod-key-cancel');
  if (cancelBtn) cancelBtn.textContent = isEn ? 'Close' : '收起';
  const clearBtn = $('btn-mod-key-clear');
  const provCreds = (credSummary && credSummary[providerId]) || {};
  const anySet = Object.values(provCreds).some((item) => item && item.set);
  if (clearBtn) {
    clearBtn.textContent = isEn ? 'Clear' : '清除';
    clearBtn.classList.toggle('hidden', !anySet);
  }

  if (!state.keyPanelOpen) return;

  const schema = CREDENTIAL_SCHEMAS[providerId] || [];
  const renderKey = `${providerId}:${isEn ? 'en' : 'zh'}:${JSON.stringify(provCreds)}`;
  if (state.keyFormRenderKey === renderKey) return;
  state.keyFormRenderKey = renderKey;

  fieldsWrap.innerHTML = schema.map((f) => {
    const info = provCreds[f.key] || {};
    const label = isEn ? f.en : f.zh;
    if (f.secret) {
      const ph = info.set
        ? (isEn ? `Saved (${info.masked}) — leave blank to keep` : `已保存 (${info.masked})，留空保持不变`)
        : f.ph;
      return `
        <label class="ng-field">
          <span>${escHtml(label)}${info.set ? ' <b style="color:var(--success)">✓</b>' : ''}</span>
          <input type="password" autocomplete="off" data-cred-key="${escHtml(f.key)}" class="input mono" placeholder="${escHtml(ph)}" />
        </label>
      `;
    }
    return `
      <label class="ng-field">
        <span>${escHtml(label)}</span>
        <input type="text" data-cred-key="${escHtml(f.key)}" class="input mono" value="${escHtml(info.value || '')}" placeholder="${escHtml(f.ph)}" />
      </label>
    `;
  }).join('');
}

function renderModeling(S, st) {
  if (!S || !st) return;
  const card = $('left-modeling-card');
  if (!card) return;
  const isEn = ui.lang === 'en';

  // Always keep the 3D Modeling Key Vault & Official MCP console visible (user can fold it individually)
  card.classList.remove('hidden');

  // Sync BYOK vs Official MCP tabs
  const isMcpMode = state.channelMode === 'mcp';
  $('btn-mod-tab-byok')?.classList.toggle('is-active', !isMcpMode);
  $('btn-mod-tab-byok')?.setAttribute('aria-selected', String(!isMcpMode));
  $('btn-mod-tab-mcp')?.classList.toggle('is-active', isMcpMode);
  $('btn-mod-tab-mcp')?.setAttribute('aria-selected', String(isMcpMode));
  $('mod-pane-byok')?.classList.toggle('hidden', isMcpMode);
  $('mod-pane-mcp')?.classList.toggle('hidden', !isMcpMode);

  const providers = Array.isArray(S.modeling_providers) ? S.modeling_providers : [];
  syncProviderSelect(providers, isEn);

  const provSel = $('mod-provider');
  const provStatus = $('mod-provider-badge');
  const envHint = $('mod-env-hint');
  const activeId = (provSel && provSel.value) || (providers[0] && providers[0].id) || 'hunyuan3d';
  syncActionSelect(activeId, isEn);

  const credSummary = S.credentials_summary || {};
  const provCreds = credSummary[activeId] || {};
  const maskedBits = Object.values(provCreds)
    .filter((x) => x && x.secret && x.set && x.masked)
    .map((x) => x.masked);

  const found = providers.find((p) => p.id === activeId);
  if (provStatus) {
    if (isMcpMode) {
      provStatus.textContent = isEn ? 'Official MCP' : '官方 MCP';
      provStatus.className = 'badge mono badge-ok';
    } else if (found) {
      provStatus.textContent = found.available
        ? (isEn ? 'Key OK' : '密钥已就绪')
        : (isEn ? 'Set Key' : '待配密钥');
      provStatus.title = found.executable_label || '';
      provStatus.className = `badge mono ${found.available ? 'badge-ok' : 'badge-warn'}`;
    }
  }
  if (found && envHint) {
    const mv = found.supports_multiview
      ? (isEn ? '3-View Ready' : '支持三视图直出')
      : (isEn ? 'Single Image' : '单图模式');
    if (maskedBits.length) {
      envHint.textContent = `${mv} · ${isEn ? 'Key' : '密钥'} ${maskedBits[0]}`;
    } else if (found.available) {
      envHint.textContent = `${mv} · ${found.executable_label || 'OK'}`;
    } else {
      envHint.textContent = `${mv} · ${isEn ? 'Click API Key to configure' : '点击右侧配置密钥'}`;
    }
    envHint.title = found.env_hint || found.description || '';
  }

  renderCredentialFields(activeId, credSummary, isEn);

  const bindSummary = $('mod-images-summary');
  if (bindSummary) {
    let count = state.boundImages.length;
    if (!count && S.stages) {
      const anyBundle = Object.values(S.stages).find((x) => x.turnaround_bundle && Array.isArray(x.turnaround_bundle.views));
      if (anyBundle) count = anyBundle.turnaround_bundle.views.length;
    }
    bindSummary.textContent = count > 0
      ? (isEn ? `${count} turnaround slice(s) bound` : `已自动关联 ${count} 张三视图切片`)
      : (isEn ? 'No 2D slices bound yet (text-only or upload in 2D tab)' : '尚未绑定切片（可先在 2D 工坊切片，或纯文字预演）');
  }
}

export function loadTurnaroundIntoModeling(paths, brief) {
  state.boundImages = Array.isArray(paths) ? paths.filter(Boolean) : [];
  const promptEl = $('mod-prompt');
  if (promptEl && brief && !promptEl.value.trim()) {
    promptEl.value = brief;
  }
  $('left-modeling-card')?.classList.remove('hidden');
  StudioApp.setMode('blender_live');
  toast(ui.lang === 'en' ? `Loaded ${state.boundImages.length} slices into AI 3D console` : `已带入 ${state.boundImages.length} 张切片到 AI 3D 建模台`);
  renderModeling(ui.serverState, getStage());
}

export function initModeling() {
  $('btn-mod-tab-byok')?.addEventListener('click', () => {
    state.channelMode = 'byok';
    renderModeling(ui.serverState, getStage());
  });
  $('btn-mod-tab-mcp')?.addEventListener('click', () => {
    state.channelMode = 'mcp';
    renderModeling(ui.serverState, getStage());
  });

  const syncMcpVendor = () => {
    const vid = $('mod-mcp-vendor')?.value || 'hyper3d_rodin';
    const preset = OFFICIAL_MCP_PRESETS[vid] || OFFICIAL_MCP_PRESETS.hyper3d_rodin;
    const srvInp = $('mod-mcp-server-name');
    if (srvInp) srvInp.value = preset.server;
    const hintEl = $('mod-mcp-hint');
    if (hintEl) hintEl.textContent = ui.lang === 'en' ? preset.hintEn : preset.hintZh;
  };
  $('mod-mcp-vendor')?.addEventListener('change', syncMcpVendor);
  syncMcpVendor();

  const buildMcpModelingInstruction = () => {
    const vid = $('mod-mcp-vendor')?.value || 'hyper3d_rodin';
    const srv = ($('mod-mcp-server-name')?.value || '').trim() || (OFFICIAL_MCP_PRESETS[vid]?.server || '3d-mcp');
    const prompt = ($('mod-mcp-prompt')?.value || '').trim() || ($('mod-prompt')?.value || '').trim() || 'Generate clean quad-ready 3D asset for current stage';
    const st = getStage();
    const imgLine = state.boundImages.length ? `已绑定 2D 参考图：${state.boundImages.join(', ')}` : '若本阶段已有三视图或参考图请自动读取';
    return `[官方 3D MCP 建模调用 · Server: ${srv}]\n阶段：${st?.short || 'S1'} (${st?.title || ''})\n目标：请通过宿主已挂载的官方 3D MCP (${srv}) 生成 3D 资产（${prompt}）。\n${imgLine}\n生成完成后将 .glb 下载到当前工作区，并调用 studio_switch_asset 回流到 Hello 3DNeko Studio 进行无头 Blender 质检与后续精修。`;
  };

  $('btn-mod-mcp-copy')?.addEventListener('click', async () => {
    const txt = buildMcpModelingInstruction();
    try {
      await navigator.clipboard.writeText(txt);
      toast(ui.lang === 'en' ? 'Copied Official MCP instruction pack' : '已复制官方 3D MCP 建模指令包');
    } catch {
      toast(ui.lang === 'en' ? 'Clipboard unavailable' : '剪贴板不可用', true);
    }
  });

  $('btn-mod-mcp-dispatch')?.addEventListener('click', async () => {
    const st = getStage();
    try {
      await StudioAPI.dispatchToAgent({
        stage_id: st?.id,
        agent_id: ui.serverState?.active_agent,
        extra_instruction: buildMcpModelingInstruction(),
        mode: 'dry_run',
      });
      StudioApp.switchRightTab('stream');
      toast(ui.lang === 'en' ? 'Dispatched Official 3D MCP modeling task' : '已通过当前 Agent 派发官方 3D MCP 建模任务');
    } catch (err) {
      toast(err.message, true);
    }
  });

  $('mod-provider')?.addEventListener('change', () => {
    state.lastActionKey = '';
    state.keyFormRenderKey = '';
    renderModeling(ui.serverState, getStage());
  });

  $('btn-mod-key-toggle')?.addEventListener('click', () => {
    state.keyPanelOpen = !state.keyPanelOpen;
    state.keyFormRenderKey = '';
    renderModeling(ui.serverState, getStage());
    if (state.keyPanelOpen) {
      setTimeout(() => $('mod-key-fields')?.querySelector('input')?.focus(), 20);
    }
  });

  $('btn-mod-key-cancel')?.addEventListener('click', () => {
    state.keyPanelOpen = false;
    renderModeling(ui.serverState, getStage());
  });

  $('btn-mod-key-save')?.addEventListener('click', async () => {
    const provider = $('mod-provider')?.value || 'hunyuan3d';
    const values = {};
    $('mod-key-fields')?.querySelectorAll('[data-cred-key]').forEach((inp) => {
      values[inp.dataset.credKey] = (inp.value || '').trim();
    });
    try {
      await StudioAPI.saveCredentials({ provider, values });
      state.keyPanelOpen = false;
      state.keyFormRenderKey = '';
      state.lastProviderLangKey = '';
      toast(ui.lang === 'en' ? `Saved ${provider} credentials locally` : `已保存 ${provider} 本机密钥配置`);
    } catch (err) {
      toast(err.message, true);
    }
  });

  $('btn-mod-key-clear')?.addEventListener('click', async () => {
    const provider = $('mod-provider')?.value || 'hunyuan3d';
    try {
      await StudioAPI.saveCredentials({ provider, clear: true });
      state.keyFormRenderKey = '';
      state.lastProviderLangKey = '';
      toast(ui.lang === 'en' ? `Cleared ${provider} credentials` : `已清除 ${provider} 本机密钥`);
    } catch (err) {
      toast(err.message, true);
    }
  });

  $('btn-mod-submit')?.addEventListener('click', async () => {
    const st = getStage();
    const dryRun = ($('mod-mode')?.value || 'dry_run') !== 'live';
    const provider = $('mod-provider')?.value || 'hunyuan3d';
    try {
      const res = await StudioAPI.startModelingJob({
        stage_id: st ? st.id : undefined,
        provider,
        action: $('mod-action')?.value || 'generate',
        images: state.boundImages,
        prompt: ($('mod-prompt')?.value || '').trim(),
        dry_run: dryRun,
        sync: false,
      });
      StudioApp.switchRightTab('stream');
      if (res.status === 'dry_run') {
        toast(ui.lang === 'en' ? `${provider} dry-run OK (${res.images.length} images)` : `${provider} 预演通过（含 ${res.images.length} 张图，零扣费）`);
      } else {
        toast(ui.lang === 'en' ? `Submitted ${provider} job ${res.external_id}` : `已提交 ${provider} 建模并落盘 ID：${res.external_id}`);
      }
    } catch (err) {
      toast(err.message, true);
    }
  });

  StudioApp.loadTurnaroundIntoModeling = loadTurnaroundIntoModeling;
  StudioApp.openVanConnectModal = openVanConnectModal;
  onRender(renderModeling);
}

function openVanConnectModal() {
  const isEn = ui.lang === 'en';
  let modal = $('st-van-connect-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'st-van-connect-modal';
    modal.className = 'st-egg-backdrop';
    modal.innerHTML = `
      <div class="st-van-modal" role="dialog" aria-modal="true" aria-label="3D Model Connection Setup">
        <div class="st-van-modal-head">
          <div>
            <div class="st-van-badge mono">PRESET 1 · 3DGS &amp; 3D MODEL</div>
            <h3 id="van-modal-title" class="st-van-title">老式小面包 · 3D 模型配置与连通测试</h3>
          </div>
          <button id="btn-van-close" type="button" class="st-dr-icon-btn" title="关闭" aria-label="关闭">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
          </button>
        </div>

        <p class="st-van-sub">
          先选择你的 3D 模型来源并测试连通性：支持填写厂商 API 密钥（仅存本机 <code>.studio_secrets.json</code>），或直接挂载宿主里的官方 3D MCP。
        </p>

        <div class="st-mod-channel-tabs" role="tablist">
          <button id="btn-van-tab-byok" type="button" role="tab" aria-selected="true" class="st-mod-tab is-active">填模型 API 密钥 (BYOK)</button>
          <button id="btn-van-tab-mcp" type="button" role="tab" aria-selected="false" class="st-mod-tab">官方 3D MCP 接入</button>
        </div>

        <div id="van-pane-byok" class="stack" style="gap:8px">
          <label class="ng-field">
            <span>选择 3D 建模 / 高斯泼溅服务商</span>
            <select id="van-provider" class="select">
              <option value="hunyuan3d">腾讯混元 3D (Hunyuan3D · SecretId/Key)</option>
              <option value="tripo3d">Tripo3D (v3 · API Key)</option>
              <option value="meshy">Meshy (v2 · API Key)</option>
              <option value="rodin_cli">Hyper3D Rodin CLI (本地命令行)</option>
              <option value="generic_http">自建 HTTP 3D / 3DGS 服务 (URL + Token)</option>
            </select>
          </label>
          <div id="van-cred-fields" class="stack" style="gap:7px"></div>
        </div>

        <div id="van-pane-mcp" class="stack hidden" style="gap:8px">
          <label class="ng-field">
            <span>选择厂商官方 3D MCP</span>
            <select id="van-mcp-vendor" class="select">
              <option value="hyper3d_rodin">Hyper3D Rodin 官方 MCP</option>
              <option value="tripo3d_mcp">Tripo3D 官方 MCP</option>
              <option value="meshy_mcp">Meshy 官方 MCP</option>
              <option value="hunyuan3d_mcp">腾讯混元 3D 官方 MCP</option>
              <option value="blender_mcp">Blender MCP（含 3DGS / 场景生成）</option>
              <option value="custom_mcp">自定义 3D MCP Server</option>
            </select>
          </label>
          <label class="ng-field">
            <span>宿主中已配置的 MCP 服务名</span>
            <input id="van-mcp-server" type="text" class="input mono" value="hyper3d" placeholder="例如：hyper3d / tripo3d / blender" />
          </label>
          <label class="ng-field">
            <span>目标 HTTP MCP 端口地址（可选，填了则直测其 JSON-RPC 端口）</span>
            <input id="van-mcp-url" type="text" class="input mono" value="" placeholder="留空则检测本机宿主配置，或填 http://127.0.0.1:9876/mcp" />
          </label>
          <div id="van-mcp-hint" class="st-mcp-hint-box mono"></div>
        </div>

        <div id="van-test-status" class="st-van-status mono">
          <span class="st-van-status-dot"></span>
          <span id="van-test-msg">尚未测试连通 · 填好上方配置后点「测试连通」</span>
        </div>

        <div class="st-van-actions">
          <button id="btn-van-skip" type="button" class="btn">稍后配置</button>
          <div class="row" style="gap:6px">
            <button id="btn-van-test" type="button" class="btn btn-primary">测试连通</button>
            <button id="btn-van-enter" type="button" class="btn">保存并进入</button>
          </div>
        </div>
      </div>
    `;
    document.body.append(modal);

    let modalTab = state.channelMode || 'byok';
    let mcpPollTimer = null;
    let mcpCheckInFlight = false;
    const setStatus = (kind, text) => {
      const box = modal.querySelector('#van-test-status');
      const msg = modal.querySelector('#van-test-msg');
      if (box) box.className = `st-van-status mono ${kind ? `is-${kind}` : ''}`;
      if (msg) msg.textContent = text;
    };

    const stopMcpPolling = () => {
      if (mcpPollTimer) {
        clearInterval(mcpPollTimer);
        mcpPollTimer = null;
      }
    };

    const runMcpVerify = async ({ silent = false } = {}) => {
      if (mcpCheckInFlight || modal.classList.contains('hidden') || modalTab !== 'mcp') return;
      mcpCheckInFlight = true;
      const serverName = (modal.querySelector('#van-mcp-server')?.value || '').trim();
      const serverUrl = (modal.querySelector('#van-mcp-url')?.value || '').trim();
      if (!silent) {
        setStatus('testing', '正在实测 Studio /mcp 端口、外部宿主心跳与目标 MCP...');
      }
      try {
        const res = await StudioAPI.verifyMcpConnection({
          server_name: serverName,
          server_url: serverUrl,
        });
        if (modal.classList.contains('hidden') || modalTab !== 'mcp') return;
        const ms = Math.round(res?.latency_ms || 0);
        const pollHint = '（每 5s 自动轮询）';
        if (res?.status === 'ok') {
          setStatus('ok', `✓ ${res.reply} · ${ms} ms ${pollHint}`);
        } else if (res?.status === 'warn') {
          setStatus('warn', `⚠ ${res.reply} · ${ms} ms ${pollHint}`);
        } else {
          setStatus('err', `✗ ${res?.reply || 'MCP 连通校验失败'} · ${ms} ms`);
        }
      } catch (err) {
        if (!silent) {
          setStatus('err', `✗ MCP 连通测试失败：${err.message}`);
        }
      } finally {
        mcpCheckInFlight = false;
      }
    };

    const startMcpPolling = () => {
      stopMcpPolling();
      void runMcpVerify({ silent: false });
      mcpPollTimer = setInterval(() => {
        if (document.hidden || modal.classList.contains('hidden') || modalTab !== 'mcp') return;
        void runMcpVerify({ silent: true });
      }, 5000);
    };

    const renderModalCreds = () => {
      const pid = modal.querySelector('#van-provider')?.value || 'hunyuan3d';
      const wrap = modal.querySelector('#van-cred-fields');
      if (!wrap) return;
      const credSummary = ui.serverState?.credentials_summary || {};
      const provCreds = credSummary[pid] || {};
      const schema = CREDENTIAL_SCHEMAS[pid] || [];
      wrap.innerHTML = schema.map((f) => {
        const info = provCreds[f.key] || {};
        const label = isEn ? f.en : f.zh;
        if (f.secret) {
          const ph = info.set ? `已保存 (${info.masked}) · 留空保持不变` : f.ph;
          return `
            <label class="ng-field">
              <span>${escHtml(label)}${info.set ? ' <b style="color:var(--st-ok)">✓</b>' : ''}</span>
              <input type="password" autocomplete="off" data-van-cred="${escHtml(f.key)}" class="input mono" placeholder="${escHtml(ph)}" />
            </label>
          `;
        }
        return `
          <label class="ng-field">
            <span>${escHtml(label)}</span>
            <input type="text" data-van-cred="${escHtml(f.key)}" class="input mono" value="${escHtml(info.value || '')}" placeholder="${escHtml(f.ph)}" />
          </label>
        `;
      }).join('');
    };

    const syncModalMcp = () => {
      const vid = modal.querySelector('#van-mcp-vendor')?.value || 'hyper3d_rodin';
      const preset = OFFICIAL_MCP_PRESETS[vid] || OFFICIAL_MCP_PRESETS.hyper3d_rodin;
      const srv = modal.querySelector('#van-mcp-server');
      if (srv) srv.value = preset.server;
      const hint = modal.querySelector('#van-mcp-hint');
      if (hint) hint.textContent = isEn ? preset.hintEn : preset.hintZh;
    };

    const syncTabs = () => {
      const isMcp = modalTab === 'mcp';
      modal.querySelector('#btn-van-tab-byok')?.classList.toggle('is-active', !isMcp);
      modal.querySelector('#btn-van-tab-mcp')?.classList.toggle('is-active', isMcp);
      modal.querySelector('#van-pane-byok')?.classList.toggle('hidden', isMcp);
      modal.querySelector('#van-pane-mcp')?.classList.toggle('hidden', !isMcp);
    };

    const saveModalInputs = async () => {
      state.channelMode = modalTab;
      if (modalTab === 'byok') {
        const provider = modal.querySelector('#van-provider')?.value || 'hunyuan3d';
        const values = {};
        let hasAnyInput = false;
        modal.querySelectorAll('[data-van-cred]').forEach((inp) => {
          const val = (inp.value || '').trim();
          values[inp.dataset.vanCred] = val;
          if (val) hasAnyInput = true;
        });
        if ($('mod-provider')) $('mod-provider').value = provider;
        if (hasAnyInput) {
          await StudioAPI.saveCredentials({ provider, values });
        }
        return { mode: 'byok', provider };
      }
      const vid = modal.querySelector('#van-mcp-vendor')?.value || 'hyper3d_rodin';
      const serverName = (modal.querySelector('#van-mcp-server')?.value || '').trim() || 'hyper3d';
      const serverUrl = (modal.querySelector('#van-mcp-url')?.value || '').trim();
      if ($('mod-mcp-vendor')) $('mod-mcp-vendor').value = vid;
      if ($('mod-mcp-server-name')) $('mod-mcp-server-name').value = serverName;
      return { mode: 'mcp', vendor: vid, serverName, serverUrl };
    };

    modal.querySelector('#btn-van-tab-byok')?.addEventListener('click', () => {
      modalTab = 'byok';
      stopMcpPolling();
      syncTabs();
      renderModalCreds();
      setStatus('', '尚未测试连通 · 填好 API Key 后点「测试连通」进行零扣费实测');
    });
    modal.querySelector('#btn-van-tab-mcp')?.addEventListener('click', () => {
      modalTab = 'mcp';
      syncTabs();
      syncModalMcp();
      startMcpPolling();
    });
    modal.querySelector('#van-provider')?.addEventListener('change', () => {
      renderModalCreds();
      setStatus('', '已切换服务商 · 点击「测试连通」校验 API Key 与网络');
    });
    modal.querySelector('#van-mcp-vendor')?.addEventListener('change', () => {
      syncModalMcp();
      if (modalTab === 'mcp') void runMcpVerify({ silent: false });
    });

    const closeModal = () => {
      stopMcpPolling();
      modal.classList.add('hidden');
      renderModeling(ui.serverState, getStage());
    };
    modal.querySelector('#btn-van-close')?.addEventListener('click', closeModal);
    modal.querySelector('#btn-van-skip')?.addEventListener('click', closeModal);
    modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });

    modal.querySelector('#btn-van-test')?.addEventListener('click', async () => {
      const btn = modal.querySelector('#btn-van-test');
      if (btn) btn.disabled = true;
      setStatus('testing', '正在实测通道连通性与鉴权...');
      try {
        const cfg = await saveModalInputs();
        if (cfg.mode === 'byok') {
          const res = await StudioAPI.verifyModelingProvider({ provider: cfg.provider });
          if (ui.serverState) {
            if (res.credentials) ui.serverState.credentials_summary = res.credentials;
            if (Array.isArray(res.providers)) ui.serverState.modeling_providers = res.providers;
          }
          renderModalCreds();
          const ms = Math.round(res?.latency_ms || 0);
          if (res?.ok && res?.verified) {
            setStatus('ok', `✓ ${res.message} · ${ms} ms`);
          } else if (res?.status === 'missing_credentials') {
            setStatus('warn', `⚠ ${res.message}`);
          } else {
            setStatus('err', `✗ ${res?.message || '密钥鉴权或网络连通失败'} · ${ms} ms`);
          }
        } else {
          await runMcpVerify({ silent: false });
          if (!mcpPollTimer) startMcpPolling();
        }
      } catch (err) {
        setStatus('err', `✗ 连通测试失败：${err.message}`);
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    modal.querySelector('#btn-van-enter')?.addEventListener('click', async () => {
      try {
        await saveModalInputs();
        closeModal();
        toast('已保存老式小面包 3D 模型通道配置');
      } catch (err) {
        setStatus('err', `保存失败：${err.message}`);
      }
    });

    modal._refresh = () => {
      syncTabs();
      renderModalCreds();
      syncModalMcp();
      if (modalTab === 'mcp') {
        startMcpPolling();
      } else {
        stopMcpPolling();
        setStatus('', '尚未测试连通 · 填好上方配置后点「测试连通」进行真实鉴权');
      }
    };
  }

  modal.classList.remove('hidden');
  modal._refresh?.();
}

import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../../i18n/useI18n';
import { selectActiveStage, useServerStore } from '../../stores/serverStore';
import { useUiStore } from '../../stores/uiStore';
import { StudioAPI } from '../../transport/studioApi';
import type { ModelingProviderId } from '../../types/studio';
import { CollapsibleSection } from './CollapsibleSection';

const ACTION_LABELS: Record<ModelingProviderId, Array<{ id: string; zh: string; en: string }>> = {
  hunyuan3d: [
    { id: 'generate', zh: 'Pro 3D (多视图/单图)', en: 'Pro 3D (Multi-View)' },
    { id: 'rapid', zh: 'Rapid 3D (极速)', en: 'Rapid 3D (Fast)' },
  ],
  tripo3d: [{ id: 'generate', zh: 'v3 多视图 / 单图 / 文生', en: 'v3 Multiview / Image / Text' }],
  meshy: [{ id: 'generate', zh: 'v2 多图 / 单图 / 文生', en: 'v2 Multi-Image / Text' }],
  rodin_cli: [
    { id: 'generate', zh: 'Generate (整模)', en: 'Generate (Full)' },
    { id: 'bang', zh: 'BANG (拆件)', en: 'BANG (Split Parts)' },
    { id: 'rigging', zh: 'Rigging (绑骨)', en: 'Rigging (Auto-Rig)' },
  ],
  generic_http: [{ id: 'generate', zh: 'Generate (通用 HTTP)', en: 'Generate (HTTP API)' }],
};

interface CredentialFieldSchema {
  key: string;
  secret: boolean;
  zh: string;
  en: string;
  ph: string;
}

const CREDENTIAL_SCHEMAS: Record<ModelingProviderId, CredentialFieldSchema[]> = {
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

const DEFAULT_PROVIDERS: Array<{ id: ModelingProviderId; zh: string; en: string }> = [
  { id: 'hunyuan3d', zh: '腾讯混元 3D (Hunyuan3D)', en: 'Tencent Hunyuan3D' },
  { id: 'tripo3d', zh: 'Tripo3D (v3)', en: 'Tripo3D (v3)' },
  { id: 'meshy', zh: 'Meshy (v2)', en: 'Meshy (v2)' },
  { id: 'rodin_cli', zh: 'Hyper3D Rodin CLI', en: 'Hyper3D Rodin CLI' },
  { id: 'generic_http', zh: '自建 / 开放 HTTP 3D', en: 'Open HTTP 3D API' },
];

type OfficialMcpVendorId =
  | 'hyper3d_rodin'
  | 'tripo3d_mcp'
  | 'meshy_mcp'
  | 'hunyuan3d_mcp'
  | 'blender_mcp'
  | 'custom_mcp';

const OFFICIAL_MCP_PRESETS: Record<
  OfficialMcpVendorId,
  { labelZh: string; labelEn: string; server: string; hintZh: string; hintEn: string }
> = {
  hyper3d_rodin: {
    labelZh: 'Hyper3D Rodin 官方 MCP',
    labelEn: 'Hyper3D Rodin Official MCP',
    server: 'hyper3d',
    hintZh: 'Hyper3D Rodin 官方 MCP：支持图生/多视图生 3D 与 BANG 拆件，生成后自动回传 .glb 到当前阶段',
    hintEn: 'Hyper3D Rodin Official MCP: image/multiview-to-3D & BANG split, outputs .glb back to current stage',
  },
  tripo3d_mcp: {
    labelZh: 'Tripo3D 官方 MCP',
    labelEn: 'Tripo3D Official MCP',
    server: 'tripo3d',
    hintZh: 'Tripo3D 官方 MCP：支持 v3 多视图建模与低模直出，无需在本项目重复填 Key',
    hintEn: 'Tripo3D Official MCP: v3 multiview generation via host MCP session',
  },
  meshy_mcp: {
    labelZh: 'Meshy 官方 MCP',
    labelEn: 'Meshy Official MCP',
    server: 'meshy',
    hintZh: 'Meshy 官方 MCP：支持文生/多图 3D 与贴图细化，完成后将 .glb 挂载到本阶段',
    hintEn: 'Meshy Official MCP: text/multi-image-to-3D and retexturing via host MCP',
  },
  hunyuan3d_mcp: {
    labelZh: '腾讯混元 3D 官方 MCP',
    labelEn: 'Tencent Hunyuan3D Official MCP',
    server: 'hunyuan3d',
    hintZh: '腾讯混元 3D 官方 MCP：支持 Pro/Rapid 多视图出模，产出 .glb 后交由无头 Blender 质检',
    hintEn: 'Tencent Hunyuan3D Official MCP: Pro/Rapid multiview generation routed to Blender QA',
  },
  blender_mcp: {
    labelZh: 'Blender 官方 / 社区 MCP',
    labelEn: 'Blender MCP',
    server: 'blender',
    hintZh: 'Blender 官方/社区 MCP：支持 generate_3d / generate_gaussian_world（高斯泼溅世界）与直接导入资产',
    hintEn: 'Blender MCP: supports generate_3d / generate_gaussian_world & direct asset import',
  },
  custom_mcp: {
    labelZh: '自定义 3D MCP Server',
    labelEn: 'Custom 3D MCP Server',
    server: 'custom-3d-mcp',
    hintZh: '自定义 3D MCP Server：填写你在宿主已配置的 MCP 服务名即可透传调用指令',
    hintEn: 'Custom 3D MCP Server: enter your configured host MCP server name',
  },
};

export function ModelingCard() {
  const { lang, t } = useI18n();
  const serverState = useServerStore((s) => s.serverState);
  const setServerState = useServerStore((s) => s.setServerState);

  const boundModelingImages = useUiStore((s) => s.boundModelingImages);
  const modelingPromptDraft = useUiStore((s) => s.modelingPromptDraft);
  const setModelingPromptDraft = useUiStore((s) => s.setModelingPromptDraft);
  const setDispatchNote = useUiStore((s) => s.setDispatchNote);
  const setRightTab = useUiStore((s) => s.setRightTab);
  const modelConfigModalOpen = useUiStore((s) => s.modelConfigModalOpen);
  const setModelConfigModalOpen = useUiStore((s) => s.setModelConfigModalOpen);
  const showToast = useUiStore((s) => s.showToast);

  const [channelMode, setChannelMode] = useState<'byok' | 'mcp'>('byok');
  const [provider, setProvider] = useState<ModelingProviderId>('hunyuan3d');
  const [action, setAction] = useState('generate');
  const [mode, setMode] = useState<'dry_run' | 'live'>('dry_run');
  const [keyPanelOpen, setKeyPanelOpen] = useState(false);
  const [credDrafts, setCredDrafts] = useState<Record<string, string>>({});
  const [mcpVendor, setMcpVendor] = useState<OfficialMcpVendorId>('hyper3d_rodin');
  const [mcpServerName, setMcpServerName] = useState('hyper3d');
  const [modalStatus, setModalStatus] = useState<{ kind: '' | 'testing' | 'ok' | 'warn' | 'err'; text: string }>({
    kind: '',
    text: '尚未测试连通 · 填好上方配置后点「测试连通」',
  });
  const [modalTesting, setModalTesting] = useState(false);
  const fieldsWrapRef = useRef<HTMLDivElement | null>(null);

  const isEn = lang === 'en';
  const activeStage = selectActiveStage(serverState);
  const isMcpMode = channelMode === 'mcp';
  const activeMcpPreset = OFFICIAL_MCP_PRESETS[mcpVendor] || OFFICIAL_MCP_PRESETS.hyper3d_rodin;

  const providers = Array.isArray(serverState?.modeling_providers) ? serverState.modeling_providers : [];
  const activeId: ModelingProviderId =
    providers.length === 0 || providers.some((p) => p.id === provider)
      ? provider
      : ((providers[0]?.id as ModelingProviderId) || 'hunyuan3d');

  const actionOpts = ACTION_LABELS[activeId] || ACTION_LABELS.generic_http;
  const activeAction = actionOpts.some((o) => o.id === action) ? action : actionOpts[0].id;

  const credSummary = serverState?.credentials_summary || {};
  const provCreds = credSummary[activeId] || {};
  const schema = CREDENTIAL_SCHEMAS[activeId] || [];

  useEffect(() => {
    const initial: Record<string, string> = {};
    for (const f of schema) {
      if (!f.secret) {
        initial[f.key] = String(provCreds[f.key]?.value || '');
      } else {
        initial[f.key] = '';
      }
    }
    setCredDrafts(initial);
    // Intentionally sync drafts when switching provider or opening panel
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId, keyPanelOpen, modelConfigModalOpen]);

  const maskedBits = Object.values(provCreds)
    .filter((x) => x && x.secret && x.set && x.masked)
    .map((x) => x.masked as string);

  const found = providers.find((p) => p.id === activeId);
  const anySet = Object.values(provCreds).some((item) => item && item.set);

  let sliceCount = boundModelingImages.length;
  if (!sliceCount && serverState?.stages) {
    const anyBundle = Object.values(serverState.stages).find(
      (x) => x.turnaround_bundle && Array.isArray(x.turnaround_bundle.views),
    );
    if (anyBundle?.turnaround_bundle?.views) {
      sliceCount = anyBundle.turnaround_bundle.views.length;
    }
  }

  let envHintText = isEn ? '3-View Ready · Click API Key to configure' : '支持三视图直出 · 点击右侧配置密钥';
  if (found) {
    const mv = found.supports_multiview
      ? isEn
        ? '3-View Ready'
        : '支持三视图直出'
      : isEn
        ? 'Single Image'
        : '单图模式';
    if (maskedBits.length > 0) {
      envHintText = `${mv} · ${isEn ? 'Key' : '密钥'} ${maskedBits[0]}`;
    } else if (found.available) {
      envHintText = `${mv} · ${String(found.executable_label || 'OK')}`;
    } else {
      envHintText = `${mv} · ${isEn ? 'Click API Key to configure' : '点击右侧配置密钥'}`;
    }
  }

  const handleToggleKeyPanel = () => {
    const next = !keyPanelOpen;
    setKeyPanelOpen(next);
    if (next) {
      setTimeout(() => {
        fieldsWrapRef.current?.querySelector('input')?.focus();
      }, 20);
    }
  };

  const handleSaveCreds = async () => {
    const values: Record<string, string> = {};
    for (const f of schema) {
      values[f.key] = (credDrafts[f.key] || '').trim();
    }
    try {
      await StudioAPI.saveCredentials({ provider: activeId, values });
      setKeyPanelOpen(false);
      const fresh = await StudioAPI.getState();
      setServerState(fresh);
      showToast(isEn ? `Saved ${activeId} credentials locally` : `已保存 ${activeId} 本机密钥配置`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    }
  };

  const handleClearCreds = async () => {
    try {
      await StudioAPI.saveCredentials({ provider: activeId, clear: true });
      const fresh = await StudioAPI.getState();
      setServerState(fresh);
      setCredDrafts({});
      showToast(isEn ? `Cleared ${activeId} credentials` : `已清除 ${activeId} 本机密钥`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    }
  };

  const handleSubmit = async () => {
    const dryRun = mode !== 'live';
    try {
      const res = await StudioAPI.startModelingJob({
        stage_id: activeStage?.id,
        provider: activeId,
        action: activeAction,
        images: boundModelingImages,
        prompt: modelingPromptDraft.trim(),
        dry_run: dryRun,
        sync: false,
      });
      setRightTab('stream');
      const fresh = await StudioAPI.getState();
      setServerState(fresh);
      if (res.status === 'dry_run') {
        const imgs = Array.isArray(res.images) ? res.images.length : 0;
        showToast(
          isEn
            ? `${activeId} dry-run OK (${imgs} images)`
            : `${activeId} 预演通过（含 ${imgs} 张图，零扣费）`,
        );
      } else {
        showToast(
          isEn
            ? `Submitted ${activeId} job ${String(res.external_id || '')}`
            : `已提交 ${activeId} 建模并落盘 ID：${String(res.external_id || '')}`,
        );
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    }
  };

  const handleMcpVendorChange = (nextVendor: OfficialMcpVendorId) => {
    setMcpVendor(nextVendor);
    setMcpServerName(OFFICIAL_MCP_PRESETS[nextVendor].server);
  };

  const handleDraftMcpInstruction = () => {
    const srv = mcpServerName.trim() || activeMcpPreset.server;
    const promptTxt = modelingPromptDraft.trim() || (activeStage?.title || '3D Asset');
    const draft = `[官方 3D MCP 接入 · ${srv}] 请通过宿主已连接的 MCP Server「${srv}」生成 3D 资产（需求：${promptTxt}），拿到 .glb 后调用 studio_switch_asset 挂载到当前阶段「${activeStage?.id || 's1'}」，并运行无头 Blender 10 视图质检。`;
    setDispatchNote(draft);
    setRightTab('dispatch');
    showToast(isEn ? `MCP instruction drafted for ${srv}` : `已拟定官方 MCP (${srv}) 调用指令到右栏`);
  };

  const handleTestConnectivity = async () => {
    setModalTesting(true);
    setModalStatus({ kind: 'testing', text: isEn ? 'Testing connectivity...' : '正在实测通道连通性...' });
    const t0 = performance.now();
    try {
      if (channelMode === 'byok') {
        const values: Record<string, string> = {};
        let hasAny = false;
        for (const f of schema) {
          const val = (credDrafts[f.key] || '').trim();
          values[f.key] = val;
          if (val) hasAny = true;
        }
        if (hasAny) {
          await StudioAPI.saveCredentials({ provider: activeId, values });
        }
        const credRes = await StudioAPI.getCredentials();
        const foundProv = (credRes.providers || []).find((p) => p.id === activeId);
        const dry = await StudioAPI.startModelingJob({
          stage_id: activeStage?.id,
          provider: activeId,
          action: 'generate',
          prompt: 'connectivity dry-run check',
          dry_run: true,
          sync: false,
        });
        const fresh = await StudioAPI.getState();
        setServerState(fresh);
        const ms = Math.round(performance.now() - t0);
        if (foundProv?.available) {
          setModalStatus({
            kind: 'ok',
            text: `✓ 连通成功 · ${ms} ms · ${foundProv.name_zh || activeId} 密钥就绪且通道预演通过 (${String(dry.status || 'dry_run')})`,
          });
        } else {
          setModalStatus({
            kind: 'warn',
            text: `⚠ 预演通路正常 (${ms} ms)，但 ${foundProv?.name_zh || activeId} 尚未配置完整密钥或本机 CLI`,
          });
        }
      } else {
        const srv = mcpServerName.trim() || activeMcpPreset.server;
        const ping = await StudioAPI.pingAgent({ agent_id: 'mcp_bridge', message: `test 3d mcp ${srv}` });
        const ms = Math.round(ping?.latency_ms ?? performance.now() - t0);
        if (ping?.ok) {
          setModalStatus({
            kind: 'ok',
            text: `✓ MCP 通道连通 · ${ms} ms · Studio /mcp 握手正常，已绑定目标官方 3D MCP：${srv}`,
          });
        } else {
          setModalStatus({
            kind: 'err',
            text: `✗ MCP 握手失败：${ping?.reply || '请检查本地 Studio MCP 服务'}`,
          });
        }
      }
    } catch (err) {
      setModalStatus({
        kind: 'err',
        text: `✗ 连通测试失败：${err instanceof Error ? err.message : String(err)}`,
      });
    } finally {
      setModalTesting(false);
    }
  };

  return (
    <>
    <CollapsibleSection
      id="left-modeling-card"
      sectionKey="modeling"
      titleId="t-mod-title"
      title={isEn ? 'AI 3D Modeling · Key / Official MCP' : 'AI 3D 建模 · 密钥 / 官方 MCP'}
      headerRight={
        <span
          id="mod-provider-badge"
          className={`badge mono ${isMcpMode || found?.available ? 'badge-ok' : 'badge-warn'}`}
          title={String(found?.executable_label || '')}
        >
          {isMcpMode
            ? isEn
              ? 'Official MCP'
              : '官方 MCP'
            : found
              ? found.available
                ? isEn
                  ? 'Key OK'
                  : '密钥已就绪'
                : isEn
                  ? 'Set Key'
                  : '待配密钥'
              : isEn
                ? 'Set Key'
                : '待配密钥'}
        </span>
      }
      hidden={false}
      bodyGap={7}
    >
      <div className="st-mod-channel-tabs" role="tablist" aria-label="3D Connection Channel">
        <button
          id="btn-mod-tab-byok"
          type="button"
          role="tab"
          aria-selected={!isMcpMode}
          className={`st-mod-tab ${!isMcpMode ? 'is-active' : ''}`.trim()}
          onClick={() => setChannelMode('byok')}
        >
          {isEn ? 'BYOK API Key' : 'BYOK 密钥直连'}
        </button>
        <button
          id="btn-mod-tab-mcp"
          type="button"
          role="tab"
          aria-selected={isMcpMode}
          className={`st-mod-tab ${isMcpMode ? 'is-active' : ''}`.trim()}
          onClick={() => setChannelMode('mcp')}
        >
          {isEn ? 'Official MCP' : '官方 MCP 接入'}
        </button>
      </div>

      <div id="mod-pane-byok" className={`stack ${isMcpMode ? 'hidden' : ''}`.trim()} style={{ gap: 7 }}>
      <div id="mod-images-summary" className="left-field-lbl">
          {sliceCount > 0
            ? isEn
              ? `${sliceCount} turnaround slice(s) bound`
              : `已自动关联 ${sliceCount} 张三视图切片`
            : isEn
              ? 'No 2D slices bound yet (text-only or upload in 2D tab)'
              : '尚未绑定切片（可先在 2D 工坊切片，或纯文字预演）'}
        </div>
        <div className="grid-2" style={{ gap: 6 }}>
          <select
            id="mod-provider"
            className="select"
            value={activeId}
            onChange={(e) => setProvider(e.target.value as ModelingProviderId)}
          >
            {providers.length > 0
              ? providers.map((p) => {
                  const lbl = isEn ? p.name_en || p.name || p.id : p.name_zh || p.name || p.id;
                  const dot = p.available ? '● ' : '';
                  return (
                    <option key={p.id} value={p.id}>
                      {dot + lbl}
                    </option>
                  );
                })
              : DEFAULT_PROVIDERS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {isEn ? p.en : p.zh}
                  </option>
                ))}
          </select>
          <select
            id="mod-action"
            className="select"
            value={activeAction}
            onChange={(e) => setAction(e.target.value)}
          >
            {actionOpts.map((o) => (
              <option key={o.id} value={o.id}>
                {isEn ? o.en : o.zh}
              </option>
            ))}
          </select>
        </div>
        <div className="between" style={{ gap: 6, alignItems: 'center' }}>
          <div
            id="mod-env-hint"
            className="left-field-lbl"
            style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
            title={String(found?.env_hint || found?.description || '')}
          >
            {envHintText}
          </div>
          <button
            id="btn-mod-key-toggle"
            type="button"
            className={`btn ${keyPanelOpen ? 'btn-active' : ''}`.trim()}
            style={{ padding: '3px 8px', fontSize: 11, flexShrink: 0 }}
            onClick={handleToggleKeyPanel}
          >
            {keyPanelOpen ? (isEn ? 'Close' : '收起') : isEn ? 'API Key' : '配置密钥'}
          </button>
        </div>
        <div id="mod-key-panel" className={`key-vault-box ${keyPanelOpen ? '' : 'hidden'}`.trim()}>
          <div ref={fieldsWrapRef} id="mod-key-fields" className="stack" style={{ gap: 6 }}>
            {schema.map((f) => {
              const info = provCreds[f.key];
              const label = isEn ? f.en : f.zh;
              if (f.secret) {
                const ph = info?.set
                  ? isEn
                    ? `Saved (${info.masked}) — leave blank to keep`
                    : `已保存 (${info.masked})，留空保持不变`
                  : f.ph;
                return (
                  <label key={f.key} className="ng-field">
                    <span>
                      {label}
                      {info?.set ? <b style={{ color: 'var(--success)' }}> ✓</b> : null}
                    </span>
                    <input
                      type="password"
                      autoComplete="off"
                      data-cred-key={f.key}
                      className="input mono"
                      placeholder={ph}
                      value={credDrafts[f.key] ?? ''}
                      onChange={(e) =>
                        setCredDrafts((prev) => ({ ...prev, [f.key]: e.target.value }))
                      }
                    />
                  </label>
                );
              }
              return (
                <label key={f.key} className="ng-field">
                  <span>{label}</span>
                  <input
                    type="text"
                    data-cred-key={f.key}
                    className="input mono"
                    placeholder={f.ph}
                    value={credDrafts[f.key] ?? ''}
                    onChange={(e) =>
                      setCredDrafts((prev) => ({ ...prev, [f.key]: e.target.value }))
                    }
                  />
                </label>
              );
            })}
          </div>
          <div id="mod-key-note" className="left-field-lbl" style={{ fontSize: 10 }}>
            {isEn
              ? 'Saved locally in workspace (.studio_secrets.json) · never echoed in plaintext'
              : '仅保存在本机工作区 .studio_secrets.json，不上传、不回显明文'}
          </div>
          <div className="row" style={{ justifyContent: 'flex-end', gap: 5 }}>
            <button
              id="btn-mod-key-clear"
              type="button"
              className={`btn btn-danger ${anySet ? '' : 'hidden'}`.trim()}
              style={{ padding: '3px 8px', fontSize: 11 }}
              onClick={() => void handleClearCreds()}
            >
              {isEn ? 'Clear' : '清除'}
            </button>
            <button
              id="btn-mod-key-cancel"
              type="button"
              className="btn"
              style={{ padding: '3px 8px', fontSize: 11 }}
              onClick={() => setKeyPanelOpen(false)}
            >
              {isEn ? 'Close' : '收起'}
            </button>
            <button
              id="btn-mod-key-save"
              type="button"
              className="btn btn-primary"
              style={{ padding: '3px 10px', fontSize: 11 }}
              onClick={() => void handleSaveCreds()}
            >
              {isEn ? 'Save Key' : '保存密钥'}
            </button>
          </div>
        </div>
        <input
          id="mod-prompt"
          className="input"
          placeholder={t('modPromptPh')}
          value={modelingPromptDraft}
          onChange={(e) => setModelingPromptDraft(e.target.value)}
        />
        <div className="grid-2" style={{ gap: 6 }}>
          <select
            id="mod-mode"
            className="select"
            value={mode}
            onChange={(e) => setMode(e.target.value as 'dry_run' | 'live')}
          >
            <option value="dry_run" id="opt-mod-dry">
              {t('modDryOpt')}
            </option>
            <option value="live" id="opt-mod-live">
              {t('modLiveOpt')}
            </option>
          </select>
          <button
            id="btn-mod-submit"
            type="button"
            className="btn btn-primary"
            onClick={() => void handleSubmit()}
          >
            {t('modSubmitBtn')}
          </button>
        </div>
      </div>

      <div id="mod-pane-mcp" className={`stack ${isMcpMode ? '' : 'hidden'}`.trim()} style={{ gap: 7 }}>
        <select
          id="mod-mcp-vendor"
          className="select"
          value={mcpVendor}
          onChange={(e) => handleMcpVendorChange(e.target.value as OfficialMcpVendorId)}
        >
          {(Object.keys(OFFICIAL_MCP_PRESETS) as OfficialMcpVendorId[]).map((vid) => (
            <option key={vid} value={vid}>
              {isEn ? OFFICIAL_MCP_PRESETS[vid].labelEn : OFFICIAL_MCP_PRESETS[vid].labelZh}
            </option>
          ))}
        </select>
        <input
          id="mod-mcp-server-name"
          className="input mono"
          value={mcpServerName}
          onChange={(e) => setMcpServerName(e.target.value)}
          placeholder="hyper3d"
        />
        <div id="mod-mcp-hint" className="st-mcp-hint-box">
          {isEn ? activeMcpPreset.hintEn : activeMcpPreset.hintZh}
        </div>
        <div className="grid-2" style={{ gap: 6 }}>
          <button
            id="btn-mod-open-modal"
            type="button"
            className="btn"
            onClick={() => setModelConfigModalOpen(true)}
          >
            {isEn ? 'Test Connection' : '连通测试弹窗'}
          </button>
          <button
            id="btn-mod-mcp-dispatch"
            type="button"
            className="btn btn-primary"
            onClick={handleDraftMcpInstruction}
          >
            {isEn ? 'Draft MCP Call' : '拟定 MCP 指令'}
          </button>
        </div>
      </div>
    </CollapsibleSection>

    {modelConfigModalOpen ? (
      <div
        id="van-config-modal"
        className="st-van-modal-backdrop"
        onClick={(e) => {
          if (e.target === e.currentTarget) setModelConfigModalOpen(false);
        }}
      >
        <div className="st-van-modal" role="dialog" aria-modal="true" aria-labelledby="van-modal-title">
          <div className="st-van-modal-head">
            <div>
              <div className="st-van-badge mono">3D MODEL CHANNEL · BYOK / OFFICIAL MCP</div>
              <h3 id="van-modal-title" className="st-van-title">
                {isEn ? '3D Modeling Channel & Connectivity Test' : '3D 模型通道配置与连通测试'}
              </h3>
            </div>
            <button
              id="btn-van-close"
              type="button"
              className="st-dr-icon-btn"
              aria-label={isEn ? 'Close' : '关闭'}
              onClick={() => setModelConfigModalOpen(false)}
            >
              ×
            </button>
          </div>
          <p className="st-van-sub">
            {isEn
              ? 'Choose either local BYOK API credentials or a host-connected official 3D MCP server, then click "Test Connection" to verify.'
              : '可任选「BYOK 密钥直连」或「官方 MCP 接入」，配置后点击「测试连通」即可现场校验通路。'}
          </p>
          <div className="st-mod-channel-tabs">
            <button
              id="btn-van-tab-byok"
              type="button"
              className={`st-mod-tab ${!isMcpMode ? 'is-active' : ''}`.trim()}
              onClick={() => setChannelMode('byok')}
            >
              {isEn ? 'BYOK API Key' : 'BYOK 密钥直连'}
            </button>
            <button
              id="btn-van-tab-mcp"
              type="button"
              className={`st-mod-tab ${isMcpMode ? 'is-active' : ''}`.trim()}
              onClick={() => setChannelMode('mcp')}
            >
              {isEn ? 'Official MCP' : '官方 MCP 接入'}
            </button>
          </div>

          {!isMcpMode ? (
            <div className="stack" style={{ gap: 8 }}>
              <select
                id="van-provider"
                className="select"
                value={activeId}
                onChange={(e) => {
                  setProvider(e.target.value as ModelingProviderId);
                  setModalStatus({ kind: '', text: '已切换服务商 · 点击「测试连通」校验配置' });
                }}
              >
                {DEFAULT_PROVIDERS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {isEn ? p.en : p.zh}
                  </option>
                ))}
              </select>
              <div className="stack" style={{ gap: 6 }}>
                {schema.map((f) => {
                  const info = provCreds[f.key];
                  return (
                    <label key={f.key} className="ng-field">
                      <span>
                        {isEn ? f.en : f.zh}
                        {info?.set ? <b style={{ color: 'var(--success)' }}> ✓</b> : null}
                      </span>
                      <input
                        type={f.secret ? 'password' : 'text'}
                        className="input mono"
                        placeholder={info?.set && f.secret ? `已保存 (${info.masked})，留空保持不变` : f.ph}
                        value={credDrafts[f.key] ?? ''}
                        onChange={(e) =>
                          setCredDrafts((prev) => ({ ...prev, [f.key]: e.target.value }))
                        }
                      />
                    </label>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="stack" style={{ gap: 8 }}>
              <select
                id="van-mcp-vendor"
                className="select"
                value={mcpVendor}
                onChange={(e) => {
                  handleMcpVendorChange(e.target.value as OfficialMcpVendorId);
                  setModalStatus({ kind: '', text: '已切换官方 MCP · 点击「测试连通」验证握手' });
                }}
              >
                {(Object.keys(OFFICIAL_MCP_PRESETS) as OfficialMcpVendorId[]).map((vid) => (
                  <option key={vid} value={vid}>
                    {isEn ? OFFICIAL_MCP_PRESETS[vid].labelEn : OFFICIAL_MCP_PRESETS[vid].labelZh}
                  </option>
                ))}
              </select>
              <input
                id="van-mcp-server"
                className="input mono"
                value={mcpServerName}
                onChange={(e) => setMcpServerName(e.target.value)}
                placeholder="hyper3d"
              />
              <div className="st-mcp-hint-box">
                {isEn ? activeMcpPreset.hintEn : activeMcpPreset.hintZh}
              </div>
            </div>
          )}

          <div
            className={`st-van-status ${modalStatus.kind ? `is-${modalStatus.kind}` : ''}`.trim()}
          >
            <span className="st-van-status-dot" />
            <span>{modalStatus.text}</span>
          </div>

          <div className="st-van-actions">
            <button
              id="btn-van-skip"
              type="button"
              className="btn"
              onClick={() => setModelConfigModalOpen(false)}
            >
              {isEn ? 'Close' : '关闭'}
            </button>
            <div className="row" style={{ gap: 6 }}>
              <button
                id="btn-van-test"
                type="button"
                className="btn"
                disabled={modalTesting}
                onClick={() => void handleTestConnectivity()}
              >
                {modalTesting ? (isEn ? 'Testing...' : '测试中...') : isEn ? 'Test Connection' : '测试连通'}
              </button>
              <button
                id="btn-van-enter"
                type="button"
                className="btn btn-primary"
                onClick={async () => {
                  if (!isMcpMode) await handleSaveCreds();
                  setModelConfigModalOpen(false);
                }}
              >
                {isEn ? 'Save & Done' : '保存并完成'}
              </button>
            </div>
          </div>
        </div>
      </div>
    ) : null}
    </>
  );
}

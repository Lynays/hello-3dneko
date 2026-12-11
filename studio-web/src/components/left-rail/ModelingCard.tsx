import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../../i18n/useI18n';
import { selectActiveStage, useServerStore } from '../../stores/serverStore';
import { useUiStore } from '../../stores/uiStore';
import { StudioAPI } from '../../transport/studioApi';
import type { ModelingProviderId } from '../../types/studio';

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

export function ModelingCard() {
  const { lang, t } = useI18n();
  const serverState = useServerStore((s) => s.serverState);
  const setServerState = useServerStore((s) => s.setServerState);

  const boundModelingImages = useUiStore((s) => s.boundModelingImages);
  const modelingPromptDraft = useUiStore((s) => s.modelingPromptDraft);
  const setModelingPromptDraft = useUiStore((s) => s.setModelingPromptDraft);
  const setRightTab = useUiStore((s) => s.setRightTab);
  const showToast = useUiStore((s) => s.showToast);

  const [provider, setProvider] = useState<ModelingProviderId>('hunyuan3d');
  const [action, setAction] = useState('generate');
  const [mode, setMode] = useState<'dry_run' | 'live'>('dry_run');
  const [keyPanelOpen, setKeyPanelOpen] = useState(false);
  const [credDrafts, setCredDrafts] = useState<Record<string, string>>({});
  const fieldsWrapRef = useRef<HTMLDivElement | null>(null);

  const isEn = lang === 'en';
  const activeStage = selectActiveStage(serverState);
  const showCard = activeStage?.kind === 'model_3d' || boundModelingImages.length > 0;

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
  }, [activeId, keyPanelOpen]);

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

  return (
    <section id="left-modeling-card" className={`panel-sec stack ${showCard ? '' : 'hidden'}`.trim()}>
      <div className="sec-head" style={{ marginBottom: 0 }}>
        <div className="row" style={{ gap: 6, minWidth: 0 }}>
          <span className="frame-tag frame-tag-accent">N3</span>
          <h2 id="t-mod-title" className="sec-title" style={{ whiteSpace: 'nowrap' }}>
            {t('modTitle')}
          </h2>
        </div>
        <span
          id="mod-provider-badge"
          className={`badge mono ${found?.available ? 'badge-ok' : 'badge-warn'}`}
          style={{ fontSize: 10, whiteSpace: 'nowrap' }}
          title={String(found?.executable_label || '')}
        >
          {found ? (found.available ? (isEn ? 'Ready' : '已就绪') : isEn ? 'Set Key' : '待配密钥') : '-'}
        </span>
      </div>
      <div className="stack" style={{ gap: 7 }}>
        <div id="mod-images-summary" style={{ fontSize: 11, color: 'var(--fg-secondary)' }}>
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
    </section>
  );
}

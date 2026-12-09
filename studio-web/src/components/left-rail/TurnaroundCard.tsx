import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { useI18n } from '../../i18n/useI18n';
import { desktopBridge } from '../../platform/desktopBridge';
import { selectActiveStage, useServerStore } from '../../stores/serverStore';
import { useUiStore } from '../../stores/uiStore';
import { StudioAPI } from '../../transport/studioApi';

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read local image'));
    reader.readAsDataURL(file);
  });
}

export function TurnaroundCard() {
  const { lang, t } = useI18n();
  const serverState = useServerStore((s) => s.serverState);
  const setServerState = useServerStore((s) => s.setServerState);

  const centerMode = useUiStore((s) => s.centerMode);
  const setCenterMode = useUiStore((s) => s.setCenterMode);
  const setRightTab = useUiStore((s) => s.setRightTab);
  const taBriefDraft = useUiStore((s) => s.taBriefDraft);
  const setTaBriefDraft = useUiStore((s) => s.setTaBriefDraft);
  const dispatchMode = useUiStore((s) => s.dispatchMode);
  const setActiveInputTarget = useUiStore((s) => s.setActiveInputTarget);
  const showToast = useUiStore((s) => s.showToast);

  const [localPath, setLocalPath] = useState('');
  const [posePreset, setPosePreset] = useState<'apose_40' | 'tpose' | 'prop_ortho'>('apose_40');
  const [channel, setChannel] = useState<'agent' | 'openai_compat'>('agent');
  const [apiBase, setApiBase] = useState('');
  const [apiBaseTouched, setApiBaseTouched] = useState(false);
  const [apiKeyInput, setApiKeyInput] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const briefRef = useRef<HTMLTextAreaElement | null>(null);

  const activeStage = selectActiveStage(serverState);
  const isEn = lang === 'en';
  const showTa = centerMode === 'turnaround2d' || activeStage?.kind === 'concept_2d';

  const imgCred = serverState?.credentials_summary?.image_2d || {};
  const keyInfo = imgCred.HELLO_3DNEKO_IMAGE_API_KEY;
  const baseInfo = imgCred.HELLO_3DNEKO_IMAGE_API_BASE;

  useEffect(() => {
    if (!apiBaseTouched && baseInfo?.value && !apiBase) {
      setApiBase(baseInfo.value);
    }
  }, [apiBase, apiBaseTouched, baseInfo?.value]);

  const handleIngestPath = async (rawPath: string, sourceKind: string) => {
    const cleaned = rawPath.trim();
    if (!cleaned) {
      showToast(
        isEn ? 'Enter a local PNG path or upload a file' : '请填入本地图片路径或直接点上传图片',
        true,
      );
      return;
    }
    try {
      await StudioAPI.ingestTurnaround({
        stage_id: activeStage?.id,
        image_path: cleaned,
        brief: taBriefDraft.trim(),
        pose_preset: posePreset,
        source_kind: sourceKind,
      });
      setCenterMode('turnaround2d');
      const fresh = await StudioAPI.getState();
      setServerState(fresh);
      showToast(isEn ? 'Turnaround loaded & sliced' : '已载入并自动切出三视图');
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    }
  };

  const handleUploadClick = async () => {
    if (desktopBridge.isDesktop()) {
      try {
        const picked = await desktopBridge.pickFile({
          title: isEn ? 'Select Turnaround Image' : '选择三视图图片',
          filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
        });
        if (picked) {
          setLocalPath(picked);
          await handleIngestPath(picked, 'desktop_picker');
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : String(err), true);
      }
      return;
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
      fileInputRef.current.click();
    }
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await readFileAsDataUrl(file);
      await StudioAPI.ingestTurnaround({
        stage_id: activeStage?.id,
        image_data_url: dataUrl,
        brief: taBriefDraft.trim(),
        pose_preset: posePreset,
        source_kind: 'browser_upload',
      });
      setCenterMode('turnaround2d');
      const fresh = await StudioAPI.getState();
      setServerState(fresh);
      showToast(isEn ? 'Turnaround sliced & preflight checked' : '三视图已完成切片与体检');
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleCopyPrompt = async () => {
    const brief = taBriefDraft.trim();
    if (!brief) {
      briefRef.current?.focus();
      showToast(isEn ? 'Please enter a design brief first' : '先写一句角色或道具描述呀', true);
      return;
    }
    try {
      const res = await StudioAPI.buildTurnaroundPrompt({ brief, pose_preset: posePreset });
      await desktopBridge.copyText(res.prompt || '');
      showToast(isEn ? 'Turnaround prompt copied' : '专业三视图提示词已复制');
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    }
  };

  const handleGenerate = async () => {
    const brief = taBriefDraft.trim();
    if (!brief) {
      briefRef.current?.focus();
      showToast(isEn ? 'Please enter a design brief first' : '先写一句角色或道具描述呀', true);
      return;
    }
    try {
      const res = await StudioAPI.generateTurnaround({
        stage_id: activeStage?.id,
        brief,
        pose_preset: posePreset,
        channel,
        mode: dispatchMode,
      });
      setRightTab('stream');
      const fresh = await StudioAPI.getState();
      setServerState(fresh);
      showToast(
        res.bundle
          ? isEn
            ? 'Turnaround generated & sliced'
            : '三视图生成并切片完成'
          : isEn
            ? `Triggered ${channel} (${dispatchMode})`
            : `已触发 ${channel} (${dispatchMode})`,
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    }
  };

  const handleSaveKey = async () => {
    try {
      await StudioAPI.saveCredentials({
        provider: 'image_2d',
        values: {
          HELLO_3DNEKO_IMAGE_API_BASE: apiBase.trim(),
          HELLO_3DNEKO_IMAGE_API_KEY: apiKeyInput.trim(),
        },
      });
      setApiKeyInput('');
      const fresh = await StudioAPI.getState();
      setServerState(fresh);
      showToast(isEn ? 'Saved 2D Image API key locally' : '已保存 2D 图像 API 密钥（仅存本机）');
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    }
  };

  const handleClearKey = async () => {
    try {
      await StudioAPI.saveCredentials({ provider: 'image_2d', clear: true });
      setApiBase('');
      setApiBaseTouched(false);
      setApiKeyInput('');
      const fresh = await StudioAPI.getState();
      setServerState(fresh);
      showToast(isEn ? 'Cleared 2D Image API key' : '已清除 2D 图像 API 密钥');
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    }
  };

  return (
    <section id="left-turnaround-card" className={`panel-sec stack ${showTa ? '' : 'hidden'}`.trim()}>
      <div className="sec-head" style={{ marginBottom: 0 }}>
        <div className="row" style={{ gap: 6, minWidth: 0 }}>
          <span className="frame-tag frame-tag-accent">N2</span>
          <h2 id="t-ta-title" className="sec-title" style={{ whiteSpace: 'nowrap' }}>
            {t('taTitle')}
          </h2>
        </div>
        <span className="badge badge-ok" style={{ fontSize: 10, whiteSpace: 'nowrap' }}>
          40° A-Pose
        </span>
      </div>
      <div className="stack" style={{ gap: 8 }}>
        <input
          ref={fileInputRef}
          id="ta-file-input"
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={(e) => void handleFileChange(e)}
        />
        <button
          id="btn-ta-upload"
          type="button"
          className="left-upload-zone"
          onClick={() => void handleUploadClick()}
        >
          <svg className="ic ic-sm" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="17 8 12 3 7 8" />
            <line x1="12" y1="3" x2="12" y2="15" />
          </svg>
          <span id="t-ta-upload">{t('taUpload')}</span>
        </button>
        <div className="row" style={{ gap: 5 }}>
          <input
            id="ta-local-path"
            className="input mono"
            placeholder={t('taPathPh')}
            value={localPath}
            onChange={(e) => setLocalPath(e.target.value)}
          />
          <button
            id="btn-ta-ingest-path"
            type="button"
            className="btn"
            style={{ flexShrink: 0, padding: '6px 10px' }}
            onClick={() => void handleIngestPath(localPath, 'local_path')}
          >
            {t('taLoad')}
          </button>
        </div>
        <div className="stack" style={{ gap: 4 }}>
          <label htmlFor="ta-brief" id="t-ta-brief-lbl" className="left-field-lbl">
            {t('taBriefLbl')}
          </label>
          <textarea
            ref={briefRef}
            id="ta-brief"
            className="textarea"
            rows={3}
            placeholder={t('taBriefPh')}
            value={taBriefDraft}
            onFocus={() => setActiveInputTarget('ta_brief')}
            onChange={(e) => setTaBriefDraft(e.target.value)}
          />
        </div>
        <div className="grid-2" style={{ gap: 6 }}>
          <select
            id="ta-pose"
            className="select"
            value={posePreset}
            onChange={(e) => setPosePreset(e.target.value as 'apose_40' | 'tpose' | 'prop_ortho')}
          >
            <option value="apose_40">40° A-Pose</option>
            <option value="tpose">T-Pose</option>
            <option value="prop_ortho" id="opt-ta-prop">
              {t('taPropOpt')}
            </option>
          </select>
          <select
            id="ta-channel"
            className="select"
            value={channel}
            onChange={(e) => setChannel(e.target.value as 'agent' | 'openai_compat')}
          >
            <option value="agent" id="opt-ta-agent">
              {t('taAgentOpt')}
            </option>
            <option value="openai_compat" id="opt-ta-byok">
              {t('taByokOpt')}
            </option>
          </select>
        </div>
        <div id="ta-key-panel" className={`key-vault-box ${channel === 'openai_compat' ? '' : 'hidden'}`.trim()}>
          <div className="between" style={{ gap: 6 }}>
            <span id="t-ta-key-title" className="left-field-lbl" style={{ fontWeight: 600, color: 'var(--fg)' }}>
              {isEn ? 'Image API Key (Local Only)' : '图像 API 密钥（仅存本机）'}
            </span>
            <span id="ta-key-badge" className={`badge mono ${keyInfo?.set ? 'badge-ok' : 'badge-warn'}`} style={{ fontSize: 10 }}>
              {keyInfo?.set
                ? isEn
                  ? `Key ${keyInfo.masked}`
                  : `已配 ${keyInfo.masked}`
                : isEn
                  ? 'Set Key'
                  : '待配密钥'}
            </span>
          </div>
          <input
            id="ta-api-base"
            className="input mono"
            placeholder={
              isEn
                ? 'Base URL (OpenAI-compatible endpoint, blank = default)'
                : 'Base URL（OpenAI 兼容地址，留空走默认）'
            }
            value={apiBase}
            onChange={(e) => {
              setApiBaseTouched(true);
              setApiBase(e.target.value);
            }}
          />
          <input
            id="ta-api-key"
            type="password"
            autoComplete="off"
            className="input mono"
            placeholder={
              keyInfo?.set
                ? isEn
                  ? `Saved (${keyInfo.masked}) — leave blank to keep`
                  : `已保存 (${keyInfo.masked})，留空保持不变`
                : isEn
                  ? 'Paste Image API Key (sk-...)'
                  : '粘贴图像 API Key (sk-...)'
            }
            value={apiKeyInput}
            onChange={(e) => setApiKeyInput(e.target.value)}
          />
          <div className="row" style={{ justifyContent: 'flex-end', gap: 5 }}>
            <button
              id="btn-ta-key-clear"
              type="button"
              className={`btn ${!keyInfo?.set && !baseInfo?.set ? 'hidden' : ''}`.trim()}
              style={{ padding: '3px 8px', fontSize: 11 }}
              onClick={() => void handleClearKey()}
            >
              {isEn ? 'Clear' : '清除'}
            </button>
            <button
              id="btn-ta-key-save"
              type="button"
              className="btn btn-primary"
              style={{ padding: '3px 10px', fontSize: 11 }}
              onClick={() => void handleSaveKey()}
            >
              {isEn ? 'Save Key' : '保存密钥'}
            </button>
          </div>
        </div>
        <div className="grid-2" style={{ gap: 6 }}>
          <button
            id="btn-ta-generate"
            type="button"
            className="btn btn-primary"
            onClick={() => void handleGenerate()}
          >
            {t('taGenBtn')}
          </button>
          <button
            id="btn-ta-copy-prompt"
            type="button"
            className="btn"
            onClick={() => void handleCopyPrompt()}
          >
            {t('taCopyBtn')}
          </button>
        </div>
      </div>
    </section>
  );
}

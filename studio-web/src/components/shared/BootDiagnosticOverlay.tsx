import { useState } from 'react';
import { useI18n } from '../../i18n/useI18n';
import { desktopBridge } from '../../platform/desktopBridge';
import { useServerStore } from '../../stores/serverStore';
import { useUiStore } from '../../stores/uiStore';
import { CopyIcon, CubeIcon, RotateIcon } from '../icons/StudioIcons';

interface BootDiagnosticOverlayProps {
  onRetry: () => Promise<void>;
}

function splitBootDiagnostic(rawError: string): { summary: string; stderrTail: string } {
  const marker = '[stderr tail]';
  const idx = rawError.indexOf(marker);
  if (idx < 0) {
    return { summary: rawError.trim(), stderrTail: '' };
  }
  const summary = rawError.slice(0, idx).trim();
  const stderrTail = rawError.slice(idx + marker.length).trim();
  return { summary, stderrTail };
}

export function BootDiagnosticOverlay({ onRetry }: BootDiagnosticOverlayProps) {
  const { lang } = useI18n();
  const isEn = lang === 'en';
  const bootError = useServerStore((s) => s.bootError);
  const backendInfo = useServerStore((s) => s.backendInfo);
  const showToast = useUiStore((s) => s.showToast);

  const [retrying, setRetrying] = useState(false);

  if (!bootError) return null;

  const { summary, stderrTail } = splitBootDiagnostic(bootError);

  const handleCopy = async () => {
    const ok = await desktopBridge.copyText(bootError);
    showToast(
      ok
        ? isEn
          ? 'Diagnostic logs copied'
          : '已复制启动诊断日志'
        : isEn
          ? 'Clipboard unavailable'
          : '剪贴板不可用',
      !ok,
    );
  };

  const handleRetryClick = async () => {
    if (retrying) return;
    setRetrying(true);
    try {
      await onRetry();
    } finally {
      setRetrying(false);
    }
  };

  return (
    <div
      id="boot-diagnostic-panel"
      role="alertdialog"
      aria-labelledby="boot-diag-title"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 260,
        background: 'rgba(7, 6, 17, 0.94)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
      }}
    >
      <div
        className="frame-box"
        style={{
          width: '100%',
          maxWidth: 680,
          background: 'var(--card)',
          border: '1px solid var(--error)',
          borderRadius: 14,
          padding: 20,
          gap: 12,
          boxShadow: '0 24px 64px rgba(0, 0, 0, 0.55)',
        }}
      >
        <div className="between" style={{ gap: 10 }}>
          <div className="row" style={{ gap: 10 }}>
            <div className="brand-mark">
              <CubeIcon sizeClass="md" />
            </div>
            <div>
              <h2 id="boot-diag-title" style={{ margin: 0, fontSize: 16, fontWeight: 700, color: 'var(--fg)' }}>
                {isEn ? 'Studio Backend Startup Failed' : '本地 Studio 服务启动失败'}
              </h2>
              <div style={{ fontSize: 12, color: 'var(--fg-secondary)' }}>
                {isEn
                  ? 'The local Python service could not initialize cleanly. Review diagnostics below and retry.'
                  : '本地 Python 服务未能在预期时间内就绪，请检查下方诊断信息后重试。'}
              </div>
            </div>
          </div>
          <span className="badge badge-err mono">BOOT ERROR</span>
        </div>

        <div
          id="boot-diag-summary"
          className="mono"
          style={{
            padding: '10px 12px',
            borderRadius: 8,
            background: 'rgba(239, 68, 68, 0.1)',
            border: '1px solid rgba(239, 68, 68, 0.35)',
            color: 'var(--error)',
            fontSize: 12,
            whiteSpace: 'pre-wrap',
            wordBreak: 'break-word',
          }}
        >
          {summary}
        </div>

        {backendInfo.workspaceDir && (
          <div className="mono muted-text" style={{ fontSize: 11 }}>
            {`Workspace: ${backendInfo.workspaceDir}`}
          </div>
        )}

        {stderrTail && (
          <div className="stack" style={{ gap: 4 }}>
            <span className="frame-tag mono" style={{ alignSelf: 'flex-start' }}>
              STDERR TAIL
            </span>
            <pre
              id="boot-diag-stderr"
              className="mono"
              style={{
                margin: 0,
                maxHeight: 220,
                overflowY: 'auto',
                padding: '10px 12px',
                borderRadius: 8,
                background: 'var(--code-bg)',
                border: '1px solid var(--border)',
                color: 'var(--fg-secondary)',
                fontSize: 11,
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
              }}
            >
              {stderrTail}
            </pre>
          </div>
        )}

        <div className="row" style={{ justifyContent: 'flex-end', gap: 8 }}>
          <button
            id="btn-boot-diag-copy"
            type="button"
            className="btn"
            onClick={() => void handleCopy()}
          >
            <CopyIcon />
            <span>{isEn ? 'Copy Logs' : '一键复制日志'}</span>
          </button>
          <button
            id="btn-boot-diag-retry"
            type="button"
            className="btn btn-primary"
            disabled={retrying}
            onClick={() => void handleRetryClick()}
          >
            <RotateIcon />
            <span>
              {retrying
                ? isEn
                  ? 'Retrying...'
                  : '重新启动中...'
                : isEn
                  ? 'Retry Startup'
                  : '重试启动服务'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}

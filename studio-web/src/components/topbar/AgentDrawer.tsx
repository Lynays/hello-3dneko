import { useEffect, useState } from 'react';
import { useI18n } from '../../i18n/useI18n';
import { selectActiveAgent, useServerStore } from '../../stores/serverStore';
import { useUiStore } from '../../stores/uiStore';
import { StudioAPI } from '../../transport/studioApi';
import { fmtMs } from '../../utils/studioFormat';
import { SendIcon } from '../icons/StudioIcons';
import { ModelPicker } from '../shared/ModelPicker';
import { CustomAgentForm } from './CustomAgentForm';

export interface AgentDrawerProps {
  open: boolean;
  onClose: () => void;
}

export function AgentDrawer({ open, onClose }: AgentDrawerProps) {
  const { t } = useI18n();
  const serverState = useServerStore((s) => s.serverState);
  const setServerState = useServerStore((s) => s.setServerState);
  const showToast = useUiStore((s) => s.showToast);

  const [addFormOpen, setAddFormOpen] = useState(false);
  const [testingHello, setTestingHello] = useState(false);
  const [testingMcp, setTestingMcp] = useState(false);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (!open) return;
      const target = e.target as Element | null;
      if (target?.closest('#agent-drawer') || target?.closest('#btn-agent-dock')) {
        return;
      }
      onClose();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && open) {
        onClose();
      }
    };
    document.addEventListener('click', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('click', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  const ag = selectActiveAgent(serverState);
  const hs = serverState?.last_handshake;
  const activeModel = (ag && serverState?.active_models?.[ag.id]) || '';
  const activeEffort = (ag && serverState?.active_efforts?.[ag.id]) || '';
  const agents = serverState?.agents || [];

  const handleHello = async () => {
    if (!ag) return;
    setTestingHello(true);
    try {
      const res = await StudioAPI.pingAgent({ agent_id: ag.id, message: t('helloPrompt') });
      showToast(res.ok ? `${res.agent_name}: ${fmtMs(res.latency_ms)}` : res.reply, !res.ok);
      const fresh = await StudioAPI.getState();
      setServerState(fresh);
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    } finally {
      setTestingHello(false);
    }
  };

  const handleMcp = async () => {
    setTestingMcp(true);
    try {
      const res = await StudioAPI.pingAgent({ agent_id: 'mcp_bridge' });
      showToast(`${res.agent_name} · ${fmtMs(res.latency_ms)}`, !res.ok);
      const fresh = await StudioAPI.getState();
      setServerState(fresh);
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    } finally {
      setTestingMcp(false);
    }
  };

  return (
    <div id="agent-drawer" className={`drawer ${open ? '' : 'hidden'}`.trim()}>
      <div className="drawer-inner">
        <div className="between" style={{ flexWrap: 'wrap', gap: 6 }}>
          <div className="row" style={{ gap: 6, minWidth: 0 }}>
            <span className="frame-tag frame-tag-accent">BYOA</span>
            <span id="dr-title" style={{ fontSize: 12, fontWeight: 600 }}>
              {t('drTitle')}
            </span>
            <span id="dr-sub" className="hidden">
              {t('drSub')}
            </span>
            <span
              id="handshake-pill"
              className={`badge mono ${hs ? (hs.ok ? 'badge-ok' : 'badge-err') : ''}`.trim()}
              style={{ fontSize: 11 }}
            >
              {hs ? `${hs.ok ? t('hsOk') : t('hsFail')} · ${fmtMs(hs.latency_ms)}` : t('hsPending')}
            </span>
          </div>
          <div className="row" style={{ flexWrap: 'wrap', gap: 5 }}>
            <button
              id="btn-hello-agent"
              type="button"
              className="btn"
              style={{ padding: '4px 8px', fontSize: 11 }}
              disabled={testingHello || !ag}
              onClick={() => void handleHello()}
            >
              <SendIcon />
              <span id="btn-hello-text">{testingHello ? t('obTesting') : t('helloBtn')}</span>
            </button>
            <button
              id="btn-test-mcp"
              type="button"
              className="btn"
              style={{ padding: '4px 8px', fontSize: 11 }}
              disabled={testingMcp}
              onClick={() => void handleMcp()}
            >
              {t('mcpBtn')}
            </button>
            <button
              id="btn-toggle-add-agent"
              type="button"
              className="btn btn-primary"
              style={{ padding: '4px 8px', fontSize: 11 }}
              onClick={() => setAddFormOpen((v) => !v)}
            >
              {t('addAgentBtn')}
            </button>
            <button
              id="btn-close-agent-drawer"
              type="button"
              className="btn"
              style={{ padding: '4px 8px', fontSize: 11 }}
              title="收起面板"
              onClick={onClose}
            >
              ✕
            </button>
          </div>
        </div>

        <div id="agent-cards" className="agent-grid">
          {agents.map((a) => {
            const subLabel = String(a.resolved_label || a.endpoint || a.protocol || '');
            return (
              <div
                key={a.id}
                data-ag={a.id}
                role="button"
                tabIndex={0}
                className={`agent-card ${a.id === serverState?.active_agent ? 'selected' : ''}`.trim()}
                title={`${a.protocol} · ${a.desc || ''}`}
                onClick={() => {
                  void StudioAPI.selectAgent(a.id)
                    .then(setServerState)
                    .catch((err) => showToast(err instanceof Error ? err.message : String(err), true));
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    void StudioAPI.selectAgent(a.id)
                      .then(setServerState)
                      .catch((err) => showToast(err instanceof Error ? err.message : String(err), true));
                  }
                }}
              >
                <span className={`agent-dot ${a.available ? 'ok' : ''}`.trim()} />
                <span className="agent-card-name">{a.name}</span>
                <span className="mono muted-text" style={{ fontSize: 10 }}>
                  {subLabel}
                </span>
                {!a.builtin && (
                  <button
                    type="button"
                    data-del-ag={a.id}
                    className="btn"
                    style={{ padding: '1px 5px', fontSize: 10 }}
                    onClick={(e) => {
                      e.stopPropagation();
                      void StudioAPI.deleteCustomAgent(a.id)
                        .then(() => StudioAPI.getState())
                        .then(setServerState)
                        .catch((err) => showToast(err instanceof Error ? err.message : String(err), true));
                    }}
                  >
                    {t('del')}
                  </button>
                )}
              </div>
            );
          })}
        </div>

        <div id="dr-prism-mount">
          <ModelPicker agent={ag} activeModel={activeModel} activeEffort={activeEffort} />
        </div>

        <div
          id="handshake-reply-bar"
          className={hs ? '' : 'hidden'}
          style={{
            padding: '5px 10px',
            borderRadius: 8,
            border: '1px solid var(--border)',
            background: 'var(--code-bg)',
            fontSize: 11,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
          }}
        >
          <div style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            <span id="handshake-reply-who" style={{ fontWeight: 600, color: 'var(--fg)' }}>
              {hs ? `[${hs.agent_name}]` : ''}
            </span>
            <span id="handshake-reply-text" style={{ color: 'var(--fg-secondary)', marginLeft: 6 }}>
              {hs?.reply || ''}
            </span>
          </div>
          <span
            id="handshake-reply-ms"
            className={`badge mono ${hs ? (hs.ok ? 'badge-ok' : 'badge-err') : 'badge-ok'}`}
            style={{ flexShrink: 0, fontSize: 10 }}
          >
            {hs ? fmtMs(hs.latency_ms) : ''}
          </span>
        </div>

        <CustomAgentForm open={addFormOpen} onClose={() => setAddFormOpen(false)} />
      </div>
    </div>
  );
}

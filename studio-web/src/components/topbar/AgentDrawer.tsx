import { useEffect, useState } from 'react';
import { useI18n } from '../../i18n/useI18n';
import { selectActiveAgent, useServerStore } from '../../stores/serverStore';
import { useUiStore } from '../../stores/uiStore';
import { StudioAPI } from '../../transport/studioApi';
import type { StudioAgent } from '../../types/studio';
import { fmtMs } from '../../utils/studioFormat';
import { fireTactileFeedback } from '../../utils/tactileFeedback';
import { ConicHalo } from '../shared/ConicHalo';
import { ModelPicker } from '../shared/ModelPicker';
import { CustomAgentForm } from './CustomAgentForm';

export interface AgentDrawerProps {
  open: boolean;
  onClose: () => void;
}

function shortAgentLabel(a: StudioAgent): string {
  const n = String(a?.name || '');
  if (/mcp/i.test(n)) return 'MCP Bridge';
  if (/codex/i.test(n)) return 'Codex';
  if (/claude/i.test(n)) return 'Claude';
  if (/gemini/i.test(n)) return 'Gemini';
  if (/manual|zero-lock/i.test(n)) return 'Manual';
  return n.length > 14 ? `${n.slice(0, 13)}…` : n;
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

  const handleSelectAgent = async (agentId: string, el?: Element | null) => {
    fireTactileFeedback(el, 'key');
    try {
      await StudioAPI.selectAgent(agentId);
      const fresh = await StudioAPI.getState();
      setServerState(fresh);
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    }
  };

  return (
    <div id="agent-drawer" className={`drawer ${open ? '' : 'hidden'}`.trim()}>
      <ConicHalo />
      <div className="drawer-inner">
        <div className="ac-dr-head">
          <div className="row" style={{ gap: 7, minWidth: 0 }}>
            <span id="dr-title" className="ac-dr-title">
              {t('drTitle')}
            </span>
            <span id="dr-sub" className="hidden">
              {t('drSub')}
            </span>
          </div>
          <div className="row" style={{ gap: 6, flexShrink: 0 }}>
            <span
              id="handshake-pill"
              className={`badge mono ${hs ? (hs.ok ? 'badge-ok' : 'badge-err') : ''}`.trim()}
            >
              {hs ? `${hs.ok ? t('hsOk') : t('hsFail')} · ${fmtMs(hs.latency_ms)}` : t('hsPending')}
            </span>
            <button
              id="btn-close-agent-drawer"
              type="button"
              className="st-dr-icon-btn"
              title="收起面板"
              aria-label="收起面板"
              onClick={onClose}
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="M18 6 6 18M6 6l12 12" />
              </svg>
            </button>
          </div>
        </div>

        <div className="st-agent-strip-wrap">
          <div id="agent-cards" className="agent-grid" role="tablist" aria-label="Agent Channels">
            {agents.map((a) => {
              const isSelected = a.id === serverState?.active_agent;
              const subLabel = String(a.resolved_label || a.endpoint || a.protocol || '');
              return (
                <div
                  key={a.id}
                  data-ag={a.id}
                  role="tab"
                  aria-selected={isSelected}
                  tabIndex={0}
                  className={`agent-card ${isSelected ? 'selected' : ''}`.trim()}
                  title={`${a.name} · ${subLabel}`}
                  onClick={(e) => {
                    void handleSelectAgent(a.id, e.currentTarget);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      void handleSelectAgent(a.id, e.currentTarget);
                    }
                  }}
                >
                  <span className={`agent-dot ${a.available ? 'ok' : ''}`.trim()} />
                  <span className="agent-card-name">{shortAgentLabel(a)}</span>
                  {!a.builtin && (
                    <button
                      type="button"
                      data-del-ag={a.id}
                      className="st-ag-del"
                      title={t('del')}
                      onClick={(e) => {
                        e.stopPropagation();
                        void StudioAPI.deleteCustomAgent(a.id)
                          .then(() => StudioAPI.getState())
                          .then(setServerState)
                          .catch((err) => showToast(err instanceof Error ? err.message : String(err), true));
                      }}
                    >
                      ×
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div id="dr-prism-mount">
          <ModelPicker agent={ag} activeModel={activeModel} activeEffort={activeEffort} />
        </div>

        <div id="handshake-reply-bar" className={`st-hs-bar ${hs ? '' : 'hidden'}`.trim()}>
          <div className="st-hs-msg">
            <span id="handshake-reply-who" className="st-hs-who">
              {hs ? `[${hs.agent_name}]` : ''}
            </span>
            <span id="handshake-reply-text" className="st-hs-txt">
              {hs?.reply || ''}
            </span>
          </div>
          <span
            id="handshake-reply-ms"
            className={`badge mono ${hs ? (hs.ok ? 'badge-ok' : 'badge-err') : 'badge-ok'}`}
          >
            {hs ? fmtMs(hs.latency_ms) : ''}
          </span>
        </div>

        <CustomAgentForm open={addFormOpen} onClose={() => setAddFormOpen(false)} />

        <div className="st-dr-footer">
          <div className="st-dr-foot-meta">
            <div id="dr-active-agent-name" className="st-dr-foot-title">
              {ag?.name || 'MCP Agent Bridge'}
            </div>
            <div id="dr-active-agent-sub" className="st-dr-foot-sub mono">
              {String(ag?.resolved_label || ag?.endpoint || ag?.protocol || '')}
            </div>
          </div>
          <div className="st-dr-foot-actions">
            <button
              id="btn-hello-agent"
              type="button"
              className="st-dr-pill-btn"
              title="向当前 Agent 发送「你好」实测连通性"
              disabled={testingHello || !ag}
              onClick={() => void handleHello()}
            >
              <span id="btn-hello-text">{testingHello ? t('obTesting') : t('helloBtn')}</span>
            </button>
            <button
              id="btn-test-mcp"
              type="button"
              className="st-dr-pill-btn"
              title="实测内置 MCP JSON-RPC 2.0 握手"
              disabled={testingMcp}
              onClick={() => void handleMcp()}
            >
              {t('mcpBtn')}
            </button>
            <button
              id="btn-toggle-add-agent"
              type="button"
              className="st-dr-pill-btn"
              title="添加自定义本地 Agent 通道"
              onClick={() => setAddFormOpen((v) => !v)}
            >
              {t('addAgentBtn')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../../i18n/useI18n';
import { useServerStore } from '../../stores/serverStore';
import { useUiStore } from '../../stores/uiStore';
import { StudioAPI } from '../../transport/studioApi';

export interface CustomAgentFormProps {
  open: boolean;
  onClose: () => void;
}

export function CustomAgentForm({ open, onClose }: CustomAgentFormProps) {
  const { t } = useI18n();
  const setServerState = useServerStore((s) => s.setServerState);
  const showToast = useUiStore((s) => s.showToast);

  const [name, setName] = useState('');
  const [kind, setKind] = useState<'cli' | 'mcp' | 'manual'>('cli');
  const [command, setCommand] = useState('');
  const [desc, setDesc] = useState('');
  const [saving, setSaving] = useState(false);
  const nameRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      nameRef.current?.focus();
    }
  }, [open]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await StudioAPI.upsertCustomAgent({
        name: name.trim(),
        kind,
        command: command.trim(),
        desc: desc.trim(),
      });
      setName('');
      setCommand('');
      setDesc('');
      onClose();
      showToast('Saved custom Agent');
      const fresh = await StudioAPI.getState();
      setServerState(fresh);
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      id="custom-agent-form"
      className={open ? '' : 'hidden'}
      style={{
        padding: 10,
        border: '1px solid var(--primary)',
        borderRadius: 10,
        background: 'var(--card)',
      }}
    >
      <div id="ca-title" style={{ fontSize: 12, fontWeight: 600, marginBottom: 8 }}>
        {t('caTitle')}
      </div>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit,minmax(170px,1fr))',
          gap: 6,
          marginBottom: 8,
        }}
      >
        <input
          ref={nameRef}
          id="ca-name"
          className="input"
          placeholder="Agent Name"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <select
          id="ca-kind"
          className="select"
          value={kind}
          onChange={(e) => setKind(e.target.value as 'cli' | 'mcp' | 'manual')}
        >
          <option value="cli">CLI Subprocess ({'{prompt}'} / stdin)</option>
          <option value="mcp">MCP Queue</option>
          <option value="manual">Zero-Lock Manual Pack</option>
        </select>
        <input
          id="ca-cmd"
          className="input mono"
          placeholder="Command (e.g. python agent.py --prompt {prompt})"
          value={command}
          onChange={(e) => setCommand(e.target.value)}
        />
        <input
          id="ca-desc"
          className="input"
          placeholder="Short description (optional)"
          value={desc}
          onChange={(e) => setDesc(e.target.value)}
        />
      </div>
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button id="btn-ca-cancel" type="button" className="btn" onClick={onClose}>
          {t('cancel')}
        </button>
        <button
          id="btn-ca-save"
          type="button"
          className="btn btn-primary"
          disabled={saving}
          onClick={() => void handleSave()}
        >
          {t('saveSwitch')}
        </button>
      </div>
    </div>
  );
}

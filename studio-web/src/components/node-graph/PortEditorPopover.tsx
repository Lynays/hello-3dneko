import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../../i18n/useI18n';
import { useGraphStore } from '../../stores/graphStore';
import { useUiStore } from '../../stores/uiStore';
import { PORT_KIND_COLORS, type GraphNodeModel } from './graphMath';

const KIND_KEYS = ['any', 'prompt', 'image', 'mesh', 'json', 'control'] as const;

interface PortEditorPopoverProps {
  models: GraphNodeModel[];
}

export function PortEditorPopover({ models }: PortEditorPopoverProps) {
  const { lang, t, tMap } = useI18n();
  const isEn = lang === 'en';
  const showToast = useUiStore((s) => s.showToast);

  const openPopover = useGraphStore((s) => s.openPopover);
  const selectedId = useGraphStore((s) => s.selectedId);
  const portTargetNodeId = useGraphStore((s) => s.portTargetNodeId);
  const portDefaultDir = useGraphStore((s) => s.portDefaultDir);
  const closePopovers = useGraphStore((s) => s.closePopovers);
  const addPort = useGraphStore((s) => s.addPort);

  const [dir, setDir] = useState<'in' | 'out'>('in');
  const [kind, setKind] = useState<string>('any');
  const [label, setLabel] = useState('');
  const labelInputRef = useRef<HTMLInputElement | null>(null);

  const isOpen = openPopover === 'port';
  const targetId = portTargetNodeId || selectedId || 'n_turnaround';
  const targetModel = models.find((m) => m.id === targetId);
  const kindLabels = tMap('ngKindLabels');

  useEffect(() => {
    if (!isOpen) return;
    setDir(portDefaultDir === 'out' ? 'out' : 'in');
    setKind('any');
    setLabel('');
    const timer = setTimeout(() => labelInputRef.current?.focus(), 20);
    return () => clearTimeout(timer);
  }, [isOpen, portDefaultDir, portTargetNodeId]);

  const handleSubmit = () => {
    const clean = label.trim();
    if (!clean) {
      showToast(isEn ? 'Please enter a port name' : '请输入接入点名称', true);
      labelInputRef.current?.focus();
      return;
    }
    addPort(targetId, dir, clean, kind || 'any');
    showToast(
      isEn
        ? `Added ${dir === 'out' ? 'output' : 'input'} port: ${clean}`
        : `已添加${dir === 'out' ? '输出' : '输入'}接入点：${clean}`,
    );
  };

  return (
    <div
      id="ng-pop-port"
      className={`ng-popover ng-popover-sm ${isOpen ? '' : 'hidden'}`.trim()}
      role="dialog"
      aria-label={isEn ? 'Add Port' : '添加接入点'}
    >
      <div className="ng-pop-head">
        <span className="ng-pop-title">
          <span id="t-ng-pf-head">{t('ngPfHead')}</span> ·{' '}
          <span id="ng-pf-target" className="mono">
            {targetModel ? `${targetModel.code} ${targetModel.title}` : targetId}
          </span>
        </span>
        <button
          id="btn-ng-pop-port-close"
          type="button"
          className="ng-pop-x"
          title={isEn ? 'Close' : '关闭'}
          onClick={closePopovers}
        >
          ✕
        </button>
      </div>

      <div className="ng-dir-toggle" id="ng-pf-dir-group">
        <button
          type="button"
          className={`ng-dir-btn ${dir === 'in' ? 'is-active' : ''}`.trim()}
          data-dir="in"
          id="t-ng-pf-in"
          onClick={() => setDir('in')}
        >
          {t('ngPfIn')}
        </button>
        <button
          type="button"
          className={`ng-dir-btn ${dir === 'out' ? 'is-active' : ''}`.trim()}
          data-dir="out"
          id="t-ng-pf-out"
          onClick={() => setDir('out')}
        >
          {t('ngPfOut')}
        </button>
      </div>

      <label className="ng-field">
        <span id="t-ng-pf-name">{t('ngPfName')}</span>
        <input
          ref={labelInputRef}
          id="ng-pf-label"
          type="text"
          placeholder={t('ngPfNamePh')}
          maxLength={28}
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleSubmit();
            }
          }}
        />
      </label>

      <div className="ng-field">
        <span id="t-ng-pf-kind">{t('ngPfKind')}</span>
        <div className="ng-kind-row" id="ng-pf-kind-group">
          {KIND_KEYS.map((k) => (
            <button
              key={k}
              type="button"
              className={`ng-kind-chip ${kind === k ? 'is-active' : ''}`.trim()}
              data-kind={k}
              onClick={() => setKind(k)}
            >
              <i style={{ background: PORT_KIND_COLORS[k] }} />
              <span data-ktxt={k}>{kindLabels[k] || k}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="row" style={{ justifyContent: 'flex-end', gap: 6, marginTop: 2 }}>
        <button
          id="btn-ng-pf-submit"
          type="button"
          className="btn btn-primary"
          style={{ padding: '4px 12px', fontSize: 11 }}
          onClick={handleSubmit}
        >
          {t('ngPfSubmit')}
        </button>
      </div>
    </div>
  );
}

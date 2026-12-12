import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useI18n } from '../../i18n/useI18n';
import type { StudioAgent } from '../../types/studio';

export function OnboardingAgentSelect({ agents, value, onSelect }: {
  agents: StudioAgent[];
  value: string;
  onSelect: (id: string) => Promise<void>;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [keyboardIndex, setKeyboardIndex] = useState<number | null>(null);
  const [hovered, setHovered] = useState<number | null>(null);
  const [picked, setPicked] = useState('');
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const selected = agents.findIndex(a => a.id === value);
  const current = agents[selected];
  const cursor = hovered ?? keyboardIndex ?? Math.max(0, selected);
  const label = (agent: StudioAgent) => `${agent.name} · ${t(agent.available ? 'avail' : 'unavail')}`;

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);
  useEffect(() => {
    if (!picked) return;
    const timer = setTimeout(() => { setOpen(false); setPicked(''); }, 520);
    return () => clearTimeout(timer);
  }, [picked]);
  useEffect(() => {
    if (!open || keyboardIndex === null) return;
    root.current?.querySelectorAll('[role="option"]')[keyboardIndex]?.scrollIntoView?.({ block: 'nearest' });
  }, [open, keyboardIndex]);

  const toggle = () => {
    setHovered(null);
    setKeyboardIndex(Math.max(0, selected));
    setOpen(!open);
  };
  const choose = (id: string) => {
    if (picked) return;
    if (id === value) { setOpen(false); return; }
    setPicked(id);
    void onSelect(id);
  };
  const keyDown = (e: KeyboardEvent) => {
    if (!open && ['ArrowDown', 'ArrowUp'].includes(e.key)) { e.preventDefault(); toggle(); return; }
    if (!open) return;
    if (e.key === 'Tab') { setOpen(false); return; }
    if (!['Escape', 'Home', 'End', 'ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) return;
    e.preventDefault();
    setHovered(null);
    switch (e.key) {
      case 'Escape': setOpen(false); break;
      case 'Home': setKeyboardIndex(0); break;
      case 'End': setKeyboardIndex(agents.length - 1); break;
      case 'ArrowDown': setKeyboardIndex(Math.min(agents.length - 1, cursor + 1)); break;
      case 'ArrowUp': setKeyboardIndex(Math.max(0, cursor - 1)); break;
      default: if (agents[cursor]) choose(agents[cursor].id);
    }
  };
  return <div className="ob-select" ref={root}>
    <label htmlFor="ob-agent-select" id="ob-lbl-agent">{t('obAgentLbl')}</label>
    <button id="ob-agent-select" ref={trigger} type="button" role="combobox" disabled={!agents.length}
      aria-labelledby="ob-lbl-agent ob-agent-value" aria-expanded={open} aria-controls="ob-options"
      aria-activedescendant={open ? `ob-option-${cursor}` : undefined} onClick={toggle} onKeyDown={keyDown}>
      <span id="ob-agent-value">{current ? label(current) : '—'}</span><i aria-hidden="true" />
    </button>
    {open && <div id="ob-options" role="listbox" aria-labelledby="ob-lbl-agent">
      {agents.map((a, i) => <div key={a.id} id={`ob-option-${i}`} role="option"
        aria-selected={a.id === (picked || value)} data-cursor={!picked && cursor === i}
        onMouseEnter={() => { setHovered(i); setKeyboardIndex(null); }}
        onMouseLeave={() => setHovered(null)}
        onMouseDown={e => e.preventDefault()}
        onClick={() => { choose(a.id); trigger.current?.focus(); }}>{label(a)}</div>)}
    </div>}
  </div>;
}

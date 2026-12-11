import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../../i18n/useI18n';
import { selectActiveStage, useServerStore } from '../../stores/serverStore';
import { useUiStore } from '../../stores/uiStore';
import { StudioAPI } from '../../transport/studioApi';

const PIN_PARTS = [
  'Primary_Mesh',
  'Secondary_Part',
  'Detail_Piece',
  'UV_Material',
  'Rig_Physics',
] as const;

const QUICK_PIN_CHIPS = [
  { token: 'Sheen', label: 'Sheen' },
  { token: 'Roughness / Metalness', label: 'Roughness' },
  { token: 'Normal Mapping', label: 'Normal' },
  { token: 'Beveled Edges', label: 'Bevel' },
  { token: 'Non-Manifold Geometry', label: 'Non-Manifold' },
  { token: 'Silhouette Detail', label: 'Silhouette' },
] as const;

export function PinComposer() {
  const { t } = useI18n();
  const serverState = useServerStore((s) => s.serverState);
  const setServerState = useServerStore((s) => s.setServerState);
  const activeStage = selectActiveStage(serverState);

  const pendingPin = useUiStore((s) => s.pendingPin);
  const setPendingPin = useUiStore((s) => s.setPendingPin);
  const pinNoteDraft = useUiStore((s) => s.pinNoteDraft);
  const setPinNoteDraft = useUiStore((s) => s.setPinNoteDraft);
  const liveYaw = useUiStore((s) => s.liveYaw);
  const livePitch = useUiStore((s) => s.livePitch);
  const openGlossary = useUiStore((s) => s.openGlossary);
  const showToast = useUiStore((s) => s.showToast);

  const [part, setPart] = useState<string>('Primary_Mesh');
  const [saving, setSaving] = useState(false);
  const noteInputRef = useRef<HTMLInputElement | null>(null);

  const isOpen = Boolean(pendingPin);

  useEffect(() => {
    if (!isOpen) return;
    const timer = setTimeout(() => noteInputRef.current?.focus(), 0);
    return () => clearTimeout(timer);
  }, [isOpen, pendingPin?.x, pendingPin?.y, pendingPin?.pose]);

  const handleSave = async () => {
    if (!pendingPin || !activeStage || saving) return;
    const note = pinNoteDraft.trim();
    if (!note) {
      noteInputRef.current?.focus();
      return;
    }
    setSaving(true);
    try {
      await StudioAPI.createTicket({
        stage_id: activeStage.id,
        part,
        pose: pendingPin.pose,
        yaw: Math.round(((liveYaw % 360) + 360) % 360),
        pitch: Math.round(livePitch),
        x: pendingPin.x,
        y: pendingPin.y,
        note,
      });
      setPendingPin(null);
      setPinNoteDraft('');
      const fresh = await StudioAPI.getState();
      setServerState(fresh);
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ position: 'relative' }}>
      <div id="pin-composer" className={`pin-sheet ${isOpen ? '' : 'hidden'}`.trim()}>
        <div className="between" style={{ marginBottom: 8 }}>
          <span id="t-pin-new" style={{ fontSize: 13, fontWeight: 600 }}>
            {t('pinNew')}
          </span>
          <span id="pin-coord-text" className="mono sec-text" style={{ fontSize: 12 }}>
            {pendingPin ? `${pendingPin.pose} · (${pendingPin.x}%, ${pendingPin.y}%)` : ''}
          </span>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '150px 1fr', gap: 8, marginBottom: 10 }}>
          <select
            id="pin-part"
            className="select"
            value={part}
            onChange={(e) => setPart(e.target.value)}
          >
            {PIN_PARTS.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
          <input
            ref={noteInputRef}
            id="pin-note"
            className="input"
            placeholder={t('pinPh')}
            value={pinNoteDraft}
            onChange={(e) => setPinNoteDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void handleSave();
              }
            }}
          />
        </div>

        <div className="row" style={{ flexWrap: 'wrap', gap: 5, marginBottom: 8 }}>
          <span id="t-pin-chips-lbl" style={{ fontSize: 11, color: 'var(--fg-secondary)' }}>
            {t('pinChipsLbl')}
          </span>
          {QUICK_PIN_CHIPS.map((chip) => (
            <button
              key={chip.token}
              type="button"
              data-pin-chip={chip.token}
              className="btn"
              style={{ padding: '1px 6px', fontSize: 11 }}
              onClick={() => {
                const cur = pinNoteDraft.trim();
                setPinNoteDraft(cur ? `${cur}, ${chip.token}` : chip.token);
                noteInputRef.current?.focus();
              }}
            >
              {chip.label}
            </button>
          ))}
          <button
            type="button"
            id="btn-pin-glossary"
            className="btn"
            style={{ padding: '1px 6px', fontSize: 11 }}
            onClick={() => openGlossary('')}
          >
            {t('pinMoreTerms')}
          </button>
        </div>

        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button
            id="btn-pin-cancel"
            type="button"
            className="btn"
            onClick={() => setPendingPin(null)}
          >
            {t('cancel')}
          </button>
          <button
            id="btn-pin-save"
            type="button"
            className="btn btn-primary"
            disabled={saving}
            onClick={() => void handleSave()}
          >
            {t('saveTicket')}
          </button>
        </div>
      </div>
    </div>
  );
}

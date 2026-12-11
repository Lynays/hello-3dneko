import { useUiStore } from '../../stores/uiStore';
import type { Ticket } from '../../types/studio';

interface PinOverlayProps {
  id: string;
  tickets: Ticket[];
}

export function PinOverlay({ id, tickets }: PinOverlayProps) {
  const pinsVisible = useUiStore((s) => s.pinsVisible);
  const focusedTicketId = useUiStore((s) => s.focusedTicketId);
  const pendingPin = useUiStore((s) => s.pendingPin);
  const setFocusedTicketId = useUiStore((s) => s.setFocusedTicketId);

  return (
    <div id={id} className="pins-layer">
      {pinsVisible &&
        tickets.map((tk, idx) => {
          const isFocused = tk.id === focusedTicketId;
          return (
            <div
              key={tk.id}
              style={{
                position: 'absolute',
                left: `${tk.x}%`,
                top: `${tk.y}%`,
                transform: 'translate(-50%,-50%)',
              }}
            >
              {isFocused && (
                <span
                  className="pin-ripple"
                  style={{
                    position: 'absolute',
                    left: '50%',
                    top: '50%',
                    width: 26,
                    height: 26,
                    borderRadius: 999,
                    border: '2px solid var(--primary)',
                    pointerEvents: 'none',
                  }}
                />
              )}
              <button
                type="button"
                data-pinid={tk.id}
                className={`pin-dot-btn ${isFocused ? 'focused' : ''}`.trim()}
                title={`${tk.part}: ${tk.note}`}
                onClick={(e) => {
                  e.stopPropagation();
                  setFocusedTicketId(tk.id);
                }}
              >
                {idx + 1}
              </button>
            </div>
          );
        })}

      {pinsVisible && pendingPin && (
        <div
          data-pending-pin="1"
          style={{
            position: 'absolute',
            left: `${pendingPin.x}%`,
            top: `${pendingPin.y}%`,
            transform: 'translate(-50%,-50%)',
            width: 26,
            height: 26,
            borderRadius: 999,
            background: 'var(--primary)',
            color: '#fff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontWeight: 700,
            border: '2px solid var(--bg)',
          }}
        >
          +
        </div>
      )}
    </div>
  );
}

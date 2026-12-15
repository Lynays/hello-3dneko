import { useUiStore } from '../../stores/uiStore';

export function ToastBanner() {
  const toast = useUiStore((s) => s.toastMessage);

  return (
    <div
      id="toast"
      className={`${toast ? '' : 'hidden '}badge ${toast?.isErr ? 'badge-err' : 'badge-ok'}`.trim()}
      style={{
        position: 'fixed',
        top: 62,
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 120,
        justifyContent: 'center',
        padding: '6px 14px',
        borderRadius: 999,
        backdropFilter: 'blur(12px)',
        WebkitBackdropFilter: 'blur(12px)',
        boxShadow: '0 10px 28px rgba(0, 0, 0, 0.42)',
        pointerEvents: 'none',
        maxWidth: 'min(520px, 86vw)',
      }}
    >
      {toast?.msg || ''}
    </div>
  );
}

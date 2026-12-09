import { useUiStore } from '../../stores/uiStore';

export function ToastBanner() {
  const toast = useUiStore((s) => s.toastMessage);

  return (
    <div
      id="toast"
      className={`${toast ? '' : 'hidden '}badge ${toast?.isErr ? 'badge-err' : 'badge-ok'}`.trim()}
      style={{
        position: 'fixed',
        bottom: 18,
        right: 18,
        zIndex: 120,
        justifyContent: 'center',
        padding: '6px 10px',
        borderRadius: 8,
      }}
    >
      {toast?.msg || ''}
    </div>
  );
}

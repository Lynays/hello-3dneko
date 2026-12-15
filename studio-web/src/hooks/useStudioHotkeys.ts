import { useEffect } from 'react';
import { useGraphStore } from '../stores/graphStore';
import { useUiStore } from '../stores/uiStore';
import { trackFocusedInput } from '../utils/glossaryInsert';
import { fireTactileFeedback } from '../utils/tactileFeedback';

function isTypingContext(activeEl: Element | null): boolean {
  if (!activeEl) return false;
  const tag = (activeEl.tagName || '').toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return activeEl instanceof HTMLElement && activeEl.isContentEditable;
}

export function useStudioHotkeys() {
  useEffect(() => {
    let keySeq = '';

    const onFocusIn = (e: FocusEvent) => {
      trackFocusedInput(e.target);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const ui = useUiStore.getState();

      if (e.key === 'Escape') {
        useGraphStore.getState().closePopovers();
        window.dispatchEvent(new CustomEvent('studio:cancel-wire'));
        ui.setPendingPin(null);
        if (ui.authorEggOpen) ui.setAuthorEggOpen(false);
        return;
      }

      if (isTypingContext(document.activeElement)) return;

      if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.length === 1) {
        keySeq = (keySeq + e.key.toLowerCase()).slice(-6);
        if (keySeq.endsWith('neko') || keySeq.endsWith('gxcs')) {
          keySeq = '';
          ui.setAuthorEggOpen(true);
          return;
        }
      }

      if (e.key === '[' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        fireTactileFeedback(null, 'key');
        ui.toggleLeftColumnCollapsed();
        return;
      }

      if ((e.key === 'k' || e.key === 'K') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (keySeq.endsWith('nek')) return;
        e.preventDefault();
        ui.openGlossary();
        return;
      }

      if ((e.key === 'p' || e.key === 'P') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const nextPinMode = !ui.pinMode;
        ui.setPinMode(nextPinMode);
        if (!nextPinMode) ui.setPendingPin(null);
        return;
      }

      if ((e.key === 'Delete' || e.key === 'Backspace') && ui.centerMode === 'nodegraph') {
        const g = useGraphStore.getState();
        const isEn = ui.lang === 'en';
        if (g.selectedEdgeId) {
          e.preventDefault();
          if (g.removeEdge(g.selectedEdgeId)) {
            ui.showToast(isEn ? 'Link disconnected' : '已断开连线');
          }
        } else if (g.selectedId && g.customNodes.some((n) => n.id === g.selectedId)) {
          e.preventDefault();
          if (g.deleteCustomNode(g.selectedId)) {
            ui.showToast(isEn ? 'Deleted custom node' : '已删除自定义节点');
          }
        }
        return;
      }
    };

    document.addEventListener('focusin', onFocusIn);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('focusin', onFocusIn);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);
}

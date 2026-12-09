import { desktopBridge } from '../platform/desktopBridge';
import { useUiStore } from '../stores/uiStore';

let _lastFocusedInput: HTMLInputElement | HTMLTextAreaElement | null = null;

export function trackFocusedInput(target: EventTarget | null): void {
  if (!target || typeof HTMLElement === 'undefined') return;
  if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) return;
  if (target.id === 'glossary-search') return;
  if (target.readOnly || target.disabled) return;
  _lastFocusedInput = target;
}

export function resetTrackedFocusedInput(): void {
  _lastFocusedInput = null;
}

function appendCommaJoined(current: string, snippet: string): string {
  const trimmed = current.trim();
  if (!trimmed) return snippet;
  const sep = trimmed.endsWith(',') || trimmed.endsWith('，') ? ' ' : ', ';
  return `${current}${sep}${snippet}`;
}

export function resolveInsertTarget(): HTMLInputElement | HTMLTextAreaElement | null {
  if (typeof document === 'undefined') return null;

  const pinBox = document.getElementById('pin-composer');
  const pinNote = document.getElementById('pin-note');
  if (
    pinBox &&
    !pinBox.classList.contains('hidden') &&
    (pinNote instanceof HTMLInputElement || pinNote instanceof HTMLTextAreaElement)
  ) {
    return pinNote;
  }

  const taBrief = document.getElementById('ta-brief');
  if (
    (taBrief instanceof HTMLInputElement || taBrief instanceof HTMLTextAreaElement) &&
    !taBrief.closest('.hidden')
  ) {
    return taBrief;
  }

  if (
    _lastFocusedInput &&
    document.body.contains(_lastFocusedInput) &&
    !_lastFocusedInput.closest('.hidden')
  ) {
    return _lastFocusedInput;
  }

  const dispatchNote = document.getElementById('dispatch-note');
  if (dispatchNote instanceof HTMLInputElement || dispatchNote instanceof HTMLTextAreaElement) {
    return dispatchNote;
  }
  return null;
}

function setControlledOrNativeValue(
  el: HTMLInputElement | HTMLTextAreaElement,
  nextValue: string,
): void {
  const ui = useUiStore.getState();
  if (el.id === 'pin-note') {
    ui.setPinNoteDraft(nextValue);
  } else if (el.id === 'ta-brief') {
    ui.setTaBriefDraft(nextValue);
  } else if (el.id === 'mod-prompt') {
    ui.setModelingPromptDraft(nextValue);
  } else if (el.id === 'dispatch-note') {
    ui.setDispatchNote(nextValue);
  } else {
    const proto =
      el instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
    if (setter) {
      setter.call(el, nextValue);
    } else {
      el.value = nextValue;
    }
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }
}

export function insertTextIntoBestTarget(snippet: string): { mode: 'inserted' | 'copied'; targetId?: string } {
  const ui = useUiStore.getState();
  const isEn = ui.lang === 'en';
  const target = resolveInsertTarget();

  if (!target) {
    void desktopBridge.copyText(snippet);
    ui.showToast(isEn ? `Copied: ${snippet}` : `已复制术语：${snippet}`);
    return { mode: 'copied' };
  }

  let baseVal = target.value || '';
  if (target.id === 'pin-note') baseVal = ui.pinNoteDraft;
  else if (target.id === 'ta-brief') baseVal = ui.taBriefDraft;
  else if (target.id === 'mod-prompt') baseVal = ui.modelingPromptDraft;
  else if (target.id === 'dispatch-note') baseVal = ui.dispatchNote;

  const nextValue = appendCommaJoined(baseVal, snippet);
  setControlledOrNativeValue(target, nextValue);
  target.focus();
  ui.showToast(isEn ? `Inserted into input: ${snippet}` : `已插入到当前输入框：${snippet}`);
  return { mode: 'inserted', targetId: target.id || undefined };
}

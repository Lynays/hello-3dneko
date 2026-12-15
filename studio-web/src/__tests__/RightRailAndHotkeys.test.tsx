import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PinComposer } from '../components/center-stage/PinComposer';
import { LeftRail } from '../components/left-rail/LeftRail';
import { RightRail } from '../components/right-rail/RightRail';
import { GlossaryTab } from '../components/right-rail/GlossaryTab';
import { useStudioHotkeys } from '../hooks/useStudioHotkeys';
import { desktopBridge } from '../platform/desktopBridge';
import { useServerStore } from '../stores/serverStore';
import { useUiStore } from '../stores/uiStore';
import { configureTransport } from '../transport/apiBase';
import { StudioAPI } from '../transport/studioApi';
import { resetTrackedFocusedInput } from '../utils/glossaryInsert';
import { makeMockServerState } from './fixtures';

const MOCK_GLOSSARY = {
  total_catalog: 125,
  matched: 1,
  categories: [{ id: 'mat', index: 1, title_zh: '材质与着色', title_en: 'Materials' }],
  domains: ['3D管线', '生图'],
  presets: [
    {
      id: 'p_matte',
      title_zh: '去塑料感',
      title_en: 'De-Plastic',
      prompt_template: 'calibrated micro-roughness variation',
    },
  ],
  items: [
    {
      id: 'g1',
      term_en: 'Subsurface Scattering',
      term_zh: '次表面散射',
      domain: '3D管线',
      visual_cue: 'Skin wax-like glow',
      mechanism: 'Light penetrates skin',
      qa_hint: 'Check skin SSS radius',
      prompt_token: 'Subsurface Scattering',
    },
  ],
};

function FullShellForRailAndGlossary() {
  useStudioHotkeys();
  return (
    <div id="app-test-root">
      <LeftRail />
      <PinComposer />
      <RightRail />
    </div>
  );
}

describe('RightRail 4 tabs, Glossary insert priority, and global hotkeys', () => {
  beforeEach(() => {
    resetTrackedFocusedInput();
    useUiStore.getState().setLang('en');
    useUiStore.getState().setCenterMode('nodegraph');
    useUiStore.getState().setRightTab('dispatch');
    useUiStore.getState().setPinMode(false);
    useUiStore.getState().setPendingPin(null);
    useUiStore.getState().setPinNoteDraft('');
    useUiStore.getState().setTaBriefDraft('');
    useUiStore.getState().setModelingPromptDraft('');
    useUiStore.getState().setDispatchNote('');
    useUiStore.getState().setMonitorFilter('all');
    useServerStore.getState().setServerState(makeMockServerState({ onboarding_completed: true }));
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    configureTransport({ baseUrl: '', sessionAuth: '' });
    useServerStore.setState({ transportReady: false, serverState: null });
  });

  it('maintains direct-child DOM under .col-right and handles Dispatch, Gate, and Monitor actions', async () => {
    vi.spyOn(StudioAPI, 'searchGlossary').mockResolvedValue(MOCK_GLOSSARY);
    const dispatchSpy = vi.spyOn(StudioAPI, 'dispatchToAgent').mockResolvedValue({
      job: {
        id: 'j1',
        kind: 'dispatch',
        category: 'agent',
        provider: 'mcp_bridge',
        source: 'ui',
        external_id: '',
        status: 'queued',
        progress: { phase: 'queued' },
      },
      prompt: '',
      payload: {},
    });
    const baseState = makeMockServerState({
      lang: 'en',
      stages: {
        ...makeMockServerState().stages,
        s1: {
          ...makeMockServerState().stages.s1,
          gate_checks: [{ text: 'Check silhouette & manifold', ok: false }],
        },
      },
      circuit_breaker: { tripped: true, consecutive_failures: 3, max_consecutive_failures: 3 },
    });
    let currentState = baseState;
    const gateSpy = vi.spyOn(StudioAPI, 'updateGate').mockImplementation(async (payload) => {
      const nextStage = {
        ...currentState.stages.s1,
        ...(payload.decision === 'approve' ? { status: 'passed' as const, status_text: '已签收' } : {}),
        gate_checks:
          typeof payload.check_index === 'number'
            ? currentState.stages.s1.gate_checks.map((g, i) =>
                i === payload.check_index ? { ...g, ok: Boolean(payload.check_val) } : g,
              )
            : payload.decision === 'approve'
              ? currentState.stages.s1.gate_checks.map((g) => ({ ...g, ok: true }))
              : currentState.stages.s1.gate_checks,
      };
      currentState = makeMockServerState({
        ...currentState,
        stages: { ...currentState.stages, s1: nextStage },
      });
      return nextStage;
    });
    const holdSpy = vi.spyOn(StudioAPI, 'setMcpHold').mockResolvedValue({ mcp_dispatch_hold: true });
    const resetCbSpy = vi.spyOn(StudioAPI, 'resetCircuitBreaker').mockResolvedValue({});
    const getStateSpy = vi.spyOn(StudioAPI, 'getState').mockImplementation(async () => currentState);

    useServerStore.getState().setServerState(baseState);
    useUiStore.getState().clearToast();

    let container!: HTMLElement;
    await act(async () => {
      ({ container } = render(<FullShellForRailAndGlossary />));
    });

    const colRight = container.querySelector('aside.col-right')!;
    expect(Array.from(colRight.children).map((c) => c.id || c.className)).toEqual([
      'acetate-errata-strip',
      'tabs',
      'rpanel-dispatch',
      'rpanel-gate',
      'rpanel-stream',
      'rpanel-glossary',
    ]);

    fireEvent.change(container.querySelector('#dispatch-note')!, { target: { value: 'Check cuff seams' } });
    await act(async () => {
      fireEvent.click(container.querySelector('#btn-dispatch')!);
    });
    expect(dispatchSpy).toHaveBeenCalledWith(
      expect.objectContaining({ stage_id: 's1', instruction: 'Check cuff seams', mode: 'dry_run' }),
    );
    expect(useUiStore.getState().rightTab).toBe('stream');

    await act(async () => {
      fireEvent.click(container.querySelector('#btn-mcp-hold')!);
    });
    expect(holdSpy).toHaveBeenCalledWith(true);

    await act(async () => {
      fireEvent.click(container.querySelector('#btn-cb-reset')!);
    });
    expect(resetCbSpy).toHaveBeenCalled();

    fireEvent.click(container.querySelector('#t-tab-gate')!);
    useUiStore.getState().clearToast();
    const callsBeforeGate = getStateSpy.mock.calls.length;

    const gateCheckbox = container.querySelector('#gate-list input[type="checkbox"]') as HTMLInputElement;
    await act(async () => {
      fireEvent.click(gateCheckbox);
    });
    expect(gateSpy).toHaveBeenCalledWith({ stage_id: 's1', check_index: 0, check_val: true });
    expect(getStateSpy.mock.calls.length).toBe(callsBeforeGate + 1);
    expect(useUiStore.getState().lang).toBe('en');
    expect(useUiStore.getState().toastMessage).toBeNull();

    await act(async () => {
      fireEvent.click(container.querySelector('#btn-gate-approve')!);
    });
    expect(gateSpy).toHaveBeenCalledWith({ stage_id: 's1', decision: 'approve' });
    expect(getStateSpy.mock.calls.length).toBe(callsBeforeGate + 2);
    expect(useServerStore.getState().serverState?.stages.s1.status).toBe('passed');
    expect(useUiStore.getState().lang).toBe('en');
    expect(useUiStore.getState().toastMessage).toBeNull();
  });

  it('strictly obeys Glossary insert priority: PinComposer > taBrief > lastFocused > dispatchNote', async () => {
    vi.spyOn(StudioAPI, 'searchGlossary').mockResolvedValue(MOCK_GLOSSARY);

    let container!: HTMLElement;
    await act(async () => {
      ({ container } = render(<FullShellForRailAndGlossary />));
    });

    // Switch to Glossary tab
    fireEvent.click(container.querySelector('#t-tab-glossary')!);
    const insertBtn = () => container.querySelector('[data-gins="Subsurface Scattering"]')!;

    // 4. Fallback: dispatchNote when no PinComposer, no visible taBrief, and no lastFocused
    fireEvent.click(insertBtn());
    expect(useUiStore.getState().dispatchNote).toBe('Subsurface Scattering');

    // 3. lastFocused: focus #mod-prompt (visible when modeling card is shown) + ignore #glossary-search focus
    act(() => {
      useUiStore.getState().setBoundModelingImages(['/opt/views/front.png']);
    });
    const modPrompt = container.querySelector('#mod-prompt') as HTMLTextAreaElement;
    const glosSearch = container.querySelector('#glossary-search') as HTMLInputElement;
    fireEvent.focusIn(modPrompt);
    fireEvent.focusIn(glosSearch); // must NOT overwrite lastFocused!
    fireEvent.click(insertBtn());
    expect(useUiStore.getState().modelingPromptDraft).toBe('Subsurface Scattering');

    // 2. taBrief beats lastFocused when visible (#left-turnaround-card visible in turnaround2d)
    act(() => {
      useUiStore.getState().setCenterMode('turnaround2d');
    });
    fireEvent.click(insertBtn());
    expect(useUiStore.getState().taBriefDraft).toBe('Subsurface Scattering');

    // 1. PinComposer beats taBrief and everything else when open
    act(() => {
      useUiStore.getState().setPendingPin({ x: 42, y: 61, pose: 'front' });
    });
    fireEvent.click(insertBtn());
    expect(useUiStore.getState().pinNoteDraft).toBe('Subsurface Scattering');
  });

  it('wires K, P, and Escape hotkeys while ignoring text inputs', async () => {
    vi.spyOn(StudioAPI, 'searchGlossary').mockResolvedValue(MOCK_GLOSSARY);

    let container!: HTMLElement;
    await act(async () => {
      ({ container } = render(<FullShellForRailAndGlossary />));
    });

    // K/P inside input must be ignored
    const blInput = container.querySelector('#bl-input-path') as HTMLInputElement;
    blInput.focus();
    fireEvent.keyDown(blInput, { key: 'k' });
    expect(useUiStore.getState().rightTab).toBe('dispatch');

    blInput.blur();
    fireEvent.keyDown(window, { key: 'k' });
    expect(useUiStore.getState().rightTab).toBe('glossary');

    fireEvent.keyDown(window, { key: 'p' });
    expect(useUiStore.getState().pinMode).toBe(true);

    act(() => {
      useUiStore.getState().setPendingPin({ x: 10, y: 20, pose: 'front' });
    });
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(useUiStore.getState().pendingPin).toBeNull();
  });

  it('defers GlossaryTab initial fetch until transportReady is true (with default non-null backendInfo) and sends baseUrl + X-Studio-Token, and routes copy through desktopBridge', async () => {
    useServerStore.setState({ transportReady: false, serverState: null });
    expect(useServerStore.getState().backendInfo).toBeTruthy();

    const fetchMock = vi.fn(async () => {
      return new Response(JSON.stringify(MOCK_GLOSSARY), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);
    const copySpy = vi.spyOn(desktopBridge, 'copyText').mockResolvedValue(true);

    const { container } = render(<GlossaryTab />);
    expect(fetchMock).not.toHaveBeenCalled();

    await act(async () => {
      configureTransport({
        baseUrl: 'http://127.0.0.1:43210',
        sessionAuth: 'tok-desktop',
      });
      useServerStore.getState().setBackendInfo({
        isDesktop: true,
        baseUrl: 'http://127.0.0.1:43210',
        displayUrl: 'http://127.0.0.1:43210',
        mcpUrl: 'http://127.0.0.1:43210/mcp',
        sessionAuth: 'tok-desktop',
      });
    });

    expect(fetchMock).toHaveBeenCalledWith(
      'http://127.0.0.1:43210/api/glossary?limit=60',
      expect.objectContaining({
        headers: expect.objectContaining({ 'X-Studio-Token': 'tok-desktop' }),
      }),
    );

    const copyBtn = container.querySelector('[data-gcopy="Subsurface Scattering"]')!;
    await act(async () => {
      fireEvent.click(copyBtn);
    });
    expect(copySpy).toHaveBeenCalledWith('Subsurface Scattering');
  });
});

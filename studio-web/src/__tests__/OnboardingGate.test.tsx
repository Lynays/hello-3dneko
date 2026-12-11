import { act, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OnboardingGate } from '../components/onboarding/OnboardingGate';
import { desktopBridge } from '../platform/desktopBridge';
import { useServerStore } from '../stores/serverStore';
import { useUiStore } from '../stores/uiStore';
import { StudioAPI } from '../transport/studioApi';
import { makeMockServerState } from './fixtures';

describe('OnboardingGate component', () => {
  beforeEach(() => {
    useUiStore.getState().setLang('zh');
    useServerStore.getState().setBackendInfo({
      isDesktop: false,
      baseUrl: '',
      displayUrl: 'http://127.0.0.1:8765',
      mcpUrl: 'http://127.0.0.1:8765/mcp',
      sessionAuth: '',
    });
    useServerStore.getState().setServerState(
      makeMockServerState({
        onboarding_completed: false,
        onboarding_checks: { blender_ok: false, agent_ok: false, ready: false },
      }),
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('displays backend URLs, locks Enter until both checks pass, and calls completeOnboarding when ready', async () => {
    const completeSpy = vi
      .spyOn(StudioAPI, 'completeOnboarding')
      .mockResolvedValue(makeMockServerState({ onboarding_completed: true }));

    const { container } = render(<OnboardingGate />);
    expect(container.querySelector('#ob-agent-instructions')?.textContent).toContain('http://127.0.0.1:8765/mcp');
    const enterBtn = container.querySelector('#ob-btn-enter') as HTMLButtonElement;
    expect(enterBtn.disabled).toBe(true);

    // Unlock both checks
    act(() => {
      useServerStore.getState().setServerState(
        makeMockServerState({
          onboarding_completed: false,
          onboarding_checks: { blender_ok: true, agent_ok: true, ready: true },
          blender: {
            available: true,
            executable_label: 'blender.exe',
            version: '4.3.2',
            cycles_device: 'OPTIX',
            probed: true,
            last_probe_at: '2026-12-09T00:00:00Z',
          },
          last_handshake: {
            ok: true,
            agent_id: 'mcp_bridge',
            agent_name: 'MCP Agent Bridge',
            latency_ms: 12,
            reply: 'MCP Ready',
          },
        }),
      );
    });

    expect(enterBtn.disabled).toBe(false);
    await act(async () => {
      fireEvent.click(enterBtn);
    });
    expect(completeSpy).toHaveBeenCalledTimes(1);
  });

  it('renders desktop Blender browse & download controls and invokes setBlenderPath', async () => {
    vi.spyOn(desktopBridge, 'isDesktop').mockReturnValue(true);
    const pickSpy = vi.spyOn(desktopBridge, 'pickFile').mockResolvedValue('/opt/blender/blender');
    const openUrlSpy = vi.spyOn(desktopBridge, 'openExternalUrl').mockResolvedValue(true);
    const setPathSpy = vi.spyOn(StudioAPI, 'setBlenderPath').mockResolvedValue({
      ok: true,
      blender: {
        available: true,
        executable_label: 'blender',
        version: '4.3.2',
        cycles_device: 'OPTIX',
        probed: true,
        last_probe_at: '2026-12-09T00:00:00Z',
      },
      state: makeMockServerState({
        onboarding_completed: false,
        onboarding_checks: { blender_ok: true, agent_ok: false, ready: false },
      }),
    });

    const { container } = render(<OnboardingGate />);
    const browseBtn = container.querySelector('#ob-btn-browse-blender')!;
    const downloadBtn = container.querySelector('#ob-btn-download-blender')!;

    await act(async () => {
      fireEvent.click(browseBtn);
    });
    expect(pickSpy).toHaveBeenCalled();
    expect(setPathSpy).toHaveBeenCalledWith('/opt/blender/blender');

    fireEvent.click(downloadBtn);
    expect(openUrlSpy).toHaveBeenCalledWith('https://www.blender.org/download/');
  });

  it('fetches full state after selecting an agent on onboarding and preserves English UI without error toast', async () => {
    const enState = makeMockServerState({
      lang: 'en',
      onboarding_completed: false,
      active_agent: 'mcp_bridge',
    });
    const nextEnState = makeMockServerState({
      lang: 'en',
      onboarding_completed: false,
      active_agent: 'codex_cli',
    });
    useServerStore.getState().setServerState(enState);
    useUiStore.getState().clearToast();
    expect(useUiStore.getState().lang).toBe('en');

    const codexAgent = enState.agents.find((a) => a.id === 'codex_cli')!;
    const selectAgentSpy = vi.spyOn(StudioAPI, 'selectAgent').mockResolvedValue(codexAgent);
    const getStateSpy = vi.spyOn(StudioAPI, 'getState').mockResolvedValue(nextEnState);

    const { container } = render(<OnboardingGate />);
    const selectEl = container.querySelector('#ob-agent-select') as HTMLSelectElement;
    await act(async () => {
      fireEvent.change(selectEl, { target: { value: 'codex_cli' } });
    });

    expect(selectAgentSpy).toHaveBeenCalledWith('codex_cli');
    expect(getStateSpy).toHaveBeenCalledTimes(1);
    expect(useServerStore.getState().serverState?.active_agent).toBe('codex_cli');
    expect(useUiStore.getState().lang).toBe('en');
    expect(useUiStore.getState().toastMessage).toBeNull();
  });
});

import { act, fireEvent, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { desktopBridge } from '../platform/desktopBridge';
import { useServerStore } from '../stores/serverStore';
import { useSplashStore } from '../stores/splashStore';
import { useUiStore } from '../stores/uiStore';
import { configureTransport } from '../transport/apiBase';
import { StudioAPI } from '../transport/studioApi';
import { makeMockServerState } from './fixtures';

describe('BootDiagnosticOverlay startup failure and recovery (§7.2(5))', () => {
  beforeEach(() => {
    class MockEventSource {
      static CLOSED = 2;
      readyState = 0;
      addEventListener() {}
      removeEventListener() {}
      close() {}
    }
    vi.stubGlobal('EventSource', MockEventSource);
    useSplashStore.getState().reset();
    useUiStore.getState().setLang('en');
    useServerStore.setState({
      serverState: null,
      bootError: null,
      transportReady: false,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    configureTransport({ baseUrl: '', sessionAuth: '' });
  });

  it('displays structured diagnostic summary + stderr tail, copies logs via desktopBridge, and recovers on retry', async () => {
    const diagText =
      'Studio Python backend did not emit HELLO_3DNEKO_READY within 15s\n\n[stderr tail]\nTraceback line 1\nModuleNotFoundError: PIL';
    vi.spyOn(desktopBridge, 'initBackend').mockRejectedValueOnce(new Error(diagText));
    const retrySpy = vi.spyOn(desktopBridge, 'retryBackendStart').mockResolvedValueOnce({
      isDesktop: true,
      baseUrl: 'http://127.0.0.1:44123',
      displayUrl: 'http://127.0.0.1:44123',
      mcpUrl: 'http://127.0.0.1:44123/mcp',
      sessionAuth: 'desktop-ok',
      workspaceDir: '/opt/ws',
    });
    const copySpy = vi.spyOn(desktopBridge, 'copyText').mockResolvedValue(true);
    const mockState = makeMockServerState({ onboarding_completed: false });
    vi.spyOn(StudioAPI, 'getState').mockResolvedValue(mockState);
    vi.spyOn(StudioAPI, 'searchGlossary').mockResolvedValue({
      total_catalog: 125,
      matched: 0,
      categories: [],
      domains: [],
      presets: [],
      items: [],
    });

    const { container } = render(<App />);

    await waitFor(() => {
      expect(container.querySelector('#boot-diagnostic-panel')).not.toBeNull();
    });
    expect(container.querySelector('#boot-diag-summary')?.textContent).toContain('HELLO_3DNEKO_READY');
    expect(container.querySelector('#boot-diag-stderr')?.textContent).toContain('ModuleNotFoundError: PIL');

    await act(async () => {
      fireEvent.click(container.querySelector('#btn-boot-diag-copy')!);
    });
    expect(copySpy).toHaveBeenCalledWith(diagText);

    await act(async () => {
      fireEvent.click(container.querySelector('#btn-boot-diag-retry')!);
    });
    expect(retrySpy).toHaveBeenCalledTimes(1);

    await waitFor(() => {
      expect(container.querySelector('#boot-diagnostic-panel')).toBeNull();
    });
    expect(useServerStore.getState().serverState).not.toBeNull();
  });
});

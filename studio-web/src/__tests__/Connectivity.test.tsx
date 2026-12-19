import { act, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ModelingCard } from '../components/left-rail/ModelingCard';
import { useServerStore } from '../stores/serverStore';
import { useUiStore } from '../stores/uiStore';
import { StudioAPI } from '../transport/studioApi';
import { makeMockServerState } from './fixtures';

describe('Modeling connection checks', () => {
  beforeEach(() => {
    useServerStore.getState().setServerState(makeMockServerState());
    useUiStore.getState().setLang('zh');
    useUiStore.getState().setModelConfigModalOpen(true);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    act(() => useUiStore.getState().setModelConfigModalOpen(false));
  });

  it('saves edits before verifying, never submits jobs and shows a rejected key', async () => {
    const submit = vi.spyOn(StudioAPI, 'startModelingJob');
    const save = vi.spyOn(StudioAPI, 'saveCredentials').mockResolvedValue({
      provider: 'hunyuan3d', cleared: false, credentials: {}, providers: [],
    });
    const verify = vi.spyOn(StudioAPI, 'verifyModeling').mockResolvedValue({
      ok: false, verified: false, status: 'auth_error', message: '签名无效', latency_ms: 6,
    });
    const { container } = render(<ModelingCard />);
    const key = container.querySelector('#van-config-modal input[type=password]')!;
    fireEvent.change(key, { target: { value: 'dummy' } });
    await act(async () => { fireEvent.click(container.querySelector('#btn-van-test')!); });
    expect(save.mock.invocationCallOrder[0]).toBeLessThan(verify.mock.invocationCallOrder[0]);
    expect(verify).toHaveBeenCalledWith('hunyuan3d');
    expect(submit).not.toHaveBeenCalled();
    expect(container.querySelector('.st-van-status.is-err')).toHaveTextContent('签名无效');
    fireEvent.change(key, { target: { value: 'edited' } });
    expect(container.querySelector('.st-van-status')).not.toHaveClass('is-err');
  });

  it('does not show an old BYOK success after switching to MCP', async () => {
    let resolve!: (v: Awaited<ReturnType<typeof StudioAPI.verifyModeling>>) => void;
    vi.spyOn(StudioAPI, 'verifyModeling').mockReturnValue(new Promise(r => { resolve = r; }));
    const { container } = render(<ModelingCard />);
    fireEvent.click(container.querySelector('#btn-van-test')!);
    fireEvent.click(container.querySelector('#btn-van-tab-mcp')!);
    await act(async () => { resolve({ ok: true, verified: true, status: 'ok', message: 'old', latency_ms: 3 }); });
    expect(container.querySelector('.st-van-status')).not.toHaveClass('is-ok');
  });

  it('reports a configured stdio target as unverified and posts HTTP targets separately', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({
      status: 'warn', ok: false, studio_port_ok: true, external_host_connected: true,
      target: { verified: false, status: 'configured_stdio' }, reply: '仅配置', latency_ms: 5,
    }) });
    vi.stubGlobal('fetch', fetchMock);
    const { container } = render(<ModelingCard />);
    fireEvent.click(container.querySelector('#btn-van-tab-mcp')!);
    const test = container.querySelector('#btn-van-test')!;
    await act(async () => { fireEvent.click(test); });
    expect(fetchMock.mock.calls[0][0]).toContain('/api/mcp/verify');
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ server_name: 'hyper3d' });
    expect(container.querySelector('.st-van-status.is-warn')).toHaveTextContent('仅配置');
    const url = 'http://127.0.0.1:9000/mcp';
    fireEvent.change(container.querySelector('#van-mcp-server')!, { target: { value: url } });
    await act(async () => { fireEvent.click(test); });
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ server_url: url });
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { configureTransport, resetTransport } from '../transport/apiBase';
import { StudioAPI } from '../transport/studioApi';
import { resolveApiUrl, resolveMediaUrl, resolveSseUrl } from '../transport/urlResolver';

describe('transport layer (browser vs desktop auth & urlResolver)', () => {
  beforeEach(() => {
    resetTransport();
  });

  afterEach(() => {
    resetTransport();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('uses same-origin without auth headers or query params in browser mode', async () => {
    expect(resolveApiUrl('/api/state')).toBe('/api/state');
    expect(resolveSseUrl()).toBe('/api/events');
    expect(resolveMediaUrl('/api/renders/r1/front.png')).toBe('/api/renders/r1/front.png');
    expect(resolveMediaUrl('/api/workspace/media/modeling/m1/mesh.png')).toBe(
      '/api/workspace/media/modeling/m1/mesh.png',
    );

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ ok: true, status: 'ok', service: 'hello-3dneko-studio', version: '0.2.1' }),
    });
    vi.stubGlobal('fetch', fetchMock);

    await StudioAPI.getHealth();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/health');
    expect((init.headers as Record<string, string>)['X-Studio-Token']).toBeUndefined();
  });

  it('injects baseUrl, X-Studio-Token header, and ?token= strictly on SSE and media endpoints in desktop mode', async () => {
    configureTransport({
      baseUrl: 'http://127.0.0.1:8765/',
      sessionAuth: 'secret-desktop-key',
    });

    expect(resolveApiUrl('/api/state')).toBe('http://127.0.0.1:8765/api/state');
    expect(resolveSseUrl()).toBe('http://127.0.0.1:8765/api/events?token=secret-desktop-key');
    expect(resolveMediaUrl('/api/renders/r1/front.png')).toBe(
      'http://127.0.0.1:8765/api/renders/r1/front.png?token=secret-desktop-key',
    );
    expect(resolveMediaUrl('/api/workspace/media/turnarounds/t1/front.png')).toBe(
      'http://127.0.0.1:8765/api/workspace/media/turnarounds/t1/front.png?token=secret-desktop-key',
    );
    expect(resolveMediaUrl('data:image/png;base64,abc')).toBe('data:image/png;base64,abc');
    expect(resolveMediaUrl('/fonts/orbitron-600.woff2')).toBe('http://127.0.0.1:8765/fonts/orbitron-600.woff2');

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ ok: true }),
    });
    vi.stubGlobal('fetch', fetchMock);

    await StudioAPI.setBlenderPath('/opt/blender/blender');
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('http://127.0.0.1:8765/api/blender/set-path');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>)['X-Studio-Token']).toBe('secret-desktop-key');
  });
});

import { afterEach, describe, expect, it, vi } from 'vitest';

describe('desktopBridge onFileDrop native Tauri event subscription', () => {
  afterEach(() => {
    delete (window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it('subscribes via @tauri-apps/api/event listen, delivers dropped paths, and cleans up safely', async () => {
    const unlistenSpy = vi.fn().mockResolvedValue(undefined);
    const handlers: Array<(ev: { payload: string[] }) => void> = [];
    const listenSpy = vi.fn(async (_event: string, handler: (ev: { payload: string[] }) => void) => {
      handlers.push(handler);
      return unlistenSpy;
    });

    vi.doMock('@tauri-apps/api/event', () => ({
      listen: listenSpy,
    }));

    (window as unknown as { __TAURI_INTERNALS__: { invoke: () => Promise<void> } }).__TAURI_INTERNALS__ = {
      invoke: vi.fn().mockResolvedValue(undefined),
    };

    const { desktopBridge } = await import('../platform/desktopBridge');
    const received: string[][] = [];
    const unsub = desktopBridge.onFileDrop((paths) => received.push(paths));

    expect(listenSpy).toHaveBeenCalledWith('hello-3dneko:file-drop', expect.any(Function));
    await Promise.resolve();
    await Promise.resolve();

    handlers[0]?.({ payload: ['/tmp/char.glb'] });
    expect(received).toEqual([['/tmp/char.glb']]);

    unsub();
    expect(unlistenSpy).toHaveBeenCalledTimes(1);
  });

  it('unregisters cleanly if unsubscribed before listen() resolves (async race guard)', async () => {
    const lateUnlisten = vi.fn().mockResolvedValue(undefined);
    let resolveListen!: (fn: () => Promise<void>) => void;
    const listenPromise = new Promise<() => Promise<void>>((resolve) => {
      resolveListen = resolve;
    });
    const listenSpy = vi.fn(() => listenPromise);

    vi.doMock('@tauri-apps/api/event', () => ({
      listen: listenSpy,
    }));

    (window as unknown as { __TAURI_INTERNALS__: { invoke: () => Promise<void> } }).__TAURI_INTERNALS__ = {
      invoke: vi.fn().mockResolvedValue(undefined),
    };

    const { desktopBridge } = await import('../platform/desktopBridge');
    const cb = vi.fn();
    const unsub = desktopBridge.onFileDrop(cb);

    // Unsubscribe immediately before listen resolves
    unsub();
    resolveListen(lateUnlisten);
    await Promise.resolve();
    await Promise.resolve();

    expect(lateUnlisten).toHaveBeenCalledTimes(1);
    expect(cb).not.toHaveBeenCalled();
  });
});

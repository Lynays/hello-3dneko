import { StrictMode } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { splashAudioEngine } from '../audio/splashAudioEngine';
import { SplashSoundPopover } from '../components/splash/SplashSoundPopover';
import { SplashStage } from '../components/splash/SplashStage';
import { desktopBridge } from '../platform/desktopBridge';
import { SPLASH_SESSION_KEY, useSplashStore } from '../stores/splashStore';
import { useUiStore } from '../stores/uiStore';
import { StudioAPI } from '../transport/studioApi';

describe('SplashStage, SplashSoundPopover, and StrictMode App lifecycle', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    sessionStorage.clear();
    localStorage.clear();
    act(() => {
      useSplashStore.getState().reset();
    });
    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: false }));
  });

  afterEach(() => {
    act(() => {
      useSplashStore.getState().reset();
    });
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('renders 5-act splash DOM structure without extra wrappers and skips on click', () => {
    const { container } = render(
      <>
        <SplashStage />
        <SplashSoundPopover />
      </>,
    );

    act(() => {
      useSplashStore.getState().play(true);
    });
    const overlay = container.querySelector('#splash-screen');
    expect(overlay).not.toHaveClass('hidden');
    // Direct children of #splash-screen: backdrop, aura, center, skip-text (no extra wrapper div)
    expect(Array.from(overlay!.children).map((el) => el.id || el.className)).toEqual([
      'splash-backdrop',
      'splash-aura',
      'splash-center',
      'splash-skip-text',
    ]);
    expect(container.querySelector('#splash-word-hello')).toHaveTextContent('Hello');
    expect(container.querySelector('#splash-word-neko')).toHaveTextContent('Neko');

    fireEvent.click(overlay!);
    expect(overlay).toHaveClass('is-exiting', 'is-quick-skip');
    expect(screen.getByRole('dialog', { name: 'Hello Neko' })).toBeInTheDocument();
  });

  it('switches sound modes and triggers replay from SplashSoundPopover', () => {
    vi.spyOn(splashAudioEngine, 'playSplashSound').mockImplementation(() => {});
    vi.spyOn(splashAudioEngine, 'unlockAudio').mockImplementation(() => {});

    const { container } = render(
      <>
        <SplashStage />
        <SplashSoundPopover />
      </>,
    );

    act(() => {
      useSplashStore.getState().setSoundPopoverOpen(true);
    });

    const pop = container.querySelector('#splash-sound-popover');
    expect(pop).not.toHaveClass('hidden');

    const kittenBtn = container.querySelector('#splash-snd-opt-kitten')!;
    fireEvent.click(kittenBtn);
    expect(kittenBtn).toHaveClass('is-active');

    const replayBtn = container.querySelector('#btn-splash-snd-replay')!;
    fireEvent.click(replayBtn);
    expect(pop).toHaveClass('hidden');
    expect(container.querySelector('#splash-screen')).not.toHaveClass('hidden');
  });

  it('plays full 5-act splash once under React <StrictMode> and cleans up timers on unmount', async () => {
    const playSoundSpy = vi.spyOn(splashAudioEngine, 'playSplashSound').mockImplementation(() => {});
    vi.spyOn(StudioAPI, 'getState').mockResolvedValue({
      workflow_preset: 'classic_3',
      active_stage: 's1',
      active_agent: 'mcp_bridge',
      active_models: {},
      active_efforts: {},
      lang: 'zh',
      onboarding_completed: false,
      onboarding_checks: { blender_ok: false, agent_ok: false, ready: false },
      blender: {
        available: false,
        executable_label: 'not configured',
        version: 'missing',
        cycles_device: 'NONE',
        probed: false,
        last_probe_at: null,
      },
      agents: [],
      stages: {},
      turnaround_presets: {},
      modeling_providers: [],
      credentials_summary: {},
      skill_nodes: [],
      logs: [],
      mcp_queue_len: 0,
      mcp_dispatch_hold: false,
      mcp_activity: [],
      graph_layout: {
        nodes: {},
        custom_nodes: [],
        node_ports: {},
        edges: [],
        edges_customized: false,
        custom_edges: [],
      },
      circuit_breaker: { tripped: false, consecutive_failures: 0 },
      last_handshake: null,
      active_jobs: [],
    });
    vi.stubGlobal(
      'EventSource',
      vi.fn(() => ({
        addEventListener: vi.fn(),
        close: vi.fn(),
        onopen: null,
        onerror: null,
      })),
    );

    const { container, unmount } = render(
      <StrictMode>
        <App />
      </StrictMode>,
    );

    // Flush async boot microtasks
    await act(async () => {
      await Promise.resolve();
    });

    const overlay = container.querySelector('#splash-screen');
    const onboarding = container.querySelector('#onboarding-view');
    expect(overlay).not.toHaveClass('hidden');
    expect(onboarding).toHaveClass('splash-underlay-pre');
    expect(useSplashStore.getState().phase).toBe('act1_dark');

    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(useSplashStore.getState().phase).toBe('act2_horizon');

    act(() => {
      vi.advanceTimersByTime(1400);
    });
    expect(useSplashStore.getState().phase).toBe('act3_word_rise');

    act(() => {
      vi.advanceTimersByTime(1880);
    });
    expect(useSplashStore.getState().phase).toBe('act4_bloom_sound');
    expect(playSoundSpy).toHaveBeenCalledTimes(1);

    act(() => {
      vi.advanceTimersByTime(2600);
    });
    expect(useSplashStore.getState().phase).toBe('act5_exit');
    expect(onboarding).toHaveClass('splash-underlay-reveal');
    expect(sessionStorage.getItem(SPLASH_SESSION_KEY)).toBe('1');

    act(() => {
      vi.advanceTimersByTime(2480);
    });
    expect(useSplashStore.getState().phase).toBe('hidden');
    expect(container.querySelector('#splash-screen')).toHaveClass('hidden');
    expect(onboarding).not.toHaveClass('splash-underlay-pre');
    expect(onboarding).not.toHaveClass('splash-underlay-reveal');

    // Unmount leaves zero leaked timers
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('does not fall through to browser file input on desktop cancel and surfaces desktop audio picker errors', async () => {
    vi.spyOn(splashAudioEngine, 'unlockAudio').mockImplementation(() => {});
    vi.spyOn(desktopBridge, 'isDesktop').mockReturnValue(true);
    const pickAudioSpy = vi
      .spyOn(desktopBridge, 'pickAudioFile')
      .mockResolvedValueOnce(null)
      .mockRejectedValueOnce(new Error('Audio file exceeds 2 MB limit'));
    const showToastSpy = vi.spyOn(useUiStore.getState(), 'showToast');

    const { container } = render(<SplashSoundPopover />);
    act(() => {
      useSplashStore.getState().setSoundPopoverOpen(true);
    });

    const inputEl = container.querySelector('#splash-snd-file') as HTMLInputElement;
    const inputClickSpy = vi.spyOn(inputEl, 'click').mockImplementation(() => {});
    const uploadBtn = container.querySelector('#btn-splash-snd-upload')!;

    // 1. Desktop cancel -> null -> must NOT trigger browser <input>
    await act(async () => {
      fireEvent.click(uploadBtn);
    });
    expect(pickAudioSpy).toHaveBeenCalledTimes(1);
    expect(inputClickSpy).not.toHaveBeenCalled();

    // 2. Desktop error (>2 MB) -> showToast(..., true) and must NOT trigger browser <input>
    await act(async () => {
      fireEvent.click(uploadBtn);
    });
    expect(pickAudioSpy).toHaveBeenCalledTimes(2);
    expect(inputClickSpy).not.toHaveBeenCalled();
    expect(showToastSpy).toHaveBeenCalledWith('Audio file exceeds 2 MB limit', true);
    expect(container.querySelector('#splash-snd-status')?.textContent).toContain('Audio file exceeds 2 MB limit');
  });
});

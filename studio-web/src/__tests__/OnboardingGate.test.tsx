import { act, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { splashAudioEngine } from '../audio/splashAudioEngine';
import { OnboardingGate } from '../components/onboarding/OnboardingGate';
import { desktopBridge } from '../platform/desktopBridge';
import { useServerStore } from '../stores/serverStore';
import { useUiStore } from '../stores/uiStore';
import { StudioAPI } from '../transport/studioApi';
import { makeMockServerState } from './fixtures';

describe('OnboardingGate component', () => {
  const tick = (ms: number) => act(() => vi.advanceTimersByTime(ms));
  beforeEach(() => {
    vi.useFakeTimers();
    useUiStore.getState().setOnboardingDoor('idle');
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
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('cues the cap at contact using the native transform start and skips a cancelled stroke', () => {
    class Stroke {
      transitionProperty = 'transform';
      effect = { getComputedTiming: () => ({ duration: 1180, delay: 0 }) };
      currentTime = 860;
      playState = 'running';
    }
    vi.stubGlobal('CSSTransition', Stroke);
    const sound = vi.spyOn(splashAudioEngine, 'playKeySound').mockImplementation(() => {});
    const { container } = render(<OnboardingGate />);
    const label = container.querySelector('#ob-chk1-badge > span')!;
    const stroke = new Stroke();
    Object.defineProperty(label, 'getAnimations', { value: () => [stroke] });
    const start = () => fireEvent(label, Object.assign(
      new Event('transitionstart', { bubbles: true }), { propertyName: 'transform' },
    ));
    start();
    tick(20);
    expect(sound).toHaveBeenCalledWith('sink', 84);
    start();
    stroke.playState = 'idle';
    tick(20);
    expect(sound).toHaveBeenCalledOnce();
  });

  it('keeps the effort slider silent across detents', () => {
    const key = vi.spyOn(splashAudioEngine, 'playKeySound');
    const lift = vi.spyOn(splashAudioEngine, 'playButtonLift');
    const { container } = render(<OnboardingGate />);
    const thumb = container.querySelector('.ob-effort-thumb')!;
    const animations = vi.fn(() => []);
    Object.defineProperty(thumb, 'getAnimations', { value: animations });
    for (const propertyName of ['left', 'transform', 'left']) {
      fireEvent(thumb, Object.assign(new Event('transitionstart', { bubbles: true }), { propertyName }));
    }
    tick(100);
    expect(animations).not.toHaveBeenCalled();
    expect(key).not.toHaveBeenCalled();
    expect(lift).not.toHaveBeenCalled();
  });

  it('reveals one caption per click without skipping checks or opening the doors', () => {
    const complete = vi.spyOn(StudioAPI, 'completeOnboarding');
    const { container } = render(<OnboardingGate />);
    const gate = container.querySelector('#onboarding-view')!;
    tick(600);
    tick(2400);
    fireEvent.click(container.querySelector('.ob-path summary')!);
    expect(gate).toHaveAttribute('data-scene', 'left-guide');
    fireEvent.click(container.querySelector('.ob-caption .ob-glyph')!);
    expect(gate).toHaveAttribute('data-scene', 'left-cue');
    fireEvent.click(gate);
    tick(15000);
    expect(gate).toHaveAttribute('data-scene', 'left-cue');

    const pass = (ready: boolean) => act(() => useServerStore.getState().setServerState(
      makeMockServerState({
        onboarding_completed: false,
        onboarding_checks: { blender_ok: true, agent_ok: ready, ready },
      }),
    ));
    pass(false);
    tick(1500);
    tick(2400);
    fireEvent.click(container.querySelector('.ob-effort-thumb')!);
    expect(gate).toHaveAttribute('data-scene', 'right-guide');
    fireEvent.click(gate);
    tick(15000);
    expect(gate).toHaveAttribute('data-scene', 'right-cue');
    expect(container.querySelector('#ob-btn-enter')).toBeNull();

    pass(true);
    tick(1500);
    tick(2500);
    fireEvent.click(container.querySelector('.ob-skip')!);
    expect(gate).toHaveAttribute('data-welcome-skipped', 'true');
    expect(container.querySelector('.ob-skip')).toBeNull();
    expect(container.querySelector('#ob-btn-enter')).toBeEnabled();
    expect(complete).not.toHaveBeenCalled();
    expect(useUiStore.getState().onboardingDoor).toBe('idle');
  });

  it('accepts an early probe, plays both guides, then waits for the doors after server confirmation', async () => {
    const passed = makeMockServerState({
      onboarding_completed: false,
      onboarding_checks: { blender_ok: true, agent_ok: true, ready: true },
    });
    const probe = vi.spyOn(StudioAPI, 'probeBlender').mockResolvedValue(passed.blender);
    vi.spyOn(StudioAPI, 'getState').mockResolvedValue(passed);
    const stop = vi.spyOn(splashAudioEngine, 'stopMechanics');
    const water = vi.spyOn(splashAudioEngine, 'playButtonLift').mockResolvedValue();
    const animate = (button: Element, animationName = 'ob-rebound') =>
      fireEvent(button, Object.assign(new Event('animationstart', { bubbles: true }), { animationName }));
    const complete = vi.spyOn(StudioAPI, 'completeOnboarding')
      .mockResolvedValue({ ...passed, onboarding_completed: true });

    const { container } = render(<OnboardingGate />);
    const gate = container.querySelector('#onboarding-view')!;
    const enter = () => container.querySelector('#ob-btn-enter');
    expect(gate).toHaveAttribute('data-scene', 'blank');
    expect(container.querySelector('#ob-agent-instructions')).toBeNull();
    expect(container.querySelector('#ob-card-agent')).toHaveAttribute('inert');
    tick(600);
    tick(2400);
    expect(gate).toHaveAttribute('data-scene', 'left-guide');
    await act(async () => { fireEvent.click(container.querySelector('#ob-btn-probe')!); });
    expect(probe).toHaveBeenCalledOnce();
    expect(enter()).toBeNull();
    tick(15000);
    expect(gate).toHaveAttribute('data-scene', 'left-cue');
    const probeButton = container.querySelector('#ob-btn-probe')!;
    animate(probeButton, 'ob-button-wave');
    expect(water).not.toHaveBeenCalled();
    animate(probeButton);
    expect(water).toHaveBeenCalledOnce();
    tick(1500);
    tick(2400);
    expect(gate).toHaveAttribute('data-scene', 'right-guide');
    tick(15000);
    animate(container.querySelector('#ob-btn-hello')!);
    expect(water).toHaveBeenCalledTimes(2);
    tick(1500);
    expect(gate).toHaveAttribute('data-scene', 'settle');
    expect(container.querySelector('#ob-card-agent')).toHaveAttribute('data-visible', 'true');
    expect(enter()).toBeNull();
    tick(2500);
    expect(enter()).toHaveAccessibleDescription('现在，欢迎来到 Hello Neko');
    animate(enter()!);
    expect(water).toHaveBeenCalledTimes(3);
    await act(async () => { fireEvent.click(enter()!); });
    expect(complete).toHaveBeenCalledOnce();
    expect(gate).toHaveAttribute('data-opening', 'true');
    expect(gate).toHaveStyle({ '--ob-pre-open': '2923ms', '--ob-impact': '5773ms', '--ob-pull': '3640ms' });
    animate(enter()!);
    expect(water).toHaveBeenCalledTimes(3);
    expect(stop).toHaveBeenCalledOnce();
    tick(6562);
    expect(water).toHaveBeenCalledTimes(3);
    expect(useUiStore.getState().onboardingDoor).toBe('opening');
    tick(1);
    expect(useUiStore.getState().onboardingDoor).toBe('idle');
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

  it('clears the dropdown hover when leaving and keeps keyboard navigation independent', () => {
    const { container } = render(<OnboardingGate />);
    const trigger = container.querySelector('#ob-agent-select')!;
    fireEvent.click(trigger);
    const selected = container.querySelector('[role="option"][aria-selected="true"]')!;
    const other = container.querySelector('[role="option"][aria-selected="false"]')!;
    fireEvent.mouseEnter(other);
    expect(other).toHaveAttribute('data-cursor', 'true');
    fireEvent.mouseLeave(other);
    expect(other).toHaveAttribute('data-cursor', 'false');
    expect(trigger).toHaveAttribute('aria-activedescendant', selected.id);
    fireEvent.keyDown(trigger, { key: other.id === 'ob-option-0' ? 'Home' : 'End' });
    expect(trigger).toHaveAttribute('aria-activedescendant', other.id);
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
    const selectEl = container.querySelector('#ob-agent-select')!;
    fireEvent.click(selectEl);
    fireEvent.keyDown(selectEl, { key: 'Escape' });
    expect(selectEl).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(selectEl);
    fireEvent.keyDown(selectEl, { key: 'End' });
    await act(async () => {
      fireEvent.keyDown(selectEl, { key: 'Enter' });
    });

    expect(selectAgentSpy).toHaveBeenCalledWith('codex_cli');
    expect(getStateSpy).toHaveBeenCalledTimes(1);
    expect(useServerStore.getState().serverState?.active_agent).toBe('codex_cli');
    expect(useUiStore.getState().lang).toBe('en');
    expect(useUiStore.getState().toastMessage).toBeNull();
  });
});

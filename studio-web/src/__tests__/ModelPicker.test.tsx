import { act, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ModelPicker } from '../components/shared/ModelPicker';
import { useServerStore } from '../stores/serverStore';
import { useUiStore } from '../stores/uiStore';
import { StudioAPI } from '../transport/studioApi';
import { makeMockServerState } from './fixtures';

describe('ModelPicker component', () => {
  beforeEach(() => {
    useUiStore.getState().setLang('zh');
    useServerStore.getState().setServerState(makeMockServerState());
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each(['default', 'onboarding'] as const)('isolates %s slider dragging from SSE updates until release', async (variant) => {
    const baseState = makeMockServerState();
    const agent = baseState.agents[0];
    const setPrefSpy = vi.spyOn(StudioAPI, 'setPreferences').mockResolvedValue(baseState);

    const { container, rerender } = render(
      <ModelPicker variant={variant} agent={agent} activeModel="gpt-6.2-astra" activeEffort="" />,
    );

    const panel = container.querySelector('.prism-panel') as HTMLElement;
    expect(panel.style.getPropertyValue('--prism-rgb')).toBe('90, 148, 248');

    const slider = container.querySelector('.effort-slider') as HTMLInputElement;
    expect(slider.value).toBe('0');

    // Start dragging slider to index 3 (高思考)
    fireEvent.pointerDown(slider);
    fireEvent.change(slider, { target: { value: '3' } });
    expect(slider.value).toBe('3');
    expect(container.querySelector('.effort-val-badge')).toHaveTextContent('高思考');
    expect(setPrefSpy).not.toHaveBeenCalled();

    // Incoming SSE prop update while still dragging must NOT clobber local draggingIdx
    rerender(<ModelPicker variant={variant} agent={agent} activeModel="gpt-6.2-astra" activeEffort="low" />);
    expect(slider.value).toBe('3');
    expect(container.querySelector('.effort-val-badge')).toHaveTextContent('高思考');

    // Releasing pointer commits preference once
    await act(async () => {
      fireEvent.pointerUp(slider);
      expect(slider.value).toBe('3');
    });
    expect(setPrefSpy).toHaveBeenCalledTimes(1);
    expect(setPrefSpy).toHaveBeenCalledWith({ agent_id: 'mcp_bridge', effort: 'high' });
  });

  it('keeps the latest onboarding detent while overlapping saves finish', async () => {
    const state = makeMockServerState();
    let release!: (result: typeof state) => void;
    let fail!: (error: Error) => void;
    vi.spyOn(StudioAPI, 'setPreferences')
      .mockReturnValueOnce(new Promise(resolve => { release = resolve; }))
      .mockReturnValueOnce(new Promise((_, reject) => { fail = reject; }));
    const { container } = render(
      <ModelPicker variant="onboarding" agent={state.agents[0]} activeModel="" activeEffort="low" />,
    );
    const thumb = container.querySelector('.ob-effort') as HTMLElement;
    fireEvent.click(container.querySelector('[data-pe="high"]')!);
    expect(thumb.style.getPropertyValue('--effort-ratio')).toBe('0.75');
    fireEvent.click(container.querySelector('[data-pe="medium"]')!);
    expect(thumb.style.getPropertyValue('--effort-ratio')).toBe('0.5');
    await act(async () => release(state));
    expect(thumb.style.getPropertyValue('--effort-ratio')).toBe('0.5');
    await act(async () => fail(new Error('offline')));
    expect(thumb.style.getPropertyValue('--effort-ratio')).toBe('0.25');
    useUiStore.getState().clearToast();
  });

  it('selects model chip and submits custom model input', async () => {
    const baseState = makeMockServerState();
    const agent = baseState.agents[0];
    const setPrefSpy = vi.spyOn(StudioAPI, 'setPreferences').mockResolvedValue(baseState);

    const { container } = render(
      <ModelPicker agent={agent} activeModel="" activeEffort="" />,
    );

    const chip = container.querySelector('[data-pm="claude-4.5-sonnet"]')!;
    await act(async () => {
      fireEvent.click(chip);
    });
    expect(setPrefSpy).toHaveBeenCalledWith({ agent_id: 'mcp_bridge', model: 'claude-4.5-sonnet' });

    const customInput = container.querySelector('.prism-custom-input') as HTMLInputElement;
    fireEvent.change(customInput, { target: { value: 'gemini-4-hydrogen-high' } });
    await act(async () => {
      fireEvent.click(container.querySelector('.prism-custom-apply')!);
    });
    expect(setPrefSpy).toHaveBeenCalledWith({ agent_id: 'mcp_bridge', model: 'gemini-4-hydrogen-high' });
  });
});

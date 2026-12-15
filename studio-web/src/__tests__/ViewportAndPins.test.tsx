import { act, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CenterStage } from '../components/center-stage/CenterStage';
import { Viewport3DCanvas } from '../components/center-stage/Viewport3DCanvas';
import { useServerStore } from '../stores/serverStore';
import { useUiStore } from '../stores/uiStore';
import { StudioAPI } from '../transport/studioApi';
import { makeMockServerState } from './fixtures';

describe('CenterStage, Viewport3DCanvas RAF lifecycle, PinOverlay, and PinComposer', () => {
  beforeEach(() => {
    useUiStore.getState().setLang('zh');
    useUiStore.getState().setCenterMode('nodegraph');
    useUiStore.getState().setPinMode(false);
    useUiStore.getState().setPinsVisible(true);
    useUiStore.getState().setPendingPin(null);
    useUiStore.getState().setPinNoteDraft('');
    useUiStore.getState().setFocusedTicketId(null);
    useServerStore.getState().setServerState(
      makeMockServerState({ onboarding_completed: true }),
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('keeps stage-bar, 4 panels, and pin sheet container cleanly mounted under .col-center', () => {
    const { container } = render(<CenterStage />);
    const colCenter = container.querySelector('section.col-center')!;
    const ids = Array.from(colCenter.children).map((el) => el.id || el.className);
    expect(ids[0]).toBe('stage-bar');
    expect(ids.slice(1, 5)).toEqual([
      'panel-nodegraph',
      'panel-turnaround2d',
      'panel-blender-live',
      'panel-viewport3d',
    ]);
    expect(colCenter.querySelector('#panel-turnaround2d')).toHaveClass('hidden');

    fireEvent.click(colCenter.querySelector('[data-mode="turnaround2d"]')!);
    expect(colCenter.querySelector('#panel-turnaround2d')).not.toHaveClass('hidden');
    expect(colCenter.querySelector('#panel-nodegraph')).toHaveClass('hidden');
  });

  it('runs Viewport3DCanvas RAF loop ONLY when mode === viewport3d && onboarding_completed and exposes rendererMode slot', () => {
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 101);
    const cafSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});

    // Inactive in nodegraph mode -> zero RAF calls
    const { container, rerender, unmount } = render(<Viewport3DCanvas rendererMode="canvas" />);
    expect(rafSpy).not.toHaveBeenCalled();

    // Activate viewport3d while onboarding is false -> still zero RAF calls
    act(() => {
      useServerStore.getState().setServerState(makeMockServerState({ onboarding_completed: false }));
      useUiStore.getState().setCenterMode('viewport3d');
    });
    expect(rafSpy).not.toHaveBeenCalled();

    // Complete onboarding -> RAF starts
    act(() => {
      useServerStore.getState().setServerState(makeMockServerState({ onboarding_completed: true }));
    });
    expect(rafSpy).toHaveBeenCalledTimes(1);

    // Switch away from viewport3d -> RAF cancelled
    act(() => {
      useUiStore.getState().setCenterMode('blender_live');
    });
    expect(cafSpy).toHaveBeenCalledWith(101);

    rerender(<Viewport3DCanvas rendererMode="three" />);
    expect(container.querySelector('#panel-viewport3d')?.getAttribute('data-renderer-mode')).toBe('three');
    unmount();
  });

  it('places visual pin on live stage box, inserts quick chip, and submits ticket', async () => {
    const base = makeMockServerState({
      onboarding_completed: true,
    });
    base.stages.s1.latest_render = {
      run_id: 'r1',
      source: 'demo',
      blender_version: '4.2',
      cycles_device: 'CPU',
      elapsed_seconds: 1.2,
      summary: { face_count: 1024, quad_pct: 96 },
      parts: [],
      urls: { front: '/api/renders/r1/front.png' },
      rendered_at: '12:00:00',
    };
    useServerStore.getState().setServerState(base);
    useUiStore.getState().setCenterMode('blender_live');

    const createTicketSpy = vi.spyOn(StudioAPI, 'createTicket').mockResolvedValue({
      id: 'TK-1',
      part: 'Primary_Mesh',
      pose: 'front',
      yaw: 205,
      pitch: 10,
      x: 50,
      y: 25,
      note: 'Armhole Gusset',
      status: 'open',
      resolution: '',
      author: 'user',
      checked: true,
      created_at: '12:00:00',
      updated_at: '12:00:00',
    });
    vi.spyOn(StudioAPI, 'getState').mockResolvedValue(base);

    const { container } = render(<CenterStage />);
    fireEvent.click(container.querySelector('#btn-pin-mode')!);

    const liveBox = container.querySelector('#live-stage-box') as HTMLElement;
    vi.spyOn(liveBox, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 200,
      height: 200,
      right: 200,
      bottom: 200,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    fireEvent.click(liveBox, { clientX: 100, clientY: 50 });
    expect(container.querySelector('#pin-composer')).not.toHaveClass('hidden');
    expect(container.querySelector('#pin-coord-text')?.textContent).toBe('front · (50%, 25%)');

    fireEvent.click(container.querySelector('[data-pin-chip="Armhole Gusset"]')!);
    expect((container.querySelector('#pin-note') as HTMLInputElement).value).toBe('Armhole Gusset');

    await act(async () => {
      fireEvent.click(container.querySelector('#btn-pin-save')!);
    });
    expect(createTicketSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        stage_id: 's1',
        pose: 'front',
        x: 50,
        y: 25,
        note: 'Armhole Gusset',
      }),
    );
    expect(container.querySelector('#pin-composer')).toHaveClass('hidden');
  });
});

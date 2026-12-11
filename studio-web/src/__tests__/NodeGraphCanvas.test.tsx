import { act, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NodeGraphCanvas } from '../components/node-graph/NodeGraphCanvas';
import { useStudioHotkeys } from '../hooks/useStudioHotkeys';
import { useGraphStore } from '../stores/graphStore';
import { useServerStore } from '../stores/serverStore';
import { useUiStore } from '../stores/uiStore';
import { StudioAPI } from '../transport/studioApi';
import type { SkillNodeInfo } from '../types/studio';
import { makeMockServerState } from './fixtures';

function makeNineSkills(): SkillNodeInfo[] {
  return Array.from({ length: 9 }, (_, i) => ({
    id: `skill_demo_${i + 1}`,
    code: `SK${i + 1}`,
    category: 'repair',
    accent: '#5b69f5',
    name_zh: `技能节点 ${i + 1}`,
    name_en: `Skill Node ${i + 1}`,
    summary_zh: `摘要 ${i + 1}`,
    summary_en: `Summary ${i + 1}`,
    cli_template: '',
    skill_files: ['SKILL.md'],
    skill_docs: [{ path: `skills/s${i + 1}/SKILL.md`, short_name: 'SKILL.md', exists: true }],
    recommended_stage: 's1',
    inputs: [{ id: 'in_0', label: 'Asset', dtype: 'mesh' }],
    outputs: [{ id: 'out_0', label: 'Out', dtype: 'mesh' }],
    connect_from: ['n_blender', 'out_mesh'],
    connect_to: ['n_gate', 'in_mesh'],
    gates_zh: 'Gate ZH',
    gates_en: 'Gate EN',
  }));
}

function NodeGraphWithHotkeys() {
  useStudioHotkeys();
  return <NodeGraphCanvas />;
}

describe('NodeGraphCanvas, 9 Skill nodes, SSE drag isolation, and wiring', () => {
  beforeEach(() => {
    if (typeof window.PointerEvent === 'undefined') {
      class MockPointerEvent extends MouseEvent {
        pointerId: number;
        constructor(type: string, params: PointerEventInit = {}) {
          super(type, params);
          this.pointerId = params.pointerId ?? 1;
        }
      }
      (window as unknown as { PointerEvent: typeof MockPointerEvent }).PointerEvent = MockPointerEvent;
    }
    useGraphStore.getState().resetRuntime();
    useUiStore.getState().setLang('zh');
    useUiStore.getState().setCenterMode('nodegraph');
    useServerStore.getState().setServerState(makeMockServerState({ skill_nodes: makeNineSkills() }));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('spawns Skill repair nodes from all 9 catalog entries, reads SKILL.md, and dispatches repair', async () => {
    const saveLayoutSpy = vi.spyOn(StudioAPI, 'saveGraphLayout').mockResolvedValue(makeMockServerState().graph_layout);
    const readSkillSpy = vi.spyOn(StudioAPI, 'readSkill').mockResolvedValue({
      skill: makeNineSkills()[0],
      documents: [
        {
          path: 'skills/s1/SKILL.md',
          rel_path: 'skills/s1/SKILL.md',
          short_name: 'SKILL.md',
          exists: true,
          content: '# Skill Guide\nRun repair step.',
        },
      ],
      repair_prompt_preview: 'Read skills/s1/SKILL.md and repair.',
    });
    const dispatchSkillSpy = vi
      .spyOn(StudioAPI, 'dispatchSkillRepair')
      .mockResolvedValue({ skill: makeNineSkills()[0] });

    const { container } = render(<NodeGraphWithHotkeys />);
    expect(container.querySelectorAll('#ng-nodes-layer .ng-node')).toHaveLength(6);

    fireEvent.click(container.querySelector('#btn-ng-add-skill')!);
    expect(container.querySelector('#ng-pop-skill')).not.toHaveClass('hidden');
    expect(container.querySelectorAll('#ng-skill-grid .ng-skill-card')).toHaveLength(9);

    fireEvent.click(container.querySelector('[data-spawn-skill="skill_demo_1"]')!);
    expect(saveLayoutSpy).toHaveBeenCalledTimes(1);
    expect(container.querySelectorAll('#ng-nodes-layer .ng-node')).toHaveLength(7);

    const runBtn = container.querySelector('[data-nact^="run_skill:"]')!;
    await act(async () => {
      fireEvent.click(runBtn);
    });
    expect(readSkillSpy).toHaveBeenCalledWith('skill_demo_1');
    expect(container.querySelector('#ng-pop-skill-run')).not.toHaveClass('hidden');
    expect(container.querySelector('#ng-sr-doc-content')?.textContent).toContain('Run repair step.');

    await act(async () => {
      fireEvent.click(container.querySelector('#btn-ng-sr-dispatch')!);
    });
    expect(dispatchSkillSpy).toHaveBeenCalledWith(
      expect.objectContaining({ skill_id: 'skill_demo_1', mode: 'dry_run' }),
    );
    expect(useUiStore.getState().rightTab).toBe('stream');
  });

  it('isolates active node drag from SSE state pushes and commits to store/API only on pointerup', () => {
    const saveLayoutSpy = vi.spyOn(StudioAPI, 'saveGraphLayout').mockResolvedValue(makeMockServerState().graph_layout);
    const { container } = render(<NodeGraphWithHotkeys />);

    const head = container.querySelector('[data-drag="n_turnaround"]') as HTMLElement;
    const nodeCard = head.closest('.ng-node') as HTMLElement;
    expect(nodeCard.style.left).toBe('326px');

    fireEvent.pointerDown(head, { button: 0, clientX: 100, clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(head, { clientX: 180, clientY: 140, pointerId: 1 });
    expect(nodeCard.style.left).toBe('406px');
    expect(nodeCard.style.top).toBe('64px');
    expect(saveLayoutSpy).not.toHaveBeenCalled();

    // Simulate incoming SSE server state push mid-drag: DOM position must not snap back
    act(() => {
      useServerStore.getState().setServerState(makeMockServerState({ mcp_queue_len: 3 }));
    });
    expect(nodeCard.style.left).toBe('406px');
    expect(nodeCard.style.top).toBe('64px');
    expect(saveLayoutSpy).not.toHaveBeenCalled();

    fireEvent.pointerUp(head, { clientX: 180, clientY: 140, pointerId: 1 });
    expect(saveLayoutSpy).toHaveBeenCalledTimes(1);
    expect(useGraphStore.getState().positions.n_turnaround).toEqual({ x: 406, y: 64 });
  });

  it('supports click-to-connect wiring and Delete hotkey removal for edges and custom nodes', () => {
    vi.spyOn(StudioAPI, 'saveGraphLayout').mockResolvedValue(makeMockServerState().graph_layout);
    const { container } = render(<NodeGraphWithHotkeys />);

    const srcPort = container.querySelector('.ng-port-dot[data-nid="n_brief"][data-pid="out_prompt"]')!;
    const dstPort = container.querySelector('.ng-port-dot[data-nid="n_modeling"][data-pid="in_views"]')!;

    fireEvent.pointerDown(srcPort, { button: 0, clientX: 50, clientY: 50, pointerId: 2 });
    fireEvent.pointerUp(window, { clientX: 50, clientY: 50, pointerId: 2 });
    fireEvent.pointerDown(dstPort, { button: 0, clientX: 250, clientY: 50, pointerId: 3 });

    expect(useGraphStore.getState().edges.length).toBe(8);
    expect(useGraphStore.getState().selectedEdgeId).toBeTruthy();

    // Delete key removes selected edge
    fireEvent.keyDown(window, { key: 'Delete' });
    expect(useGraphStore.getState().edges.length).toBe(7);

    // Add free custom node and delete via Delete key
    fireEvent.click(container.querySelector('#btn-ng-add-node')!);
    fireEvent.change(container.querySelector('#ng-nf-title')!, { target: { value: 'Temp Node' } });
    fireEvent.click(container.querySelector('#btn-ng-nf-submit')!);
    expect(container.querySelectorAll('#ng-nodes-layer .ng-node')).toHaveLength(7);

    fireEvent.keyDown(window, { key: 'Delete' });
    expect(container.querySelectorAll('#ng-nodes-layer .ng-node')).toHaveLength(6);
  });

  it('applies .is-smooth-pan once on fitCanvas() and never on subsequent wheel zoom or canvas pan', () => {
    vi.useFakeTimers();
    try {
      const { container } = render(<NodeGraphWithHotkeys />);
      const wrap = container.querySelector('#ng-canvas-wrap') as HTMLElement;
      const world = container.querySelector('#ng-world') as HTMLElement;
      vi.spyOn(wrap, 'getBoundingClientRect').mockReturnValue({
        left: 0,
        top: 0,
        width: 1000,
        height: 700,
        right: 1000,
        bottom: 700,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      });

      // Let initial hydrate/auto-fit fire and settle cleanly before testing explicit interactions
      act(() => {
        vi.advanceTimersByTime(60);
      });
      act(() => {
        vi.advanceTimersByTime(350);
      });
      expect(world).not.toHaveClass('is-smooth-pan');

      // Trigger explicit fitCanvas() -> should add .is-smooth-pan
      fireEvent.click(container.querySelector('#btn-ng-fit')!);
      expect(world).toHaveClass('is-smooth-pan');

      // Settling timer removes .is-smooth-pan cleanly
      act(() => {
        vi.advanceTimersByTime(350);
      });
      expect(world).not.toHaveClass('is-smooth-pan');

      // Subsequent wheel zoom must NOT re-attach .is-smooth-pan
      fireEvent.wheel(wrap, { deltaY: -120 });
      expect(world).not.toHaveClass('is-smooth-pan');

      // Subsequent canvas pan must NOT re-attach .is-smooth-pan
      fireEvent.pointerDown(wrap, { button: 0, clientX: 100, clientY: 100, pointerId: 9 });
      fireEvent.pointerMove(window, { clientX: 160, clientY: 140, pointerId: 9 });
      fireEvent.pointerUp(window, { clientX: 160, clientY: 140, pointerId: 9 });
      expect(world).not.toHaveClass('is-smooth-pan');
    } finally {
      vi.useRealTimers();
    }
  });
});

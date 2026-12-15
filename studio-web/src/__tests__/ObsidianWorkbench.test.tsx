import { act, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AgentMurmurDock } from '../components/center-stage/AgentMurmurDock';
import { parseGlbBinary } from '../components/center-stage/webglViewportEngine';
import { LeftRail } from '../components/left-rail/LeftRail';
import { NodeGraphCanvas } from '../components/node-graph/NodeGraphCanvas';
import { RightRail } from '../components/right-rail/RightRail';
import { AuthorEasterEgg } from '../components/shared/AuthorEasterEgg';
import { ModelPicker } from '../components/shared/ModelPicker';
import { StageRail } from '../components/stage-rail/StageRail';
import { useStudioHotkeys } from '../hooks/useStudioHotkeys';
import { useGraphStore } from '../stores/graphStore';
import { useServerStore } from '../stores/serverStore';
import { useUiStore } from '../stores/uiStore';
import { StudioAPI } from '../transport/studioApi';
import type { StudioStage } from '../types/studio';
import { makeMockServerState } from './fixtures';

function makeStage(
  id: string,
  short: string,
  title: string,
  kind: StudioStage['kind'],
  status: StudioStage['status'] = 'pending',
): StudioStage {
  return {
    id,
    short,
    label: title,
    title,
    note: '',
    kind,
    asset_path: '',
    status,
    status_text: status === 'passed' ? '已签收' : '待处理',
    default_yaw: 24,
    default_pitch: 12,
    default_pose: 'rest',
    metrics: [],
    snapshots: [],
    tickets: [],
    gate_checks: [],
    latest_render: null,
    latest_triage: null,
    turnaround_bundle: null,
  };
}

function makeGaussianState() {
  return makeMockServerState({
    workflow_preset: 'gaussian_van',
    active_stage: 'g3_splat',
    stages: {
      g1_capture: makeStage('g1_capture', 'G1', '多视角采集', 'gs_capture', 'passed'),
      g2_sfm: makeStage('g2_sfm', 'G2', 'COLMAP SfM', 'gs_sfm', 'passed'),
      g3_splat: makeStage('g3_splat', 'G3', '3DGS 训练', 'gs_splat', 'in_progress'),
      g4_extract: makeStage('g4_extract', 'G4', '2DGS 网格提取', 'gs_extract', 'pending'),
      g5_deliver: makeStage('g5_deliver', 'G5', '交付打包', 'gs_deliver', 'pending'),
    },
  });
}

function makeModularState(activeStage = 'm3_units') {
  return makeMockServerState({
    workflow_preset: 'agent_scratch',
    active_stage: activeStage,
    active_unit_id: 'u_gusset',
    modular_units: [
      {
        id: 'u_body',
        name: '主体素体 R0',
        anchor: 'R0_Torso',
        quads: 12000,
        seam_loops: 32,
        status: 'passed',
        stretch: 1.04,
        note: '',
      },
      {
        id: 'u_gusset',
        name: '腋下菱形插角',
        anchor: 'R0_Armhole_R',
        quads: 2400,
        seam_loops: 24,
        status: 'alert',
        stretch: 1.42,
        note: 'stretch > 35%',
      },
    ],
    stages: {
      m1_turnaround: makeStage('m1_turnaround', 'M1', '三视图定型', 'turnaround_2d', 'passed'),
      m2_hidden: makeStage('m2_hidden', 'M2', '补全隐藏结构', 'hidden_structure', 'passed'),
      m3_units: makeStage('m3_units', 'M3', '最小单元拆分', 'unit_split', 'in_progress'),
      m4_model: makeStage('m4_model', 'M4', '独立单元起模', 'unit_model', 'pending'),
      m5_assemble: makeStage('m5_assemble', 'M5', 'R0 锚点拼接', 'unit_assemble', 'pending'),
      m6_heatmap: makeStage('m6_heatmap', 'M6', '动态形变热力图', 'dynamic_heatmap', 'pending'),
      m7_repair: makeStage('m7_repair', 'M7', '局部外科返修', 'local_repair', 'pending'),
    },
  });
}

function HotkeyEggHarness() {
  useStudioHotkeys();
  return <AuthorEasterEgg />;
}

/** Build a valid minimal GLB 2.0 binary with 1 triangle (3 float32 positions). */
function buildMinimalGlbBuffer(): ArrayBuffer {
  const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const binByteLen = positions.byteLength;
  const gltfJson = JSON.stringify({
    asset: { version: '2.0' },
    buffers: [{ byteLength: binByteLen }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: binByteLen }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' },
    ],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
  });
  const encoder = new TextEncoder();
  const jsonBytes = encoder.encode(gltfJson);
  const jsonPad = (4 - (jsonBytes.byteLength % 4)) % 4;
  const jsonChunkLen = jsonBytes.byteLength + jsonPad;
  const binPad = (4 - (binByteLen % 4)) % 4;
  const binChunkLen = binByteLen + binPad;
  const totalLen = 12 + 8 + jsonChunkLen + 8 + binChunkLen;

  const buf = new ArrayBuffer(totalLen);
  const view = new DataView(buf);
  const out = new Uint8Array(buf);

  // Header: magic "glTF", version 2, total length
  view.setUint32(0, 0x46546c67, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, totalLen, true);

  // JSON chunk
  view.setUint32(12, jsonChunkLen, true);
  view.setUint32(16, 0x4e4f534a, true);
  out.set(jsonBytes, 20);
  for (let i = 0; i < jsonPad; i += 1) out[20 + jsonBytes.byteLength + i] = 0x20;

  // BIN chunk
  const binHeaderOff = 20 + jsonChunkLen;
  view.setUint32(binHeaderOff, binChunkLen, true);
  view.setUint32(binHeaderOff + 4, 0x004e4942, true);
  out.set(new Uint8Array(positions.buffer), binHeaderOff + 8);
  return buf;
}

describe('Obsidian v0.3.0 Workbench features', () => {
  beforeEach(() => {
    localStorage.clear();
    useUiStore.getState().setLang('zh');
    useUiStore.getState().setCenterMode('nodegraph');
    useUiStore.getState().setLeftColumnCollapsed(false);
    useUiStore.getState().setMurmurMode('compact');
    useUiStore.getState().setAuthorEggOpen(false);
    useUiStore.getState().setShader('clay');
    useGraphStore.getState().resetRuntime();
    useServerStore.getState().setServerState(makeMockServerState());
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders StageRail keycaps, shows repair alert dot, and toggles left panel collapse', async () => {
    const modState = makeModularState('m3_units');
    useServerStore.getState().setServerState(modState);
    const selectStageSpy = vi.spyOn(StudioAPI, 'selectStage').mockResolvedValue(modState);

    const { container } = render(<StageRail />);
    const keycaps = container.querySelectorAll('.ac-stage-tab');
    expect(keycaps.length).toBe(7);

    // M7 keycap shows alert dot because u_gusset has status === 'alert'
    const m7Btn = container.querySelector('[data-ac-stage="m7_repair"]')!;
    expect(m7Btn.querySelector('.ac-tab-alert')).not.toBeNull();

    await act(async () => {
      fireEvent.click(m7Btn);
    });
    expect(selectStageSpy).toHaveBeenCalledWith('m7_repair');

    fireEvent.click(container.querySelector('#btn-rail-toggle-left')!);
    expect(useUiStore.getState().leftColumnCollapsed).toBe(true);

    fireEvent.click(container.querySelector('#btn-rail-webgl')!);
    expect(useUiStore.getState().centerMode).toBe('viewport3d');
  });

  it('handles GaussianVanCard dispatch and Vintage Van WebGL2 preview request', async () => {
    const gsState = makeGaussianState();
    useServerStore.getState().setServerState(gsState);
    const dispatchSpy = vi.spyOn(StudioAPI, 'dispatchToAgent').mockResolvedValue({
      job: {
        id: 'j_gs',
        kind: 'dispatch',
        category: 'agent',
        provider: 'mcp_bridge',
        source: 'ui',
        external_id: '',
        status: 'queued',
        progress: { phase: 'queued' },
      },
      prompt: '',
      payload: {},
    });
    vi.spyOn(StudioAPI, 'getState').mockResolvedValue(gsState);

    const { container } = render(<LeftRail />);
    expect(container.querySelector('#left-gaussian-card')).not.toHaveClass('hidden');

    fireEvent.click(container.querySelector('#btn-gs-preview')!);
    expect(useUiStore.getState().centerMode).toBe('viewport3d');
    expect(useUiStore.getState().viewportMeshRequest.kind).toBe('vintage_van');

    await act(async () => {
      fireEvent.click(container.querySelector('#btn-gs-dispatch')!);
    });
    expect(dispatchSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        stage_id: 'g3_splat',
        instruction: expect.stringContaining('3DGS'),
      }),
    );
  });

  it('handles ModularUnitsCard CRUD, HiddenStructureCard, LocalRepairCard, and section collapse', async () => {
    const modState = makeModularState('m7_repair');
    useServerStore.getState().setServerState(modState);
    const upsertUnitSpy = vi.spyOn(StudioAPI, 'upsertModularUnit').mockResolvedValue({
      unit: modState.modular_units![0],
      state: modState,
    });
    const selectUnitSpy = vi.spyOn(StudioAPI, 'selectModularUnit').mockResolvedValue(modState);

    const { container } = render(<LeftRail />);
    expect(container.querySelector('#left-modular-units-card')).not.toHaveClass('hidden');
    expect(container.querySelector('#left-local-repair-card')).not.toHaveClass('hidden');
    expect(container.querySelector('#ac-units-prog-val')?.textContent).toContain('1/2');

    // Add new modular unit
    fireEvent.change(container.querySelector('#ac-unit-new-name')!, { target: { value: '左侧蝴蝶结' } });
    await act(async () => {
      fireEvent.click(container.querySelector('#btn-ac-unit-add')!);
    });
    expect(upsertUnitSpy).toHaveBeenCalledWith(
      expect.objectContaining({ name: '左侧蝴蝶结', anchor: 'R0_Custom_Ring', status: 'pending' }),
    );

    // Select an existing unit
    const unitBtn = container.querySelector('[data-unit-id="u_body"]')!;
    await act(async () => {
      fireEvent.click(unitBtn);
    });
    expect(selectUnitSpy).toHaveBeenCalledWith('u_body');

    // Collapse modular_units section
    const toggleHead = container.querySelector('[data-collapsible="modular_units"] .st-sec-toggle')!;
    fireEvent.click(toggleHead);
    expect(useUiStore.getState().collapsedSections.modular_units).toBe(true);
  });

  it('shows Vermilion Errata Strip in RightRail when units need repair and jumps M3 -> M7 -> M6', async () => {
    const modState = makeModularState('m3_units');
    useServerStore.getState().setServerState(modState);
    vi.spyOn(StudioAPI, 'searchGlossary').mockResolvedValue({
      total_catalog: 125,
      matched: 0,
      categories: [],
      domains: [],
      presets: [],
      items: [],
    });
    const selectStageSpy = vi
      .spyOn(StudioAPI, 'selectStage')
      .mockResolvedValueOnce(makeModularState('m7_repair'))
      .mockResolvedValueOnce(makeModularState('m6_heatmap'));

    let container!: HTMLElement;
    await act(async () => {
      ({ container } = render(<RightRail />));
    });
    const strip = container.querySelector('#acetate-errata-strip')!;
    expect(strip).not.toHaveClass('hidden');
    expect(container.querySelector('#ac-errata-text')?.textContent).toContain('腋下菱形插角');

    // From M3, jump to M7 local repair and populate dispatchNote
    await act(async () => {
      fireEvent.click(container.querySelector('#btn-ac-errata-jump')!);
    });
    expect(selectStageSpy).toHaveBeenCalledWith('m7_repair');
    expect(useUiStore.getState().dispatchNote).toContain('腋下菱形插角');
    expect(useUiStore.getState().rightTab).toBe('dispatch');

    // From M7, jump back to M6 heatmap in WebGL2 viewport
    await act(async () => {
      fireEvent.click(container.querySelector('#btn-ac-errata-jump')!);
    });
    expect(selectStageSpy).toHaveBeenCalledWith('m6_heatmap');
    expect(useUiStore.getState().centerMode).toBe('viewport3d');
    expect(useUiStore.getState().shader).toBe('heat');
    expect(useUiStore.getState().poseDeg).toBe(85);
  });

  it('renders AgentMurmurDock with live log_tail, 3 display states, and GPT-6.3 Astra infinite badge', () => {
    useServerStore.getState().setServerState(
      makeMockServerState({
        active_agent: 'mcp_bridge',
        active_models: { mcp_bridge: 'gpt-6.3-astra' },
        active_efforts: { mcp_bridge: 'infinite' },
        active_jobs: [
          {
            id: 'j_live',
            kind: 'dispatch',
            category: 'agent',
            provider: 'mcp_bridge',
            source: 'ui',
            external_id: '',
            status: 'running',
            progress: { phase: 'thinking', detail: 'Analyzing armhole topology', percent: 55 },
            log_tail: ['Checking gusset stretch vectors', 'Inspecting R0 seam manifold'],
          },
        ],
      }),
    );

    const { container } = render(<AgentMurmurDock />);
    expect(container.querySelector('#murmur-pulse')).toHaveClass('is-busy', 'is-infinite');
    expect(container.querySelector('#murmur-agent-tag')).toHaveClass('is-infinite');
    expect(container.querySelector('#murmur-state-pill')).toHaveClass('is-busy', 'is-infinite');
    expect(container.querySelector('#murmur-feed')?.textContent).toContain('Inspecting R0 seam manifold');

    // Expand -> Minimize -> Compact
    fireEvent.click(container.querySelector('#btn-murmur-expand')!);
    expect(useUiStore.getState().murmurMode).toBe('expanded');

    fireEvent.click(container.querySelector('#btn-murmur-min')!);
    expect(useUiStore.getState().murmurMode).toBe('minimized');
  });

  it('supports GPT-6.3 Astra 7-level infinite effort slider, clamps on model switch, and keeps onboarding variant', async () => {
    const baseState = makeMockServerState({
      agents: [
        {
          id: 'mcp_bridge',
          name: 'MCP Agent Bridge',
          kind: 'mcp',
          protocol: 'MCP JSON-RPC 2.0',
          desc: 'Local MCP Bridge',
          builtin: true,
          available: true,
          models: ['gpt-6.3-astra', 'gpt-6.2-astra', 'claude-4.5-sonnet'],
          probed_models: ['gpt-6.3-astra'],
        },
      ],
    });
    const setPrefSpy = vi.spyOn(StudioAPI, 'setPreferences').mockResolvedValue(baseState);

    const { container, rerender } = render(
      <ModelPicker agent={baseState.agents[0]} activeModel="gpt-6.3-astra" activeEffort="infinite" />,
    );
    const slider = container.querySelector('.effort-slider') as HTMLInputElement;
    expect(slider.max).toBe('6');
    expect(slider.value).toBe('6');
    expect(container.querySelector('.st-star-slider')).toHaveClass('is-infinite');
    expect(container.querySelector('.effort-val-badge')?.textContent).toContain('无限思考');

    // Switching from gpt-6.3-astra (infinite) to claude-4.5-sonnet clamps effort to highest supported ('max')
    await act(async () => {
      fireEvent.click(container.querySelector('[data-pm="claude-4.5-sonnet"]')!);
    });
    expect(setPrefSpy).toHaveBeenCalledWith({
      agent_id: 'mcp_bridge',
      model: 'claude-4.5-sonnet',
      effort: 'max',
    });

    // Onboarding variant stays isolated and intact
    rerender(
      <ModelPicker
        variant="onboarding"
        agent={baseState.agents[0]}
        activeModel="gpt-6.2-astra"
        activeEffort="medium"
      />,
    );
    expect(container.querySelector('.ob-effort')).not.toBeNull();
  });

  it('renders preset node graphs for gaussian_van (5 nodes) and agent_scratch (7 nodes)', () => {
    useServerStore.getState().setServerState(makeGaussianState());
    const { container, rerender } = render(<NodeGraphCanvas />);
    expect(container.querySelectorAll('.ng-node').length).toBe(5);
    expect(container.querySelector('#ng-hud-stats')?.textContent).toContain('5 节点');
    expect(container.querySelector('#ng-hud-stats')?.textContent).toContain('5 连线');

    act(() => {
      useServerStore.getState().setServerState(makeModularState('m3_split'));
    });
    rerender(<NodeGraphCanvas />);
    expect(container.querySelectorAll('.ng-node').length).toBe(7);
    expect(container.querySelector('#ng-hud-stats')?.textContent).toContain('7 节点');
    expect(container.querySelector('#ng-hud-stats')?.textContent).toContain('7 连线');
  });

  it('wires [ collapse hotkey and neko easter egg sequence + modal summon', () => {
    const { container } = render(<HotkeyEggHarness />);

    fireEvent.keyDown(window, { key: '[' });
    expect(useUiStore.getState().leftColumnCollapsed).toBe(true);

    for (const ch of ['n', 'e', 'k', 'o']) {
      fireEvent.keyDown(window, { key: ch });
    }
    expect(useUiStore.getState().authorEggOpen).toBe(true);
    expect(container.querySelector('#st-author-egg-modal')).not.toHaveClass('hidden');

    fireEvent.click(container.querySelector('#btn-egg-van')!);
    expect(useUiStore.getState().authorEggOpen).toBe(false);
    expect(useUiStore.getState().centerMode).toBe('viewport3d');
    expect(useUiStore.getState().viewportMeshRequest.kind).toBe('vintage_van');
  });

  it('parses valid GLB 2.0 binary meshes and rejects invalid headers', () => {
    const mesh = parseGlbBinary(buildMinimalGlbBuffer());
    expect(mesh.vertexCount).toBe(3);
    expect(mesh.positions.length).toBe(9);
    expect(mesh.normals.length).toBe(9);
    expect(mesh.label).toContain('1 tris');

    const bad = new ArrayBuffer(16);
    expect(() => parseGlbBinary(bad)).toThrow(/Not a valid GLB/i);
  });
});

import { describe, expect, it } from 'vitest';
import {
  DEFAULT_EDGES,
  DEFAULT_PORTS,
  buildEdgeGeometry,
  buildNodeModels,
  computeFitTransform,
  nextCustomNodeCode,
} from '../components/node-graph/graphMath';
import type { StudioStage } from '../types/studio';
import { makeMockServerState } from './fixtures';

describe('graphMath pure geometry and node model builders', () => {
  it('computes forward bezier, feedback loop, and r=16 cross-row orthogonal routes', () => {
    const fwd = buildEdgeGeometry({ x: 100, y: 100 }, { x: 350, y: 120 }, false);
    expect(fwd.d.startsWith('M 100 100 C ')).toBe(true);
    expect(fwd.mid).toEqual({ x: 225, y: 110 });

    const loop = buildEdgeGeometry({ x: 320, y: 380 }, { x: 40, y: 380 }, true);
    expect(loop.d).toContain('476'); // max(380,380)+96
    expect(loop.mid.y).toBe(452);

    const crossRowDown = buildEdgeGeometry({ x: 880, y: 100 }, { x: 24, y: 360 }, false);
    expect(crossRowDown.d).toContain('Q 906 100 906 116'); // r=16 corner down
    expect(crossRowDown.d).toContain('L 14 230');
    expect(crossRowDown.mid).toEqual({ x: 452, y: 230 });

    const crossRowUp = buildEdgeGeometry({ x: 880, y: 360 }, { x: 24, y: 100 }, false);
    expect(crossRowUp.d).toContain('Q 906 360 906 344'); // r=16 corner up
  });

  it('computes clamped fit transform and builds 6 builtins + skill custom node models', () => {
    const fit = computeFitTransform(1000, 700, [
      { x: 24, y: 24, width: 256, height: 220 },
      { x: 628, y: 318, width: 256, height: 220 },
    ]);
    expect(fit.zoom).toBeGreaterThanOrEqual(0.38);
    expect(fit.zoom).toBeLessThanOrEqual(1.06);

    const base = makeMockServerState({
      skill_nodes: [
        {
          id: 'skill_retopo',
          code: 'S-RTP',
          category: 'mesh',
          accent: '#38bdf8',
          name_zh: '闭环四边面重拓扑',
          name_en: 'Quad Retopo',
          summary_zh: '四边面重构',
          summary_en: 'Quad retopology',
          cli_template: '',
          skill_files: ['SKILL.md'],
          skill_docs: [{ path: 'skills/retopo/SKILL.md', short_name: 'SKILL.md', exists: true }],
          recommended_stage: 's2_mesh',
          inputs: [{ id: 'in_mesh', label: 'Mesh', dtype: 'mesh' }],
          outputs: [{ id: 'out_mesh', label: 'Quad', dtype: 'mesh' }],
          connect_from: ['n_blender', 'out_mesh'],
          connect_to: ['n_gate', 'in_mesh'],
          gates_zh: 'Quad >= 95%',
          gates_en: 'Quad >= 95%',
        },
      ],
    });
    const customNodes = [
      {
        id: 'sk_retopo_1',
        code: 'S-RTP',
        title: 'Quad Retopo',
        accent: '#38bdf8',
        skill_id: 'skill_retopo',
      },
      {
        id: 'nc_custom_1',
        code: 'N7',
        title: 'Custom PostFX',
        accent: '#a78bfa',
        endpoint: '/api/postfx',
      },
    ];
    expect(nextCustomNodeCode(customNodes)).toBe('N8');

    const models = buildNodeModels(base, base.stages.s1, customNodes, DEFAULT_PORTS, DEFAULT_EDGES, {
      lang: 'en',
      briefDraft: 'Stylized cyber-cat explorer',
    });
    expect(models).toHaveLength(8);
    expect(models.slice(0, 6).map((m) => m.code)).toEqual(['N1', 'N2', 'N3', 'N4', 'N5', 'N6']);
    expect(models[0].status).toBe('done');
    expect(models[6].isSkill).toBe(true);
    expect(models[6].actions[0].act).toBe('run_skill:sk_retopo_1');
    expect(models[7].isCustom).toBe(true);
    expect(models[7].endpoint).toBe('/api/postfx');
  });

  it('derives agent_scratch M1-M7 and gaussian_van G1-G5 statuses strictly from verified stage state and metrics', () => {
    const makeStage = (
      id: string,
      short: string,
      kind: StudioStage['kind'],
      overrides: Partial<StudioStage> = {},
    ): StudioStage => ({
      ...makeMockServerState().stages.s1,
      id,
      short,
      title: short,
      kind,
      status: 'pending',
      metrics: [],
      ...overrides,
    });

    // 1. Fresh agent_scratch workspace: zero modular_units, all stages pending -> NO fake PASS / done / 1.14x OK
    const freshModular = makeMockServerState({
      workflow_preset: 'agent_scratch',
      active_stage: 'm1_turnaround',
      modular_units: [],
      stages: {
        m1_turnaround: makeStage('m1_turnaround', 'M1', 'concept_2d'),
        m2_hidden: makeStage('m2_hidden', 'M2', 'hidden_structure'),
        m3_units: makeStage('m3_units', 'M3', 'unit_split'),
        m4_model: makeStage('m4_model', 'M4', 'unit_model'),
        m5_assemble: makeStage('m5_assemble', 'M5', 'unit_assemble'),
        m6_heatmap: makeStage('m6_heatmap', 'M6', 'dynamic_heatmap'),
        m7_repair: makeStage('m7_repair', 'M7', 'local_repair'),
      },
    });
    const freshModels = buildNodeModels(
      freshModular,
      freshModular.stages.m1_turnaround,
      [],
      DEFAULT_PORTS,
      DEFAULT_EDGES,
      { lang: 'en' },
    );
    expect(freshModels.map((m) => m.id)).toEqual([
      'm1_turnaround',
      'm2_hidden',
      'm3_units',
      'm4_model',
      'm5_assemble',
      'm6_heatmap',
      'm7_repair',
    ]);
    expect(freshModels[0].status).toBe('running');
    for (const node of freshModels.slice(1)) {
      expect(node.status).toBe('idle');
      expect(node.statusText).not.toBe('PASS');
    }
    const freshM4 = freshModels.find((m) => m.id === 'm4_model')!;
    const freshM5 = freshModels.find((m) => m.id === 'm5_assemble')!;
    const freshM6 = freshModels.find((m) => m.id === 'm6_heatmap')!;
    expect(freshM4.rows.map((r) => r[1])).toEqual(['Pending', 'Pending']);
    expect(freshM5.rows.map((r) => r[1])).toEqual(['Pending', 'Pending']);
    expect(freshM6.rows.map((r) => r[1])).toEqual(['Pending ROM', 'Pending']);

    // 2. Verified passed M6 with real measured Peak Stretch -> done + PASS + real measurement
    const verifiedModular = makeMockServerState({
      ...freshModular,
      modular_units: [
        {
          id: 'u_bodice',
          name: 'Bodice',
          anchor: 'R0_Torso',
          quads: 4120,
          seam_loops: 32,
          stretch: 1.12,
          status: 'passed',
        },
      ],
      stages: {
        ...freshModular.stages,
        m5_assemble: makeStage('m5_assemble', 'M5', 'unit_assemble', {
          status: 'passed',
          metrics: [
            { label: 'Seam Loop Gap', val: '0.02 mm', ref: 'Co-Edge', ok: true },
            { label: 'Cross-Clip', val: '0', ref: 'Target 0', ok: true },
          ],
        }),
        m6_heatmap: makeStage('m6_heatmap', 'M6', 'dynamic_heatmap', {
          status: 'passed',
          metrics: [
            { label: 'Critical Frame', val: 'F37 · 90°', ref: 'ROM Audit', ok: true },
            { label: 'Peak Stretch', val: '1.12x', ref: '<= 1.25x', ok: true },
          ],
        }),
      },
    });
    const verifiedModels = buildNodeModels(
      verifiedModular,
      verifiedModular.stages.m1_turnaround,
      [],
      DEFAULT_PORTS,
      DEFAULT_EDGES,
      { lang: 'en' },
    );
    const verM5 = verifiedModels.find((m) => m.id === 'm5_assemble')!;
    const verM6 = verifiedModels.find((m) => m.id === 'm6_heatmap')!;
    expect(verM5.status).toBe('done');
    expect(verM5.statusText).toBe('1/1');
    expect(verM5.rows.map((r) => r[1])).toEqual(['0.02 mm', '0']);
    expect(verM6.status).toBe('done');
    expect(verM6.statusText).toBe('PASS');
    expect(verM6.rows.map((r) => r[1])).toEqual(['F37 · 90°', '1.12x']);

    // 3. Alert modular unit or rejected stage forces review status
    const alertModular = makeMockServerState({
      ...verifiedModular,
      modular_units: [
        {
          id: 'u_sleeve',
          name: 'Sleeve',
          anchor: 'R0_Arm',
          quads: 2400,
          seam_loops: 32,
          stretch: 1.42,
          status: 'alert',
        },
      ],
    });
    const alertModels = buildNodeModels(
      alertModular,
      alertModular.stages.m1_turnaround,
      [],
      DEFAULT_PORTS,
      DEFAULT_EDGES,
      { lang: 'en' },
    );
    const alertM6 = alertModels.find((m) => m.id === 'm6_heatmap')!;
    expect(alertM6.status).toBe('review');
    expect(alertM6.statusText).toBe('1 Red Zone');
    expect(alertM6.rows[1][1]).toBe('1.42× (!)');

    // 4. gaussian_van reflects persisted stage status & measurements
    const gsState = makeMockServerState({
      workflow_preset: 'gaussian_van',
      active_stage: 'g2_sfm',
      stages: {
        g1_capture: makeStage('g1_capture', 'G1', 'gs_capture', {
          status: 'passed',
          metrics: [{ label: 'Source Frames', val: '120 imgs', ref: '80-150', ok: true }],
        }),
        g2_sfm: makeStage('g2_sfm', 'G2', 'gs_sfm', { status: 'in_progress' }),
        g3_splat: makeStage('g3_splat', 'G3', 'gs_splat', { status: 'pending' }),
        g4_extract: makeStage('g4_extract', 'G4', 'gs_extract', { status: 'rejected' }),
        g5_deliver: makeStage('g5_deliver', 'G5', 'gs_deliver', { status: 'pending' }),
      },
    });
    const gsModels = buildNodeModels(gsState, gsState.stages.g2_sfm, [], DEFAULT_PORTS, DEFAULT_EDGES, { lang: 'en' });
    expect(gsModels.map((m) => m.status)).toEqual(['done', 'running', 'idle', 'review', 'idle']);
    expect(gsModels[0].rows[0][1]).toBe('120 imgs');
  });
});

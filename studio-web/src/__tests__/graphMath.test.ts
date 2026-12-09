import { describe, expect, it } from 'vitest';
import {
  DEFAULT_EDGES,
  DEFAULT_PORTS,
  buildEdgeGeometry,
  buildNodeModels,
  computeFitTransform,
  nextCustomNodeCode,
} from '../components/node-graph/graphMath';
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
});

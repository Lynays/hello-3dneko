import assert from 'node:assert/strict';
import { parseGlbBinary } from '../frontend/js/modules/webgl_viewport.js';

function fixture(change = () => {}) {
  const bytes = Buffer.alloc(48);
  for (const [i, [x, y]] of [[0, 0], [1, 0], [0, 1]].entries()) {
    bytes.writeFloatLE(x, i * 16);
    bytes.writeFloatLE(y, i * 16 + 4);
    bytes.writeUInt16LE(65535 * x, i * 16 + 12);
    bytes.writeUInt16LE(65535 * y, i * 16 + 14);
  }
  const doc = {
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0, 2] }],
    nodes: [{ translation: [2, 0, 0], children: [1] }, { mesh: 0, scale: [2, 1, 1] },
      { mesh: 0 }, { mesh: 0, translation: [200, 0, 0] }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, TEXCOORD_0: 1 } }] }],
    buffers: [{ byteLength: 48 }],
    bufferViews: [{ buffer: 0, byteLength: 48, byteStride: 16 }],
    accessors: [
      { bufferView: 0, componentType: 5126, type: 'VEC3', count: 3 },
      { bufferView: 0, byteOffset: 12, componentType: 5123, normalized: true, type: 'VEC2', count: 3 },
    ],
  };
  change(doc);
  const json = Buffer.from(JSON.stringify(doc));
  const n = Math.ceil(json.length / 4) * 4;
  const glb = Buffer.alloc(28 + n + bytes.length, 32);
  for (const [i, v] of [0x46546c67, 2, glb.length, n, 0x4e4f534a].entries()) glb.writeUInt32LE(v, i * 4);
  json.copy(glb, 20);
  glb.writeUInt32LE(bytes.length, 20 + n);
  glb.writeUInt32LE(0x004e4942, 24 + n);
  bytes.copy(glb, 28 + n);
  return glb.buffer;
}

const g = parseGlbBinary(fixture());
assert.equal(g.vertexCount, 6);
assert.deepEqual([...g.texUVs], [0,0,1,0,0,1,0,0,1,0,0,1]);
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + ' != ' + b);
close(g.positions[0], 0);
close(g.positions[3], 0.675);
close(g.positions[9], -0.675);
close(g.positions[7], 0.16875);
assert.equal(g.drawCalls[1].firstVertex, 3);
const rotated = parseGlbBinary(fixture(d => {
  d.scenes[0].nodes = [2];
  d.nodes[2].rotation = [0, 0, Math.SQRT1_2, Math.SQRT1_2];
}));
close(rotated.positions[0], 0.675);
close(rotated.positions[6], -0.675);
assert.throws(() => parseGlbBinary(fixture(d => { d.bufferViews[0].byteLength = 32; })));
assert.throws(() => parseGlbBinary(fixture(d => { d.nodes[0].children = [0]; })));
assert.throws(() => parseGlbBinary(fixture(d => { d.meshes[0].primitives[0].mode = 1; })));
console.log('GLB scene, instances, interleaved UVs and invalid geometry OK');

const assert = require('node:assert/strict');
const src = require('node:fs').readFileSync('frontend/js/modules/node_graph.js','utf8');
const card = require('node:vm').runInNewContext('(' + src.slice(src.indexOf('function stageCard('),src.indexOf('function buildNodeModels(')).trim() + ')');
for (const id of ['m1_turnaround','m2_hidden','m3_units','m4_model','m5_assemble','m6_heatmap','m7_repair','g1_capture','g2_sfm','g3_splat','g4_extract','g5_deliver']) {
  const stage = {status:'pending', tickets:[], metrics:[{label:'Cross-Clip', val:'-'}]};
  const S = {stages:{[id]:stage}, active_stage:id, modular_units:[]};
  const render = () => card({id}, S, false);
  assert.equal(render().status,'idle');
  assert.doesNotMatch(JSON.stringify(render()),/PASS|1\.14|0\.0 mm|0 Clip/);
  if (id==='m5_assemble') {
    assert.equal(render().rows[1][1],'未测');
    stage.metrics[0].val = 0;
    assert.equal(render().rows[1][1],0);
  }
  if(id==='m6_heatmap') {
    S.modular_units=[{stretch:1.42}];
    assert.equal(render().rows[1][1],'未测');
    S.modular_units=[{stretch:1.12,has_stretch:true},{stretch:1.22,has_stretch:true}];
    assert.equal(render().rows[1][1],'1.22×');
  }
  stage.status='running'; assert.equal(render().status,'running');
  stage.status='passed'; assert.equal(render().status,'done');
  stage.tickets.push({status:'open'}); assert.equal(render().status,'review');
  stage.tickets[0].status='resolved';assert.equal(render().status,'done');
  stage.status='blocked';assert.equal(render().status,'review');
}
console.log('12 stage cards OK');

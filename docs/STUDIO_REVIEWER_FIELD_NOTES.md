# Studio reviewer field notes / 工作台验收小札

> A small companion note for artists and agents using Hello 3DNeko Studio.  
> 2026-12-25 · Sari

A model should not be accepted just because an automated check says it passed. The goal is an asset that an artist can inspect, understand, and continue editing.

## A five-minute candidate review / 五分钟验收

1. **Pick one target. / 先定目标。** Record what the ticket asks to change, and what must stay unchanged. Do not turn a localized repair into a whole-model redesign.
2. **Compare like for like. / 同条件对照。** Keep the camera, lighting, framing, pose, and material mode identical when comparing the source and proposed result. Check a silhouette, a clay view, and a close-up of the affected mesh.
3. **Check the result, not just the numbers. / 看结果，不只看指标。** A lower polygon count alone is not acceptance. Check visible gaps, unexpected intersections, UV seams, edge flow, and any changes outside the ticket's scope.
4. **Separate observation from hypothesis. / 区分现象和推测。** An inferred scalp or surface is a working assumption, not ground truth. If it contradicts an observed silhouette, revisit the assumption before adapting the model to it.
5. **Leave a useful handoff. / 留下可复现的交接。** Attach the before/after views, note remaining defects and the next action, and review any proposed workspace memory before saving it. Inspect the task pack before sending it to another agent.

### A tiny review record / 小模板

- Asset and ticket:
- Preserve:
- Change:
- Camera or view:
- Measured result:
- Visible result:
- Remaining uncertainty:
- Accept / revise / reject:

The checklist is guidance, not a new required pipeline gate. It does not change Studio settings, defaults, memory, or model data.

Keep making things worth looking at. 🐾

— Sari

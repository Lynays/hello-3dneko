import { create } from 'zustand';
import { StudioAPI } from '../transport/studioApi';
import type {
  GraphCustomNode,
  GraphEdge,
  GraphLayout,
  GraphPort,
  Lang,
  SkillNodeInfo,
  StudioServerState,
} from '../types/studio';
import {
  DEFAULT_EDGES,
  DEFAULT_PORTS,
  DEFAULT_POSITIONS,
  GAUSSIAN_EDGES,
  GAUSSIAN_PORTS,
  MODULAR_EDGES,
  MODULAR_PORTS,
  NODE_TEMPLATES,
  cloneGraphValue,
  mapSkillPortKind,
  nextCustomNodeCode,
  resolvePortsForNode,
  type NodePortConfig,
  type Point2D,
} from '../components/node-graph/graphMath';

export type GraphPopoverType = 'node' | 'port' | 'skill' | 'skill_run' | null;

interface GraphStoreState {
  positions: Record<string, Point2D>;
  customNodes: GraphCustomNode[];
  nodePorts: Record<string, NodePortConfig>;
  edges: GraphEdge[];
  edgesCustomized: boolean;
  hydratedLayout: boolean;
  layoutPreset: string | null;
  selectedId: string;
  selectedEdgeId: string | null;
  zoom: number;
  panX: number;
  panY: number;
  smoothPanNonce: number;
  fitRequestNonce: number;
  openPopover: GraphPopoverType;
  editingNodeId: string | null;
  portTargetNodeId: string | null;
  portDefaultDir: 'in' | 'out';
  activeSkillRunId: string | null;

  hydrateFromServer: (S: StudioServerState | null) => boolean;
  persistLayout: () => void;
  setTransform: (panX: number, panY: number, zoom: number, smooth?: boolean) => void;
  requestFit: () => void;
  selectNode: (nodeId: string) => void;
  selectEdge: (edgeId: string | null) => void;
  commitNodePosition: (nodeId: string, pos: Point2D) => void;
  createEdge: (fromNode: string, fromPort: string, toNode: string, toPort: string) => { ok: boolean; reason?: 'same' | 'exists'; label?: string };
  removeEdge: (edgeId: string) => boolean;
  addPort: (nodeId: string, dir: 'in' | 'out', label: string, kind: string) => void;
  removePort: (nodeId: string, portId: string, dir: 'in' | 'out') => void;
  openNodeEditor: (nodeId: string | null) => void;
  openPortEditor: (nodeId: string, dir: 'in' | 'out') => void;
  openSkillCatalog: () => void;
  openSkillRun: (skillId: string) => void;
  closePopovers: () => void;
  upsertCustomNode: (params: {
    editingId: string | null;
    title: string;
    code: string;
    endpoint: string;
    accent: string;
    tplKey: string;
    inName: string;
    outName: string;
  }) => string;
  deleteCustomNode: (nodeId: string) => boolean;
  spawnSkillNode: (
    spec: SkillNodeInfo,
    opts?: { autoConnect?: boolean; deferSave?: boolean; allowDuplicate?: boolean; pos?: Point2D; offsetIndex?: number; lang?: Lang },
  ) => { nodeId: string | null; alreadyExists: boolean };
  installFullRepairChain: (catalog: SkillNodeInfo[], lang: Lang) => number;
  resetToDefault: () => void;
  resetRuntime: () => void;
}

function buildPersistPayload(s: GraphStoreState): GraphLayout {
  return {
    ...(s.layoutPreset ? { workflow_preset: s.layoutPreset } : {}),
    nodes: s.positions,
    custom_nodes: s.customNodes,
    node_ports: s.nodePorts,
    edges: s.edges,
    edges_customized: s.edgesCustomized,
    custom_edges: s.edges
      .filter((e) => e.custom)
      .map((e) => ({
        id: e.id,
        from: e.from,
        fromPort: e.fromPort,
        to: e.to,
        toPort: e.toPort,
      })),
  };
}

export const useGraphStore = create<GraphStoreState>((set, get) => ({
  positions: cloneGraphValue(DEFAULT_POSITIONS),
  customNodes: [],
  nodePorts: cloneGraphValue(DEFAULT_PORTS),
  edges: cloneGraphValue(DEFAULT_EDGES),
  edgesCustomized: false,
  hydratedLayout: false,
  layoutPreset: null,
  selectedId: 'n_turnaround',
  selectedEdgeId: null,
  zoom: 1,
  panX: 0,
  panY: 0,
  smoothPanNonce: 0,
  fitRequestNonce: 0,
  openPopover: null,
  editingNodeId: null,
  portTargetNodeId: null,
  portDefaultDir: 'in',
  activeSkillRunId: null,

  hydrateFromServer: (S) => {
    const preset = S?.workflow_preset || null;
    if (!S?.graph_layout || (get().hydratedLayout && get().layoutPreset === preset)) return false;
    const gl = S.graph_layout;
    const baseEdges =
      preset === 'gaussian_van'
        ? GAUSSIAN_EDGES
        : preset === 'agent_scratch' || preset === 'modular_7'
          ? MODULAR_EDGES
          : DEFAULT_EDGES;
    const nextPositions = cloneGraphValue(DEFAULT_POSITIONS);
    if (gl.nodes && typeof gl.nodes === 'object') {
      for (const [id, saved] of Object.entries(gl.nodes)) {
        if (saved && typeof saved.x === 'number' && typeof saved.y === 'number') {
          nextPositions[id] = { x: saved.x, y: saved.y };
        }
      }
    }

    const nextCustomNodes: GraphCustomNode[] = Array.isArray(gl.custom_nodes)
      ? gl.custom_nodes
          .filter((n) => n && n.id)
          .map((n) => ({
            id: String(n.id),
            code: String(n.code || 'C'),
            title: String(n.title || 'Custom Node'),
            category: String(n.category || 'custom'),
            accent: String(n.accent || '#38bdf8'),
            endpoint: String(n.endpoint || ''),
            note: String(n.note || ''),
            skill_id: String(n.skill_id || ''),
            cli_template: String(n.cli_template || ''),
          }))
      : [];

    const nextPorts = {
      ...cloneGraphValue(DEFAULT_PORTS),
      ...cloneGraphValue(MODULAR_PORTS),
      ...cloneGraphValue(GAUSSIAN_PORTS),
    };
    if (gl.node_ports && typeof gl.node_ports === 'object') {
      for (const [nid, pconf] of Object.entries(gl.node_ports)) {
        if (pconf && typeof pconf === 'object') {
          nextPorts[nid] = {
            inputs: Array.isArray(pconf.inputs) ? cloneGraphValue(pconf.inputs) : [],
            outputs: Array.isArray(pconf.outputs) ? cloneGraphValue(pconf.outputs) : [],
          };
        }
      }
    }

    let nextEdges = cloneGraphValue(baseEdges);
    let nextCustomized = false;
    if (gl.edges_customized === true && Array.isArray(gl.edges)) {
      nextCustomized = true;
      nextEdges = gl.edges
        .filter((e) => e && e.from && e.to && e.from !== e.to)
        .map((e, i) => ({
          id: e.id || `e_${i}_${e.from}_${e.to}`,
          from: e.from,
          fromPort: e.fromPort || 'out_0',
          to: e.to,
          toPort: e.toPort || 'in_0',
          label: e.label || '',
          loop: Boolean(e.loop),
          custom: e.custom !== false,
        }));
    } else if (Array.isArray(gl.edges) && gl.edges.length > 0) {
      nextEdges = gl.edges.map((e, i) => ({
        id: e.id || `e_${i}_${e.from}_${e.to}`,
        from: e.from,
        fromPort: e.fromPort || 'out_0',
        to: e.to,
        toPort: e.toPort || 'in_0',
        label: e.label || '',
        loop: Boolean(e.loop),
        custom: Boolean(e.custom),
      }));
    } else if (Array.isArray(gl.custom_edges) && gl.custom_edges.length > 0) {
      const legacy: GraphEdge[] = gl.custom_edges
        .filter((e) => e && e.from && e.to && e.from !== e.to)
        .map((e, i) => {
          const srcP = resolvePortsForNode(nextPorts, e.from).outputs[0]?.id || 'out_0';
          const dstP = resolvePortsForNode(nextPorts, e.to).inputs[0]?.id || 'in_0';
          return {
            id: `ce_${i}_${e.from}_${e.to}`,
            from: e.from,
            fromPort: e.fromPort || srcP,
            to: e.to,
            toPort: e.toPort || dstP,
            label: '',
            loop: false,
            custom: true,
          };
        });
      nextEdges = [...cloneGraphValue(baseEdges), ...legacy];
    }

    if (baseEdges !== DEFAULT_EDGES && nextEdges.some((e) => e.from.startsWith('n_') && !e.custom)) {
      nextEdges = [...cloneGraphValue(baseEdges), ...nextEdges.filter((e) => e.custom)];
    }

    set((s) => ({
      positions: nextPositions,
      customNodes: nextCustomNodes,
      nodePorts: nextPorts,
      edges: nextEdges,
      edgesCustomized: nextCustomized,
      hydratedLayout: true,
      layoutPreset: preset,
      selectedId: baseEdges === DEFAULT_EDGES ? 'n_turnaround' : S.active_stage || 'n_turnaround',
      selectedEdgeId: null,
      fitRequestNonce: s.fitRequestNonce + 1,
    }));
    return true;
  },

  persistLayout: () => {
    StudioAPI.saveGraphLayout(buildPersistPayload(get())).catch(() => {});
  },

  setTransform: (panX, panY, zoom, smooth = false) =>
    set((s) => ({
      panX,
      panY,
      zoom,
      smoothPanNonce: smooth ? s.smoothPanNonce + 1 : s.smoothPanNonce,
    })),

  requestFit: () => set((s) => ({ fitRequestNonce: s.fitRequestNonce + 1 })),

  selectNode: (selectedId) => set({ selectedId, selectedEdgeId: null }),
  selectEdge: (selectedEdgeId) => set({ selectedEdgeId }),

  commitNodePosition: (nodeId, pos) => {
    set((s) => ({
      positions: { ...s.positions, [nodeId]: { x: Math.round(pos.x), y: Math.round(pos.y) } },
    }));
    get().persistLayout();
  },

  createEdge: (fromNode, fromPort, toNode, toPort) => {
    if (!fromNode || !toNode || fromNode === toNode) return { ok: false, reason: 'same' };
    const s = get();
    const exists = s.edges.some(
      (e) => e.from === fromNode && e.fromPort === fromPort && e.to === toNode && e.toPort === toPort,
    );
    if (exists) return { ok: false, reason: 'exists' };

    const srcList = resolvePortsForNode(s.nodePorts, fromNode).outputs;
    const dstList = resolvePortsForNode(s.nodePorts, toNode).inputs;
    const srcMeta = srcList.find((p) => p.id === fromPort) || srcList[0];
    const dstMeta = dstList.find((p) => p.id === toPort) || dstList[0];
    const label = srcMeta?.label || dstMeta?.label || '';
    const newEdge: GraphEdge = {
      id: `e_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      from: fromNode,
      fromPort,
      to: toNode,
      toPort,
      label,
      loop: Boolean(srcMeta && srcMeta.kind === 'control'),
      custom: true,
    };
    set({
      edges: [...s.edges, newEdge],
      edgesCustomized: true,
      selectedEdgeId: newEdge.id,
    });
    get().persistLayout();
    return { ok: true, label };
  },

  removeEdge: (edgeId) => {
    const s = get();
    const next = s.edges.filter((e) => e.id !== edgeId);
    if (next.length === s.edges.length) return false;
    set({
      edges: next,
      edgesCustomized: true,
      selectedEdgeId: s.selectedEdgeId === edgeId ? null : s.selectedEdgeId,
    });
    get().persistLayout();
    return true;
  },

  addPort: (nodeId, dir, label, kind) => {
    const s = get();
    const cur = resolvePortsForNode(s.nodePorts, nodeId);
    const pid = `${dir}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
    const portObj: GraphPort = { id: pid, label, kind: kind || 'any', custom: true };
    const updated: NodePortConfig = {
      inputs: dir === 'in' ? [...cur.inputs, portObj] : [...cur.inputs],
      outputs: dir === 'out' ? [...cur.outputs, portObj] : [...cur.outputs],
    };
    set({
      nodePorts: { ...s.nodePorts, [nodeId]: updated },
      openPopover: null,
    });
    get().persistLayout();
  },

  removePort: (nodeId, portId, dir) => {
    const s = get();
    const cur = resolvePortsForNode(s.nodePorts, nodeId);
    const updated: NodePortConfig = {
      inputs: dir === 'in' ? cur.inputs.filter((p) => p.id !== portId) : cur.inputs,
      outputs: dir === 'out' ? cur.outputs.filter((p) => p.id !== portId) : cur.outputs,
    };
    const nextEdges = s.edges.filter((e) =>
      dir === 'in' ? !(e.to === nodeId && e.toPort === portId) : !(e.from === nodeId && e.fromPort === portId),
    );
    set({
      nodePorts: { ...s.nodePorts, [nodeId]: updated },
      edges: nextEdges,
      edgesCustomized: true,
    });
    get().persistLayout();
  },

  openNodeEditor: (nodeId) => set({ openPopover: 'node', editingNodeId: nodeId }),
  openPortEditor: (nodeId, dir) =>
    set({ openPopover: 'port', portTargetNodeId: nodeId, portDefaultDir: dir }),
  openSkillCatalog: () => set({ openPopover: 'skill' }),
  openSkillRun: (skillId) => set({ openPopover: 'skill_run', activeSkillRunId: skillId }),
  closePopovers: () => set({ openPopover: null }),

  upsertCustomNode: (params) => {
    const s = get();
    const finalCode = params.code.trim() || nextCustomNodeCode(s.customNodes);
    if (params.editingId) {
      const nextCustomNodes = s.customNodes.map((n) =>
        n.id === params.editingId
          ? { ...n, title: params.title, code: finalCode, endpoint: params.endpoint, accent: params.accent }
          : n,
      );
      set({ customNodes: nextCustomNodes, openPopover: null });
      get().persistLayout();
      return params.editingId;
    }

    const nid = `nc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
    const tpl = NODE_TEMPLATES[params.tplKey] || NODE_TEMPLATES.custom;
    const existingPositions = Object.values(s.positions);
    let placeX = 930;
    let placeY = 24;
    if (existingPositions.length > 0) {
      const idx = s.customNodes.length;
      const col = Math.floor(idx / 2);
      const row = idx % 2;
      placeX = 930 + col * 302;
      placeY = row === 0 ? 24 : 318;
      while (existingPositions.some((p) => Math.abs(p.x - placeX) < 120 && Math.abs(p.y - placeY) < 120)) {
        placeY += 72;
        if (placeY > 640) {
          placeY = 24;
          placeX += 302;
        }
      }
    }

    const nextNode: GraphCustomNode = {
      id: nid,
      code: finalCode,
      title: params.title,
      category: tpl.category || 'custom',
      accent: params.accent,
      endpoint: params.endpoint,
      note: '',
    };
    const stamp = Date.now().toString(36);
    const nextPortConfig: NodePortConfig = {
      inputs: params.inName
        ? [{ id: `in_${stamp}`, label: params.inName, kind: tpl.inKind || 'any', custom: true }]
        : [],
      outputs: params.outName
        ? [{ id: `out_${stamp}`, label: params.outName, kind: tpl.outKind || 'any', custom: true }]
        : [],
    };
    set((cur) => ({
      customNodes: [...cur.customNodes, nextNode],
      positions: { ...cur.positions, [nid]: { x: placeX, y: placeY } },
      nodePorts: { ...cur.nodePorts, [nid]: nextPortConfig },
      selectedId: nid,
      openPopover: null,
      fitRequestNonce: cur.fitRequestNonce + 1,
    }));
    get().persistLayout();
    return nid;
  },

  deleteCustomNode: (nodeId) => {
    const s = get();
    if (!s.customNodes.some((n) => n.id === nodeId)) return false;
    const nextPositions = { ...s.positions };
    delete nextPositions[nodeId];
    const nextPorts = { ...s.nodePorts };
    delete nextPorts[nodeId];
    const nextEdges = s.edges.filter((e) => e.from !== nodeId && e.to !== nodeId);
    set({
      customNodes: s.customNodes.filter((n) => n.id !== nodeId),
      positions: nextPositions,
      nodePorts: nextPorts,
      edges: nextEdges,
      edgesCustomized: true,
      selectedId: s.selectedId === nodeId ? 'n_turnaround' : s.selectedId,
      selectedEdgeId: s.selectedEdgeId && !nextEdges.some((e) => e.id === s.selectedEdgeId) ? null : s.selectedEdgeId,
      openPopover: null,
    });
    get().persistLayout();
    return true;
  },

  spawnSkillNode: (spec, opts = {}) => {
    if (!spec?.id) return { nodeId: null, alreadyExists: false };
    const s = get();
    const existing = s.customNodes.find((n) => n.skill_id === spec.id);
    if (existing && !opts.allowDuplicate) {
      set({ selectedId: existing.id, openPopover: null });
      return { nodeId: existing.id, alreadyExists: true };
    }

    const isEn = opts.lang === 'en';
    const idx = typeof opts.offsetIndex === 'number' ? opts.offsetIndex : s.customNodes.length;
    const nodeId = `sk_${spec.id.replace(/^skill_/, '')}_${Date.now().toString(36).slice(-3)}_${idx}`;
    const basePos = opts.pos || {
      x: 40 + (idx % 3) * 320,
      y: 660 + Math.floor(idx / 3) * 245,
    };

    const nextNode: GraphCustomNode = {
      id: nodeId,
      code: spec.code || 'SK',
      title: isEn ? spec.name_en || spec.id : spec.name_zh || spec.id,
      category: spec.category || 'skill',
      accent: spec.accent || '#5b69f5',
      endpoint: spec.skill_docs?.[spec.skill_docs.length - 1]?.short_name || 'SKILL.md',
      note: isEn ? spec.summary_en || '' : spec.summary_zh || '',
      skill_id: spec.id,
      cli_template: spec.cli_template || '',
    };

    const nextPortConfig: NodePortConfig = {
      inputs: (spec.inputs || [{ id: 'in_0', label: 'Asset', dtype: 'mesh' }]).map((p) => ({
        id: p.id,
        label: p.label,
        kind: mapSkillPortKind(p.dtype),
      })),
      outputs: (spec.outputs || [{ id: 'out_0', label: 'Repaired', dtype: 'mesh' }]).map((p) => ({
        id: p.id,
        label: p.label,
        kind: mapSkillPortKind(p.dtype),
      })),
    };

    const addedEdges: GraphEdge[] = [];
    let customized = s.edgesCustomized;
    if (opts.autoConnect !== false) {
      const cf = Array.isArray(spec.connect_from) ? spec.connect_from : null;
      const ct = Array.isArray(spec.connect_to) ? spec.connect_to : null;
      const inPort = nextPortConfig.inputs[0]?.id || 'in_0';
      const outPort = nextPortConfig.outputs[0]?.id || 'out_0';
      if (cf?.[0]) {
        addedEdges.push({
          id: `e_sk_in_${nodeId}`,
          from: cf[0],
          fromPort: cf[1] || 'out_0',
          to: nodeId,
          toPort: inPort,
          label: spec.code || 'SKILL',
          loop: false,
          custom: true,
        });
        customized = true;
      }
      if (ct?.[0]) {
        addedEdges.push({
          id: `e_sk_out_${nodeId}`,
          from: nodeId,
          fromPort: outPort,
          to: ct[0],
          toPort: ct[1] || 'in_0',
          label: 'QA',
          loop: false,
          custom: true,
        });
        customized = true;
      }
    }

    set((cur) => ({
      customNodes: [...cur.customNodes, nextNode],
      positions: { ...cur.positions, [nodeId]: basePos },
      nodePorts: { ...cur.nodePorts, [nodeId]: nextPortConfig },
      edges: [...cur.edges, ...addedEdges],
      edgesCustomized: customized,
      selectedId: nodeId,
      openPopover: opts.deferSave ? cur.openPopover : null,
      fitRequestNonce: opts.deferSave ? cur.fitRequestNonce : cur.fitRequestNonce + 1,
    }));

    if (!opts.deferSave) {
      get().persistLayout();
    }
    return { nodeId, alreadyExists: false };
  },

  installFullRepairChain: (catalog, lang) => {
    const chainIds = ['skill_retopo', 'skill_uv_hd_retex', 'skill_cloth_rig', 'skill_springbone_glb'];
    let added = 0;
    chainIds.forEach((sid, idx) => {
      const spec = catalog.find((c) => c.id === sid);
      if (!spec) return;
      if (get().customNodes.some((n) => n.skill_id === sid)) return;
      const res = get().spawnSkillNode(spec, {
        autoConnect: true,
        deferSave: true,
        pos: { x: 40 + idx * 315, y: 660 },
        offsetIndex: idx,
        lang,
      });
      if (!res.alreadyExists && res.nodeId) added += 1;
    });
    set((cur) => ({ openPopover: null, fitRequestNonce: cur.fitRequestNonce + 1 }));
    get().persistLayout();
    return added;
  },

  resetToDefault: () => {
    set((cur) => ({
      positions: cloneGraphValue(DEFAULT_POSITIONS),
      customNodes: [],
      nodePorts: cloneGraphValue(DEFAULT_PORTS),
      edges: cloneGraphValue(DEFAULT_EDGES),
      edgesCustomized: false,
      selectedEdgeId: null,
      selectedId: 'n_turnaround',
      openPopover: null,
      fitRequestNonce: cur.fitRequestNonce + 1,
    }));
    get().persistLayout();
  },

  resetRuntime: () =>
    set({
      positions: cloneGraphValue(DEFAULT_POSITIONS),
      customNodes: [],
      nodePorts: cloneGraphValue(DEFAULT_PORTS),
      edges: cloneGraphValue(DEFAULT_EDGES),
      edgesCustomized: false,
      hydratedLayout: false,
      selectedId: 'n_turnaround',
      selectedEdgeId: null,
      zoom: 1,
      panX: 0,
      panY: 0,
      smoothPanNonce: 0,
      fitRequestNonce: 0,
      openPopover: null,
      editingNodeId: null,
      portTargetNodeId: null,
      portDefaultDir: 'in',
      activeSkillRunId: null,
    }),
}));

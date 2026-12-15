import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from 'react';
import { useI18n } from '../../i18n/useI18n';
import { useGraphStore } from '../../stores/graphStore';
import { selectActiveStage, useServerStore } from '../../stores/serverStore';
import { useUiStore } from '../../stores/uiStore';
import { GraphEdgeLayer, type ComputedEdgeRender } from './GraphEdgeLayer';
import { GraphNodeCard } from './GraphNodeCard';
import { NodeEditorPopover } from './NodeEditorPopover';
import { PortEditorPopover } from './PortEditorPopover';
import { SkillCatalogPopover } from './SkillCatalogPopover';
import { SkillRepairPopover } from './SkillRepairPopover';
import {
  DEFAULT_POSITIONS,
  buildEdgeGeometry,
  buildNodeModels,
  computeFitTransform,
  fallbackPortPoint,
  getActiveGraphEdges,
  type Point2D,
} from './graphMath';
import { StudioAPI } from '../../transport/studioApi';
import type { CenterMode } from '../../types/studio';
import type { ViewportShader } from '../../stores/uiStore';

interface LinkingSession {
  nodeId: string;
  portId: string;
  dir: 'in' | 'out';
  kind: string;
  label: string;
  isDrag: boolean;
  startClientX: number;
  startClientY: number;
  moved: boolean;
}

export function NodeGraphCanvas() {
  const { lang, t } = useI18n();
  const isEn = lang === 'en';
  const serverState = useServerStore((s) => s.serverState);
  const setServerState = useServerStore((s) => s.setServerState);
  const activeStage = selectActiveStage(serverState);

  const centerMode = useUiStore((s) => s.centerMode);
  const setCenterMode = useUiStore((s) => s.setCenterMode);
  const setRightTab = useUiStore((s) => s.setRightTab);
  const openGlossary = useUiStore((s) => s.openGlossary);
  const setPinMode = useUiStore((s) => s.setPinMode);
  const setShader = useUiStore((s) => s.setShader);
  const setExplode = useUiStore((s) => s.setExplode);
  const setPoseDeg = useUiStore((s) => s.setPoseDeg);
  const requestViewportMesh = useUiStore((s) => s.requestViewportMesh);
  const taBriefDraft = useUiStore((s) => s.taBriefDraft);
  const showToast = useUiStore((s) => s.showToast);

  const positions = useGraphStore((s) => s.positions);
  const customNodes = useGraphStore((s) => s.customNodes);
  const nodePorts = useGraphStore((s) => s.nodePorts);
  const edges = useGraphStore((s) => s.edges);
  const selectedId = useGraphStore((s) => s.selectedId);
  const selectedEdgeId = useGraphStore((s) => s.selectedEdgeId);
  const zoom = useGraphStore((s) => s.zoom);
  const panX = useGraphStore((s) => s.panX);
  const panY = useGraphStore((s) => s.panY);
  const fitRequestNonce = useGraphStore((s) => s.fitRequestNonce);
  const smoothPanNonce = useGraphStore((s) => s.smoothPanNonce);
  const hydrateFromServer = useGraphStore((s) => s.hydrateFromServer);
  const setTransform = useGraphStore((s) => s.setTransform);
  const selectNode = useGraphStore((s) => s.selectNode);
  const selectEdge = useGraphStore((s) => s.selectEdge);
  const commitNodePosition = useGraphStore((s) => s.commitNodePosition);
  const createEdge = useGraphStore((s) => s.createEdge);
  const removeEdge = useGraphStore((s) => s.removeEdge);
  const removePort = useGraphStore((s) => s.removePort);
  const openNodeEditor = useGraphStore((s) => s.openNodeEditor);
  const openPortEditor = useGraphStore((s) => s.openPortEditor);
  const openSkillCatalog = useGraphStore((s) => s.openSkillCatalog);
  const openSkillRun = useGraphStore((s) => s.openSkillRun);
  const deleteCustomNode = useGraphStore((s) => s.deleteCustomNode);
  const resetToDefault = useGraphStore((s) => s.resetToDefault);

  const wrapRef = useRef<HTMLDivElement | null>(null);
  const worldRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const nodesLayerRef = useRef<HTMLDivElement | null>(null);
  const draftPathRef = useRef<SVGPathElement | null>(null);
  const zoomLabelRef = useRef<HTMLSpanElement | null>(null);

  const [hoveredEdgeId, setHoveredEdgeId] = useState<string | null>(null);
  const [computedEdges, setComputedEdges] = useState<ComputedEdgeRender[]>([]);

  // Mutable high-frequency interaction refs — isolated from SSE/React renders (Section 4.2 M5)
  const dragRef = useRef<{
    nodeId: string;
    startClientX: number;
    startClientY: number;
    nodeStartX: number;
    nodeStartY: number;
    curX: number;
    curY: number;
  } | null>(null);

  const panRef = useRef<{
    startClientX: number;
    startClientY: number;
    originX: number;
    originY: number;
    curX: number;
    curY: number;
  } | null>(null);

  const transformRef = useRef({ panX, panY, zoom });
  transformRef.current = { panX, panY, zoom };

  const linkingRef = useRef<LinkingSession | null>(null);
  const hoverDropPortRef = useRef<{ nodeId: string; portId: string; dir: 'in' | 'out' } | null>(null);
  const pointerWorldRef = useRef<Point2D>({ x: 0, y: 0 });
  const smoothTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSmoothNonceRef = useRef<number>(smoothPanNonce);
  const hasAutoFittedRef = useRef(false);
  const lastGraphPresetRef = useRef<string | undefined>(undefined);

  const isVisible = centerMode === 'nodegraph';
  const activeEdges = useMemo(
    () => getActiveGraphEdges(serverState?.workflow_preset, edges),
    [serverState?.workflow_preset, edges],
  );

  useEffect(() => {
    hydrateFromServer(serverState);
  }, [hydrateFromServer, serverState]);

  const models = useMemo(() => {
    if (!serverState) return [];
    return buildNodeModels(serverState, activeStage, customNodes, nodePorts, activeEdges, {
      lang,
      briefDraft: taBriefDraft,
    });
  }, [serverState, activeStage, customNodes, nodePorts, activeEdges, lang, taBriefDraft]);

  const positionsRef = useRef(positions);
  positionsRef.current = positions;
  const edgesRef = useRef(activeEdges);
  edgesRef.current = activeEdges;

  const getPortPointDom = useCallback((nodeId: string, portId: string, side: 'in' | 'out'): Point2D => {
    const world = worldRef.current;
    const z = transformRef.current.zoom || 1;
    if (world) {
      const escN = CSS.escape ? CSS.escape(nodeId) : nodeId;
      const escP = CSS.escape ? CSS.escape(portId) : portId;
      let dot = world.querySelector(`.ng-port-dot[data-nid="${escN}"][data-dir="${side}"][data-pid="${escP}"]`);
      if (!dot) {
        dot = world.querySelector(`.ng-port-dot[data-nid="${escN}"][data-dir="${side}"]`);
      }
      if (dot instanceof HTMLElement) {
        const wRect = world.getBoundingClientRect();
        const dRect = dot.getBoundingClientRect();
        if (wRect.width > 0 && dRect.width > 0) {
          return {
            x: (dRect.left + dRect.width * 0.5 - wRect.left) / z,
            y: (dRect.top + dRect.height * 0.5 - wRect.top) / z,
          };
        }
      }
      const card = world.querySelector(`.ng-node[data-nid="${escN}"]`);
      if (card instanceof HTMLElement && card.offsetWidth > 0) {
        return fallbackPortPoint(nodeId, side, positionsRef.current, card.offsetWidth, card.offsetHeight);
      }
    }
    return fallbackPortPoint(nodeId, side, positionsRef.current);
  }, []);

  const recomputeEdgesState = useCallback(() => {
    const validIds = new Set(models.map((m) => m.id));
    const list: ComputedEdgeRender[] = [];
    for (const edge of activeEdges) {
      if (!validIds.has(edge.from) || !validIds.has(edge.to)) continue;
      const p1 = getPortPointDom(edge.from, edge.fromPort, 'out');
      const p2 = getPortPointDom(edge.to, edge.toPort, 'in');
      const geom = buildEdgeGeometry(p1, p2, Boolean(edge.loop));
      list.push({ edge, d: geom.d, mid: geom.mid });
    }
    setComputedEdges(list);
  }, [activeEdges, getPortPointDom, models]);

  const recomputeEdgesRef = useRef(recomputeEdgesState);
  recomputeEdgesRef.current = recomputeEdgesState;

  // Direct DOM edge geometry refresh during 60fps node drag without triggering React renders
  const syncEdgesDomDuringDrag = useCallback(() => {
    const svg = svgRef.current;
    const world = worldRef.current;
    if (!svg || !world) return;
    for (const edge of edgesRef.current) {
      const p1 = getPortPointDom(edge.from, edge.fromPort, 'out');
      const p2 = getPortPointDom(edge.to, edge.toPort, 'in');
      const geom = buildEdgeGeometry(p1, p2, Boolean(edge.loop));
      const escE = CSS.escape ? CSS.escape(edge.id) : edge.id;
      const vis = svg.querySelector(`[data-visual-eid="${escE}"]`);
      const flow = svg.querySelector(`[data-flow-eid="${escE}"]`);
      const hit = svg.querySelector(`[data-eid="${escE}"]`);
      vis?.setAttribute('d', geom.d);
      flow?.setAttribute('d', geom.d);
      hit?.setAttribute('d', geom.d);
      const pill = world.querySelector(`[data-pill-eid="${escE}"]`);
      if (pill instanceof HTMLElement) {
        pill.style.left = `${Math.round(geom.mid.x)}px`;
        pill.style.top = `${Math.round(geom.mid.y)}px`;
      }
    }
  }, [getPortPointDom]);

  const syncDraftAndPortHighlights = useCallback(() => {
    const layer = nodesLayerRef.current;
    const link = linkingRef.current;
    const hover = hoverDropPortRef.current;
    if (layer) {
      layer.querySelectorAll('.ng-port-dot').forEach((dot) => {
        if (!(dot instanceof HTMLElement)) return;
        const nid = dot.dataset.nid || '';
        const pid = dot.dataset.pid || '';
        const dir = dot.dataset.dir || '';
        const isSource = Boolean(link && link.nodeId === nid && link.portId === pid && link.dir === dir);
        const isCompatible = Boolean(link && link.nodeId !== nid && link.dir !== dir);
        const isDropHover = Boolean(hover && hover.nodeId === nid && hover.portId === pid && hover.dir === dir);
        dot.classList.toggle('is-linking', isSource);
        dot.classList.toggle('is-target-ready', isCompatible);
        dot.classList.toggle('is-drop-hover', isDropHover);
      });
    }

    const draftEl = draftPathRef.current;
    if (draftEl) {
      if (!link) {
        draftEl.classList.add('hidden');
        draftEl.setAttribute('d', '');
      } else {
        const start = getPortPointDom(link.nodeId, link.portId, link.dir);
        const end = pointerWorldRef.current;
        const geom = link.dir === 'out' ? buildEdgeGeometry(start, end, false) : buildEdgeGeometry(end, start, false);
        draftEl.classList.remove('hidden');
        draftEl.setAttribute('d', geom.d);
      }
    }
  }, [getPortPointDom]);

  const clearSmoothPan = useCallback(
    (recompute = false) => {
      if (smoothTimerRef.current) {
        clearTimeout(smoothTimerRef.current);
        smoothTimerRef.current = null;
      }
      worldRef.current?.classList.remove('is-smooth-pan');
      if (recompute) {
        recomputeEdgesRef.current();
      }
    },
    [],
  );

  const applyWorldTransformDom = useCallback(
    (nextPanX: number, nextPanY: number, nextZoom: number, smooth = false) => {
      const world = worldRef.current;
      if (world) {
        if (smooth) {
          world.classList.add('is-smooth-pan');
          if (smoothTimerRef.current) clearTimeout(smoothTimerRef.current);
          smoothTimerRef.current = setTimeout(() => {
            smoothTimerRef.current = null;
            world.classList.remove('is-smooth-pan');
            recomputeEdgesRef.current();
          }, 340);
        } else {
          clearSmoothPan(false);
        }
        world.style.transform = `translate(${nextPanX}px, ${nextPanY}px) scale(${nextZoom})`;
      }
      if (zoomLabelRef.current) {
        zoomLabelRef.current.textContent = `${Math.round(nextZoom * 100)}%`;
      }
    },
    [clearSmoothPan],
  );

  const fitCanvas = useCallback(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const rect = wrap.getBoundingClientRect();
    if (rect.width < 80 || rect.height < 80) return;
    const ids = models.length > 0 ? models.map((m) => m.id) : Object.keys(DEFAULT_POSITIONS);
    const boxes = ids.map((id) => {
      const p = positionsRef.current[id] || DEFAULT_POSITIONS[id] || { x: 40, y: 40 };
      const escN = CSS.escape ? CSS.escape(id) : id;
      const card = worldRef.current?.querySelector(`.ng-node[data-nid="${escN}"]`);
      const w = card instanceof HTMLElement && card.offsetWidth > 0 ? card.offsetWidth : 256;
      const h = card instanceof HTMLElement && card.offsetHeight > 0 ? card.offsetHeight : 235;
      return { x: p.x, y: p.y, width: w, height: h };
    });
    const next = computeFitTransform(rect.width, rect.height, boxes);
    applyWorldTransformDom(next.panX, next.panY, next.zoom, true);
    setTransform(next.panX, next.panY, next.zoom, true);
  }, [applyWorldTransformDom, models, setTransform]);

  useLayoutEffect(() => {
    if (!isVisible) return;
    if (dragRef.current || linkingRef.current?.isDrag) return;
    recomputeEdgesState();
  }, [isVisible, models, activeEdges, positions, panX, panY, zoom, recomputeEdgesState]);

  useEffect(() => {
    const preset = serverState?.workflow_preset;
    if (preset !== lastGraphPresetRef.current) {
      lastGraphPresetRef.current = preset;
      hasAutoFittedRef.current = false;
    }
    if (!isVisible || !models.length) return;
    if (!hasAutoFittedRef.current) {
      hasAutoFittedRef.current = true;
      const raf = requestAnimationFrame(() => fitCanvas());
      return () => cancelAnimationFrame(raf);
    }
    return undefined;
  }, [isVisible, models.length, serverState?.workflow_preset, fitCanvas]);

  useEffect(() => {
    if (!isVisible || fitRequestNonce === 0) return;
    const timer = setTimeout(() => fitCanvas(), 45);
    return () => clearTimeout(timer);
  }, [fitRequestNonce, isVisible, fitCanvas]);

  useEffect(() => {
    const shouldSmooth = smoothPanNonce > 0 && smoothPanNonce !== lastSmoothNonceRef.current;
    lastSmoothNonceRef.current = smoothPanNonce;
    applyWorldTransformDom(panX, panY, zoom, shouldSmooth);
  }, [panX, panY, zoom, smoothPanNonce, applyWorldTransformDom]);

  useEffect(() => {
    return () => {
      if (smoothTimerRef.current) {
        clearTimeout(smoothTimerRef.current);
        smoothTimerRef.current = null;
      }
    };
  }, []);

  const clearLinking = useCallback(() => {
    if (!linkingRef.current) return;
    linkingRef.current = null;
    hoverDropPortRef.current = null;
    syncDraftAndPortHighlights();
  }, [syncDraftAndPortHighlights]);

  const completeLinkTo = useCallback(
    (targetNodeId: string, targetPortId: string, targetDir: 'in' | 'out'): boolean => {
      const link = linkingRef.current;
      if (!link) return false;
      if (link.nodeId === targetNodeId || link.dir === targetDir) return false;
      const res =
        link.dir === 'out'
          ? createEdge(link.nodeId, link.portId, targetNodeId, targetPortId)
          : createEdge(targetNodeId, targetPortId, link.nodeId, link.portId);
      linkingRef.current = null;
      hoverDropPortRef.current = null;
      syncDraftAndPortHighlights();
      if (res.ok) {
        showToast(
          isEn
            ? 'Connected ports'
            : `已连接：${res.label || '自由连线'}（双击或点 × 可断开）`,
        );
      } else if (res.reason === 'exists') {
        showToast(isEn ? 'Link already exists' : '该接入点之间已有连线');
      }
      return res.ok;
    },
    [createEdge, isEn, showToast, syncDraftAndPortHighlights],
  );

  // Global window listeners for linking + canvas panning
  useEffect(() => {
    const onWindowPointerMove = (e: PointerEvent) => {
      if (dragRef.current) {
        const dr = dragRef.current;
        const z = transformRef.current.zoom || 1;
        const nx = Math.round(dr.nodeStartX + (e.clientX - dr.startClientX) / z);
        const ny = Math.round(dr.nodeStartY + (e.clientY - dr.startClientY) / z);
        dr.curX = nx;
        dr.curY = ny;
        positionsRef.current = { ...positionsRef.current, [dr.nodeId]: { x: nx, y: ny } };
        const escN = CSS.escape ? CSS.escape(dr.nodeId) : dr.nodeId;
        const card = worldRef.current?.querySelector(`.ng-node[data-nid="${escN}"]`);
        if (card instanceof HTMLElement) {
          card.style.left = `${nx}px`;
          card.style.top = `${ny}px`;
        }
        syncEdgesDomDuringDrag();
      }

      const wrap = wrapRef.current;
      if (wrap) {
        const rect = wrap.getBoundingClientRect();
        const tState = transformRef.current;
        pointerWorldRef.current = {
          x: (e.clientX - rect.left - tState.panX) / tState.zoom,
          y: (e.clientY - rect.top - tState.panY) / tState.zoom,
        };
      }

      if (linkingRef.current) {
        if (linkingRef.current.isDrag) {
          const dist = Math.hypot(
            e.clientX - linkingRef.current.startClientX,
            e.clientY - linkingRef.current.startClientY,
          );
          if (dist > 5) linkingRef.current.moved = true;
        }
        const hitEl =
          typeof document.elementFromPoint === 'function'
            ? document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.ng-port-dot')
            : null;
        if (
          hitEl instanceof HTMLElement &&
          hitEl.dataset.nid &&
          hitEl.dataset.pid &&
          (hitEl.dataset.dir === 'in' || hitEl.dataset.dir === 'out') &&
          hitEl.dataset.nid !== linkingRef.current.nodeId &&
          hitEl.dataset.dir !== linkingRef.current.dir
        ) {
          hoverDropPortRef.current = {
            nodeId: hitEl.dataset.nid,
            portId: hitEl.dataset.pid,
            dir: hitEl.dataset.dir,
          };
        } else {
          hoverDropPortRef.current = null;
        }
        syncDraftAndPortHighlights();
      }

      if (panRef.current) {
        const nextPanX = Math.round(panRef.current.originX + (e.clientX - panRef.current.startClientX));
        const nextPanY = Math.round(panRef.current.originY + (e.clientY - panRef.current.startClientY));
        panRef.current.curX = nextPanX;
        panRef.current.curY = nextPanY;
        transformRef.current.panX = nextPanX;
        transformRef.current.panY = nextPanY;
        applyWorldTransformDom(nextPanX, nextPanY, transformRef.current.zoom, false);
      }
    };

    const onWindowPointerUp = (e: PointerEvent) => {
      if (dragRef.current) {
        const dr = dragRef.current;
        dragRef.current = null;
        commitNodePosition(dr.nodeId, { x: dr.curX, y: dr.curY });
      }

      if (linkingRef.current && linkingRef.current.isDrag) {
        const hitEl =
          typeof document.elementFromPoint === 'function'
            ? document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.ng-port-dot')
            : null;
        if (
          hitEl instanceof HTMLElement &&
          hitEl.dataset.nid &&
          hitEl.dataset.pid &&
          (hitEl.dataset.dir === 'in' || hitEl.dataset.dir === 'out') &&
          hitEl.dataset.nid !== linkingRef.current.nodeId &&
          hitEl.dataset.dir !== linkingRef.current.dir
        ) {
          completeLinkTo(hitEl.dataset.nid, hitEl.dataset.pid, hitEl.dataset.dir);
        } else if (linkingRef.current.moved) {
          clearLinking();
        } else {
          // Short click without drag -> stay in click-to-connect mode
          linkingRef.current.isDrag = false;
          syncDraftAndPortHighlights();
        }
      }

      if (panRef.current) {
        const finalPanX = panRef.current.curX;
        const finalPanY = panRef.current.curY;
        panRef.current = null;
        wrapRef.current?.classList.remove('is-panning');
        try {
          wrapRef.current?.releasePointerCapture(e.pointerId);
        } catch {
          // ignore if not captured
        }
        setTransform(finalPanX, finalPanY, transformRef.current.zoom, false);
      }
    };

    const onCancelDraftWire = () => clearLinking();

    window.addEventListener('pointermove', onWindowPointerMove);
    window.addEventListener('pointerup', onWindowPointerUp);
    window.addEventListener('studio:cancel-wire', onCancelDraftWire);
    return () => {
      window.removeEventListener('pointermove', onWindowPointerMove);
      window.removeEventListener('pointerup', onWindowPointerUp);
      window.removeEventListener('studio:cancel-wire', onCancelDraftWire);
    };
  }, [
    applyWorldTransformDom,
    clearLinking,
    commitNodePosition,
    completeLinkTo,
    setTransform,
    syncDraftAndPortHighlights,
    syncEdgesDomDuringDrag,
  ]);

  const handleCanvasPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (
      target?.closest('.ng-node') ||
      target?.closest('.ng-hud') ||
      target?.closest('.ng-popover') ||
      target?.closest('.ng-edge-pill')
    ) {
      return;
    }
    if (linkingRef.current) {
      clearLinking();
      return;
    }
    if (selectedEdgeId) {
      selectEdge(null);
    }
    panRef.current = {
      startClientX: e.clientX,
      startClientY: e.clientY,
      originX: transformRef.current.panX,
      originY: transformRef.current.panY,
      curX: transformRef.current.panX,
      curY: transformRef.current.panY,
    };
    wrapRef.current?.classList.add('is-panning');
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // jsdom does not always support setPointerCapture
    }
  };

  const handleCanvasWheel = (e: ReactWheelEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest('.ng-popover')) return;
    const delta = e.deltaY < 0 ? 0.08 : -0.08;
    const nextZoom = Math.max(0.45, Math.min(1.5, Number((transformRef.current.zoom + delta).toFixed(2))));
    transformRef.current.zoom = nextZoom;
    applyWorldTransformDom(transformRef.current.panX, transformRef.current.panY, nextZoom, false);
    setTransform(transformRef.current.panX, transformRef.current.panY, nextZoom, false);
  };

  const handleHeadPointerDown = (e: ReactPointerEvent<HTMLDivElement>, nodeId: string) => {
    if ((e.button !== undefined && e.button !== 0) || (e.target as HTMLElement | null)?.closest('button')) return;
    e.stopPropagation();
    selectNode(nodeId);
    const pos = positions[nodeId] || DEFAULT_POSITIONS[nodeId] || { x: 40, y: 40 };
    dragRef.current = {
      nodeId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      nodeStartX: pos.x,
      nodeStartY: pos.y,
      curX: pos.x,
      curY: pos.y,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // jsdom fallback
    }
  };

  const handleHeadPointerMove = (_e: ReactPointerEvent<HTMLDivElement>, _nodeId: string) => {
    // Handled via window pointermove for 60fps capture-independent dragging
  };

  const handleHeadPointerUp = (_e: ReactPointerEvent<HTMLDivElement>, _nodeId: string) => {
    // Handled via window pointerup
  };

  const handlePortPointerDown = (
    e: ReactPointerEvent<HTMLButtonElement>,
    nodeId: string,
    portId: string,
    dir: 'in' | 'out',
    kind: string,
    label: string,
  ) => {
    if (e.button !== undefined && e.button !== 0) return;
    e.stopPropagation();

    if (linkingRef.current && !linkingRef.current.isDrag) {
      if (
        linkingRef.current.nodeId === nodeId &&
        linkingRef.current.portId === portId &&
        linkingRef.current.dir === dir
      ) {
        clearLinking();
        return;
      }
      if (linkingRef.current.nodeId !== nodeId && linkingRef.current.dir !== dir) {
        completeLinkTo(nodeId, portId, dir);
        return;
      }
    }

    const pt = getPortPointDom(nodeId, portId, dir);
    pointerWorldRef.current = pt;
    linkingRef.current = {
      nodeId,
      portId,
      dir,
      kind,
      label,
      isDrag: true,
      startClientX: e.clientX,
      startClientY: e.clientY,
      moved: false,
    };
    hoverDropPortRef.current = null;
    syncDraftAndPortHighlights();
  };

  const handleNodeAction = (act: string) => {
    if (act.startsWith('mod_stage:')) {
      const [, sid, mode, shaderArg, expStr, poseStr] = act.split(':');
      if (sid) {
        void StudioAPI.selectStage(sid)
          .then(setServerState)
          .catch((err) => showToast(err instanceof Error ? err.message : String(err), true));
      }
      if (shaderArg === 'van') {
        requestViewportMesh('vintage_van');
      } else if (
        shaderArg === 'clay' ||
        shaderArg === 'wire' ||
        shaderArg === 'seam' ||
        shaderArg === 'heat' ||
        shaderArg === 'toon'
      ) {
        setShader(shaderArg as ViewportShader);
      }
      if (expStr !== undefined && expStr !== '') setExplode((Number(expStr) || 0) / 100);
      if (poseStr !== undefined && poseStr !== '') setPoseDeg(Number(poseStr) || 0);
      if (mode === 'nodegraph' || mode === 'turnaround2d' || mode === 'blender_live' || mode === 'viewport3d') {
        setCenterMode(mode as CenterMode);
      }
      return;
    }
    if (act.startsWith('run_skill:') || act.startsWith('view_skill:')) {
      const nodeId = act.split(':')[1];
      const cn = customNodes.find((n) => n.id === nodeId);
      if (cn?.skill_id) openSkillRun(cn.skill_id);
      return;
    }
    if (act.startsWith('add_port:')) {
      openPortEditor(act.slice('add_port:'.length), 'in');
      return;
    }
    if (act.startsWith('edit_node:')) {
      openNodeEditor(act.slice('edit_node:'.length));
      return;
    }
    if (act === 'open_glossary') {
      openGlossary('');
    } else if (act === 'open_2d') {
      setCenterMode('turnaround2d');
      setTimeout(() => document.getElementById('ta-brief')?.focus(), 40);
    } else if (act === 'upload_2d') {
      setCenterMode('turnaround2d');
      document.getElementById('ta-file-input')?.click();
    } else if (act === 'run_3d') {
      const card = document.getElementById('left-modeling-card');
      card?.classList.remove('hidden');
      document.getElementById('btn-mod-submit')?.click();
    } else if (act === 'run_blender') {
      document.getElementById('btn-blender-render')?.click();
    } else if (act === 'open_live') {
      setCenterMode('blender_live');
    } else if (act === 'open_pin') {
      if (activeStage?.kind === 'concept_2d') setCenterMode('turnaround2d');
      else setCenterMode('blender_live');
      setPinMode(true);
    } else if (act === 'open_monitor') {
      setRightTab('stream');
    } else if (act === 'open_gate') {
      setRightTab('gate');
    } else if (act === 'approve_gate') {
      document.getElementById('btn-gate-approve')?.click();
      setRightTab('gate');
    }
  };

  const totalPorts = models.reduce(
    (acc, n) => acc + (n.ports?.inputs?.length || 0) + (n.ports?.outputs?.length || 0),
    0,
  );

  return (
    <div id="panel-nodegraph" className={`stack ${isVisible ? '' : 'hidden'}`.trim()} style={{ flex: 1, gap: 0 }}>
      <div className="sub-bar" style={{ flexWrap: 'wrap', gap: 6 }}>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          <span className="frame-tag frame-tag-accent">NODE GRAPH</span>
          <span id="ng-bar-hint" style={{ fontSize: 12, color: 'var(--fg-secondary)' }}>
            {t('ngBarHint')}
          </span>
        </div>
        <div className="row" style={{ gap: 5, flexWrap: 'wrap' }}>
          <button
            id="btn-ng-add-skill"
            type="button"
            className="btn btn-primary"
            style={{ padding: '3px 9px', fontSize: 11 }}
            onClick={openSkillCatalog}
          >
            {isEn ? '+ Skill Node' : '+ 能力节点 (Skill)'}
          </button>
          <button
            id="btn-ng-add-node"
            type="button"
            className="btn"
            style={{ padding: '3px 9px', fontSize: 11 }}
            onClick={() => openNodeEditor(null)}
          >
            {isEn ? '+ Free Node' : '+ 自由节点'}
          </button>
          <button
            id="btn-ng-add-port"
            type="button"
            className="btn"
            style={{ padding: '3px 8px', fontSize: 11 }}
            onClick={() => openPortEditor(selectedId, 'in')}
          >
            {t('ngAddPort')}
          </button>
          <button
            id="btn-ng-del-edge"
            type="button"
            className={`btn btn-danger ${selectedEdgeId ? '' : 'hidden'}`.trim()}
            style={{ padding: '3px 8px', fontSize: 11 }}
            onClick={() => {
              if (selectedEdgeId && removeEdge(selectedEdgeId)) {
                showToast(isEn ? 'Link disconnected' : '已断开连线');
              }
            }}
          >
            {t('ngDelEdge')}
          </button>
          <span ref={zoomLabelRef} id="ng-zoom-label" className="badge mono" style={{ fontSize: 11 }}>
            {Math.round(zoom * 100)}%
          </span>
          <button
            id="btn-ng-fit"
            type="button"
            className="btn"
            style={{ padding: '3px 8px', fontSize: 11 }}
            onClick={fitCanvas}
          >
            {t('ngFit')}
          </button>
          <button
            id="btn-ng-reset"
            type="button"
            className="btn"
            style={{ padding: '3px 8px', fontSize: 11 }}
            onClick={() => {
              clearLinking();
              resetToDefault();
              showToast(isEn ? 'Node graph reset to default' : '节点、接入点与连线已恢复默认配置');
            }}
          >
            {t('ngReset')}
          </button>
        </div>
      </div>

      <div
        ref={wrapRef}
        id="ng-canvas-wrap"
        className="ng-canvas-wrap"
        onPointerDown={handleCanvasPointerDown}
        onWheel={handleCanvasWheel}
      >
        <div
          ref={worldRef}
          id="ng-world"
          className="ng-world"
          style={{ transform: `translate(${panX}px, ${panY}px) scale(${zoom})` }}
          onTransitionEnd={(e) => {
            if (e.target === worldRef.current && e.propertyName === 'transform') {
              clearSmoothPan(true);
            }
          }}
        >
          <GraphEdgeLayer
            edges={computedEdges}
            models={models}
            selectedId={selectedId}
            selectedEdgeId={selectedEdgeId}
            hoveredEdgeId={hoveredEdgeId}
            draftPathRef={draftPathRef}
            svgRef={svgRef}
            onHoverEdge={setHoveredEdgeId}
            onSelectEdge={(eid) => selectEdge(selectedEdgeId === eid ? null : eid)}
            onRemoveEdge={(eid) => {
              if (removeEdge(eid)) {
                showToast(isEn ? 'Link disconnected' : '已断开连线');
              }
            }}
          />

          <div ref={nodesLayerRef} id="ng-nodes-layer">
            {models.map((n) => (
              <GraphNodeCard
                key={n.id}
                node={n}
                pos={positions[n.id] || DEFAULT_POSITIONS[n.id] || { x: 80, y: 80 }}
                isSelected={selectedId === n.id}
                onSelect={(nid) => {
                  selectNode(nid);
                  const preset = serverState?.workflow_preset;
                  if (
                    (preset === 'modular_7' || preset === 'agent_scratch' || preset === 'gaussian_van') &&
                    serverState?.stages &&
                    Object.prototype.hasOwnProperty.call(serverState.stages, nid) &&
                    serverState.active_stage !== nid
                  ) {
                    void StudioAPI.selectStage(nid)
                      .then(setServerState)
                      .catch(() => {});
                  }
                }}
                onHeadPointerDown={handleHeadPointerDown}
                onHeadPointerMove={handleHeadPointerMove}
                onHeadPointerUp={handleHeadPointerUp}
                onPortPointerDown={handlePortPointerDown}
                onQuickAddPort={(nid, dir) => {
                  selectNode(nid);
                  openPortEditor(nid, dir);
                }}
                onRemovePort={(nid, pid, dir) => {
                  removePort(nid, pid, dir);
                  showToast(isEn ? 'Removed port' : '已移除接入点');
                }}
                onEditNode={(nid) => openNodeEditor(nid)}
                onDeleteNode={(nid) => {
                  if (deleteCustomNode(nid)) {
                    showToast(isEn ? 'Deleted custom node' : '已删除自定义节点');
                  }
                }}
                onAction={handleNodeAction}
              />
            ))}
          </div>
        </div>

        <NodeEditorPopover />
        <PortEditorPopover models={models} />
        <SkillCatalogPopover />
        <SkillRepairPopover />

        <div className="ng-hud mono">
          <span id="ng-hud-stats">
            {isEn
              ? `${models.length} Nodes · ${totalPorts} Ports · ${activeEdges.length} Links · Drag ports to wire · BY GuanXuanCS`
              : `${models.length} 节点 · ${totalPorts} 接入点 · ${activeEdges.length} 连线 · 拖拽端口自由连线 · BY GuanXuanCS`}
          </span>
        </div>
      </div>
    </div>
  );
}

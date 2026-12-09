import { Fragment, type RefObject } from 'react';
import { useI18n } from '../../i18n/useI18n';
import type { GraphEdge } from '../../types/studio';
import { PORT_KIND_COLORS, type GraphNodeModel, type Point2D } from './graphMath';

export interface ComputedEdgeRender {
  edge: GraphEdge;
  d: string;
  mid: Point2D;
}

interface GraphEdgeLayerProps {
  edges: ComputedEdgeRender[];
  models: GraphNodeModel[];
  selectedId: string;
  selectedEdgeId: string | null;
  hoveredEdgeId: string | null;
  draftPathRef: RefObject<SVGPathElement | null>;
  svgRef: RefObject<SVGSVGElement | null>;
  onHoverEdge: (edgeId: string | null) => void;
  onSelectEdge: (edgeId: string) => void;
  onRemoveEdge: (edgeId: string) => void;
}

export function GraphEdgeLayer({
  edges,
  models,
  selectedId,
  selectedEdgeId,
  hoveredEdgeId,
  draftPathRef,
  svgRef,
  onHoverEdge,
  onSelectEdge,
  onRemoveEdge,
}: GraphEdgeLayerProps) {
  const { lang } = useI18n();
  const isEn = lang === 'en';

  const statusById = Object.fromEntries(models.map((m) => [m.id, m.status]));
  const modelById = Object.fromEntries(models.map((m) => [m.id, m]));

  const selectedEdgeItem = selectedEdgeId ? edges.find((item) => item.edge.id === selectedEdgeId) || null : null;

  return (
    <>
      <svg id="ng-svg" ref={svgRef} className="ng-svg">
        {edges.map(({ edge, d }) => {
          const isSelected = selectedEdgeId === edge.id;
          const isHover = hoveredEdgeId === edge.id;
          const isHi = selectedId === edge.from || selectedId === edge.to;
          const isDone = statusById[edge.from] === 'done' && !edge.loop;
          const isFlow = statusById[edge.from] === 'running' || statusById[edge.to] === 'running';
          const srcPorts = modelById[edge.from]?.ports.outputs || [];
          const srcMeta = srcPorts.find((p) => p.id === edge.fromPort) || srcPorts[0];
          const edgeColor = (srcMeta?.kind && PORT_KIND_COLORS[srcMeta.kind]) || '';

          const cls = ['ng-edge'];
          if (isSelected) cls.push('is-selected');
          else if (isHover || isHi) cls.push('is-highlight');
          if (isDone && !isSelected) cls.push('is-done');
          if (edge.loop) cls.push('is-loop');

          const tip = isEn
            ? edge.label
              ? `${edge.label} (Click to select / Double-click to unlink)`
              : 'Click to select / Double-click to unlink'
            : edge.label
              ? `${edge.label}（单击选中 / 双击断开）`
              : '单击选中 / 双击断开';

          return (
            <Fragment key={edge.id}>
              <path
                className={cls.join(' ')}
                data-visual-eid={edge.id}
                d={d}
                style={!isSelected && !isDone && edgeColor ? { stroke: edgeColor, opacity: 0.86 } : undefined}
              />
              {(isFlow || (isHi && isDone)) && <path className="ng-edge-flow" data-flow-eid={edge.id} d={d} />}
              <path
                className="ng-edge-hit"
                data-eid={edge.id}
                d={d}
                onPointerEnter={() => onHoverEdge(edge.id)}
                onPointerLeave={() => onHoverEdge(null)}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectEdge(edge.id);
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  onRemoveEdge(edge.id);
                }}
              >
                <title>{tip}</title>
              </path>
            </Fragment>
          );
        })}
        <path ref={draftPathRef} className="ng-edge-draft hidden" d="" />
      </svg>

      <div id="ng-edge-controls" className="ng-edge-controls">
        {selectedEdgeItem && (
          <div
            className="ng-edge-pill"
            data-pill-eid={selectedEdgeItem.edge.id}
            style={{
              left: `${Math.round(selectedEdgeItem.mid.x)}px`,
              top: `${Math.round(selectedEdgeItem.mid.y)}px`,
            }}
          >
            <span>{selectedEdgeItem.edge.label || 'Link'}</span>
            <button
              type="button"
              className="ng-edge-pill-del"
              data-del-eid={selectedEdgeItem.edge.id}
              title={isEn ? 'Disconnect link' : '断开连线'}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onRemoveEdge(selectedEdgeItem.edge.id);
              }}
            >
              {isEn ? '✕ Unlink' : '✕ 断开'}
            </button>
          </div>
        )}
      </div>
    </>
  );
}

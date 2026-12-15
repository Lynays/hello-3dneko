import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react';
import { useI18n } from '../../i18n/useI18n';
import { resolveMediaUrl } from '../../transport/urlResolver';
import type { GraphPort } from '../../types/studio';
import { PORT_KIND_COLORS, type GraphNodeModel, type Point2D } from './graphMath';

interface GraphNodeCardProps {
  node: GraphNodeModel;
  pos: Point2D;
  isSelected: boolean;
  onSelect: (nodeId: string) => void;
  onHeadPointerDown: (e: ReactPointerEvent<HTMLDivElement>, nodeId: string) => void;
  onHeadPointerMove: (e: ReactPointerEvent<HTMLDivElement>, nodeId: string) => void;
  onHeadPointerUp: (e: ReactPointerEvent<HTMLDivElement>, nodeId: string) => void;
  onPortPointerDown: (
    e: ReactPointerEvent<HTMLButtonElement>,
    nodeId: string,
    portId: string,
    dir: 'in' | 'out',
    kind: string,
    label: string,
  ) => void;
  onQuickAddPort: (nodeId: string, dir: 'in' | 'out') => void;
  onRemovePort: (nodeId: string, portId: string, dir: 'in' | 'out') => void;
  onEditNode: (nodeId: string) => void;
  onDeleteNode: (nodeId: string) => void;
  onAction: (act: string) => void;
}

export function GraphNodeCard({
  node,
  pos,
  isSelected,
  onSelect,
  onHeadPointerDown,
  onHeadPointerMove,
  onHeadPointerUp,
  onPortPointerDown,
  onQuickAddPort,
  onRemovePort,
  onEditNode,
  onDeleteNode,
  onAction,
}: GraphNodeCardProps) {
  const { lang } = useI18n();
  const isEn = lang === 'en';

  const cls = ['ng-node'];
  if (isSelected) cls.push('is-selected');
  if (node.isActiveStage) cls.push('is-active-stage');
  if (node.status === 'running') cls.push('is-running');
  if (node.status === 'ready') cls.push('is-ready');
  if (node.status === 'done') cls.push('is-done');
  if (node.isCustom) cls.push('is-custom');

  const badgeCls =
    node.status === 'done'
      ? 'badge-ok'
      : node.status === 'ready'
        ? 'badge-ready'
        : node.status === 'running' || node.status === 'review'
          ? 'badge-warn'
          : '';

  const renderPortList = (list: GraphPort[], dir: 'in' | 'out') => {
    const isIn = dir === 'in';
    const addLabel = isEn ? (isIn ? '+ In' : '+ Out') : isIn ? '+ 入' : '+ 出';
    const addTip = isEn
      ? isIn
        ? 'Add input port'
        : 'Add output port'
      : isIn
        ? '为此节点添加输入接入点'
        : '为此节点添加输出接入点';

    return (
      <>
        {list.map((p) => {
          const col = PORT_KIND_COLORS[p.kind || 'any'] || PORT_KIND_COLORS.any;
          const tip = isEn
            ? isIn
              ? `Input Port: ${p.label} (drag or click to wire)`
              : `Output Port: ${p.label} (drag or click to wire)`
            : isIn
              ? `输入接入点：${p.label}（拖拽或点击连线）`
              : `输出接入点：${p.label}（拖拽或点击拉出连线）`;

          return (
            <div key={p.id} className={`ng-port-item ${isIn ? 'ng-port-item-in' : 'ng-port-item-out'}`}>
              <button
                type="button"
                className="ng-port-dot"
                style={{ '--port-color': col } as CSSProperties}
                data-nid={node.id}
                data-pid={p.id}
                data-dir={dir}
                data-kind={p.kind || 'any'}
                data-label={p.label}
                title={tip}
                onPointerDown={(e) => onPortPointerDown(e, node.id, p.id, dir, p.kind || 'any', p.label)}
              />
              <span className="ng-port-name" title={p.label}>
                {p.label}
              </span>
              <button
                type="button"
                className="ng-port-rm"
                data-rm-port={`${node.id}|${p.id}|${dir}`}
                title={isEn ? 'Remove port' : '删除此接入点'}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  onRemovePort(node.id, p.id, dir);
                }}
              >
                ×
              </button>
            </div>
          );
        })}
        <button
          type="button"
          className="ng-port-add-mini"
          data-quick-port={`${node.id}|${dir}`}
          title={addTip}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onQuickAddPort(node.id, dir);
          }}
        >
          {addLabel}
        </button>
      </>
    );
  };

  return (
    <div
      className={cls.join(' ')}
      data-nid={node.id}
      style={{ left: `${pos.x}px`, top: `${pos.y}px` }}
      onPointerDown={(e) => {
        if ((e.target as HTMLElement | null)?.closest('button')) return;
        onSelect(node.id);
      }}
    >
      <div
        className="ng-node-head"
        data-drag={node.id}
        onPointerDown={(e) => onHeadPointerDown(e, node.id)}
        onPointerMove={(e) => onHeadPointerMove(e, node.id)}
        onPointerUp={(e) => onHeadPointerUp(e, node.id)}
      >
        <div className="row" style={{ gap: 5, minWidth: 0, flex: 1 }}>
          <span className="ng-node-accent" style={{ background: node.accent }} />
          <span className="frame-tag" style={{ padding: '0 5px' }}>
            {node.code}
          </span>
          <span className="ng-node-title" title={node.title}>
            {node.title}
          </span>
        </div>
        <div className="ng-node-head-tools">
          {node.isCustom ? (
            <>
              <button
                type="button"
                className="ng-node-icon-btn"
                data-edit-node={node.id}
                title={isEn ? 'Edit Node' : '编辑节点'}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  onEditNode(node.id);
                }}
              >
                ✎
              </button>
              <button
                type="button"
                className="ng-node-icon-btn is-danger"
                data-del-node={node.id}
                title={isEn ? 'Delete Node' : '删除节点'}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  onDeleteNode(node.id);
                }}
              >
                ✕
              </button>
            </>
          ) : (
            <>
              {node.isActiveStage ? <span className="ng-active-pill">ACTIVE</span> : null}
              <span className={`badge ${badgeCls} mono`.trim()} style={{ fontSize: 10, padding: '1px 6px' }}>
                {node.statusText}
              </span>
            </>
          )}
        </div>
      </div>

      <div className="ng-ports-grid">
        <div className="ng-ports-col ng-ports-col-in">{renderPortList(node.ports.inputs || [], 'in')}</div>
        <div className="ng-ports-col ng-ports-col-out">{renderPortList(node.ports.outputs || [], 'out')}</div>
      </div>

      <div className="ng-node-body">
        {node.thumb && (
          <img
            className="ng-node-thumb"
            src={resolveMediaUrl(node.thumb)}
            alt={node.title}
            draggable={false}
          />
        )}
        {node.endpoint && (
          <div className="ng-node-endpoint" title={node.endpoint}>
            {node.endpoint}
          </div>
        )}
        {typeof node.progress === 'number' && (
          <div style={{ height: 4, background: 'var(--border)', borderRadius: 999, overflow: 'hidden' }}>
            <div
              style={{
                width: `${Math.max(0, Math.min(100, node.progress))}%`,
                height: '100%',
                background: 'var(--primary)',
              }}
            />
          </div>
        )}
        {node.rows.map(([k, v], idx) => (
          <div key={`${k}_${idx}`} className="ng-node-kv">
            <span className="muted-text">{k}</span>
            <span className="mono" style={{ color: 'var(--fg)' }}>
              {v}
            </span>
          </div>
        ))}
      </div>

      <div className="ng-node-actions">
        {node.actions.map((a) => (
          <button
            key={a.act}
            type="button"
            data-nact={a.act}
            className={`btn ${a.primary ? 'btn-primary' : ''}`.trim()}
            onClick={(e) => {
              e.stopPropagation();
              onAction(a.act);
            }}
          >
            {a.label}
          </button>
        ))}
      </div>
    </div>
  );
}

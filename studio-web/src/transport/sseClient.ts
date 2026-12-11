import type { SSEEventMap } from '../types/studio';
import { resolveSseUrl } from './urlResolver';

export type SSEHandlers = {
  onOpen?: () => void;
  onError?: (err: Event) => void;
} & {
  [K in keyof SSEEventMap]?: (payload: SSEEventMap[K]) => void;
};

const SSE_EVENTS: ReadonlyArray<keyof SSEEventMap> = [
  'state',
  'render_complete',
  'log',
  'mcp_activity',
  'job',
  'turnaround_ready',
];

export function connectStudioSSE(handlers: SSEHandlers = {}): () => void {
  const es = new EventSource(resolveSseUrl('/api/events'));
  if (handlers.onOpen) es.onopen = handlers.onOpen;
  if (handlers.onError) es.onerror = handlers.onError;

  for (const evt of SSE_EVENTS) {
    const handler = handlers[evt];
    if (typeof handler !== 'function') continue;
    es.addEventListener(evt, (ev) => {
      const msg = ev as MessageEvent<string>;
      try {
        const parsed = msg.data ? JSON.parse(msg.data) : null;
        (handler as (payload: unknown) => void)(parsed);
      } catch {
        (handler as (payload: unknown) => void)(null);
      }
    });
  }

  return () => {
    es.close();
  };
}

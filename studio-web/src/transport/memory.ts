import { api } from './studioApi';

export type Layer = 'craft' | 'rework' | 'taste' | 'desk';
export type Scope = 'unit' | 'character' | 'project' | 'style' | 'profile';
export interface Draft {
  layer: Layer;
  scope: Scope;
  feature: string;
  body: string;
  ticket?: string;
  proposal?: string;
  restored?: number;
}
export interface Head extends Draft {
  seq: number;
  kind: 'put' | 'revoke';
}
type Ticket = { id: string; part: string; note: string; resolution?: string };
export interface Revision {
  seq: number;
  kind: Head['kind'];
  recorded: string;
  body: string;
  proof: { ticket?: Ticket; asset?: string; missing?: boolean; restored?: number; proposal?: Draft };
}
export interface MemoryView {
  enabled: true;
  version: string;
  stopped: boolean;
  learning: boolean;
  suggestion: { candidate: string; support: number; total: number } | null;
  source: { title: string; unit: string; tickets: Ticket[] };
  ctx: { part: string; style: string };
  active: Pick<Head, 'seq' | 'layer' | 'scope' | 'feature' | 'body'>[];
  heads: Head[];
  excluded: number[];
  inbox: (Draft & { id: string; version?: string; context?: MemoryView['ctx'] })[];
  run: string;
  tip: number | null;
  branches: { run: string; tip: number }[];
  points: { checkpoint: number; recorded: string; run: string }[];
  resume: {
    checkpoint: number | null;
    holds: string[];
    new: number[];
    retired: number[];
    state: Partial<Record<'goal' | 'cursor' | 'next', string>>;
  } | null;
}
export type MemoryState = MemoryView | { enabled: false };

export const memoryRequest = <T = MemoryView>(op: string, data: object = {}) =>
  api<T>('/api/memory', { method: 'POST', body: JSON.stringify({ op, ...data }) });

export const importMemoryGlb = (file: File) =>
  api<MemoryView>('/api/memory/import', {
    method: 'POST', body: file, headers: { 'Content-Type': 'model/gltf-binary' },
  });

import { getApiBaseUrl, getSessionAuth } from './apiBase';

function joinBase(path: string): string {
  if (!path) return getApiBaseUrl() || '/';
  if (/^(?:https?:|data:|blob:)/i.test(path)) return path;
  const base = getApiBaseUrl();
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return base ? `${base}${normalized}` : normalized;
}

function appendQueryAuth(url: string, sessionAuth: string): string {
  if (!sessionAuth) return url;
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}token=${encodeURIComponent(sessionAuth)}`;
}

export function resolveApiUrl(path: string): string {
  return joinBase(path);
}

export function resolveSseUrl(path = '/api/events'): string {
  return appendQueryAuth(joinBase(path), getSessionAuth());
}

export function resolveMediaUrl(path: string): string {
  if (!path) return '';
  if (/^(?:data:|blob:)/i.test(path)) return path;
  const resolved = joinBase(path);
  const auth = getSessionAuth();
  if (!auth) return resolved;
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  if (
    normalizedPath.startsWith('/api/renders/') ||
    normalizedPath.startsWith('/api/workspace/media/')
  ) {
    return appendQueryAuth(resolved, auth);
  }
  return resolved;
}

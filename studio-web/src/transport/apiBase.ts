export interface TransportConfig {
  baseUrl: string;
  sessionAuth: string;
}

let _baseUrl = '';
let _sessionAuth = '';

export function configureTransport(config: Partial<TransportConfig>): void {
  if (typeof config.baseUrl === 'string') {
    _baseUrl = config.baseUrl.replace(/\/+$/, '');
  }
  if (typeof config.sessionAuth === 'string') {
    _sessionAuth = config.sessionAuth.trim();
  }
}

export function resetTransport(): void {
  _baseUrl = '';
  _sessionAuth = '';
}

export function getApiBaseUrl(): string {
  return _baseUrl;
}

export function getSessionAuth(): string {
  return _sessionAuth;
}

export function buildAuthHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { ...(extra || {}) };
  if (_sessionAuth) {
    headers['X-Studio-Token'] = _sessionAuth;
  }
  return headers;
}

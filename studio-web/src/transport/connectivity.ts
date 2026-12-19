import type { StudioAPI } from './studioApi';

type ProviderResult = Awaited<ReturnType<typeof StudioAPI.verifyModeling>>;
type McpResult = Awaited<ReturnType<typeof StudioAPI.verifyMcp>>;

export function providerMessage(result: ProviderResult, en: boolean) {
  if (!en) return result.message;
  if (result.ok && result.verified) {
    if (result.check_scope === 'local_cli') return 'Local CLI started. Cloud access was not tested.';
    if (result.check_scope === 'http') return 'HTTP HEAD succeeded. Generation access was not tested.';
    return 'The provider accepted a read-only request.';
  }
  const reason: Record<string, string> = {
    missing_credentials: 'Check your credentials, endpoint or local CLI path.',
    auth_error: 'The provider rejected the credentials or permissions.',
    protocol_error: 'Unexpected endpoint or response format.',
    unverified: 'The service replied but access could not be confirmed.',
    cli_error: 'The local CLI failed to start.',
    invalid_config: 'Check the Hyper3D executable path.',
  };
  return (reason[result.status] || 'Connection failed or timed out.') +
    (result.http_status ? ` (HTTP ${result.http_status})` : '');
}

export function mcpMessage(result: McpResult, en: boolean) {
  if (!en) return result.reply;
  if (!result.studio_port_ok) return 'Studio MCP handshake failed.';
  const host = result.external_host_connected ? 'Recent host activity.' : 'No recent host activity.';
  const target = result.target;
  if (target.verified) return `MCP handshake succeeded (${target.tool_count} tools). ${host}`;
  const reasons: Record<string, string> = {
    configured_stdio: 'stdio configuration found. The process was not started.',
    command_missing: 'The configured stdio command is missing.',
    not_configured: 'No matching host configuration. Check the name or enter an HTTP URL.',
    auth_error: 'MCP authentication failed.',
    protocol_error: 'MCP handshake or tool listing failed.',
    invalid_url: 'Enter an HTTP(S) URL without credentials or a query string.',
    not_checked: `Studio MCP is ready (${result.studio_tool_count} tools).`,
  };
  return `${reasons[target.status] || 'Could not connect to the target MCP server.'} ${host}`;
}

"""Discovery and handshake helpers for Studio's BYOA integrations."""

from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import time
import urllib.error
import urllib.parse
import urllib.request
from collections.abc import Callable
from pathlib import Path
from typing import TYPE_CHECKING, Any

from pipeline.config import REPO_ROOT, now_iso
from pipeline.guards import redact_secrets

if TYPE_CHECKING:
    from pipeline.studio_server import StudioStateManager


def _detect_cli(candidates: tuple[str, ...]) -> str:
    for name in candidates:
        found = shutil.which(name)
        if found:
            return found
    return ""


def _sanitize_exe_label(path_str: str) -> str:
    if not path_str:
        return "not found"
    return Path(path_str).name


def _dedupe_models(items: list[str], limit: int = 16) -> list[str]:
    seen: set[str] = set()
    out: list[str] = []
    for raw in items:
        val = str(raw or "").strip()
        if not val or val in seen:
            continue
        seen.add(val)
        out.append(val)
        if len(out) >= limit:
            break
    return out


def _sanitize_url_no_query(raw_url: str) -> str:
    cleaned = str(raw_url or "").strip()
    if not cleaned:
        return ""
    parsed = urllib.parse.urlparse(cleaned)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        return ""
    # Strip any embedded credentials or query tokens before display/probing metadata
    host_port = parsed.hostname or ""
    if parsed.port:
        host_port = f"{host_port}:{parsed.port}"
    return redact_secrets(f"{parsed.scheme}://{host_port}{parsed.path or ''}")


def _parse_mcp_json_or_sse(raw_bytes: bytes) -> dict[str, Any] | None:
    text = raw_bytes.decode("utf-8", errors="replace").strip()
    if not text:
        return None
    try:
        parsed = json.loads(text)
        return parsed if isinstance(parsed, dict) else None
    except ValueError:
        pass
    # Streamable HTTP MCP servers may reply with `data: {...}` SSE frames
    for line in text.splitlines():
        s = line.strip()
        if s.startswith("data:"):
            payload = s[5:].strip()
            if not payload or payload == "[DONE]":
                continue
            try:
                parsed = json.loads(payload)
                if isinstance(parsed, dict):
                    return parsed
            except ValueError:
                continue
    return None


def probe_http_mcp_endpoint(
    url: str,
    *,
    timeout: float = 6.0,
    extra_headers: dict[str, str] | None = None,
) -> dict[str, Any]:
    """Actively probe an HTTP/Streamable-HTTP MCP server via JSON-RPC 2.0 initialize & tools/list."""
    t0 = time.perf_counter()
    cleaned = str(url or "").strip()
    parsed = urllib.parse.urlparse(cleaned)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        return {
            "ok": False,
            "status": "invalid_url",
            "latency_ms": 0.0,
            "endpoint": redact_secrets(cleaned),
            "message": "MCP HTTP 地址无效，应为 http:// 或 https:// 开头。",
        }

    base_headers = {
        "Content-Type": "application/json",
        "Accept": "application/json, text/event-stream",
    }
    if extra_headers:
        base_headers.update(extra_headers)

    def _rpc(payload: dict[str, Any], session_id: str = "") -> tuple[int, dict[str, Any] | None, str]:
        hdrs = dict(base_headers)
        if session_id:
            hdrs["Mcp-Session-Id"] = session_id
        req = urllib.request.Request(
            cleaned,
            data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
            method="POST",
            headers=hdrs,
        )
        with urllib.request.urlopen(req, timeout=max(1.5, float(timeout))) as resp:
            code = getattr(resp, "status", 200)
            sid = resp.headers.get("Mcp-Session-Id") or resp.headers.get("mcp-session-id") or session_id
            raw = resp.read(262144)
            return code, _parse_mcp_json_or_sse(raw), sid

    try:
        code, init_resp, sid = _rpc(
            {
                "jsonrpc": "2.0",
                "id": "studio-mcp-probe-init",
                "method": "initialize",
                "params": {
                    "protocolVersion": "2024-11-05",
                    "capabilities": {},
                    "clientInfo": {"name": "hello-3dneko-studio-probe", "version": "0.3"},
                },
            }
        )
        if not isinstance(init_resp, dict) or init_resp.get("jsonrpc") != "2.0" or "error" in init_resp:
            err_msg = (
                str((init_resp or {}).get("error", {}).get("message") or "非有效 MCP JSON-RPC 2.0 响应")
                if isinstance(init_resp, dict)
                else "响应体不是有效的 MCP JSON-RPC 2.0"
            )
            return {
                "ok": False,
                "status": "protocol_error",
                "http_status": code,
                "latency_ms": round((time.perf_counter() - t0) * 1000.0, 1),
                "endpoint": _sanitize_url_no_query(cleaned),
                "message": redact_secrets(f"MCP initialize 协议校验失败：{err_msg}"),
            }

        server_info = (init_resp.get("result") or {}).get("serverInfo") or {}
        tool_count = 0
        try:
            _, list_resp, _ = _rpc(
                {"jsonrpc": "2.0", "id": "studio-mcp-probe-tools", "method": "tools/list", "params": {}},
                session_id=sid,
            )
            tools = (list_resp or {}).get("result", {}).get("tools")
            if isinstance(tools, list):
                tool_count = len(tools)
        except Exception:
            pass

        ms = round((time.perf_counter() - t0) * 1000.0, 1)
        sname = str(server_info.get("name") or "")
        sver = str(server_info.get("version") or "")
        return {
            "ok": True,
            "status": "ok",
            "http_status": code,
            "latency_ms": ms,
            "endpoint": _sanitize_url_no_query(cleaned),
            "server_name": sname,
            "server_version": sver,
            "tool_count": tool_count,
            "message": f"HTTP MCP 实测连通（{ms} ms · {sname or 'MCP'} · {tool_count} 个工具）。",
        }
    except urllib.error.HTTPError as exc:
        ms = round((time.perf_counter() - t0) * 1000.0, 1)
        st = "auth_error" if exc.code in (401, 403) else "unreachable"
        return {
            "ok": False,
            "status": st,
            "http_status": exc.code,
            "latency_ms": ms,
            "endpoint": _sanitize_url_no_query(cleaned),
            "message": redact_secrets(f"MCP 端口返回 HTTP {exc.code}：{exc.reason}"),
        }
    except (urllib.error.URLError, OSError, ValueError) as exc:
        return {
            "ok": False,
            "status": "unreachable",
            "latency_ms": round((time.perf_counter() - t0) * 1000.0, 1),
            "endpoint": _sanitize_url_no_query(cleaned),
            "message": redact_secrets(f"无法连接 MCP 端口 ({_sanitize_url_no_query(cleaned)})：{exc}"),
        }


def discover_local_mcp_servers(home_dir: Path | None = None) -> list[dict[str, Any]]:
    """Safely discover MCP server entries registered in local AI host configs (zero secrets read)."""
    home = Path(home_dir) if home_dir is not None else Path.home()
    found: list[dict[str, Any]] = []
    seen: set[tuple[str, str]] = set()

    def _add(host: str, name: str, *, transport: str, url: str = "", command: str = "") -> None:
        sname = str(name or "").strip()
        if not sname:
            return
        key = (host, sname.lower())
        if key in seen:
            return
        seen.add(key)
        clean_cmd = str(command or "").strip()
        cmd_avail = False
        if clean_cmd:
            cmd_avail = bool(shutil.which(clean_cmd) or Path(clean_cmd).is_file())
        found.append(
            {
                "host": host,
                "name": sname,
                "transport": transport,
                "url": _sanitize_url_no_query(url) if url else "",
                "command_label": Path(clean_cmd).name if clean_cmd else "",
                "command_available": cmd_avail,
            }
        )

    def _scan_json_mcp_map(host: str, cfg_path: Path) -> None:
        if not cfg_path.is_file():
            return
        try:
            data = json.loads(cfg_path.read_text(encoding="utf-8", errors="ignore"))
        except Exception:
            return
        if not isinstance(data, dict):
            return
        servers = data.get("mcpServers") or data.get("mcp_servers")
        if not isinstance(servers, dict):
            return
        for sname, cfg in servers.items():
            if not isinstance(cfg, dict):
                continue
            if cfg.get("disabled") is True:
                continue
            url = str(cfg.get("serverUrl") or cfg.get("url") or cfg.get("httpUrl") or "").strip()
            cmd = str(cfg.get("command") or "").strip()
            if url:
                _add(host, str(sname), transport="http", url=url)
            elif cmd:
                _add(host, str(sname), transport="stdio", command=cmd)

    # 1. Codex CLI (~/.codex/config.toml: [mcp_servers.<name>])
    codex_cfg = home / ".codex" / "config.toml"
    if codex_cfg.is_file():
        try:
            txt = codex_cfg.read_text(encoding="utf-8", errors="ignore")
            current_name = ""
            current_url = ""
            current_cmd = ""
            current_disabled = False

            def _flush_codex() -> None:
                if current_name and not current_disabled:
                    if current_url:
                        _add("codex", current_name, transport="http", url=current_url)
                    elif current_cmd:
                        _add("codex", current_name, transport="stdio", command=current_cmd)

            for raw_line in txt.splitlines():
                line = raw_line.strip()
                if not line or line.startswith("#"):
                    continue
                m_sec = re.match(r'^\[([^\]]+)\]\s*$', line)
                if m_sec:
                    _flush_codex()
                    sec = m_sec.group(1).strip()
                    m_mcp = re.match(r'^mcp_servers\.["\']?([A-Za-z0-9._-]+)["\']?$', sec)
                    current_name = m_mcp.group(1) if m_mcp else ""
                    current_url = ""
                    current_cmd = ""
                    current_disabled = False
                    continue
                if not current_name:
                    continue
                m_url = re.match(r'^url\s*=\s*["\']([^"\']+)["\']', line)
                if m_url:
                    current_url = m_url.group(1)
                    continue
                m_cmd = re.match(r'^command\s*=\s*["\']([^"\']+)["\']', line)
                if m_cmd:
                    current_cmd = m_cmd.group(1)
                    continue
                if re.match(r'^enabled\s*=\s*false\b', line, re.IGNORECASE):
                    current_disabled = True
            _flush_codex()
        except Exception:
            pass

    # 2. JSON-based hosts (Claude Code / Cursor / Gemini CLI / Antigravity)
    _scan_json_mcp_map("claude", home / ".claude.json")
    _scan_json_mcp_map("claude", home / ".claude" / "settings.json")
    _scan_json_mcp_map("cursor", home / ".cursor" / "mcp.json")
    _scan_json_mcp_map("gemini", home / ".gemini" / "settings.json")
    _scan_json_mcp_map("antigravity", home / ".gemini" / "antigravity" / "mcp_config.json")
    return found


def _probe_local_models() -> dict[str, list[str]]:
    """Safely discover locally configured CLI models without reading any secrets/tokens."""
    home = Path.home()
    probed: dict[str, list[str]] = {"codex_cli": [], "claude_cli": [], "gemini_cli": []}

    # 1. Codex CLI (~/.codex/config.toml & optional model_catalog_json)
    codex_cfg = home / ".codex" / "config.toml"
    codex_found: list[str] = []
    if os.environ.get("OPENAI_MODEL"):
        codex_found.append(os.environ["OPENAI_MODEL"])
    if codex_cfg.is_file():
        try:
            txt = codex_cfg.read_text(encoding="utf-8", errors="ignore")
            m_default = re.search(r'(?m)^\s*model\s*=\s*["\']([^"\']+)["\']', txt)
            if m_default:
                codex_found.append(m_default.group(1))
            m_cat = re.search(r'(?m)^\s*model_catalog_json\s*=\s*["\']([^"\']+)["\']', txt)
            if m_cat:
                cat_path = Path(m_cat.group(1))
                if cat_path.is_file():
                    cat_data = json.loads(cat_path.read_text(encoding="utf-8", errors="ignore"))
                    entries = cat_data.get("models", []) if isinstance(cat_data, dict) else []
                    for entry in entries:
                        if isinstance(entry, dict):
                            slug = entry.get("slug") or entry.get("id") or entry.get("name")
                            if slug:
                                codex_found.append(str(slug))
                        elif isinstance(entry, str):
                            codex_found.append(entry)
        except Exception:
            pass
    probed["codex_cli"] = _dedupe_models(codex_found, limit=12)

    # 2. Claude Code CLI (~/.claude/settings.json & env model keys only)
    claude_found: list[str] = []
    for env_k in ("ANTHROPIC_MODEL", "ANTHROPIC_DEFAULT_OPUS_MODEL", "ANTHROPIC_DEFAULT_SONNET_MODEL", "ANTHROPIC_DEFAULT_HAIKU_MODEL"):
        if os.environ.get(env_k):
            claude_found.append(os.environ[env_k])
    claude_cfg = home / ".claude" / "settings.json"
    if claude_cfg.is_file():
        try:
            data = json.loads(claude_cfg.read_text(encoding="utf-8", errors="ignore"))
            if isinstance(data, dict):
                if isinstance(data.get("model"), str):
                    claude_found.append(data["model"])
                env_map = data.get("env")
                if isinstance(env_map, dict):
                    for k, v in env_map.items():
                        if isinstance(v, str) and "MODEL" in k.upper() and not any(s in k.upper() for s in ("KEY", "TOKEN", "SECRET")):
                            claude_found.append(v)
        except Exception:
            pass
    probed["claude_cli"] = _dedupe_models(claude_found, limit=10)

    # 3. Gemini CLI (~/.gemini/settings.json & GEMINI_MODEL)
    gemini_found: list[str] = []
    if os.environ.get("GEMINI_MODEL"):
        gemini_found.append(os.environ["GEMINI_MODEL"])
    gemini_cfg = home / ".gemini" / "settings.json"
    if gemini_cfg.is_file():
        try:
            data = json.loads(gemini_cfg.read_text(encoding="utf-8", errors="ignore"))
            if isinstance(data, dict):
                if isinstance(data.get("model"), str):
                    gemini_found.append(data["model"])
                elif isinstance(data.get("model"), dict) and isinstance(data["model"].get("name"), str):
                    gemini_found.append(data["model"]["name"])
        except Exception:
            pass
    probed["gemini_cli"] = _dedupe_models(gemini_found, limit=10)
    return probed


def _builtin_agents() -> list[dict[str, Any]]:
    codex_exe = _detect_cli(("codex.cmd", "codex"))
    claude_exe = _detect_cli(("claude.cmd", "claude"))
    gemini_exe = _detect_cli(("gemini.cmd", "gemini"))
    probed = _probe_local_models()

    codex_official = ["gpt-6.3-astra", "gpt-6.2-sol", "gpt-6.2-astra", "gpt-6.1-terra", "gpt-6-luna"]
    claude_official = ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5", "claude-fable-5-2"]
    gemini_official = ["gemini-4-neon", "gemini-4-carbon", "gemini-4-hydrogen", "gemini-4-argon", "gemini-3.8-flash"]

    return [
        {
            "id": "mcp_bridge",
            "name": "MCP Agent Bridge",
            "kind": "mcp",
            "builtin": True,
            "available": True,
            "protocol": "MCP JSON-RPC 2.0",
            "command": "python run_pipeline.py studio-mcp",
            "endpoint": "POST /mcp  (Stdio: run_pipeline.py studio-mcp)",
            "desc": "内置 MCP 双向桥：让 Antigravity / Claude Code / Cursor 直接拉取视觉工单、驱动无头 Blender 并提交候选",
            "resolved_label": "built-in /mcp",
            "probed_models": _dedupe_models(probed["codex_cli"][:2] + probed["claude_cli"][:2] + probed["gemini_cli"][:2], limit=6),
            "models": ["", "auto (client-managed)", "gemini-4-neon", "claude-opus-5-5", "gpt-6.3-astra", "gpt-6.2-sol"],
            "supported_efforts": ["", "low", "medium", "high", "xhigh", "ultra", "max", "infinite"],
        },
        {
            "id": "codex_cli",
            "name": "Codex CLI",
            "kind": "cli",
            "builtin": True,
            "available": bool(codex_exe),
            "protocol": "本地 CLI 子进程",
            "command": "codex exec --skip-git-repo-check -",
            "endpoint": f"CLI: {_sanitize_exe_label(codex_exe)}" if codex_exe else "未在 PATH 检测到 codex",
            "desc": "将当前阶段视觉工单与无头 Blender 遥测通过 stdin 实时派发给本地 Codex CLI 流式执行",
            "resolved_label": _sanitize_exe_label(codex_exe),
            "probed_models": probed["codex_cli"],
            "models": [""] + _dedupe_models(probed["codex_cli"] + codex_official, limit=14),
            "supported_efforts": ["", "low", "medium", "high", "xhigh", "ultra", "max", "infinite"],
        },
        {
            "id": "claude_cli",
            "name": "Claude Code CLI",
            "kind": "cli",
            "builtin": True,
            "available": bool(claude_exe),
            "protocol": "本地 CLI 子进程",
            "command": "claude -p {prompt}",
            "endpoint": f"CLI: {_sanitize_exe_label(claude_exe)}" if claude_exe else "未在 PATH 检测到 claude",
            "desc": "将视觉工单派发给本地 Claude Code CLI 进行几何与着色器专项排障",
            "resolved_label": _sanitize_exe_label(claude_exe),
            "probed_models": probed["claude_cli"],
            "models": [""] + _dedupe_models(probed["claude_cli"] + claude_official, limit=12),
            "supported_efforts": ["", "low", "medium", "high", "xhigh", "max"],
        },
        {
            "id": "gemini_cli",
            "name": "Gemini CLI",
            "kind": "cli",
            "builtin": True,
            "available": bool(gemini_exe),
            "protocol": "本地 CLI 子进程",
            "command": "gemini -p {prompt}",
            "endpoint": f"CLI: {_sanitize_exe_label(gemini_exe)}" if gemini_exe else "未在 PATH 检测到 gemini",
            "desc": "通过本地 Gemini CLI 接收任务包并推进修模或管线编排",
            "resolved_label": _sanitize_exe_label(gemini_exe),
            "probed_models": probed["gemini_cli"],
            "models": [""] + _dedupe_models(probed["gemini_cli"] + gemini_official, limit=12),
            "supported_efforts": ["", "low", "medium", "high", "max"],
        },
        {
            "id": "manual_pack",
            "name": "Zero-Lock Manual Pack",
            "kind": "manual",
            "builtin": True,
            "available": True,
            "protocol": "Zero-Lock Pack",
            "command": "",
            "endpoint": "Clipboard Task Pack + Hot Reload",
            "desc": "无需配置任何 CLI 或 API 密钥；一键复制脱敏工单给任意外部 AI",
            "resolved_label": "clipboard",
            "probed_models": [],
            "models": ["", "any-external-model"],
        },
    ]


def ping_agent(
    self: StudioStateManager, agent_id: str | None, message: str, *,
    split_cli: Callable[[str], list[str]],
) -> dict[str, Any]:
    target_id = agent_id or self.active_agent
    ag = self.get_agent(target_id)
    if ag is None:
        raise KeyError(f"Agent not found: {target_id}")

    prompt = (message or "你好，请用一句简短中文回复确认已连上 Hello 3DNeko Studio。").strip()
    t0 = time.perf_counter()

    if ag["kind"] == "mcp":
        host_status = self.get_mcp_host_status() if hasattr(self, "get_mcp_host_status") else {}
        server_url = str(getattr(self, "server_url", "") or "").strip()
        if server_url:
            probe = probe_http_mcp_endpoint(
                f"{server_url.rstrip('/')}/mcp",
                timeout=5.0,
                extra_headers={"X-Studio-Self-Probe": "1"},
            )
            latency_ms = float(probe.get("latency_ms") or round((time.perf_counter() - t0) * 1000.0, 1))
            port_ok = bool(probe.get("ok"))
            tool_cnt = int(probe.get("tool_count") or 0)
        else:
            rpc = self.handle_mcp_rpc({"jsonrpc": "2.0", "id": "ping", "method": "tools/list", "params": {}})
            latency_ms = round((time.perf_counter() - t0) * 1000.0, 1)
            tools = (rpc or {}).get("result", {}).get("tools", [])
            port_ok = isinstance(rpc, dict) and "error" not in rpc
            tool_cnt = len(tools)

        ext_connected = bool(host_status.get("connected"))
        client_label = str(host_status.get("client_name") or "外部宿主").strip()
        if port_ok and ext_connected:
            reply = f"本机 /mcp 端口实测正常（{tool_cnt} 个工具），外部宿主「{client_label}」已连入。"
        elif port_ok:
            reply = f"本机 /mcp 端口已就绪（{tool_cnt} 个工具），但尚未检测到外部 AI 宿主连入。"
        else:
            reply = "本机 /mcp HTTP 端口探测失败，请检查 Studio 服务监听状态。"
        res = {
            "ok": port_ok,
            "external_host_connected": ext_connected,
            "mcp_host": host_status,
            "agent_id": ag["id"],
            "agent_name": ag["name"],
            "latency_ms": latency_ms,
            "reply": reply,
            "tested_at": now_iso(),
        }
    elif ag["kind"] == "manual":
        latency_ms = round((time.perf_counter() - t0) * 1000.0, 1)
        res = {
            "ok": True,
            "agent_id": ag["id"],
            "agent_name": ag["name"],
            "latency_ms": latency_ms,
            "reply": "零密钥手动接力通道已就绪，随时可复制结构化任务包。",
            "tested_at": now_iso(),
        }
    else:
        tokens = split_cli(str(ag.get("command", "")))
        if not tokens:
            raise ValueError("Agent CLI command is empty")
        exe = shutil.which(tokens[0]) or (tokens[0] if Path(tokens[0]).is_file() else "")
        if not exe:
            raise FileNotFoundError(f"CLI executable not found in PATH: {tokens[0]}")

        uses_placeholder = any("{prompt}" in tok for tok in tokens[1:])
        argv = self._inject_model_flag(ag["id"], [exe] + [tok.replace("{prompt}", prompt) for tok in tokens[1:]])
        self.add_log("PING", f"正在向 {ag['name']} 发送实机握手消息：“{prompt}”...")
        try:
            run_kwargs: dict[str, Any] = {
                "cwd": str(REPO_ROOT),
                "capture_output": True,
                "text": True,
                "encoding": "utf-8",
                "errors": "replace",
                "timeout": 75,
                "check": False,
            }
            if uses_placeholder:
                run_kwargs["stdin"] = subprocess.DEVNULL
            else:
                run_kwargs["input"] = prompt + "\n"
            proc = subprocess.run(argv, **run_kwargs)
            latency_ms = round((time.perf_counter() - t0) * 1000.0, 1)
            raw_out = (proc.stdout or "").strip() or (proc.stderr or "").strip()
            clean_out = re.sub(r"\x1b\[[0-9;]*[A-Za-z]", "", raw_out).strip()
            ok = proc.returncode == 0 and bool(clean_out)
            res = {
                "ok": ok,
                "agent_id": ag["id"],
                "agent_name": ag["name"],
                "latency_ms": latency_ms,
                "exit_code": proc.returncode,
                "reply": clean_out[:480] if clean_out else f"进程退出码 {proc.returncode}（无文本输出）",
                "tested_at": now_iso(),
            }
        except subprocess.TimeoutExpired:
            latency_ms = round((time.perf_counter() - t0) * 1000.0, 1)
            res = {
                "ok": False,
                "agent_id": ag["id"],
                "agent_name": ag["name"],
                "latency_ms": latency_ms,
                "reply": "握手超时（>75s），请检查该 Agent 的网络或登录状态。",
                "tested_at": now_iso(),
            }

    with self._lock:
        self.last_handshake = res
    tag = "HANDSHAKE" if res["ok"] else "WARN"
    self.add_log(tag, f"{ag['name']} {'握手成功' if res['ok'] else '握手失败'} ({res['latency_ms']} ms) -> {res['reply'][:220]}")
    self.broadcast("state", self.snapshot_state())
    return res

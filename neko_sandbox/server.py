"""Opt-in, loopback-only Studio distribution for HelloNeko memory."""

import argparse
import json
import os
import re
import secrets
import sys
import threading
import webbrowser
from http.server import ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

from pipeline.studio_mcp_tools import handle_mcp_rpc
from pipeline.studio_server import StudioStateManager, make_handler

from . import default_data_dir
from .memory import require, sha
from .sample import tuft
from .studio import LIMIT, StudioMemory

DEFAULT = default_data_dir()


class Sandbox(StudioStateManager):
    def _load_workspace_secrets(self):
        pass

    def get_credentials_summary(self):
        return {}

    def list_modeling_providers(self):
        return []

    def list_agents(self):
        return [a for a in super().list_agents() if a["id"] in ("mcp_bridge", "manual_pack")]

    def __init__(self, root):
        self.root = root
        self.assets = root / "assets"
        self.assets.mkdir(exist_ok=True)
        saved = root / "studio" / "studio_state.json"
        if saved.exists():
            data = json.loads(saved.read_text(encoding="utf-8"))
            require(data.get("stages"), "损坏的沙盒状态，请先检查备份")
        super().__init__(workspace_dir=root / "studio")
        self.memory = StudioMemory(self, root, isolated=True)
        self.onboarding_completed = True
        self.active_agent = "mcp_bridge"
        if not self.state_file.exists():
            self.stages["s1"].update(title="刘海 · 原始样本", label="刘海")
            self.stages["s2"].update(title="刘海 · 对照样本", label="对照")
            self.stages["s3"].update(title="自由试验", label="自选")
            for sid, n in [("s1", 0.38), ("s2", 0.78)]:
                self.memory.install(sid, tuft(n), activate=False)
            self.active_stage = "s1"
        groups = [self.stages] + [d["stages"] for d in self.preset_drafts.values()]
        for st in (stage for group in groups for stage in group.values()):
            if st.get("asset_path"):
                # Rebase portable copies, never open an arbitrary saved path.
                st["asset_path"] = str(self.memory.asset_file(Path(st["asset_path"]).name))
        self._save_persisted()
        self.mcp_dispatch_hold = self.mem("view")["stopped"]

    def mem(self, op, data=None, sid=None):
        return self.memory.mem(op, data, sid)

    def action(self, op, data):
        return self.memory.action(op, data)

    def delete_stage(self, stage_id):
        raise ValueError("保留节点用于追溯")

    def dispatch_to_agent(self, stage_id, agent_id=None, instruction="", mode="dry_run"):
        require(
            (agent_id or self.active_agent) in ("manual_pack", "mcp_bridge"), "沙盒仅允许本地任务包"
        )
        return super().dispatch_to_agent(stage_id, agent_id, instruction, "dry_run")


SANDBOX_TOOLS = {"neko_context", "neko_recall", "neko_propose", "neko_task_pack", "studio_get_state", "studio_list_tickets", "studio_pull_dispatch"}


def rpc(manager, req):
    method = req.get("method")
    rid = req.get("id")
    if method in ("initialize", "ping", "notifications/initialized"):
        return handle_mcp_rpc(manager, req)
    if method == "tools/list":
        obj = handle_mcp_rpc(manager, req)
        items = obj["result"]["tools"]
        obj["result"]["tools"] = [t for t in items if t["name"] in SANDBOX_TOOLS]
        return obj
    if method == "tools/call" and isinstance(req.get("params"), dict):
        with manager._lock:
            if not manager.mcp_dispatch_hold and str(req["params"].get("name")) in SANDBOX_TOOLS:
                return handle_mcp_rpc(manager, req)
    return {"jsonrpc": "2.0", "id": rid, "error": {"code": -32602, "message": "Tool unavailable"}}


def handler(manager, key):
    base = make_handler(manager)

    class Local(base):
        # The sandbox always uses the packaged React build, regardless of the regular UI override.
        def _current_ui_root(self):
            from pipeline.studio_http import UI_DIST_DIR
            return UI_DIST_DIR

        def setup(self):
            super().setup()
            self.connection.settimeout(35)

        def check(self, write=False):
            authority = manager.server_url.removeprefix("http://")
            require(self.headers.get("Host") == authority, "请用本机沙盒地址")
            require(
                self.headers.get("Sec-Fetch-Site", "same-origin") in ("none", "same-origin"),
                "不接受站外请求",
            )
            origin = self.headers.get("Origin")
            require(origin in (None, manager.server_url), "跨域请求")
            if write:
                if urlsplit(self.path).path == "/mcp":
                    require(
                        secrets.compare_digest(
                            self.headers.get("Authorization", ""), "Bearer " + key
                        ),
                        "MCP token",
                    )
                else:
                    require(origin == manager.server_url, "需要本机页面发起")
                require(not self.headers.get("Transfer-Encoding"), "unsupported encoding")
                limit = LIMIT if self.path in ("/local/import", "/api/memory/import") else 1024 * 1024
                require(0 <= int(self.headers.get("Content-Length", "0")) <= limit, "请求过大")

        def end_headers(self):
            self.send_header(
                "Content-Security-Policy",
                "default-src 'self'; connect-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
            )
            self.send_header("X-Content-Type-Options", "nosniff")
            super().end_headers()

        def error(self, exc):
            self.close_connection = True
            self._send_json(
                409,
                {
                    "error": str(exc)[:220]
                    if isinstance(exc, (KeyError, ValueError, RuntimeError))
                    else type(exc).__name__
                },
            )

        def do_GET(self):
            path = urlsplit(self.path).path
            try:
                self.check()
                if path == "/favicon.ico":
                    return self._send_bytes(204, "image/x-icon", b"")
                if path in ("/", "/index.html"):
                    return self._send_bytes(200, "text/html; charset=utf-8",
                                            (self._current_ui_root() / "index.html").read_bytes())
                if path.startswith(("/assets/", "/fonts/", "/audio/")):
                    return super().do_GET()
                if path == "/local/view":
                    return self._send_json(200, manager.mem("view"))
                if path.startswith(("/api/stage/asset/", "/api/stage/glb/")):
                    with manager._lock:
                        st = manager.stages[path.rsplit("/", 1)[1]]
                        if st.get("asset_path"):
                            p = Path(st["asset_path"])
                            require(
                                p == manager.memory.asset_file(p.name) and sha(p.read_bytes()) == p.stem,
                                "资产已变化",
                            )
                        return super().do_GET()
                require(
                    path.startswith("/static/")
                    or path
                    in {
                        "/api/state",
                        "/api/events",
                        "/api/glossary",
                        "/api/agents",
                        "/api/blender/status",
                        "/api/modeling/providers",
                        "/api/skills",
                        "/api/jobs",
                        "/api/mcp/status",
                        "/api/mcp/activity",
                        "/api/credentials",
                    },
                    "未在沙盒开放",
                )
                return super().do_GET()
            except (BrokenPipeError, ConnectionResetError):
                pass
            except (
                ValueError,
                KeyError,
                TypeError,
                OSError,
                RuntimeError,
                EOFError,
                AttributeError,
                OverflowError,
            ) as exc:
                self.error(exc)

        def mutate(self):
            try:
                self.check(True)
                path = self.path
                if self.command == "POST" and path == "/mcp":
                    obj = rpc(manager, self._read_json())
                    if obj is None:
                        return self._send_bytes(204, "application/json", b"")
                    return self._send_json(200, obj)
                if self.command == "POST" and path in ("/local/action", "/api/memory"):
                    body = self._read_json()
                    return self._send_json(200, manager.action(body.pop("op"), body))
                if self.command == "POST" and path in ("/local/import", "/api/memory/import"):
                    blob = self.rfile.read(int(self.headers["Content-Length"]))
                    return self._send_json(200, manager.memory.import_glb(blob))
                if self.command == "POST" and path == "/local/quit":
                    self._send_json(200, {"ok": True})
                    threading.Thread(target=self.server.shutdown, daemon=True).start()
                    return
                allowed = path in {
                    "/api/stage/select",
                    "/api/stages",
                    "/api/workflow/preset",
                    "/api/modular/units",
                    "/api/modular/units/select",
                    "/api/preferences",
                    "/api/graph/layout",
                    "/api/agents/select",
                    "/api/tickets",
                    "/api/gate",
                    "/api/dispatch",
                }
                if self.command != "POST":
                    allowed = (
                        path.startswith(("/api/stages/", "/api/tickets/"))
                        and self.command == "PATCH"
                    )
                require(allowed, "此功能在本地记忆沙盒中关闭")
                require(not manager.mcp_dispatch_hold, "工作台已暂停")
                return getattr(super(), "do_" + self.command)()
            except (
                ValueError,
                KeyError,
                TypeError,
                OSError,
                RuntimeError,
                EOFError,
                AttributeError,
                OverflowError,
            ) as exc:
                self.error(exc)

        do_POST = do_PATCH = do_DELETE = mutate

    return Local


class LocalServer(ThreadingHTTPServer):
    allow_reuse_address = False
    daemon_threads = True
    request_queue_size = 32

    def handle_error(self, request, client_address):
        if not isinstance(
            sys.exc_info()[1], (ConnectionResetError, BrokenPipeError, ConnectionAbortedError)
        ):
            super().handle_error(request, client_address)


def start(root, port):
    root = Path(root).resolve()
    marker = root / "sandbox-v1"
    if root.exists() and not marker.is_file() and any(root.iterdir()):
        raise ValueError("请选择空目录或本沙盒的专用目录")
    root.mkdir(parents=True, exist_ok=True, mode=0o700)
    marker.touch()
    ignore = root / ".gitignore"
    if not ignore.exists():
        ignore.write_text("*\n", encoding="ascii")
    lock = (root / "owner.lock").open("a+b")
    lock.seek(0)
    try:
        if os.name == "nt":
            import msvcrt

            msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
        else:
            import fcntl

            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError:
        lock.close()
        raise RuntimeError("该记忆工作台已启动，请查看 sandbox-data/URL.txt")
    key = secrets.token_hex(32)
    manager = None
    try:
        manager = Sandbox(root)
        server = LocalServer(("127.0.0.1", port), handler(manager, key))
    except BaseException:
        if manager is not None:
            manager.memory.close()
        lock.close()
        raise
    manager.server_url = "http://127.0.0.1:" + str(server.server_port)
    (root / "URL.txt").write_text(manager.server_url)
    (root / ".session").write_text(key)
    return server, manager, lock


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--data", type=Path, default=DEFAULT)
    p.add_argument("--port", type=int, default=18766)
    p.add_argument("--open", action="store_true")
    args = p.parse_args()
    try:
        server, manager, lock = start(args.data, args.port)
    except RuntimeError as exc:
        if args.open and "已启动" in str(exc):
            url = (args.data / "URL.txt").read_text().strip()
            require(re.fullmatch(r"http://127\.0\.0\.1:[0-9]{1,5}", url), "invalid address")
            webbrowser.open(url)
            return
        raise
    try:
        print("HelloNeko Studio | Memory Sandbox", manager.server_url, flush=True)
        if args.open:
            webbrowser.open(manager.server_url)
        server.serve_forever(0.25)
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
        manager.memory.close()
        (manager.root / ".session").unlink(missing_ok=True)
        lock.close()


if __name__ == "__main__":
    main()

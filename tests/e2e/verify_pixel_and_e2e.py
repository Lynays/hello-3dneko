"""Phase 4 headless Edge CDP pixel-diff, layout parity, offline boot, and 12-module E2E suite."""

from __future__ import annotations

import argparse
import base64
import io
import json
import os
import re
import shutil
import socket
import struct
import subprocess
import sys
import tempfile
import threading
import time
import urllib.request
from pathlib import Path

import numpy as np
from PIL import Image

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from pipeline.studio_server import create_studio_server  # noqa: E402


def find_browser_executable() -> Path:
    env_browser = os.environ.get("HELLO_3DNEKO_E2E_BROWSER", "").strip()
    if env_browser and Path(env_browser).is_file():
        return Path(env_browser)
    for name in ("msedge", "msedge.exe", "google-chrome", "chromium", "chrome"):
        found = shutil.which(name)
        if found:
            return Path(found)
    for env_key in ("PROGRAMFILES(X86)", "PROGRAMFILES", "LOCALAPPDATA"):
        base = os.environ.get(env_key, "").strip()
        if not base:
            continue
        for rel in (
            Path("Microsoft") / "Edge" / "Application" / "msedge.exe",
            Path("Google") / "Chrome" / "Application" / "chrome.exe",
        ):
            cand = Path(base) / rel
            if cand.is_file():
                return cand
    raise RuntimeError("No Chromium/Edge browser executable found for local E2E audit")


class SimpleCDP:
    def __init__(self, ws_url: str) -> None:
        m = re.match(r"^ws://([^:/]+):(\d+)(/.*)$", ws_url)
        if not m:
            raise ValueError(f"Unsupported ws_url: {ws_url}")
        host, port_s, path = m.groups()
        self.sock = socket.create_connection((host, int(port_s)), timeout=15)
        key = base64.b64encode(os.urandom(16)).decode("ascii")
        req = (
            f"GET {path} HTTP/1.1\r\n"
            f"Host: {host}:{port_s}\r\n"
            "Upgrade: websocket\r\n"
            "Connection: Upgrade\r\n"
            f"Sec-WebSocket-Key: {key}\r\n"
            "Sec-WebSocket-Version: 13\r\n\r\n"
        )
        self.sock.sendall(req.encode("ascii"))
        buf = b""
        while b"\r\n\r\n" not in buf:
            chunk = self.sock.recv(4096)
            if not chunk:
                raise RuntimeError("WebSocket handshake EOF")
            buf += chunk
        header = buf.split(b"\r\n\r\n", 1)[0].decode("latin1")
        if " 101 " not in header:
            raise RuntimeError(f"Handshake failed: {header}")
        self._buf = buf.split(b"\r\n\r\n", 1)[1]
        self._next_id = 1
        self.events: list[dict] = []

    def _read_exact(self, n: int) -> bytes:
        while len(self._buf) < n:
            chunk = self.sock.recv(65536)
            if not chunk:
                raise RuntimeError("WebSocket EOF")
            self._buf += chunk
        out = self._buf[:n]
        self._buf = self._buf[n:]
        return out

    def _send_frame(self, text: str) -> None:
        payload = text.encode("utf-8")
        mask = os.urandom(4)
        header = bytearray([0x81])
        ln = len(payload)
        if ln < 126:
            header.append(0x80 | ln)
        elif ln < 65536:
            header.append(0x80 | 126)
            header.extend(struct.pack("!H", ln))
        else:
            header.append(0x80 | 127)
            header.extend(struct.pack("!Q", ln))
        header.extend(mask)
        masked = bytes(b ^ mask[i % 4] for i, b in enumerate(payload))
        self.sock.sendall(bytes(header) + masked)

    def _recv_frame(self) -> str | None:
        while True:
            b1, b2 = self._read_exact(2)
            opcode = b1 & 0x0F
            masked = (b2 & 0x80) != 0
            ln = b2 & 0x7F
            if ln == 126:
                (ln,) = struct.unpack("!H", self._read_exact(2))
            elif ln == 127:
                (ln,) = struct.unpack("!Q", self._read_exact(8))
            mask = self._read_exact(4) if masked else b""
            data = self._read_exact(ln)
            if masked:
                data = bytes(b ^ mask[i % 4] for i, b in enumerate(data))
            if opcode == 0x8:
                return None
            if opcode == 0x9:
                self.sock.sendall(bytes([0x8A, 0x80]) + os.urandom(4))
                continue
            if opcode == 0x1:
                return data.decode("utf-8")

    def call(self, method: str, params: dict | None = None) -> dict:
        cid = self._next_id
        self._next_id += 1
        self._send_frame(json.dumps({"id": cid, "method": method, "params": params or {}}))
        while True:
            raw = self._recv_frame()
            if raw is None:
                raise RuntimeError("WebSocket closed")
            msg = json.loads(raw)
            if msg.get("id") == cid:
                if "error" in msg:
                    raise RuntimeError(f"CDP error for {method}: {msg['error']}")
                return msg.get("result", {})
            self.events.append(msg)

    def close(self) -> None:
        try:
            self.sock.close()
        except OSError:
            pass


def eval_json(cdp: SimpleCDP, expr: str):
    res = cdp.call("Runtime.evaluate", {"expression": expr, "returnByValue": True, "awaitPromise": True})
    if "exceptionDetails" in res:
        raise RuntimeError(f"Runtime.evaluate exception: {res['exceptionDetails']}")
    return res.get("result", {}).get("value")


def open_edge_session(browser_exe: Path, edge_user_dir: Path) -> tuple[subprocess.Popen, SimpleCDP]:
    proc = subprocess.Popen(
        [
            str(browser_exe),
            "--headless=new",
            "--disable-gpu",
            "--remote-debugging-port=0",
            f"--user-data-dir={edge_user_dir}",
            "--no-first-run",
            "--no-default-browser-check",
            "--mute-audio",
            "about:blank",
        ],
        stderr=subprocess.PIPE,
        stdout=subprocess.DEVNULL,
        text=True,
    )
    debug_port = None
    deadline = time.monotonic() + 15.0
    assert proc.stderr is not None
    while time.monotonic() < deadline:
        line = proc.stderr.readline()
        if not line:
            time.sleep(0.05)
            continue
        m = re.search(r"DevTools listening on ws://127\.0\.0\.1:(\d+)/", line)
        if m:
            debug_port = int(m.group(1))
            break
    if not debug_port:
        proc.terminate()
        raise RuntimeError("Failed to read DevTools port from headless browser")
    with urllib.request.urlopen(f"http://127.0.0.1:{debug_port}/json/list", timeout=5) as resp:
        targets = json.loads(resp.read().decode("utf-8"))
    page_ws = next(t["webSocketDebuggerUrl"] for t in targets if t.get("type") == "page")
    cdp = SimpleCDP(page_ws)
    cdp.call("Network.enable")
    cdp.call("Page.enable")
    cdp.call("Runtime.enable")
    return proc, cdp


def capture_png_bytes(cdp: SimpleCDP) -> bytes:
    shot = cdp.call("Page.captureScreenshot", {"format": "png"})
    return base64.b64decode(shot["data"])


def measure_layout_boxes(cdp: SimpleCDP) -> dict[str, dict[str, int]]:
    return eval_json(
        cdp,
        """(() => {
            const sels = [
                'header.topbar',
                '#stage-stepper',
                'aside.col-left',
                'section.col-center',
                'aside.col-right',
                '#panel-nodegraph',
                '#ng-canvas-wrap',
                '.col-right > .tabs',
                '#rpanel-dispatch'
            ];
            const out = {};
            for (const s of sels) {
                const el = document.querySelector(s);
                if (!el) continue;
                const r = el.getBoundingClientRect();
                out[s] = {
                    x: Math.round(r.left),
                    y: Math.round(r.top),
                    w: Math.round(r.width),
                    h: Math.round(r.height)
                };
            }
            return out;
        })()""",
    )


def compute_pixel_diff_pct(png_a: bytes, png_b: bytes, threshold: int = 16) -> float:
    im_a = Image.open(io.BytesIO(png_a)).convert("RGB")
    im_b = Image.open(io.BytesIO(png_b)).convert("RGB")
    if im_a.size != im_b.size:
        raise AssertionError(f"Screenshot size mismatch: {im_a.size} != {im_b.size}")
    arr_a = np.asarray(im_a, dtype=np.int16)
    arr_b = np.asarray(im_b, dtype=np.int16)
    diff = np.max(np.abs(arr_a - arr_b), axis=2)
    pct = float(np.mean(diff > threshold) * 100.0)
    return round(pct, 4)


def wait_for_animations_settled(cdp: SimpleCDP) -> None:
    eval_json(
        cdp,
        """(async () => {
            const anims = document.getAnimations({ subtree: true }).filter((a) => {
                try {
                    const t = a.effect && a.effect.getComputedTiming();
                    const dur = t ? t.activeDuration : 0;
                    return Number.isFinite(dur) && dur > 0 && dur <= 3000;
                } catch {
                    return false;
                }
            });
            await Promise.race([
                Promise.all(anims.map((a) => a.finished.catch(() => {}))),
                new Promise((r) => setTimeout(r, 750)),
            ]);
            await Promise.race([
                new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
                new Promise((r) => setTimeout(r, 250)),
            ]);
        })()""",
    )
    time.sleep(0.15)


def run_studio_snapshot_suite(
    browser_exe: Path,
    ui_dir: Path,
    out_dir: Path,
    tag: str,
) -> dict[str, tuple[bytes, dict[str, dict[str, int]]]]:
    results: dict[str, tuple[bytes, dict[str, dict[str, int]]]] = {}
    prev_env = os.environ.get("HELLO_3DNEKO_UI_DIR")
    os.environ["HELLO_3DNEKO_UI_DIR"] = str(ui_dir)
    try:
        with tempfile.TemporaryDirectory() as ws_tmp, tempfile.TemporaryDirectory() as edge_tmp:
            server, manager = create_studio_server(host="127.0.0.1", port=0, workspace_dir=Path(ws_tmp))
            manager.onboarding_completed = True
            base_url = f"http://127.0.0.1:{server.server_port}"
            srv_thread = threading.Thread(target=server.serve_forever, daemon=True)
            srv_thread.start()
            proc, cdp = open_edge_session(browser_exe, Path(edge_tmp))
            try:
                for width, height in ((1440, 900), (1024, 768)):
                    cdp.call(
                        "Emulation.setDeviceMetricsOverride",
                        {"width": width, "height": height, "deviceScaleFactor": 1, "mobile": False},
                    )
                    cdp.call("Page.navigate", {"url": f"{base_url}/"})
                    time.sleep(1.1)
                    eval_json(cdp, "document.getElementById('splash-screen')?.click()")
                    time.sleep(1.1)
                    wait_for_animations_settled(cdp)

                    # Dark theme
                    cur_theme = eval_json(cdp, "document.documentElement.getAttribute('data-theme')")
                    if cur_theme != "dark":
                        eval_json(cdp, "document.getElementById('btn-theme')?.click()")
                        wait_for_animations_settled(cdp)
                    dark_png = capture_png_bytes(cdp)
                    dark_boxes = measure_layout_boxes(cdp)
                    (out_dir / f"{tag}_studio_dark_{width}x{height}.png").write_bytes(dark_png)
                    results[f"dark_{width}x{height}"] = (dark_png, dark_boxes)

                    # Light theme
                    eval_json(cdp, "document.getElementById('btn-theme')?.click()")
                    wait_for_animations_settled(cdp)
                    light_png = capture_png_bytes(cdp)
                    light_boxes = measure_layout_boxes(cdp)
                    (out_dir / f"{tag}_studio_light_{width}x{height}.png").write_bytes(light_png)
                    results[f"light_{width}x{height}"] = (light_png, light_boxes)

                    # Reset theme back to dark for next viewport
                    eval_json(cdp, "document.getElementById('btn-theme')?.click()")
                    wait_for_animations_settled(cdp)
            finally:
                cdp.close()
                if proc.poll() is None:
                    proc.terminate()
                    proc.wait(timeout=5)
                manager.shutdown_all_jobs()
                server.shutdown()
                server.server_close()
    finally:
        if prev_env is None:
            os.environ.pop("HELLO_3DNEKO_UI_DIR", None)
        else:
            os.environ["HELLO_3DNEKO_UI_DIR"] = prev_env
    return results


def run_12_module_e2e(browser_exe: Path, dist_dir: Path, out_dir: Path) -> None:
    prev_env = os.environ.get("HELLO_3DNEKO_UI_DIR")
    os.environ["HELLO_3DNEKO_UI_DIR"] = str(dist_dir)
    try:
        with tempfile.TemporaryDirectory() as ws_tmp, tempfile.TemporaryDirectory() as edge_tmp:
            server, manager = create_studio_server(host="127.0.0.1", port=0, workspace_dir=Path(ws_tmp))
            base_url = f"http://127.0.0.1:{server.server_port}"
            srv_thread = threading.Thread(target=server.serve_forever, daemon=True)
            srv_thread.start()
            proc, cdp = open_edge_session(browser_exe, Path(edge_tmp))
            try:
                cdp.call(
                    "Emulation.setDeviceMetricsOverride",
                    {"width": 1440, "height": 900, "deviceScaleFactor": 1, "mobile": False},
                )

                # Module 1 & 2: Splash + Sound popover + Onboarding MCP ping
                cdp.call("Page.navigate", {"url": f"{base_url}/"})
                time.sleep(1.1)
                eval_json(cdp, "document.getElementById('splash-screen')?.click()")
                time.sleep(1.0)
                eval_json(cdp, "document.getElementById('ob-btn-splash-sound')?.click()")
                time.sleep(0.2)
                sound_open = eval_json(
                    cdp, "!document.getElementById('splash-sound-popover')?.classList.contains('hidden')"
                )
                assert sound_open is True, "Module 1 failed: sound popover did not open"
                eval_json(cdp, "document.getElementById('ob-btn-splash-sound')?.click()")
                eval_json(cdp, "document.getElementById('ob-btn-mcp')?.click()")
                time.sleep(0.35)
                mcp_txt = eval_json(cdp, "document.getElementById('ob-hs-reply')?.textContent || ''")
                assert "MCP" in mcp_txt, f"Module 2 failed: MCP handshake reply missing: {mcp_txt}"

                # Enter main studio
                manager.onboarding_completed = True
                cdp.call("Page.reload", {"ignoreCache": True})
                time.sleep(1.1)
                eval_json(cdp, "document.getElementById('splash-screen')?.click()")
                time.sleep(1.1)

                # Module 3: Topbar preset + lang + theme
                eval_json(cdp, "document.getElementById('btn-preset-lifecycle')?.click()")
                time.sleep(0.3)
                assert eval_json(cdp, "document.querySelectorAll('#stage-stepper .step-btn').length") == 5
                eval_json(cdp, "document.getElementById('btn-preset-classic')?.click()")
                time.sleep(0.3)
                assert eval_json(cdp, "document.querySelectorAll('#stage-stepper .step-btn').length") == 3

                # Module 4: Agent Drawer + ModelPicker + CustomAgentForm toggle
                eval_json(cdp, "document.getElementById('btn-agent-dock')?.click()")
                time.sleep(0.2)
                assert eval_json(cdp, "!document.getElementById('agent-drawer')?.classList.contains('hidden')") is True
                eval_json(cdp, "document.getElementById('btn-toggle-add-agent')?.click()")
                assert eval_json(cdp, "!document.getElementById('custom-agent-form')?.classList.contains('hidden')") is True
                eval_json(cdp, "document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))")
                time.sleep(0.2)
                assert eval_json(cdp, "document.getElementById('agent-drawer')?.classList.contains('hidden')") is True

                # Module 5: Left Rail Stages CRUD
                eval_json(cdp, "document.getElementById('stage-add')?.click()")
                time.sleep(0.15)
                eval_json(
                    cdp,
                    """(() => {
                        const el = document.getElementById('stage-title');
                        const s = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
                        s.call(el, 'Stage E2E');
                        el.dispatchEvent(new Event('input', { bubbles: true }));
                        document.getElementById('stage-save')?.click();
                    })()""",
                )
                time.sleep(0.35)
                assert eval_json(cdp, "document.querySelectorAll('#left-stages .stage-row').length") == 4

                # Module 6 & 7: Left Rail 2D BYOK + 3D Modeling BYOK panels
                eval_json(cdp, "document.querySelector('.mode-btn[data-mode=\"turnaround2d\"]')?.click()")
                time.sleep(0.2)
                eval_json(
                    cdp,
                    """(() => {
                        const sel = document.getElementById('ta-channel');
                        const s = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
                        s.call(sel, 'openai_compat');
                        sel.dispatchEvent(new Event('change', { bubbles: true }));
                    })()""",
                )
                time.sleep(0.15)
                assert eval_json(cdp, "!document.getElementById('ta-key-panel')?.classList.contains('hidden')") is True
                eval_json(cdp, "document.getElementById('btn-mod-key-toggle')?.click()")
                time.sleep(0.15)
                assert eval_json(cdp, "!document.getElementById('mod-key-panel')?.classList.contains('hidden')") is True

                # Module 8: Node Graph + 9 Skill repair nodes + SKILL.md read
                eval_json(cdp, "document.querySelector('.mode-btn[data-mode=\"nodegraph\"]')?.click()")
                time.sleep(0.3)
                assert eval_json(cdp, "document.querySelectorAll('#ng-nodes-layer .ng-node').length") == 6
                eval_json(cdp, "document.getElementById('btn-ng-add-skill')?.click()")
                time.sleep(0.2)
                skill_cards = eval_json(cdp, "document.querySelectorAll('#ng-skill-grid .ng-skill-card').length")
                assert skill_cards == 9, f"Expected 9 Skill cards, got {skill_cards}"
                eval_json(cdp, "document.querySelector('[data-spawn-skill=\"skill_retopo\"]')?.click()")
                time.sleep(0.35)
                assert eval_json(cdp, "document.querySelectorAll('#ng-nodes-layer .ng-node').length") == 7
                (out_dir / "phase4_nodegraph_skills_1440x900.png").write_bytes(capture_png_bytes(cdp))
                eval_json(cdp, "document.querySelector('[data-nact^=\"run_skill:\"]')?.click()")
                time.sleep(0.45)
                assert eval_json(cdp, "!document.getElementById('ng-pop-skill-run')?.classList.contains('hidden')") is True
                skill_doc = eval_json(cdp, "document.getElementById('ng-sr-doc-content')?.textContent || ''")
                assert len(skill_doc) > 30, "Skill doc viewer did not load SKILL.md"
                eval_json(cdp, "document.getElementById('btn-ng-pop-sr-close')?.click()")
                eval_json(cdp, "document.getElementById('btn-ng-reset')?.click()")
                time.sleep(0.25)

                # Module 9 & 10: Viewport 3D canvas + Visual Pinning + Ticket creation/deletion
                eval_json(cdp, "document.querySelector('.mode-btn[data-mode=\"viewport3d\"]')?.click()")
                wait_for_animations_settled(cdp)
                has_canvas_pixels = eval_json(
                    cdp,
                    """(() => {
                        const c = document.getElementById('v3d-canvas');
                        if (!c || c.width < 10) return false;
                        const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
                        for (let i = 3; i < d.length; i += 16) {
                            if (d[i] > 0) return true;
                        }
                        return false;
                    })()""",
                )
                assert has_canvas_pixels is True, "3D canvas did not render non-blank frame"
                (out_dir / "phase4_viewport3d_dark_1440x900.png").write_bytes(capture_png_bytes(cdp))

                eval_json(cdp, "document.querySelector('.mode-btn[data-mode=\"blender_live\"]')?.click()")
                time.sleep(0.2)
                eval_json(cdp, "document.getElementById('btn-pin-mode')?.click()")
                eval_json(
                    cdp,
                    """(() => {
                        const box = document.getElementById('live-stage-box');
                        const r = box.getBoundingClientRect();
                        box.dispatchEvent(new MouseEvent('click', {
                            bubbles: true,
                            clientX: r.left + r.width * 0.5,
                            clientY: r.top + r.height * 0.5
                        }));
                    })()""",
                )
                time.sleep(0.2)
                assert eval_json(cdp, "!document.getElementById('pin-composer')?.classList.contains('hidden')") is True
                eval_json(cdp, "document.querySelector('[data-pin-chip=\"Sheen\"]')?.click()")
                eval_json(cdp, "document.getElementById('btn-pin-save')?.click()")
                time.sleep(0.35)
                assert eval_json(cdp, "document.getElementById('tickets-count')?.textContent") == "1"

                # Module 11: Dispatch, Gate, Monitor, Glossary search & insert
                eval_json(cdp, "document.getElementById('btn-dispatch')?.click()")
                time.sleep(0.35)
                assert eval_json(cdp, "!document.getElementById('rpanel-stream')?.classList.contains('hidden')") is True
                eval_json(cdp, "document.getElementById('btn-mcp-hold')?.click()")
                time.sleep(0.3)
                assert eval_json(cdp, "document.getElementById('btn-mcp-hold')?.classList.contains('btn-danger')") is True
                eval_json(cdp, "document.getElementById('t-tab-gate')?.click()")
                time.sleep(0.2)
                assert eval_json(cdp, "!document.getElementById('rpanel-gate')?.classList.contains('hidden')") is True
                eval_json(cdp, "document.getElementById('t-tab-glossary')?.click()")
                time.sleep(0.35)
                assert eval_json(cdp, "document.querySelectorAll('#glossary-list .ticket-item').length") > 0
                eval_json(cdp, "document.querySelector('#glossary-list [data-gins]')?.click()")
                time.sleep(0.2)
                assert len(eval_json(cdp, "document.getElementById('dispatch-note')?.value || ''")) > 0

                # Module 12: 0 external HTTP requests and 0 JS runtime exceptions
                req_urls: list[str] = []
                exceptions: list[str] = []
                for ev in cdp.events:
                    m = ev.get("method")
                    p = ev.get("params", {})
                    if m == "Network.requestWillBeSent":
                        u = p.get("request", {}).get("url", "")
                        if u and not u.startswith(("data:", "blob:", "about:")):
                            req_urls.append(u)
                    elif m == "Runtime.exceptionThrown":
                        exceptions.append(json.dumps(p))
                ext = [u for u in req_urls if not u.startswith(base_url)]
                assert not ext, f"External HTTP requests detected: {ext}"
                assert not exceptions, f"Runtime JS exceptions detected: {exceptions}"
                print(f"12-Module E2E PASS: {len(req_urls)} local requests, 0 external, 0 JS exceptions")
            finally:
                cdp.close()
                if proc.poll() is None:
                    proc.terminate()
                    proc.wait(timeout=5)
                manager.shutdown_all_jobs()
                server.shutdown()
                server.server_close()
    finally:
        if prev_env is None:
            os.environ.pop("HELLO_3DNEKO_UI_DIR", None)
        else:
            os.environ["HELLO_3DNEKO_UI_DIR"] = prev_env


def verify_offline_cli_serves_frontend_dist() -> None:
    prev_env = os.environ.pop("HELLO_3DNEKO_UI_DIR", None)
    try:
        with tempfile.TemporaryDirectory() as ws_tmp:
            proc = subprocess.Popen(
                [
                    sys.executable,
                    str(REPO_ROOT / "run_pipeline.py"),
                    "studio",
                    "--host",
                    "127.0.0.1",
                    "--port",
                    "0",
                    "--fallback-ephemeral-port",
                    "--workspace",
                    ws_tmp,
                ],
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
            )
            try:
                assert proc.stdout is not None
                ready_line = proc.stdout.readline().strip()
                assert ready_line.startswith("HELLO_3DNEKO_READY "), f"Unexpected ready line: {ready_line}"
                info = json.loads(ready_line.split(" ", 1)[1])
                base = info["url"]
                with urllib.request.urlopen(f"{base}/", timeout=10) as resp:
                    html = resp.read().decode("utf-8")
                    assert resp.status == 200
                    assert '<div id="root"></div>' in html and "./assets/" in html, "CLI did not default to frontend_dist/"
                with urllib.request.urlopen(f"{base}/api/health", timeout=10) as resp:
                    assert json.loads(resp.read().decode("utf-8"))["ok"] is True
                print(f"Offline CLI check PASS: {base} serving frontend_dist/")
            finally:
                if proc.poll() is None:
                    proc.terminate()
                    proc.wait(timeout=5)
    finally:
        if prev_env is not None:
            os.environ["HELLO_3DNEKO_UI_DIR"] = prev_env


def main() -> None:
    parser = argparse.ArgumentParser(description="Verify Phase 4 pixel parity and 12-module E2E suite")
    parser.add_argument("--out-dir", default=str(REPO_ROOT / "projects" / "e2e_screenshots"))
    args = parser.parse_args()

    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    browser_exe = find_browser_executable()
    legacy_dir = REPO_ROOT / "frontend"
    dist_dir = REPO_ROOT / "frontend_dist"
    assert (dist_dir / "index.html").is_file(), f"Missing built bundle: {dist_dir}"

    verify_offline_cli_serves_frontend_dist()
    legacy_snaps = run_studio_snapshot_suite(browser_exe, legacy_dir, out_dir, "legacy")
    dist_snaps = run_studio_snapshot_suite(browser_exe, dist_dir, out_dir, "phase4")

    for key in ("dark_1440x900", "light_1440x900", "dark_1024x768", "light_1024x768"):
        leg_png, leg_boxes = legacy_snaps[key]
        dst_png, dst_boxes = dist_snaps[key]
        for sel, lbox in leg_boxes.items():
            dbox = dst_boxes.get(sel)
            assert dbox is not None, f"[{key}] missing selector {sel} in frontend_dist"
            deltas = {k: abs(lbox[k] - dbox[k]) for k in ("x", "y", "w", "h")}
            assert all(v == 0 for v in deltas.values()), (
                f"[{key}] layout delta != 0px for {sel}: legacy={lbox}, dist={dbox}, deltas={deltas}"
            )
        diff_pct = compute_pixel_diff_pct(leg_png, dst_png)
        print(f"Parity [{key}]: layout_delta=0px, pixel_diff={diff_pct}%")
        assert diff_pct < 0.5, f"[{key}] pixel_diff={diff_pct}% exceeds 0.5% threshold"

    run_12_module_e2e(browser_exe, dist_dir, out_dir)


if __name__ == "__main__":
    main()

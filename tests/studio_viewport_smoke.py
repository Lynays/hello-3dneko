"""Optional Chrome/WebGL2 check. Run from the repo: python -m tests.studio_viewport_smoke <chrome>."""
import json
import struct
import subprocess
import sys
import tempfile
import threading
from pathlib import Path

from pipeline.studio_http import UI_HTML_PATH, render_ui_html
from pipeline.studio_server import StudioStateManager, _StudioHTTPServer, make_handler


def triangle():
    binary = struct.pack("<9f", 0, 0, 0, 1, 0, 0, 0, 1, 0)
    doc = {"asset": {"version": "2.0"}, "buffers": [{"byteLength": len(binary)}],
           "bufferViews": [{"buffer": 0, "byteLength": len(binary)}],
           "accessors": [{"bufferView": 0, "componentType": 5126, "count": 3, "type": "VEC3",
                          "min": [0, 0, 0], "max": [1, 1, 0]}],
           "meshes": [{"primitives": [{"attributes": {"POSITION": 0}}]}],
           "nodes": [{"mesh": 0}], "scenes": [{"nodes": [0]}], "scene": 0}
    data = json.dumps(doc).encode()
    data += b" " * (-len(data) % 4)
    return (struct.pack("<4sIII4s", b"glTF", 2, 28 + len(data) + len(binary), len(data), b"JSON")
            + data + struct.pack("<I4s", len(binary), b"BIN\0") + binary)


SCRIPT = r"""
import { $, ui, renderAll } from '/static/js/core/store.js';
import { initViewport, startViewportLoop } from '/static/js/modules/viewport.js';
import { WebGL2StudioViewport } from '/static/js/modules/webgl_viewport.js';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const check = (ok, why) => { if (!ok) throw new Error(why); };
try {
  const loaded = [];
  const original = WebGL2StudioViewport.prototype.loadGlbArrayBuffer;
  WebGL2StudioViewport.prototype.loadGlbArrayBuffer = function(buf, name) {
    const result = original.call(this, buf, name);
    loaded.push(name);
    return result;
  };
  const S = ui.serverState = await (await fetch('/api/state')).json();
  S.onboarding_completed = true;
  ui.mode = 'viewport3d';
  const nativeFetch = window.fetch;
  const data = await (await nativeFetch('/api/stage/glb/m4_model')).arrayBuffer();
  const downloaded = [];
  HTMLAnchorElement.prototype.click = function() { downloaded.push(this.download); };
  let release;
  window.fetch = (url, opts) => url === '/api/stage/glb/m4_model'
    ? new Promise(resolve => { release = () => resolve(new Response(data)); })
    : nativeFetch(url, opts);
  initViewport();
  S.active_stage = 'm4_model';
  renderAll();
  check(release, 'GLB request not started');
  S.active_stage = 'm5_assemble';
  renderAll();
  for (let i = 0; i < 40 && !loaded.length; i++) await sleep(50);
  release();
  await sleep(50);
  check(loaded.join() === 'b.glb', 'out-of-order: ' + loaded);
  startViewportLoop();
  const gl = $('v3d-canvas').getContext('webgl2');
  check(gl && gl.getError() === gl.NO_ERROR, 'WebGL draw error');
  const transfer = new DataTransfer();
  transfer.items.add(new File([data], 'local.glb'));
  $('v3d-box').dispatchEvent(new DragEvent('drop', {dataTransfer: transfer}));
  for (let i = 0; i < 40 && loaded.length < 2; i++) await sleep(50);
  check(loaded[1] === 'local.glb', 'local drag/drop');
  $('btn-v3d-download-model').click();
  $('live-download-model').click();
  for (let i = 0; i < 40 && downloaded.length < 2; i++) await sleep(50);
  check(downloaded.join() === 'local.glb,b.glb', 'wrong download: ' + downloaded);
  $('btn-v3d-reset-mesh').click();
  renderAll();
  await sleep(100);
  check(loaded.length === 2 && !$('v3d-empty-overlay').classList.contains('hidden'), 'clear undone');
  S.active_stage = 'm6_heatmap';
  renderAll();
  check($('btn-v3d-download-model').disabled, 'stale download');
  document.body.dataset.smoke = 'passed';
} catch (error) { document.body.dataset.smoke = 'failed: ' + error.message; }
"""


def run(chrome, root):
    manager = StudioStateManager(root)
    manager.apply_workflow_preset("modular_7")
    for sid, filename in (("m4_model", "a.glb"), ("m5_assemble", "b.glb")):
        path = root / filename
        path.write_bytes(triangle())
        manager.switch_asset(sid, asset_path=str(path))

    class Handler(make_handler(manager)):
        def do_GET(self):
            if self.path == "/smoke":
                page = render_ui_html(UI_HTML_PATH).replace(
                    b'src="/static/js/main.js">', b">" + SCRIPT.encode())
                self._send_bytes(200, "text/html; charset=utf-8", page)
            else:
                super().do_GET()

    with _StudioHTTPServer(("127.0.0.1", 0), Handler) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            proc = subprocess.run(
                [chrome, "--headless", "--no-first-run", "--disable-background-networking",
                 "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--dump-dom",
                 "--virtual-time-budget=8000", f"--user-data-dir={root / 'profile'}",
                 f"http://127.0.0.1:{server.server_port}/smoke"],
                capture_output=True, timeout=45, check=True,
            )
            if b'data-smoke="passed"' not in proc.stdout:
                raise AssertionError(proc.stdout.partition(b"<body")[2][:240] or proc.stderr[-400:])
            print("Studio WebGL2 stage switching, local GLB, downloads and reset OK")
        finally:
            server.shutdown()


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as td:
        run(sys.argv[1], Path(td))

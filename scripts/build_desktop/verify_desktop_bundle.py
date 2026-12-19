"""Compliance audit and isolated runtime smoke verification for assembled Tauri desktop resources."""

from __future__ import annotations

import argparse
import ast
import json
import os
import re
import secrets
import subprocess
import tempfile
import urllib.error
import urllib.request
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]

BLENDER_MODULES = {"bpy", "bmesh", "mathutils", "pymeshlab", "curiomesh"}
GRE_BLENDER_WORKERS = {"blender_io", "pipeline_worker", "cli", "p3_cli", "p4_cli", "qa_cli"}

REQUIRED_RESOURCE_FILES = (
    "runtime/python/python.exe",
    "backend/run_pipeline.py",
    "backend/neko_sandbox/schema.sql",
    "backend/neko_sandbox/studio.py",
    "backend/frontend_dist/index.html",
    "backend/LICENSE",
    "backend/NOTICE",
    "backend/blender_scripts/LICENSE-GPL-3.0-NOTICE.md",
    "backend/knowledge/README.md",
    "backend/docs/GRAPHICS_AND_3D_GLOSSARY.md",
    "backend/knowledge/glossary_3dneko_meta.json",
)

FORBIDDEN_GLOBAL_NAMES = {
    ".git",
    ".venv",
    "venv",
    "node_modules",
    "experimental",
    ".env",
    "blender.exe",
}

FORBIDDEN_BACKEND_NAMES = FORBIDDEN_GLOBAL_NAMES | {"projects", "tests"}

FORBIDDEN_EXTS = {".blend", ".blend1", ".blend2", ".glb", ".gltf", ".fbx", ".obj", ".stl", ".exr"}
DRIVE_PATH_RE = re.compile(r"(?i)\b[A-Z]:(?:\\{1,2}|/)[^\\/\s\"'<>]")


def audit_bundle(resources_dir: Path, rust_src_dir: Path | None = None) -> None:
    if not resources_dir.is_dir():
        raise FileNotFoundError(f"Resources directory does not exist: {resources_dir}")

    for rel in REQUIRED_RESOURCE_FILES:
        target = resources_dir / rel
        if not target.is_file():
            raise AssertionError(f"Missing required desktop bundle file: {target}")

    pth_files = sorted((resources_dir / "runtime" / "python").glob("python*._pth"))
    if not pth_files:
        raise AssertionError("Missing python*._pth in bundled runtime")
    pth_text = pth_files[0].read_text(encoding="utf-8")
    if "import site" not in pth_text or r"..\..\backend" not in pth_text:
        raise AssertionError(f"Invalid python ._pth configuration: {pth_files[0]}")

    backend_dir = resources_dir / "backend"
    for p in resources_dir.rglob("*"):
        if p.name.lower() in FORBIDDEN_GLOBAL_NAMES or p.name.lower().startswith(".env."):
            raise AssertionError(f"Forbidden entry in desktop bundle: {p}")
        if p.is_file() and p.suffix.lower() in FORBIDDEN_EXTS:
            raise AssertionError(f"Forbidden asset artifact in desktop bundle: {p}")

    for p in backend_dir.rglob("*"):
        if p.name.lower() in FORBIDDEN_BACKEND_NAMES:
            raise AssertionError(f"Forbidden repo entry in bundled backend: {p}")

    # Verify Apache-2.0 / GPL-3.0 boundary across bundled backend
    apache_py = [backend_dir / "run_pipeline.py"]
    for sub in ("pipeline", "gre", "neko_sandbox"):
        sub_dir = backend_dir / sub
        if sub_dir.is_dir():
            for fp in sorted(sub_dir.rglob("*.py")):
                if sub == "gre" and fp.stem in GRE_BLENDER_WORKERS:
                    continue
                apache_py.append(fp)

    for fp in apache_py:
        src = fp.read_text(encoding="utf-8-sig")
        for node in ast.walk(ast.parse(src, filename=str(fp))):
            if isinstance(node, ast.Import):
                mods = [a.name for a in node.names]
            elif isinstance(node, ast.ImportFrom):
                mods = [node.module or ""]
                if node.module == "gre":
                    mods.extend(f"gre.{a.name}" for a in node.names)
            else:
                continue
            for m in mods:
                root, _, sub = m.partition(".")
                is_worker = root in {"blender_scripts", "gpl_workers"} or (
                    root == "gre" and sub.split(".", 1)[0] in GRE_BLENDER_WORKERS
                )
                if root in BLENDER_MODULES or is_worker:
                    raise AssertionError(f"Cross-process GPL boundary violation in {fp}:{node.lineno} ({m})")

    # Hygiene scan: zero hardcoded drive paths across bundled backend & Rust source
    scan_paths = [
        p for p in backend_dir.rglob("*") if p.is_file() and p.suffix.lower() in {".py", ".md", ".json", ".yaml", ".toml"}
    ]
    if rust_src_dir and rust_src_dir.is_dir():
        scan_paths.extend(p for p in rust_src_dir.rglob("*.rs") if p.is_file())

    for fp in scan_paths:
        text = fp.read_text(encoding="utf-8-sig", errors="ignore")
        m = DRIVE_PATH_RE.search(text)
        if m:
            raise AssertionError(f"Hardcoded drive path {m.group(0)!r} found in {fp}")


def smoke_test_bundled_python(resources_dir: Path) -> None:
    python_exe = resources_dir / "runtime" / "python" / "python.exe"
    backend_dir = resources_dir / "backend"
    run_py = backend_dir / "run_pipeline.py"

    clean_env = {
        "SYSTEMROOT": os.environ.get("SYSTEMROOT", ""),
        "WINDIR": os.environ.get("WINDIR", ""),
        "TEMP": os.environ.get("TEMP", ""),
        "TMP": os.environ.get("TMP", ""),
        "PATH": str(python_exe.parent),
        "PYTHONNOUSERSITE": "1",
        "PYTHONUNBUFFERED": "1",
        "PYTHONUTF8": "1",
    }

    # 1. Isolated import test (PIL, requests, numpy, scipy, cv2, studio_server, face_expressions, zero bpy)
    import_check = subprocess.run(
        [
            str(python_exe), "-B",
            "-c",
            (
                "import importlib.util, PIL, requests, numpy, scipy, cv2, "
                "pipeline.studio_server, pipeline.face_expressions, "
                "pipeline.face_expressions.cli, pipeline.face_expressions.lid_fit; "
                "assert importlib.util.find_spec('bpy') is None; "
                "print('BUNDLE_IMPORTS_OK')"
            ),
        ],
        cwd=str(backend_dir),
        env=clean_env,
        capture_output=True,
        text=True,
        timeout=30,
    )
    if import_check.returncode != 0 or "BUNDLE_IMPORTS_OK" not in import_check.stdout:
        raise AssertionError(
            f"Bundled import check failed ({import_check.returncode}):\n"
            f"stdout={import_check.stdout}\nstderr={import_check.stderr}"
        )

    face_cli_check = subprocess.run(
        [str(python_exe), "-B", str(run_py), "face-expressions", "--help"],
        cwd=str(backend_dir),
        env=clean_env,
        capture_output=True,
        text=True,
        timeout=20,
    )
    if face_cli_check.returncode != 0 or "patch-eyes" not in face_cli_check.stdout:
        raise AssertionError(
            f"Bundled face-expressions CLI check failed ({face_cli_check.returncode}):\n"
            f"stdout={face_cli_check.stdout}\nstderr={face_cli_check.stderr}"
        )

    # 2. Isolated Studio server startup + auth token + stdin EOF clean shutdown
    token = secrets.token_hex(32)
    with tempfile.TemporaryDirectory() as ws_tmp:
        srv_env = {**clean_env, "HELLO_3DNEKO_STUDIO_TOKEN": token}
        proc = subprocess.Popen(
            [
                str(python_exe), "-B",
                str(run_py),
                "studio",
                "--host",
                "127.0.0.1",
                "--port",
                "0",
                "--fallback-ephemeral-port",
                "--parent-watchdog-stdin",
                "--workspace",
                ws_tmp,
            ],
            cwd=str(backend_dir),
            env=srv_env,
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
        )
        try:
            assert proc.stdout is not None and proc.stdin is not None
            ready_line = proc.stdout.readline().strip()
            if not ready_line.startswith("HELLO_3DNEKO_READY "):
                stderr_txt = proc.stderr.read() if proc.stderr else ""
                raise AssertionError(f"Expected HELLO_3DNEKO_READY, got {ready_line!r}\n{stderr_txt}")
            info = json.loads(ready_line.split(" ", 1)[1])
            base = info["url"]

            # Health is token-exempt
            with urllib.request.urlopen(f"{base}/api/health", timeout=10) as resp:
                assert resp.status == 200 and json.loads(resp.read().decode("utf-8"))["ok"] is True

            # /api/state requires X-Studio-Token
            try:
                urllib.request.urlopen(f"{base}/api/state", timeout=10)
                raise AssertionError("Expected HTTP 401 for unauthenticated /api/state")
            except urllib.error.HTTPError as err:
                assert err.code == 401

            req_state = urllib.request.Request(
                f"{base}/api/state", headers={"X-Studio-Token": token}
            )
            with urllib.request.urlopen(req_state, timeout=10) as resp:
                assert resp.status == 200 and "stages" in json.loads(resp.read().decode("utf-8"))

            # Exercise multiprocessing, the SQLite schema and actual pack injection in embedded Python.
            def memory(op, **fields):
                request = urllib.request.Request(
                    base + "/api/memory",
                    data=json.dumps(dict(op=op, **fields)).encode(),
                    headers={"X-Studio-Token": token, "Content-Type": "application/json"},
                )
                with urllib.request.urlopen(request, timeout=25) as response:
                    return json.load(response)

            view = memory("enable")
            memory("write", version=view["version"], layer="craft", scope="unit",
                   feature="sample", body="desktop", event="smoke")
            assert memory("packet")["payload"]["neko_memory"]["records"][0]["body"] == "desktop"

            # /api/glossary returns full 125-term catalog, categories, and presets
            req_glossary = urllib.request.Request(
                f"{base}/api/glossary", headers={"X-Studio-Token": token}
            )
            with urllib.request.urlopen(req_glossary, timeout=10) as resp:
                assert resp.status == 200
                glossary_data = json.loads(resp.read().decode("utf-8"))
                assert glossary_data.get("total_catalog", 0) >= 125, (
                    f"Expected total_catalog >= 125, got {glossary_data.get('total_catalog')!r}"
                )
                assert len(glossary_data.get("categories") or []) > 0, "Expected non-empty glossary categories"
                assert len(glossary_data.get("presets") or []) > 0, "Expected non-empty glossary presets"

            # /api/skills returns 10 skill nodes and /api/skills/skill_retopo returns non-empty markdown
            req_skills = urllib.request.Request(
                f"{base}/api/skills", headers={"X-Studio-Token": token}
            )
            with urllib.request.urlopen(req_skills, timeout=10) as resp:
                assert resp.status == 200
                skills_data = json.loads(resp.read().decode("utf-8"))
                skills_list = skills_data.get("skills") or []
                assert len(skills_list) == 10, f"Expected 10 skill nodes, got {len(skills_list)}"

            req_skill_retopo = urllib.request.Request(
                f"{base}/api/skills/skill_retopo", headers={"X-Studio-Token": token}
            )
            with urllib.request.urlopen(req_skill_retopo, timeout=10) as resp:
                assert resp.status == 200
                retopo_detail = json.loads(resp.read().decode("utf-8"))
                docs = retopo_detail.get("documents") or []
                assert len(docs) > 0, "Expected documents for skill_retopo"
                assert any(d.get("exists") and str(d.get("content") or "").strip() for d in docs), (
                    "Expected non-empty markdown content for skill_retopo"
                )

            # /mcp ping works cleanly
            req_mcp = urllib.request.Request(
                f"{base}/mcp",
                data=json.dumps({"jsonrpc": "2.0", "id": 1, "method": "ping"}).encode("utf-8"),
                method="POST",
                headers={"Content-Type": "application/json"},
            )
            with urllib.request.urlopen(req_mcp, timeout=10) as resp:
                assert resp.status == 200 and json.loads(resp.read().decode("utf-8"))["result"] == {}

            # Closing stdin triggers watchdog shutdown cleanly
            proc.stdin.close()
            rc = proc.wait(timeout=8)
            assert rc == 0, f"Expected clean exit 0 on stdin EOF, got {rc}"
        finally:
            if proc.poll() is None:
                proc.kill()
                proc.wait(timeout=5)
    print("[verify_desktop_bundle] Audit & isolated bundle smoke check PASS")


def main() -> None:
    parser = argparse.ArgumentParser(description="Audit and smoke-test assembled desktop bundle")
    parser.add_argument("--resources-dir", default=str(REPO_ROOT / "desktop" / "src-tauri" / "resources"))
    parser.add_argument("--rust-src-dir", default=str(REPO_ROOT / "desktop" / "src-tauri" / "src"))
    parser.add_argument("--skip-smoke", action="store_true")
    args = parser.parse_args()

    res_dir = Path(args.resources_dir)
    audit_bundle(res_dir, Path(args.rust_src_dir))
    if not args.skip_smoke:
        smoke_test_bundled_python(res_dir)


if __name__ == "__main__":
    main()

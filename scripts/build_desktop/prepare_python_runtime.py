"""Assemble Windows Embeddable Python 3.12 + whitelisted Apache/GPL-separated backend into Tauri resources."""

from __future__ import annotations

import argparse
import hashlib
import shutil
import subprocess
import sys
import urllib.request
import zipfile
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]

PYTHON_VERSION = "3.12.8"
PYTHON_EMBED_URL = f"https://www.python.org/ftp/python/{PYTHON_VERSION}/python-{PYTHON_VERSION}-embed-amd64.zip"
PYTHON_EMBED_SHA256 = "8d3f33be9eb810f23c102f08475af2854e50484b8e4e06275e937be61ce3d2fb"

PINNED_PACKAGES = (
    "pillow==11.1.0",
    "requests==2.32.3",
    "numpy==2.2.3",
    "scipy==1.15.2",
    "opencv-python-headless==4.11.0.86",
)

BACKEND_WHITELIST_DIRS = (
    "pipeline",
    "neko_sandbox",
    "frontend_dist",
    "gre",
    "templates",
    "skills",
    "blender_scripts",
    "gpl_workers",
)

BACKEND_WHITELIST_FILES = (
    "run_pipeline.py",
    "LICENSE",
    "NOTICE",
    "knowledge/README.md",
    "docs/GRAPHICS_AND_3D_GLOSSARY.md",
    "knowledge/glossary_3dneko_meta.json",
)

FORBIDDEN_DIR_NAMES = {
    "__pycache__",
    ".git",
    ".venv",
    "venv",
    "node_modules",
    "projects",
    "tests",
    "experimental",
}

FORBIDDEN_EXTS = {
    ".pyc",
    ".pyo",
    ".blend",
    ".blend1",
    ".blend2",
    ".glb",
    ".gltf",
    ".fbx",
    ".obj",
    ".stl",
    ".exr",
}


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def ensure_embeddable_zip(cache_dir: Path, expected_sha256: str = PYTHON_EMBED_SHA256) -> Path:
    cache_dir.mkdir(parents=True, exist_ok=True)
    zip_path = cache_dir / f"python-{PYTHON_VERSION}-embed-amd64.zip"
    if zip_path.is_file():
        actual = sha256_file(zip_path)
        if actual.lower() == expected_sha256.lower():
            return zip_path
        zip_path.unlink()

    print(f"[prepare_python_runtime] Downloading {PYTHON_EMBED_URL} ...")
    urllib.request.urlretrieve(PYTHON_EMBED_URL, zip_path)
    actual = sha256_file(zip_path)
    if actual.lower() != expected_sha256.lower():
        zip_path.unlink(missing_ok=True)
        raise RuntimeError(
            f"SHA-256 mismatch for {zip_path.name}: expected {expected_sha256}, got {actual}"
        )
    return zip_path


def patch_pth_file(python_dir: Path) -> Path:
    pth_candidates = sorted(python_dir.glob("python*._pth"))
    if not pth_candidates:
        raise FileNotFoundError(f"No python*._pth file found in {python_dir}")
    pth_path = pth_candidates[0]
    zip_name = next((p.name for p in python_dir.glob("python*.zip")), "python312.zip")
    lines = [
        zip_name,
        ".",
        r"Lib\site-packages",
        r"..\..\backend",
        "import site",
        "",
    ]
    pth_path.write_text("\n".join(lines), encoding="utf-8")
    return pth_path


def strip_python_caches(root: Path) -> None:
    for p in sorted(root.rglob("__pycache__"), reverse=True):
        if p.is_dir():
            shutil.rmtree(p, ignore_errors=True)
    for ext in ("*.pyc", "*.pyo"):
        for f in root.rglob(ext):
            f.unlink(missing_ok=True)


def install_pinned_site_packages(
    site_packages: Path,
    pip_python: str = sys.executable,
    packages: tuple[str, ...] = PINNED_PACKAGES,
) -> None:
    site_packages.mkdir(parents=True, exist_ok=True)
    cmd = [
        pip_python,
        "-m",
        "pip",
        "install",
        "--no-input",
        "--disable-pip-version-check",
        "--upgrade",
        "--python-version",
        "3.12",
        "--implementation",
        "cp",
        "--abi",
        "cp312",
        "--platform",
        "win_amd64",
        "--only-binary=:all:",
        "--target",
        str(site_packages),
        *packages,
    ]
    print("[prepare_python_runtime] Installing pinned packages:", ", ".join(packages))
    subprocess.run(cmd, check=True)
    strip_python_caches(site_packages)


def _copy_ignore(_dir: str, entries: list[str]) -> list[str]:
    ignored: list[str] = []
    for name in entries:
        lower = name.lower()
        if name in FORBIDDEN_DIR_NAMES or lower in {".env", "blender.exe"} or lower.startswith(".env."):
            ignored.append(name)
            continue
        if Path(name).suffix.lower() in FORBIDDEN_EXTS:
            ignored.append(name)
    return ignored


def copy_backend_whitelist(repo_root: Path, backend_dir: Path) -> None:
    if backend_dir.exists():
        shutil.rmtree(backend_dir)
    backend_dir.mkdir(parents=True, exist_ok=True)

    for rel_dir in BACKEND_WHITELIST_DIRS:
        src = repo_root / rel_dir
        if not src.is_dir():
            raise FileNotFoundError(f"Missing required backend directory: {src}")
        shutil.copytree(src, backend_dir / rel_dir, ignore=_copy_ignore)

    for rel_file in BACKEND_WHITELIST_FILES:
        src = repo_root / rel_file
        if not src.is_file():
            raise FileNotFoundError(f"Missing required backend file: {src}")
        dst = backend_dir / rel_file
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src, dst)

    strip_python_caches(backend_dir)


def prepare_runtime(
    repo_root: Path = REPO_ROOT,
    resources_dir: Path | None = None,
    cache_dir: Path | None = None,
) -> Path:
    res_root = resources_dir or (repo_root / "desktop" / "src-tauri" / "resources")
    cache_root = cache_dir or (repo_root / "projects" / "desktop_cache")
    runtime_dir = res_root / "runtime" / "python"
    backend_dir = res_root / "backend"

    zip_path = ensure_embeddable_zip(cache_root)
    if runtime_dir.exists():
        shutil.rmtree(runtime_dir)
    runtime_dir.mkdir(parents=True, exist_ok=True)

    with zipfile.ZipFile(zip_path, "r") as zf:
        zf.extractall(runtime_dir)

    patch_pth_file(runtime_dir)
    install_pinned_site_packages(runtime_dir / "Lib" / "site-packages")
    copy_backend_whitelist(repo_root, backend_dir)

    total_bytes = sum(p.stat().st_size for p in res_root.rglob("*") if p.is_file())
    print(f"[prepare_python_runtime] Assembled {res_root} ({total_bytes / (1024 * 1024):.2f} MB)")
    return res_root


def main() -> None:
    parser = argparse.ArgumentParser(description="Assemble Embeddable Python 3.12 desktop runtime")
    parser.add_argument("--resources-dir", default=str(REPO_ROOT / "desktop" / "src-tauri" / "resources"))
    parser.add_argument("--cache-dir", default=str(REPO_ROOT / "projects" / "desktop_cache"))
    args = parser.parse_args()
    prepare_runtime(
        repo_root=REPO_ROOT,
        resources_dir=Path(args.resources_dir),
        cache_dir=Path(args.cache_dir),
    )


if __name__ == "__main__":
    main()

"""Unit tests for desktop packaging assembly and compliance audit scripts."""

from __future__ import annotations

import json
import re
import sys
import tempfile
import unittest
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
SCRIPTS_DIR = REPO_ROOT / "scripts" / "build_desktop"
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import prepare_python_runtime as prep  # noqa: E402
import verify_desktop_bundle as verify  # noqa: E402


class DesktopPackagingTests(unittest.TestCase):
    def test_studio_release_versions_agree(self) -> None:
        def read(path: str) -> str:
            return (REPO_ROOT / path).read_text(encoding="utf-8")

        version = json.loads(read("desktop/src-tauri/tauri.conf.json"))["version"]
        for root in ("desktop", "studio-web"):
            lock = json.loads(read(f"{root}/package-lock.json"))
            self.assertEqual(json.loads(read(f"{root}/package.json"))["version"], version, root)
            self.assertEqual(lock["version"], version, root)
            self.assertEqual(lock["packages"][""]["version"], version, root)
        for path in ("pyproject.toml", "desktop/src-tauri/Cargo.toml"):
            self.assertEqual(re.findall(r'^version = "([^"]+)"', read(path), re.M)[0], version, path)
        self.assertIn(f'name = "hello-3dneko-desktop"\nversion = "{version}"', read("desktop/src-tauri/Cargo.lock"))
        for path in ("studio-web/index.html", "frontend_dist/index.html", "frontend/index.html",
                     "frontend/views/onboarding.html", "frontend/views/topbar.html", "website/index.html"):
            self.assertEqual(set(re.findall(r"\bv(\d+\.\d+\.\d+)\b", read(path))), {version}, path)
        self.assertIn(f"Hello.3DNeko.Studio_{version}_x64-setup.exe", read("README.md"))

    def _create_minimal_bundle(self, root: Path) -> Path:
        res = root / "resources"
        py_dir = res / "runtime" / "python"
        py_dir.mkdir(parents=True)
        (py_dir / "python.exe").write_bytes(b"MZ")
        (py_dir / "python312.zip").write_bytes(b"PK")
        (py_dir / "python312._pth").write_text("python312.zip\n.\n", encoding="utf-8")
        prep.patch_pth_file(py_dir)

        prep.copy_backend_whitelist(REPO_ROOT, res / "backend")
        return res

    def test_whitelist_copy_excludes_forbidden_files_and_keeps_notices(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            # Build synthetic repo layout with forbidden items to test exclusions
            fake_repo = root / "repo"
            for d in ("neko_sandbox", "frontend_dist", "pipeline", "gre", "templates", "skills", "blender_scripts", "gpl_workers", "knowledge", "docs", "projects", "tests", ".git"):
                (fake_repo / d).mkdir(parents=True)
            (fake_repo / "run_pipeline.py").write_text("print('ok')\n", encoding="utf-8")
            (fake_repo / "LICENSE").write_text("Apache-2.0\n", encoding="utf-8")
            (fake_repo / "NOTICE").write_text("Hello 3DNeko Notice\n", encoding="utf-8")
            (fake_repo / "knowledge" / "README.md").write_text("# Schema\n", encoding="utf-8")
            (fake_repo / "knowledge" / "glossary_3dneko_meta.json").write_text('{"presets":[]}\n', encoding="utf-8")
            (fake_repo / "knowledge" / "local.jsonl").write_text("{}\n", encoding="utf-8")
            (fake_repo / "docs" / "GRAPHICS_AND_3D_GLOSSARY.md").write_text("# Glossary\n", encoding="utf-8")
            (fake_repo / "docs" / "INTERNAL.md").write_text("# Excluded\n", encoding="utf-8")
            (fake_repo / "blender_scripts" / "LICENSE-GPL-3.0-NOTICE.md").write_text("GPL-3.0\n", encoding="utf-8")
            (fake_repo / "neko_sandbox" / "schema.sql").write_text("SELECT 1;", encoding="utf-8")
            (fake_repo / "frontend_dist" / "index.html").write_text("<html></html>", encoding="utf-8")
            (fake_repo / "pipeline" / "sample.py").write_text("X = 1\n", encoding="utf-8")
            (fake_repo / "pipeline" / "bad.glb").write_bytes(b"glTF")
            (fake_repo / ".env").write_text("SECRET=123\n", encoding="utf-8")

            backend_out = root / "out_backend"
            prep.copy_backend_whitelist(fake_repo, backend_out)

            self.assertTrue((backend_out / "neko_sandbox" / "schema.sql").is_file())
            self.assertTrue((backend_out / "frontend_dist" / "index.html").is_file())
            self.assertTrue((backend_out / "LICENSE").is_file())
            self.assertTrue((backend_out / "NOTICE").is_file())
            self.assertTrue((backend_out / "blender_scripts" / "LICENSE-GPL-3.0-NOTICE.md").is_file())
            self.assertTrue((backend_out / "knowledge" / "README.md").is_file())
            self.assertTrue((backend_out / "knowledge" / "glossary_3dneko_meta.json").is_file())
            self.assertTrue((backend_out / "docs" / "GRAPHICS_AND_3D_GLOSSARY.md").is_file())
            self.assertFalse((backend_out / "docs" / "INTERNAL.md").exists())
            self.assertFalse((backend_out / "knowledge" / "local.jsonl").exists())
            self.assertFalse((backend_out / ".env").exists())
            self.assertFalse((backend_out / "projects").exists())
            self.assertFalse((backend_out / "tests").exists())
            self.assertFalse((backend_out / "pipeline" / "bad.glb").exists())

    def test_verify_audit_passes_clean_bundle_and_catches_violations(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            res = self._create_minimal_bundle(Path(td))
            verify.audit_bundle(res, REPO_ROOT / "desktop" / "src-tauri" / "src")

            # Missing NOTICE triggers failure
            notice = res / "backend" / "NOTICE"
            notice_text = notice.read_text(encoding="utf-8")
            notice.unlink()
            with self.assertRaises(AssertionError):
                verify.audit_bundle(res)
            notice.write_text(notice_text, encoding="utf-8")

            # Missing glossary markdown or metadata triggers failure
            for rel_glossary in (
                Path("backend/docs/GRAPHICS_AND_3D_GLOSSARY.md"),
                Path("backend/knowledge/glossary_3dneko_meta.json"),
            ):
                gf = res / rel_glossary
                gf_text = gf.read_text(encoding="utf-8")
                gf.unlink()
                with self.assertRaises(AssertionError):
                    verify.audit_bundle(res)
                gf.write_text(gf_text, encoding="utf-8")

            # Forbidden asset triggers failure
            bad_glb = res / "backend" / "sample.glb"
            bad_glb.write_bytes(b"glTF")
            with self.assertRaises(AssertionError):
                verify.audit_bundle(res)
            bad_glb.unlink()

            # Cross-process GPL leak in pipeline/ triggers AST failure
            leak_py = res / "backend" / "pipeline" / "leak_check.py"
            leak_py.write_text("import bpy\n", encoding="utf-8")
            with self.assertRaises(AssertionError):
                verify.audit_bundle(res)
            leak_py.unlink()


if __name__ == "__main__":
    unittest.main()

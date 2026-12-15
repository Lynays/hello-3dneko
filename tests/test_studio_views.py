import io
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
import zipfile

from pipeline.studio_http import _preview_zip
from pipeline.studio_server import StudioStateManager, create_studio_server


class StudioViewsTests(unittest.TestCase):
    def test_legacy_and_new_download(self):
        with TemporaryDirectory() as tmp:
            p = Path(tmp).resolve()
            for count in (3, 10):
                views = {f"angle{i}": f"preview_angle{i}.png" for i in range(count)}
                (p/"preview_report.json").write_text(json.dumps({"renders": views}), encoding="utf8")
                for name in views.values():
                    (p/name).write_bytes(name.encode())
                with zipfile.ZipFile(io.BytesIO(_preview_zip(p))) as z:
                    self.assertEqual(set(z.namelist()), set(views.values()) | {"preview_report.json"})
                (p/views["angle0"]).unlink()
                with self.assertRaises(ValueError):
                    _preview_zip(p)

    def test_restore_legacy_preview(self):
        with TemporaryDirectory() as tmp:
            mgr = StudioStateManager(Path(tmp))
            mgr.apply_workflow_preset("gaussian_van")
            stage = mgr.stages["g1_capture"]
            stage["latest_render"] = {"summary": {"face_count": 676}}
            stage["metrics"] = [{"label": x} for x in ("无头实测面数","四边面率","非流形边","Cycles 耗时")]
            mgr.apply_workflow_preset("agent_scratch")
            mgr.stages["m6_heatmap"]["metrics"][0]["val"] = "1.23"
            mgr._save_persisted()
            mgr = StudioStateManager(Path(tmp))
            self.assertEqual(mgr.stages["m6_heatmap"]["metrics"][0]["val"], "1.23")
            mgr.apply_workflow_preset("gaussian_van")
            self.assertEqual(mgr.stages["g1_capture"]["metrics"][0]["label"], "Source Frames")
            self.assertEqual(mgr.stages["g1_capture"]["latest_render"]["summary"]["face_count"], 676)

    def test_only_one_listener(self):
        with TemporaryDirectory() as tmp:
            server, _ = create_studio_server(port=0, workspace_dir=Path(tmp))
            with server, self.assertRaises(OSError):
                duplicate, _ = create_studio_server(port=server.server_port, workspace_dir=Path(tmp))
                duplicate.server_close()

"""Deterministic subprocess and scheduling fixtures. No Blender or external service needed."""
import io
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

from pipeline.studio_server import StudioStateManager


class PreviewLifecycleTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.manager = StudioStateManager(self.root)
        self.manager._resolve_blender = lambda: "blender"
        self.manager.apply_workflow_preset("modular_7")
        self.sid = "m4_model"
        self.stage = self.manager.stages[self.sid]
        self.a, self.b = self.root / "a.glb", self.root / "b.glb"
        for path in (self.a, self.b):
            path.touch()
        self.manager.switch_asset(self.sid, asset_path=str(self.a))
        self.queue = []
        self.report = json.dumps({"renders": {"front": "preview_front.png"}})

        def spawn(cmd, **kwargs):
            folder = Path(cmd[cmd.index("--out") + 1])
            (folder / "preview_report.json").write_text(self.report, encoding="utf8")
            (folder / "preview_front.png").write_bytes(b"fixture")
            proc = Mock(stdout=io.StringIO())
            proc.wait.return_value = proc.poll.return_value = 0
            return proc

        for p in (patch("pipeline.studio_jobs.subprocess.Popen", side_effect=spawn),
                  patch("pipeline.studio_jobs.threading.Thread", side_effect=lambda target, **kw: Mock(start=lambda: self.queue.append(target)))):
            p.start()
            self.addCleanup(p.stop)

    def start(self, path=None):
        return self.manager.start_blender_preview(self.sid, input_path=str(path or self.a))["id"]

    def test_old_render_never_rebinds_after_switch(self):
        self.stage.update(latest_triage={"old": True}, latest_render={"old": True})
        jid = self.start()
        self.manager.switch_asset(self.sid, asset_path=str(self.b))
        self.queue.pop()()
        self.assertEqual(self.stage["asset_path"], str(self.b))
        self.assertIsNone(self.stage["latest_render"])
        self.assertIsNone(self.stage["latest_triage"])
        self.assertEqual(self.manager.jobs[jid]["result"]["run_id"], jid)

    def test_newest_request_wins_out_of_order(self):
        self.start()
        new = self.start(self.b)
        self.queue.pop()()
        self.queue.pop()()
        self.assertEqual(self.stage["latest_render"]["run_id"], new)
        self.assertEqual(self.stage["asset_path"], str(self.b))

    def test_broken_reports_release_running_state(self):
        for self.report in ("{", '{"renders":{}}', '{"renders":{"left":"preview_left.png"}}'):
            with self.subTest(report=self.report):
                jid = self.start()
                self.queue.pop()()
                job = self.manager.jobs[jid]
                self.assertEqual(job["status"], "failed")
                self.assertTrue(job["error"])
                self.assertEqual(job["progress"]["phase"], "failed")
                self.assertNotIn(jid, self.manager._active_procs)
                self.assertIsNone(self.stage["latest_render"])

    def test_triage_stays_in_original_preset(self):
        self.manager._run_triage_asset = lambda *_: {"parts": []}
        self.manager.start_triage(self.sid, sync=False)
        self.manager.apply_workflow_preset("agent_scratch")
        self.queue.pop()()
        self.assertIsNone(self.manager.stages[self.sid].get("latest_triage"))
        self.assertTrue(self.stage["latest_triage"])

    def test_reexport_same_path_invalidates_old_results(self):
        jid = self.start()
        revision = self.stage["asset_revision"]
        self.manager.switch_asset(self.sid, asset_path=str(self.a))
        self.queue.pop()()
        self.assertNotEqual(revision, self.stage["asset_revision"])
        self.assertFalse(self.manager.jobs[jid]["published"])
        self.assertIsNone(self.stage["latest_render"])

    def test_failed_save_rolls_back_and_releases_job(self):
        before = self.stage.copy()
        jid = self.start(self.b)
        with patch.object(self.manager, "_save_persisted", side_effect=OSError("disk full")):
            self.queue.pop()()
        self.assertEqual(self.manager.jobs[jid]["status"], "failed")
        self.assertEqual(self.stage, before)
        self.assertFalse(self.manager._latest_stage_jobs)

    def test_cancel_capability_tracks_real_process(self):
        jid = self.start()
        job = self.manager.jobs[jid]
        proc = self.manager._active_procs[jid]
        proc.poll.return_value = None
        self.assertTrue(self.manager._sanitize_job(job)["can_cancel"])
        proc.poll.return_value = 0
        self.assertFalse(self.manager._sanitize_job(job)["can_cancel"])
        self.queue.pop()()
        self.assertFalse(self.manager._sanitize_job(job)["can_cancel"])

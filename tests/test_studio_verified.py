from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from pipeline.studio_server import StudioStateManager


class StudioGateTests(unittest.TestCase):
    def test_approval_and_recheck(self):
        with TemporaryDirectory() as tmp:
            m = StudioStateManager(Path(tmp))
            for preset, sid in [("agent_scratch", "m6_heatmap"), ("gaussian_van", "g3_splat"), ("modular_7", "m5_assemble")]:
                m.apply_workflow_preset(preset)
                stage = m.stages[sid]
                with self.assertRaises(ValueError):
                    m.update_gate(sid, "approve")
                self.assertFalse(any(c["ok"] for c in stage["gate_checks"]))
                for i in range(len(stage["gate_checks"])):
                    m.update_gate(sid, "", i, True)
                if sid.startswith("m"):
                    with self.assertRaises(ValueError):
                        m.update_gate(sid, "approve")
                    m.modular_units = [{"id": "u", "status": "alert"}]
                    with self.assertRaises(ValueError):
                        m.update_gate(sid, "approve")
                    m.modular_units[0]["status"] = "assembled"
                stage["tickets"] = [{"status":"open"}]
                with self.assertRaises(ValueError):
                    m.update_gate(sid, "approve")
                stage["tickets"].clear()
                stage["metrics"][0].update(val="0", ok=False)
                with self.assertRaises(ValueError):
                    m.update_gate(sid, "approve")
                stage["metrics"][0].update(val="1.12", ok=True)
                m.update_gate(sid, "approve")
                self.assertEqual(m.snapshot_state()["stages"][sid]["status"], "passed")
                m.update_gate(sid, "", 0, False)
                self.assertEqual(m.snapshot_state()["stages"][sid]["status"], "review")

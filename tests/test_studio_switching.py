from pipeline.studio_server import StudioStateManager
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

class Switching(unittest.TestCase):
    def test_restore(self):
        with TemporaryDirectory() as tmp:
            state = StudioStateManager(Path(tmp))
            state.apply_workflow_preset("agent_scratch")
            state.upsert_modular_unit({"name":"shoulder","stretch":1.99})
            uid = state.active_unit_id
            state.active_stage = "m3_units"
            state.stages["m3_units"]["title"] = "shoulder study"
            state.save_graph_layout({"nodes": {"m3_units": {"x": 100, "y": 200}}})
            state.apply_workflow_preset("gaussian_van")
            self.assertEqual(state.graph_layout["nodes"], {})
            self.assertEqual(state.modular_units, [])
            state = StudioStateManager(Path(tmp))
            self.assertEqual(state.workflow_preset, "gaussian_van")
            state.apply_workflow_preset("agent_scratch")
            state = StudioStateManager(Path(tmp))
            self.assertEqual(state.workflow_preset, "agent_scratch")
            self.assertEqual(state.active_stage, "m3_units")
            self.assertEqual(state.stages["m3_units"]["title"], "shoulder study")
            self.assertEqual(state.active_unit_id, uid)
            self.assertEqual(state.graph_layout["nodes"]["m3_units"]["x"], 100)
            self.assertEqual(state.modular_units[0]["stretch"], 1.99)


"""Regression coverage for the workspace adapter, using temporary local vaults."""
import json
import sqlite3
import tempfile
import unittest
from pathlib import Path

from neko_sandbox.sample import tuft
from pipeline.studio_server import StudioStateManager


class StudioMemoryTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.restart()

    def restart(self):
        if hasattr(self, "manager"):
            self.manager.memory.close()
        self.manager = StudioStateManager(self.root)
        self.addCleanup(self.manager.memory.close)

    def action(self, op, **data):
        return self.manager.memory.action(op, data)

    def tool(self, name, **params):
        response = self.manager.handle_mcp_rpc({
            "jsonrpc": "2.0", "method": "tools/call", "id": 1,
            "params": {"name": name, "arguments": params},
        })
        self.assertNotIn("error", response)
        return json.loads(response["result"]["content"][0]["text"])

    def pin(self, view):
        return self.action("pin", version=view["version"], tip=view["tip"], run=view["run"],
                           goal="Hair", cursor="Split", next="Preview")

    def test_opt_in_dispatch_restart_and_disable(self):
        self.assertEqual(self.action("view"), {"enabled": False})
        self.assertNotIn("neko_memory", self.manager.build_task_pack("s1")[1])
        self.assertFalse((self.root / ".neko-memory").exists())
        v = self.action("enable")
        draft = dict(version=v["version"], feature="strand", scope="style", layer="craft", body="draft-78")
        proposal = self.tool("neko_propose", **draft)
        self.assertEqual(self.tool("neko_recall", layer="craft"), [])
        v = self.action("write", proposal=proposal["pending"], event="save", **draft)
        self.assertEqual(v["inbox"], [])
        self.assertEqual(self.tool("neko_recall", layer="craft")[0]["body"], "draft-78")
        self.assertNotIn("draft-78", json.dumps(self.manager.mcp_activity))
        job = self.manager.dispatch_to_agent("s1", agent_id="mcp_bridge")
        self.assertIn("draft-78", job["prompt"])
        self.assertEqual(job["payload"]["neko_memory"]["records"], v["active"])
        self.action("hold", value=True)
        self.assertEqual(self.manager.pull_dispatch()["count"], 0)
        self.restart()
        with self.assertRaises(ValueError):
            self.manager.build_task_pack("s1")
        self.action("hold", value=False)
        self.assertEqual(self.tool("neko_task_pack")["payload"]["neko_memory"]["records"], v["active"])
        self.action("disable")
        self.restart()
        self.assertNotIn("neko_memory", self.manager.build_task_pack("s1")[1])
        self.assertEqual(self.action("enable")["active"], v["active"])

    def test_approval_rechecks_original_context(self):
        view = self.action("enable")
        draft = dict(version=view["version"], feature="color", scope="style", layer="taste", body="red")
        suggestion = self.tool("neko_propose", **draft)
        other = self.action("context", version=view["version"], part=view["ctx"]["part"], style="B")
        draft["version"] = other["version"]
        with self.assertRaisesRegex(ValueError, "提案上下文"):
            self.action("write", proposal=suggestion["pending"], event="wrong", **draft)
        self.assertEqual(self.action("view")["active"], [])

    def test_effective_record_changes_and_disjoint_branches(self):
        view = self.action("enable")
        v = self.action("write", version=view["version"], layer="taste", scope="style",
                        feature="color", body="red", event="one")
        pinned = self.pin(v)
        seq = v["active"][0]["seq"]
        changed = self.action("ignore", version=v["version"], seqs=[seq])
        self.assertEqual(changed["resume"]["retired"], [seq])
        self.assertEqual(self.action("packet")["payload"]["neko_memory"]["records"], [])
        self.assertFalse(self.pin(changed)["resume"]["holds"])
        fork = self.action("fork", version=v["version"], cp=pinned["tip"])
        self.assertEqual(fork["active"], v["active"])
        changed = self.action("context", version=v["version"], part=v["ctx"]["part"], style="B")
        self.assertIn("context_changed", changed["resume"]["holds"])
        self.assertIn("memory_changed", changed["resume"]["holds"])

    def test_corrupt_only_snapshot_allows_recovery(self):
        self.pin(self.action("enable"))
        self.manager.memory.close()
        root = self.root / ".neko-memory" / "vault"
        db = sqlite3.connect(root / "vault.sqlite")
        try:
            digest = db.execute("SELECT state_hash FROM snapshot").fetchone()[0]
        finally:
            db.close()
        (root / "objects" / digest).write_bytes(b"broken")
        self.restart()
        view = self.action("view")
        self.assertIn("no_intact_checkpoint", view["resume"]["holds"])
        self.assertFalse(view["resume"]["auto_execute"])
        self.assertEqual(self.pin(view)["resume"]["holds"], [])

    def test_character_scope_uses_file_contents(self):
        self.action("enable")
        a, b = self.root / "a.glb", self.root / "b.glb"
        a.write_bytes(tuft(.4))
        b.write_bytes(a.read_bytes())
        self.manager.switch_asset("s1", str(a))
        view = self.action("view")
        self.action("write", version=view["version"], layer="craft", scope="character",
                    feature="shape", body="split", event="model")
        self.manager.switch_asset("s2", str(b))
        self.assertEqual(len(self.action("view")["active"]), 1)
        b.write_bytes(tuft(.8))
        self.assertFalse(self.action("view")["active"])

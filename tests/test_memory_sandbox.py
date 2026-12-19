"""Run real local HTTP, MCP and SQLite acceptance in an isolated workspace."""

import tempfile
import unittest
from pathlib import Path

from neko_sandbox.verify import test as run_sandbox_check


class MemorySandboxTests(unittest.TestCase):
    def test_restart_and_studio_bridge(self):
        with tempfile.TemporaryDirectory() as root:
            run_sandbox_check(Path(root))

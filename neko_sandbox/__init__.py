"""Local Studio memory sandbox."""

import os
from pathlib import Path


def default_data_dir():
    root = Path(__file__).resolve().parents[1]
    if (root / "Start.cmd").is_file() and (root / "frontend").is_dir():
        return root / "sandbox-data"
    base = os.environ.get("LOCALAPPDATA") or os.environ.get("XDG_DATA_HOME")
    return (Path(base) if base else Path.home() / ".local" / "share") / "HelloNeko" / "sandbox-data"

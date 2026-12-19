"""stdio adapter for a local sandbox. Reads the short-lived credential on each call."""

import argparse
import json
import re
import sys
import urllib.request
from pathlib import Path

if __package__:
    from . import default_data_dir
else:
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    from neko_sandbox import default_data_dir


class Direct(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def call(root, obj):
    endpoint = (root / "URL.txt").read_text().strip()
    if not re.fullmatch(r"http://127\.0\.0\.1:[0-9]{1,5}", endpoint):
        raise ValueError("Invalid sandbox address")
    token = (root / ".session").read_text().strip()
    req = urllib.request.Request(
        endpoint + "/mcp",
        data=json.dumps(obj).encode(),
        headers={"Content-Type": "application/json", "Authorization": "Bearer " + token},
    )
    with urllib.request.build_opener(urllib.request.ProxyHandler({}), Direct()).open(
        req, timeout=15
    ) as response:
        raw = response.read()
        return json.loads(raw) if raw else None


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--data", type=Path, default=default_data_dir())
    args = p.parse_args()
    for line in sys.stdin.buffer:
        obj = {}
        try:
            obj = json.loads(line)
            out = call(args.data, obj)
        except (OSError, ValueError, TimeoutError, RecursionError):
            out = {
                "jsonrpc": "2.0",
                "id": obj.get("id") if isinstance(obj, dict) else None,
                "error": {
                    "code": -32001,
                    "message": "Check sandbox availability and data directory",
                },
            }
        if out is not None:
            print(json.dumps(out, ensure_ascii=True), flush=True)


if __name__ == "__main__":
    main()

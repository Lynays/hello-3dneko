"""Studio integration shared by the desktop workspace and the isolated demonstration."""
from __future__ import annotations

import hashlib
import json
import re
import shutil
import struct
from pathlib import Path

from .memory import encode, require, sha
from .sample import tuft
from .vault import Bridge, field

LIMIT = 64 * 1024 * 1024
API = {
    "view",
    "context",
    "write",
    "revoke",
    "history",
    "ignore",
    "hold",
    "pin",
    "fork",
    "branch",
    "backup",
    "packet",
    "discard",
    "learn",
    "recall",
    "study",
    "create_ticket",
}


def validate_glb(blob):
    require(
        20 < len(blob) <= LIMIT and struct.unpack_from("<4sII", blob) == (b"glTF", 2, len(blob)),
        "需要 GLB 2.0 文件（≤64 MiB）",
    )
    length, typ = struct.unpack_from("<I4s", blob, 12)
    require(typ == b"JSON" and 0 < length <= min(8 * 1024 * 1024, len(blob) - 20), "GLB 头不完整")
    doc = json.loads(blob[20 : 20 + length])
    require(doc.get("meshes") and doc.get("asset", {}).get("version") == "2.0", "缺少 GLB 网格")
    for item in doc.get("buffers", []) + doc.get("images", []):
        require("uri" not in item or item["uri"].startswith("data:"), "请嵌入所有外部贴图与缓冲区")


TOOLS = {
    "neko_context": (
        "Read current Studio scope, approved memory and checkpoint. No permission to execute.",
        {},
    ),
    "neko_recall": (
        "Search one layer of the active scope.",
        {
            "layer": {"type": "string", "enum": ["craft", "rework", "taste", "desk"]},
            "text": {"type": "string"},
        },
    ),
    "neko_propose": (
        "Submit a suggestion for human approval. Use version from neko_context.",
        {k: {"type": "string"} for k in ("version", "feature", "body", "scope", "layer")},
    ),
    "neko_task_pack": ("Get a fresh Studio task pack with live memory.", {}),
}
TOOLS["neko_propose"][1]["scope"]["enum"] = ["unit", "character", "style", "project", "profile"]
TOOLS["neko_propose"][1]["layer"] = TOOLS["neko_recall"][1]["layer"]
MEMORY_SPECS = [
    {"name": name, "description": desc, "inputSchema": {
        "type": "object", "properties": props, "additionalProperties": False,
        "required": [k for k in props if k != "text"],
    }}
    for name, (desc, props) in TOOLS.items()
]


class StudioMemory:
    """Access under the owning Studio manager's RLock. Start a worker only on demand."""

    def __init__(self, manager, root, isolated=False):
        self.studio = manager
        self.root = root
        self.assets = root / "assets"
        self.isolated = isolated
        self.enabled = isolated or (root / "enabled").is_file()
        self.bridge = None
        self._digests = {}

    def close(self):
        with self.studio._lock:
            if self.bridge:
                self.bridge.close()
                self.bridge = None

    def enable(self):
        with self.studio._lock:
            self.root.mkdir(parents=True, exist_ok=True)
            (self.root / ".gitignore").write_text("*\n", encoding="ascii")
            self.assets.mkdir(exist_ok=True)
            previous = self.enabled
            self.enabled = True
            try:
                view = self.mem("view")
                if not self.isolated:
                    (self.root / "enabled").touch()
                return view
            except Exception:
                self.enabled = previous
                if not previous:
                    self.close()
                raise

    def asset_id(self, path, slot):
        if not path:
            return "empty/" + slot
        p = Path(path)
        try:
            stat = p.stat()
            key = (stat.st_size, stat.st_mtime_ns, stat.st_ctime_ns, stat.st_ino)
            cached = self._digests.get(p)
            if not cached or cached[0] != key:
                digest = hashlib.sha256()
                with p.open("rb") as stream:
                    for chunk in iter(lambda: stream.read(1024 * 1024), b""):
                        digest.update(chunk)
                self._digests[p] = (key, digest.hexdigest())
            return self._digests[p][1]
        except OSError:
            return "missing/" + sha(encode([slot, str(p)]))

    def asset_file(self, name):
        require(re.fullmatch(r"[a-f0-9]{64}\.glb", name), "未知资产 ID")
        path = self.assets / name
        require(
            path.resolve().parent == self.assets.resolve() and not path.is_symlink(), "资产越界"
        )
        return path

    def install(self, sid, blob, activate=True):
        validate_glb(blob)
        path = self.asset_file(sha(blob) + ".glb")
        if not path.exists():
            temp = path.with_suffix(".tmp")
            temp.write_bytes(blob)
            temp.replace(path)
        require(sha(path.read_bytes()) == path.stem, "资产完整性检查未通过")
        self.studio.switch_asset(sid, str(path), activate=activate)

    def source(self, sid=None):
        sid = self.studio._resolve_stage_locked(sid)
        st = self.studio.stages[sid]
        uid = self.studio.active_unit_id
        unit = next((u for u in self.studio.modular_units if u["id"] == uid), {})
        slot = "/".join((self.studio.workflow_preset, sid, uid or "-"))
        return {
            "slot": slot,
            "stage": sid,
            "title": st["title"],
            "asset": self.asset_id(st.get("asset_path"), slot),
            "unit": uid,
            "part": unit.get("name") or ("刘海" if self.isolated and sid in ("s1", "s2") else "模型"),
            "tickets": [
                {
                    key: t.get(key)
                    for key in (
                        "id",
                        "part",
                        "note",
                        "status",
                        "resolution",
                        "checked",
                        "yaw",
                        "pitch",
                        "pose",
                        "x",
                        "y",
                    )
                }
                for t in st["tickets"]
            ],
        }

    def mem(self, op, data=None, sid=None):
        with self.studio._lock:
            require(self.enabled, "请先在 Studio 记忆页启用此工作区")
            if not self.bridge:
                self.bridge = Bridge(self.root / "vault")
            return self.bridge.call(op, self.source(sid), data or {})

    def clear_pending(self):
        keep = []
        for item in self.studio.mcp_queue:
            if "neko_memory" not in (item.get("payload") or {}):
                keep.append(item)
                continue
            job = self.studio.jobs.get(item["job_id"])
            if job:
                job["status"] = "cancelled"
                job["error"] = "参考数据已变化，请重新派发。"
        self.studio.mcp_queue[:] = keep

    def check_pending(self):
        manager = self.studio
        for item in list(manager.mcp_queue):
            payload = item.get("payload") or {}
            if "neko_memory" not in payload:
                continue
            sid = payload["stage_id"]
            if (sid not in manager.stages or (self.isolated and sid != manager.active_stage)
                    or payload["neko_memory"] != self.mem("pack", sid=sid)):
                self.clear_pending()
                return

    def import_glb(self, blob):
        validate_glb(blob)
        with self.studio._lock:
            require(not self.mem("view")["stopped"], "工作台已暂停")
            stage = self.studio.create_stage({"title": "GLB · " + sha(blob)[:8]})
            self.install(stage["id"], blob)
            return self.mem("view")

    def tool(self, name, args):
        with self.studio._lock:
            require(not self.studio.mcp_dispatch_hold, "工作台已暂停")
            require(name in TOOLS and isinstance(args, dict) and set(args) <= set(TOOLS[name][1]),
                    "unknown tool or fields")
            if name == "neko_task_pack":
                return self.action("packet", {})
            view = self.mem("view")
            require(not view["stopped"], "暂停中")
            if name == "neko_context":
                return {key: view[key] for key in ("version", "ctx", "active", "tip", "source", "resume")}
            if name == "neko_recall":
                return [r for r in self.mem("recall", args) if r["seq"] not in view["excluded"]]
            return self.mem("propose", args)

    def action(self, op, data):
        if op == "enable":
            return self.enable()
        if op == "disable" and not self.isolated:
            with self.studio._lock:
                (self.root / "enabled").unlink(missing_ok=True)
                self.enabled = False
                self.clear_pending()
                self.close()
                return {"enabled": False}
        if op == "view" and not self.enabled:
            return {"enabled": False}
        require(self.enabled, "请先启用记忆")
        require(op in API, "不支持的操作")
        with self.studio._lock:
            if op == "packet":
                if "version" in data:
                    require(data["version"] == self.mem("view")["version"], "场景已切换，请刷新")
                prompt, payload = self.studio.build_task_pack(self.studio.active_stage)
                return {"prompt": prompt, "payload": payload}
            if op == "backup":
                name = self.mem("backup")
                dest = self.root / "backups" / name
                shutil.copytree(self.assets, dest / "assets")
                if self.studio.state_file.is_file():
                    shutil.copyfile(self.studio.state_file, dest / "studio_state.json")
                (dest / "STUDIO_COMPLETE").write_text("ok")
                return {"backup": name}
            if op in {"study", "create_ticket", "context", "branch"}:
                state = self.mem("view")
                require(data["version"] == state["version"], "当前节点有变化，请刷新")
                require(not state["stopped"], "工作台已暂停")
                if op == "study":
                    row = next((x for x in state["active"] if x["seq"] == data.get("seq")), None)
                    require(
                        row and row["layer"] == "craft" and row["feature"] == "分叉起点",
                        "请选择已生效的分叉工艺",
                    )
                    m = re.fullmatch(r"([2-8]\d)\s*[%％]", row["body"])
                    require(m, "示例工艺需要 20% 至 89%")
                    blob = tuft(int(m[1]) / 100)
                    stage = self.studio.create_stage(
                        {
                            "title": "试做 · 分叉 " + m[1] + "%",
                            "note": "原始程序化发束 · 来自工艺 #" + str(row["seq"]),
                        }
                    )
                    self.install(stage["id"], blob)
                    self.mem("context", state["ctx"])
                    self.studio.add_log("MEMORY", "已在独立节点试做，工艺 #" + str(row["seq"]))
                    return self.mem("view")

                if op == "create_ticket":
                    self.studio.add_ticket(
                        {"part": state["ctx"]["part"], "note": field(data, "body", 900)}
                    )
                    return self.mem("view")
            result = self.mem(op, data)
            if op in {
                "write",
                "revoke",
                "hold",
                "context",
                "ignore",
                "branch",
                "fork",
                "pin",
                "create_ticket",
            }:
                self.clear_pending()
            if self.isolated and op == "hold":
                self.studio.set_mcp_dispatch_hold(result["stopped"])
            if op in {"write", "pin", "fork", "revoke"}:
                self.studio.add_log(
                    "MEMORY",
                    {
                        "write": "已记录",
                        "pin": "已存续接点",
                        "fork": "已建立分支",
                        "revoke": "已撤回",
                    }[op]
                    + " · "
                    + self.studio.active_stage,
                )
            return result

"""Local, allowlisted pipeline jobs for Studio."""

from __future__ import annotations

import json
import math
import os
import re
import shutil
import sys
import threading
import time
import uuid
from pathlib import Path

from pipeline.config import REPO_ROOT, now_iso
from pipeline.guards import redact_secrets
from pipeline.studio_process_tree import ProcessTree

ACTION_SOURCE = "pipeline_action"
ACTIONS = {"triage", "retopo", "uv-bake"}
LOCAL_BLENDER_KINDS = {"blender_preview", "retopo", "triage"}
CONTROL = re.compile(r"[\x00-\x1f\x7f]")
_JSON_KEYVAL = re.compile(r'^"[A-Za-z0-9_.-]+"\s*:\s*(?:[\{\[\"\d\-]|true\b|false\b|null\b)')


class PipelineActionError(ValueError):
    def __init__(self, status, key, job_id=None):
        super().__init__(key)
        self.status = status
        self.body = {"error": key, **({"job_id": job_id} if job_id else {})}


def _asset(value, roots):
    path = Path(value)
    if (CONTROL.search(value) or value.startswith(("//", "\\\\")) or not path.is_absolute()
            or (os.name == "nt" and ":" in str(path.relative_to(path.anchor)))):
        raise PipelineActionError(400, "pipelineAssetNotAllowed")
    try:
        path = path.resolve(strict=True)
    except FileNotFoundError:
        raise PipelineActionError(400, "pipelineAssetNotFound") from None
    except (OSError, ValueError, RuntimeError):
        raise PipelineActionError(400, "pipelineAssetNotAllowed") from None
    if (not path.is_file() or path.suffix.lower() not in {".glb", ".blend"}
            or (os.name == "nt" and path.drive.startswith("\\\\"))
            or not any(path.is_relative_to(root) for root in roots)):
        raise PipelineActionError(400, "pipelineAssetNotAllowed")
    return path


def _seed_knowledge(target):
    target.mkdir()
    for name in ("README.md", "glossary_3dneko_meta.json", "learned_recipes.jsonl", "failure_lessons.jsonl"):
        source = REPO_ROOT / "knowledge" / name
        if source.is_file() and not source.is_symlink():
            shutil.copyfile(source, target / name)


def _artifact(work, name):
    if not isinstance(name, str) or not name:
        raise ValueError("Missing artifact")
    file = (work / name).resolve(strict=True)
    if not file.is_relative_to(work) or not file.is_file() or not file.stat().st_size:
        raise ValueError("Invalid artifact")
    return file


def _report(work, name):
    file = _artifact(work, name)
    with file.open(encoding="utf-8-sig") as stream:
        text = stream.read(8 * 1024 * 1024 + 1)
    if len(text) > 8 * 1024 * 1024:
        raise ValueError("Oversized report")
    obj = json.loads(text)
    if not isinstance(obj, dict):
        raise ValueError("Invalid report")
    return file, obj


def _field(obj, *keys):
    for key in keys:
        obj = obj.get(key) if isinstance(obj, dict) else None
    return obj


def _action_result(action, work):
    artifacts = {}
    if action == "triage":
        report, obj = _report(work, "asset_profile.json")
        scene, parts = obj.get("scene_summary"), obj.get("parts")
        count = _field(scene, "mesh_count")
        if type(count) is not int or count < 1 or not isinstance(parts, list) or len(parts) != count or any(not isinstance(p, dict) for p in parts):
            raise ValueError("Invalid triage summary")
        metrics = {"meshCount": count, "faceCount": scene.get("total_faces_raw"),
                   "nonManifoldEdges": scene.get("welded_non_manifold_edges")}
    else:
        report, obj = _report(work, "delivery_scorecard.json" if action == "retopo" else "uv_bake_scorecard.json")
        verdict = obj.get("final_verdict")
        if obj.get("status") != "delivered" or _field(verdict, "passed") is not True:
            raise ValueError("Delivery did not pass")
        for kind in ("blend", "glb"):
            model = _artifact(work, _field(obj, "deliverables", kind))
            if model.suffix.lower() != f".{kind}":
                raise ValueError("Wrong model format")
            artifacts[kind] = str(model)
        metrics = {"iterations": obj.get("iterations_used"), "score": _field(verdict, "score")}
        if action == "retopo":
            metrics.update(quadRatio=_field(verdict, "pillars", "2_topology_quality", "effective_quad_ratio"),
                           faceCount=_field(verdict, "pillars", "4_polycount_budget", "eval_faces"))
        else:
            uf, uv = _report(work, "deliverables/uv_inspection_report.json")
            bf, bake = _report(work, "deliverables/bake_quality_report.json")
            artifacts.update(uv_report=str(uf), bake_report=str(bf))
            for role in ("diffuse", "normal", "ao", "orm"):
                artifacts[role] = str(_artifact(work, f"deliverables/textures/atlas_baked_{role}.png"))
            metrics.update(uvOverlap=uv.get("uv_overlap_area_pct"), uvStretch=uv.get("uv_p95_stretch"),
                           normalCoverage=_field(bake, "normal", "uv_alpha_coverage"))
    return {"report_path": str(report), "artifacts": artifacts, "metrics": {
        k: v if type(v) in (float, int) and math.isfinite(v) else None for k, v in metrics.items()
    }}


def _safe_log(message):
    return CONTROL.sub(" ", redact_secrets(message)).strip()[:300]


class StudioPipelineActions:
    def _pipeline_action_command(self, action, inputs, work):
        cmd = [sys.executable, "-u", str(REPO_ROOT / "run_pipeline.py"), action, "--out", str(work)]
        for name, value in inputs.items():
            cmd.extend((f"--{name}", str(value)))
        if action != "triage":
            cmd.extend(("--knowledge-dir", str(work / "knowledge")))
        return cmd

    def _busy_pipeline_action(self):
        return next((j for j in self.jobs.values() if j.get("source") == ACTION_SOURCE and j["status"] == "running"), None)

    def _busy_local_blender_job(self):
        return next(
            (j for j in self.jobs.values()
             if j["status"] == "running" and (j.get("source") == ACTION_SOURCE or j.get("kind") in LOCAL_BLENDER_KINDS)),
            None,
        )

    def _allowed_asset_roots(self):
        roots = [self.workspace_dir]
        sources = [stage.get("asset_path") for stage in self.stages.values() if isinstance(stage, dict)]
        for draft in getattr(self, "preset_drafts", {}).values():
            for stage in (draft.get("stages") or {}).values():
                if isinstance(stage, dict):
                    sources.append(stage.get("asset_path"))
        for raw in sources:
            text = str(raw or "").strip()
            if text and not text.startswith(("//", "\\\\")) and Path(text).is_absolute():
                try:
                    resolved = Path(text).resolve(strict=True)
                    if resolved.is_file() and not resolved.drive.startswith("\\\\"):
                        roots.append(resolved.parent)
                except (OSError, ValueError, RuntimeError):
                    pass
        for folder in getattr(self, "_trusted_asset_dirs", ()):
            if isinstance(folder, Path) and folder.is_dir():
                roots.append(folder)
        return tuple(dict.fromkeys(roots))

    def start_pipeline_action(self, body):
        if not isinstance(body, dict) or not all(isinstance(v, str) for v in body.values()):
            raise PipelineActionError(400, "pipelineInvalidRequest")
        action, sid = body.get("action"), body.get("stage_id", "").strip()
        fields = {"high_path", "low_path"} if action == "uv-bake" else {"input_path"}
        if action not in ACTIONS or not sid or body.keys() - (fields | {"action", "stage_id"}):
            raise PipelineActionError(400, "pipelineInvalidRequest")
        if action == "uv-bake" and not body.get("high_path", "").strip():
            raise PipelineActionError(400, "pipelineHighRequired")
        if "low_path" in body and not body["low_path"].strip():
            raise PipelineActionError(400, "pipelineLowRequired")
        with self._lock:
            stage = self.stages.get(sid)
            if stage is None:
                raise PipelineActionError(404, "stageNotFound")
            busy = self._busy_local_blender_job()
            if busy:
                raise PipelineActionError(409, "pipelineBusy", busy["id"])
            bound_text = str(stage.get("asset_path") or "").strip()
            roots = self._allowed_asset_roots()
            main = body.get("low_path" if action == "uv-bake" else "input_path", "").strip() or bound_text
            if not main:
                raise PipelineActionError(400, "pipelineAssetRequired")
            inputs = {"low" if action == "uv-bake" else "input": _asset(main, roots)}
            if action == "uv-bake":
                inputs["high"] = _asset(body["high_path"].strip(), roots)
                try:
                    same = inputs["high"].samefile(inputs["low"])
                except OSError:
                    raise PipelineActionError(400, "pipelineAssetNotFound") from None
                if same:
                    raise PipelineActionError(400, "pipelineInputsSame")
            try:
                blender = self._resolve_blender()
            except FileNotFoundError:
                raise PipelineActionError(503, "pipelineBlenderUnavailable") from None
            if self._pipeline_stopping:
                raise PipelineActionError(503, "pipelineIsolationUnavailable")
            jid = f"pipeline_{uuid.uuid4().hex}"
            work = self.workspace_dir / "pipeline_actions" / jid
            job = {"id": jid, "kind": action, "stage_id": sid, "source": ACTION_SOURCE,
                   "status": "running", "progress": {"phase": "starting"}, "work_dir": str(work),
                   "started_at": now_iso(), "finished_at": None, "result": None, "error": None, "log_tail": []}
            self.jobs[jid] = job
            try:
                self._save_persisted_jobs(strict=True)
            except OSError:
                del self.jobs[jid]
                raise PipelineActionError(500, "pipelineHistoryUnavailable") from None
            try:
                self._pipeline_worker = threading.Thread(target=self._run_pipeline_action,
                    args=(job, inputs, work, blender), daemon=True)
                self._pipeline_worker.start()
            except RuntimeError:
                self._finish_pipeline_action(job, "failed", "pipelineStartFailed")
            self.broadcast("state", self.snapshot_state())
            return self._sanitize_job(job)

    def request_pipeline_cancel(self, jid):
        with self._lock:
            job = self.jobs.get(jid)
            if job is None or job.get("source") != ACTION_SOURCE:
                return None
            if (job.get("progress") or {}).get("phase") == "cancelling":
                return self._sanitize_job(job)
            proc = self._active_procs.get(jid)
            if job["status"] != "running" or (proc and proc.poll() is not None):
                raise PipelineActionError(409, "pipelineNotRunning", jid)
            job.setdefault("progress", {})["phase"] = "cancelling"
            self.broadcast("state", self.snapshot_state())
            return self._sanitize_job(job)

    def _finish_pipeline_action(self, job, status, error=None, *, result=None, exit_code=None):
        with self._lock:
            if (job.get("progress") or {}).get("phase") == "cancelling" and error != "pipelineCleanupUnconfirmed":
                status, error, result = "cancelled", None, None
            self._active_procs.pop(job["id"], None)
            job.update(status=status, progress={"phase": status}, result=result, exit_code=exit_code,
                       error_key=error, finished_at=now_iso())
            self.jobs[job["id"]] = self.jobs.pop(job["id"])
            try:
                self._save_persisted_jobs(strict=True)
            except OSError:
                job["history_error_key"] = "pipelineHistoryUnavailable"
                self.add_log("PIPELINE", f"[{job['id']}] pipelineHistoryUnavailable")
            self.broadcast("state", self.snapshot_state())

    def _pipe_action_logs(self, job, stream):
        with stream:
            for raw in iter(lambda: stream.readline(8192), b""):
                text = _safe_log(raw.decode("utf-8", errors="replace"))
                if not text or text in {"{", "}", "[", "]", "},", "],"} or _JSON_KEYVAL.match(text):
                    continue
                with self._lock:
                    job["log_tail"] = (job["log_tail"] + [text])[-40:]
                    self.add_log("PIPELINE", f"[{job['id']}] {text}")

    def _run_pipeline_action(self, job, inputs, work, blender):
        tree = reader = code = None
        error = "pipelineStartFailed"
        try:
            root = work.parent
            root.mkdir(exist_ok=True)
            if root.resolve() != root:
                raise ValueError("Pipeline output path escapes workspace")
            work.mkdir()
            if job["kind"] != "triage":
                _seed_knowledge(work / "knowledge")
            env = {key: val for key, val in os.environ.items() if key.upper() in {
                "PATH", "PATHEXT", "SYSTEMROOT", "WINDIR", "TEMP", "TMP", "TMPDIR", "HOME",
                "USERPROFILE", "APPDATA", "LOCALAPPDATA", "PROGRAMFILES", "PROGRAMW6432",
                "SYSTEMDRIVE", "COMSPEC", "LD_LIBRARY_PATH",
            }}
            env.update(PYTHONUNBUFFERED="1", PYTHONIOENCODING="utf-8",
                       HELLO_3DNEKO_BLENDER_EXE=blender, HELLO_3DNEKO_STUDIO_PROGRESS="1")
            command = self._pipeline_action_command(job["kind"], inputs, work)
            with self._lock:
                if job["progress"]["phase"] == "cancelling":
                    self._finish_pipeline_action(job, "cancelled")
                    return
            error = "pipelineIsolationUnavailable"
            tree = ProcessTree(command, REPO_ROOT, env)
            with self._lock:
                self._active_procs[job["id"]] = tree.process
                reader = threading.Thread(target=self._pipe_action_logs, args=(job, tree.process.stdout), daemon=True)
                reader.start()
                if job["progress"]["phase"] != "cancelling":
                    tree.release()
                    job["progress"]["phase"] = "running"
                self.broadcast("state", self.snapshot_state())
            error = "pipelineExitFailed"
            while tree.process.poll() is None:
                with self._lock:
                    if job["progress"]["phase"] == "cancelling":
                        break
                time.sleep(0.025)
            code = tree.process.poll()
        except Exception as exc:
            self.add_log("PIPELINE", f"[{job['id']}] {_safe_log(str(exc))}")
        finally:
            if tree:
                reaped = self._reap_pipeline_tree(tree, job)
                if not reaped:
                    self.add_log("PIPELINE", f"[{job['id']}] pipelineCleanupUnconfirmed")
                    code, error = None, "pipelineCleanupUnconfirmed"
                if reader and reader.ident is not None:
                    reader.join(timeout=2)
                    if reader.is_alive():
                        self.add_log("PIPELINE", f"[{job['id']}] pipelineCleanupUnconfirmed")
                        code, error = None, "pipelineCleanupUnconfirmed"
                else:
                    tree.process.stdout.close()
        if code == 0:
            try:
                result = _action_result(job["kind"], work)
            except (ValueError, OSError, RuntimeError, OverflowError):
                self._finish_pipeline_action(job, "failed", "pipelineResultUnverified", exit_code=code)
            else:
                self._finish_pipeline_action(job, "completed", result=result, exit_code=code)
        else:
            self._finish_pipeline_action(job, "failed", error, exit_code=code)

    def _reap_pipeline_tree(self, tree, job):
        deadline = time.monotonic() + 2
        hard_deadline = deadline + 3
        warned = False
        reaped = False
        while True:
            try:
                if not tree.active():
                    reaped = True
                    break
                tree.terminate(force=time.monotonic() >= deadline)
            except OSError:
                pass
            now = time.monotonic()
            if not warned and now >= deadline:
                with self._lock:
                    job["error_key"] = "pipelineCleanupUnconfirmed"
                    self.broadcast("state", self.snapshot_state())
                warned = True
            if now >= hard_deadline:
                break
            time.sleep(0.05)
        tree.close()
        if reaped:
            tree.process.wait()
        return reaped

    def stop_pipeline_actions(self):
        with self._lock:
            self._pipeline_stopping = True
            worker = self._pipeline_worker
            job = self._busy_pipeline_action()
            if job:
                try:
                    self.request_pipeline_cancel(job["id"])
                except PipelineActionError:
                    pass
        if worker and worker.ident is not None:
            worker.join(timeout=5)

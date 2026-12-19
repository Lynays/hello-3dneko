"""Process ownership and cancellation for Studio's local pipeline actions."""

from __future__ import annotations

import os
import signal
import subprocess
import sys
from pathlib import Path

if os.name == "nt":
    import ctypes
    from ctypes import wintypes

    class _BasicLimits(ctypes.Structure):
        _fields_ = [
            ("per_process_time", ctypes.c_int64), ("per_job_time", ctypes.c_int64),
            ("flags", wintypes.DWORD), ("min_working_set", ctypes.c_size_t),
            ("max_working_set", ctypes.c_size_t), ("active_limit", wintypes.DWORD),
            ("affinity", ctypes.c_size_t), ("priority", wintypes.DWORD),
            ("scheduling", wintypes.DWORD),
        ]

    class _ExtendedLimits(ctypes.Structure):
        _fields_ = [
            ("basic", _BasicLimits), ("io_counters", ctypes.c_uint64 * 6),
            ("process_memory", ctypes.c_size_t), ("job_memory", ctypes.c_size_t),
            ("peak_process_memory", ctypes.c_size_t), ("peak_job_memory", ctypes.c_size_t),
        ]

    class _Accounting(ctypes.Structure):
        _fields_ = [
            ("times", ctypes.c_int64 * 4), ("page_faults", wintypes.DWORD),
            ("total_processes", wintypes.DWORD), ("active_processes", wintypes.DWORD),
            ("terminated_processes", wintypes.DWORD),
        ]

    _kernel = ctypes.WinDLL("kernel32", use_last_error=True)

    def _win_api(name, result, *args):
        func = getattr(_kernel, name)
        func.argtypes = args
        func.restype = result
        return func

    _create_job = _win_api("CreateJobObjectW", wintypes.HANDLE, ctypes.c_void_p, wintypes.LPCWSTR)
    _set_job = _win_api("SetInformationJobObject", wintypes.BOOL, wintypes.HANDLE, ctypes.c_int,
                        ctypes.c_void_p, wintypes.DWORD)
    _query_job = _win_api("QueryInformationJobObject", wintypes.BOOL, wintypes.HANDLE, ctypes.c_int,
                          ctypes.c_void_p, wintypes.DWORD, ctypes.c_void_p)
    _assign_job = _win_api("AssignProcessToJobObject", wintypes.BOOL, wintypes.HANDLE, wintypes.HANDLE)
    _terminate_job = _win_api("TerminateJobObject", wintypes.BOOL, wintypes.HANDLE, wintypes.UINT)
    _close_handle = _win_api("CloseHandle", wintypes.BOOL, wintypes.HANDLE)
    _open_process = _win_api("OpenProcess", wintypes.HANDLE, wintypes.DWORD, wintypes.BOOL, wintypes.DWORD)

    def _checked(result):
        if not result:
            raise ctypes.WinError(ctypes.get_last_error())
        return result

    class _WindowsJob:
        def __init__(self):
            self.handle = _checked(_create_job(None, None))
            limits = _ExtendedLimits()
            limits.basic.flags = 0x2000  # JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
            try:
                _checked(_set_job(self.handle, 9, ctypes.byref(limits), ctypes.sizeof(limits)))
            except OSError:
                self.close()
                raise

        def attach(self, pid: int) -> None:
            # AssignProcessToJobObject requires PROCESS_SET_QUOTA and PROCESS_TERMINATE.
            handle = _checked(_open_process(0x0100 | 0x0001, False, pid))
            try:
                _checked(_assign_job(self.handle, handle))
            finally:
                _close_handle(handle)

        def active(self) -> bool:
            info = _Accounting()
            _checked(_query_job(self.handle, 1, ctypes.byref(info), ctypes.sizeof(info), None))
            return info.active_processes != 0

        def terminate(self) -> None:
            _checked(_terminate_job(self.handle, 1))

        def close(self) -> None:
            _close_handle(self.handle)


class ProcessTree:
    def __init__(self, command: list[str], cwd: Path, env: dict[str, str]):
        self.job = _WindowsJob() if os.name == "nt" else None
        # A one-byte gate keeps the CLI from spawning children before the job owns it.
        gate = (
            "import runpy,sys; "
            "sys.stdin.buffer.read(1) == b'1' or sys.exit(1); "
            "sys.argv = sys.argv[1:]; runpy.run_path(sys.argv[0], run_name='__main__')"
        )
        if self.job:
            # The Windows venv redirector spawns Python before it can be attached.
            # Start the interpreter directly while retaining venv package discovery.
            env = {**env, "__PYVENV_LAUNCHER__": command[0]}
            command = [sys._base_executable, "-u", "-c", gate, *command[2:]]
        try:
            self.process = subprocess.Popen(
                command,
                stdin=subprocess.PIPE if self.job else subprocess.DEVNULL,
                stdout=subprocess.PIPE, stderr=subprocess.STDOUT, shell=False,
                cwd=cwd, env=env, start_new_session=self.job is None,
            )
        except BaseException:
            self.close()
            raise
        if self.job:
            try:
                self.job.attach(self.process.pid)
            except OSError:
                try:
                    self.process.kill()
                    self.process.wait(timeout=5)
                finally:
                    self.process.stdin.close()
                    self.process.stdout.close()
                    self.close()
                raise

    def release(self) -> None:
        if self.job:
            self.process.stdin.write(b"1")
            self.process.stdin.close()

    def active(self) -> bool:
        self.process.poll()
        if self.job:
            return self.job.active()
        try:
            os.killpg(self.process.pid, 0)
        except ProcessLookupError:
            return False
        return True

    def terminate(self, *, force: bool) -> None:
        if self.job:
            self.job.terminate()
        else:
            try:
                os.killpg(self.process.pid, signal.SIGKILL if force else signal.SIGTERM)
            except ProcessLookupError:
                pass

    def close(self) -> None:
        if self.job:
            self.job.close()
            if hasattr(self, "process"):
                self.process.stdin.close()

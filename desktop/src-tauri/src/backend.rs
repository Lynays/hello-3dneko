use serde::{Deserialize, Serialize};
use std::collections::VecDeque;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpStream;
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::mpsc;
use std::sync::{Arc, Condvar, Mutex};
use std::thread;
use std::time::{Duration, Instant};

use crate::settings::DEFAULT_PREFERRED_PORT;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackendInfo {
    pub is_desktop: bool,
    pub base_url: String,
    pub display_url: String,
    pub mcp_url: String,
    pub auth_token: String,
    pub workspace_dir: String,
}

#[derive(Clone, Debug, Deserialize)]
struct ReadyPayload {
    url: String,
    #[serde(default)]
    host: String,
    port: u16,
    #[serde(default)]
    mcp_url: String,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct RuntimePaths {
    pub python_exe: PathBuf,
    pub run_pipeline_py: PathBuf,
    pub mode: &'static str,
}

#[cfg(windows)]
mod win_job {
    use std::os::windows::io::AsRawHandle;
    use std::process::Child;
    use windows_sys::Win32::Foundation::{CloseHandle, HANDLE};
    use windows_sys::Win32::System::JobObjects::{
        AssignProcessToJobObject, CreateJobObjectW, JobObjectExtendedLimitInformation,
        SetInformationJobObject, JOBOBJECT_EXTENDED_LIMIT_INFORMATION,
        JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
    };

    pub struct JobHandle(HANDLE);

    unsafe impl Send for JobHandle {}
    unsafe impl Sync for JobHandle {}

    impl JobHandle {
        pub fn attach(child: &Child) -> Result<Self, String> {
            unsafe {
                let job = CreateJobObjectW(std::ptr::null(), std::ptr::null());
                if job.is_null() {
                    return Err("CreateJobObjectW returned null".to_string());
                }
                let mut info: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
                info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
                let ok = SetInformationJobObject(
                    job,
                    JobObjectExtendedLimitInformation,
                    (&raw const info).cast(),
                    std::mem::size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
                );
                if ok == 0 {
                    CloseHandle(job);
                    return Err("SetInformationJobObject failed".to_string());
                }
                let proc_handle = child.as_raw_handle() as HANDLE;
                if AssignProcessToJobObject(job, proc_handle) == 0 {
                    CloseHandle(job);
                    return Err("AssignProcessToJobObject failed".to_string());
                }
                Ok(Self(job))
            }
        }
    }

    impl Drop for JobHandle {
        fn drop(&mut self) {
            if !self.0.is_null() {
                unsafe {
                    CloseHandle(self.0);
                }
                self.0 = std::ptr::null_mut();
            }
        }
    }
}

#[cfg(not(windows))]
mod win_job {
    use std::process::Child;
    pub struct JobHandle;
    impl JobHandle {
        pub fn attach(_child: &Child) -> Result<Self, String> {
            Ok(Self)
        }
    }
}

struct RunningBackend {
    child: Child,
    stdin: Option<ChildStdin>,
    _job: Option<win_job::JobHandle>,
    info: Option<BackendInfo>,
    #[allow(dead_code)]
    stderr_tail: Arc<Mutex<VecDeque<String>>>,
}

#[derive(Clone, Debug)]
pub enum BackendLifecycle {
    Idle,
    Starting,
    Ready(BackendInfo),
    Failed(String),
}

struct BackendInner {
    lifecycle: BackendLifecycle,
    generation: u64,
    running: Option<RunningBackend>,
    last_error: Option<String>,
    last_stderr_tail: Vec<String>,
    workspace_dir: Option<PathBuf>,
    resource_dir: Option<PathBuf>,
    custom_blender_exe: Option<String>,
    preferred_port: u16,
}

impl Default for BackendInner {
    fn default() -> Self {
        Self {
            lifecycle: BackendLifecycle::Idle,
            generation: 0,
            running: None,
            last_error: None,
            last_stderr_tail: Vec::new(),
            workspace_dir: None,
            resource_dir: None,
            custom_blender_exe: None,
            preferred_port: DEFAULT_PREFERRED_PORT,
        }
    }
}

#[derive(Clone, Default)]
pub struct BackendManager {
    inner: Arc<Mutex<BackendInner>>,
    state_cv: Arc<Condvar>,
}

pub fn generate_session_secret() -> Result<String, String> {
    let mut bytes = [0u8; 32];
    getrandom::getrandom(&mut bytes)
        .map_err(|e| format!("Failed to generate crypto-random session secret: {e}"))?;
    let mut hex = String::with_capacity(64);
    for b in bytes {
        hex.push_str(&format!("{b:02x}"));
    }
    Ok(hex)
}

fn parse_ready_line(line: &str) -> Option<ReadyPayload> {
    let trimmed = line.trim();
    let rest = trimmed.strip_prefix("HELLO_3DNEKO_READY ")?;
    serde_json::from_str::<ReadyPayload>(rest.trim()).ok()
}

fn find_repo_root_from(start: &Path) -> Option<PathBuf> {
    let mut cur = Some(start.to_path_buf());
    while let Some(dir) = cur {
        if dir.join("run_pipeline.py").is_file() && dir.join("pipeline").is_dir() {
            return Some(dir);
        }
        cur = dir.parent().map(|p| p.to_path_buf());
    }
    None
}

fn clean_windows_path(path: &Path) -> PathBuf {
    #[cfg(windows)]
    {
        crate::commands::strip_windows_verbatim_prefix(path)
    }
    #[cfg(not(windows))]
    {
        path.to_path_buf()
    }
}

pub fn resolve_runtime_paths(resource_dir: Option<&Path>) -> Result<RuntimePaths, String> {
    // 1. Release mode: bundled Embeddable Python 3.12 + backend inside resource_dir/resources/
    if let Some(res_root) = resource_dir {
        let cleaned_root = clean_windows_path(res_root);
        let py_rel = if cfg!(windows) {
            cleaned_root.join("resources").join("runtime").join("python").join("python.exe")
        } else {
            cleaned_root.join("resources").join("runtime").join("python").join("bin").join("python3")
        };
        let backend_py = cleaned_root.join("resources").join("backend").join("run_pipeline.py");
        if py_rel.is_file() && backend_py.is_file() {
            return Ok(RuntimePaths {
                python_exe: clean_windows_path(&py_rel),
                run_pipeline_py: clean_windows_path(&backend_py),
                mode: "bundled",
            });
        }
    }

    // 2. Development mode: locate repo root relative to cwd or executable (zero hardcoded drive paths)
    let mut candidate_roots: Vec<PathBuf> = Vec::new();
    if let Ok(cwd) = std::env::current_dir() {
        if let Some(root) = find_repo_root_from(&cwd) {
            candidate_roots.push(root);
        }
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(parent) = exe.parent() {
            if let Some(root) = find_repo_root_from(parent) {
                candidate_roots.push(root);
            }
        }
    }
    #[cfg(debug_assertions)]
    if let Some(manifest_dir) = option_env!("CARGO_MANIFEST_DIR") {
        if let Some(root) = find_repo_root_from(Path::new(manifest_dir)) {
            candidate_roots.push(root);
        }
    }

    for repo_root in candidate_roots.into_iter().map(|r| clean_windows_path(&r)) {
        let run_py = repo_root.join("run_pipeline.py");
        if !run_py.is_file() {
            continue;
        }
        let bundled_dev_py = if cfg!(windows) {
            repo_root.join("desktop").join("src-tauri").join("resources").join("runtime").join("python").join("python.exe")
        } else {
            repo_root.join("desktop").join("src-tauri").join("resources").join("runtime").join("python").join("bin").join("python3")
        };
        let venv_py = if cfg!(windows) {
            repo_root.join(".venv").join("Scripts").join("python.exe")
        } else {
            repo_root.join(".venv").join("bin").join("python3")
        };
        if venv_py.is_file() {
            return Ok(RuntimePaths {
                python_exe: clean_windows_path(&venv_py),
                run_pipeline_py: clean_windows_path(&run_py),
                mode: "dev-venv",
            });
        }
        if bundled_dev_py.is_file() {
            return Ok(RuntimePaths {
                python_exe: clean_windows_path(&bundled_dev_py),
                run_pipeline_py: clean_windows_path(&run_py),
                mode: "dev-bundled-python",
            });
        }
        return Ok(RuntimePaths {
            python_exe: PathBuf::from(if cfg!(windows) { "python" } else { "python3" }),
            run_pipeline_py: clean_windows_path(&run_py),
            mode: "dev-path",
        });
    }

    Err("Could not locate bundled Python runtime or workspace run_pipeline.py".to_string())
}

pub fn probe_health(port: u16, timeout: Duration) -> Result<(), String> {
    let deadline = Instant::now() + timeout;
    let addr = format!("127.0.0.1:{port}");
    loop {
        if let Ok(mut stream) = TcpStream::connect_timeout(
            &addr
                .parse()
                .map_err(|e| format!("Invalid loopback address {addr}: {e}"))?,
            Duration::from_millis(400),
        ) {
            let _ = stream.set_read_timeout(Some(Duration::from_millis(800)));
            let req = format!(
                "GET /api/health HTTP/1.1\r\nHost: {addr}\r\nConnection: close\r\n\r\n"
            );
            if stream.write_all(req.as_bytes()).is_ok() {
                let mut resp = String::new();
                if stream.read_to_string(&mut resp).is_ok() {
                    if let Some(status_line) = resp.lines().next() {
                        if status_line.contains("200") && resp.contains("\"ok\"") {
                            return Ok(());
                        }
                    }
                }
            }
        }
        if Instant::now() >= deadline {
            return Err(format!("Timed out probing http://127.0.0.1:{port}/api/health"));
        }
        thread::sleep(Duration::from_millis(120));
    }
}

fn push_stderr_line(buf: &Arc<Mutex<VecDeque<String>>>, line: String) {
    if let Ok(mut guard) = buf.lock() {
        if guard.len() >= 60 {
            guard.pop_front();
        }
        guard.push_back(line);
    }
}

fn format_startup_error(msg: &str, stderr_tail: &[String]) -> String {
    if stderr_tail.is_empty() {
        return msg.to_string();
    }
    let tail = stderr_tail.join("\n");
    format!("{msg}\n\n[stderr tail]\n{tail}")
}

fn build_studio_command(
    paths: &RuntimePaths,
    workspace_dir: &Path,
    auth_secret: &str,
    preferred_port: u16,
    custom_blender_exe: Option<&str>,
) -> Command {
    let effective_port = if preferred_port > 0 {
        preferred_port
    } else {
        DEFAULT_PREFERRED_PORT
    };
    let clean_py = clean_windows_path(&paths.python_exe);
    let clean_run_py = clean_windows_path(&paths.run_pipeline_py);
    let clean_ws = clean_windows_path(workspace_dir);

    let mut cmd = Command::new(&clean_py);
    cmd.arg(&clean_run_py)
        .arg("studio")
        .arg("--host")
        .arg("127.0.0.1")
        .arg("--port")
        .arg(effective_port.to_string())
        .arg("--fallback-ephemeral-port")
        .arg("--parent-watchdog-stdin")
        .arg("--workspace")
        .arg(&clean_ws)
        .env("HELLO_3DNEKO_STUDIO_TOKEN", &auth_secret)
        .env("PYTHONUNBUFFERED", "1")
        .env("PYTHONUTF8", "1")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    if let Some(blender) = custom_blender_exe.map(str::trim).filter(|s| !s.is_empty()) {
        cmd.env("HELLO_3DNEKO_BLENDER_EXE", blender);
    }

    if let Some(parent_dir) = clean_run_py.parent() {
        cmd.current_dir(clean_windows_path(parent_dir));
    }

    #[cfg(windows)]
    {
        cmd.creation_flags(CREATE_NO_WINDOW);
    }

    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        cmd.process_group(0);
    }

    cmd
}

impl BackendManager {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn configure(
        &self,
        resource_dir: Option<PathBuf>,
        workspace_dir: PathBuf,
        custom_blender_exe: Option<String>,
        preferred_port: u16,
    ) {
        if let Ok(mut inner) = self.inner.lock() {
            inner.resource_dir = resource_dir.map(|p| clean_windows_path(&p));
            inner.workspace_dir = Some(clean_windows_path(&workspace_dir));
            inner.custom_blender_exe = custom_blender_exe
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(ToOwned::to_owned);
            inner.preferred_port = if preferred_port > 0 {
                preferred_port
            } else {
                DEFAULT_PREFERRED_PORT
            };
        }
    }

    pub fn configure_paths(&self, resource_dir: Option<PathBuf>, workspace_dir: PathBuf) {
        self.configure(resource_dir, workspace_dir, None, DEFAULT_PREFERRED_PORT);
    }

    pub fn start_async(&self) {
        let (my_gen, resource_dir, workspace_dir, custom_blender_exe, preferred_port) = {
            let Ok(mut inner) = self.inner.lock() else {
                return;
            };
            if matches!(inner.lifecycle, BackendLifecycle::Starting) {
                return;
            }
            if let Some(ref mut running) = inner.running {
                if running.child.try_wait().ok().flatten().is_none() {
                    if let Some(ref info) = running.info {
                        inner.lifecycle = BackendLifecycle::Ready(info.clone());
                        self.state_cv.notify_all();
                        return;
                    }
                }
                inner.running = None;
            }
            inner.generation = inner.generation.saturating_add(1);
            let my_gen = inner.generation;
            inner.lifecycle = BackendLifecycle::Starting;
            inner.last_error = None;
            inner.last_stderr_tail.clear();
            let ws = inner.workspace_dir.clone();
            let res = inner.resource_dir.clone();
            let bl = inner.custom_blender_exe.clone();
            let port = inner.preferred_port;
            self.state_cv.notify_all();
            (my_gen, res, ws, bl, port)
        };

        let mgr = self.clone();
        thread::spawn(move || {
            mgr.run_startup_worker(
                my_gen,
                resource_dir,
                workspace_dir,
                custom_blender_exe,
                preferred_port,
            );
        });
    }

    pub fn start(&self) -> Result<BackendInfo, String> {
        self.start_async();
        self.wait_until_ready()
    }

    pub fn wait_until_ready(&self) -> Result<BackendInfo, String> {
        let mut inner = self
            .inner
            .lock()
            .map_err(|_| "Backend lock poisoned".to_string())?;
        loop {
            match inner.lifecycle.clone() {
                BackendLifecycle::Starting => {
                    inner = self
                        .state_cv
                        .wait(inner)
                        .map_err(|_| "Backend lock poisoned".to_string())?;
                }
                BackendLifecycle::Ready(info) => {
                    if let Some(ref mut running) = inner.running {
                        if running.child.try_wait().ok().flatten().is_some() {
                            let tail = snapshot_tail(&running.stderr_tail);
                            let msg = format_startup_error(
                                "Studio backend process stopped unexpectedly",
                                &tail,
                            );
                            inner.running = None;
                            inner.last_error = Some(msg.clone());
                            inner.last_stderr_tail = tail;
                            inner.lifecycle = BackendLifecycle::Failed(msg.clone());
                            self.state_cv.notify_all();
                            return Err(msg);
                        }
                    }
                    return Ok(info);
                }
                BackendLifecycle::Failed(err) => return Err(err),
                BackendLifecycle::Idle => {
                    return Err(inner
                        .last_error
                        .clone()
                        .unwrap_or_else(|| "Studio backend has not started".to_string()));
                }
            }
        }
    }

    fn run_startup_worker(
        &self,
        my_gen: u64,
        resource_dir: Option<PathBuf>,
        workspace_dir: Option<PathBuf>,
        custom_blender_exe: Option<String>,
        preferred_port: u16,
    ) {
        let Some(workspace_dir) = workspace_dir else {
            self.finish_failed_if_current(my_gen, "Workspace directory not configured", &[]);
            return;
        };

        if let Err(e) = std::fs::create_dir_all(&workspace_dir) {
            self.finish_failed_if_current(
                my_gen,
                &format!("Failed to create workspace dir: {e}"),
                &[],
            );
            return;
        }

        let paths = match resolve_runtime_paths(resource_dir.as_deref()) {
            Ok(p) => p,
            Err(e) => {
                self.finish_failed_if_current(my_gen, &e, &[]);
                return;
            }
        };

        let auth_secret = match generate_session_secret() {
            Ok(s) => s,
            Err(e) => {
                self.finish_failed_if_current(my_gen, &e, &[]);
                return;
            }
        };

        let mut cmd = build_studio_command(
            &paths,
            &workspace_dir,
            &auth_secret,
            preferred_port,
            custom_blender_exe.as_deref(),
        );

        let mut child = match cmd.spawn() {
            Ok(c) => c,
            Err(e) => {
                let msg = format!(
                    "Failed to launch Studio Python backend ({} {}): {e}",
                    paths.python_exe.display(),
                    paths.run_pipeline_py.display()
                );
                self.finish_failed_if_current(my_gen, &msg, &[]);
                return;
            }
        };

        let job = match win_job::JobHandle::attach(&child) {
            Ok(j) => Some(j),
            Err(err) => {
                let _ = child.kill();
                let _ = child.wait();
                self.finish_failed_if_current(my_gen, &err, &[]);
                return;
            }
        };

        let stdin = child.stdin.take();
        let stdout = child.stdout.take();
        let stderr = child.stderr.take();

        let stderr_tail = Arc::new(Mutex::new(VecDeque::with_capacity(60)));
        if let Some(err_pipe) = stderr {
            let tail_clone = Arc::clone(&stderr_tail);
            thread::spawn(move || {
                let reader = BufReader::new(err_pipe);
                for line in reader.lines().map_while(Result::ok) {
                    push_stderr_line(&tail_clone, line);
                }
            });
        }

        let rx = if let Some(out_pipe) = stdout {
            spawn_stdout_ready_drain(out_pipe)
        } else {
            let _ = child.kill();
            let _ = child.wait();
            drop(job);
            self.finish_failed_if_current(my_gen, "Failed to capture backend stdout pipe", &[]);
            return;
        };

        // Register active process before blocking on READY so shutdown() cancels cleanly with zero orphans
        {
            let Ok(mut inner) = self.inner.lock() else {
                let _ = child.kill();
                let _ = child.wait();
                drop(job);
                return;
            };
            if inner.generation != my_gen {
                drop(inner);
                drop(stdin);
                let _ = child.kill();
                let _ = child.wait();
                drop(job);
                return;
            }
            inner.running = Some(RunningBackend {
                child,
                stdin,
                _job: job,
                info: None,
                stderr_tail: Arc::clone(&stderr_tail),
            });
        }

        let ready = match rx.recv_timeout(Duration::from_secs(15)) {
            Ok(Ok(payload)) => payload,
            Ok(Err(err)) => {
                thread::sleep(Duration::from_millis(80));
                let tail = snapshot_tail(&stderr_tail);
                let full = format_startup_error(&err, &tail);
                self.abort_in_flight_if_current(my_gen, &full, &tail);
                return;
            }
            Err(_) => {
                let tail = snapshot_tail(&stderr_tail);
                let full = format_startup_error(
                    "Studio Python backend did not emit HELLO_3DNEKO_READY within 15s",
                    &tail,
                );
                self.abort_in_flight_if_current(my_gen, &full, &tail);
                return;
            }
        };

        if let Err(err) = probe_health(ready.port, Duration::from_secs(5)) {
            let tail = snapshot_tail(&stderr_tail);
            let full = format_startup_error(&err, &tail);
            self.abort_in_flight_if_current(my_gen, &full, &tail);
            return;
        }

        let base_url = ready.url.trim_end_matches('/').to_string();
        let host = if ready.host.is_empty() {
            "127.0.0.1".to_string()
        } else {
            ready.host
        };
        let mcp_url = if ready.mcp_url.is_empty() {
            format!("http://{host}:{}/mcp", ready.port)
        } else {
            ready.mcp_url
        };

        let info = BackendInfo {
            is_desktop: true,
            base_url: base_url.clone(),
            display_url: base_url,
            mcp_url,
            auth_token: auth_secret,
            workspace_dir: workspace_dir.to_string_lossy().into_owned(),
        };

        let Ok(mut inner) = self.inner.lock() else {
            return;
        };
        if inner.generation != my_gen {
            return;
        }
        if let Some(ref mut running) = inner.running {
            if running.child.try_wait().ok().flatten().is_none() {
                running.info = Some(info.clone());
                inner.lifecycle = BackendLifecycle::Ready(info);
                inner.last_error = None;
                inner.last_stderr_tail.clear();
                self.state_cv.notify_all();
                return;
            }
        }
        let tail = snapshot_tail(&stderr_tail);
        let msg = format_startup_error("Studio backend process stopped unexpectedly", &tail);
        inner.running = None;
        inner.last_error = Some(msg.clone());
        inner.last_stderr_tail = tail;
        inner.lifecycle = BackendLifecycle::Failed(msg);
        self.state_cv.notify_all();
    }

    fn finish_failed_if_current(&self, my_gen: u64, msg: &str, tail: &[String]) {
        if let Ok(mut inner) = self.inner.lock() {
            if inner.generation != my_gen {
                return;
            }
            inner.lifecycle = BackendLifecycle::Failed(msg.to_string());
            inner.last_error = Some(msg.to_string());
            inner.last_stderr_tail = tail.to_vec();
            self.state_cv.notify_all();
        }
    }

    fn abort_in_flight_if_current(&self, my_gen: u64, msg: &str, tail: &[String]) {
        let taken = {
            let Ok(mut inner) = self.inner.lock() else {
                return;
            };
            if inner.generation != my_gen {
                return;
            }
            inner.lifecycle = BackendLifecycle::Failed(msg.to_string());
            inner.last_error = Some(msg.to_string());
            inner.last_stderr_tail = tail.to_vec();
            let taken = inner.running.take();
            self.state_cv.notify_all();
            taken
        };
        if let Some(running) = taken {
            terminate_running_backend(running);
        }
    }

    pub fn get_info(&self) -> Result<BackendInfo, String> {
        let mut inner = self
            .inner
            .lock()
            .map_err(|_| "Backend lock poisoned".to_string())?;
        if let Some(ref mut running) = inner.running {
            if running.child.try_wait().ok().flatten().is_none() {
                if let Some(ref info) = running.info {
                    return Ok(info.clone());
                }
                return Err("Studio backend is still starting".to_string());
            }
            let tail = snapshot_tail(&running.stderr_tail);
            let msg = format_startup_error("Studio backend process stopped unexpectedly", &tail);
            inner.last_error = Some(msg.clone());
            inner.last_stderr_tail = tail;
            inner.lifecycle = BackendLifecycle::Failed(msg.clone());
            inner.running = None;
            self.state_cv.notify_all();
            return Err(msg);
        }
        match &inner.lifecycle {
            BackendLifecycle::Ready(info) => Ok(info.clone()),
            BackendLifecycle::Starting => Err("Studio backend is still starting".to_string()),
            BackendLifecycle::Failed(err) => Err(err.clone()),
            BackendLifecycle::Idle => Err(inner
                .last_error
                .clone()
                .unwrap_or_else(|| "Studio backend has not started".to_string())),
        }
    }

    pub fn retry_start(&self) -> Result<BackendInfo, String> {
        self.shutdown();
        self.start_async();
        self.wait_until_ready()
    }

    pub fn get_workspace_dir(&self) -> Option<PathBuf> {
        self.inner.lock().ok().and_then(|g| g.workspace_dir.clone())
    }

    pub fn get_mcp_url(&self) -> Option<String> {
        self.inner.lock().ok().and_then(|g| {
            g.running
                .as_ref()
                .and_then(|r| r.info.as_ref())
                .map(|i| i.mcp_url.clone())
        })
    }

    pub fn shutdown(&self) {
        let taken = {
            let Ok(mut inner) = self.inner.lock() else {
                return;
            };
            inner.generation = inner.generation.saturating_add(1);
            inner.lifecycle = BackendLifecycle::Idle;
            let taken = inner.running.take();
            self.state_cv.notify_all();
            taken
        };
        if let Some(running) = taken {
            terminate_running_backend(running);
        }
    }

    #[cfg(test)]
    fn start_async_with<F>(&self, starter: F)
    where
        F: FnOnce() -> Result<BackendInfo, String> + Send + 'static,
    {
        let my_gen = {
            let mut inner = self.inner.lock().unwrap();
            inner.generation = inner.generation.saturating_add(1);
            inner.lifecycle = BackendLifecycle::Starting;
            inner.last_error = None;
            self.state_cv.notify_all();
            inner.generation
        };
        let mgr = self.clone();
        thread::spawn(move || {
            let outcome = starter();
            let mut inner = mgr.inner.lock().unwrap();
            if inner.generation != my_gen {
                return;
            }
            match outcome {
                Ok(info) => {
                    inner.lifecycle = BackendLifecycle::Ready(info);
                    inner.last_error = None;
                }
                Err(err) => {
                    inner.lifecycle = BackendLifecycle::Failed(err.clone());
                    inner.last_error = Some(err);
                }
            }
            mgr.state_cv.notify_all();
        });
    }
}

fn terminate_running_backend(mut running: RunningBackend) {
    // Drop stdin pipe first so run_pipeline.py --parent-watchdog-stdin shuts down cleanly
    drop(running.stdin.take());

    let deadline = Instant::now() + Duration::from_millis(2500);
    while Instant::now() < deadline {
        if let Ok(Some(_)) = running.child.try_wait() {
            drop(running._job.take());
            return;
        }
        thread::sleep(Duration::from_millis(50));
    }

    let _ = running.child.kill();
    let _ = running.child.wait();
    drop(running._job.take());
}

fn spawn_stdout_ready_drain<R: Read + Send + 'static>(
    out_pipe: R,
) -> mpsc::Receiver<Result<ReadyPayload, String>> {
    let (tx, rx) = mpsc::channel::<Result<ReadyPayload, String>>();
    thread::spawn(move || {
        let reader = BufReader::new(out_pipe);
        let mut sent_ready = false;
        for line in reader.lines().map_while(Result::ok) {
            if !sent_ready {
                if let Some(payload) = parse_ready_line(&line) {
                    let _ = tx.send(Ok(payload));
                    sent_ready = true;
                }
            }
        }
        if !sent_ready {
            let _ = tx.send(Err(
                "Python backend exited before emitting HELLO_3DNEKO_READY".to_string(),
            ));
        }
    });
    rx
}

fn snapshot_tail(buf: &Arc<Mutex<VecDeque<String>>>) -> Vec<String> {
    buf.lock()
        .map(|g| g.iter().cloned().collect())
        .unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::TcpListener;

    #[test]
    fn parse_ready_line_extracts_payload_and_ignores_noise() {
        assert!(parse_ready_line("INFO booting").is_none());
        let parsed = parse_ready_line(
            r#"HELLO_3DNEKO_READY {"url":"http://127.0.0.1:8765","host":"127.0.0.1","port":8765,"pid":123,"mcp_url":"http://127.0.0.1:8765/mcp"}"#,
        )
        .expect("should parse ready line");
        assert_eq!(parsed.port, 8765);
        assert_eq!(parsed.url, "http://127.0.0.1:8765");
        assert_eq!(parsed.mcp_url, "http://127.0.0.1:8765/mcp");
    }

    #[test]
    fn generate_session_secret_is_64_hex_and_unique() {
        let a = generate_session_secret().expect("secret a");
        let b = generate_session_secret().expect("secret b");
        assert_eq!(a.len(), 64);
        assert_eq!(b.len(), 64);
        assert_ne!(a, b);
        assert!(a.chars().all(|c| c.is_ascii_hexdigit()));
    }

    #[test]
    fn resolve_runtime_paths_prefers_bundled_resources() {
        let tmp = std::env::temp_dir().join(format!("h3d_rust_paths_{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&tmp);
        let py = if cfg!(windows) {
            tmp.join("resources").join("runtime").join("python").join("python.exe")
        } else {
            tmp.join("resources").join("runtime").join("python").join("bin").join("python3")
        };
        let backend = tmp.join("resources").join("backend").join("run_pipeline.py");
        std::fs::create_dir_all(py.parent().unwrap()).unwrap();
        std::fs::create_dir_all(backend.parent().unwrap()).unwrap();
        std::fs::write(&py, b"stub").unwrap();
        std::fs::write(&backend, b"print('ok')").unwrap();

        let resolved = resolve_runtime_paths(Some(&tmp)).expect("should resolve bundled");
        assert_eq!(resolved.mode, "bundled");
        assert_eq!(resolved.python_exe, py);
        assert_eq!(resolved.run_pipeline_py, backend);

        let _ = std::fs::remove_dir_all(&tmp);
    }

    #[test]
    fn probe_health_verifies_local_http_response() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        let handle = thread::spawn(move || {
            if let Ok((mut sock, _)) = listener.accept() {
                let mut buf = [0u8; 512];
                let _ = sock.read(&mut buf);
                let body = r#"{"ok":true,"status":"ok"}"#;
                let resp = format!(
                    "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nContent-Type: application/json\r\n\r\n{}",
                    body.len(),
                    body
                );
                let _ = sock.write_all(resp.as_bytes());
            }
        });
        probe_health(port, Duration::from_secs(2)).expect("health probe should succeed");
        let _ = handle.join();
    }

    #[cfg(windows)]
    #[test]
    fn windows_job_object_kills_child_process_when_dropped() {
        let mut cmd = Command::new("cmd");
        cmd.args(["/C", "ping -n 30 127.0.0.1 >nul"])
            .creation_flags(CREATE_NO_WINDOW)
            .stdout(Stdio::null())
            .stderr(Stdio::null());
        let mut child = cmd.spawn().expect("spawn sleep cmd");
        let job = win_job::JobHandle::attach(&child).expect("attach job object");
        assert!(child.try_wait().unwrap().is_none());

        drop(job);
        let status = child.wait().expect("child must terminate on job close");
        assert!(!status.success() || status.code().is_some());
    }

    #[cfg(windows)]
    #[test]
    fn stdout_reader_drains_large_output_after_ready_without_broken_pipe() {
        let tmp = std::env::temp_dir().join(format!("h3d_stdout_drain_{}.cmd", std::process::id()));
        let batch = concat!(
            "@echo off\r\n",
            "echo HELLO_3DNEKO_READY {\"url\":\"http://127.0.0.1:8765\",\"host\":\"127.0.0.1\",\"port\":8765,\"mcp_url\":\"http://127.0.0.1:8765/mcp\"}\r\n",
            "for /L %%i in (1,1,450) do echo 0123456789abcdef0123456789abcdef0123456789abcdef\r\n",
        );
        std::fs::write(&tmp, batch).unwrap();

        let mut cmd = Command::new("cmd");
        cmd.arg("/C")
            .arg(&tmp)
            .creation_flags(CREATE_NO_WINDOW)
            .stdout(Stdio::piped())
            .stderr(Stdio::null());

        let mut child = cmd.spawn().expect("spawn noisy stdout child");
        let stdout = child.stdout.take().expect("captured stdout");
        let rx = spawn_stdout_ready_drain(stdout);

        let payload = rx
            .recv_timeout(Duration::from_secs(5))
            .expect("ready recv timeout")
            .expect("ready payload");
        assert_eq!(payload.port, 8765);

        // Wait after ready is received: if the pipe read-end had closed, writing >20 KB fails/blocks.
        let status = child.wait().expect("child should finish cleanly");
        let _ = std::fs::remove_file(&tmp);
        assert!(status.success(), "child exited with error: {status}");
    }

    #[test]
    fn build_studio_command_applies_preferred_port_and_custom_blender_env() {
        let paths = RuntimePaths {
            python_exe: PathBuf::from("python.exe"),
            run_pipeline_py: PathBuf::from("backend/run_pipeline.py"),
            mode: "bundled",
        };
        let ws = PathBuf::from("ws_dir");

        let default_cmd = build_studio_command(&paths, &ws, "tok64", 0, Some("   "));
        let default_args: Vec<String> = default_cmd
            .get_args()
            .map(|a| a.to_string_lossy().into_owned())
            .collect();
        let port_idx = default_args.iter().position(|a| a == "--port").unwrap();
        assert_eq!(default_args[port_idx + 1], "8765");
        assert!(default_args.contains(&"--fallback-ephemeral-port".to_string()));
        assert!(!default_cmd
            .get_envs()
            .any(|(k, _)| k == "HELLO_3DNEKO_BLENDER_EXE"));

        let custom_cmd = build_studio_command(&paths, &ws, "tok64", 9123, Some("blender_custom.exe"));
        let custom_args: Vec<String> = custom_cmd
            .get_args()
            .map(|a| a.to_string_lossy().into_owned())
            .collect();
        let c_port_idx = custom_args.iter().position(|a| a == "--port").unwrap();
        assert_eq!(custom_args[c_port_idx + 1], "9123");
        let env_val = custom_cmd
            .get_envs()
            .find(|(k, _)| *k == "HELLO_3DNEKO_BLENDER_EXE")
            .and_then(|(_, v)| v)
            .map(|v| v.to_string_lossy().into_owned());
        assert_eq!(env_val.as_deref(), Some("blender_custom.exe"));
    }

    #[test]
    fn backend_manager_configure_stores_effective_settings() {
        let mgr = BackendManager::new();
        mgr.configure(
            Some(PathBuf::from("res")),
            PathBuf::from("ws"),
            Some("  my_blender  ".to_string()),
            0,
        );
        let guard = mgr.inner.lock().unwrap();
        assert_eq!(guard.preferred_port, DEFAULT_PREFERRED_PORT);
        assert_eq!(guard.custom_blender_exe.as_deref(), Some("my_blender"));
        drop(guard);

        mgr.configure(None, PathBuf::from("ws"), None, 9444);
        let guard = mgr.inner.lock().unwrap();
        assert_eq!(guard.preferred_port, 9444);
        assert_eq!(guard.custom_blender_exe, None);
    }

    #[test]
    fn async_start_transitions_starting_to_ready_and_wakes_waiter() {
        let mgr = BackendManager::new();
        mgr.start_async_with(|| {
            thread::sleep(Duration::from_millis(40));
            Ok(BackendInfo {
                is_desktop: true,
                base_url: "http://127.0.0.1:8765".to_string(),
                display_url: "http://127.0.0.1:8765".to_string(),
                mcp_url: "http://127.0.0.1:8765/mcp".to_string(),
                auth_token: "tok64".to_string(),
                workspace_dir: "ws_test".to_string(),
            })
        });

        assert!(matches!(
            mgr.inner.lock().unwrap().lifecycle,
            BackendLifecycle::Starting
        ));

        let info = mgr.wait_until_ready().expect("wait_until_ready should resolve Ready");
        assert_eq!(info.base_url, "http://127.0.0.1:8765");
        assert_eq!(info.mcp_url, "http://127.0.0.1:8765/mcp");
    }

    #[test]
    fn async_start_transitions_starting_to_failed_and_shutdown_unblocks_waiter() {
        let mgr = BackendManager::new();
        mgr.start_async_with(|| {
            thread::sleep(Duration::from_millis(30));
            Err("simulated startup failure".to_string())
        });

        let err = mgr.wait_until_ready().unwrap_err();
        assert_eq!(err, "simulated startup failure");

        // Real start_async() without configured workspace transitions cleanly to Failed
        let unconfigured = BackendManager::new();
        unconfigured.start_async();
        let err2 = unconfigured.wait_until_ready().unwrap_err();
        assert!(err2.contains("Workspace directory not configured"), "unexpected: {err2}");

        // shutdown() while Starting must wake waiters cleanly
        let mgr_shut = BackendManager::new();
        mgr_shut.start_async_with(|| {
            thread::sleep(Duration::from_millis(250));
            Err("too late".to_string())
        });
        let waiter_mgr = mgr_shut.clone();
        let waiter = thread::spawn(move || waiter_mgr.wait_until_ready());
        thread::sleep(Duration::from_millis(20));
        mgr_shut.shutdown();
        let res = waiter.join().unwrap();
        assert!(res.is_err());
    }

    #[cfg(windows)]
    #[test]
    fn build_studio_command_and_resolve_runtime_paths_strip_windows_verbatim_prefix() {
        let verbatim_py = [r"\\?\", "X", r":\app\resources\runtime\python\python.exe"].concat();
        let verbatim_run = [r"\\?\", "X", r":\app\resources\backend\run_pipeline.py"].concat();
        let verbatim_ws = [r"\\?\", "X", r":\app\workspace"].concat();

        let paths = RuntimePaths {
            python_exe: PathBuf::from(&verbatim_py),
            run_pipeline_py: PathBuf::from(&verbatim_run),
            mode: "bundled",
        };
        let cmd = build_studio_command(&paths, Path::new(&verbatim_ws), "tok64", 8765, None);

        let prog = cmd.get_program().to_string_lossy().into_owned();
        assert!(!prog.starts_with(r"\\?\"), "program kept verbatim prefix: {prog}");
        assert_eq!(prog, ["X", r":\app\resources\runtime\python\python.exe"].concat());

        let args: Vec<String> = cmd.get_args().map(|a| a.to_string_lossy().into_owned()).collect();
        assert!(!args[0].starts_with(r"\\?\"), "script arg kept verbatim prefix: {}", args[0]);
        let ws_idx = args.iter().position(|a| a == "--workspace").unwrap();
        assert!(!args[ws_idx + 1].starts_with(r"\\?\"), "workspace arg kept verbatim prefix: {}", args[ws_idx + 1]);

        let cwd = cmd.get_current_dir().expect("cwd set").to_string_lossy().into_owned();
        assert!(!cwd.starts_with(r"\\?\"), "cwd kept verbatim prefix: {cwd}");

        // Also test resolve_runtime_paths with canonicalized \\?\ resource_dir
        let tmp = std::env::temp_dir().join(format!("h3d_verb_res_{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&tmp);
        let py = tmp.join("resources").join("runtime").join("python").join("python.exe");
        let run_py = tmp.join("resources").join("backend").join("run_pipeline.py");
        std::fs::create_dir_all(py.parent().unwrap()).unwrap();
        std::fs::create_dir_all(run_py.parent().unwrap()).unwrap();
        std::fs::write(&py, b"MZ").unwrap();
        std::fs::write(&run_py, b"print('ok')").unwrap();

        let canonical_tmp = std::fs::canonicalize(&tmp).unwrap();
        let resolved = resolve_runtime_paths(Some(&canonical_tmp)).expect("resolve bundled");
        assert!(!resolved.python_exe.to_string_lossy().starts_with(r"\\?\"));
        assert!(!resolved.run_pipeline_py.to_string_lossy().starts_with(r"\\?\"));

        let _ = std::fs::remove_dir_all(&tmp);
    }
}

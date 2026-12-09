# Hello 3DNeko Studio · React + Tauri v2 桌面化改造架构规划与施工文档

> **文档状态**：已确认归档（已锁定 **方案 A：单前端双模复用**）  
> **适用仓库**：`hello-3dneko`（基线版本 `v0.2.0`）  
> **核心目标**：将 Hello 3DNeko Studio 升级为 **React 19 + TypeScript + Vite + Tauri v2** 跨平台桌面端（优先产出开箱即用的 Windows `.exe` 安装包），**100% 保持现有页面布局、主题设计令牌与全套动效/音效一致**，并**零破坏保留 `python run_pipeline.py studio --open` 命令行+浏览器模式、17 个 MCP 工具及 Apache-2.0 / GPL-3.0 跨进程隔离边界**。

---

## 0. 已锁定架构决策（ADR Summary）

| 决策编号 | 议题 | 最终方案 | 说明 |
| :--- | :--- | :--- | :--- |
| **ADR-01** | 命令行+浏览器模式静态托管策略 | **方案 A（单前端双模复用）** | React + Vite 构建产出的纯静态离线包同时供给 Tauri v2 `.exe` 与 `python run_pipeline.py studio --open`。过渡期保留原 `frontend/` 作为像素与动效对照基准，完成全量回归验收后再切换默认前端目录，确保纯 Python 开源用户无需安装 Node.js 也能用新版 UI。 |
| **ADR-02** | 样式与动效保真策略 | **直迁 9 份原版 CSS 设计系统** | Phase 1 阶段严禁引入 Tailwind / AntD / MUI 等侵入式样式框架，也不强行套用第三方节点画布重写视觉，直接复用现有 CSS 变量令牌、暗/亮双主题、关键帧动画与 SVG 子节点类名，确保 1:1 复刻。 |
| **ADR-03** | 前后端通信与 MCP 协同 | **保留本地 `127.0.0.1` HTTP/SSE + `/mcp`** | Tauri Rust 壳仅负责桌面外壳、嵌入式 Python 生命周期、托盘与原生文件对话框/拖拽；所有 3D 管线、状态同步与 17 个 MCP 工具继续由 Python 后端提供，保证外部 AI Agent 在桌面端运行时无缝双驾协同。 |
| **ADR-04** | Python 随包打包方式 | **Embeddable Python 3.12（非 PyInstaller `--onefile`）** | 后端需将 `blender_scripts/*.py` 作为真实磁盘文件传递给外部无头 Blender；官方 Embeddable Python 体积小（~35 MB）、冷启动快、杀毒误报率极低，且天然保持 Apache-2.0 与 GPL-3.0 脚本目录清晰边界。 |
| **ADR-05** | Blender 分发边界 | **绝不打包进 `.exe`** | 首次启动自动探测本机 Blender 4.x/5.x，支持通过原生文件对话框手动指定或一键跳转官网下载，严格通过 `subprocess` 跨进程隔离调用。 |

---

## 1. 项目现状深度测绘（Codebase Audit）

### 1.1 前端资产与交互全景

当前 Studio 前端位于 `frontend/`，采用零第三方构建、零 CDN 的原生 ES Modules 架构，总计约 230 KB：

| 类别 | 文件清单 | 核心职责与需保真特性 |
| :--- | :--- | :--- |
| **入口模板** | [frontend/index.html](../frontend/index.html) | 暗/亮双主题根节点 `<html data-theme="dark">`，通过后端 `<!-- @include views/... -->` 拼装 7 个视图片段 |
| **样式系统（9 份 CSS）** | `frontend/css/{base,splash,model_picker,onboarding,topbar,left_rail,node_graph,viewport,right_rail}.css` | 完整 CSS 变量令牌、6px 无箭头细滚动条、三栏 `100vh` 锁高布局（`304px / 1fr / 384px`，`1180px` 响应式断点）、5 幕开屏关键帧、11 组 Lucide-Animated 弹簧图标微动效、节点发光流动连线与浮层入场动效 |
| **离线静态字体** | `frontend/fonts/orbitron-600.woff2` + `OFL.txt` | 开屏 `Hello Neko` 字标专用离线 WOFF2 字体（由 `tests/test_studio.py` 校验 `font/woff2` 与 `wOF2` 魔数） |
| **视图模板（7 份 HTML）** | `frontend/views/{splash,onboarding,topbar,left_rail,viewport,node_graph,right_rail}.html` | 首次部署门禁页、主工作台壳、BYOA Agent 抽屉、左栏卡片（N2/N3/N4/FLOW/SNAP）、中栏四模式舞台、共享打点弹窗、右栏四标签面板 |
| **核心层（3 份 JS）** | `frontend/js/core/{api,store,i18n}.js` | 29 条 REST/SSE 封装、全局状态与 `onRender`/`onSSE` 总线、`zh`/`en` 双语字典（566 行）、`window.StudioApp` 桥接对象 |
| **业务模块（12 份 JS）** | `frontend/js/modules/{splash,onboarding,topbar,model_picker,left_rail,turnaround,modeling,viewport,node_graph,right_rail,monitor,glossary}.js` | 含 **Web Audio API 音效合成器**（猫铃铛/奶猫喵/上扬喵 + 本地音频导入持久化）、**1,502 行自由多端口节点画布**、**Canvas 2D 软光栅 3D 视口**、**125+ 术语库与快捷键系统** |

### 1.2 后端服务与契约全景

- **核心模块**：[pipeline/studio_server.py](../pipeline/studio_server.py)、[pipeline/studio_http.py](../pipeline/studio_http.py)、[pipeline/studio_jobs.py](../pipeline/studio_jobs.py)、[pipeline/studio_agents.py](../pipeline/studio_agents.py)、[pipeline/studio_turnaround.py](../pipeline/studio_turnaround.py)、[pipeline/studio_glossary.py](../pipeline/studio_glossary.py)、[pipeline/studio_mcp.py](../pipeline/studio_mcp.py)、[pipeline/studio_mcp_tools.py](../pipeline/studio_mcp_tools.py)。
- **极简依赖**：[pyproject.toml](../pyproject.toml) 仅依赖 `Pillow>=10.0.0`、`requests>=2.31.0`（可选 `gre` 依赖 `numpy>=1.24`）。
- **核心通信端点**：
  - 状态与偏好：`GET /api/state`、`POST /api/preferences`、`POST /api/onboarding/{complete,reset}`、`POST /api/stage/select`、`POST /api/workflow/preset`、`POST /api/graph/layout`
  - Agent & 模型：`GET/POST /api/agents`、`DELETE /api/agents/{id}`、`POST /api/agents/{select,ping}`、`POST /api/models/probe`、`POST /api/dispatch`
  - Blender & 3D：`GET /api/blender/status`、`POST /api/blender/{probe,render,triage}`、`GET /api/modeling/providers`、`POST /api/modeling/generate`、`POST /api/modeling/jobs/{id}/resume`
  - 2D 三视图：`POST /api/turnaround/{prompt,ingest,generate}`
  - 视觉工单与审核门：`POST /api/tickets`、`PATCH/DELETE /api/tickets/{stage}/{id}`、`POST /api/gate`
  - 监控与安全护栏：`GET /api/events`（SSE 6 类事件：`state`、`render_complete`、`log`、`mcp_activity`、`job`、`turnaround_ready`）、`GET /api/jobs`、`POST /api/jobs/{id}/cancel`、`GET /api/mcp/activity`、`POST /api/mcp/hold`、`POST /api/circuit-breaker/reset`
  - 静态与媒体：`GET /static/*`、`GET /api/renders/{job}/{file}`、`GET /api/workspace/media/{turnarounds|modeling}/{id}/{file}`、`GET /api/glossary`
  - MCP Hub：`POST /mcp`（17 个 JSON-RPC 2.0 工具）+ Stdio 桥 `python run_pipeline.py studio-mcp`

### 1.3 仓库工程铁律与红线（严禁触碰）

1. **Apache-2.0 / GPL-3.0 跨进程隔离**：`pipeline/`、`run_pipeline.py`、`workflows/`、`gre/` 纯数学核（以及新增的 `studio-web/` 与 `desktop/`）严禁导入或静态链接 `bpy`、`bmesh`、`mathutils`、`pymeshlab`、`curiomesh` 或 Blender 本体。
2. **零个人路径与密钥泄漏**：遵循 [tests/test_pipeline_smoke.py](../tests/test_pipeline_smoke.py) 洁净门禁，任何源码、配置与文档不得写入本机绝对盘符路径或敏感令牌。
3. **零外部 CDN / 100% 离线可用**：前端不得引入任何外部 CDN 字体、脚本或样式链接。
4. **`.gitignore` 图标豁免约束**：当前 [.gitignore](../.gitignore) 全局忽略了 `*.png` 与 `dist/`，接入 Tauri v2 时必须显式豁免 `desktop/src-tauri/icons/*.png` 并正确忽略 `node_modules/`、`target/` 与临时打包资源目录。
5. **离线 CI 全绿保障**：现有 `.github/workflows/ci.yml` 在 Python 3.10 / 3.12 离线环境下运行全部 `unittest`；改造过程中需保持纯 Python 离线测试全程零退化。

---

## 2. 总体目标架构（Target Architecture）

### 2.1 系统分层与进程拓扑图

```mermaid
flowchart TD
    subgraph Desktop["Hello3DNeko.exe (Tauri v2 · Apache-2.0)"]
        WebView["Edge WebView2 / WKWebView\nReact 19 + TS + Vite 静态包"]
        RustCore["Tauri Rust 核心壳\n托盘 / 单实例 / 原生文件对话框 / 拖拽"]
        JobObj["OS 进程组守护\nWindows Job Object / Unix PGID"]
    end

    subgraph Sidecar["本地 Python 后端子进程 (Embeddable Python 3.12 · Apache-2.0)"]
        HTTP["studio_http.py\nHTTP API + SSE + 严格 CORS + Token"]
        MCP["POST /mcp\n17 个 JSON-RPC 2.0 工具"]
        Watchdog["Stdin EOF 看门狗线程\n父进程退出即自洁"]
        State["StudioStateManager\n读写用户可写 AppData 工作区"]
    end

    subgraph External["外部隔离生态 (零打包进 exe)"]
        Blender["本机独立 Blender 4.x/5.x\nGPL-3.0-or-later 子进程"]
        Agents["外部 AI Agents / CLI\nAntigravity / Codex / Claude / Gemini"]
        Cloud["可选 BYOK AI API\nHyper3D Rodin / Image API / ComfyUI"]
    end

    WebView -->|"Tauri IPC (原生能力 / 获取端口与令牌)"| RustCore
    WebView -->|"HTTP REST + SSE (127.0.0.1:port)"| HTTP
    RustCore -->|"spawn + JobObject + Stdin Pipe"| Sidecar
    RustCore -->|"绑定强回收"| JobObj
    JobObj -.->|"崩溃/强杀瞬间回收整棵进程树"| Sidecar
    HTTP --> State
    MCP --> State
    State -->|"subprocess (JSON/GLB 短路径交换)"| Blender
    State -->|"BYOK + CircuitBreaker 熔断"| Cloud
    Agents -->|"POST /mcp 或 studio-mcp"| MCP
```

### 2.2 启动、运行与防孤儿退出时序图

```mermaid
sequenceDiagram
    participant User as 用户 / 桌面图标
    participant Rust as Tauri v2 (Rust)
    participant Py as Embeddable Python Studio
    participant UI as React (WebView2)
    participant Bl as 本机 Blender (子进程)

    User->>Rust: 双击 Hello3DNeko.exe
    Rust->>Rust: single-instance 检查（若已运行则拉起旧窗口并退出）
    Rust->>Rust: 读取 AppData desktop_settings.json（工作区/Blender 路径）
    Rust->>Rust: 创建 Windows Job Object (KILL_ON_JOB_CLOSE)
    Rust->>Py: 启动 studio --host 127.0.0.1 --port 8765(回退0) --parent-watchdog-stdin
    Rust->>Rust: 将 Py 句柄挂入 Job Object（并通过环境变量注入一次性 Token）
    Py-->>Rust: stdout 输出 HELLO_3DNEKO_READY {"url","port","pid"}
    Rust->>Py: 轮询 GET /api/health 确认 200 OK
    Rust->>UI: 显示主窗口（React 立即播放 Act 1-5 开屏动画）
    UI->>Rust: invoke("get_backend_info") -> { baseUrl, token, mcpUrl }
    UI->>Py: GET /api/state + 连接 /api/events (SSE)
    UI->>Py: 用户触发渲染 -> POST /api/blender/render
    Py->>Bl: subprocess 启动无头 Blender
    User->>Rust: 关闭窗口或任务管理器强杀 exe
    Rust->>Py: 关闭 stdin 管道 + 发送退出信号
    Py->>Bl: _terminate_process_tree 清理渲染子进程
    Rust->>Py: Job Object 兜底回收（保证 0 残留进程）
```

### 2.3 跨 Origin 安全模型与端口策略

在 Tauri 生产构建中，前端运行在 `http://tauri.localhost`（Windows）或 `tauri://localhost`（macOS/Linux），而 Python 后端监听 `http://127.0.0.1:<port>`，必须采取**三层本地纵深防御**：

1. **严格 Origin 白名单（严禁 `Access-Control-Allow-Origin: *`）**：仅放行 `http://tauri.localhost`、`https://tauri.localhost`、`tauri://localhost`、`http://127.0.0.1:*`、`http://localhost:*`，防止用户访问恶意外部网页时触发本地 Agent/CLI 调度。
2. **桌面态一次性会话令牌（环境变量注入）**：
   - Tauri 启动时生成 32 字节加密随机 Hex Token，经环境变量 `HELLO_3DNEKO_STUDIO_TOKEN` 传入 Python（不出现在命令行参数中）。
   - 启用该环境变量时，所有 `/api/*`（豁免 `/api/health`）必须校验 `X-Studio-Token` 请求头；针对无法携带自定义头的 `EventSource`（`/api/events`）与 `<img>` 媒体拉取（`/api/renders/*`、`/api/workspace/media/*`），支持 `?token=<token>` 查询参数校验，并使用 `hmac.compare_digest` 比较。
   - **命令行+浏览器模式兼容**：直接运行 `python run_pipeline.py studio` 时不设该环境变量，保持默认同源免 Token 行为，零破坏现有脚本与测试。
3. **优先 `8765` + 冲突自动回退**：优先绑定 `127.0.0.1:8765`（确保 `studio-mcp` 默认地址直连）；若被其他程序占用，则自动回退 `port=0` 分配空闲端口，并在 Onboarding 页与托盘实时展示真实 `http://127.0.0.1:<port>/mcp`。

---

## 3. 仓库目录与工程结构规划（Monorepo Layout & Tooling）

### 3.1 目录规划

```text
hello-3dneko/
├── pipeline/                          # [Apache-2.0] 现有 Python 后端（最小增量增强）
├── blender_scripts/                   # [GPL-3.0-or-later] 无头 Blender 隔离脚本（不动）
├── gpl_workers/                       # [GPL-3.0-or-later] 隔离 PyMeshLab Worker（不动）
├── gre/                               # [Apache-2.0 / GPL-3.0] GRE 模块（不动）
├── frontend/                          # [过渡期保留] 原版零构建前端（全量验收前作为基准对照）
├── frontend_dist/                     # [方案 A] React + Vite 离线静态构建输出（供命令行+浏览器模式复用）
├── studio-web/                        # [新增 · Apache-2.0] React 19 + TypeScript + Vite 前端工程
│   ├── package.json
│   ├── tsconfig.json
│   ├── vite.config.ts
│   ├── index.html
│   ├── public/
│   │   ├── fonts/
│   │   │   ├── orbitron-600.woff2
│   │   │   └── OFL.txt
│   │   └── audio/                     # 维护者静态开屏音频槽位（对齐原 BUNDLED_AUDIO_URL）
│   └── src/
│       ├── main.tsx
│       ├── App.tsx
│       ├── styles/                    # 原样迁入 9 份 CSS
│       ├── types/                     # 强类型 API / SSE / State / Graph 契约
│       ├── i18n/                      # 完整迁移双语字典与 useI18n() Hook
│       ├── transport/                 # apiBase.ts, studioApi.ts, sseClient.ts, urlResolver.ts
│       ├── platform/                  # desktopBridge.ts（Tauri vs Browser 能力抽象）
│       ├── stores/                    # serverStore.ts, uiStore.ts, graphStore.ts, splashStore.ts
│       ├── audio/                     # splashAudioEngine.ts（完整复刻 Web Audio 合成器）
│       ├── hooks/                     # useStudioHotkeys.ts
│       ├── components/
│       │   ├── icons/                 # StudioIcons.tsx（11 组 Lucide-Animated 弹簧图标）
│       │   ├── splash/                # SplashStage.tsx, SplashSoundPopover.tsx
│       │   ├── onboarding/            # OnboardingGate.tsx
│       │   ├── topbar/                # Topbar.tsx, AgentDrawer.tsx, CustomAgentForm.tsx
│       │   ├── shared/                # ModelPicker.tsx, ToastBanner.tsx
│       │   ├── left-rail/             # LeftRail.tsx, TurnaroundCard.tsx, ModelingCard.tsx, BlenderCard.tsx, StagesCard.tsx, SnapshotsCard.tsx
│       │   ├── center-stage/          # CenterStage.tsx, PinOverlay.tsx, PinComposer.tsx, TurnaroundStage.tsx, BlenderLiveStage.tsx, Viewport3DCanvas.tsx
│       │   ├── node-graph/            # NodeGraphCanvas.tsx, GraphNodeCard.tsx, GraphEdgeLayer.tsx, NodeEditorPopover.tsx, PortEditorPopover.tsx, graphMath.ts
│       │   └── right-rail/            # RightRail.tsx, DispatchTab.tsx, GateTab.tsx, MonitorStreamTab.tsx, GlossaryTab.tsx
│       └── __tests__/                 # Vitest 单元测试
├── desktop/                           # [新增 · Apache-2.0] Tauri v2 桌面壳工程
│   ├── package.json
│   └── src-tauri/
│       ├── Cargo.toml
│       ├── tauri.conf.json
│       ├── capabilities/default.json  # Tauri v2 最小权限声明
│       ├── icons/                     # 桌面图标集（.ico / .icns / *.png）
│       ├── resources/                 # [gitignore] 打包前装配的 runtime/python 与 backend/
│       └── src/
│           ├── main.rs
│           ├── lib.rs
│           ├── backend.rs             # Embeddable Python 进程管理 + Job Object + /api/health
│           ├── commands.rs            # Tauri IPC 命令
│           ├── settings.rs            # AppData 持久化设置（Blender 路径/工作区/端口）
│           └── tray.rs                # 系统托盘与菜单
├── scripts/build_desktop/
│   ├── prepare_python_runtime.py      # 自动装配并校验 Embeddable Python 3.12 + 依赖 + 源码
│   └── verify_desktop_bundle.py       # 打包前合规/洁净/许可边界门禁
└── tests/e2e/                         # Playwright 视觉像素对比与交互回归测试
```

### 3.2 技术栈版本与许可边界

| 层次 | 选型 | 版本基线 | 许可证 |
| :--- | :--- | :--- | :--- |
| 前端框架 | React + TypeScript | React `19.x`, TS `5.7+` | MIT |
| 构建工具 | Vite | `6.x` | MIT |
| 状态管理 | Zustand | `5.x` | MIT |
| 样式方案 | 现有 9 份原生 CSS Tokens 直迁 | 零外部样式框架 | Apache-2.0 |
| 桌面壳 | Tauri v2 + Rust | `@tauri-apps/cli 2.x`, Rust `1.82+` | Apache-2.0 / MIT |
| 随包运行时 | Official Python Embeddable (win_amd64) | Python `3.12.x` | PSF |
| 测试栈 | Vitest + Playwright + Python `unittest` | 最新稳定版 | MIT / Apache-2.0 / PSF |

---

## 4. 100% 视觉布局与动效保真规范（Pixel & Motion Fidelity Spec）

### 4.1 样式与 DOM 契约硬规则

1. **严格按原级联顺序导入 9 份 CSS**：在 `studio-web/src/main.tsx` 中依次引入 `base.css` → `splash.css` → `model_picker.css` → `onboarding.css` → `topbar.css` → `left_rail.css` → `node_graph.css` → `viewport.css` → `right_rail.css`。
2. **离线字体路径兼容双模**：将 `orbitron-600.woff2` 纳入 Vite 静态资产并确保同时兼容 Tauri 打包路径与 `studio_http.py` 的 `/static/fonts/orbitron-600.woff2` 断言，保证零外链请求。
3. **禁止破坏 CSS 直接子代选择器**：现有 CSS 大量使用 `.col-left > .panel-sec`、`.col-right > .panel-sec`、`.col-center > #panel-nodegraph`、`.col-right > .tabs > .tab` 等直接子代选择器。React 子组件**严禁在容器与子项间额外包裹 `<div>`**，统一直接返回目标语义元素或 Fragment。
4. **三栏桌面锁高与响应断点**：完整保留 `max-width: 1680px`、`304px minmax(0, 1fr) 384px`、`>=1181px` 的 `100vh` 锁高与 `<=1180px` 单列折叠行为。

### 4.2 全量动效逐项保真矩阵

| 序号 | 动效 / 视觉模块 | 原版精确参数 | React 防失真实现规范 |
| :---: | :--- | :--- | :--- |
| **M1** | **5 幕电影级开屏 (`Hello Neko`)** | 幕 1 暗幕 `#070611→#06050e` → `500ms` 幕 2 星火 (`0.88s`) + 地平线展开 (`1.50s cubic-bezier(0.24,0.56,0.34,1)`) → `1900ms` 幕 3 字标去模糊去裁剪上升 (`1.78s`，`Neko` 延 `0.08s`) + 紫靛光晕绽放 (`2.15s` + `4.0s` 呼吸) → `3780ms` 幕 4 原地缩放绽放 (`1.60s cubic-bezier(0.22,1.06,0.36,1)` `0.96→1.06`) + 线消散 (`1.15s`) + 播音效 + 显示跳过提示 → `6380ms` 幕 5 左右 `±68px` 轻呼吸柔焦消散 (`2.45s`) + 底页同步揭幕 (`2.45s blur(12px) scale(1.03)→0`)；点击跳过 `0.72s`；支持 `prefers-reduced-motion` (`80/240/650/1650/420/360ms`) | 使用 `splashStore` 确定性状态机 + 递增 `replayKey` 强制从 Frame-0 干净重放（替代 `void el.offsetWidth`）；`underlayPhase` 同步驱动 `#onboarding-view` 与 `#studio-view` 的 `.splash-underlay-pre` / `.splash-underlay-reveal` 类；所有定时器纳入 `cleanup` 防 React StrictMode 双触发。 |
| **M2** | **开屏 Web Audio 合成与导入** | `nekobell`（B5/E6/B6 + 三角泛音 + `0.58s` 算法厅堂混响）、`kitten`/`chirp`（20 次谐波声门 `PeriodicWave` + 3 组共振峰 + 气声噪声）、自定义音频导入（`<=2MB` 存 `localStorage`）及维护者 3 开关（`SHOW_SOUND_PICKER / BUNDLED_AUDIO_URL / DEFAULT_SOUND_MODE`） | 抽离纯 TS 单例 `src/audio/splashAudioEngine.ts`；在 Tauri 模式下额外支持原生文件选择框导入并保持浏览端 `<input type="file">` 回退；冷启动 `AudioContext` 挂起静默兼容不报错。 |
| **M3** | **11 组 Lucide-Animated 弹簧图标** | `.ic-link`、`.ic-pin`、`.ic-send`、`.ic-copy`、`.ic-rot`、`.ic-cube`、`.ic-shield`、`.ic-layers`、`.ic-play`、`.ic-chev`（`.is-open` 旋 `180°`）、`.ic-check`（`drawCheck 0.36s`）、`.pin-ripple`（`ripple 1.5s infinite`），弹簧曲线 `cubic-bezier(0.34, 1.56, 0.64, 1)` | 封装 `<StudioIcon />` 组件，100% 保留全部内部 `<path>/<rect>/<circle>/<g>` 类名与 `viewBox="0 0 24 24"`；勾选反馈通过独立 key 触发 `drawCheck` 描边。 |
| **M4** | **面板与浮层入场动效** | `uiPanelEnter`（`0.20s–0.24s translateY(5px)→0`）作用于中栏 4 舞台、左栏 N2/N3、右栏 4 Tab；`uiPopoverEnter`（`0.22s translateY(-6px) scale(0.985)→1`）作用于 Agent 抽屉、打点弹窗、节点/端口弹窗 | 需保状态的主舞台与侧栏面板保持挂载并用 `.hidden` 切换，**自动复用原 `:not(.hidden)` 规则每次切入重播 `uiPanelEnter`**；浮层弹窗同理保持精确入场动画。 |
| **M5** | **蓝图节点画布动效与交互** | 20px 点阵 + 100px 主网格；`fitCanvas` `.is-smooth-pan`（`0.32s var(--ease-smooth)`）；运行/高亮完成连线叠加 `.ng-edge-flow`（`ngFlowDash 1.1s linear infinite`）；反馈环虚线；跨行 `r=16` 圆角正交通道；端口三态高亮；`drag + click` 双向连线；SSE 推送绝不打断拖拽 | 高频拖拽节点与平移画布通过 `useRef` + `setPointerCapture` 直接驱动样式与草稿连线，仅在 `pointerup` 提交 Zustand Store 并落盘 `/api/graph/layout`，保证 60fps 丝滑；`buildEdgeGeometry` 独立至 `graphMath.ts` 并补齐单测。 |
| **M6** | **3D 交互视口惯性阻尼** | Canvas 2D 软光栅四边面预览 + 地面网格；`yaw += (targetYaw - yaw) * 0.14` 惯性平滑；`dpr = min(dpr, 2)`；`rest/arms_up/twist/back` 与 `toon/wire/heat` | 仅当 `mode === 'viewport3d' && onboardingCompleted` 时运行 `requestAnimationFrame`，切离时自动释放帧循环以节省桌面端电耗；渲染与阻尼系数 100% 一致。 |
| **M7** | **棱镜模型选择器与滑块** | `--prism-rgb` / `--tile-rgb` 动态家族配色；拖动 `effort-slider` 实时更新文字且不被 SSE 覆盖 | 组件本地维护 `draggingIdx` 拖拽态，松手提交 `StudioAPI.setPreferences` 后释放，自然规避焦点丢失。 |
| **M8** | **微反馈与滚动条** | `.btn:active` `scale(0.975)`、`.stage-row-btn.active::before` 3px 指示条、`.stage-dot` / `.agent-dot` 荧光、进度条 `transition: width 0.25s ease` | 100% 沿用原 CSS 规则。 |

### 4.3 5 幕开屏状态机（`splashStore.ts`）

```mermaid
stateDiagram-v2
    [*] --> Hidden
    Hidden --> Act1_Dark : play(force) [underlay=pre, replayKey++]
    Act1_Dark --> Act2_Horizon : T_LINE_START (500ms) [spark + horizon expand]
    Act2_Horizon --> Act3_WordRise : T_WORD_RISE (1900ms) [Hello/Neko rise + aura lit]
    Act3_WordRise --> Act4_BloomSound : T_BLOOM_LINE (3780ms) [settled + bloom + line vanish + playSound + skip visible]
    Act4_BloomSound --> Act5_Exit : T_PART_EXIT (6380ms) [parting + underlay reveal 2.45s]
    Act1_Dark --> Act5_QuickSkip : Click anywhere [stopSound + underlay reveal-quick 0.72s]
    Act2_Horizon --> Act5_QuickSkip : Click anywhere
    Act3_WordRise --> Act5_QuickSkip : Click anywhere
    Act4_BloomSound --> Act5_QuickSkip : Click anywhere
    Act5_Exit --> Hidden : T_EXIT_DUR (2480ms) [cleanup underlay]
    Act5_QuickSkip --> Hidden : T_SKIP_DUR (750ms) [cleanup underlay]
```

---

## 5. React 前端架构与模块设计（Frontend Architecture）

### 5.1 旧版模块 → React 组件 1:1 映射

| 原模块 | 新 React 模块 | 关键要点 |
| :--- | :--- | :--- |
| `core/api.js` | `transport/{apiBase,studioApi,sseClient,urlResolver}.ts` | 强类型 API；自动适配 Browser 同源与 Tauri 动态 `baseUrl` + Token + 媒体 URL 补全 |
| `core/store.js` | `stores/{serverStore,uiStore}.ts` | 分离后端权威状态与本地 UI 状态，细粒度订阅消除全页重绘 |
| `core/i18n.js` | `i18n/{dict,useI18n}.ts` | 声明式双语渲染，完整保留全部 566 行中英词条 |
| `splash.{html,js}` | `components/splash/{SplashStage,SplashSoundPopover}.tsx` + `audio/splashAudioEngine.ts` + `stores/splashStore.ts` | 5 幕状态机 + Web Audio 合成引擎 + Tauri 原生选音频增强 |
| `onboarding.{html,js}` | `components/onboarding/OnboardingGate.tsx` | 展示真实 `backendInfo.displayUrl` 与 `/mcp`；桌面模式增加「浏览选择 `blender.exe`」与「前往官网下载」 |
| `topbar.{html,js}` | `components/topbar/{Topbar,AgentDrawer,CustomAgentForm}.tsx` | 保留预设切换、Stage Stepper、BYOA 抽屉、握手横幅与点击外部收起 |
| `model_picker.js` | `components/shared/ModelPicker.tsx` | 供 Onboarding 与 AgentDrawer 复用的单一棱镜模型选择器 |
| `left_rail.html` + `left_rail/turnaround/modeling.js` | `components/left-rail/{LeftRail,TurnaroundCard,ModelingCard,BlenderCard,StagesCard,SnapshotsCard}.tsx` | 桌面端接入原生文件选择框，同时保留浏览器模式上传与手填路径 |
| `node_graph.{html,js}` | `components/node-graph/{NodeGraphCanvas,GraphNodeCard,GraphEdgeLayer,NodeEditorPopover,PortEditorPopover,graphMath}.ts(x)` + `stores/graphStore.ts` | 100% 复刻 6 内置节点、自定义节点/端口、双向连线、跨行圆角路由与布局持久化 |
| `viewport.{html,js}` | `components/center-stage/{CenterStage,TurnaroundStage,BlenderLiveStage,Viewport3DCanvas,PinOverlay,PinComposer}.tsx` | 统一图钉层组件；`Viewport3DCanvas` 预留 `rendererMode: 'canvas' \| 'three'` Phase 2 插槽 |
| `right_rail.html` + `right_rail/monitor/glossary.js` | `components/right-rail/{RightRail,DispatchTab,GateTab,MonitorStreamTab,GlossaryTab}.tsx` | 通过受控字段标识实现术语库「一键插入当前活跃框」（严格保持 `PinComposer > taBrief > lastFocused > dispatchNote` 优先级） |

### 5.2 桌面与浏览器桥接层（`src/platform/desktopBridge.ts`）

所有 Tauri 原生调用收口到单一 `DesktopBridge` 接口（业务组件零散落平台判断）：
- `initBackend()`：浏览器返回同源空 `baseUrl`；Tauri 调用 Rust `get_backend_info` 返回 `{ baseUrl, displayUrl, mcpUrl, authToken, workspaceDir }`。
- `pickFile(opts)` / `pickDirectory(title)`：桌面端唤起系统原生对话框；浏览器端优雅降级。
- `openPathInOS(path)` / `openExternalUrl(url)` / `copyText(text)` / `onFileDrop(cb)`：桌面端支持直接把 `.glb` / `.blend` / `.png` 拖进窗口自动绑定到 N4 或 N2。

### 5.3 全局快捷键管理（`src/hooks/useStudioHotkeys.ts`）

统一处理并避免与输入框冲突：`K`（打开术语库）、`P`（切换打点模式）、`Escape`（分级关闭浮层/取消连线）、`Delete`/`Backspace`（在节点画布删除选中连线或自定义节点）。

---

## 6. Python 后端最小化改造清单（Backend Changes）

保持**零新增第三方 pip 依赖、100% 向后兼容**：

1. **[pipeline/studio_http.py](../pipeline/studio_http.py)**：
   - 新增 `GET /api/health`（无敏感信息、免 Token，供 Rust 启动探针轮询）；
   - 新增严格本地白名单 CORS 与 `do_OPTIONS` 预检；
   - 新增可选环境变量 `HELLO_3DNEKO_STUDIO_TOKEN` 鉴权（`X-Studio-Token` + SSE/媒体 `?token=`）；
   - 新增 `POST /api/blender/set-path`（校验可执行文件、持久化路径并自动触发 `run_blender_probe()`）；
   - 支持 `HELLO_3DNEKO_UI_DIR` 与 `frontend_dist/` 自动发现 + `frontend/` 回退；静态 MIME 补全 `.png/.ico/.webp/.wasm`，保留路径穿越拦截。
2. **[pipeline/studio_server.py](../pipeline/studio_server.py) & [run_pipeline.py](../run_pipeline.py)**：
   - 启动监听后立即向 stdout 刷新输出单行 `HELLO_3DNEKO_READY {"url", "host", "port", "pid", "mcp_url"}`；
   - 新增 `--fallback-ephemeral-port`（优先 `8765`，占用则自动回退 `port=0`）；
   - 新增 `--parent-watchdog-stdin` 看门狗线程：父进程关闭 stdin 管道时调用 `manager.shutdown_all_jobs()`（遍历 `_terminate_process_tree` 清理活跃 Blender/CLI 子进程）并安全停服。

---

## 7. Tauri v2 桌面端核心设计与打包方案（Rust Shell & Packaging）

### 7.1 Tauri v2 窗口与最小权限配置

- `desktop/src-tauri/tauri.conf.json`：
  - 主窗口：`width: 1480`, `height: 920`, `minWidth: 1024`, `minHeight: 680`, `center: true`, **`backgroundColor: "#070611"`**（与开屏 Act 1 暗幕完全同色，彻底消除 Windows WebView2 冷启动白屏闪烁）。
  - 安装器：`targets: ["nsis"]`，`installMode: "currentUser"`（免管理员 UAC 弹窗安装），语言 `["SimpChinese", "English"]`，WebView2 策略 `downloadBootstrapper`。
- `capabilities/default.json`：仅开放 `core:default`、`dialog:allow-open`、`opener:allow-open-url`、`opener:allow-reveal-item-in-dir`、`clipboard-manager:allow-write-text`，禁止通配符 shell 权限。

### 7.2 Rust 后端进程生命周期管理（`backend.rs` / `tray.rs` / `settings.rs`）

1. **双模式路径解析（零硬编码）**：开发态复用本地 `.venv` Python + 仓库源码；发布态从 `app.path().resource_dir()` 启动 `resources/runtime/python/python.exe` + `resources/backend/run_pipeline.py`。
2. **用户可写工作区分离**：默认工作区位于 `app.path().app_local_data_dir()/workspace`，绝不向安装目录写入项目状态或渲染图。
3. **Windows Job Object + `CREATE_NO_WINDOW`**：使用 `windows-sys` 将 Python 子进程绑定到 `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE` Job Object，并隐藏黑框控制台；配合 Python 侧 stdin 看门狗，确保正常关闭、崩溃或任务管理器强杀后 **0 残留 `python.exe` / `blender.exe`**。
4. **单实例与系统托盘**：集成 `tauri-plugin-single-instance`（重复启动拉起现有窗口），托盘提供「显示窗口 / 复制 MCP 端点 / 打开工作区目录 / 安全退出」。
5. **启动失败降级诊断**：若 15s 内未收到就绪信号或 `/api/health` 失败，前端展示结构化诊断页（含 stderr 尾行、一键复制日志、重试按钮），杜绝黑屏/白屏死等。

### 7.3 Windows 随包 Embeddable Python 3.12 装配流水线

通过 `scripts/build_desktop/prepare_python_runtime.py` + `verify_desktop_bundle.py` 自动化装配：
1. 下载并校验 SHA-256 的官方 Python 3.12.x Windows Embeddable ZIP 解压至 `desktop/src-tauri/resources/runtime/python/`；
2. 修补 `python312._pth`（启用 `import site` 并加入 `..\..\backend`）；
3. 仅安装锁定版本的 `Pillow`、`requests`、`numpy` 并清理冗余缓存；
4. 白名单拷贝 `run_pipeline.py`、`pipeline/`、`gre/`、`templates/`、`skills/`、`knowledge/README.md`、`LICENSE` 及隔离脚本 `blender_scripts/`（含 `LICENSE-GPL-3.0-NOTICE.md`）、`gpl_workers/`；严格排除 `.git/`、`projects/`、`tests/`、`.env` 与大体积模型；
5. 运行合规审计脚本：断言无敏感词/盘符硬编码、无 `blender.exe` 或 `bpy` 混入、许可声明齐全。预计 NSIS 单安装包体积约 **35–42 MB**。

---

## 8. 分阶段施工路线图（Phased Construction Plan · P0–P6）

| 阶段 | 核心目标 | 主要交付与改动范围 | 验收命令 / 门禁 |
| :--- | :--- | :--- | :--- |
| **Phase 0** | 工具链、忽略规则与基线锁定 | 更新 `.gitignore`（豁免 Tauri icons、忽略构建产物）；确认 Rust（`rustup`）与 MSVC Build Tools 环境；锁定当前 `frontend/` 暗/亮双主题多分辨率基线截图 | `python -m unittest discover -s tests -p "test_*.py" -v` 全绿 |
| **Phase 1** | Python 后端桌面化最小增强 | `studio_http.py`（`/api/health`、严格 CORS、Token、`/api/blender/set-path`、`frontend_dist/` 优先加载）、`studio_server.py` & `run_pipeline.py`（Ready 协议行、`--fallback-ephemeral-port`、`--parent-watchdog-stdin`、`shutdown_all_jobs`）+ 补齐单测 | `python -m unittest tests/test_studio.py tests/test_pipeline_smoke.py -v` 全绿 |
| **Phase 2** | `studio-web/` 初始化 + 样式/传输层 + 5 幕开屏复刻 | Vite 6 + React 19 + TS + Zustand + Vitest；原样迁入 9 份 CSS 与离线字体；完成 `transport/`、`desktopBridge`、`i18n`、11 组动画 SVG 图标、5 幕开屏状态机与 Web Audio 引擎 | `typecheck` + `vitest` 全绿；开屏 5 幕时序、字体零外链、猫铃铛音效与 0.72s 快跳 1:1 验收 |
| **Phase 3** | Onboarding + Topbar + Agent Drawer + Left Rail 复刻 | `OnboardingGate`、`Topbar`、`AgentDrawer`、`ModelPicker` 与左栏 5 张功能卡完整迁移 | 跑通探针与握手门禁；暗/亮双主题截图对齐原版 |
| **Phase 4** | Center Stage（Node Graph + 3D 视口 + 视觉打点）+ Right Rail 复刻与全量像素验收 | 完整复刻节点画布（含 `graphMath.ts` 单测）、2D 三视图、Blender 实拍、3D Canvas 视口、共享打点与右栏 4 标签；执行 Playwright 视觉对比并验证 `frontend_dist/` 供 `studio --open` 离线运行 | Playwright 布局误差 `0px`、像素差异 `< 0.5%`；12 大模块 E2E 全通 |
| **Phase 5** | `desktop/` Tauri v2 壳 + Embeddable Python 打包 `.exe` | Rust 后端管理（Job Object + 托盘 + 单实例 + 原生对话框/拖拽）、打包与审计脚本、产出 Windows NSIS `.exe` | 无 Python/Node 干净 Windows 安装运行；Blender 探测/实拍/MCP 联调通过；正常关闭与任务管理器强杀残留进程 = `0` |
| **Phase 6** | CI/CD 集成、默认静态前端切换与文档同步 | `ci.yml` 增加 `frontend-check` 与 `rust-check`；新增 `desktop-release.yml` 自动出 Release `.exe`；扩展洁净扫描覆盖 `studio-web/` 与 `desktop/`；按验收结果切换默认托管并更新 `README.md` / `test_studio.py` | 离线 Python 3.10/3.12 CI + Frontend CI + Rust Check 全绿 |

---

## 9. 质量门禁与验收标准矩阵（QA Sign-Off）

| 门禁类别 | 验证方式 | 硬性通过标准 |
| :--- | :--- | :--- |
| **视觉与响应式布局** | Playwright 对照旧版基准截图（`1440×900` & `1024×768`，Dark & Light） | 布局边界误差 `0px`，像素 diff `< 0.5%` |
| **全量动效与音效** | 5 幕开屏、同步底页揭幕、快跳、11 组弹簧图标、面板/浮层入场、流动连线、3D 惯性阻尼、Web Audio 合成 | 8 大动效模块 100% 复现，支持 `prefers-reduced-motion`，外链请求 = `0` |
| **节点画布性能** | 高频拖拽、缩放、双向连线、SSE 并发推送实测 | 60fps 无卡顿、拖拽不被 SSE 中断、刷新布局 100% 恢复 |
| **后端与 MCP 兼容** | 全套 `unittest` 回归（29 条路由 + 17 个 MCP 工具 + Dispatch Hold + 熔断器） | 100% PASS（Python 3.10 & 3.12） |
| **安全与许可隔离** | 恶意 Origin 拒绝、错误 Token 401、AST 扫描无 `bpy` 泄漏、资源审计无私有路径/无 Blender 打包 | 0 告警、0 违规 |
| **桌面进程生命周期** | 干净 Windows 环境安装、单实例、正常退出与任务管理器强杀测试 | 退出后残留 `python.exe` / `blender.exe` 数量 = `0` |

---

## 10. Phase 2+ 演进预留（不破坏当前保真的扩展插槽）

1. **真实 `.glb` 3D 视口**：在 `Viewport3DCanvas.tsx` 预留的 `rendererMode` 插槽上按需接入离线 `Three.js` + `@react-three/fiber`，支持真实模型加载、四边面线框、MatCap/法线检查与 3D 表面射线拾取打点。
2. **macOS / Linux 跨平台扩展**：`backend.rs` 预留 `#[cfg(unix)]` 进程组守护，后续可平滑扩展 `.dmg` / `.AppImage` 构建矩阵（Linux 需独立验证 WebKitGTK 的 WebGL 表现）。
3. **可选自动更新**：待具备代码签名体系后再按需启用 `tauri-plugin-updater`。

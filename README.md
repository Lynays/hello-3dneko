# Hello 3DNeko Studio (`Lynays/hello-3dneko` · v0.4.0)

[English](README_EN.md) | **中文**

Hello 3DNeko Studio 把 WebGL2 模型检查、图钉返工和 Agent 任务交接放在同一个工作台里。Windows 版内置 Python 3.12，体验记忆功能和对比示例模型无需安装 Blender 或配置 API 密钥。

**[Windows x64 安装包 · v0.4.0](https://github.com/Lynays/hello-3dneko/releases/tag/v0.4.0)** · [记忆与 MCP 使用说明](neko_sandbox/README.md) · [CLI 命令参考](docs/CLI_REFERENCE.md)

本发行版基于 [GuanXuanCS](https://github.com/caishi490-pixel) 的开源项目 [Hello 3DNeko](https://github.com/caishi490-pixel/hello-3dneko)，由 [Lynays](https://github.com/Lynays) 维护 React 工作台和 Tauri 桌面端。署名详见 [NOTICE](NOTICE)。

## v0.4.0 工作区记忆

在右栏选择 **记忆 → 启用工作区记忆**。每个工作区默认关闭记忆。你可以在「工艺」保存制作参数，从工单整理「返工」记录，在「审美」保存造型偏好，在「工作台」记录审稿习惯。

1. 展开「范围」选择部件和风格。可以直接保存记录，也可以在「待采纳」审阅 Agent 建议。建议需经你确认保存才生效。
2. 派单前查看「任务包」。当前范围内生效的记录会随任务包交给所选 Agent，包括云端 Agent。撤回会保留历史，已经发出的副本无法收回。
3. 在「续接」保存目标、当前进度和下一步。分支共享最新记忆，恢复进度时模型保持原样，工具不会自动重跑。

| 入口 | 本地数据 | MCP 工具 |
| --- | --- | --- |
| 桌面版或 Web Studio | 工作区内的 `.neko-memory/` | 23 个，含 4 个记忆工具 |
| 从源码启动的独立沙盒 | 默认使用 `sandbox-data/` | 7 个，关闭 Blender 和外部生成 |

想先试用沙盒，可以在安装 Python 依赖后运行 `python -m neko_sandbox.server --open`，Windows 也可双击 `Start.cmd`。依次点击 **工艺 → 填入试做参数 → 保存记忆 → 试做发束**，切换新节点与 S1 对照分叉位置。试做只生成示例发束，导入的 GLB 保持原样。两种入口的记忆都与 Knowledge 自动策略账本独立。

![独立沙盒中的示例刘海，右侧工艺记录将分叉起点设为 78%](assets/showcase/v04/studio-memory.png)

### 工作台功能

1. **🖥️ React 19 + Tauri v2 原生桌面端（Windows x64 一键安装，内置 Python 3.12 零配置运行）**
2. **🔌 Studio MCP Server 双向接入（23 个 JSON-RPC 2.0 工具 + Stdio 桥接，直连 Antigravity / Claude Code / Codex / Cursor）**
3. **😊 数据驱动面部表情系统（`face-expressions`：8×8 表情图集 + 19 模型 $C^2$ 眼睑先验 + UV 缝虚拟焊合 + 立体睫毛自适应压平）**

---

## 桌面端、MCP 与面部表情

### 1. 原生桌面端：Hello 3DNeko Studio Desktop（React 19 + Tauri v2）

彻底摆脱手动配 Python 环境与终端启停，直接下载单文件安装器开箱即用：

- **一键下载安装**：前往 **[Releases](https://github.com/Lynays/hello-3dneko/releases/tag/v0.4.0)** 按已发布版本下载安装包，v0.4.0 对应 `Hello.3DNeko.Studio_0.4.0_x64-setup.exe`，双击安装，打开后在设置中指向本机已安装的 **Blender 4.x / 5.x** 即可。
- **零 CDN 离线运行 + 内置独立运行时**：
  - 前端基于 **React 19 + Vite 6 + Zustand** 重构为离线静态包（`studio-web/` → `frontend_dist/`），内置五幕电影级 `Hello Neko` 开屏动画、离线 SIL OFL 字体与自定义猫铃铛音效，零外部 CDN 依赖；
  - 内置独立的 **Embeddable Python 3.12** 运行时（预装 `pillow`、`requests`、`numpy`、`scipy`、`opencv-python-headless`），完整覆盖 Studio、GRE 与面部表情系统；
  - **严守双许可隔离**：安装包绝不捆绑 `blender.exe`，通过受控无头子进程隔离调用本机 Blender。
- **工程级桌面守护**：内置每次启动随机生成的会话令牌鉴权（`X-Studio-Token`）、严格 CORS 白名单、端口占用自动回退、Windows Job Object + `stdin` EOF 看门狗防孤儿进程，以及启动失败诊断浮层（一键复制日志与重试）。

---

### 2. MCP 连接与多 Agent 协同（Studio MCP Server · 23 个工具）

让任意支持 MCP（Model Context Protocol）的 AI Agent（**Antigravity、Claude Code、OpenAI Codex、Cursor** 等）直接接入运行中的 Hello 3DNeko Studio，实现 **“人在画布点选标问题 → Agent 自动读 Skill 修模 → 自动实拍验收回传”** 的双向闭环：

- **双通道零依赖接入**：
  - **HTTP JSON-RPC 2.0 端点**：Studio 启动后原生暴露 `POST http://127.0.0.1:8765/mcp`；
  - **纯标准库 Stdio 桥接**（零第三方依赖）：
    ```shell
    python run_pipeline.py studio-mcp --studio-url http://127.0.0.1:8765
    ```
- **MCP 客户端配置示例**（添加到 Claude Code / Cursor / Antigravity 的 MCP 配置中）：
  ```json
  {
    "mcpServers": {
      "hello-3dneko-studio": {
        "command": "python",
        "args": ["run_pipeline.py", "studio-mcp", "--studio-url", "http://127.0.0.1:8765"],
        "cwd": "<你的 hello-3dneko 仓库路径>"
      }
    }
  }
  ```
- **内置 23 个 MCP JSON-RPC 2.0 工具一览**：

| 分类 | 工具列表 | 核心用途 |
| :--- | :--- | :--- |
| **工作区记忆** | `neko_context`、`neko_recall`、`neko_propose`、`neko_task_pack` | 查看上下文、按层查询、提交建议供人工审核、生成最新任务包 |
| **工作台状态与资产** | `studio_get_state`、`studio_switch_asset`、`studio_submit_candidate`、`studio_add_log` | 读取管线阶段/指标、切换模型资产、提交候选结果并向界面推送实时日志 |
| **视觉工单与派发闭环** | `studio_list_tickets`、`studio_create_ticket`、`studio_update_ticket`、`studio_pull_dispatch` | 在 3D 视口钉选缺陷坐标，拉取待修工单并自动流转状态 |
| **无头 Blender 自动化** | `studio_trigger_blender_preview`、`studio_run_triage`、`studio_start_retopo`、`studio_get_job_status`、`studio_cancel_job` | 异步触发无头 Blender 多视角实拍、逐件体检与闭环重拓扑，支持进度轮询与即时取消 |
| **生成、Skill 与知识库** | `studio_register_turnaround`、`studio_start_3d_generation`、`studio_list_skill_nodes`、`studio_read_skill_node`、`studio_search_glossary`、`studio_list_mcp_activity` | 注册 2D 三视图、调用本机 BYOK 3D 建模、读取 Skill 修复指南、检索 125 项术语与实时观测 MCP 活动（支持 Dispatch Hold 暂停与熔断） |

---

### 3. 数据驱动面部表情系统（`face-expressions`）

专为风格化 / AI 生成 3D 角色头部打造（**即使面对 90 万+ 顶点、未重拓扑、带 UV 撕裂与立体 3D 睫毛的原始高模也能直接装配**），输出 12 个基础相对形态键（`BlinkL/R`、`BrowInL/R`、`BrowUpL/R`、`SmileL/R`、`Frown`、`Open`、`Round`、`Wide`）及按需自动生成的立体睫毛早期压平键（`LashFlattenL/R`）：

- **三维眼睑形变与防崩坏机制**：
  - **中性薄板基准面 + 19 模型 $C^2$ 五次光滑穹顶先验**：现场测量角色眉骨脊、颧骨脊、外眼角法线拐点与 ±29° 侧颜剪影边界，确保闭眼形变严格收在眼窝内，眉骨/脸颊/太阳穴/侧颜轮廓位移压至 `0.00%`；五次光滑包络彻底消除眼眶边 V 形凹槽。
  - **立体 3D 睫毛自适应探测与早期压平**：通过高通残差自动区分立体睫毛与平面绘色睫毛，仅在存在立体睫毛时生成 `LashFlattenL/R` 非线性早期压平驱动，半闭眼阶段绝无睫毛悬空穿帮。
  - **UV 接缝虚拟焊合 & 保护区分级**：在 3D 空间自动配对 UV 岛拆点边界边，跨缝统一平滑并写回完全一致的位移（原拓扑与 UV 零改动，配对缝增裂 `0.0`）；保护区支持区分 `paint_only`（平面泪痣/雀斑只保贴图原色、皮肤照常形变，杜绝泪痣方坑）与 `freeze`（刘海/眼镜按对象独立冻结）。
- **二维 8×8 表情图集与肤色连续性**：
  - 每个表情通道输出 **8×8 = 64 格 RGBA 精灵图集**（第 0 格全透明，保证中性态像素误差 `MAE = 0.0`）与对应的 **Non-Color 灰度眼睑遮挡图**（`LidL/R`，闭眼时自动把眼球高光/反射切回皮肤材质属性）；
  - 通过 **外圈 1–4 px 原肤色锚定 + 多尺度拉普拉斯调和扩散 + 上睑暖色单向传递**，消除闭眼后上眼皮漂白色差；支持外链未打包纹理变更自动刷新缓存、无 OpenImageDenoise 的 Blender 自动降级渲染，以及 `patch-eyes` 单眼画稿增量热替换。
- **四步标准 CLI**（完整规范见 [面部表情制作与验收 SOP](skills/hello-3dneko-pipeline/references/face-expressions-sop.md)）：
  ```shell
  python -m pip install -e ".[face]"
  python run_pipeline.py face-expressions prepare --input "<character.glb>" --work projects/face_demo
  python run_pipeline.py face-expressions study sheet --prepared projects/face_demo/prepare_<id> --out projects/face_demo/draw01
  python run_pipeline.py face-expressions build --input "<character.glb>" --work projects/face_demo --landmarks projects/face_demo/draw01/face_landmarks.json
  ```

#### 面部表情系统实测效果展示

##### 案例一：完整二次元角色多表情实测（独立眨眼、眉嘴联动、泪痣 `paint_only` 保护与刘海避让）

| 张口惊讶（Open / O） | 单眼闭合 + 微笑（Wink + Smile） | 皱眉惊讶（BrowIn + Open） |
| :---: | :---: | :---: |
| ![Face Open](assets/showcase/20_Face_Expr_01_Open.jpg) | ![Face Wink Smile](assets/showcase/21_Face_Expr_02_Wink_Smile.jpg) | ![Face BrowIn Open](assets/showcase/22_Face_Expr_03_BrowIn_Open.jpg) |

| 双眼半闭 + 微笑（Half-Blink + Smile） | 非对称眯眼 + 微笑（Asymmetric Squint） | 双眼全闭 + 微笑（Full Closed + Smile） |
| :---: | :---: | :---: |
| ![Face Half Smile](assets/showcase/23_Face_Expr_04_Half_Smile.jpg) | ![Face Asymmetric Smile](assets/showcase/24_Face_Expr_05_Asym_Smile.jpg) | ![Face Closed Smile](assets/showcase/25_Face_Expr_06_Closed_Smile.jpg) |

##### 案例二：未重拓扑高模（989,433 顶点 · 立体 3D 睫毛）全姿态与 ±29° 斜侧三联验收

> 测试头模为 Tripo 直接生成的未重拓扑高模，含立体 3D 睫毛与 `19,594` 对 UV 接缝拆点。实测眉骨/太阳穴/脸颊与 ±29° 侧颜剪影漂移均降至 `0.00% W`，配对 UV 缝裂隙增量严格为 `0.0`，立体睫毛残高由 `33.34% W` 压至 `0.29% W`。

**13 姿态正面与斜侧总览（中性 / 半闭 / 全闭 / 左右独立 Wink / 微笑 / A-O-E 口型及斜侧视角）：**

![Head 13 Pose Review](assets/showcase/26_Face_Expr_07_Tripo989k_13Poses.jpg)

**±29° 斜侧闭眼三联质检图（左：无光照底色 Unlit Albedo ｜ 中：侧光灰模 Side-lit Clay ｜ 右：最终材质 Final Material）：**

![Head Oblique Triplet](assets/showcase/27_Face_Expr_08_Tripo989k_Oblique_Triplet.jpg)

##### 案例三：重度刘海遮挡角色 12 格全表情预览（`Nai · 表情预览`）

![Nai 12 Expression Grid](assets/showcase/28_Face_Expr_09_Nai_12Grid.jpg)

> [!NOTE]
> **关于上图眼睑局部瑕疵的诚实说明**：该测试角色的**原始模型网格在眼部本身存在 UV 撕裂与未焊合空隙（孔洞）**，并非规则闭合拓扑，因此在全闭眼及斜侧闭眼特写中眼皮局部会出现轻微接缝/折痕瑕疵；对正常闭合或可配对 UV 缝的网格（见案例一、案例二）则无此问题。

---

## 核心 3D 自动化管线功能总览（保留上游完整能力）

> **零成本离线声明**：除可选的商业 AI 生图 / 3D 建模接口（100% BYOK 本机自配 Key，仅保存在工作区 `.studio_secrets.json`、绝不上传）外，**全套核心 3D 闭环能力（重拓扑、UV 烘焙、服装绑骨、头发重建、硬表面 GRE、视觉外科删面、面部表情、Studio 桌面端与 MCP）均 100% 免费离线运行**，仅需本地 Python + Blender。

| 模块 / 能力 | 入口命令 / 方式 | 能力说明与验证状态 |
| :--- | :--- | :--- |
| **🖥️ React 19 + Tauri v2 桌面端与 Web Studio** | 安装包 `.exe` / `python run_pipeline.py studio --open` | **Windows x64 桌面版** · 节点流画布（`N1`–`N6`）、Skill 驱动修复节点、5 大 BYOK AI 3D 厂商密钥库、2D 三视图工坊、自定义阶段管理、125 项术语知识库（快捷键 `K`）、中英双语与深浅双主题 |
| **🔌 Studio MCP Server** | `python run_pipeline.py studio-mcp` / `/mcp` | **已实机验证** · 23 个 JSON-RPC 2.0 工具，纯标准库 Stdio 桥接，打通视觉工单、异步任务调度、Skill 阅读与实时监控 |
| **😊 数据驱动面部表情系统** | `python run_pipeline.py face-expressions` | **已实机验证** · `prepare -> study -> build -> patch-eyes`；64 格 RGBA 图集与灰度遮挡、19 模型 $C^2$ 眼睑先验、虚拟焊合与外链依赖缓存校验 |
| **🔍 逐件全息体检与熔断守护** | `init` / `status` / `triage` / `inspect-uv` | **已实机验证** · 逐件拓扑/UV 体征体检、`available_backends` 实时探测与 `guards.py` 付费 API 熔断保护 |
| **🧱 闭环四边面重拓扑** | `python run_pipeline.py retopo` | **已实机验证** · 多件配额分摊、短路径沙盒、预焊接交换契约、逐壳覆盖/分离间隙射线门禁；可选对接 MIT `AutoRemesher` 与 GPL 隔离 `PyMeshLab` Worker |
| **🎨 自主 UV 展开、烘焙与 GLB 修复** | `uv-bake` / `pack-glb` / `pack-spring-bone` | **已实机验证** · Smart/Hybrid/Conformal 切缝、多件共享图集按通道 PBR/AO 烘焙、`--repair-uv-exchange` 保贴图零重叠修补、零切线修复与 VRMC 1.0 弹簧骨注入/只读审计 |
| **✨ 多视角高清贴图安全反投** | `python -B run_pipeline.py uv-hd-retex` | **已实机验证** · 保留原 99.9% 四边面低模，固定机位柔光采图 → 透明重绘 → 遮挡安全反投 + 16 px 扩边 4K 烘焙 |
| **💇 二次元 3D 头发工艺与发束重构** | `hair-craft` / `hair-rebuild` | **已实机验证** · 6 维头发质检、竖条 UV、三层 8 点弯月拱形发片四边面重构与 Smooth Cage 蛋壳法线转移 |
| **📐 确定性硬表面几何精修（`gre` P0–P5）** | `python -m gre.pipeline` | **已实机验证** · 面积加权 SVD 平面精修、多平面平行/垂直/间距联合求解（偏差 ≤ 0.005°）、特征保护去噪、9 项独立门禁与 SHA-256 快照回滚（详见 [gre/README.md](gre/README.md)） |
| **👗 服装拟合、谐波权重与穿透审计** | `cloth-rig` / `cloth-audit` | **已实机验证** · 拉普拉斯谐波权重场 + Lipschitz 梯度松弛 + 5 点跨膜弦细分 + 多层 BVH 穿模量化审计 |
| **✂️ 视觉点选删面与外科修模工作台** | `visual-cull` / `surgeon` | **已实机验证** · 10×10 Face-ID 射线选面、`bisect_plane` 笔直外科直切、三联图红警内壁/暗底线框与快照 `undo` |
| **🥋 双科 Agent 练手场与自动阅卷** | `python run_pipeline.py dojo` | **双科 100/100 通关验证** · `--exam surgery`（外科删面）+ `--exam retopo_500k`（高模四边面重拓扑），纯程序化零版权依赖 |
| **📚 跨任务经验回读与实验账本** | `knowledge_recall.py` / `experiments` | **读写闭环验证** · 启动时回读 `learned_recipes.jsonl` 与 `failure_lessons.jsonl` 动态重排策略先验 |

---

## 原有管线闭环成果展示（上游原创设计实测）

### 1. 2D 三视图 / 刀版拆分与 3D 分件及动作验收

| 2D `40°` A-Pose 三视图 | 2D 服饰模块化刀版拆分 | 3D BANG 部件拆分 |
| :---: | :---: | :---: |
| ![2D Turnaround](assets/showcase/01_2D_Character_Turnaround_Apose.png) | ![2D Breakdown](assets/showcase/02_2D_Outfit_Breakdown_Sheet.png) | ![3D BANG](assets/showcase/03_3D_BANG_Exploded_Parts.png) |

| 3D 高精分件检查 | 全角色四视角与特写验收 | 多姿态动作验收 |
| :---: | :---: | :---: |
| ![3D HighPoly Parts](assets/showcase/04_3D_Parts_HighPoly_QC.png) | ![3D Four View](assets/showcase/05_3D_Character_Four_View_QC.png) | ![3D Action Poses](assets/showcase/06_3D_Character_Action_Pose_QC.png) |

### 2. 高难配饰与多层百褶裙闭环重拓扑（约 500k 面 → 15k–17k 四边面）

| 束腰 · 烘焙正面 | 束腰 · 四边面线框（正面） | 束腰 · 四边面线框（3/4 视角） | 束腰 · UV 排布图 |
| :---: | :---: | :---: | :---: |
| ![Corset Shaded](assets/showcase/07_Corset_Retopo_UV_Shaded_Front.png) | ![Corset Wire Front](assets/showcase/09_Corset_Quad_Wireframe_Front.png) | ![Corset Wire 3/4](assets/showcase/10_Corset_Quad_Wireframe_34.png) | ![Corset UV](assets/showcase/11_Corset_UV_Layout.png) |

| 多层交领内裙 · 烘焙正面 | 多层交领内裙 · 四边面线框（正面） | 多层交领内裙 · 四边面线框（3/4 视角） | 多层交领内裙 · UV 排布图 |
| :---: | :---: | :---: | :---: |
| ![Dress Shaded](assets/showcase/12_Dress_Pleated_Retopo_UV_Shaded_Front.png) | ![Dress Wire Front](assets/showcase/14_Dress_Pleated_Quad_Wireframe_Front.png) | ![Dress Wire 3/4](assets/showcase/15_Dress_Pleated_Quad_Wireframe_34.png) | ![Dress UV](assets/showcase/16_Dress_Pleated_UV_Layout.png) |

### 3. 多视角高清贴图安全反投（`uv-hd-retex`）与硬表面精修（`gre` P0–P3）

![Corset UV HD Retexture Before After](assets/showcase/17_Corset_UV_HD_Retexture_Before_After.png)

![GRE P1 P2 Table Plane Repair Showcase](assets/showcase/18_GRE_P1_P2_Table_Plane_Repair_Showcase.png)

![GRE P3 Cabinet MultiPlane Relations Showcase](assets/showcase/19_GRE_P3_Cabinet_MultiPlane_Relations_Showcase.png)

---

## 快速开始

### 方式一：直接使用 Windows 桌面安装包（推荐）

1. 前往 **[Release 页面](https://github.com/Lynays/hello-3dneko/releases/tag/v0.4.0)** 按已发布版本下载安装包，v0.4.0 对应 `Hello.3DNeko.Studio_0.4.0_x64-setup.exe` 并安装；
2. 启动 Studio，在右栏选择「记忆」即可开始。
3. 需要运行 Blender 工作流时，安装 Blender 4.x 或 5.x 并在设置页选择 `blender.exe`。

### 方式二：Python CLI / Web 工作台（源码运行）

记忆功能需要 Python 3.10+ 和 SQLite 3.37+。使用依赖 Blender 的工作流时另装 Blender 4.x 或 5.x。在仓库根目录执行以下命令。

```shell
# 基础底座（Studio / 重拓扑 / UV 烘焙 / 服装 / 头发 / GRE）
python -m pip install -e ".[gre]"

# 如需使用面部表情系统（安装 scipy + opencv-python-headless）
python -m pip install -e ".[gre,face]"

# 启动本地 Web Studio（默认离线托管预编译 React 19 静态包 frontend_dist/）
python run_pipeline.py studio --open
```

### 方式三：从源码重构建 Windows 桌面端 `.exe`

需安装 **Node.js 22+** 与 **Rust (`stable`)**，在仓库根目录执行：

```shell
# 1. 校验并构建 React 19 前端 -> frontend_dist/
cd studio-web && npm ci && npm run typecheck && npm run test && npm run build:frontend-dist && cd ..

# 2. 组装内置 Embeddable Python 3.12（含 scipy / opencv-python-headless）并执行合规与隔离烟测
python scripts/build_desktop/prepare_python_runtime.py
python scripts/build_desktop/verify_desktop_bundle.py

# 3. 运行 Rust 单元测试并构建 Windows NSIS 安装包
cd desktop/src-tauri && cargo check && cargo test && cd ..
npm ci && npm run build
```

更多环境路径设置、Blender 探测、全部 CLI 子命令及离线单元测试详见 [docs/CLI_REFERENCE.md](docs/CLI_REFERENCE.md)；让 AI Agent 接手操作前请先引导其阅读 [AGENTS.md](AGENTS.md) 与 [管线 Skill](skills/hello-3dneko-pipeline/SKILL.md)。

---

## 许可边界、上游署名与致谢

本项目严格遵循 **Apache-2.0（主控层） + GPL-3.0-or-later（Blender / PyMeshLab 独立子进程层）** 双许可跨进程解耦架构：

- **Apache License 2.0**：`run_pipeline.py`、`pipeline/`（含 `pipeline/face_expressions/`）、`studio-web/`、`frontend_dist/`、`frontend/`、`desktop/`、`scripts/build_desktop/`、`gre/` 纯数学核、`workflows/`、`templates/`、`tests/`（详见 [`LICENSE`](LICENSE) 与 [`NOTICE`](NOTICE)；内置字体 `orbitron-600.woff2` 遵循 SIL OFL 1.1）。主进程与桌面打包脚本严禁导入 `bpy` / `bmesh` / `mathutils` / `pymeshlab` / `curiomesh`，且安装包严禁捆绑 `blender.exe`。
- **GNU GPL-3.0-or-later**：`blender_scripts/`（含 `blender_scripts/face_expressions/`）、`gpl_workers/`、`gre/blender_io.py`、`gre/pipeline_worker.py`、`gre/*_cli.py`（详见 [blender_scripts/LICENSE-GPL-3.0-NOTICE.md](blender_scripts/LICENSE-GPL-3.0-NOTICE.md)），仅由主进程通过独立无头子进程隔离调用。
- **上游原作者与社区致谢（依据 Apache-2.0 第 4(d) 条保留 [`NOTICE`](NOTICE) 署名）**：
  - **原创作者 / Upstream Creator**：**GuanXuanCS** ([`@caishi490-pixel`](https://github.com/caishi490-pixel)) — 原创 [hello-3dneko](https://github.com/caishi490-pixel/hello-3dneko) 仓库与核心 3D 自动化闭环引擎（官网：[helloneko.cn](https://helloneko.cn)）
  - **本 Fork 扩展维护**：**[`@Lynays`](https://github.com/Lynays)** — Studio MCP 工具集与工单闭环、React 19 + Tauri v2 桌面端、五幕电影级开屏与数据驱动面部表情系统（`face-expressions`）
  - **上游社区贡献者**：`@Cyrene-zhi`、`@stoneforcolor-netizen`、`@sanda-tt` 及所有参与测试与审阅的开源伙伴

# ⚙️ 功能总览 · 参考环境 · 多 Agent 栈与 BYOK 说明

<p align="center">
  <b>📑 文档分页导航：</b>
  <a href="../README.md">🏠 首页总览</a> ｜
  <a href="SHOWCASE_V03.md">🎨 v0.3.0 最新成品画廊</a> ｜
  <a href="ROADMAP_V03.md">🗺️ 两条开源路线与 Studio 新特性</a> ｜
  <b>⚙️ 功能总览 · 环境 · BYOK（当前）</b> ｜
  <a href="ARCHIVE_LEGACY.md">📜 v0.1–v0.2 历史成果归档</a> ｜
  <a href="CLI_REFERENCE.md">⌨️ CLI 手册</a>
</p>

---

## 一、零成本离线说明（防扫兴必读）

1. **全套核心 3D 闭环能力 100% 免费离线运行**：`studio`、`retopo`（闭环重拓扑）、`uv-bake`（自主 UV 与烘焙）、`uv-hd-retex`（多视角高清反投）、`cloth-rig`（服装拟合与绑骨）、`hair-rebuild`（发束重建）、`gre`（硬表面精修）、`face-expressions`（面部表情）、`visual-cull` / `surgeon`（视觉外科修模）以及 `dojo`（双科 Agent 练手场）**全部仅需本地 Python + Blender，不花一分钱、不需要任何 API Key**。
2. **确定性闭环 + 外部多模态 Agent 分工**：仓内闭环脚本采用确定性几何检测 + 跨任务历史经验回读（`knowledge_recall.py`）驱动策略排序与失败回滚，本地运行零隐式 LLM 费用；视觉看图审阅与 ImageGen 刀图生成由外部多模态 Agent 负责。
3. **付费 3D API / Codex CLI 均非必需**：商业 3D 生成（如 Hyper3D Rodin / Tripo / Meshy / 混元 3D）与外部生图均为可选 BYOK / 官方 MCP 扩展；不想花钱可完全跳过，直接使用本地 `.glb`/`.blend` 或仓内练手考题即可。

---

## 二、开源功能范围与实测状态

| 模块 / 能力 | CLI 命令 / 入口 | 当前开源与验证状态 |
| :--- | :--- | :--- |
| **Hello 3DNeko Studio v0.3.0 节点化工作台与 10 视图实拍** | `studio` / `studio-mcp` | **已开源 · 已实机验证**（纯 CSS + 原生 WebGL2 零构建零 CDN；曜石玻璃导引页；**纯净空白画布 + 「老式小面包 · 高斯泼溅」5 节点预设 + 「Agent 平地起模」7 节点预设**；**10 视图无头 Blender 实拍与 PNG/ZIP 导出**；全预设常驻 BYOK + 官方 MCP 3D 建模控制台；默认开启 UV 高清反投 & ImageGen 刀图策略；星尘粒子推理滑块与 `GPT-6.3 Astra` 专属 `∞ 无限思考`；实时模型思考流、10 大 Skill 修复节点、125 项术语库与 19 个 MCP 工具） |
| **Studio Skill 驱动修复能力节点库（10 大节点）** | 画布 `+ 能力节点 (Skill)` / `/api/skills` | **已开源 · 已实机验证**（`S-TRI` 资产分诊、`S-RET` 闭环重拓扑、`S-CUL` 视觉外科切除、`S-UVB` UV 烘焙重叠清零、**`S-DIE` ImageGen UV 展开图/刀版图（默认开启）**、**`S-RTX` UV 高清重绘反投（默认开启）**、`S-HAR` 二次元头发重建、`S-CLT` 服装绑定与多层审计、`S-GRE` 硬表面精修、`S-VRM` SpringBone 物理骨 & GLB 审计） |
| **项目初始化、密钥熔断守护、逐件体检与 UV 审计** | `init` / `status` / `triage` / `inspect-uv` | **已开源 · 已实机验证**（含 `guards.py` 熔断锁、`asset_triage.py` 逐件体征与 `available_backends` 实时探测） |
| **闭环重拓扑、多件配额分摊与防丢壳/间隙门禁** | `python run_pipeline.py retopo` | **已开源 · 已实机验证**（短路径沙盒 + 预焊接交换契约 + 小件保形兜底 + `gap_coverage_validator.py` 逐壳覆盖/间隙门禁；可选 MIT `AutoRemesher` 与 GPL 隔离 `PyMeshLab` Worker） |
| **自主 UV 展开、交换图集修补、烘焙与 GLB 零切线修补** | `uv-bake` / `pack-glb` | **已开源 · 已实机验证**（Smart/Hybrid/Conformal/xatlas 切缝、多件共享图集按通道烘焙、`--repair-uv-exchange` 保贴图零重叠修补、四项法线诊断、`OPTIX->CUDA->HIP->ONEAPI->CPU` 自动回退） |
| **多视角高清贴图安全反投（默认开启）** | `python -B run_pipeline.py uv-hd-retex` | **已开源 · 已实机验证**（支持 `--region-profile` 区域权重模板 + ImageGen 正交刀版图直投 + 固定机位遮挡安全反投 + 16–24px 扩边 4K 烘焙） |
| **二次元 3D 头发工艺与发束四边面重构** | `hair-craft` / `hair-rebuild` | **已开源 · 已实机验证**（6 维头发质检、竖条 UV、三层 8 点弯月拱形发片重构、Smooth Cage 蛋壳法线转移与双天使光环贴图） |
| **确定性几何精修、特征保护去噪与批跑审核（`gre` P0–P5）** | `gre/cli.py` / `qa_cli.py` / `p3_cli.py` / `p4_cli.py` / `gre.pipeline` | **已开源 · 已实机验证**（P1/P2 平面精修与九项硬门禁回滚、P3 多平面联合求解偏差 `<= 0.005°` 且零漂移、P4 特征保护双边去噪、P5 批跑审核流） |
| **服装拟合、谐波权重求解、极限压测与多层穿透审计** | `cloth-rig` / `cloth-audit` | **已开源 · 已实机验证**（拉普拉斯谐波场 + Lipschitz 梯度松弛 + 5 点跨膜弦细分 + `cloth-audit` 多层 BVH 穿模量化审计） |
| **数据驱动面部表情系统（眨眼/眉嘴/A-O-E）** | `python run_pipeline.py face-expressions` | **已开源 · 已实机验证**（`prepare -> study -> build -> patch-eyes`；8×8=64 格眼睑遮挡图集 + 19 模型 C2 穹顶先验 + 12 形态键与自动验收） |
| **视觉点选删面、外科直切与状态化修模工作台** | `visual-cull` / `surgeon` | **已开源 · 已实机验证**（10×10 Face-ID 射线 + `bisect_plane` 笔直外科直切 + 三联图白模红警内壁/暗底线框 + 快照 `undo`） |
| **GLB 弹簧骨注入与检查** | `pack-spring-bone` | **已开源**（注入或只读检查 `VRMC_springBone 1.0` 链条与碰撞体；纯 Python，无需 Blender） |
| **双科 Agent 练手场与自动阅卷器** | `python run_pipeline.py dojo` | **已开源 · 双科 `100/100` 通关验证**（`--exam surgery` 外科删面 + `--exam retopo_500k` 高模四边面重拓扑，0 版权依赖） |
| **跨任务经验回读与 7 项实验账本** | `knowledge_recall.py` / `experiments` | **已开源 · 读写闭环验证**（回读 `learned_recipes.jsonl` 与 `failure_lessons.jsonl` 动态重排策略先验） |
| **Stage 0~5 端到端角色编排骨架** | `python run_pipeline.py run --dry-run` | **已开源 · Dry-Run 离线烟测通过**（各核心 3D 子闭环已真机跑通；串联付费外部 CLI 需用户按 BYOK 自配） |

---

## 三、已验证本地参考环境配置（作者实机清单）

| 类别 | 组件 / 型号 | 实测版本 | 说明 |
| :--- | :--- | :--- | :--- |
| **系统与显卡** | Windows 11 + `NVIDIA GeForce RTX 5070 Ti` | `10.0.26200` | Cycles 自动优先使用 `OPTIX` GPU；无独显环境自动降级为 `CPU` |
| **3D 引擎** | **Blender**（官方原生版） | `5.1.1` | 仅依赖原生 `bpy` / `bmesh` / `mathutils` / Cycles，**无需任何外部插件** |
| **宿主 Python** | **Python**（主控 CLI 与编排层） | `3.14.7`（兼容 `>= 3.10`） | 极简依赖：`Pillow`、`requests`（`pip install -e .` 即可） |
| **可选外部 CLI** | Node.js / Codex CLI / Hyper3D CLI / ComfyUI | 按需自选 | **均非必需**；核心 3D 闭环与 Studio 工作台纯 Python + Blender 即可离线运行 |

### 可选 Rust 热循环加速库编译
可选的 UV 重叠裁剪和服装谐波加速库位于 Blender worker 内。Windows 在仓库根目录执行：

```powershell
New-Item -ItemType Directory -Force blender_scripts/build | Out-Null
rustc --crate-type cdylib -O blender_scripts/hotloop_kernels.rs -o blender_scripts/build/hotloop_kernels.dll
```

Linux / macOS 分别输出为 `blender_scripts/build/libhotloop_kernels.so` 和 `blender_scripts/build/libhotloop_kernels.dylib`（缺少该库时自动回退内置 NumPy/Python 实现）。

---

## 四、作者的多 Agent 协同与 MCP 工具栈（可选外挂）

主仓库代码与以下外挂**完全解耦、零强依赖**，社区用户可按需挑选同生态工具组装：

| 角色 / 工具 | 实际使用的软件 / MCP | 在工作流中的作用 |
| :--- | :--- | :--- |
| **主控多模态 Agent** | **Google Antigravity**（配 `browser` / `research` 子代理） | 架构规划、手写 Blender 几何算法、**直接看图验收渲染图与线框图**、发现瑕疵并闭环返修 |
| **并行协同 Agent** | **OpenAI Codex CLI** (`codex-cli`) | 并行开发子模块、内置 `image_gen` 生成正交 UV 刀版图、独立测试与审查 |
| **跨 Agent 协同桥** | 本地 Bridge MCP（`codex-bridge` 等） | 受控任务委派与结果回传（内置零自动重试与熔断规则） |
| **长期记忆 / 上下文检索** | Basic Memory MCP / Context-Mode MCP | 跨会话沉淀踩坑经验；*注：公开仓自带轻量化 JSONL 账本，零 AGPL 绑定* |
| **领域规范 Skill** | 仓内内置 [hello-3dneko-pipeline Skill](../skills/hello-3dneko-pipeline/SKILL.md) | 沉淀 6 维重拓扑、ImageGen UV 刀版图、默认 UV 高清反投与 Studio 直播规范 |

---

## 五、BYOK（用户自配 Key）与本机密钥库说明

Hello 3DNeko 严格采用 **100% BYOK（Bring Your Own Key）** 与 **厂商官方 3D MCP** 双模式：本仓不托管也不转售任何付费账号，`guards.py` 会持久化任务号并在连续失败时自动熔断以保护用户余额。

- **Studio 网页端内置本机密钥库（推荐）**：在左侧 `AI 3D 建模控制台` 点击 **「配置密钥」** 或切换到 **「厂商官方 3D MCP」**，填入腾讯混元 3D / Tripo3D / Meshy / Hyper3D Rodin CLI / 自建 HTTP 3D 凭证；密钥仅保存在本机工作区 `.studio_secrets.json`（已被 `.gitignore` 忽略、POSIX `0600` 权限、接口仅返回脱敏尾号）。
- **环境变量配置**：亦可参考根目录 [.env.example](../.env.example) 通过本机环境变量配置供命令行批跑使用。

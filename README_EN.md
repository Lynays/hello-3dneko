# Hello 3DNeko Studio (`Lynays/hello-3dneko` · v0.4.0)

**English** | [中文](README.md)

Hello 3DNeko Studio brings a WebGL2 viewport, visual repair tickets and agent task packs into one workspace. The Windows app bundles Python 3.12. You can try memory and compare sample meshes without Blender or an API key.

**[Windows x64 installer · v0.4.0](https://github.com/Lynays/hello-3dneko/releases/tag/v0.4.0)** · [Memory and MCP guide](neko_sandbox/README.md) · [CLI reference](docs/CLI_REFERENCE.md)

Based on [Hello 3DNeko](https://github.com/caishi490-pixel/hello-3dneko) by [GuanXuanCS](https://github.com/caishi490-pixel). [Lynays](https://github.com/Lynays) maintains this React and Tauri distribution. See [NOTICE](NOTICE) for attribution.

## Workspace memory in v0.4.0

Select **Memory → Enable workspace memory** in the right sidebar. Each workspace starts with memory off. Keep techniques in **Craft**, link tickets to **Rework**, record visual preferences in **Taste**, and save review habits in **Desk**.

1. Choose a part and style under **Scope**. Save a note, or review an agent suggestion in **Inbox**. Suggestions only take effect after you save them.
2. Check **Pack** before dispatching. Approved records for the current context travel with the task pack, including when you use a cloud agent. Revoking a record preserves its history and cannot recall copies already sent.
3. Save a goal, progress and next step under **Resume**. A branch shares the latest approved memory. Resuming leaves meshes untouched and never reruns tools.

| Entry point | Local data | MCP tools |
| --- | --- | --- |
| Desktop or Web Studio | `.neko-memory/` inside the workspace | 23, including four memory tools |
| Standalone sandbox from source | `sandbox-data/` by default | 7, with Blender and external generation disabled |

To try the sandbox after installing the Python dependencies, run `python -m neko_sandbox.server --open` or double-click `Start.cmd` on Windows. Under **Craft**, choose **Sample values → Save memory → Try tuft**. Compare the new stage with S1. This example generates a procedural tuft and leaves imported GLBs unchanged. The Knowledge strategy ledger remains separate.

![Standalone sandbox showing the sample tuft and its 78% split setting in the right sidebar](assets/showcase/v04/studio-memory.png)

### Studio features

1. **🖥️ Native Desktop App (React 19 + Tauri v2)** — One-click Windows x64 installer with an embedded Python 3.12 runtime for zero-config offline execution.
2. **🔌 Bidirectional Studio MCP Server (23 JSON-RPC 2.0 Tools)** — Zero-dependency Stdio bridge & HTTP endpoint for **Antigravity, Claude Code, OpenAI Codex, and Cursor**.
3. **😊 Data-Driven Facial Expression System (`face-expressions`)** — 8×8 expression sprite atlases, 19-model $C^2$ eyelid dome prior, virtual UV-seam welding, and adaptive 3D eyelash flattening—even on raw 900k+ vertex AI meshes.

---

## End-to-End Flow & Two Open-Source Tracks (Synced with Upstream v0.3.0)

```text
ImageGen UV Die-Cut / Turnaround ──▶ Minimal-Unit 100% Pure-Quad Scratch Modeling ──▶ Default-On UV HD Reprojection ──▶ Headless Blender 10-View OPTIX Render & WebGL2 QA ──▶ Local Surgical Repair
```

Starting from a clean blank canvas with drag-and-drop `.glb` inspection (including zero-CDN **Textured PBR Full Render** in WebGL2 and one-click model download), Studio ships two open-source preset tracks:

| Open-Source Track | Core Pipeline | Status |
| :--- | :--- | :--- |
| **Track 1 · 3DGS (Gaussian Splatting)** | Multi-view capture → COLMAP/SfM calibration → 3DGS training & denoising → 2DGS/SuGaR mesh extraction & hole filling → Headless Blender 10-view QA | Workbench preset, BYOK/MCP connectivity modal & QA loop ready |
| **Track 2 · Agent Scratch Modeling** | Turnaround lock → **ImageGen orthographic UV die-cut sheet** → minimal modeling units → native 100% pure-quad modeling → default-on UV HD reprojection → 10-view OPTIX & WebGL2 QA → local surgical repair | **Hardware-verified end-to-end** (see showcase below) |

### Agent Scratch-Modeling & UV Die-Cut Showcase

| 1. Orthographic UV Die-Cut Sheet | 2. Milk Carton · 3D Hero (4K UV Reprojection) | 3. Fuji Apple · Scratch-Modeled Hero | 4. 100% Pure-Quad · 0 Non-Manifold Wireframe |
| :---: | :---: | :---: | :---: |
| ![Wondersun DieCut](assets/showcase/v03/01_Wondersun_Milk_DieCut_UV.png) | ![Wondersun Milk Hero](assets/showcase/v03/02_Wondersun_Milk_Hero_Front.png) | ![Fuji Apple Hero](assets/showcase/v03/06_Fuji_Apple_Hero_Front.png) | ![Fuji Apple Wireframe](assets/showcase/v03/08_Fuji_Apple_Quad_Wireframe.png) |
| **Zero-typo ImageGen die-cut** | **2,106 faces · 100% pure-quad · 0 non-manifold** | **4,236 faces · 100% pure-quad · 0 non-manifold** | **Coons cap · Studio 10-view direct render** |

---

## Desktop, MCP and facial expressions

### 1. Native Desktop App: Hello 3DNeko Studio Desktop (React 19 + Tauri v2)

Skip manual Python environments and terminal scripts—download a single installer and start creating:

- **One-Click Install**: Grab `Hello.3DNeko.Studio_0.4.0_x64-setup.exe` from **[Releases](https://github.com/Lynays/hello-3dneko/releases/tag/v0.4.0)**, install, and point Settings to your local **Blender 4.x / 5.x** executable.
- **Zero-CDN Offline Bundle + Embedded Runtime**:
  - Rebuilt on **React 19 + Vite 6 + Zustand** into a fully offline static bundle (`studio-web/` → `frontend_dist/`), featuring a 5-act cinematic `Hello Neko` intro, local SIL OFL fonts, and custom cat-bell audio with zero external CDN requests.
  - Ships with an isolated **Embeddable Python 3.12** runtime (`pillow`, `requests`, `numpy`, `scipy`, `opencv-python-headless` pre-installed), covering Studio, GRE, and `face-expressions` out of the box.
  - **Strict Dual-License Isolation**: The installer never bundles `blender.exe`; it invokes your local Blender via isolated headless subprocesses.
- **Production-Grade Desktop Hardening**: Per-launch random session token auth (`X-Studio-Token`), strict CORS allowlist, automatic port fallback, Windows Job Object + `stdin` EOF watchdog to prevent orphan processes, and a startup diagnostic overlay with one-click log copy & retry.

---

### 2. MCP Integration & Multi-Agent Collaboration (Studio MCP Server · 23 Tools)

Connect any MCP-compatible AI Agent (**Antigravity, Claude Code, OpenAI Codex, Cursor**, etc.) directly to a running Hello 3DNeko Studio instance for a **human-in-the-loop visual repair cycle**: *pin a defect in the 3D viewport → Agent reads the matching Skill SOP & fixes the mesh → automated multi-view render QA reports back*.

- **Dual-Channel, Zero-Dependency Transport**:
  - **HTTP JSON-RPC 2.0**: Exposed natively at `POST http://127.0.0.1:8765/mcp` when Studio is running.
  - **Pure-Stdlib Stdio Bridge** (no third-party packages required):
    ```shell
    python run_pipeline.py studio-mcp --studio-url http://127.0.0.1:8765
    ```
- **MCP Client Configuration Example** (for Claude Code / Cursor / Antigravity):
  ```json
  {
    "mcpServers": {
      "hello-3dneko-studio": {
        "command": "python",
        "args": ["run_pipeline.py", "studio-mcp", "--studio-url", "http://127.0.0.1:8765"],
        "cwd": "<path-to-your-hello-3dneko-repo>"
      }
    }
  }
  ```
- **All 23 Built-in MCP JSON-RPC 2.0 Tools**:

| Category | Tools | Purpose |
| :--- | :--- | :--- |
| **Workspace memory** | `neko_context`, `neko_recall`, `neko_propose`, `neko_task_pack` | Read the current context, search one layer, submit a suggestion for review and build a fresh pack |
| **Workbench State & Assets** | `studio_get_state`, `studio_switch_asset`, `studio_submit_candidate`, `studio_add_log` | Query pipeline stage/metrics, switch active meshes, submit candidate results, and stream live logs to the UI |
| **Visual Tickets & Dispatch** | `studio_list_tickets`, `studio_create_ticket`, `studio_update_ticket`, `studio_pull_dispatch` | Pin defect coordinates in the 3D viewport, pull pending tickets, and advance ticket states automatically |
| **Headless Blender Automation** | `studio_trigger_blender_preview`, `studio_run_triage`, `studio_start_retopo`, `studio_get_job_status`, `studio_cancel_job` | Asynchronously run headless Blender multi-view renders, per-part triage, and closed-loop retopology with polling and instant cancel |
| **Generation, Skills & Knowledge** | `studio_register_turnaround`, `studio_start_3d_generation`, `studio_list_skill_nodes`, `studio_read_skill_node`, `studio_search_glossary`, `studio_list_mcp_activity` | Register 2D turnarounds, invoke local BYOK 3D generation, read the repair guides, search the 125-term glossary, and monitor live MCP activity (with Dispatch Hold & circuit breaker) |

---

### 3. Data-Driven Facial Expression System (`face-expressions`)

Purpose-built for stylized and AI-generated 3D character heads—**works directly even on raw, unretopologized 900k+ vertex high-poly meshes with torn UVs and sculpted 3D eyelashes**. Outputs 12 base relative shape keys (`BlinkL/R`, `BrowInL/R`, `BrowUpL/R`, `SmileL/R`, `Frown`, `Open`, `Round`, `Wide`) plus on-demand early eyelash flattening keys (`LashFlattenL/R`):

- **3D Eyelid Deformation & Anti-Artifact Safeguards**:
  - **Neutral Thin-Plate Base + 19-Model $C^2$ Quintic Dome Prior**: Measures each character's brow ridge, zygomatic arch, lateral canthus normal inflection, and ±29° oblique profile silhouette on the fly. Keeps blink deformation strictly inside the eye socket (`0.00%` drift on brow, cheek, temple, and ±29° silhouette), while the quintic envelope eliminates V-shaped orbital creases.
  - **Adaptive 3D Eyelash Detection & Early Flattening**: Uses high-pass residual analysis to distinguish sculpted 3D lashes from painted lashes, generating nonlinear `LashFlattenL/R` drivers only when needed so lashes never float during half-blinks.
  - **Virtual UV-Seam Welding & Tiered Protection Zones**: Pairs split UV boundary edges in 3D space, smooths across seams, and writes identical displacements back (zero topology/UV edits, `0.0` added seam crack). Protection zones distinguish `paint_only` (beauty marks/freckles preserve original albedo while skin deforms normally—no square dents) from `freeze` (bangs/glasses frozen per object).
- **2D 8×8 Expression Atlases & Skin-Tone Continuity**:
  - Exports an **8×8 (64-tile) RGBA sprite atlas** per channel (tile 0 fully transparent for `MAE = 0.0` in neutral pose) paired with a **Non-Color grayscale eyelid mask** (`LidL/R`) that switches eyeball specular/gloss back to skin shading on blink.
  - **1–4 px Outer Skin Anchoring + Multiscale Laplacian Harmonic Diffusion + Unidirectional Warm Upper-Lid Transfer** eliminates pale/bleached eyelid seams on close. Supports automatic cache invalidation for external textures, graceful fallback when OpenImageDenoise is unavailable, and `patch-eyes` incremental single-eye hot-swapping.
- **4-Step Standard CLI** (full spec in [face-expressions-sop.md](skills/hello-3dneko-pipeline/references/face-expressions-sop.md)):
  ```shell
  python -m pip install -e ".[face]"
  python run_pipeline.py face-expressions prepare --input "<character.glb>" --work projects/face_demo
  python run_pipeline.py face-expressions study sheet --prepared projects/face_demo/prepare_<id> --out projects/face_demo/draw01
  python run_pipeline.py face-expressions build --input "<character.glb>" --work projects/face_demo --landmarks projects/face_demo/draw01/face_landmarks.json
  ```

#### Facial Expression Showcase (Real-World Tests)

##### Case 1: Full Stylized Character Multi-Expression Test (Independent Blink, Brow-Mouth Coupling, `paint_only` Beauty Mark & Bangs Clearance)

| Open / Surprised (Open / O) | Wink + Smile | Furrowed Brow + Open |
| :---: | :---: | :---: |
| ![Face Open](assets/showcase/20_Face_Expr_01_Open.jpg) | ![Face Wink Smile](assets/showcase/21_Face_Expr_02_Wink_Smile.jpg) | ![Face BrowIn Open](assets/showcase/22_Face_Expr_03_BrowIn_Open.jpg) |

| Half-Blink + Smile | Asymmetric Squint + Smile | Full Closed + Smile |
| :---: | :---: | :---: |
| ![Face Half Smile](assets/showcase/23_Face_Expr_04_Half_Smile.jpg) | ![Face Asymmetric Smile](assets/showcase/24_Face_Expr_05_Asym_Smile.jpg) | ![Face Closed Smile](assets/showcase/25_Face_Expr_06_Closed_Smile.jpg) |

##### Case 2: Unretopologized High-Poly Head (989,433 Vertices · Sculpted 3D Lashes) — 13-Pose & ±29° Oblique Triplet QA

> Tested on a raw Tripo-generated high-poly head with sculpted 3D eyelashes and `19,594` split UV seam pairs. Measured brow/temple/cheek and ±29° oblique silhouette drift: `0.00% W`; added paired UV-seam crack: `0.0`; 3D lash residual height compressed from `33.34% W` down to `0.29% W`.

**13-Pose Front & Oblique Overview (Neutral / Half-Blink / Full Closed / Independent L&R Wink / Smile / A-O-E Visemes & Oblique Angles):**

![Head 13 Pose Review](assets/showcase/26_Face_Expr_07_Tripo989k_13Poses.jpg)

**±29° Oblique Closed-Eye Triplet QA (Left: Unlit Albedo · Center: Side-lit Clay · Right: Final Material):**

![Head Oblique Triplet](assets/showcase/27_Face_Expr_08_Tripo989k_Oblique_Triplet.jpg)

##### Case 3: Heavy-Bangs Character 12-Cell Expression Grid (`Nai · Expression Preview`)

![Nai 12 Expression Grid](assets/showcase/28_Face_Expr_09_Nai_12Grid.jpg)

> [!NOTE]
> **Honest Note on Local Eyelid Artifacts Above**: This test character's **raw input mesh already contains torn UVs and unwelded open holes around the eyes** rather than a closed manifold topology, causing minor local seam creases in full-closed and oblique close-ups. Meshes with closed topology or pairable UV seams (see Cases 1 & 2) do not exhibit this issue.

---

## Core 3D Automation Pipeline Overview (Full Upstream Capabilities Preserved)

> **100% Free & Offline Core**: Aside from optional commercial AI image / 3D generation APIs (strictly BYOK—keys stay local in `.studio_secrets.json` and are never uploaded), **every core 3D module (retopology, UV baking, garment rigging, hair rebuild, hard-surface GRE, visual surgical culling, facial expressions, Studio Desktop, and MCP) runs 100% free and offline** using only local Python + Blender.

| Module / Capability | Entrypoint / Command | Description & Verification Status |
| :--- | :--- | :--- |
| **🖥️ React 19 + Tauri v2 Desktop & Web Studio** | `.exe` installer / `python run_pipeline.py studio --open` | **Windows x64 Desktop** · Node-graph canvas (`N1`–`N6`), Skill-driven repair nodes, 5 BYOK AI 3D provider vaults, 2D turnaround workshop, custom stage manager, 125-term glossary (`K`), EN/ZH UI & Light/Dark themes |
| **🔌 Studio MCP Server** | `python run_pipeline.py studio-mcp` / `/mcp` | **Hardware-Verified** · 23 JSON-RPC 2.0 tools, pure-stdlib Stdio bridge, visual tickets, async job scheduling, Skill reading & live telemetry |
| **😊 Data-Driven Facial Expressions** | `python run_pipeline.py face-expressions` | **Hardware-Verified** · `prepare -> study -> build -> patch-eyes`; 64-tile RGBA atlases & grayscale masks, 19-model $C^2$ eyelid prior, virtual seam welding & external texture cache validation |
| **🔍 Per-Part Holographic Triage & Guards** | `init` / `status` / `triage` / `inspect-uv` | **Hardware-Verified** · Per-part topology/UV diagnostics, live `available_backends` probing, and `guards.py` paid-API circuit breaker |
| **🧱 Closed-Loop Quad Retopology** | `python run_pipeline.py retopo` | **Hardware-Verified** · Multi-part polycount budgeting, short-path sandbox, pre-weld exchange contract, per-shell coverage & gap raycast gates; optional MIT `AutoRemesher` & GPL-isolated `PyMeshLab` worker |
| **🎨 Autonomous UV, PBR Baking & GLB Repair** | `uv-bake` / `pack-glb` / `pack-spring-bone` | **Hardware-Verified** · Smart/Hybrid/Conformal seams, multi-part shared atlas PBR/AO baking, `--repair-uv-exchange` zero-overlap repair, zero-tangent fix & VRMC 1.0 spring-bone injection/audit |
| **✨ Multi-View HD Texture Reprojection** | `python -B run_pipeline.py uv-hd-retex` | **Hardware-Verified** · Keeps 99.9% quad low-poly intact; fixed-camera soft-light capture → transparent redraw → occlusion-safe reprojection + 16 px margin 4K bake |
| **💇 Anime 3D Hair Craft & Strand Rebuild** | `hair-craft` / `hair-rebuild` | **Hardware-Verified** · 6-metric hair QA, vertical strip UVs, 3-layer 8-point crescent quad hair cards & Smooth Cage eggshell normal transfer |
| **📐 Deterministic Hard-Surface GRE (`gre` P0–P5)** | `python -m gre.pipeline` | **Hardware-Verified** · Area-weighted SVD plane refinement, joint multi-plane parallel/perpendicular/spacing solver (error ≤ 0.005°), feature-preserving denoise, 9 independent QA gates & SHA-256 rollback ([gre/README.md](gre/README.md)) |
| **👗 Garment Fitting, Harmonic Weights & Audit** | `cloth-rig` / `cloth-audit` | **Hardware-Verified** · Laplacian harmonic weight fields + Lipschitz gradient relaxation + 5-point cross-membrane subdivision + multi-layer BVH clipping audit |
| **✂️ Visual Surgical Culling Workbench** | `visual-cull` / `surgeon` | **Hardware-Verified** · 10×10 Face-ID raycast selection, `bisect_plane` clean surgical cuts, triplet red-alert interior / dark-wireframe QA & snapshot `undo` |
| **🥋 Dual-Exam Agent Dojo & Auto-Grader** | `python run_pipeline.py dojo` | **100/100 Verified on Both Exams** · `--exam surgery` (surgical culling) + `--exam retopo_500k` (high-poly quad retopo), 100% procedural with zero copyrighted assets |
| **📚 Cross-Task Knowledge Recall & Ledger** | `knowledge_recall.py` / `experiments` | **Closed-Loop Verified** · Reads `learned_recipes.jsonl` & `failure_lessons.jsonl` at startup to dynamically reprioritize strategy priors |

---

## Core Pipeline Showcase (Original Upstream Designs)

### 1. 2D Turnaround / Outfit Breakdown, 3D Part Splitting & Action Pose QA

| 2D `40°` A-Pose Turnaround | 2D Modular Outfit Breakdown | 3D BANG Exploded Parts |
| :---: | :---: | :---: |
| ![2D Turnaround](assets/showcase/01_2D_Character_Turnaround_Apose.png) | ![2D Breakdown](assets/showcase/02_2D_Outfit_Breakdown_Sheet.png) | ![3D BANG](assets/showcase/03_3D_BANG_Exploded_Parts.png) |

| 3D High-Poly Parts Inspection | Full-Character 4-View & Close-Up QA | Multi-Pose Action QA |
| :---: | :---: | :---: |
| ![3D HighPoly Parts](assets/showcase/04_3D_Parts_HighPoly_QC.png) | ![3D Four View](assets/showcase/05_3D_Character_Four_View_QC.png) | ![3D Action Poses](assets/showcase/06_3D_Character_Action_Pose_QC.png) |

### 2. Complex Accessories & Multi-Layer Pleated Dress Retopology (~500k tris → 15k–17k quads)

| Corset · Baked Front | Corset · Quad Wireframe (Front) | Corset · Quad Wireframe (3/4) | Corset · UV Layout |
| :---: | :---: | :---: | :---: |
| ![Corset Shaded](assets/showcase/07_Corset_Retopo_UV_Shaded_Front.png) | ![Corset Wire Front](assets/showcase/09_Corset_Quad_Wireframe_Front.png) | ![Corset Wire 3/4](assets/showcase/10_Corset_Quad_Wireframe_34.png) | ![Corset UV](assets/showcase/11_Corset_UV_Layout.png) |

| Pleated Dress · Baked Front | Pleated Dress · Quad Wireframe (Front) | Pleated Dress · Quad Wireframe (3/4) | Pleated Dress · UV Layout |
| :---: | :---: | :---: | :---: |
| ![Dress Shaded](assets/showcase/12_Dress_Pleated_Retopo_UV_Shaded_Front.png) | ![Dress Wire Front](assets/showcase/14_Dress_Pleated_Quad_Wireframe_Front.png) | ![Dress Wire 3/4](assets/showcase/15_Dress_Pleated_Quad_Wireframe_34.png) | ![Dress UV](assets/showcase/16_Dress_Pleated_UV_Layout.png) |

### 3. Multi-View HD Texture Reprojection (`uv-hd-retex`) & Hard-Surface Refinement (`gre` P0–P3)

![Corset UV HD Retexture Before After](assets/showcase/17_Corset_UV_HD_Retexture_Before_After.png)

![GRE P1 P2 Table Plane Repair Showcase](assets/showcase/18_GRE_P1_P2_Table_Plane_Repair_Showcase.png)

![GRE P3 Cabinet MultiPlane Relations Showcase](assets/showcase/19_GRE_P3_Cabinet_MultiPlane_Relations_Showcase.png)

---

## Quick Start

### Option 1: Windows Desktop Installer (Recommended)

1. Download `Hello.3DNeko.Studio_0.4.0_x64-setup.exe` from the **[Release Page](https://github.com/Lynays/hello-3dneko/releases/tag/v0.4.0)** and run the installer.
2. Launch Studio and select **Memory** in the right sidebar.
3. For Blender workflows, install Blender 4.x or 5.x and select `blender.exe` in Settings.

### Option 2: Python CLI / Web Workbench (From Source)

Use Python 3.10+ with SQLite 3.37+ for memory. Install Blender 4.x or 5.x for workflows that invoke it. Run these commands from the repository root.

```shell
# Core pipeline (Studio / Retopo / UV Bake / Cloth / Hair / GRE)
python -m pip install -e ".[gre]"

# Include the facial expression system (installs scipy + opencv-python-headless)
python -m pip install -e ".[gre,face]"

# Launch local Web Studio (serves prebuilt offline React 19 bundle from frontend_dist/)
python run_pipeline.py studio --open
```

### Option 3: Build the Windows Desktop `.exe` From Source

Requires **Node.js 22+** and **Rust (`stable`)**. From the repository root:

```shell
# 1. Validate and build React 19 frontend -> frontend_dist/
cd studio-web && npm ci && npm run typecheck && npm run test && npm run build:frontend-dist && cd ..

# 2. Assemble embedded Python 3.12 runtime (with scipy / opencv-python-headless) and run compliance & isolation smoke tests
python scripts/build_desktop/prepare_python_runtime.py
python scripts/build_desktop/verify_desktop_bundle.py

# 3. Run Rust unit tests and build the Windows NSIS installer
cd desktop/src-tauri && cargo check && cargo test && cd ..
npm ci && npm run build
```

For environment variables, Blender auto-detection, full CLI subcommands, and offline unit tests, see [docs/CLI_REFERENCE.md](docs/CLI_REFERENCE.md). Before handing off tasks to an AI Agent, point it to [AGENTS.md](AGENTS.md) and the [Pipeline Skill](skills/hello-3dneko-pipeline/SKILL.md).

---

## License Boundary, Upstream Attribution & Acknowledgments

This project enforces a strict **Apache-2.0 (Orchestrator Layer) + GPL-3.0-or-later (Isolated Blender / PyMeshLab Subprocess Layer)** cross-process decoupling architecture:

- **Apache License 2.0**: `run_pipeline.py`, `pipeline/` (including `pipeline/face_expressions/`), `studio-web/`, `frontend_dist/`, `frontend/`, `desktop/`, `scripts/build_desktop/`, pure-math core in `gre/`, `workflows/`, `templates/`, and `tests/` (see [`LICENSE`](LICENSE) and [`NOTICE`](NOTICE); bundled font `orbitron-600.woff2` is licensed under SIL OFL 1.1). The main process and desktop build scripts never import `bpy`, `bmesh`, `mathutils`, `pymeshlab`, or `curiomesh`, and the installer never bundles `blender.exe`.
- **GNU GPL-3.0-or-later**: `blender_scripts/` (including `blender_scripts/face_expressions/`), `gpl_workers/`, `gre/blender_io.py`, `gre/pipeline_worker.py`, and `gre/*_cli.py` (see [blender_scripts/LICENSE-GPL-3.0-NOTICE.md](blender_scripts/LICENSE-GPL-3.0-NOTICE.md)), invoked strictly via isolated headless subprocesses.
- **Upstream Creator & Community Credits** (preserving [`NOTICE`](NOTICE) per Apache-2.0 Section 4(d)):
  - **Upstream Creator**: **GuanXuanCS** ([`@caishi490-pixel`](https://github.com/caishi490-pixel)) — original [hello-3dneko](https://github.com/caishi490-pixel/hello-3dneko) repository and core 3D closed-loop automation engine ([helloneko.cn](https://helloneko.cn))
  - **Fork Maintainer**: **[`@Lynays`](https://github.com/Lynays)** — Studio MCP toolset & ticket loop, React 19 + Tauri v2 desktop app, 5-act cinematic intro, and data-driven facial expression system (`face-expressions`)
  - **Upstream Community Contributors**: `@Cyrene-zhi`, `@stoneforcolor-netizen`, `@sanda-tt`, and all open-source testers and reviewers

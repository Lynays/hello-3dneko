# 📜 历史成果归档（v0.1 – v0.2）

<p align="center">
  <b>📑 文档分页导航：</b>
  <a href="../README.md">🏠 首页总览</a> ｜
  <a href="SHOWCASE_V03.md">🎨 v0.3.0 最新成品画廊</a> ｜
  <a href="ROADMAP_V03.md">🗺️ 两条开源路线与 Studio 新特性</a> ｜
  <a href="CAPABILITIES_AND_ENV.md">⚙️ 功能总览 · 环境 · BYOK</a> ｜
  <b>📜 v0.1–v0.2 历史成果归档（当前）</b> ｜
  <a href="CLI_REFERENCE.md">⌨️ CLI 手册</a>
</p>

---

> 本页完整保留项目发起人在 **v0.1 – v0.2** 阶段产出的原创角色与硬表面管线实测成果，让主 README 保持清爽聚焦。所有对应管线代码（`retopo`、`uv-bake`、`uv-hd-retex`、`cloth-rig`、`gre`）均完整保留在仓库中持续维护。

---

## 1. 2D 三视图 / 刀版拆分与 3D 分件及动作验收

| 2D `40°` A-Pose 三视图 | 2D 服饰模块化刀版拆分 | 3D BANG 部件拆分 |
| :---: | :---: | :---: |
| ![2D Turnaround](../assets/showcase/01_2D_Character_Turnaround_Apose.png) | ![2D Breakdown](../assets/showcase/02_2D_Outfit_Breakdown_Sheet.png) | ![3D BANG](../assets/showcase/03_3D_BANG_Exploded_Parts.png) |

| 3D 高精分件检查 | 全角色四视角与特写验收 | 多姿态动作验收 |
| :---: | :---: | :---: |
| ![3D HighPoly Parts](../assets/showcase/04_3D_Parts_HighPoly_QC.png) | ![3D Four View](../assets/showcase/05_3D_Character_Four_View_QC.png) | ![3D Action Poses](../assets/showcase/06_3D_Character_Action_Pose_QC.png) |

---

## 2. 高难配饰与多层百褶裙闭环重拓扑（约 500k 面 → 15k–17k 四边面）

| 束腰 · 烘焙正面 | 束腰 · 四边面线框（正面） | 束腰 · 四边面线框（3/4 视角） | 束腰 · UV 排布图 |
| :---: | :---: | :---: | :---: |
| ![Corset Shaded](../assets/showcase/07_Corset_Retopo_UV_Shaded_Front.png) | ![Corset Wire Front](../assets/showcase/09_Corset_Quad_Wireframe_Front.png) | ![Corset Wire 3/4](../assets/showcase/10_Corset_Quad_Wireframe_34.png) | ![Corset UV](../assets/showcase/11_Corset_UV_Layout.png) |

| 多层交领内裙 · 烘焙正面 | 多层交领内裙 · 四边面线框（正面） | 多层交领内裙 · 四边面线框（3/4 视角） | 多层交领内裙 · UV 排布图 |
| :---: | :---: | :---: | :---: |
| ![Dress Shaded](../assets/showcase/12_Dress_Pleated_Retopo_UV_Shaded_Front.png) | ![Dress Wire Front](../assets/showcase/14_Dress_Pleated_Quad_Wireframe_Front.png) | ![Dress Wire 3/4](../assets/showcase/15_Dress_Pleated_Quad_Wireframe_34.png) | ![Dress UV](../assets/showcase/16_Dress_Pleated_UV_Layout.png) |

> 补充 3/4 视角材质渲染：[束腰 3/4 视角渲染](../assets/showcase/08_Corset_Retopo_UV_Shaded_34.png) · [多层交领内裙 3/4 视角渲染](../assets/showcase/13_Dress_Pleated_Retopo_UV_Shaded_34.png)

---

## 3. 多视角高清贴图安全反投（`uv-hd-retex` · 保留原 99.9% 四边面低模，4K 重绘前后对比）

> 通过固定机位柔光拍摄 → 锁轮廓透明重绘 → 法线角度与视线遮挡安全像素反投 + 原高模死角补齐 + 16 px 扩边烘焙，在不改动原四边面网格的前提下，将模糊贴图升级为高清织物布纹、清晰金饰包边与丝缕分明的流苏细节。

![Corset UV HD Retexture Before After](../assets/showcase/17_Corset_UV_HD_Retexture_Before_After.png)

---

## 4. 确定性几何平面与多平面关系精修（`gre` P0–P3 · 独立 QA 九项门禁 + SHA-256 快照回滚）

> 面向 AI 生成或扫描硬表面资产的局部曲面波浪与倾斜偏差，在不改动拓扑、UV 与材质哈希的前提下，通过稳定 `gre_vid` / `gre_fid` 指纹、面积加权 SVD + 锁定边缘锚定（P1）、九项独立几何/UV/碰撞门禁与原生快照回滚（P2），以及多平面族平行/垂直/有符号间距联合 LM 求解（P3），实现零保护区漂移的确定性几何修复（详见 [gre/README.md](../gre/README.md)）。

![GRE P1 P2 Table Plane Repair Showcase](../assets/showcase/18_GRE_P1_P2_Table_Plane_Repair_Showcase.png)

![GRE P3 Cabinet MultiPlane Relations Showcase](../assets/showcase/19_GRE_P3_Cabinet_MultiPlane_Relations_Showcase.png)

# 🎨 Hello 3DNeko v0.3.0 最新成品画廊

<p align="center">
  <b>📑 文档分页导航：</b>
  <a href="../README.md">🏠 首页总览</a> ｜
  <b>🎨 v0.3.0 最新成品画廊（当前）</b> ｜
  <a href="ROADMAP_V03.md">🗺️ 两条开源路线与 Studio 新特性</a> ｜
  <a href="CAPABILITIES_AND_ENV.md">⚙️ 功能总览 · 环境 · BYOK</a> ｜
  <a href="ARCHIVE_LEGACY.md">📜 v0.1–v0.2 历史成果归档</a> ｜
  <a href="CLI_REFERENCE.md">⌨️ CLI 手册</a>
</p>

---

本页收录 **Hello 3DNeko v0.3.0** 实机跑通的全新标杆成果，完整验证了 **「ImageGen 正交 UV 刀版图 → 最小建模单元纯四边起模 → 默认开启 UV 高清反投 → Studio 实时 10 视图 OPTIX 实拍与 WebGL2 验收 → 局部返修闭环」**。

---

## 案例 1 · 完达山纯牛奶（250mL 经典利乐砖 · ImageGen UV 刀版图 + 4K UV 高清反投）

> **闭环链路**：Agent 自主调用 ImageGen 生成正交无透视 2D 包装刀版图与正/背/侧三向高清版面 → 合成 4096×2048 零重叠 24px 扩边 UV 高清反投图集 → 无头 Blender 构建 4 部件纯四边实尺利乐砖 → 经 `M7` 二轮视觉抓虫（修复草地底缘拉丝、折耳遮挡“完”字与暗块、背面吸管位置）→ 实时推送至 Studio 10 视图实拍与 WebGL2 3D 视口。

| 1. ImageGen 正交 UV 刀版展开图（零错字） | 2. 商拍主视角（正面 + 侧面无缝绕接） | 3. 背面营养成分表 + 14 节波纹折弯吸管 |
| :---: | :---: | :---: |
| ![Wondersun DieCut](../assets/showcase/v03/01_Wondersun_Milk_DieCut_UV.png) | ![Wondersun Hero Front](../assets/showcase/v03/02_Wondersun_Milk_Hero_Front.png) | ![Wondersun Back Straw](../assets/showcase/v03/03_Wondersun_Milk_Back_Straw.png) |

| 4. 100% 纯四边 · 0 非流形线框质检 | 5. Hello 3DNeko Studio 实时 10 视图回传实拍 |
| :---: | :---: |
| ![Wondersun Wireframe](../assets/showcase/v03/04_Wondersun_Milk_Quad_Wireframe.png) | ![Wondersun Studio Preview](../assets/showcase/v03/05_Wondersun_Milk_Studio_Preview.png) |

### 实测拓扑与验收数据（Blender 5.1.1 · RTX 5070 Ti `OPTIX`）

| 最小建模单元 | 面数 | 纯四边率 | 三角面 / N-gon | 非流形边 | 结构与材质细节 |
|---|---:|---:|---:|---:|---|
| `Milk_Carton_Body`（利乐砖盒身） | 864 | **100.0%** | 0 / 0 | **0** | 58×41×107mm 实尺倒角 + 灌装微鼓 + 4096×2048 UV 高清反投 |
| `Milk_Folded_Ears`（顶底折叠三角耳） | 496 | **100.0%** | 0 / 0 | **0** | 顶底 4 片闭合双壁折耳，贴壁精折且不挡侧面品牌字 |
| `Milk_Top_Seam_Foil`（热封中脊与铝箔孔） | 176 | **100.0%** | 0 / 0 | **0** | 顶部热封中脊 + Coons 纯四边拉丝银色铝箔吸管戳口 |
| `Milk_Bendy_Straw`（背面波纹折弯吸管） | 570 | **100.0%** | 0 / 0 | **0** | 14 节波纹折弯 + 斜切戳口，贴背排布让出营养成分表 |
| **合计** | **2,106** | **100.0%** | **0 / 0** | **0** | Studio 重载 `.glb` 渲染 10 视图耗时 `14.87s`，重载后仍为 **0 非流形边** |

---

## 案例 2 · 完美红富士苹果（Agent 平地起模 · 工程默认测试标准资产）

> **闭环链路**：5 部件独立原生纯四边建模 + 程序化 PBR 竖纹/皮孔/果锈/叶脉着色 + 2K/1K/512 零重叠 `BakeUV` 烘焙打包 `.glb`，历经 4 轮真实看图返修（Coons 纯四边补丁将 422 处非流形开口归零、修复 Blender `ColorRamp` 排序白斑、切换圆形柔光伞丝缎光比、修复 GLB 烘焙 UV 重叠）。

| 1. 静物主视角（绯红竖纹 + 皮孔 + 晨露折射） | 2. 顶洼果蒂、Voronoi 叶脉与水珠微距 | 3. 100% 纯四边 · 0 非流形线框质检 |
| :---: | :---: | :---: |
| ![Fuji Apple Hero](../assets/showcase/v03/06_Fuji_Apple_Hero_Front.png) | ![Fuji Apple Macro](../assets/showcase/v03/07_Fuji_Apple_Macro_Leaf_Dew.png) | ![Fuji Apple Wireframe](../assets/showcase/v03/08_Fuji_Apple_Quad_Wireframe.png) |

### 实测拓扑与验收数据（Blender 5.1.1 · RTX 5070 Ti `OPTIX` · 9.77s）

| 最小建模单元 | 面数 | 纯四边率 | 三角面 / N-gon | 非流形边 | 结构与材质细节 |
|---|---:|---:|---:|---:|---|
| `Apple_Body`（红富士果体） | 2,112 | **100.0%** | 0 / 0 | **0** | 5 瓣非对称轮廓、Coons 顶底封口、2K 零重叠 PBR 烘焙 |
| `Apple_Calyx_Sepals`（底脐宿萼） | 260 | **100.0%** | 0 / 0 | **0** | 5 片双壁闭合干枯卷曲宿萼，内收贴合底脐不穿底 |
| `Apple_Stem`（木质果蒂） | 288 | **100.0%** | 0 / 0 | **0** | 自然弯曲枝干 + Coons 顶切封口 + 512px 木纹烘焙 |
| `Apple_Leaf`（鲜活果叶） | 1,108 | **100.0%** | 0 / 0 | **0** | 36×14 细密弧面、中脉微折与 1K Voronoi 细胞叶脉 |
| `Apple_Dewdrops`（晨露水珠） | 468 | **100.0%** | 0 / 0 | **0** | 6 颗 BVH 贴面水滴，IOR `1.333` 清透折射 |
| **合计** | **4,236** | **100.0%** | **0 / 0** | **0** | Studio 默认内置工程测试网格亦同步升级为纯四边红苹果 |

---

👉 想看 **v0.1–v0.2 角色三视图、百褶裙/束腰 500k→15k 闭环重拓扑、4K 高清反投与 GRE 平面精修** 历史成品，请跳转 **[📜 历史成果归档 → ARCHIVE_LEGACY.md](ARCHIVE_LEGACY.md)**。

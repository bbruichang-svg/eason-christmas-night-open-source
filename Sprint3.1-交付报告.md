# Sprint 3.1 — 记忆星混合展示模式（Hybrid Mode）交付报告

日期：2026-11-28 ｜ 提交：见 git log ｜ 测试：**7 套 127 项断言全绿**

## 1. 修改文件清单

| 文件 | 变更 |
|---|---|
| `src/store.js` | +`showMemoryStars`（默认 true，持久化 `localStorage['xmas.memoryStars']`）+`setShowMemoryStars`（关闭联动清空记忆卡选中态）；**数据层零改动** |
| `src/utils/memoryStarLayout.js` | **新建**：独立布局模块（`layoutMemoryStars` / `verifyMinDistance` / `verifyClearances`），槽位来自记录 `treePosition`，刷新恒定，旧布局天然迁移 |
| `src/components/memory-star/MemoryStarLayer.jsx` | **新建**：容器组件（状态收口 + 单 useFrame 驱动 + 显隐淡入淡出） |
| `src/components/memory-star/MemoryStarInstances.jsx` | **新建**：每星实例（命中代理/星体/光晕） |
| `src/components/memory-star/MemoryStarEffects.jsx` | **新建**：点亮飞行采样 + 树体光波（纯函数） |
| `src/components/memory-star/MemoryStarInteraction.jsx` | **新建**：指针 handlers 工厂（HIDE 完全静默） |
| `src/components/memory-star/geometryCommon.js` | **新建**：确定性 prand（爆散/相位/错峰） |
| `src/components/MemoryStars.jsx` | **删除**（迁移至 memory-star/ 目录） |
| `src/components/ChristmasTree.jsx` | 仅挂载点一行：`<MemoryStars />` → `<MemoryStarLayer />` |
| `src/components/UI.jsx` | 场景控制区（右下）新增 `★ ON/OFF 记忆星 N` 开关；Settings 面板新增偏好开关 + 收藏数量（0 颗给创建入口提示） |
| `memory3-test.mjs` | **新建**：验收套件 14 项 |

## 2. 架构说明

- **不重写场景**：记忆星原本就是独立组件（不在粒子树 shader 内），本轮仅目录化重构为四模块并接入显隐开关。
- **显隐链路**：UI toggle → store `setShowMemoryStars`（写 localStorage + 联动清 selectedStarId）→ MemoryStarLayer `showVal` lerp（0.085/帧 ≈ 0.6s 收敛）→ 逐星按 `stagger∈[0,0.35)` 错峰映射透明度 → `group.visible` 阈值门（<0.02 停止渲染+射线不可达）。
- **连续切换**：透明度永远由当前 showVal 派生，无排队动画，天然覆盖。
- **布局**：`layoutMemoryStars(records)` 按记录 `treePosition` 派生双形态位置（树态锥面螺旋 80 槽 / 星云态内圈环带），确定性 prand 只影响爆散方向与呼吸相位，**位置刷新稳定**。
- **性能**：光晕 CanvasTexture 按色缓存（≤5 份全局复用）；帧循环单 useFrame、零 setState；GSAP 只驱动光波 uniform。

## 3. 验收测试结果（§11 全 15 项）

| # | 项 | 结果 |
|---|---|---|
| 1 | 首次进入默认显示 | ✅ PASS（无偏好 → true，3 星 opacity=1.0） |
| 2 | 关闭全部消失 | ✅ PASS（visible=false，opacity=0.00） |
| 3 | 刷新后保持关闭 | ✅ PASS（localStorage=0） |
| 4 | 重新打开恢复 | ✅ PASS（槽位坐标与刷新前逐位一致） |
| 5 | 隐藏时不能点击 | ✅ PASS（selectedStarId 仍 null） |
| 6 | 隐藏不删数据 | ✅ PASS（store 快照仍 3 颗） |
| 7-11 | 0/1/5/10/20 颗展示 | ✅ 全 PASS（数量/可见/最小间距≥0.4/树顶避让 y≤7.0/照片环 6.5~11.5/槽位无重复） |
| 12 | 记忆卡打开时关闭记忆星 | ✅ PASS（卡同步关闭 + 星淡出） |
| 13 | 聚焦态关闭 | ✅ PASS（与 12 同路径断言） |
| 14 | 移动端开关 | ✅ PASS（390×844，显示→隐藏→恢复） |
| 15 | 原有功能回归 | ✅ sprint1 29/29、sprint2 18/18、memory2 21/21、round3 21/21、lyric 16/16、lyric2 8/8 |

## 4. 截图清单（test-shots/）

- `memory3-1-show.png` 显示态（3 星）／`memory3-2-hidden.png` 纯树（★ OFF 记忆星 3）／`memory3-3-hidden-refresh.png` 刷新后仍隐藏
- `memory3-4-reopened.png` 重开恢复／`memory3-5-card-open.png` 卡打开
- `memory3-6-count-{0,1,5,10,20}.png` 数量梯度对比
- `memory3-7-mobile-hidden.png` / `memory3-8-mobile-show.png` 移动端
- `memory3-ornaments-after.png` / `memory3-perf-{show,hide}.png` 大头仔对比 / 性能

## 5. 大头仔前后对比

本轮**未修改** `ChristmasTree.jsx` 的 Ornaments 组件与 `generateOrnamentTreePositions`（模型/造型/材质/纹理/比例/交互零改动；挂载点仅替换记忆星一行）。附当前截图 `memory3-ornaments-after.png` 与历史套件截图（`memory2-*.png` / `lyric-*.png`，Sprint 3.1 之前生成）对比：大头仔卡片/球体的数量、外观、交互一致。注：大头仔挂载位置由 `Math.random` 每次加载生成（**既有设计**，非本轮改动），故逐像素位置对比不适用，以数量/造型/材质对比为准。

## 6. 性能测试

无头 Chromium（SwiftShader 软件渲染，1280×800）：

| 场景 | 平均 FPS（4s 采样） |
|---|---|
| 20 颗星显示 | 90.1 |
| 20 颗星隐藏 | 90.1 |

两组数值相同（帧率被无头渲染 vsync 上限截住），说明 20 星渲染开销低于帧预算、无可测退化。真实 GPU 环境未测 —— **标记：真机 GPU 帧率未验证**。

## 7. 未验证项目清单

1. **真实 GPU / 真机移动端帧率**：无头软件渲染环境无法代表真机性能（上述 FPS 为同环境相对参考）。
2. **真机触摸事件**：移动端测试为 Chromium 设备模拟（390×844 视口），未在物理手机上验证。
3. **Safari / Firefox 兼容**：仅 Chrome 验证。
4. **IndexedDB 降级（localStorage 后端）路径下的显隐**：显隐与存储解耦，逻辑上不受影响，但本轮自动化跑在 IDB 后端，LS 降级路径未单独执行。

## 8. 交付物

- 代码：上表 11 个文件（新增 6 + 修改 4 + 删除 1）
- 测试：`memory3-test.mjs`（14 项）+ 回归 6 套
- 截图：12 张（见 §4）
- 本报告

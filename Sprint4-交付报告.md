# Sprint 4 交付报告 — 我的星图（回访体验）

**Git commit**：见文末 · **测试**：memory4 29/29 + 全量回归 7 套 127 断言全绿

---

## 1. 修改文件清单

| 文件 | 变更 |
|---|---|
| `src/store.js` | +`memoryMapOpen` / `memoryMapView`('map'\|'recent'\|'songs'\|'song-detail') / `memoryMapSongId`；+`openMemoryMap` / `closeMemoryMap` / `setMemoryMapView`；`openFlow` 增加互斥收口（关星图/清记忆卡残留） |
| `src/components/memory-map/MemoryMap.jsx` | **新建**：覆盖层容器（顶栏/视图切换/ESC 层级/空状态/生命周期） |
| `src/components/memory-map/MemoryMapStars.jsx` | **新建**：MAP 视图（LS 持久化确定性布局 + 星体交互 + 星尘） |
| `src/components/memory-map/MemoryMapPanel.jsx` | **新建**：Recent / Songs / Song Detail 三视图 |
| `src/index.css` | +星图样式（夜空底色/星形微光 keyframes/行列表/空状态/移动端适配） |
| `src/components/UI.jsx` | SceneActions +「✦ 我的星图 N」入口；根部挂载 `<MemoryMap />` |
| `src/components/memory-star/MemoryStarLayer.jsx` | `canInteractNow` 收口 + `!memoryMapOpen`（1 行） |
| `src/components/memory-map/MemoryMapStars.jsx` 内 `MapStar` | +`data-star-id`（测试钩子） |
| `memory4-test.mjs` | **新建**：29 断言验收套件 |

**未修改**：圣诞树粒子系统、大头仔、PhotoWall、LyricHalo、场景状态机（phase）、musicDb/memoryDb、MusicPlayer、MemoryCardModal。

## 2. 核心架构

- 星图 = **UI 状态覆盖层**（z-30，介于场景 UI z-10 与记忆卡 z-40 之间），不进 phase 状态机、不暂停音乐、关闭即恢复场景
- 记忆卡复用全局单例 MemoryCardModal：星图内点击星 = `setSelectedStarId(id)`，卡关闭自动回星图
- **ESC 层级（显式规则，非监听器碰巧）**：MemoryCardModal 的 ESC 监听仅在 `selectedStarId` 非空时注册；MemoryMap 的 ESC 监听在 `selectedStarId` 非空时显式跳过 → 任意时刻恰好一个监听器生效：卡开 → ESC 只关卡；卡关 → ESC 关星图。绝无一次关两层（T8a/b/c 验证）
- **flow 互斥**：`openMemoryMap` 关 flow 不恢复；`openFlow` 关星图并清 `selectedStarId`；空状态「创建第一颗星」走 `openFlow('song')`（T3/T4/T4b 验证）

## 3. 布局算法与稳定性（任务书 §1 修订）

**方案：localStorage 位置缓存（`xmas.memoryMapLayout`）+ starId 哈希首次定位**

1. 每颗星位置一经确定即持久化（条目 `{v:1, u, w, delay, size}`，键 = starId）——展示偏好独立存储，**IndexedDB 零改动**
2. 首次定位：FNV-1a(id) → mulberry32 候选序列（28 个候选，落在 [0.08,0.92]×[0.14,0.86] 舞台区避开 UI）；与已放置星间距 <0.095 时沿自身序列探测，全部冲突取最远候选兜底
3. 性质（全部实测验证）：
   - 同 starId 跨刷新位置一致（T12：7 星逐位一致）
   - 新增星只为自己探测，旧星逐位不动（T13：unmoved=true）
   - 删除星仅清自己条目，其余星零迁移（T14：7/7 不动，maxShift=0.000%——首版纯哈希探测方案存在删除级联 4/7 迁移，已按 §1 修订重做）
   - 20 星两两间距 ≥0.097 无重叠（T15）
- 星星不受树上显隐开关影响（T16：OFF 后星图仍可查看）

## 4. 测试结果（实际执行）

**memory4-test 29/29**：空状态+创建入口、1/7/20 星渲染、flow 互斥×3、ESC 层级×3、Recent 倒序、歌曲聚合(3/2/2)、详情+返回、刷新布局一致、增星零影响、删星零迁移、20 星无重叠、显隐解耦、场景/音乐/数据保持、性能、移动端×3、无 console 错误

**全量回归（7 套 127 断言）**：sprint1 29/29 · sprint2 18/18 · memory2 21/21 · round3 21/21（首跑遇瞬时资源冲突退出，独立重跑通过）· lyric 16/16 · lyric2 8/8 · memory3 14/14

**性能**：星图打开（20 星）期间页面合成帧率 87 FPS vs 纯场景 91 FPS（93%，无头软件渲染下测得；非真机 GPU 数据）

**大头仔**：零代码改动；前后截图对比 `memory4-0-tree-no-map.png` / `memory4-9-ornament-after.png`

## 5. 未验证事项（如实标注）

- 真机 GPU 帧率与物理手机触摸（测试为 Chromium 设备模拟）
- Safari / Firefox 浏览器（仅 Chrome）
- localStorage 不可用（隐私模式极端情况）时的降级体验（代码有 try/catch 静默重算兜底，未做专项测试）
- 星尘 twinkle 动画在低端设备的流畅度（CSS 动画，无 JS 开销，理论安全）
- >60 颗记忆星场景（store 快照渲染上限 60，星图同样消费快照；真实数据未达该量级）

## 6. 已知问题

- 无阻塞性问题。备注：星图只读，删除仍走「我的星星」面板（符合「不误删」与阶段 A 确认决策）

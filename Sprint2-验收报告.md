# Sprint 2 — Music Memory Experience MVP 验收报告

日期：2026-11-28 ｜ 提交：见 git log ｜ 环境：Chrome headless + WebGL（SwiftShader）+ IndexedDB
全部 6 套自动化测试 **131 项断言全绿**：memory2 21/21 ｜ sprint1 29/29 ｜ sprint2 18/18 ｜ round3 21/21 ｜ lyric 16/16 ｜ lyric2 8/8

## 一、验收清单逐项结果

| # | 验收项 | 结果 | 覆盖测试 |
|---|--------|------|---------|
| 1 | 完整创建流程 | ✅ | memory2 M1a-M1f（含选歌词）、sprint1 T2-T5 |
| 2 | 跳过歌词 | ✅ | sprint1 T2e-2（lyric-skip → memory）、sprint2 T1/T2 |
| 3 | 空记忆创建 | ✅ | memory2 M8（移动端不填文字直接下一步）、sprint2 T2 |
| 4 | 选择不同颜色 | ✅ | memory2 M1d（5 色板）+ M1e（ice-blue）、sprint1 T4b（star-purple） |
| 5 | 星星进入树体 | ✅ | memory2 M2a-M2c（飞行位置变化/非瞬移/跳过/停槽位） |
| 6 | 点击星星 | ✅ | memory2 M3（射线真实点击：光波+卡片+歌手+歌词）、sprint2 T6 |
| 7 | 修改记忆 | ✅ | memory2 M4a（文字+颜色编辑保存） |
| 8 | 删除星星 | ✅ | memory2 M6a、sprint2 T5b（原地二次确认） |
| 9 | 刷新后数据保留 | ✅ | memory2 M4b、sprint2 T3（IndexedDB 重载重现） |
| 10 | 导出 | ✅ | memory2 M5（CDP 下载落盘 + JSON 内容校验） |
| 11 | 导入 | ✅ | memory2 M6b/M6c（删除后导入恢复同 id 同槽位） |
| 12 | 桌面 | ✅ | memory2 M1-M7、sprint1/sprint2 全桌面套件 |
| 13 | 移动端 | ✅ | memory2 M8、sprint1 M1a-M1c、round3 M1-M3 |
| 14 | 原有功能回归 | ✅ | round3 21/21（手势/照片环/炸树）、lyric 16/16、lyric2 8/8 |

## 二、规范条款落地对照

- **三 歌曲选择**：列表含歌名+歌手（陈奕迅）、关键字搜索（歌名/歌手/slug）、最近选择置顶（localStorage，最多 3 个）；歌曲信息在 `data/songs.js` 与 UI 分离；不下载不播放商业音乐（仅环境音效）
- **四 歌词选择**：新增可选 StepLyric 步骤；跳过直达记忆编辑；点选进入选中态可再点取消；歌词来自用户提供的本地歌词文本（陈奕迅合集 txt），每歌 4 句短句
- **五 记忆编辑**：提示「这首歌让你想起了什么？（可以不写）」；上限 300 字（超长截断+计数）；可空不强制；无 AI 改写、无上传
- **六 星星颜色**：5 色 = 极光青 Aurora Cyan / 冰蓝 Ice Blue / 星云紫 Nebula Purple / 月光白 Moonlight White / 忆金 Memory Gold；选中色卡呼吸动画（2.4s，prefers-reduced-motion 关闭）；无形状编辑器
- **七 点亮动画**：总 3.2s（规范 2.5~3.5s 带内）——阶段 A（0~1s）树旁外侧聚集成形：星体由暗到亮 + 光晕云团收缩模拟粒子聚集；阶段 B 沿二次贝塞尔曲线（smoothstep 缓动）飞向树槽位，无瞬移；到位触发树体光波（复用 uClickT 波形）；完成提示=done 卡；「跳过动画，直接查看」按钮可瞬达
- **八 树上记忆星**：唯一 id（ms_时间戳_随机）；treePosition 独立存储于记录；第 3 层锥面螺旋 80 槽位与挂件三层错开（thetaOffset 2π/7 + radiusBoost）、树顶星 y=8.55 之上无槽（星 y≤7.0）、不遮挡树体主体；删除不重排、刷新不变位
- **九 点击星星**：亮度增加（emissive +1.2 渐进）+ 轻微粒子（点击光波）+ 记忆卡片：颜色星形/歌名/歌手/歌词引用/记忆文字/标签/创建日期
- **十 数据保存**：IndexedDB（xmas-memories/stars，2s 超时降级 localStorage）；记录含 id/songId/songTitle/artist/lyricText/memoryText/memoryTag/starColor/createdAt/updatedAt/visibility/everPublic/consentAt/consentVersion/treePosition；visibility 恒 private，consentAt 默认 null；无后端无上传
- **十一 数据操作**：创建/读取/编辑（卡片 ✎ 改文字+颜色）/删除（原地确认）/JSON 导出（下载）/JSON 导入（本地文件，逐条 put 幂等覆盖）
- **十二 体验约束**：四步向导非传统表单；记忆可不填；默认私有；不上传；不改写；树体/大头仔挂件/歌词光环/NEBULA/专辑 Focus 回归全绿

## 三、本次修复的问题

1. **导入提示被吞**：导出提示的 2.5s 自动清除定时器会在导入提示设置后触发，清掉新提示 → 定时器改为 ref 管理，新提示设置前先清旧定时器
2. **流程步数**：3 步 → 4 步（song → lyric → memory → customizer），步骤点/标题/防御跳转同步
3. **记忆上限**：200 → 300 字（组件、store 截断、测试断言三处同步）

## 四、截图

- `test-shots/memory2-1-lyric-step.png` — 歌词选择步骤（4 句歌词 + 跳过/下一步）
- `test-shots/memory2-2-flight.png` — 点亮动画飞行中（星星在树旁外侧成形）
- `test-shots/memory2-3-card.png` — 记忆卡片（星形/歌名/歌手/日期/歌词引用/记忆文字）
- `test-shots/memory2-4-mobile-done.png` — 移动端全流程完成态
- `test-shots/sprint2-2-tree-with-star.png` — 星星上树全景
- `test-shots/sprint2-3-nebula-with-stars.png` — 星云态记忆星环带

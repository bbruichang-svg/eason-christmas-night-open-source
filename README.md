# 🎄 Merry Christmas WebGL — 3D 交互圣诞树

一个基于 React Three Fiber 的 3D 互动网页应用：粒子圣诞树会在手势/鼠标的触发下炸开，化作环绕 25 张陈奕迅专辑封面的星云照片墙，再收回复原。

---

## 一、功能与交互

### 四个阶段（自动流转）

| 阶段 | 形态 | 说明 |
|------|------|------|
| `tree` | 粒子圣诞树 | 5200 颗绿色 GPU 粒子组成圆锥树，21 颗「大头仔」贴图球螺旋挂饰，顶部发光星 + 雪花 |
| `blooming` | 炸开过渡 | 所有粒子、装饰球、照片从树心向外爆散（GSAP 驱动） |
| `nebula` | 星云照片墙 | 粒子扩散成环形星云，25 张专辑封面拍立得悬浮在环形轨道上 |
| `collapsing` | 收缩复原 | 一切平滑收回圆锥体，回到树形态 |

### 交互方式

| 操作 | 手势 | 鼠标替代 |
|------|------|----------|
| 炸开（树形态） | ✋ 张开手掌 | 点击树体 / 右下角「炸开」按钮 |
| 水波斥力 | — | 鼠标划过树体，粒子和装饰球被推开、移开复原 |
| 旋转照片环（星云） | ✋ 张开手掌左右挥动 | 左右拖拽 |
| 聚焦照片 | — | 点击某张照片（ESC 或点空白处返回） |
| 复原（星云） | ✊ 握拳 | 右下角「复原」按钮 |

### 手势识别（右上角面板）

- 点击 **OPEN CAMERA** 开启摄像头（仅 `localhost` / https 可用），面板内实时显示手部关键点
- 手势判定带 4 帧防抖，动画播放期间忽略手势，避免状态竞态
- 摄像头拒绝 / 模型加载失败时自动降级为纯鼠标交互，不影响主流程

### UI

- 中央金色发光 Cursive 标题（Great Vibes 字体）
- 左上角：当前阶段 + 手势状态 + 操作指引
- 底部音乐播放器：旋转雪花图标 + 滚动歌名 + 呼吸光效（开源态无音频，点播放无反应；自备音频见「五、素材替换指南」）
- 全程 Bloom 辉光 + Vignette 晕影后期

---

## 二、技术栈

| 类别 | 选型 | 版本 |
|------|------|------|
| 框架 | React | 18.3.1 |
| 3D 引擎 | three + @react-three/fiber | 0.169 / 8.18.0 |
| 3D 辅助 | @react-three/drei | 9.x |
| 动画 | GSAP | 3.x |
| 状态管理 | Zustand | 4.x |
| 手势识别 | @mediapipe/tasks-vision（CDN 加载 wasm + 模型） | 0.10.15 |
| 后期处理 | @react-three/postprocessing（Bloom / Vignette） | 2.x |
| 样式 | Tailwind CSS | 3.4 |
| 构建 | Vite | 5.4 |

> ⚠️ 版本三角锁定：**React 18 ↔ fiber 8 ↔ drei 9**。升级 React 19 需同步升级 fiber 9 + drei 10，勿单独替换。

---

## 三、运行

```bash
npm install     # 首次安装依赖
npm run dev     # 启动开发服务 → http://127.0.0.1:5173
npm run build   # 生产构建（输出 dist/）
npm start       # 构建 + 启动生产服务器（含 /api/track 埋点统计）
```

### 访客统计（可选）

项目自带零依赖后端 `server/server.mjs`，提供埋点上报 `/api/track`、统计 `/api/stats`、导出 `/api/export`。不配置 Supabase 也能跑——事件只写本地 JSONL（`${TMPDIR}/eason-events/events.jsonl`），重启后清空。

如需持久化：复制 `server/runtime-config.example.json` 为 `server/runtime-config.json`，填入你自己的 Supabase 项目 URL 和 key（该文件已被 `.gitignore` 忽略，不会入库）。表结构：

```sql
create table if not exists events (
  id bigint generated always as identity primary key,
  name text not null,
  at bigint not null,
  cid text,
  ctx jsonb
);
```

也可改用环境变量 `SUPABASE_URL` / `SUPABASE_ANON_KEY`，配置文件的优先级高于环境变量。

---

## 四、代码结构

```
src/
├── App.jsx                    # 入口：Canvas + UI + HandTracker
├── store.js                   # Zustand 状态 + 共享动画对象 anim（GSAP 唯一补间目标）
├── index.css                  # Tailwind + 玻璃拟态/发光等自定义样式
├── utils/
│   └── geometry.js            # 圆锥点云 / 星云环 / 螺旋分布 / 照片槽位等数学辅助
├── components/
│   ├── Scene.jsx              # 场景容器：灯光、星空、Environment、后期处理
│   ├── ChristmasTree.jsx      # 核心：粒子 shader、装饰球、水波斥力、顶部星、雪花
│   ├── PhotoWall.jsx          # 照片墙：环形布局、宽高比适配、轮播、相机聚焦
│   ├── HandTracker.jsx        # MediaPipe 手势识别 + 摄像头面板
│   └── UI.jsx                 # 2D 界面：标题、状态指引、音乐播放器、替代按钮
└── assets/
    ├── duotouzi/              # 21 张城市「大头仔」徽章（装饰球贴图）
    └── albums/                # 25 张专辑封面（照片墙）
```

### 架构要点

- **一个 uniform 驱动四态**：`anim.progress`（0=树 ↔ 1=星云）由 GSAP 统一补间；粒子在顶点着色器内做 `mix(树位置, 星云位置, p) + 爆散过冲`，CPU 每帧成本≈0
- **大数量走 GPU，小数量走 CPU**：5200 粒子用 Points + ShaderMaterial；21 颗装饰球、25 张照片用常规 mesh 由 JS 逐帧插值
- **水波斥力**：不可见代理圆锥做 raycast 取命中点 → shader 内高斯衰减 × 正弦波纹位移；装饰球用同公式在 CPU 侧计算
- **降级兜底**：Environment HDR / 专辑封面加载失败有 ErrorBoundary 静默降级；手势不可用回退鼠标

---

## 五、素材替换指南

### 1. 装饰球（大头仔）

- 素材目录：`src/assets/duotouzi/`（圆形徽章 PNG，透明背景，每城一色）
- 替换方式：直接增删该目录图片即可，球数量随文件数自适应
- 脸的大小：`ChristmasTree.jsx` → `makeBallTexture` 中 `w * 0.3`（0.3 = 脸占球面比例，对齐实物周边样式）
- 球的大小：`Ornaments` 中 `mesh.scale.setScalar(0.17 + 0.07 * rand)`

### 2. 照片墙（专辑封面）

- 素材目录：`src/assets/albums/`（jpg，支持任意宽高比，自动适配拍立得相框）
- 相框尺寸：`PhotoWall.jsx` 顶部 `MAX_PHOTO_W / MAX_PHOTO_H`
- 槽位数：`store.js` → `PHOTO_COUNT`（需与图片数量一致）

### 3. BGM

- 播放器实现：`src/utils/songPlayer.js`（WebAudio + 频谱分析），`UI.jsx` 里由 `PLAYABLE_SONGS` 驱动曲目列表
- 开源态无音频：`public/audio/` 为空、`songs.js` 无 `audio` 字段，播放器自动降级（点播放无反应，不报错）
- 换自己的音频：把 mp3 放到 `public/audio/`，在 `src/data/songs.js` 对应曲目加 `audio: '/audio/你的文件.mp3'` 字段即可，播放器会自动把它纳入可播放列表

### 4. 粒子数量

- `App.jsx` → `<ChristmasTree count={5200} />`（低配设备可降为 2500）

---

## 六、许可证

本项目代码以 **MIT License** 开源，详见仓库根目录 [LICENSE](LICENSE)。这意味着你可以自由使用、修改、分发，仅需保留版权声明。

注意：许可证仅覆盖本项目**原创代码**；专辑封面、歌词、录音等受第三方版权保护的素材**不在仓库内**，也不包含在授权范围内。使用者需自行准备有合法使用权的素材。详见 [素材替换说明](docs/素材替换说明.md)。

---

## 七、注意事项

- **素材版权**：本仓库以 MIT 许可证开源，**不含任何受版权保护的真实素材**。`albums/`、`albums-small/` 为标注 SAMPLE ASSET 的占位封面，三个歌词 js 的歌词句子已全部占位化，`public/audio/` 不含音频——均仅用于演示界面与交互，可正常跑通。请自行准备有使用权的素材，按「五、素材替换指南」放回同名路径。`duotouzi/` 是原创简笔笑脸图形，无版权风险。详见 [素材替换说明](docs/素材替换说明.md)。
- **音乐**：开源态无音频文件，播放器自动降级（无音乐）。项目作者保留一套真实素材备份在项目外，可用 `node scripts/restore-assets.mjs` / `node scripts/strip-assets.mjs` 在真实态与开源态间切换；普通使用者按「五、素材替换指南」第 3 节自备音频即可。
- 摄像头手势需 `localhost` 或 https 环境；部署上线后需 https 才能开启摄像头
- MediaPipe 模型与 HDR 环境贴图从 CDN 加载，**首次打开需联网**；断网时手势与 HDR 自动降级
- 照片环转动与相机聚焦互斥：聚焦时环停止转动，返回后恢复

// 专辑元数据：年份与曲目均来自可核实来源（官方场次表截图 / 用户本地歌词文件名），不编造。
// 图片与 PhotoWall 共用同一 glob；顺序按 ALBUM_IDS（= 场次顺序）排序，
// 使专辑展厅环位与场次编号对应（场次 01 的专辑排在环第 1 位）。
// 注意：文件名必须从 glob 的源路径 key 取，不能用构建后的 url 反推——
// 生产构建时 Vite 会把资源重命名为「name-哈希.jpg」，从 url 取会把哈希混进专辑名，
// 并导致 SONGS_BY_ALBUM / YEAR_BY_ALBUM 按名查找失配（线上曲目与年份丢失）。
import { SONGS_BY_ALBUM } from './albumSongs.js'
import { ALBUM_IDS, LABEL_BY_ALBUM, YEAR_BY_ALBUM } from './recordingSessions.js'

const files = import.meta.glob('../assets/albums/*.jpg', { eager: true, query: '?url', import: 'default' })
// 移动端缩略图（512px WebP）：微信内置浏览器 WebGL 显存配额小，33 张原图贴图约 200MB 会把上下文挤爆白屏
const smallFiles = import.meta.glob('../assets/albums-small/*.webp', { eager: true, query: '?url', import: 'default' })
const smallUrlByName = new Map(
  Object.entries(smallFiles).map(([p, u]) => [
    decodeURIComponent(p.split('/').pop() || '').replace(/\.webp$/i, ''),
    u,
  ])
)

// 曲目数据来源：src/data/albumSongs.js（由用户本地歌词文件名生成，Node 测试可直接导入）
// 年份数据来源：recordingSessions.js 的 YEAR_BY_ALBUM（官方场次表，Node 测试可直接导入）

// 专辑 ID → 环位序号；同时作为白名单：线上沙盒若残留旧封面文件，不再进入专辑环。
const albumOrder = new Map(ALBUM_IDS.map((id, i) => [id, i]))

export const ALBUMS = Object.entries(files)
  .filter(([sourcePath]) => {
    const file = decodeURIComponent(sourcePath.split('/').pop() || '')
    const name = file.replace(/\.jpe?g$/i, '')
    return albumOrder.has(name)
  })
  .map(([sourcePath, url]) => {
    const file = decodeURIComponent(sourcePath.split('/').pop() || '')
    const name = file.replace(/\.jpe?g$/i, '')
    // 年份：优先查官方场次表年份表；文件名自带年份（如「2013 xxx」）作兜底
    const m = name.match(/^(19|20)\d{2}(?=\s|$)/)
    // 相关歌曲：来自用户提供的专辑合集目录（见 SONGS_BY_ALBUM）
    return {
      url,
      // 512px WebP 缩略图：手机端照片墙贴图用（显存 ~200MB→~35MB）；桌面端与海报仍用原图
      thumb: smallUrlByName.get(name) || null,
      name,
      year: YEAR_BY_ALBUM[name] ?? (m ? m[0] : null),
      label: LABEL_BY_ALBUM[name] || null,
      songs: SONGS_BY_ALBUM[name] || null,
    }
  })
  .sort((a, b) => albumOrder.get(a.name) - albumOrder.get(b.name))

export default ALBUMS

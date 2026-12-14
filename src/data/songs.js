/**
 * 歌曲数据：10 首（用户指定清单）。
 * 仅存歌名、歌手与确定性拼音 slug id —— 不编造年份、专辑等无来源元数据。
 * audio: 音频文件路径（public/ 下静态资源）；缺省 = 暂无音频，不进入可播放列表。
 * 开源仓库不含真实录音；如自行准备音频，放到同名路径并在对应曲目补 audio 字段即可。
 */
export const SONGS = [
  { id: 'shinian', title: '十年', artist: '陈奕迅' },
  { id: 'fushishanxia', title: '富士山下', artist: '陈奕迅' },
  { id: 'haojiubujian', title: '好久不见', artist: '陈奕迅' },
  { id: 'tuofeilun', title: '陀飞轮', artist: '陈奕迅' },
  { id: 'zuijiasunyou', title: '最佳损友', artist: '陈奕迅' },
  { id: 'putaochengshushi', title: '葡萄成熟时', artist: '陈奕迅' },
  { id: 'taotai', title: '淘汰', artist: '陈奕迅' },
  { id: 'renlairenwang', title: '人来人往', artist: '陈奕迅' },
  { id: 'shengdanjie', title: '圣诞结', artist: '陈奕迅' },
  { id: 'lonely-christmas', title: 'Lonely Christmas', artist: '陈奕迅' },
]

/** 有真音频可播放的歌曲（播放器曲目列表数据源） */
export const PLAYABLE_SONGS = SONGS.filter((s) => s.audio)

/**
 * 专辑曲目：来自 albums.js 的 SONGS_BY_ALBUM（源：用户本地歌词文件名），按专辑分组。
 * 只用于「给歌留星」选歌列表；不进 PLAYABLE_SONGS / 光环导航，避免污染原有 10 首精选。
 * id 用确定性下标 slug（不编造拼音）；同名曲目跨专辑去重，保留首次出现的专辑归属。
 */
import { SONGS_BY_ALBUM } from './albumSongs.js'

const albumTracks = []
const seenTitles = new Set()
Object.entries(SONGS_BY_ALBUM).forEach(([albumName, songs], ai) => {
  ;(songs || []).forEach((title, ti) => {
    if (seenTitles.has(title)) return
    seenTitles.add(title)
    albumTracks.push({ id: `album-${ai}-${ti}`, title, artist: '陈奕迅', album: albumName })
  })
})
export const ALBUM_SONGS = albumTracks

/**
 * 精选歌的专辑归属：从曲目表反查同名曲首次出现的专辑（不编造元数据）；
 * 两首圣诞歌在专辑目录里不存在，归入「圣诞限定」分组。
 */
const pickAlbum = {}
Object.entries(SONGS_BY_ALBUM).forEach(([album, songs]) => {
  ;(songs || []).forEach((title) => {
    if (!(title in pickAlbum)) pickAlbum[title] = album
  })
})

/** 选歌全量：10 首精选（保留原 id，歌词/音频对齐，归入各自专辑）+ 专辑曲目（按 title 去重） */
export const ALL_SONGS = [
  ...SONGS.map((s) => ({ ...s, album: pickAlbum[s.title] || '圣诞限定' })),
  ...ALBUM_SONGS.filter((s) => !SONGS.some((x) => x.title === s.title)),
]

/** 按关键字过滤（匹配歌名、歌手、专辑或 slug），空关键字返回全量 */
export function searchSongs(q) {
  const keyword = (q || '').trim().toLowerCase()
  if (!keyword) return ALL_SONGS
  return ALL_SONGS.filter(
    (s) =>
      s.title.toLowerCase().includes(keyword) ||
      s.artist.toLowerCase().includes(keyword) ||
      (s.album || '').toLowerCase().includes(keyword) ||
      s.id.includes(keyword)
  )
}

/** 按 id 查全量歌曲（store 保存/最近选择用） */
export function findSong(id) {
  return ALL_SONGS.find((s) => s.id === id) || null
}

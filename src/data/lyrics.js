/**
 * 歌词数据：Lyric Halo 歌词光环的数据源（数据与渲染分离）。
 *
 * ★ 占位说明 ★
 * 本开源仓库不含真实歌词：所有 text 均为占位句，仅保留 songId / ring / 句数结构供渲染演示。
 * 想恢复真实内容：按 docs/素材替换说明.md 把同名文件放回即可（结构不变，直接覆盖）。
 *
 * 结构约定：
 * - songId 对齐 data/songs.js 的 SONGS（songTitle 运行时从 SONGS 查，不双份维护）
 * - 每首 4 句，ring: 'inner'（主带大字）| 'outer'（回声带小字）
 * - 渲染层把句子首尾相连平铺成缎带长条贴图（连续文字带形态）
 */
import { ALL_SONGS } from './songs.js'
import { ALBUM_LYRICS } from './albumLyrics.js'

const LYRIC_SOURCE = [
  {
    songId: 'shinian',
    lyrics: [
      { id: 'sn-1', text: '这是占位歌词请自行替换', ring: 'inner' },
      { id: 'sn-2', text: '这是占位歌词请自行替换', ring: 'outer' },
      { id: 'sn-3', text: '这是占位歌词请自行替换', ring: 'inner' },
      { id: 'sn-4', text: '这是占位歌词请自行替换', ring: 'outer' },
    ],
  },
  {
    songId: 'fushishanxia',
    lyrics: [
      { id: 'fs-1', text: '这是占位歌词请自行替换', ring: 'inner' },
      { id: 'fs-2', text: '这是占位歌词请自行替换', ring: 'outer' },
      { id: 'fs-3', text: '这是占位歌词请自行替换', ring: 'inner' },
      { id: 'fs-4', text: '这是占位歌词请自行替换', ring: 'outer' },
    ],
  },
  {
    songId: 'haojiubujian',
    lyrics: [
      { id: 'hj-1', text: '这是占位歌词请自行替换', ring: 'inner' },
      { id: 'hj-2', text: '这是占位歌词请自行替换', ring: 'outer' },
      { id: 'hj-3', text: '这是占位歌词请自行替换', ring: 'inner' },
      { id: 'hj-4', text: '这是占位歌词请自行替换', ring: 'outer' },
    ],
  },
  {
    songId: 'tuofeilun',
    lyrics: [
      { id: 'tf-1', text: '这是占位歌词请自行替换', ring: 'inner' },
      { id: 'tf-2', text: '这是占位歌词请自行替换', ring: 'outer' },
      { id: 'tf-3', text: '这是占位歌词请自行替换', ring: 'inner' },
      { id: 'tf-4', text: '这是占位歌词请自行替换', ring: 'outer' },
    ],
  },
  {
    songId: 'zuijiasunyou',
    lyrics: [
      { id: 'zj-1', text: '这是占位歌词请自行替换', ring: 'inner' },
      { id: 'zj-2', text: '这是占位歌词请自行替换', ring: 'outer' },
      { id: 'zj-3', text: '这是占位歌词请自行替换', ring: 'inner' },
      { id: 'zj-4', text: '这是占位歌词请自行替换', ring: 'outer' },
    ],
  },
  {
    songId: 'putaochengshushi',
    lyrics: [
      { id: 'pt-1', text: '这是占位歌词请自行替换', ring: 'inner' },
      { id: 'pt-2', text: '这是占位歌词请自行替换', ring: 'outer' },
      { id: 'pt-3', text: '这是占位歌词请自行替换', ring: 'inner' },
      { id: 'pt-4', text: '这是占位歌词请自行替换', ring: 'outer' },
    ],
  },
  {
    songId: 'taotai',
    lyrics: [
      { id: 'tt-1', text: '这是占位歌词请自行替换', ring: 'inner' },
      { id: 'tt-2', text: '这是占位歌词请自行替换', ring: 'outer' },
      { id: 'tt-3', text: '这是占位歌词请自行替换', ring: 'inner' },
      { id: 'tt-4', text: '这是占位歌词请自行替换', ring: 'outer' },
    ],
  },
  {
    songId: 'renlairenwang',
    lyrics: [
      { id: 'rl-1', text: '这是占位歌词请自行替换', ring: 'inner' },
      { id: 'rl-2', text: '这是占位歌词请自行替换', ring: 'outer' },
      { id: 'rl-3', text: '这是占位歌词请自行替换', ring: 'inner' },
      { id: 'rl-4', text: '这是占位歌词请自行替换', ring: 'outer' },
    ],
  },
  {
    songId: 'shengdanjie',
    lyrics: [
      { id: 'sdj-1', text: '这是占位歌词请自行替换', ring: 'inner' },
      { id: 'sdj-2', text: '这是占位歌词请自行替换', ring: 'outer' },
      { id: 'sdj-3', text: '这是占位歌词请自行替换', ring: 'inner' },
      { id: 'sdj-4', text: '这是占位歌词请自行替换', ring: 'outer' },
    ],
  },
  {
    songId: 'lonely-christmas',
    lyrics: [
      { id: 'lc-1', text: '这是占位歌词请自行替换', ring: 'inner' },
      { id: 'lc-2', text: '这是占位歌词请自行替换', ring: 'outer' },
      { id: 'lc-3', text: '这是占位歌词请自行替换', ring: 'inner' },
      { id: 'lc-4', text: '这是占位歌词请自行替换', ring: 'outer' },
    ],
  },
]

/**
 * 歌词全量：10 首精选（手写短句）+ 260 首专辑曲目（从用户本地歌词文件生成）。
 * songTitle 运行时从 ALL_SONGS 查（不双份维护）；未知 id 回退 null。
 */
const LYRICS = [...LYRIC_SOURCE, ...ALBUM_LYRICS].map((s) => {
  const song = ALL_SONGS.find((x) => x.id === s.songId)
  return { ...s, songTitle: song?.title || s.songTitle || null }
})

export { LYRICS }

/** 按歌 id 取一首；未知 id 回退第一首有词的；全空返回 null */
export function getLyricSong(songId) {
  return LYRICS.find((s) => s.songId === songId) || LYRICS[0] || null
}

/**
 * 把该歌的句子按 ring 分组后 round-robin 复读填充到目标段数，
 * 返回渲染槽位（theta 均布；外环相位错开 π/6 避免两层文字同角度重叠）。
 * segTargets: { inner: n, outer: m }（移动端由组件传减半值）
 */
const RING_PHASE = { inner: 0, outer: Math.PI / 6 }

export function buildRingSlots(songId, segTargets = { inner: 4, outer: 6 }) {
  const song = getLyricSong(songId)
  if (!song) return []
  const slots = []
  for (const ring of ['inner', 'outer']) {
    const pool = song.lyrics.filter((l) => l.ring === ring || !l.ring)
    if (pool.length === 0) continue
    const target = Math.max(1, segTargets[ring] || 4)
    for (let k = 0; k < target; k++) {
      const lyric = pool[k % pool.length]
      slots.push({
        slotId: `${lyric.id}#${k}`,
        lyricId: lyric.id,
        text: lyric.text,
        ring,
        ringIndex: k,
        segCount: target,
        theta: (k / target) * Math.PI * 2 + RING_PHASE[ring],
      })
    }
  }
  return slots
}

/**
 * 圣诞歌词缎带数据源（悬浮歌词专用，与 data/lyrics.js 记忆流程数据分离）。
 *
 * ★ 占位说明 ★
 * 本开源仓库不含真实歌词：所有 text 均为占位句，仅保留 songId / songTitle /
 * ring / 句数结构供渲染演示。想恢复真实内容见 docs/素材替换说明.md。
 *
 * 结构约定（对齐 lyrics.js）：
 * - songId / songTitle 自含（悬浮歌词独立于 data/songs.js 的 8 首清单）
 * - 每首 8 句，ring: 'inner'（主带大字）| 'outer'（回声带小字）
 * - 渲染层把句子首尾相连平铺成缎带长条贴图（连续文字带形态）
 */
export const RIBBON_SETS = [
  {
    songId: 'lonely-christmas',
    songTitle: 'Lonely Christmas',
    lyrics: [
      { id: 'lc-1', text: '这是占位歌词请自行替换', ring: 'inner' },
      { id: 'lc-2', text: '这是占位歌词请自行替换', ring: 'inner' },
      { id: 'lc-3', text: '这是占位歌词请自行替换', ring: 'inner' },
      { id: 'lc-4', text: '这是占位歌词请自行替换', ring: 'inner' },
      { id: 'lc-5', text: '这是占位歌词请自行替换', ring: 'outer' },
      { id: 'lc-6', text: '这是占位歌词请自行替换', ring: 'outer' },
      { id: 'lc-7', text: '这是占位歌词请自行替换', ring: 'outer' },
      { id: 'lc-8', text: '这是占位歌词请自行替换', ring: 'outer' },
    ],
  },
  {
    songId: 'shengdanjie',
    songTitle: '圣诞结',
    lyrics: [
      { id: 'sj-1', text: '这是占位歌词请自行替换', ring: 'inner' },
      { id: 'sj-2', text: '这是占位歌词请自行替换', ring: 'inner' },
      { id: 'sj-3', text: '这是占位歌词请自行替换', ring: 'inner' },
      { id: 'sj-4', text: '这是占位歌词请自行替换', ring: 'inner' },
      { id: 'sj-5', text: '这是占位歌词请自行替换', ring: 'outer' },
      { id: 'sj-6', text: '这是占位歌词请自行替换', ring: 'outer' },
      { id: 'sj-7', text: '这是占位歌词请自行替换', ring: 'outer' },
      { id: 'sj-8', text: '这是占位歌词请自行替换', ring: 'outer' },
    ],
  },
]

/** 按 id 取一组；未知 id 回退第一组；全空返回 null */
export function getRibbonSet(songId) {
  // 严格匹配：未知 id 返回 null（由 LyricHalo 回退到 data/lyrics.js 的经典歌词源）。
  // 不得静默回退第一组——否则非圣诞歌会被错画成圣诞歌词，且经典歌光环失效。
  return RIBBON_SETS.find((s) => s.songId === songId) || null
}

export default RIBBON_SETS

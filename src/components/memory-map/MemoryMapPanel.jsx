import { useStore } from '../../store'
import { starColorByKey } from '../../data/starColors'
import { STAR_CLIP } from '../flow/StepCustomizer'

/**
 * MemoryMapPanel：星图的浏览视图（Sprint 4 §3.4）。
 * - recent：按 createdAt 倒序（memoryStars 快照本身即 createdAt 降序，直接消费）
 * - songs：按 songId 聚合（歌名优先记录自带 songTitle，导入旧数据兜底）
 * - song-detail：单首歌的记忆列表（从 songs 视图点入）
 * 只读回顾：点击条目 = setSelectedStarId → 记忆卡；不改任何数据。
 */

function fmtDate(ts) {
  const d = new Date(ts)
  return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`
}

/** 星形色点（行内小装饰） */
function StarDot({ colorKey }) {
  const c = starColorByKey(colorKey)
  return (
    <span
      aria-hidden
      className="mm-row__dot"
      style={{ clipPath: STAR_CLIP, background: c.hex, filter: `drop-shadow(0 0 4px ${c.hex}55)` }}
    />
  )
}

/** 行按钮：点击打开对应记忆卡 */
function MemoryRow({ star }) {
  const setSelectedStarId = useStore((s) => s.setSelectedStarId)
  const excerpt = star.memoryText
    ? star.memoryText.length > 24
      ? star.memoryText.slice(0, 24) + '…'
      : star.memoryText
    : star.lyricText || '（没有留下文字）'
  return (
    <li>
      <button
        data-testid="mm-row"
        onClick={() => setSelectedStarId(star.id)}
        className="mm-row"
        aria-label={`打开记忆：${star.songTitle}`}
      >
        <StarDot colorKey={star.starColor} />
        <span className="mm-row__date">{fmtDate(star.createdAt)}</span>
        <span className="mm-row__song">{star.songTitle}</span>
        <span className="mm-row__excerpt">{excerpt}</span>
      </button>
    </li>
  )
}

/** 最近记忆（createdAt 倒序） */
export function RecentView({ stars }) {
  return (
    <div data-testid="mm-recent">
      <p className="mm-view-hint">按时间倒序 · 共 {stars.length} 颗</p>
      <ul className="mm-list">
        {stars.map((s) => (
          <MemoryRow key={s.id} star={s} />
        ))}
      </ul>
    </div>
  )
}

/** 按歌曲聚合 */
export function SongsView({ stars }) {
  const setMemoryMapView = useStore((s) => s.setMemoryMapView)
  const groups = []
  const byId = new Map()
  for (const s of stars) {
    const key = s.songId || s.songTitle || '未知歌曲'
    if (!byId.has(key)) {
      const g = { key, songTitle: s.songTitle || key, stars: [] }
      byId.set(key, g)
      groups.push(g)
    }
    byId.get(key).stars.push(s)
  }
  // 聚合内按时间倒序；组间按最近一颗星的时间倒序
  groups.forEach((g) => g.stars.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)))
  groups.sort((a, b) => (b.stars[0]?.createdAt || 0) - (a.stars[0]?.createdAt || 0))

  return (
    <div data-testid="mm-songs">
      <p className="mm-view-hint">
        {groups.length} 首歌 · {stars.length} 颗星
      </p>
      <ul className="mm-list">
        {groups.map((g) => (
          <li key={g.key}>
            <button
              data-testid="mm-song-row"
              onClick={() => setMemoryMapView('song-detail', g.key)}
              className="mm-row"
              aria-label={`查看 ${g.songTitle} 的记忆`}
            >
              <span className="mm-row__dots" aria-hidden>
                {g.stars.slice(0, 4).map((s) => (
                  <StarDot key={s.id} colorKey={s.starColor} />
                ))}
              </span>
              <span className="mm-row__song">{g.songTitle}</span>
              <span className="mm-row__excerpt">{g.stars.length} 颗记忆星</span>
              <span className="mm-row__chevron" aria-hidden>
                ›
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** 歌曲详情：某首歌的全部记忆 */
export function SongDetailView({ stars, songId, songTitle }) {
  const setMemoryMapView = useStore((s) => s.setMemoryMapView)
  const list = stars.filter((s) => (s.songId || s.songTitle || '未知歌曲') === songId)
  list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
  return (
    <div data-testid="mm-song-detail">
      <button className="mm-back" onClick={() => setMemoryMapView('songs')} data-testid="mm-songs-back">
        ‹ 返回歌曲列表
      </button>
      <p className="mm-view-hint">
        《{songTitle}》· {list.length} 颗记忆星
      </p>
      <ul className="mm-list">
        {list.map((s) => (
          <MemoryRow key={s.id} star={s} />
        ))}
      </ul>
    </div>
  )
}

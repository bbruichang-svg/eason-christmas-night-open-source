import { useMemo, useState } from 'react'
import { useStore } from '../../store'
import { searchSongs } from '../../data/songs'

/** 第一步：搜索并选择一首歌（可 toggle 取消 / 重选）；展示歌手与最近选择 */
export default function StepSong() {
  const draft = useStore((s) => s.draft)
  const setFlow = useStore((s) => s.setFlow)
  const updateDraft = useStore((s) => s.updateDraft)
  const recordRecentSong = useStore((s) => s.recordRecentSong)
  const getRecentSongs = useStore((s) => s.getRecentSongs)
  const [q, setQ] = useState('')
  const results = useMemo(() => searchSongs(q), [q])
  // 空搜索时展示最近选择（取一次快照即可；pick 后下次打开流程自然刷新）
  const recent = useMemo(() => (q.trim() ? [] : getRecentSongs()), [q])

  const pick = (song) => {
    if (draft.songId === song.id) {
      updateDraft({ songId: null, songTitle: null })
    } else {
      updateDraft({ songId: song.id, songTitle: song.title })
      recordRecentSong(song.id)
    }
  }

  const row = (song) => {
    const selected = draft.songId === song.id
    return (
      <button
        onClick={() => pick(song)}
        className={`w-full rounded-xl border px-4 py-2.5 text-left text-sm transition ${
          selected
            ? 'border-[#C6A96B]/70 bg-[#3A2E1A]/50 text-[#E6EEF5]'
            : 'border-white/10 text-[#A9B4D0] hover:border-[#56D0DC]/30 hover:bg-white/5 hover:text-[#E6EEF5]'
        }`}
        data-testid={`song-${song.id}`}
      >
        <span className="mr-2 text-xs opacity-70">♪</span>
        {song.title}
        <span className="ml-2 text-xs opacity-60">{song.artist}</span>
        {selected && <span className="float-right text-xs text-[#C6A96B]">✓</span>}
      </button>
    )
  }

  // 按专辑分组：所有曲目都有专辑归属（精选歌已归入各自专辑，两首圣诞歌归「圣诞限定」）。
  // 搜索时只在匹配结果内分组，空组不渲染。
  const groups = useMemo(() => {
    const map = new Map()
    results.forEach((s) => {
      const key = s.album || '圣诞限定'
      if (!map.has(key)) map.set(key, [])
      map.get(key).push(s)
    })
    // 「圣诞限定」置顶，其余按专辑名排序
    return [...map.entries()].sort((a, b) =>
      a[0] === '圣诞限定' ? -1 : b[0] === '圣诞限定' ? 1 : a[0].localeCompare(b[0], 'zh-CN')
    )
  }, [results])

  return (
    // flex-1 + min-h-0：跟随弹窗 max-h 收缩（h-full 在 max-height 容器下会按内容撑开，
    // 曲目扩到 270 首后会把「下一步」顶出屏幕）；列表内部单滚动，按钮固定底部。
    <div className="flex min-h-0 flex-1 flex-col">
      <input
        className="flow-input shrink-0"
        placeholder="搜索歌名或歌手…"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        data-testid="song-search"
      />
      <ul
        className="mt-3 min-h-0 flex-1 space-y-1.5 overflow-y-auto"
        data-testid="song-list"
      >
        {recent.length > 0 && (
          <li>
            <p className="mb-1 mt-1 text-[10px] tracking-[0.2em] text-[#C6A96B]/80" data-testid="recent-label">
              最近选择
            </p>
            <ul className="space-y-1.5">{recent.map((s) => <li key={`r-${s.id}`}>{row(s)}</li>)}</ul>
            <p className="mb-1 mt-3 text-[10px] tracking-[0.2em] text-[#A9B4D0]/50">全部歌曲</p>
          </li>
        )}
        {groups.map(([album, songs]) => (
          <li key={album}>
            <p className="mb-1 mt-3 text-[10px] tracking-[0.2em] text-[#C6A96B]/80">{album}</p>
            <ul className="space-y-1.5">
              {songs.map((song) => <li key={song.id}>{row(song)}</li>)}
            </ul>
          </li>
        ))}
        {results.length === 0 && (
          <p className="py-8 text-center text-xs text-[#A9B4D0]/60" data-testid="song-empty">
            没有找到这首歌
          </p>
        )}
      </ul>
      <button
        onClick={() => setFlow('lyric')}
        disabled={!draft.songId}
        className="cta-btn cta-btn--primary mt-4 w-full shrink-0 justify-center disabled:pointer-events-none disabled:opacity-40"
        data-testid="song-next"
      >
        下一步
      </button>
    </div>
  )
}

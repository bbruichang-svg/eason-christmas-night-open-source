import { useStore, uiVis } from '../store'
import { SONGS } from '../data/songs'

/**
 * 歌词聚焦卡（Sprint 3）：点击树上歌词进入聚焦态时显示。
 * 内容：当前歌名 + 上一首/下一首 + 歌名点选列表 + 关闭。
 * 歌单为 SONGS 全量（10 首）；圣诞歌的光环缎带走 christmas-lyrics 丰富版（LyricHalo 双源回退）。
 * 切歌即退聚焦但光环保持（setLyricSongId 内置清 lyricFocus，旧词淡出→新词淡入）。
 * 视觉复用 modal-card / ambient-player 玻璃语言，禁霓虹。
 */
export default function LyricFocusCard() {
  const phase = useStore((s) => s.phase)
  const focusIndex = useStore((s) => s.focusIndex)
  const lyricFocus = useStore((s) => s.lyricFocus)
  const lyricSongId = useStore((s) => s.lyricSongId)
  const setLyricSongId = useStore((s) => s.setLyricSongId)
  const setLyricFocus = useStore((s) => s.setLyricFocus)
  const vis = uiVis(phase, focusIndex, lyricFocus)
  if (!vis.lyricCard) return null

  const song = SONGS.find((s) => s.id === lyricSongId) || SONGS[0]
  const idx = SONGS.findIndex((s) => s.id === lyricSongId)
  const prev = () => setLyricSongId(SONGS[(idx - 1 + SONGS.length) % SONGS.length].id)
  const next = () => setLyricSongId(SONGS[(idx + 1) % SONGS.length].id)

  return (
    <div
      data-testid="lyric-focus-card"
      className="modal-card absolute z-20 w-[min(92vw,340px)] rounded-3xl p-5"
      style={{ bottom: 'calc(76px + env(safe-area-inset-bottom))' }}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex items-center justify-between">
        <div>
          <p className="text-[10px] tracking-[0.3em] text-[#C6A96B]/80">LYRIC HALO</p>
          <p data-testid="lyric-focus-song" className="mt-1 font-serif text-lg text-[#E6EEF5]">
            {song?.title}
          </p>
        </div>
        <button
          data-testid="lyric-close"
          onClick={() => setLyricFocus(null)}
          className="flex h-7 w-7 items-center justify-center rounded-full text-[#A9B4D0] transition hover:bg-white/10 hover:text-[#E6EEF5]"
          aria-label="退出歌词聚焦"
        >
          ✕
        </button>
      </div>

      <div className="mt-3 flex items-center gap-2">
        <button
          data-testid="lyric-prev"
          onClick={prev}
          className="action-btn px-3 py-1.5 text-xs"
        >
          ‹ 上一首
        </button>
        <button
          data-testid="lyric-next"
          onClick={next}
          className="action-btn px-3 py-1.5 text-xs"
        >
          下一首 ›
        </button>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-1.5">
        {SONGS.map((s) => (
          <button
            key={s.id}
            data-testid={`lyric-song-${s.id}`}
            onClick={() => setLyricSongId(s.id)}
            className={`rounded-full px-3 py-1.5 text-xs transition ${
              s.id === lyricSongId
                ? 'bg-[#2BA8B8]/40 text-[#E6EEF5]'
                : 'text-[#A9B4D0] hover:bg-white/10'
            }`}
          >
            {s.title}
          </button>
        ))}
      </div>
    </div>
  )
}

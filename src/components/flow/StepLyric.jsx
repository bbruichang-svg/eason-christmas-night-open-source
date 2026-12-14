import { useEffect } from 'react'
import { useStore } from '../../store'
import { LYRICS, getLyricSong } from '../../data/lyrics'

/**
 * 第二步：歌词选择（可选）。
 * - 展示当前选中歌的歌词短句（数据来自 data/lyrics.js，用户提供本地文本）
 * - 点击句子进入选中态，再点一次取消
 * - 「跳过」直接进入记忆编辑（规范：歌词选择是可选步骤）
 */
export default function StepLyric() {
  const draft = useStore((s) => s.draft)
  const setFlow = useStore((s) => s.setFlow)
  const updateDraft = useStore((s) => s.updateDraft)
  // 精确匹配：专辑曲目大多无歌词数据，不能走 getLyricSong 的回退（会错显「十年」歌词）
  const hasLyrics = LYRICS.some((s) => s.songId === draft.songId)
  const song = hasLyrics ? getLyricSong(draft.songId) : null

  // 防御：未选歌不允许停留在本步
  useEffect(() => {
    if (!draft.songId) setFlow('song')
  }, [draft.songId, setFlow])

  // 无歌词数据：展示提示，保留「跳过」继续写记忆（不编造歌词）
  if (!song) {
    return (
      <div className="flex flex-col">
        <div className="mb-3 flex items-center justify-between rounded-xl bg-white/5 px-3.5 py-2.5">
          <span className="text-sm text-[#E6EEF5]">♪ {draft.songTitle}</span>
          <button onClick={() => setFlow('song')} className="text-xs text-[#C6A96B] transition hover:text-[#E8D9AE]" data-testid="lyric-repick">重选</button>
        </div>
        <div className="rounded-xl border border-white/10 px-4 py-8 text-center" data-testid="lyric-none">
          <p className="text-sm text-[#A9B4D0]">这首歌暂无歌词短句</p>
          <p className="mt-1 text-xs text-[#A9B4D0]/60">可以直接跳过，继续写下你的记忆</p>
        </div>
        <div className="mt-5 flex gap-2">
          <button onClick={() => setFlow('song')} className="cta-btn flex-1 justify-center" data-testid="lyric-back">上一步</button>
          <button onClick={() => setFlow('memory')} className="cta-btn cta-btn--primary flex-1 justify-center" data-testid="lyric-next">下一步</button>
        </div>
      </div>
    )
  }

  const pick = (text) => {
    updateDraft({ lyricText: draft.lyricText === text ? null : text })
  }

  return (
    <div className="flex flex-col">
      {/* 歌名回显 + 重选 */}
      <div className="mb-3 flex items-center justify-between rounded-xl bg-white/5 px-3.5 py-2.5">
        <span className="text-sm text-[#E6EEF5]">
          ♪ {draft.songTitle}
          <span className="ml-2 text-xs text-[#A9B4D0]/70">{song.songTitle ? '' : ''}</span>
        </span>
        <button
          onClick={() => setFlow('song')}
          className="text-xs text-[#C6A96B] transition hover:text-[#E8D9AE]"
          data-testid="lyric-repick"
        >
          重选
        </button>
      </div>

      <p className="mb-2 text-xs text-[#A9B4D0]/80">选一句最有感触的歌词（可不选）</p>

      <ul className="space-y-1.5" data-testid="lyric-list">
        {song.lyrics.map((l) => {
          const selected = draft.lyricText === l.text
          return (
            <li key={l.id}>
              <button
                onClick={() => pick(l.text)}
                className={`w-full rounded-xl border px-4 py-2.5 text-left text-sm leading-relaxed transition ${
                  selected
                    ? 'border-[#C6A96B]/70 bg-[#3A2E1A]/50 text-[#E6EEF5]'
                    : 'border-white/10 text-[#A9B4D0] hover:border-[#56D0DC]/30 hover:bg-white/5 hover:text-[#E6EEF5]'
                }`}
                data-testid={`lyric-item-${l.id}`}
              >
                {l.text}
                {selected && <span className="float-right text-xs text-[#C6A96B]">✓</span>}
              </button>
            </li>
          )
        })}
      </ul>

      <div className="mt-5 flex gap-2">
        <button onClick={() => setFlow('song')} className="cta-btn flex-1 justify-center" data-testid="lyric-back">
          上一步
        </button>
        <button
          onClick={() => updateDraft({ lyricText: null }) || setFlow('memory')}
          className="cta-btn flex-1 justify-center"
          data-testid="lyric-skip"
        >
          跳过
        </button>
        <button
          onClick={() => setFlow('memory')}
          className="cta-btn cta-btn--primary flex-1 justify-center"
          data-testid="lyric-next"
        >
          下一步
        </button>
      </div>
    </div>
  )
}

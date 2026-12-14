import { useEffect } from 'react'
import { useStore } from '../../store'

export const MAX_LEN = 300

/** 记忆标签（单选可取消）；StepCustomizer 摘要复用 */
export const TAGS = [
  { key: 'person', label: '想念的人' },
  { key: 'city', label: '一座城市' },
  { key: 'youth', label: '青春岁月' },
  { key: 'concert', label: '演唱会' },
  { key: 'self', label: '送给自己' },
  { key: 'other', label: '其他' },
]

/** 第二步：写下这段记忆（可空）+ 可选标签 */
export default function StepMemory() {
  const draft = useStore((s) => s.draft)
  const setFlow = useStore((s) => s.setFlow)
  const updateDraft = useStore((s) => s.updateDraft)

  // 防御：未选歌不允许停留在本步
  useEffect(() => {
    if (!draft.songId) setFlow('song')
  }, [draft.songId, setFlow])

  const text = draft.memoryText || ''

  return (
    <div className="flex flex-col">
      {/* 歌名 + 已选歌词回显 + 重选 */}
      <div className="mb-3 rounded-xl bg-white/5 px-3.5 py-2.5">
        <div className="flex items-center justify-between">
          <span className="text-sm text-[#E6EEF5]">♪ {draft.songTitle}</span>
          <button
            onClick={() => setFlow('song')}
            className="text-xs text-[#C6A96B] transition hover:text-[#E8D9AE]"
            data-testid="memory-repick"
          >
            重选
          </button>
        </div>
        {draft.lyricText && (
          <p className="mt-1.5 text-xs italic text-[#A9B4D0]/80" data-testid="memory-lyric">
            「{draft.lyricText}」
            <button
              onClick={() => updateDraft({ lyricText: null }) || setFlow('lyric')}
              className="ml-2 not-italic text-[#C6A96B] transition hover:text-[#E8D9AE]"
              data-testid="memory-lyric-remove"
            >
              改选
            </button>
          </p>
        )}
      </div>

      <textarea
        className="flow-input h-28"
        placeholder="这首歌让你想起了什么？（可以不写）"
        maxLength={MAX_LEN}
        value={text}
        onChange={(e) => updateDraft({ memoryText: e.target.value.slice(0, MAX_LEN) })}
        data-testid="memory-text"
      />
      <p className="mt-1 self-end text-[10px] tabular-nums text-[#A9B4D0]/60" data-testid="memory-count">
        {text.length}/{MAX_LEN}
      </p>

      {/* 标签：单选可取消 */}
      <div className="mt-2 flex flex-wrap gap-2">
        {TAGS.map((t) => {
          const on = draft.memoryTag === t.key
          return (
            <button
              key={t.key}
              onClick={() => updateDraft({ memoryTag: on ? null : t.key })}
              className={`rounded-full border px-3 py-1.5 text-xs transition ${
                on
                  ? 'border-[#C6A96B]/70 bg-[#3A2E1A]/50 text-[#E8D9AE]'
                  : 'border-white/10 text-[#A9B4D0] hover:border-[#56D0DC]/30 hover:text-[#E6EEF5]'
              }`}
              data-testid={`tag-${t.key}`}
            >
              {t.label}
            </button>
          )
        })}
      </div>

      <div className="mt-5 flex gap-2">
        <button onClick={() => setFlow('lyric')} className="cta-btn flex-1 justify-center" data-testid="memory-back">
          上一步
        </button>
        <button
          onClick={() => setFlow('customizer')}
          className="cta-btn cta-btn--primary flex-1 justify-center"
          data-testid="memory-next"
        >
          下一步
        </button>
      </div>
    </div>
  )
}

import { useEffect, useState } from 'react'
import { useStore, MEMORY_MAX_LEN } from '../store'
import { starColorByKey, STAR_COLORS } from '../data/starColors'
import { TAGS } from './flow/StepMemory'
import { STAR_CLIP } from './flow/StepCustomizer'

/** 日期格式化：2026年12月24日 */
function formatDate(ts) {
  const d = new Date(ts)
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`
}

/**
 * 记忆卡片：点击树上的用户星星弹出（selectedStarId 驱动）。
 * 展示：颜色星形 / 歌名 / 歌手 / 已选歌词 / 记忆文字 / 标签 / 创建日期。
 * 编辑态（Sprint 2）：修改记忆文字与星星颜色，保存走 store.updateStar。
 */
export default function MemoryCardModal() {
  const selectedStarId = useStore((s) => s.selectedStarId)
  const stars = useStore((s) => s.memoryStars)
  const setSelectedStarId = useStore((s) => s.setSelectedStarId)
  const updateStar = useStore((s) => s.updateStar)
  const record = selectedStarId ? stars.find((r) => r.id === selectedStarId) : null
  const [editing, setEditing] = useState(false)
  const [editText, setEditText] = useState('')
  const [editColor, setEditColor] = useState(null)
  const [saved, setSaved] = useState(false)

  // ESC 关闭；切换目标星时复位编辑态
  useEffect(() => {
    setEditing(false)
    setSaved(false)
  }, [selectedStarId])
  useEffect(() => {
    if (!selectedStarId) return
    const onKey = (e) => {
      if (e.key === 'Escape') setSelectedStarId(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selectedStarId, setSelectedStarId])

  if (!selectedStarId || !record) return null

  const hex = starColorByKey(record.starColor).hex
  const tagLabel = TAGS.find((t) => t.key === record.memoryTag)?.label
  const hasText = (record.memoryText || '').length > 0

  const startEdit = () => {
    setEditText(record.memoryText || '')
    setEditColor(record.starColor)
    setSaved(false)
    setEditing(true)
  }
  const saveEdit = async () => {
    await updateStar(record.id, { memoryText: editText, starColor: editColor || record.starColor })
    setEditing(false)
    setSaved(true)
    setTimeout(() => setSaved(false), 1800)
  }

  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-center md:items-center"
      onClick={() => setSelectedStarId(null)}
      data-testid="memory-card"
    >
      <div className="modal-mask absolute inset-0" />
      <div
        className="modal-card relative w-full max-w-sm rounded-t-3xl p-6 pb-8 md:rounded-3xl md:pb-6"
        style={{ marginBottom: 'env(safe-area-inset-bottom)' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* 移动端 Bottom Sheet 把手 */}
        <div
          className="mx-auto mb-4 h-1 w-10 rounded-full bg-white/15 md:hidden"
          onClick={() => setSelectedStarId(null)}
        />
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-serif text-lg text-[#E6EEF5]">一颗星星的记忆</h2>
          <div className="flex items-center gap-1.5">
            {!editing && (
              <button
                onClick={startEdit}
                className="flex h-7 w-7 items-center justify-center rounded-full text-[#A9B4D0] transition hover:bg-white/10 hover:text-[#E6EEF5]"
                aria-label="编辑记忆"
                data-testid="card-edit"
              >
                ✎
              </button>
            )}
            <button
              onClick={() => setSelectedStarId(null)}
              className="flex h-7 w-7 items-center justify-center rounded-full text-[#A9B4D0] transition hover:bg-white/10 hover:text-[#E6EEF5]"
              aria-label="关闭"
              data-testid="card-close"
            >
              ✕
            </button>
          </div>
        </div>

        <div className="flex flex-col items-center">
          <span
            className="mb-3 block h-12 w-12"
            style={{
              clipPath: STAR_CLIP,
              background: starColorByKey(editing ? editColor : record.starColor).hex,
              filter: `drop-shadow(0 0 12px ${starColorByKey(editing ? editColor : record.starColor).hex}66)`,
              transition: 'background 300ms ease',
            }}
            aria-hidden
            data-testid="card-star"
          />
          <p className="font-serif text-base text-[#E6EEF5]" data-testid="card-song">
            《{record.songTitle}》
          </p>
          {record.artist && (
            <p className="mt-0.5 text-xs text-[#A9B4D0]/80" data-testid="card-artist">
              {record.artist}
            </p>
          )}
          <p className="mt-1 text-[10px] tracking-[0.2em] text-[#C6A96B]/80" data-testid="card-date">
            {formatDate(record.createdAt)}
          </p>
        </div>

        {editing ? (
          /* —— 编辑态：改记忆文字 + 改颜色 —— */
          <div className="mt-4">
            <textarea
              className="flow-input h-28"
              maxLength={MEMORY_MAX_LEN}
              value={editText}
              onChange={(e) => setEditText(e.target.value.slice(0, MEMORY_MAX_LEN))}
              placeholder="这首歌让你想起了什么？（可以不写）"
              data-testid="card-edit-text"
            />
            <p className="mt-1 self-end text-right text-[10px] tabular-nums text-[#A9B4D0]/60">
              {editText.length}/{MEMORY_MAX_LEN}
            </p>
            <div className="mt-2 flex justify-center gap-3">
              {STAR_COLORS.map((c) => (
                <button
                  key={c.key}
                  onClick={() => setEditColor(c.key)}
                  className={`star-swatch h-9 w-9 ${editColor === c.key ? 'star-swatch--selected' : ''}`}
                  style={{ background: c.hex }}
                  aria-label={c.label}
                  data-testid={`card-color-${c.key}`}
                />
              ))}
            </div>
            <div className="mt-4 flex gap-2">
              <button onClick={() => setEditing(false)} className="cta-btn flex-1 justify-center" data-testid="card-edit-cancel">
                取消
              </button>
              <button onClick={saveEdit} className="cta-btn cta-btn--primary flex-1 justify-center" data-testid="card-edit-save">
                保存
              </button>
            </div>
          </div>
        ) : (
          /* —— 展示态 —— */
          <div className="mt-4 break-words rounded-xl bg-white/5 px-4 py-3 text-sm leading-relaxed text-[#A9B4D0]">
            {record.lyricText && (
              <p className="mb-2 border-l-2 border-[#C6A96B]/50 pl-3 italic text-[#C6DEF2]" data-testid="card-lyric">
                「{record.lyricText}」
              </p>
            )}
            {hasText ? (
              <p data-testid="card-text">「{record.memoryText}」</p>
            ) : (
              <p className="opacity-60" data-testid="card-text">
                （没有留下文字）
              </p>
            )}
            {tagLabel && (
              <p className="mt-2 text-xs opacity-70" data-testid="card-tag">
                标签：{tagLabel}
              </p>
            )}
            {saved && (
              <p className="mt-2 text-xs text-[#7FE8C8]" data-testid="card-saved">
                ✓ 已保存
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

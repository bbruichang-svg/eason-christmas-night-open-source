import { useStore } from '../../store'
import { STAR_COLORS } from '../../data/starColors'
import { TAGS } from './StepMemory'

/** 五角星剪裁路径（StepCustomizer / done 态共用） */
export const STAR_CLIP =
  'polygon(50% 0%, 61% 35%, 98% 35%, 68% 57%, 79% 91%, 50% 70%, 21% 91%, 32% 57%, 2% 35%, 39% 35%)'

/** 第三步：选颜色 → 摘要确认 → 保存（成功后由 store 置 flow='done'） */
export default function StepCustomizer() {
  const draft = useStore((s) => s.draft)
  const saving = useStore((s) => s.saving)
  const flowError = useStore((s) => s.flowError)
  const updateDraft = useStore((s) => s.updateDraft)
  const setFlow = useStore((s) => s.setFlow)
  const saveStar = useStore((s) => s.saveStar)

  const color = STAR_COLORS.find((c) => c.key === draft.starColor) || STAR_COLORS[0]
  const hasText = (draft.memoryText || '').length > 0
  const tagLabel = TAGS.find((t) => t.key === draft.memoryTag)?.label

  return (
    <div className="flex flex-col">
      {/* 五角星实时预览 */}
      <div className="flex flex-col items-center py-2">
        <span
          className="block h-16 w-16"
          style={{
            clipPath: STAR_CLIP,
            background: color.hex,
            filter: `drop-shadow(0 0 16px ${color.hex}66)`,
          }}
          data-testid="star-preview"
          aria-hidden
        />
      </div>

      {/* 色卡 */}
      <div className="mt-1 flex justify-center gap-3">
        {STAR_COLORS.map((c) => (
          <button
            key={c.key}
            onClick={() => updateDraft({ starColor: c.key })}
            className={`star-swatch ${draft.starColor === c.key ? 'star-swatch--selected' : ''}`}
            style={{ background: c.hex }}
            aria-label={c.label}
            title={c.label}
            data-testid={`color-${c.key}`}
          />
        ))}
      </div>
      <p className="mt-1.5 text-center text-xs text-[#A9B4D0]/80">{color.label}</p>

      {/* 摘要回显 */}
      <div className="mt-4 space-y-1 break-words rounded-xl bg-white/5 px-4 py-3 text-xs leading-relaxed text-[#A9B4D0]">
        <p className="text-sm text-[#E6EEF5]">《{draft.songTitle}》</p>
        {draft.lyricText && <p className="italic opacity-80">「{draft.lyricText}」</p>}
        {hasText ? <p>「{draft.memoryText}」</p> : <p className="opacity-60">（没有留下文字）</p>}
        {tagLabel && <p className="opacity-70">标签：{tagLabel}</p>}
      </div>

      {flowError && (
        <p className="mt-2 text-xs text-[#C77C78]" data-testid="flow-error">
          {flowError}，请再试一次。
        </p>
      )}

      <div className="mt-5 flex gap-2">
        <button
          onClick={() => setFlow('memory')}
          disabled={saving}
          className="cta-btn flex-1 justify-center disabled:pointer-events-none disabled:opacity-40"
          data-testid="customizer-back"
        >
          上一步
        </button>
        <button
          onClick={saveStar}
          disabled={saving}
          className="cta-btn cta-btn--primary flex-1 justify-center disabled:pointer-events-none disabled:opacity-40"
          data-testid="save-star"
        >
          {saving ? '留星中…' : '✦ 留下这颗星'}
        </button>
      </div>
    </div>
  )
}

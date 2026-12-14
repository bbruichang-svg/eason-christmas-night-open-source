import { useEffect } from 'react'
import { useStore } from '../../store'
import StepSong from './StepSong'
import StepLyric from './StepLyric'
import StepMemory from './StepMemory'
import StepCustomizer from './StepCustomizer'
import { STAR_CLIP } from './StepCustomizer'

const STEP_TITLES = {
  song: '给歌留星 · 选一首歌',
  lyric: '给歌留星 · 选一句歌词',
  memory: '给歌留星 · 写下记忆',
  customizer: '给歌留星 · 定制星星',
  done: '给歌留星',
}
const STEP_COUNT = 4

/**
 * 「给歌留星」三步流程容器：选歌 → 写记忆 → 定制星星 → done。
 * fixed 覆盖层（z-40 + modal-mask），挡住 canvas 点击；与 phase 状态机互不干扰。
 */
export default function MemoryFlowModal() {
  const flow = useStore((s) => s.flow)
  const draft = useStore((s) => s.draft)
  const closeFlow = useStore((s) => s.closeFlow)

  // ESC 关闭（saving 中由 closeFlow 内部忽略）
  useEffect(() => {
    if (!flow) return
    const onKey = (e) => {
      if (e.key === 'Escape') closeFlow()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [flow, closeFlow])

  if (!flow) return null

  const stepIndex = flow === 'song' ? 0 : flow === 'lyric' ? 1 : flow === 'memory' ? 2 : flow === 'customizer' ? 3 : STEP_COUNT

  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-center md:items-center"
      onClick={closeFlow}
      data-testid="memory-flow"
    >
      <div className="modal-mask absolute inset-0" />
      <div
        className="modal-card relative flex max-h-[86vh] w-full max-w-sm flex-col rounded-t-3xl p-6 pb-8 md:max-h-[80vh] md:rounded-3xl md:pb-6"
        style={{ marginBottom: 'env(safe-area-inset-bottom)' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* 移动端 Bottom Sheet 把手 */}
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-white/15 md:hidden" onClick={closeFlow} />

        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-serif text-lg text-[#E6EEF5]">{STEP_TITLES[flow] || '给歌留星'}</h2>
          <button
            onClick={closeFlow}
            className="flex h-7 w-7 items-center justify-center rounded-full text-[#A9B4D0] transition hover:bg-white/10 hover:text-[#E6EEF5]"
            aria-label="关闭"
            data-testid="flow-close"
          >
            ✕
          </button>
        </div>

        {/* 步骤指示点（done 态不显示） */}
        {flow !== 'done' && (
          <div className="mb-4 flex items-center gap-1.5" data-testid="flow-dots">
            {Array.from({ length: STEP_COUNT }, (_, i) => (
              <span
                key={i}
                className={`step-dot ${
                  i === stepIndex ? 'step-dot--active' : i < stepIndex ? 'step-dot--done' : ''
                }`}
              />
            ))}
          </div>
        )}

        {/* song 步骤：列表内部单滚动 + 按钮固定底部，外层不能自己滚（否则 h/flex-1 按内容高度算，按钮掉出屏幕） */}
        <div className={`min-h-0 flex-1 ${flow === 'song' ? 'flex flex-col overflow-hidden' : 'overflow-y-auto'}`}>
          {flow === 'song' && <StepSong />}
          {flow === 'lyric' && <StepLyric />}
          {flow === 'memory' && <StepMemory />}
          {flow === 'customizer' && <StepCustomizer />}
          {flow === 'done' && <DoneBody songTitle={draft.songTitle} />}
        </div>
      </div>
    </div>
  )
}

/** 成功态：星星预览 + 完成文案（禁词自查：公开/发布/分享 不可出现） */
function DoneBody({ songTitle }) {
  const closeFlow = useStore((s) => s.closeFlow)
  const skipStarFlight = useStore((s) => s.skipStarFlight)
  return (
    <div className="flex flex-col items-center py-4 text-center" data-testid="flow-done">
      <span
        className="mb-4 block h-14 w-14"
        style={{
          clipPath: STAR_CLIP,
          background: '#E8C15A',
          filter: 'drop-shadow(0 0 14px rgba(232, 193, 90, 0.45))',
        }}
        aria-hidden
      />
      <p className="font-serif text-base text-[#E6EEF5]">
        已为《{songTitle}》留下一颗星，它正在飞向圣诞树。
      </p>
      <p className="mt-2 text-xs leading-relaxed text-[#A9B4D0]/80">
        回到树下，就能找到它悄悄发光的角落。
      </p>
      <button
        onClick={closeFlow}
        className="cta-btn cta-btn--primary mt-6 w-full justify-center"
        data-testid="flow-done-ok"
      >
        好的
      </button>
      <button
        onClick={skipStarFlight}
        className="mt-2 text-xs text-[#A9B4D0]/60 transition hover:text-[#E6EEF5]"
        data-testid="flow-skip-anim"
      >
        跳过动画，直接查看
      </button>
    </div>
  )
}

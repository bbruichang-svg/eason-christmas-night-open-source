import { useEffect, useRef } from 'react'
import gsap from 'gsap'
import { useStore, uiVis } from '../store'
import { usePickStore } from '../store.pick'
import { trackEvent } from '../utils/eventTracking'

/**
 * Stage 2-C 首页：圣诞树优先，标题 + 唯一主 CTA + 低强调次入口 + 轻量记忆文本入口。
 * - 主 CTA：树态只绽放进星云态、先展示专辑环，不自动弹 PICK；
 *   PICK 由用户后续从 FOCUS「PICK THIS NIGHT」或星历入口主动打开。
 * - 次入口复用既有 triggerBloom；
 * - 记忆入口复用既有 openMemoryMap，创建/查看/删除能力已收进记忆流程内部。
 */
export default function ChristmasHero() {
  const phase = useStore((s) => s.phase)
  const focusIndex = useStore((s) => s.focusIndex)
  const lyricFocus = useStore((s) => s.lyricFocus)
  const rootRef = useRef(null)
  const vis = uiVis(phase, focusIndex, lyricFocus)

  useEffect(() => {
    const ctx = gsap.context(() => {
      gsap.fromTo(
        '[data-hero-stagger]',
        { y: 18, opacity: 0 },
        {
          y: 0,
          opacity: 1,
          duration: 0.9,
          stagger: 0.16,
          ease: 'power3.out',
          delay: 0.3,
        }
      )
    }, rootRef)
    return () => ctx.revert()
  }, [])

  /** 主入口：只绽放进星云态、先展示专辑环；不再自动弹 PICK */
  const startPick = () => {
    trackEvent('home_cta', { entry: 'pick' })
    usePickStore.getState().cancelPendingOpen()
    useStore.getState().triggerBloom()
  }

  /** 次入口：只绽放，不开 PICK；取消尚未消费的挂起请求 */
  const explore = () => {
    trackEvent('home_cta', { entry: 'explore' })
    usePickStore.getState().cancelPendingOpen()
    useStore.getState().triggerBloom()
  }

  return (
    <div ref={rootRef}>
      {/* 标题：紧贴顶部，让出树冠与歌词带 */}
      <div
        className={`pointer-events-none absolute inset-x-0 z-10 flex flex-col items-center px-6 text-center transition-all duration-700 top-[calc(62px+env(safe-area-inset-top))] md:top-[3%] ${
          vis.hero ? 'opacity-100' : 'scale-[0.98] opacity-0 blur-[2px]'
        }`}
      >
        <h1
          data-hero-stagger
          className="gold-text font-script text-5xl font-normal leading-[1.35] md:text-6xl"
          style={{ padding: '0.12em 0.06em 0.18em', textShadow: '0 2px 14px rgba(4, 8, 16, 0.9)' }}
        >
          Merry Christmas
        </h1>
      </div>

      {/* 入口区：主 CTA 唯一高强调；次入口透明；记忆入口轻量文本 */}
      <div
        className={`absolute inset-x-0 bottom-[calc(66px+env(safe-area-inset-bottom))] z-10 flex flex-col items-center gap-2 px-6 transition-all duration-500 ${
          vis.hero ? 'opacity-100' : 'pointer-events-none translate-y-3 opacity-0'
        }`}
      >
        <button
          data-testid="home-pick-entry"
          onClick={startPick}
          className="home-primary whitespace-nowrap px-5 py-2.5 text-[11px] tracking-[0.16em] sm:text-xs"
        >
          PICK YOUR EASON NIGHT
        </button>
        <button
          data-testid="home-explore-entry"
          onClick={explore}
          className="home-secondary whitespace-nowrap px-4 py-1.5 text-[11px] tracking-[0.14em] sm:text-xs"
        >
          EXPLORE THE ALBUMS
        </button>
      </div>
    </div>
  )
}

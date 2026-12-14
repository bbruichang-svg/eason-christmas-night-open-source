import { useEffect, useRef, useState } from 'react'
import { useStore } from '../store'

const FLAG = 'xmas.hintShown' // 树态首访提示记忆
const NEBULA_FLAG = 'xmas.hintNebula' // Sprint 5：星云态专辑提示，独立记忆（各显示一次）

/**
 * 场景提示：按 phase 区分文案（Sprint 5）。
 * - 树态：「点击树体，绽放音乐星海」——首访显示一次（localStorage 持久化，跨刷新不再出现），
 *   约 4.5 秒后自动淡出；用户任何操作后立即淡出且不再显示。
 * - 星云态：「点击专辑，走近一段回忆」——首次绽放进入星云时显示一次（独立 flag），
 *   用户交互后立即消失；树已不存在的场景不再提示点击树体。
 * 桌面 / 触屏文案自适应（不依赖 hover）。
 */
export default function GestureHint() {
  const phase = useStore((s) => s.phase)
  const [treeShown, setTreeShown] = useState(false)
  const [nebulaShown, setNebulaShown] = useState(false)
  const isTouch =
    typeof window !== 'undefined' &&
    ('ontouchstart' in window || navigator.maxTouchPoints > 0)

  // 树态首访提示（原机制保留）
  useEffect(() => {
    if (localStorage.getItem(FLAG)) return
    const t0 = setTimeout(() => setTreeShown(true), 700)
    const t1 = setTimeout(() => {
      setTreeShown(false)
      localStorage.setItem(FLAG, '1')
    }, 5200)
    const dismiss = () => {
      setTreeShown(false)
      localStorage.setItem(FLAG, '1')
      clearTimeout(t1)
    }
    window.addEventListener('pointerdown', dismiss, { once: true })
    window.addEventListener('keydown', dismiss, { once: true })
    return () => {
      clearTimeout(t0)
      clearTimeout(t1)
      window.removeEventListener('pointerdown', dismiss)
      window.removeEventListener('keydown', dismiss)
    }
  }, [])

  // 星云态专辑提示：进入星云时显示一次；离开星云（聚焦/收回）即淡出。
  // 显示过即写记忆（哪怕被收回打断），保证「每用户一次」语义，避免反复打扰。
  const nebulaShownRef = useRef(false)
  useEffect(() => {
    if (phase !== 'nebula') {
      setNebulaShown(false)
      return
    }
    if (localStorage.getItem(NEBULA_FLAG)) return
    const t0 = setTimeout(() => {
      nebulaShownRef.current = true
      setNebulaShown(true)
    }, 600)
    const t1 = setTimeout(() => {
      setNebulaShown(false)
      localStorage.setItem(NEBULA_FLAG, '1')
    }, 4600)
    const dismiss = () => {
      setNebulaShown(false)
      localStorage.setItem(NEBULA_FLAG, '1')
      clearTimeout(t1)
    }
    window.addEventListener('pointerdown', dismiss, { once: true })
    window.addEventListener('keydown', dismiss, { once: true })
    return () => {
      clearTimeout(t0)
      clearTimeout(t1)
      // 已经实际显示过但未走到 t1（如用户提前收回树）：也记为已展示
      if (nebulaShownRef.current) localStorage.setItem(NEBULA_FLAG, '1')
      window.removeEventListener('pointerdown', dismiss)
      window.removeEventListener('keydown', dismiss)
    }
  }, [phase])

  const text = nebulaShown
    ? '点击专辑，走近一段回忆'
    : isTouch
      ? '轻触树体，绽放音乐星海'
      : '点击树体，绽放音乐星海'

  return (
    <div
      className={`gesture-hint pointer-events-none absolute inset-x-0 z-10 flex justify-center transition-all duration-700 ${
        treeShown || nebulaShown ? 'opacity-100' : 'opacity-0'
      }`}
    >
      <p className="rounded-full bg-black/25 px-4 py-1.5 text-[11px] tracking-[0.22em] text-[#A9B4D0]/90 backdrop-blur-sm">
        {nebulaShown ? '✦ ' : isTouch ? '👆 ' : '🖱️ '}
        {text}
      </p>
    </div>
  )
}

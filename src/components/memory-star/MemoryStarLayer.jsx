import { useMemo, useRef, useEffect } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import { useStore, STAR_FLIGHT_MS, anim } from '../../store'
import { layoutMemoryStars } from '../../utils/memoryStarLayout'
import { starColorByKey } from '../../data/starColors'
import { prand } from './geometryCommon'
import { sampleBornFlight, fireTreeWave } from './MemoryStarEffects'
import { makeStarInteraction } from './MemoryStarInteraction'
import MemoryStarInstances from './MemoryStarInstances'

// 光晕纹理按色缓存（5 色最多 5 份 canvas 纹理，全局复用不重建）
const haloTexCache = new Map()
function getHaloTexture(hex) {
  if (haloTexCache.has(hex)) return haloTexCache.get(hex)
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const ctx = c.getContext('2d')
  const r = parseInt(hex.slice(1, 3), 16)
  const g = parseInt(hex.slice(3, 5), 16)
  const b = parseInt(hex.slice(5, 7), 16)
  const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 64)
  grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0.55)`)
  grad.addColorStop(0.4, `rgba(${r}, ${g}, ${b}, 0.18)`)
  grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`)
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 128, 128)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  haloTexCache.set(hex, tex)
  return tex
}

/**
 * MemoryStarLayer（Sprint 3.1）：记忆星混合展示模式的唯一容器。
 * 层级：MemoryStarLayer（本文件：状态收口 + 单 useFrame 驱动）
 *   ├── MemoryStarInstances —— 每星 JSX（命中代理 / 星体 / 光晕，共享缓存纹理）
 *   ├── MemoryStarEffects   —— 点亮飞行采样 + 树体光波（纯函数）
 *   └── MemoryStarInteraction —— 指针 handlers 工厂
 * 显隐：showMemoryStars（store）驱动 showVal lerp（≈0.6s），逐星错开淡入淡出；
 * 连续切换天然覆盖（opacity 永远由当前 showVal 派生，无排队动画）。
 * 隐藏只影响渲染与交互，IndexedDB 数据与槽位布局不动；不进粒子树 shader。
 */
export default function MemoryStarLayer() {
  const stars = useStore((s) => s.memoryStars)
  const phase = useStore((s) => s.phase)
  const flow = useStore((s) => s.flow)
  const selectedStarId = useStore((s) => s.selectedStarId)
  const starBornAt = useStore((s) => s.starBornAt)
  const lastBornId = useStore((s) => s.lastBornId)
  const showMemoryStars = useStore((s) => s.showMemoryStars)

  const groupRefs = useRef({})
  const starMatRefs = useRef({})
  const haloMatRefs = useRef({})
  const haloSprRefs = useRef({})
  const hoverTarget = useRef({})
  const hoverVal = useRef({})
  const selVal = useRef({})
  const showVal = useRef(1) // 全局显隐进度 0..1
  const bornWaveFired = useRef(null) // 已触发到位光波新星 id
  const tmp = useRef({ p0: new THREE.Vector3(), pc: new THREE.Vector3(), pf: new THREE.Vector3() })

  // 点亮动画作用对象变化时复位光波触发标记
  useEffect(() => {
    bornWaveFired.current = null
  }, [lastBornId])

  useEffect(
    () => () => {
      document.body.style.cursor = 'auto'
    },
    []
  )

  // 交互收口：SHOW 且树/星云态且无流程面板且星图未打开时才可交互；HIDE 立即静默
  const memoryMapOpen = useStore((s) => s.memoryMapOpen)
  const canInteractNow =
    (phase === 'tree' || phase === 'nebula') && !flow && showMemoryStars && !memoryMapOpen

  // 每颗星的静态数据（stars 变化时重算；位置由 MemoryStarLayout 从 treePosition 派生，刷新稳定）
  const meta = useMemo(() => {
    const layout = layoutMemoryStars(stars)
    if (typeof window !== 'undefined') window.__starLayout = layout // 测试钩子：布局校验用
    return stars.map((r) => {
      const l = layout.get(r.id)
      const hex = starColorByKey(r.starColor).hex
      const slot = l.slot
      // 确定性爆散方向（单位球面）
      const u = prand(slot, 91.3) * 2 - 1
      const phi = prand(slot, 47.7) * Math.PI * 2
      const s = Math.sqrt(1 - u * u)
      return {
        id: r.id,
        slot,
        orphan: l.orphan,
        treePos: l.treePos,
        nebulaPos: l.nebulaPos,
        scatter: new THREE.Vector3(s * Math.cos(phi), u, s * Math.sin(phi)),
        phase: slot * 1.37,
        stagger: prand(slot, 5.3) * 0.35, // 显隐错峰 0..0.35
        hex,
        haloTex: getHaloTexture(hex),
      }
    })
  }, [stars])

  // 交互 handlers：每星一份闭包（工厂在 Instances 内调用；此处传入收口后的开关）
  const makeHandlers = (m) =>
    makeStarInteraction({
      canInteract: () => canInteractNow,
      starId: m.id,
      treePos: m.treePos,
      hoverTarget,
      onSelect: (id) => useStore.getState().setSelectedStarId(id),
    })

  useFrame((state) => {
    const t = state.clock.elapsedTime
    const p = anim.progress.value
    const sp = p * p * (3 - 2 * p) // smoothstep，与粒子/挂件一致

    // 全局显隐进度（0.085/帧 → 95% 约 0.6s；连续切换自动覆盖）
    const prevShow = showVal.current
    showVal.current = prevShow + ((showMemoryStars ? 1 : 0) - prevShow) * 0.085
    const globalShow = showVal.current

    for (let k = 0; k < meta.length; k++) {
      const m = meta[k]
      const g = groupRefs.current[m.id]
      if (!g) continue
      const sm = starMatRefs.current[m.id]
      const hm = haloMatRefs.current[m.id]

      // 爆散错峰（同一曲线族：错峰 0~0.12，散开幅度 1.5 比挂件克制）
      const stag = prand(m.slot, 17.9) * 0.12
      const spL = Math.min(1, Math.max(0, (sp - stag) / 0.88))
      const burst = Math.sin(spL * Math.PI)
      const alpha = 1 - burst // ★ 转场淡出淡入核心曲线，bloom/collapse 自动对称

      // 逐星显隐错峰：starShow 由全局进度按 stagger 窗口映射
      const starShow = Math.min(1, Math.max(0, (globalShow - m.stagger) / (1 - m.stagger)))

      // 双位置插值 + 爆散偏移
      const tp = m.treePos
      const np = m.nebulaPos
      const x = tp[0] + (np[0] - tp[0]) * sp + m.scatter.x * burst * 1.5
      const y = tp[1] + (np[1] - tp[1]) * sp + m.scatter.y * burst * 1.5
      const z = tp[2] + (np[2] - tp[2]) * sp + m.scatter.z * burst * 1.5
      const bob = (1 - sp) * Math.sin(t * 1.4 + m.phase) * 0.03 // 树态轻浮动
      g.position.set(x, y + bob, z)
      g.rotation.z = Math.sin(t * 1.2 + m.phase) * 0.12 * (1 - sp) // 树态摇摆，星云态停摆

      // hover 平滑追赶；转场/隐藏时强制回落
      const target = canInteractNow && burst < 0.3 ? hoverTarget.current[m.id] || 0 : 0
      const prev = hoverVal.current[m.id] || 0
      const hv = (hoverVal.current[m.id] = prev + (target - prev) * 0.15)
      // 选中增亮（记忆卡片打开时该星更亮）
      const selTarget = selectedStarId === m.id ? 1 : 0
      const prevSel = selVal.current[m.id] || 0
      const sv = (selVal.current[m.id] = prevSel + (selTarget - prevSel) * 0.15)

      const breathe = 1 + Math.sin(t * 2 + m.phase) * 0.12 // IDLE 呼吸

      // —— 点亮动画（仅新星、动画进行中；隐藏时随 starShow 一起淡没） ——
      const flying = m.id === lastBornId && starBornAt && Date.now() - starBornAt < STAR_FLIGHT_MS
      let fade = 1
      if (flying) {
        fade = sampleBornFlight(g, tp, starBornAt, Date.now(), t, m.phase, tmp.current)
      }

      g.scale.setScalar(breathe * (1 + hv * 0.35) * (flying ? 0.5 + 0.5 * fade : 1))
      const totalAlpha = alpha * fade * starShow
      g.visible = totalAlpha > 0.02 // 全透明期间跳过渲染与 raycast（隐藏星不可点击的物理兜底）

      if (sm) {
        sm.opacity = totalAlpha
        sm.emissiveIntensity = flying ? 0.3 + 2.0 * fade : 1.6 + hv * 1.4 + sv * 1.2
      }
      if (hm) {
        hm.opacity = totalAlpha * (0.5 + hv * 0.3 + sv * 0.25)
        // 粒子聚集：光晕云团随成形进度收缩（1.6x → 1x）
        const hs = haloSprRefs.current[m.id]
        if (hs) {
          const shrink = flying ? 1.6 - 0.6 * fade : 1
          hs.scale.set(0.55 * shrink, 0.55 * shrink, 1)
        }
      }
    }

    // 点亮到位：新星刚跨过动画终点时触发树体光波（隐藏态照常触发 —— 光波属树体反馈）
    if (lastBornId && starBornAt && bornWaveFired.current !== lastBornId) {
      if (Date.now() - starBornAt >= STAR_FLIGHT_MS) {
        bornWaveFired.current = lastBornId
        const m = meta.find((x) => x.id === lastBornId)
        if (m) fireTreeWave(m.treePos)
      }
    }
  })

  if (meta.length === 0) return null

  return (
    <MemoryStarInstances
      meta={meta}
      groupRefs={groupRefs}
      starMatRefs={starMatRefs}
      haloMatRefs={haloMatRefs}
      haloSprRefs={haloSprRefs}
      makeHandlers={makeHandlers}
    />
  )
}

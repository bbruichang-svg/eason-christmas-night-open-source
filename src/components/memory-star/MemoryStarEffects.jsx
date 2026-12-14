import gsap from 'gsap'
import { anim, STAR_FLIGHT_MS } from '../../store'

/**
 * MemoryStarEffects：点亮动画与光波效果（Sprint 2 迁移）。
 * 纯函数 + 命令式触发，全部由 MemoryStarLayer 的单一 useFrame 调度，
 * 不持有 React 状态、不每帧 setState。
 */

/**
 * 点亮飞行动画采样（仅新星、动画进行中调用）。
 * 阶段A（0~0.32）：树旁外侧聚集成形（由暗到亮）；阶段B（0.32~1）：二次贝塞尔曲线飞向槽位。
 * @returns {number} fade 0..1（成形亮度权重），并把 g.position 写为目标位置
 */
export function sampleBornFlight(g, treePos, starBornAt, now, t, phase, tmp) {
  const ft = Math.min(1, Math.max(0, (now - starBornAt) / STAR_FLIGHT_MS))
  tmp.p0.set(treePos[0] + 1.0, treePos[1] + 1.7, treePos[2] + 1.0) // 成形点
  tmp.pc.set(treePos[0] + 2.2, treePos[1] + 1.0, treePos[2] + 2.2) // 贝塞尔控制点（弧线外抛）
  tmp.pf.set(treePos[0], treePos[1], treePos[2])
  let fade
  if (ft < 0.32) {
    const k = ft / 0.32
    fade = k
    g.position.copy(tmp.p0)
    // 聚集微动：成形点附近轻微收缩抖动
    g.position.x += Math.sin(t * 6 + phase) * 0.06 * (1 - k)
    g.position.y += Math.cos(t * 5 + phase) * 0.06 * (1 - k)
  } else {
    const e0 = (ft - 0.32) / 0.68
    const e = e0 * e0 * (3 - 2 * e0) // smoothstep 缓动
    const a1 = (1 - e) * (1 - e)
    const a2 = 2 * (1 - e) * e
    const a3 = e * e
    tmp.pf.set(
      a1 * tmp.p0.x + a2 * tmp.pc.x + a3 * tmp.pf.x,
      a1 * tmp.p0.y + a2 * tmp.pc.y + a3 * tmp.pf.y,
      a1 * tmp.p0.z + a2 * tmp.pc.z + a3 * tmp.pf.z
    )
    g.position.copy(tmp.pf)
    fade = 1
  }
  return fade
}

/** 星星到位 / 点击时的树体光波（复用树体 uClickT uniform，GSAP 驱动不占帧循环） */
export function fireTreeWave(treePos) {
  anim.clickPoint.set(treePos[0], treePos[1], treePos[2])
  gsap.killTweensOf(anim.clickT)
  anim.clickT.value = 0
  gsap.to(anim.clickT, {
    value: 2.2,
    duration: 2.2,
    ease: 'none',
    onComplete: () => {
      anim.clickT.value = -1
    },
  })
}

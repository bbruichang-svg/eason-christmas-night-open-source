// Sprint 3.1 §8：记忆星独立布局模块。
// 职责：给定记忆星记录列表 → 每颗星的双形态位置（树态 / 星云态）。
// 原则：
// - 槽位号来自记录 treePosition（保存时分配，IndexedDB 持久），刷新后位置恒定；
//   本模块不做随机分配、不重排 —— 旧布局天然迁移（treePosition 不变 = 位置不变）。
// - 星间间距由槽位几何保证：starTreeSlot 沿锥面螺旋铺开（t=i/80 步进 1/80 圈距），
//   同 slot 不可能重复（assignSlots 唯一分配）；最小间距约束在此做运行时校验兜底。
// - 避让约束（继承 geometry.js 设计值）：
//   树顶星 y=8.55（槽位 y≤7.0）、大头仔挂件层（thetaOffset 2π/7 三层错开）、
//   专辑照片环 NEBULA_R±2.4（星云态半径 NEBULA_R-1.6±0.7，内圈避让）。
import { starTreeSlot, starNebulaSlot, STAR_MAX_SLOTS } from './geometry'

/** 槽位合法性：非负整数且在槽位空间内 */
function validSlot(v) {
  return Number.isInteger(v) && v >= 0 && v < STAR_MAX_SLOTS
}

/**
 * 记忆星布局计算。
 * @param {Array} records 记忆星记录（含 id / treePosition）
 * @returns {Map<id, {slot, treePos:[x,y,z], nebulaPos:[x,y,z], orphan:boolean}>}
 */
export function layoutMemoryStars(records) {
  const layout = new Map()
  for (const r of records) {
    const slot = validSlot(r.treePosition) ? r.treePosition : -1
    const orphan = slot < 0 // 槽满 / 脏数据兜底：双形态均挂内圈环带（与 Sprint 2 行为一致）
    layout.set(r.id, {
      slot: orphan ? records.length + layout.size : slot, // orphan 也给确定性序号（爆散方向/呼吸相位稳定）
      treePos: orphan ? starNebulaSlot(records.length + layout.size) : starTreeSlot(slot),
      nebulaPos: starNebulaSlot(orphan ? records.length + layout.size : slot),
      orphan,
    })
  }
  return layout
}

/**
 * 星间最小间距校验（世界单位）：同一布局内任意两星距离不得小于 minDist。
 * 仅用于测试断言/告警 —— 渲染层不依赖（螺旋步进 1/80 × 周长 ≈ 0.55，天然满足 0.4 下限）。
 */
export function verifyMinDistance(layout, minDist = 0.4) {
  const entries = [...layout.values()]
  const violations = []
  for (let i = 0; i < entries.length; i++) {
    for (let j = i + 1; j < entries.length; j++) {
      const a = entries[i].treePos
      const b = entries[j].treePos
      const d = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
      if (d < minDist) violations.push({ i: entries[i].slot, j: entries[j].slot, d: +d.toFixed(3) })
    }
  }
  return { ok: violations.length === 0, violations }
}

/**
 * 避让校验：树顶星（y=8.55）/ 专辑照片内缘（树态无照片，星云态半径约束）。
 * 返回违反清单（空 = 通过）。
 */
export function verifyClearances(layout) {
  const violations = []
  for (const { slot, treePos, nebulaPos } of layout.values()) {
    if (treePos[1] > 7.0) violations.push({ kind: 'top-star', slot, y: treePos[1] })
    const rN = Math.hypot(nebulaPos[0], nebulaPos[2])
    if (rN < 6.5 || rN > 11.5) violations.push({ kind: 'photo-ring', slot, r: +rN.toFixed(2) })
  }
  return { ok: violations.length === 0, violations }
}

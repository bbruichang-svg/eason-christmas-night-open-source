/**
 * 26 颗录音星的确定性世界坐标槽位（Recording Constellation · Stage 1）。
 *
 * 设计约束：
 * - 与圣诞树粒子生成完全解耦：不 import geometry.js 的树/星云算法，不改粒子数量与坐标。
 * - 不挂在 PhotoWall 的旋转 group 下；坐标即 scene root 世界坐标。
 * - 默认相机 [0,5,18] 看向 [0,4,0]：左右两条对称弧线，所有星在树体轮廓（r≤3）
 *   之外投影，避开顶星 y=8.55；半径 < 照片环最内圈 8.6。
 * - 确定性：刷新后位置不变（不用 Math.random）。
 */

export const RECORDING_STAR_COUNT = 26

/** 每侧 13 颗；a 从 37° 到 143°，保证 |x| ≥ 3.7（树体最大半径 3） */
const ARC_START = 0.65
const ARC_SPAN = 1.85
const PER_SIDE = RECORDING_STAR_COUNT / 2

function fract(x) {
  return x - Math.floor(x)
}

function seeded(i, salt) {
  return fract(Math.sin((i + 1) * salt) * 43758.5453)
}

export const RECORDING_SLOTS = Array.from({ length: RECORDING_STAR_COUNT }, (_, i) => {
  const side = i % 2 === 0 ? 1 : -1 // 交替左右，形成交织星座
  const k = Math.floor(i / 2)
  const t = (k + 0.5) / PER_SIDE
  const a = ARC_START + t * ARC_SPAN
  const theta = side * a
  const cos = Math.cos(theta)
  // 后半弧（z<0）略外推，仍 < 照片环内圈 8.6
  const radius = (cos < 0 ? 7.2 : 6.2) + (seeded(i, 127.1) - 0.5) * 0.3
  // y 用互质步长遍历 0..25，纵向均匀铺开并避开顶星
  const y = 1.0 + ((i * 7) % RECORDING_STAR_COUNT) / (RECORDING_STAR_COUNT - 1) * 6.2
  return {
    index: i,
    position: [Math.sin(theta) * radius, y, cos * radius],
  }
})

/** 供测试/调试：世界坐标 → 屏幕像素（需相机与视口） */
export function projectSlot(index, camera, width, height) {
  const slot = RECORDING_SLOTS[index]
  if (!slot || !camera) return null
  const v = { x: slot.position[0], y: slot.position[1], z: slot.position[2] }
  // 避免引入 three 依赖：手写 Vector3 投影的等价矩阵运算由调用方 __cam 完成
  const p = camera.position.clone().set(v.x, v.y, v.z)
  p.project(camera)
  return { x: (p.x * 0.5 + 0.5) * width, y: (-p.y * 0.5 + 0.5) * height }
}

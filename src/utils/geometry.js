// 数学辅助：生成圆锥树 / 星云环 / 爆散方向 / 装饰球分布 / 照片槽位 / 记忆星星槽位
import { PHOTO_COUNT } from '../store'

export { PHOTO_COUNT }

export const TREE_HEIGHT = 8
export const TREE_RADIUS = 3
export const NEBULA_R = 11
export const NEBULA_Y = 2.2

// 屏幕尺寸判断：与 App 原有移动端判定保持一致（宽度或触屏）
export const IS_SMALL_SCREEN =
  typeof window !== 'undefined' &&
  (window.matchMedia?.('(max-width: 768px)').matches || 'ontouchstart' in window)

/**
 * 相机配置：树态与专辑展厅分离
 * - TREE：恢复原始树态构图（两者共用 18/55，桌面与移动端树投影 = 基线）
 * - NEBULA：照片环与相机联合标定（桌面 25/41，移动端 23/72）
 * B0-C 仅按 phase 在两套配置间过渡，不改动树与照片环本身。
 */
export const TREE_CAMERA = { position: [0, 5, 18], fov: 55 }
export const NEBULA_CAMERA = IS_SMALL_SCREEN
  ? { position: [0, 5, 23], fov: 72 }
  : { position: [0, 5, 25], fov: 41 }
/** 初始/树态相机（Canvas 创建时使用） */
export const CAMERA_CONFIG = TREE_CAMERA

/** 照片环：连续单环半径（桌面 12.5 / 移动端 7），轻微半径扰动 ±0.4 */
export const PHOTO_RING_R = IS_SMALL_SCREEN ? 7 : 12.5
/** 统一封面基准尺寸（不再分近/中/远三档） */
export const PHOTO_BASE_SCALE = IS_SMALL_SCREEN ? 0.6 : 1.05
/** 聚焦态封面放大倍率（按新相机距离标定，保持与改造前相近的屏幕占比） */
export const PHOTO_FOCUS_SCALE = IS_SMALL_SCREEN ? 3.6 : 2.2

// 记忆星星：槽位空间与渲染上限（Sprint 2）
export const STAR_MAX_SLOTS = 80
export const STAR_MAX_RENDER = 60

function rand(a, b) {
  return a + Math.random() * (b - a)
}

/**
 * 分层圣诞树粒子：「螺旋枝层 + 点云主体」组合，替代均匀圆锥采样。
 * 粒子层比例（规范第四章）：Core 45% / Branch 30% / Spiral 15% / Edge 7% / Sparkle 3%
 * 返回 { positions, kinds }，kind: 0主体 1枝层 2螺旋 3边缘 4星光
 */
export function generateTreeLayered(count) {
  const positions = new Float32Array(count * 3)
  const kinds = new Float32Array(count)
  const nCore = Math.floor(count * 0.45)
  const nBranch = Math.floor(count * 0.3)
  const nSpiral = Math.floor(count * 0.15)
  const nEdge = Math.floor(count * 0.07)
  // 剩余全部归入星光（约 3%）

  let i = 0
  const put = (x, y, z, kind) => {
    positions[i * 3] = x
    positions[i * 3 + 1] = y
    positions[i * 3 + 2] = z
    kinds[i] = kind
    i++
  }

  // Core · 主体：锥体体积均匀分布，底部略密（i 由 put 内部递增）
  for (let k = 0; k < nCore; k++) {
    const y = Math.pow(Math.random(), 0.85) * TREE_HEIGHT
    const t = y / TREE_HEIGHT
    const rMax = TREE_RADIUS * (1 - t) + 0.08
    const r = rMax * Math.sqrt(Math.random()) * rand(0.75, 1.0)
    const theta = Math.random() * Math.PI * 2
    put(Math.cos(theta) * r, y, Math.sin(theta) * r, 0)
  }
  // Branch · 枝层：8 层水平环盘，形成枝层轮廓
  const LAYERS = 8
  for (let k = 0; k < nBranch; k++) {
    const layer = k % LAYERS
    const t = (layer + 0.5) / LAYERS // 0..1
    const y = t * TREE_HEIGHT * 0.96 + 0.1
    const rMax = TREE_RADIUS * (1 - t) + 0.1
    // 枝层从中心向外倾斜下垂的扇面
    const rr = rMax * Math.sqrt(Math.random())
    const droop = rr * 0.22 // 越靠外越下垂
    const theta = Math.random() * Math.PI * 2
    put(Math.cos(theta) * rr, y - droop, Math.sin(theta) * rr, 1)
  }
  // Spiral · 螺旋：绕树体的装饰灯串螺旋线
  const SPIRAL_TURNS = 6
  for (let k = 0; k < nSpiral; k++) {
    const t = k / nSpiral
    const y = 0.12 + t * (TREE_HEIGHT - 0.3)
    const rMax = TREE_RADIUS * (1 - y / TREE_HEIGHT) + 0.12
    const theta = t * SPIRAL_TURNS * Math.PI * 2
    const r = rMax * rand(0.98, 1.06)
    put(Math.cos(theta) * r, y, Math.sin(theta) * r, 2)
  }
  // Edge · 边缘：贴锥面外轮廓的高光层
  for (let k = 0; k < nEdge; k++) {
    const y = Math.random() * TREE_HEIGHT
    const t = y / TREE_HEIGHT
    const rMax = TREE_RADIUS * (1 - t) + 0.08
    const r = rMax * rand(0.96, 1.02)
    const theta = Math.random() * Math.PI * 2
    put(Math.cos(theta) * r, y, Math.sin(theta) * r, 3)
  }
  // Sparkle · 星光：散布在锥面附近的高亮暖白点缀
  while (i < count) {
    const y = rand(0.3, TREE_HEIGHT)
    const t = y / TREE_HEIGHT
    const rMax = TREE_RADIUS * (1 - t) + 0.14
    const r = rMax * rand(0.8, 1.05)
    const theta = Math.random() * Math.PI * 2
    put(Math.cos(theta) * r, y, Math.sin(theta) * r, 4)
  }
  return { positions, kinds }
}

/** 兼容旧接口：仅返回位置 */
export function generateTreePositions(count) {
  return generateTreeLayered(count).positions
}

/** 环形星云：半径/高度高斯状散布 */
export function generateNebulaPositions(count) {
  const arr = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) {
    const theta = Math.random() * Math.PI * 2
    const r = NEBULA_R + (Math.random() + Math.random() - 1) * 2.4
    const y = NEBULA_Y + (Math.random() + Math.random() - 1) * 2.0
    arr[i * 3] = Math.cos(theta) * r
    arr[i * 3 + 1] = y
    arr[i * 3 + 2] = Math.sin(theta) * r
  }
  return arr
}

/** 单位球随机方向（爆散用） */
export function generateScatterDirections(count) {
  const arr = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) {
    const u = Math.random() * 2 - 1
    const phi = Math.random() * Math.PI * 2
    const s = Math.sqrt(1 - u * u)
    arr[i * 3] = s * Math.cos(phi)
    arr[i * 3 + 1] = u
    arr[i * 3 + 2] = s * Math.sin(phi)
  }
  return arr
}

/** 装饰球树面螺旋分布（thetaOffset / radiusBoost 用于多套挂件错位，避免互相穿插） */
export function generateOrnamentTreePositions(n, turns = 7, thetaOffset = 0, radiusBoost = 0) {
  const arr = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) {
    const t = i / n
    const y = 0.35 + t * (TREE_HEIGHT - 0.75)
    const rMax = TREE_RADIUS * (1 - y / TREE_HEIGHT) + 0.16
    const theta = t * turns * Math.PI * 2 + thetaOffset + rand(-0.12, 0.12)
    const r = rMax * rand(0.94, 1.04) + radiusBoost
    arr[i * 3] = Math.cos(theta) * r
    arr[i * 3 + 1] = y
    arr[i * 3 + 2] = Math.sin(theta) * r
  }
  return arr
}

/** 装饰球星云形态：宽环散布 */
export function generateOrnamentNebulaPositions(n) {
  const arr = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) {
    const theta = Math.random() * Math.PI * 2
    const r = NEBULA_R + (Math.random() + Math.random() - 1) * 3.0
    const y = rand(0.2, 4.8)
    arr[i * 3] = Math.cos(theta) * r
    arr[i * 3 + 1] = y
    arr[i * 3 + 2] = Math.sin(theta) * r
  }
  return arr
}

/**
 * 照片槽位：像圣诞树灯串那样 S 型螺旋环绕上升
 * 33 张按参数 t=i/(N-1) 沿螺旋线均布：角度随 t 递增绕 TURNS 圈，高度随 t 线性上升，
 * 半径随高度收窄（下宽上窄，呼应树形）。起始角放在正面，保证第一张朝相机。
 * 随机扰动收窄，避免破坏相邻封面的间距与一致性。
 * 返回 theta / y / tilt / pos
 */
export function photoSlot(i) {
  const t = i / (PHOTO_COUNT - 1)
  const TURNS = 2 // 绕 2 圈上升：圈数过多会前后层投影重叠
  const theta = t * TURNS * Math.PI * 2 + Math.PI * 0.5
  // 伪随机（确定性，刷新不变）：0..1
  const r1 = fract(Math.sin((i + 1) * 127.1) * 43758.5453)
  const r2 = fract(Math.sin((i + 1) * 311.7) * 12543.8531)
  const r3 = fract(Math.sin((i + 1) * 74.7) * 35621.3351)
  const baseR = IS_SMALL_SCREEN ? 6.2 : 8.8
  const radius = baseR * (1 - t * 0.45) + (r1 - 0.5) * 0.25 // 下宽上窄（树形）+ ±0.125 微扰
  const y = 0.4 + t * (IS_SMALL_SCREEN ? 6.4 : 8.2) + (r2 - 0.5) * 0.16
  const tilt = (r3 - 0.5) * (Math.PI / 180) * 9
  return {
    theta,
    y,
    tilt,
    pos: [Math.cos(theta) * radius, y, Math.sin(theta) * radius],
  }
}

/** 照片在树形态时的隐藏位置（树心） */
export function photoHome(i) {
  return [rand(-0.3, 0.3), 3.2 + (i % 5) * 0.35, rand(-0.3, 0.3)]
}

function fract(x) {
  return x - Math.floor(x)
}

/**
 * 确定性伪随机（0..1）：同一 i 恒定，刷新后星星位置/爆散方向不变。
 * 仅记忆星星槽位使用 —— 挂件/粒子用真随机无妨，星星必须跨会话稳定。
 */
function prand(i, salt) {
  return fract(Math.sin((i + 1) * salt) * 43758.5453)
}

/**
 * 记忆星星树形态槽位（第 3 层锥面螺旋）：
 * thetaOffset = 2π/7 与球(0)/卡(π/7) 三层错开，radiusBoost 0.2 比卡(0.1)更外浮。
 * y 收窄 [0.45, 7.0]，顶部避开树顶星（y=8.55）。
 */
export function starTreeSlot(i) {
  const t = i / STAR_MAX_SLOTS
  const r1 = prand(i, 127.1)
  const r2 = prand(i, 311.7)
  const y = 0.45 + t * (TREE_HEIGHT - 1.45)
  const rMax = TREE_RADIUS * (1 - y / TREE_HEIGHT) + 0.16
  const theta = t * 7 * Math.PI * 2 + (Math.PI * 2) / 7 + (r1 - 0.5) * 0.18
  const r = rMax * (0.97 + r2 * 0.06) + 0.2
  return [Math.cos(theta) * r, y, Math.sin(theta) * r]
}

/**
 * 记忆星星星云形态槽位：内圈环带，半径比照片环（PHOTO_RING_R）与
 * 挂件宽环（NEBULA_R ± 3.0）更靠内，几何避让点击热区。
 */
export function starNebulaSlot(i) {
  const r1 = prand(i, 127.1)
  const r2 = prand(i, 311.7)
  const r3 = prand(i, 74.7)
  const theta = (i / STAR_MAX_SLOTS) * Math.PI * 2 + r1 * Math.PI * 2
  const radius = NEBULA_R - 1.6 + (r2 - 0.5) * 1.4
  const y = NEBULA_Y + (r3 - 0.5) * 2.2
  return [Math.cos(theta) * radius, y, Math.sin(theta) * radius]
}

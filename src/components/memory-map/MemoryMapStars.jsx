import { useMemo } from 'react'
import { useStore } from '../../store'
import { starColorByKey } from '../../data/starColors'
import { STAR_CLIP } from '../flow/StepCustomizer'

/**
 * MemoryMapStars：星图 MAP 视图的星体层（Sprint 4）。
 *
 * 布局稳定性算法（任务书 §1 修订）：
 * - 每颗星的位置一经确定即持久化到 localStorage（key = xmas.memoryMapLayout，
 *   条目 = { v:1, u, w, delay, size }，u/w 为归一化坐标）—— 展示偏好独立存储，
 *   记忆数据（IndexedDB）零改动
 * - 稳定性性质：
 *     同 starId 位置跨刷新稳定（LS 持久）；
 *     新增星只为自己探测位置（旧星直接读缓存，零影响）；
 *     删除星仅清掉自己的缓存条目（其余星零迁移 —— 无碰撞级联）
 * - 首次定位：位置种子 = star.id（FNV-1a 哈希 → mulberry32 PRNG 候选序列），
 *   与 createdAt 排序无关；与已放置星最小间距不足时沿自身哈希序列探测备选点，
 *   全部冲突时取「离已放置星最远」的候选兜底（保证不出现明显重叠）
 * - 候选生成天然避开 UI 区（顶栏标题/底部操作条），全部落在中央舞台
 *   [0.08,0.92]×[0.14,0.86]
 */

const LS_LAYOUT_KEY = 'xmas.memoryMapLayout'
const MIN_GAP = 0.095 // 归一化最小间距（含星体尺寸余量，20 颗仍可放下）

/** FNV-1a 字符串哈希 → 32 位无符号 */
function hashStr(s) {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/** mulberry32 PRNG（确定性） */
function mulberry32(seed) {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** 归一化舞台内的候选点生成器（避开顶栏标题与底部操作区） */
function makeCandidates(id) {
  const rng = mulberry32(hashStr('mm:' + id))
  const cands = []
  for (let i = 0; i < 28; i++) {
    const u = 0.08 + rng() * 0.84 // 水平 [0.08, 0.92]
    const w = 0.14 + rng() * 0.72 // 垂直 [0.14, 0.86]（顶 12% 留给标题，底 14% 留给操作区）
    cands.push([u, w])
  }
  return cands
}

/** 位置缓存读写（展示偏好；损坏时静默重算） */
function loadLayoutCache() {
  try {
    return JSON.parse(localStorage.getItem(LS_LAYOUT_KEY) || '{}')
  } catch {
    return {}
  }
}
function saveLayoutCache(cache) {
  try {
    localStorage.setItem(LS_LAYOUT_KEY, JSON.stringify(cache))
  } catch {}
}

/** 与已放置星的最小距离（归一化） */
function distToPlaced(u, w, placed) {
  let d = Infinity
  for (const p of placed) d = Math.min(d, Math.hypot(u - p.u, w - p.w))
  return d
}

/**
 * 确定性布局：返回 Map<id, { v, u, w, delay, size }>
 * - u/w ∈ [0,1] 归一化舞台坐标；delay 微光动画错峰；size 星体像素尺寸
 */
export function layoutMemoryMapStars(stars) {
  const cache = loadLayoutCache()
  const placed = [] // [{ u, w }]
  const out = new Map()
  let dirty = false

  // ① 已缓存的星直接采用（稳定性的唯一来源：增删/刷新互不干扰）
  for (const s of stars) {
    const c = cache[s.id]
    if (c && c.v === 1 && typeof c.u === 'number' && typeof c.w === 'number') {
      placed.push({ u: c.u, w: c.w })
      out.set(s.id, c)
    }
  }

  // ② 未缓存的星（新增/首次）：自身哈希候选序列 + 对已放置星探测
  for (const s of stars) {
    if (out.has(s.id)) continue
    const cands = makeCandidates(s.id)
    const rng = mulberry32(hashStr('mm-meta:' + s.id))
    let best = null
    let bestScore = -1
    for (const [u, w] of cands) {
      const d = distToPlaced(u, w, placed)
      if (d >= MIN_GAP) {
        best = [u, w]
        break // 首个无冲突候选即定案
      }
      if (d > bestScore) {
        bestScore = d
        best = [u, w] // 兜底：最远候选
      }
    }
    const entry = {
      v: 1,
      u: +best[0].toFixed(4),
      w: +best[1].toFixed(4),
      delay: +(rng() * 6).toFixed(2), // 微光错峰 0~6s
      size: 38 + Math.round(rng() * 14), // 38~52px 空间感
    }
    cache[s.id] = entry
    placed.push({ u: entry.u, w: entry.w })
    out.set(s.id, entry)
    dirty = true
  }

  // ③ 清理已删除星的缓存条目（防无限增长；其余星条目不动 → 零迁移）
  const alive = new Set(stars.map((s) => s.id))
  for (const k of Object.keys(cache)) {
    if (!alive.has(k)) {
      delete cache[k]
      dirty = true
    }
  }
  if (dirty) saveLayoutCache(cache)
  return out
}

/** 单颗星图星形按钮 */
function MapStar({ star, meta }) {
  const setSelectedStarId = useStore((s) => s.setSelectedStarId)
  const c = starColorByKey(star.starColor)
  return (
    <button
      data-testid="mm-star"
      data-star-id={star.id}
      onClick={() => setSelectedStarId(star.id)}
      aria-label={`记忆星：${star.songTitle}`}
      className="mm-star"
      style={{
        left: `${meta.u * 100}%`,
        top: `${meta.w * 100}%`,
        width: meta.size,
        height: meta.size,
        transform: 'translate(-50%, -50%)',
        animationDelay: `${meta.delay}s`,
        ['--mm-c']: c.hex,
      }}
    >
      <span
        aria-hidden
        style={{
          clipPath: STAR_CLIP,
          background: c.hex,
          filter: `drop-shadow(0 0 10px ${c.hex}66)`,
        }}
      />
      <span className="mm-star__tip">{star.songTitle}</span>
    </button>
  )
}

/**
 * MAP 视图主体：夜空舞台 + 确定性布局星体 + 少量辅助星尘。
 * 星星点击 → setSelectedStarId（MemoryCardModal 全局单例弹出，z-40 浮于星图上）。
 */
export default function MemoryMapStars({ stars }) {
  const layout = useMemo(() => layoutMemoryMapStars(stars), [stars])

  // 辅助星尘：确定性散布（哈希种子），仅装饰无交互
  const dust = useMemo(() => {
    const rng = mulberry32(hashStr('mm-dust-v1'))
    return Array.from({ length: 26 }, () => ({
      u: rng() * 100,
      w: rng() * 100,
      s: 1 + rng() * 1.6,
      d: +(rng() * 8).toFixed(2),
      o: 0.12 + rng() * 0.3,
    }))
  }, [])

  return (
    <div className="mm-stage" data-testid="mm-stage">
      {dust.map((d, i) => (
        <span
          key={i}
          aria-hidden
          className="mm-dust"
          style={{
            left: `${d.u}%`,
            top: `${d.w}%`,
            width: d.s,
            height: d.s,
            opacity: d.o,
            animationDelay: `${d.d}s`,
          }}
        />
      ))}
      {stars.map((s) => (
        <MapStar key={s.id} star={s} meta={layout.get(s.id)} />
      ))}
    </div>
  )
}

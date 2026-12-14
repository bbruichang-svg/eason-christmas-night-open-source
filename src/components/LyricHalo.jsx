import { useMemo, useRef, useEffect, useState } from 'react'
import * as THREE from 'three'
import { useFrame, useThree } from '@react-three/fiber'
import gsap from 'gsap'
import { anim, useStore } from '../store'
import { getRibbonSet } from '../data/christmas-lyrics'
import { getLyricSong } from '../data/lyrics'

// 移动端判定（与 App.jsx 同式）
const isSmallScreen =
  typeof window !== 'undefined' &&
  (window.matchMedia?.('(max-width: 768px)').matches || 'ontouchstart' in window)

// 双股文字缎带常量（Sprint 1D，参考霓虹灯带图：歌词连成连续文字带沿螺旋面缠绕树身）。
// 与句状 sprite 的本质区别：整首歌歌词首尾相连平铺到长条画布，作为贴图铺在螺旋带上，
// 正视呈连续 S 形文字光带；半径随高度收拢贴合锥形树身。
// 空间避让：挂件 ≤3.36（缎带半径 3.2~4.35）、LyricDust 6.0~6.8、照片环 7.4~12.2
// P2-3：缎带基准透明度整体下调约 15-20%（0.8→0.66 / 0.55→0.45），降低歌词带视觉干扰、
// 让树体中段轮廓更完整；文字可读性由截图验证把关
const RIBBONS = isSmallScreen
  ? {
      main: { rBottom: 3.55, rTop: 3.2, yBottom: 2.0, yTop: 6.0, turns: 1.25, phase: 0, omega: (Math.PI * 2) / 57, bandH: 0.34, fontSize: 46, baseOpacity: 0.66, segs: 128 },
      echo: { rBottom: 3.95, rTop: 3.6, yBottom: 1.6, yTop: 5.5, turns: 1.25, phase: Math.PI, omega: -(Math.PI * 2) / 90, bandH: 0.24, fontSize: 34, baseOpacity: 0.42, segs: 128 },
    }
  : {
      main: { rBottom: 3.8, rTop: 3.4, yBottom: 1.9, yTop: 6.6, turns: 1.25, phase: 0, omega: (Math.PI * 2) / 57, bandH: 0.42, fontSize: 60, baseOpacity: 0.66, segs: 160 },
      echo: { rBottom: 4.35, rTop: 3.85, yBottom: 1.4, yTop: 6.0, turns: 1.25, phase: Math.PI, omega: -(Math.PI * 2) / 90, bandH: 0.3, fontSize: 44, baseOpacity: 0.45, segs: 160 },
    }
const RING_KEYS = ['main', 'echo']

const FONT_STACK = '"Noto Sans SC","PingFang SC","Microsoft YaHei",sans-serif'
// 缎带多色：句子级主色轮转（低饱和，避开树体粒子 #7CDDE8 与雪花 tint）
const COLOR_INNER_MOON = '#E6EEF5' // 主带主色：月光白
const COLOR_INNER_ICE = '#C6DEF2' // 主带交替：冰蓝
const COLOR_INNER_LILAC = '#D6CBEE' // 主带点缀：淡紫
const COLOR_OUTER_AURORA = '#A8D8DE' // 回声带主色：极光青（刻意低于树粒子明度）
const COLOR_OUTER_MINT = '#AFD9CE' // 回声带交替：薄荷蓝
const COLOR_OUTER_LILAC = '#CFC5E8' // 回声带点缀：淡紫
const MAIN_PALETTE = [COLOR_INNER_MOON, COLOR_INNER_ICE, COLOR_INNER_MOON, COLOR_INNER_LILAC]
const ECHO_PALETTE = [COLOR_OUTER_AURORA, COLOR_OUTER_MINT, COLOR_OUTER_AURORA, COLOR_OUTER_MINT, COLOR_OUTER_AURORA, COLOR_OUTER_LILAC]
const RING_PALETTES = { main: MAIN_PALETTE, echo: ECHO_PALETTE }
const DUST_PALETTE = ['#DDE7F2', '#C6DEF2', '#D6CBEE'] // 星尘：银白/冰蓝/淡紫轮转
const GLOW_COLOR = 'rgba(124,221,232,0.85)' // 统一极光青辉光（同光源照亮不同色纸，禁霓虹）
const SEP = '  ✦  ' // 缎带上句子间的分隔符
const MAX_CHARS = 24 // 聚焦 sprite 超长句截断（覆盖 refrain 句「Merry merry christmas」21 字符）

// —— 交互粒子（Sprint 1C 清单补齐）：hover 聚集微尘 + 聚焦香槟金微尘 ——
const WARM_WHITE = '#F7F0DF' // 聚焦句暖白
const GOLD_GLOW = 'rgba(200,169,107,0.85)' // 聚焦句辉光：香槟金（同 UI #C6A96B 色系）
const GOLD_TINT = '#E8C98A' // 聚焦金粒子 tint
const MOTE_COUNT = isSmallScreen ? 4 : 7 // hover 聚集微尘数
const GOLD_COUNT = isSmallScreen ? 4 : 7 // 聚焦香槟金粒子数

// —— LyricDust 远层文字星尘（Sprint 1B）：极少量极淡小字缓慢漂浮，无交互 ——
// 半径带 6.0~6.8：缎带外（max 4.35）、星云态照片环内缘 8.1 之下；
// userData 用独立 lyricDust 字段（绝不含 lyricRibbon/lyricHalo——测试按字段采样，混入会污染断言）
const DUST = isSmallScreen
  ? { count: 3, rMin: 6.0, rMax: 6.8, yMin: 2.8, yMax: 5.4, worldH: 0.14, worldHJit: 0.04, fontSize: 28, opBase: 0.12, opJit: 0.08 }
  : { count: 6, rMin: 6.0, rMax: 6.8, yMin: 2.8, yMax: 5.4, worldH: 0.16, worldHJit: 0.04, fontSize: 32, opBase: 0.12, opJit: 0.08 }

/** 确定性伪随机（同 geometry.js prand 公式）：同 i 恒定，刷新/切歌重挂不跳变 */
function dustRand(i, salt) {
  const x = Math.sin((i + 1) * salt) * 43758.5453
  return x - Math.floor(x)
}

// —— 句状纹理工厂（聚焦 sprite / 星尘用）：按 text|fontSize|color 缓存 ——
const texCache = new Map()

function drawLyric(ctx, text, fontSize, color, glowColor, w, h) {
  ctx.clearRect(0, 0, w, h)
  ctx.font = `${fontSize}px ${FONT_STACK}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const cx = w / 2
  const cy = h / 2
  ctx.shadowColor = glowColor
  ctx.shadowBlur = fontSize * 0.45
  ctx.fillStyle = color
  ctx.fillText(text, cx, cy)
  ctx.fillText(text, cx, cy)
  ctx.shadowBlur = 0
  ctx.fillText(text, cx, cy)
}

function makeLyricTexture(rawText, fontSize, color, glowColor = GLOW_COLOR) {
  const text = rawText.length > MAX_CHARS ? rawText.slice(0, MAX_CHARS - 1) + '…' : rawText
  const key = `${text}|${fontSize}|${color}|${glowColor}`
  const hit = texCache.get(key)
  if (hit) {
    hit.lastUsed = performance.now()
    return hit
  }

  const probe = document.createElement('canvas').getContext('2d')
  probe.font = `${fontSize}px ${FONT_STACK}`
  const textW = probe.measureText(text).width
  const pad = fontSize * 0.6
  const w = Math.ceil(textW + pad * 2)
  const h = Math.ceil(fontSize * 1.5 + pad * 2)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  drawLyric(ctx, text, fontSize, color, glowColor, w, h)

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.generateMipmaps = false
  tex.minFilter = THREE.LinearFilter
  const entry = { tex, aspect: w / h, text, fontSize, color, lastUsed: performance.now() }
  texCache.set(key, entry)
  evictTexCache()
  return entry
}

const TEX_CACHE_LIMIT = 160
function evictTexCache() {
  if (texCache.size <= TEX_CACHE_LIMIT) return
  const sorted = [...texCache.entries()].sort((a, b) => (a[1].lastUsed ?? 0) - (b[1].lastUsed ?? 0))
  const excess = texCache.size - TEX_CACHE_LIMIT
  for (let k = 0; k < excess; k++) {
    const [key, entry] = sorted[k]
    entry.tex.dispose()
    texCache.delete(key)
  }
}

/** 软光点纹理（白径向渐变，材质 color 做 tint）：hover 微尘 / 香槟金粒子共用，模块级单例 */
let _dotTex = null
function getDotTexture() {
  if (_dotTex) return _dotTex
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const ctx = c.getContext('2d')
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.4, 'rgba(255,255,255,0.55)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 64, 64)
  _dotTex = new THREE.CanvasTexture(c)
  _dotTex.colorSpace = THREE.SRGBColorSpace
  return _dotTex
}

// —— 文字缎带长条画布：整首歌歌词首尾相连平铺（句子级轮转配色），uv.x ↔ 字符区间双向映射 ——
const stripRegistry = new Map() // key `${songId}|${ring}` → entry（fonts.ready 重绘 + 换歌淘汰）
const STRIP_CACHE_LIMIT = 4

function layoutStrip(ctx, w, h, fontSize, items) {
  // 以左对齐逐句铺绘（含辉光 3 遍），返回 uv 定位用区间表 [{x0,x1,item}]
  ctx.font = `${fontSize}px ${FONT_STACK}`
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  const sepW = ctx.measureText(SEP).width
  const widths = items.map((it) => ctx.measureText(it.text).width)
  const oneLen = widths.reduce((a, b) => a + b, 0) + sepW * items.length
  const repeats = Math.max(1, Math.ceil(w / oneLen))
  const drawn = []
  let x = 0
  outer: for (let rr = 0; rr < repeats; rr++) {
    for (let j = 0; j < items.length; j++) {
      const it = items[j]
      const tw = widths[j]
      if (x >= w) break outer
      ctx.shadowColor = GLOW_COLOR
      ctx.shadowBlur = fontSize * 0.45
      ctx.fillStyle = it.color
      ctx.fillText(it.text, x, h / 2)
      ctx.fillText(it.text, x, h / 2)
      ctx.shadowBlur = 0
      ctx.fillText(it.text, x, h / 2)
      drawn.push({ x0: x, x1: Math.min(x + tw, w), item: it })
      x += tw + sepW
    }
  }
  return drawn
}

/** uv.x → 句子（含分隔符间隙回退最近句） */
function sentenceAt(drawn, w, uvx) {
  const px = uvx * w
  let best = null
  let bestD = Infinity
  for (const d of drawn) {
    const inside = px >= d.x0 && px <= d.x1
    const dd = inside ? 0 : Math.abs((d.x0 + d.x1) / 2 - px)
    if (dd < bestD) {
      bestD = dd
      best = d
    }
  }
  return best
}

function buildStrip(song, cfg, palette, ring) {
  const regKey = `${song.songId}|${ring}`
  const hit = stripRegistry.get(regKey)
  if (hit) {
    hit.lastUsed = performance.now()
    return hit
  }

  const h = Math.ceil(cfg.fontSize * 1.5)
  const avgR = (cfg.rBottom + cfg.rTop) / 2
  const arcLen = cfg.turns * Math.PI * 2 * avgR
  const aspect = arcLen / cfg.bandH
  const w = Math.min(8192, Math.ceil(aspect * h))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  const items = song.lyrics.map((l, j) => ({ id: l.id, text: l.text, color: palette[j % palette.length] }))
  const drawn = layoutStrip(ctx, w, h, cfg.fontSize, items)

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.generateMipmaps = false
  tex.minFilter = THREE.LinearFilter

  const entry = { tex, drawn, w, h, canvas, ctx, items, fontSize: cfg.fontSize, songId: song.songId, lastUsed: performance.now() }
  stripRegistry.set(regKey, entry)
  // 软上限：换歌后旧缎带纹理释放
  if (stripRegistry.size > STRIP_CACHE_LIMIT) {
    const sorted = [...stripRegistry.entries()].sort((a, b) => (a[1].lastUsed ?? 0) - (b[1].lastUsed ?? 0))
    const excess = stripRegistry.size - STRIP_CACHE_LIMIT
    for (let k = 0; k < excess; k++) {
      const [key, old] = sorted[k]
      old.tex.dispose()
      stripRegistry.delete(key)
    }
  }
  return entry
}

// webfont 晚于首次绘制就绪时重绘（模块级只挂一次）
function redrawStrip(entry) {
  entry.ctx.clearRect(0, 0, entry.w, entry.h)
  entry.drawn = layoutStrip(entry.ctx, entry.w, entry.h, entry.fontSize, entry.items)
  entry.tex.needsUpdate = true
}

if (typeof document !== 'undefined' && document.fonts?.ready) {
  document.fonts.ready.then(() => {
    for (const entry of stripRegistry.values()) redrawStrip(entry)
    for (const entry of texCache.values()) {
      drawLyric(entry.tex.image.getContext('2d'), entry.text, entry.fontSize, entry.color, GLOW_COLOR, entry.tex.image.width, entry.tex.image.height)
      entry.tex.needsUpdate = true
    }
  })
}

// —— 螺旋几何：竖向文字带沿螺旋参数化铺开（顶点底/上一对，法线朝外，DoubleSide） ——
function helixPoint(cfg, t, out) {
  const a = cfg.phase + t * cfg.turns * Math.PI * 2
  const r = cfg.rBottom + (cfg.rTop - cfg.rBottom) * t
  const y = cfg.yBottom + (cfg.yTop - cfg.yBottom) * t
  out.set(Math.cos(a) * r, y, Math.sin(a) * r)
  return out
}

function buildRibbonGeometry(cfg) {
  const segs = cfg.segs
  const pos = new Float32Array((segs + 1) * 2 * 3)
  const uv = new Float32Array((segs + 1) * 2 * 2)
  const idx = []
  const p = new THREE.Vector3()
  for (let i = 0; i <= segs; i++) {
    const t = i / segs
    helixPoint(cfg, t, p)
    const o = i * 6
    pos[o] = p.x
    pos[o + 1] = p.y - cfg.bandH / 2
    pos[o + 2] = p.z
    pos[o + 3] = p.x
    pos[o + 4] = p.y + cfg.bandH / 2
    pos[o + 5] = p.z
    const uo = i * 4
    uv[uo] = t
    uv[uo + 1] = 0
    uv[uo + 2] = t
    uv[uo + 3] = 1
    if (i < segs) {
      const a = i * 2
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  g.setIndex(idx)
  return g
}

/**
 * Lyric Halo 歌词缎带（Sprint 3 / 1D 连续文字带形态）：
 * 歌词文字首尾相连成长条，作为贴图铺在两股 S 形螺旋带上缠绕圣诞树
 * （参考霓虹灯带：光带沿树身盘旋上升，两股相位错开 π 交替）。
 * - 整首歌歌词平铺长条画布（句子级轮转配色 + 极光青辉光），uv.x ↔ 字符区间双向映射
 * - 缎带网格静态、整体刚性绕 Y 自转（group.rotation.y，聚焦期间暂停防归位点漂移）
 * - 转场跟随：alpha = 1 - burst（与记忆星同范式，bloom/collapse 自动对称）
 * - hover 整带微提亮；点击按 uv 定位到句子，该句以 sprite 形式脱离缎带飞向相机前方
 *   （歌词聚焦 lyricFocus，独立于照片 focusIndex；退出时 sprite 归回缎带上原位）
 * - 点击必须 stopPropagation：TreeProxy 圆锥（r=3.25）紧邻缎带内缘，穿透会误触炸树
 * - 树体降亮度：聚焦时 lerp gl.toneMappingExposure 1.0→0.72（零侵入粒子 shader）
 */
export default function LyricHalo() {
  const phase = useStore((s) => s.phase)
  const flow = useStore((s) => s.flow)
  const panel = useStore((s) => s.panel)
  const lyricHaloOn = useStore((s) => s.lyricHaloOn)
  const lyricSongId = useStore((s) => s.lyricSongId)
  const lyricFocus = useStore((s) => s.lyricFocus)
  const focusIndex = useStore((s) => s.focusIndex)
  const gl = useThree((s) => s.gl)
  const camera = useThree((s) => s.camera)

  // 切歌：先淡出旧带 → 换纹理重绘 → 淡入新带（自转不中断，无闪烁重叠）
  const [displaySongId, setDisplaySongId] = useState(lyricSongId)
  const songFade = useRef({ value: 1 })

  useEffect(() => {
    if (lyricSongId === displaySongId) return
    gsap.killTweensOf(songFade.current)
    gsap.to(songFade.current, {
      value: 0,
      duration: 0.35,
      ease: 'power2.in',
      onComplete: () => {
        setDisplaySongId(lyricSongId)
        requestAnimationFrame(() =>
          gsap.to(songFade.current, { value: 1, duration: 0.45, ease: 'power2.out' })
        )
      },
    })
  }, [lyricSongId, displaySongId])

  // 缎带几何（只依赖形态常量，挂载时建一次）；纹理/句子区间随歌重建
  const geos = useMemo(() => {
    const map = {}
    for (const key of RING_KEYS) map[key] = buildRibbonGeometry(RIBBONS[key])
    return map
  }, [])

  const strips = useMemo(() => {
    // 双源回退：圣诞歌用 8 句丰富缎带（christmas-lyrics），其余歌回退经典 4 句（lyrics）
    const song = getRibbonSet(displaySongId) || getLyricSong(displaySongId)
    if (!song) return null
    const map = {}
    for (const key of RING_KEYS) {
      map[key] = buildStrip(song, RIBBONS[key], RING_PALETTES[key], key)
    }
    return map
  }, [displaySongId])

  // LyricDust 槽位：复用当前歌歌词全池 round-robin（星尘本就不可读，独立池是纯维护成本）
  const dustMeta = useMemo(() => {
    const song = getRibbonSet(displaySongId) || getLyricSong(displaySongId)
    if (!song || song.lyrics.length === 0) return []
    return Array.from({ length: DUST.count }, (_, i) => {
      const lyric = song.lyrics[i % song.lyrics.length]
      const color = DUST_PALETTE[i % DUST_PALETTE.length]
      const { tex, aspect } = makeLyricTexture(lyric.text, DUST.fontSize, color)
      return {
        dustId: `dust-${i}`,
        color,
        tex,
        aspect,
        baseR: DUST.rMin + dustRand(i, 12.9) * (DUST.rMax - DUST.rMin),
        theta0: (i / DUST.count) * Math.PI * 2 + dustRand(i, 78.233) * 0.9,
        y0: DUST.yMin + dustRand(i, 39.425) * (DUST.yMax - DUST.yMin),
        phase: dustRand(i, 51.7) * Math.PI * 2,
        opacity: DUST.opBase + dustRand(i, 97.13) * DUST.opJit,
        worldH: DUST.worldH + dustRand(i, 23.17) * (DUST.worldHJit),
      }
    })
  }, [displaySongId])

  const groupRefs = useRef({})
  const matRefs = useRef({})
  const dustGroupRef = useRef(null)
  const dustSpriteRefs = useRef({})
  const dustMatRefs = useRef({})
  const hoverTarget = useRef({})
  const hoverVal = useRef({})
  const dimVal = useRef({})
  const spin = useRef({ main: 0, echo: 0 })
  const showVal = useRef(1)
  // Stage 2-A：FOCUS 专用降亮度系数（focusIndex>=0 时收到 ~26%，退出平滑回 1）；
  // 不删除组件、不改 TREE/NEBULA 表现、不动歌词聚焦逻辑。
  const focusDim = useRef(1)

  // hover 粒子聚集：指针在缎带上的命中点（onPointerMove 写入）+ 微尘槽位（确定性散布）
  const hoverPoint = useRef(null) // { ring, p:[x,y,z] }
  const motes = useMemo(
    () =>
      Array.from({ length: MOTE_COUNT }, (_, i) => {
        const theta = dustRand(i, 3.7) * Math.PI * 2
        const r = 4.6 + dustRand(i, 9.1) * 1.8
        return {
          moteId: `mote-${i}`,
          sx: Math.cos(theta) * r,
          sy: 2.2 + dustRand(i, 15.3) * 3.6,
          sz: Math.sin(theta) * r,
          ox: (dustRand(i, 21.7) - 0.5) * 0.7, // 聚集时的个体偏移（围绕命中点小云团）
          oy: (dustRand(i, 27.1) - 0.5) * 0.45,
          oz: (dustRand(i, 33.7) - 0.5) * 0.7,
          wobble: dustRand(i, 41.3) * Math.PI * 2,
          scale: 0.07 + dustRand(i, 47.9) * 0.05,
        }
      }),
    []
  )
  const moteSprRefs = useRef({})
  const moteMatRefs = useRef({})
  const moteVal = useRef(0)

  // 聚焦香槟金粒子：环绕聚焦 sprite 小轨道旋转
  const golds = useMemo(
    () =>
      Array.from({ length: GOLD_COUNT }, (_, i) => ({
        goldId: `gold-${i}`,
        theta: (i / GOLD_COUNT) * Math.PI * 2,
        r: 0.5 + dustRand(i, 55.1) * 0.35,
        yOff: (dustRand(i, 61.7) - 0.5) * 0.5,
        speed: 0.4 + dustRand(i, 67.3) * 0.3,
        scale: 0.06 + dustRand(i, 73.9) * 0.04,
      })),
    []
  )
  const goldSprRefs = useRef({})
  const goldMatRefs = useRef({})
  const goldVal = useRef(0)

  // 聚焦 sprite（点击缎带上的句子后飞向相机前方的那个词）
  const [focusView, setFocusView] = useState(null) // { lyricId,text,color,ring,home:[x,y,z],homeScale:[x,y],point:[x,y,z],target:[x,y,z],tex,aspect }
  const focusViewRef = useRef(null)
  const focusSprRef = useRef(null)
  useEffect(() => {
    focusViewRef.current = focusView
  }, [focusView])

  // 聚焦进入：从点击点飞向相机前方（GSAP 补间 sprite 位置/缩放）
  useEffect(() => {
    if (!focusView) return
    const spr = focusSprRef.current
    if (!spr) return
    gsap.killTweensOf(spr.position)
    gsap.killTweensOf(spr.scale)
    gsap.fromTo(
      spr.position,
      { x: focusView.point[0], y: focusView.point[1], z: focusView.point[2] },
      { x: focusView.target[0], y: focusView.target[1], z: focusView.target[2], duration: 0.6, ease: 'power3.out' }
    )
    gsap.fromTo(
      spr.scale,
      { x: focusView.homeScale[0], y: focusView.homeScale[1], z: 1 },
      { x: focusView.homeScale[0] * 1.9, y: focusView.homeScale[1] * 1.9, z: 1, duration: 0.6, ease: 'power3.out' }
    )
  }, [focusView])

  // 退出聚焦：sprite 反向 tween 归回缎带原位（聚焦期间自转已暂停，home 不漂移）
  useEffect(() => {
    if (lyricFocus || !focusViewRef.current) return
    const fv = focusViewRef.current
    const spr = focusSprRef.current
    if (!spr) {
      setFocusView(null)
      return
    }
    gsap.killTweensOf(spr.position)
    gsap.killTweensOf(spr.scale)
    gsap.to(spr.position, {
      x: fv.home[0], y: fv.home[1], z: fv.home[2],
      duration: 0.55, ease: 'power3.inOut',
      onComplete: () => setFocusView(null),
    })
    gsap.to(spr.scale, { x: fv.homeScale[0], y: fv.homeScale[1], z: 1, duration: 0.55, ease: 'power3.inOut' })
  }, [lyricFocus])

  // 转场强制退出（双保险：store 已在 triggerBloom/Collapse 清，手势直改路径兜底）
  useEffect(() => {
    if (phase !== 'tree' && useStore.getState().lyricFocus) useStore.getState().setLyricFocus(null)
  }, [phase])

  // 卸载清理：释放缓存纹理/缎带纹理、恢复曝光与光标
  useEffect(
    () => () => {
      gsap.killTweensOf(songFade.current)
      const spr = focusSprRef.current
      if (spr) {
        gsap.killTweensOf(spr.position)
        gsap.killTweensOf(spr.scale)
      }
      for (const { tex } of texCache.values()) tex.dispose()
      texCache.clear()
      for (const entry of stripRegistry.values()) entry.tex.dispose()
      stripRegistry.clear()
      document.body.style.cursor = 'auto'
      gl.toneMappingExposure = 1.0
    },
    [gl]
  )

  const canInteract = phase === 'tree' && !flow && !panel && lyricHaloOn && focusIndex < 0 && !lyricFocus

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05)

    // ① 自转累加（整带刚性旋转；聚焦期间暂停，归位点不漂移）
    const slotsAlive = lyricFocus || focusViewRef.current
    if (!slotsAlive) {
      spin.current.main += RIBBONS.main.omega * dt
      spin.current.echo += RIBBONS.echo.omega * dt
    }
    for (const key of RING_KEYS) {
      const g = groupRefs.current[key]
      if (g) g.rotation.y = spin.current[key]
    }

    // ② burst：转场淡出淡入（与粒子/挂件同一时间轴）
    const p = anim.progress.value
    const sp = p * p * (3 - 2 * p)
    const burst = Math.sin(sp * Math.PI)

    // ③ 显隐开关淡入淡出（lerp 单向收敛，快速连点天然幂等）
    const prevShow = showVal.current
    showVal.current = prevShow + ((lyricHaloOn ? 1 : 0) - prevShow) * 0.06
    const visible = showVal.current > 0.02 && burst < 0.98

    // Stage 2-A：专辑 FOCUS 时把歌词光环压到约 26%（展厅背景不抢封面注意力），
    // 退出 FOCUS 平滑恢复；TREE/NEBULA 恒为 1，视觉零变化。
    const focusDimTarget = focusIndex >= 0 ? 0.26 : 1
    focusDim.current += (focusDimTarget - focusDim.current) * 0.09
    const fd = focusDim.current

    // ⑤ 树体降亮度（聚焦时压暗，退出恢复；不用 GSAP，天然可逆）
    const exposureTarget = lyricFocus ? 0.72 : 1.0
    gl.toneMappingExposure += (exposureTarget - gl.toneMappingExposure) * 0.08

    // 缎带透明度/提亮：dim（聚焦压暗其它句 → 整带压暗到 0.25）+ hover 提亮/提升透明度/轻微放大
    const dimTarget = lyricFocus ? 0.25 : 1
    for (const key of RING_KEYS) {
      const mat = matRefs.current[key]
      const cfg = RIBBONS[key]
      const prevDim = dimVal.current[key] ?? 1
      const dim = (dimVal.current[key] = prevDim + (dimTarget - prevDim) * 0.1)
      const hvT = canInteract && burst < 0.3 ? hoverTarget.current[key] || 0 : 0
      const prevHv = hoverVal.current[key] || 0
      const hv = (hoverVal.current[key] = prevHv + (hvT - prevHv) * 0.15)
      if (mat) {
        mat.opacity = Math.min(
          1,
          cfg.baseOpacity * (1 + hv * 0.2) * showVal.current * (1 - burst) * songFade.current.value * dim * fd
        )
        mat.color.setScalar(1 + hv * 0.15)
      }
      // hover 轻微放大：整带自树轴向外抬 2%（无弹跳、无剧烈缩放）
      const g = groupRefs.current[key]
      if (g) g.scale.setScalar(1 + hv * 0.02)
    }

    // ⑥ LyricDust 星尘：缓慢漂浮（无交互，不乘 hover/dim），共享显隐/转场/切歌淡入淡出
    for (let k = 0; k < dustMeta.length; k++) {
      const d = dustMeta[k]
      const spr = dustSpriteRefs.current[d.dustId]
      if (!spr) continue
      const driftX = Math.sin(state.clock.elapsedTime * 0.13 + d.phase) * 0.3
      const driftY = Math.sin(state.clock.elapsedTime * 0.09 + d.phase) * 0.12
      const driftZ = Math.cos(state.clock.elapsedTime * 0.11 + d.phase) * 0.3
      spr.position.set(
        Math.cos(d.theta0) * d.baseR + driftX,
        d.y0 + driftY,
        Math.sin(d.theta0) * d.baseR + driftZ
      )
      const dAlpha = d.opacity * showVal.current * (1 - burst) * songFade.current.value * fd
      spr.visible = dAlpha > 0.02
      const dMat = dustMatRefs.current[d.dustId]
      if (dMat) dMat.opacity = dAlpha
    }

    // ⑦ hover 微尘聚集：hover 值 >0 时向指针命中点收拢成小云团，离开后散回原位、淡出
    const gather = Math.max(...RING_KEYS.map((k) => hoverVal.current[k] || 0))
    const hp = gather > 0.02 ? hoverPoint.current : null
    moteVal.current += ((hp ? gather : 0) - moteVal.current) * 0.08
    for (let k = 0; k < motes.length; k++) {
      const m = motes[k]
      const spr = moteSprRefs.current[m.moteId]
      if (!spr) continue
      const wob = state.clock.elapsedTime * 0.6 + m.wobble
      const tx = hp ? hp.p[0] + m.ox + Math.sin(wob) * 0.08 : m.sx
      const ty = hp ? hp.p[1] + m.oy + Math.cos(wob * 0.8) * 0.06 : m.sy
      const tz = hp ? hp.p[2] + m.oz + Math.cos(wob) * 0.08 : m.sz
      spr.position.x += (tx - spr.position.x) * 0.07
      spr.position.y += (ty - spr.position.y) * 0.07
      spr.position.z += (tz - spr.position.z) * 0.07
      const mAlpha = moteVal.current * 0.5 * showVal.current * (1 - burst) * songFade.current.value
      spr.visible = mAlpha > 0.02
      const mMat = moteMatRefs.current[m.moteId]
      if (mMat) mMat.opacity = mAlpha
    }

    // ⑧ 聚焦香槟金粒子：聚焦期间环绕聚焦 sprite 小轨道旋转，退出淡出
    const fs = focusSprRef.current
    goldVal.current += ((lyricFocus && fs && visible ? 1 : 0) - goldVal.current) * 0.08
    for (let k = 0; k < golds.length; k++) {
      const g = golds[k]
      const spr = goldSprRefs.current[g.goldId]
      if (!spr) continue
      if (fs) {
        const t = state.clock.elapsedTime * g.speed + g.theta
        spr.position.set(
          fs.position.x + Math.cos(t) * g.r,
          fs.position.y + g.yOff + Math.sin(t * 0.7) * 0.15,
          fs.position.z + Math.sin(t) * g.r
        )
      }
      const gAlpha = goldVal.current * 0.55 * showVal.current * (1 - burst)
      spr.visible = gAlpha > 0.02
      const gMat = goldMatRefs.current[g.goldId]
      if (gMat) gMat.opacity = gAlpha
    }

    // 聚焦 sprite：转场/关灯时隐藏
    if (focusSprRef.current) {
      focusSprRef.current.visible = visible && burst < 0.5
    }

    for (const key of RING_KEYS) {
      const g = groupRefs.current[key]
      if (g) g.visible = visible
    }
    if (dustGroupRef.current) dustGroupRef.current.visible = visible
  })

  if (!strips && dustMeta.length === 0) return null

  return (
    <>
      {RING_KEYS.map((key) => {
        const strip = strips?.[key]
        const cfg = RIBBONS[key]
        if (!strip) return null
        return (
          <group
            key={key}
            ref={(el) => {
              groupRefs.current[key] = el
            }}
          >
            <mesh
              geometry={geos[key]}
              userData={{ lyricRibbon: true, ring: key }}
              onClick={(e) => {
                if (!canInteract) return
                e.stopPropagation() // 防 TreeProxy 误触炸树
                if (e.uv == null) return
                const hit = sentenceAt(strip.drawn, strip.w, e.uv.x)
                if (!hit) return
                // 焦点世界点：相机水平朝向前方 6.2 处、y 5.6（相机不动，句子飞过来）
                const dir = camera.position.clone()
                dir.y = 0
                dir.normalize()
                // home：缎带上被点句的世界坐标（localToWorld，含当前自转角）
                const local = helixPoint(cfg, e.uv.x, new THREE.Vector3())
                const world = e.object.localToWorld(local)
                // 聚焦句变暖白 + 香槟金辉光（退出时 sprite 卸载，缎带原色不受影响）
                const { tex, aspect } = makeLyricTexture(hit.item.text, cfg.fontSize, WARM_WHITE, GOLD_GLOW)
                const homeScale = cfg.bandH * 1.15 * aspect
                setFocusView({
                  lyricId: hit.item.id,
                  text: hit.item.text,
                  color: hit.item.color,
                  ring: key,
                  home: [world.x, world.y, world.z],
                  homeScale: [homeScale, cfg.bandH * 1.15],
                  point: [e.point.x, e.point.y, e.point.z],
                  target: [dir.x * 6.2, 5.6, dir.z * 6.2],
                  tex,
                  aspect,
                })
                useStore.getState().setLyricFocus(hit.item.id)
              }}
              onPointerMove={(e) => {
                if (!canInteract) return
                hoverPoint.current = { ring: key, p: [e.point.x, e.point.y, e.point.z] }
              }}
              onPointerOver={(e) => {
                if (!canInteract) return
                e.stopPropagation()
                hoverTarget.current[key] = 1
                document.body.style.cursor = 'pointer'
              }}
              onPointerOut={() => {
                hoverTarget.current[key] = 0
                document.body.style.cursor = 'auto'
              }}
            >
              <meshBasicMaterial
                ref={(el) => {
                  if (el) matRefs.current[key] = el
                  else delete matRefs.current[key]
                }}
                map={strip.tex}
                transparent
                opacity={cfg.baseOpacity}
                depthWrite={false}
                side={THREE.DoubleSide}
              />
            </mesh>
          </group>
        )
      })}

      {/* 聚焦 sprite：被点句子脱离缎带飞向相机的载体（退出时归回原位后卸载） */}
      {focusView && (
        <sprite
          ref={focusSprRef}
          userData={{ lyricFocusSprite: true, lyricId: focusView.lyricId, ring: focusView.ring, warmWhite: true }}
          scale={[focusView.homeScale[0], focusView.homeScale[1], 1]}
          position={focusView.point}
        >
          <spriteMaterial map={focusView.tex} transparent opacity={1} depthWrite={false} />
        </sprite>
      )}

      {/* LyricDust 远层文字星尘：无交互（不注册 pointer 事件），独立 userData.lyricDust（绝不混入 lyricRibbon） */}
      {dustMeta.length > 0 && (
        <group
          ref={(el) => {
            dustGroupRef.current = el
          }}
        >
          {dustMeta.map((d) => (
            <sprite
              key={d.dustId}
              ref={(el) => {
                if (el) dustSpriteRefs.current[d.dustId] = el
                else delete dustSpriteRefs.current[d.dustId]
              }}
              userData={{ lyricDust: true, dustId: d.dustId, color: d.color }}
              scale={[d.worldH * d.aspect, d.worldH, 1]}
            >
              <spriteMaterial
                ref={(el) => {
                  if (el) dustMatRefs.current[d.dustId] = el
                  else delete dustMatRefs.current[d.dustId]
                }}
                map={d.tex}
                transparent
                opacity={d.opacity}
                depthWrite={false}
              />
            </sprite>
          ))}
        </group>
      )}
      {/* hover 聚集微尘：极光青小光点，hover 时向指针命中点收拢（无 pointer 事件，不拦交互） */}
      <group>
        {motes.map((m) => (
          <sprite
            key={m.moteId}
            ref={(el) => {
              if (el) {
                moteSprRefs.current[m.moteId] = el
                if (!el.userData.__init) {
                  el.position.set(m.sx, m.sy, m.sz)
                  el.userData.__init = true
                }
              } else delete moteSprRefs.current[m.moteId]
            }}
            userData={{ lyricMote: true, moteId: m.moteId }}
            scale={[m.scale, m.scale, 1]}
            visible={false}
          >
            <spriteMaterial
              ref={(el) => {
                if (el) moteMatRefs.current[m.moteId] = el
                else delete moteMatRefs.current[m.moteId]
              }}
              map={getDotTexture()}
              color="#7FD7E8"
              transparent
              opacity={0}
              depthWrite={false}
            />
          </sprite>
        ))}
      </group>

      {/* 聚焦香槟金粒子：聚焦期间环绕聚焦句微光旋转（香槟金 #C6A96B 色系，禁霓虹） */}
      <group>
        {golds.map((g) => (
          <sprite
            key={g.goldId}
            ref={(el) => {
              if (el) goldSprRefs.current[g.goldId] = el
              else delete goldSprRefs.current[g.goldId]
            }}
            userData={{ lyricGold: true, goldId: g.goldId }}
            scale={[g.scale, g.scale, 1]}
            visible={false}
          >
            <spriteMaterial
              ref={(el) => {
                if (el) goldMatRefs.current[g.goldId] = el
                else delete goldMatRefs.current[g.goldId]
              }}
              map={getDotTexture()}
              color={GOLD_TINT}
              transparent
              opacity={0}
              depthWrite={false}
            />
          </sprite>
        ))}
      </group>
    </>
  )
}

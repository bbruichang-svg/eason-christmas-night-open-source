import { create } from 'zustand'
import gsap from 'gsap'
import * as THREE from 'three'
import { putMemoryStar, listMemoryStars, deleteMemoryStar } from './utils/memoryDb'
import { STAR_MAX_SLOTS, STAR_MAX_RENDER } from './utils/geometry'
import { SONGS, PLAYABLE_SONGS, findSong } from './data/songs'
import { RIBBON_SETS } from './data/christmas-lyrics'
import { trackEvent } from './utils/eventTracking'

export const PHOTO_COUNT = 33
const RING_STEP = (Math.PI * 2) / PHOTO_COUNT
export const MEMORY_MAX_LEN = 300 // 记忆文字上限（Sprint 2 规范第五章）
export const STAR_FLIGHT_MS = 3200 // 点亮动画总时长（2.5~3.5s 规范带内）
const RECENT_KEY = 'xmas.recentSongs' // 最近选择歌曲 id（最多 3 个）

// 跨组件共享的动画状态（GSAP 唯一补间目标，不触发 React 重渲染）
export const anim = {
  progress: { value: 0 }, // 0 = 树形态，1 = 星云形态
  anticipation: { value: 0 }, // 爆散预备动作（树体收紧）0~1
  ring: { value: 0 }, // 照片环旋转角
  mouse: { value: new THREE.Vector3(0, -100, 0) }, // 斥力命中点（粒子/装饰球共用）
  mouseStrength: { value: 0 }, // 斥力强度 0~1
  clickT: { value: -1 }, // 点击光波：自点击起经过的秒数，-1 = 无波
  clickPoint: new THREE.Vector3(), // 点击光波起点（世界坐标）
  albumPulse: {
    t: { value: -1 }, // 专辑联动：动画进度 0~1，-1 = 未激活（Stage B-1）
    point: new THREE.Vector3(0, -100, 0), // 点击命中点世界坐标（安全默认远点）
  },
  starBoost: { value: 0 }, // 专辑联动星反馈：顶星增亮/上浮强度 0~1（GSAP 唯一写入者，Stage B-2）
  drag: { active: false, distance: 0, vel: 0 }, // 照片环拖动状态（RingDrag 维护）
}

let albumPulseTween = null
let starBoostTween = null

/**
 * albumPulse + starBoost 统一复位：
 * albumPulse 恢复哨兵值与安全远点；starBoost 恢复 0（无位置偏移/亮度残留）。
 * 供 phase 切换兜底（triggerBloom/triggerCollapse）、粒子/顶星组件卸载清理共用。
 * 先 kill tween 再复位，保证终止后的旧 tween 不再写共享参数。
 */
export function resetAlbumPulse() {
  albumPulseTween?.kill()
  albumPulseTween = null
  gsap.killTweensOf(anim.albumPulse.t)
  anim.albumPulse.t.value = -1
  anim.albumPulse.point.set(0, -100, 0)
  starBoostTween?.kill()
  starBoostTween = null
  gsap.killTweensOf(anim.starBoost)
  anim.starBoost.value = 0
}

let progressTween = null
let ringTween = null

/**
 * 槽位分配：按 createdAt 升序遍历全量记录，
 * - 已有合法 treePosition（number, [0, STAR_MAX_SLOTS)）的保留（老星位置稳定）
 * - null 的分配最小空闲 index（新星补空槽）
 * 返回 { records, migrated }，migrated 为需要写回存储的记录。
 */
function assignSlots(allRecords) {
  const used = new Set()
  for (const r of allRecords) {
    if (typeof r.treePosition === 'number' && r.treePosition >= 0 && r.treePosition < STAR_MAX_SLOTS) {
      used.add(r.treePosition)
    }
  }
  const migrated = []
  const nextFree = () => {
    for (let i = 0; i < STAR_MAX_SLOTS; i++) if (!used.has(i)) return i
    return -1 // 槽满：保持 null（渲染层按 createdAt 截断兜底）
  }
  const records = [...allRecords]
    .sort((a, z) => (a.createdAt || 0) - (z.createdAt || 0))
    .map((r) => {
      if (typeof r.treePosition === 'number' && r.treePosition >= 0 && r.treePosition < STAR_MAX_SLOTS) {
        return r
      }
      const idx = nextFree()
      if (idx < 0) return r
      used.add(idx)
      const updated = { ...r, treePosition: idx }
      migrated.push(updated)
      return updated
    })
  return { records, migrated }
}

/** 渲染用快照：createdAt 降序 + 截断到渲染上限 */
function snapshotStars(records) {
  return records
    .slice()
    .sort((a, z) => (z.createdAt || 0) - (a.createdAt || 0))
    .slice(0, STAR_MAX_RENDER)
}

export const useStore = create((set, get) => ({
  phase: 'tree', // tree | blooming | nebula | collapsing
  gesture: 'none', // none | open | fist | hover
  cameraOn: false,
  focusIndex: -1,
  gestureActionAt: 0, // 上次手势触发相位切换的时间戳（3s 冷却防误触）
  panel: null, // null | 'about' | 'settings'（原 'song' 占位已升级为 flow 三步流程）
  cameraPanelOpen: false, // 摄像头预览默认隐藏，点击图标展开
  musicRequest: 0, // Header「Music」→ 播放器的跨组件切换信号
  musicTrack: PLAYABLE_SONGS[0]?.id ?? null, // 当前播放曲目：仅真音频（SONGS.audio），默认第一首

  // 「给歌留星」四步流程状态（与 phase 严格隔离：fixed 覆盖层，不进 uiVis，不影响树动画）
  flow: null, // null | 'song' | 'lyric' | 'memory' | 'customizer' | 'done'
  draft: { songId: null, songTitle: null, lyricText: null, memoryText: '', memoryTag: null, starColor: 'warm-gold' },
  saving: false, // 防重复提交
  lastSavedId: null,
  flowError: null,

  // Sprint 2：记忆星星（树上渲染数据源）
  memoryStars: [], // 已分配槽位的记录快照（createdAt 降序，≤ STAR_MAX_RENDER）
  starsLoaded: false, // loadStars 幂等标记
  selectedStarId: null, // 记忆卡片当前展示的星 id
  starBornAt: null, // 新星点亮动画起始时间戳（null = 无动画进行）；可跳过
  lastBornId: null, // 最近一次创建的星 id（飞行动画作用对象）

  // Sprint 3.1：记忆星混合展示开关（只影响渲染，不动数据；对齐 lyricHaloOn 范式）
  showMemoryStars:
    typeof window !== 'undefined' ? localStorage.getItem('xmas.memoryStars') !== '0' : true, // 首次访问默认显示

  // Sprint 4：我的星图（UI 状态，不进场景状态机；与 flow 严格互斥）
  memoryMapOpen: false, // 星图覆盖层显隐
  memoryMapView: 'map', // 'map' | 'recent' | 'songs' | 'song-detail'
  memoryMapSongId: null, // song-detail 视图当前查看的歌曲 id

  // Sprint 3：Lyric Halo 歌词光环
  lyricHaloOn: typeof window !== 'undefined' ? localStorage.getItem('xmas.lyricHalo') !== '0' : true, // 缺省开
  lyricSongId: RIBBON_SETS[0]?.songId || 'lonely-christmas', // 当前环绕展示的圣诞歌词组（独立于音乐播放器与记忆流程选词）
  lyricFocus: null, // null | lyricId —— 歌词聚焦态（与照片 focusIndex 双向互斥，不复用）

  setPhase: (phase) => set({ phase }),
  setGesture: (gesture) => set({ gesture }),
  setCameraOn: (cameraOn) => set({ cameraOn }),
  setPanel: (panel) => set({ panel }),
  setCameraPanelOpen: (cameraPanelOpen) => set({ cameraPanelOpen }),
  requestMusicToggle: () => set((s) => ({ musicRequest: s.musicRequest + 1 })),
  /** 切换播放曲目（仅真音频）；由 MusicPlayer 消费并驱动互斥播放 */
  setMusicTrack: (track) => set({ musicTrack: track ?? null }),

  /** 打开流程：全量重置 draft / saving / lastSavedId / flowError（关掉即放弃，杜绝脏残留）；
   *  Sprint 4 互斥：打开 flow 时关闭星图（关闭后不恢复） */
  openFlow: (step) =>
    set({
      flow: step,
      draft: { songId: null, songTitle: null, lyricText: null, memoryText: '', memoryTag: null, starColor: 'warm-gold' },
      saving: false,
      lastSavedId: null,
      flowError: null,
      memoryMapOpen: false, // 与星图互斥
      memoryMapSongId: null,
      selectedStarId: null, // 不残留记忆卡
    }),
  /** 步间跳转（不清 draft） */
  setFlow: (flow) => set({ flow, flowError: null }),
  /** 局部更新草稿 */
  updateDraft: (patch) => set((s) => ({ draft: { ...s.draft, ...patch } })),
  /** 关闭流程；保存中不可关（防丢记录） */
  closeFlow: () => {
    if (get().saving) return
    set({ flow: null, flowError: null })
  },
  /** Sprint 4：打开星图（与 flow 互斥：先关 flow；不恢复旧 flow；不残留记忆卡） */
  openMemoryMap: (view) =>
    set({
      memoryMapOpen: true,
      memoryMapView: view || 'map',
      flow: null, // 互斥：星图打开时关闭创建流程
      flowError: null,
      selectedStarId: null, // 清残留
    }),
  /** 关闭星图（清 song-detail 选中与记忆卡残留；不恢复 flow） */
  closeMemoryMap: () =>
    set({ memoryMapOpen: false, memoryMapView: 'map', memoryMapSongId: null, selectedStarId: null }),
  /** 星图内切换视图（song-detail 需带歌 id；进入 detail 时清记忆卡残留） */
  setMemoryMapView: (view, songId) =>
    set({
      memoryMapView: view,
      memoryMapSongId: view === 'song-detail' ? songId || null : null,
      selectedStarId: null,
    }),
  /** 最近选择歌曲（StepSong 置顶展示，最多 3 个，新选择前移） */
  recordRecentSong: (songId) => {
    if (typeof window === 'undefined' || !songId) return
    try {
      const prev = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]')
      const arr = [songId, ...prev.filter((id) => id !== songId)].slice(0, 3)
      localStorage.setItem(RECENT_KEY, JSON.stringify(arr))
    } catch {
      // localStorage 不可用静默（最近选择是纯增益功能）
    }
  },
  getRecentSongs: () => {
    if (typeof window === 'undefined') return []
    try {
      const ids = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]')
      return ids.map((id) => findSong(id)).filter(Boolean)
    } catch {
      return []
    }
  },
  /** 保存星星（私有记录，visibility 恒为 private，无公开 UI） */
  saveStar: async () => {
    const { draft, saving } = get()
    if (saving || !draft.songId) return
    set({ saving: true, flowError: null })
    const now = Date.now()
    const id = `ms_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`
    // 歌手名从全量歌曲表运行时查（含专辑曲目；歌曲信息与 UI 分离，draft 不双份维护）
    const song = findSong(draft.songId)
    // 槽位分配：现有全量 + 本条新记录一起算，写入后再落库（单次写入即含槽位）
    const existing = await listMemoryStars()
    const { records } = assignSlots([...existing, { id, createdAt: now }])
    const placed = records.find((r) => r.id === id)
    const record = {
      id,
      songId: draft.songId,
      songTitle: draft.songTitle,
      artist: song?.artist || null,
      lyricText: draft.lyricText || null,
      memoryText: (draft.memoryText || '').slice(0, MEMORY_MAX_LEN),
      memoryTag: draft.memoryTag,
      starColor: draft.starColor,
      createdAt: now,
      updatedAt: now,
      visibility: 'private',
      everPublic: false,
      consentAt: null,
      consentVersion: '1',
      treePosition: typeof placed?.treePosition === 'number' ? placed.treePosition : null, // 待点亮兜底
    }
    try {
      await putMemoryStar(record)
      set({
        saving: false,
        lastSavedId: id,
        flow: 'done',
        starBornAt: now, // 点亮动画启动（MemoryStars 驱动；done 卡可跳过）
        lastBornId: id,
        memoryStars: snapshotStars([...get().memoryStars.map((r) => ({ ...r })), record]),
      })
      get().recordRecentSong(draft.songId)
    } catch {
      // 失败保留 draft 可重试
      set({ saving: false, flowError: '保存失败' })
    }
  },

  /** 修改记忆星（卡片编辑态：记忆文字 / 颜色）；updatedAt 刷新，treePosition 不动 */
  updateStar: async (id, patch) => {
    const cur = get().memoryStars.find((r) => r.id === id)
    if (!cur) return
    const updated = {
      ...cur,
      ...patch,
      ...(patch.memoryText !== undefined ? { memoryText: patch.memoryText.slice(0, MEMORY_MAX_LEN) } : {}),
      updatedAt: Date.now(),
    }
    try {
      await putMemoryStar(updated)
    } catch {
      // 存储失败仍更新内存（下次 load 以存储为准）
    }
    set((s) => ({
      memoryStars: s.memoryStars.map((r) => (r.id === id ? updated : r)),
    }))
  },

  /** 跳过点亮动画：清 starBornAt，新星直接以最终姿态停在树上 */
  skipStarFlight: () => set({ starBornAt: null }),

  /**
   * 启动加载星星（幂等）：全量读取 → 槽位分配 → 存量 null 惰性迁移写回。
   * 写回失败静默（内存中 index 仍生效，下次 load 重算）。
   */
  loadStars: async () => {
    if (get().starsLoaded) return
    set({ starsLoaded: true })
    try {
      const all = await listMemoryStars()
      const { records, migrated } = assignSlots(all)
      await Promise.allSettled(migrated.map((r) => putMemoryStar(r)))
      set({ memoryStars: snapshotStars(records) })
    } catch {
      // 存储不可用：星星保持空列表，页面正常可用
    }
  },

  /** 保存/删除后重算（不做幂等检查，逻辑与 loadStars 一致） */
  refreshStars: async () => {
    try {
      const all = await listMemoryStars()
      const { records, migrated } = assignSlots(all)
      await Promise.allSettled(migrated.map((r) => putMemoryStar(r)))
      set({ memoryStars: snapshotStars(records) })
    } catch {
      // 静默：保留现有 memoryStars
    }
  },

  /** 删除星星；不重排其他星的 treePosition（位置稳定的关键），列表/卡片联动复位 */
  deleteStar: async (id) => {
    try {
      await deleteMemoryStar(id)
    } catch {
      // 存储失败仍从内存移除（本次会话一致），下次 load 以存储为准
    }
    set((s) => ({
      memoryStars: s.memoryStars.filter((r) => r.id !== id),
      selectedStarId: s.selectedStarId === id ? null : s.selectedStarId,
    }))
  },

  setSelectedStarId: (selectedStarId) => set({ selectedStarId }),

  // —— Sprint 3.1 记忆星显隐 ——
  /** 记忆星开关：持久化 localStorage；关闭时收口聚焦态（记忆卡），不动 IndexedDB */
  setShowMemoryStars: (v) => {
    if (typeof window !== 'undefined') localStorage.setItem('xmas.memoryStars', v ? '1' : '0')
    set((s) => ({ showMemoryStars: v, selectedStarId: v ? s.selectedStarId : null }))
  },

  // —— Lyric Halo ——
  /** 显隐开关（设置面板 toggle），持久化 localStorage（对齐 xmas.volume 命名） */
  setLyricHaloOn: (v) => {
    if (typeof window !== 'undefined') localStorage.setItem('xmas.lyricHalo', v ? '1' : '0')
    set({ lyricHaloOn: v })
  },
  /** 切歌：旧歌词的聚焦态属于旧歌，强制退出（光环保持、淡出淡入由渲染层处理） */
  setLyricSongId: (id) => set((s) => ({ lyricSongId: id, lyricFocus: null })),
  /** 进歌词聚焦：清照片聚焦（两个聚焦态互斥，另一方向在 setFocusIndex 收口） */
  setLyricFocus: (lyricFocus) => set({ lyricFocus, focusIndex: -1 }),

  /**
   * 树形态 → 预备收紧 → 爆散 → 星云
   * 时间轴（规范第九章）：0-300ms 预备释放 → 300-2400ms 爆散与星云形成
   */
  triggerBloom: () => {
    const { phase } = get()
    if (phase !== 'tree') return
    if (get().flow) return // 流程进行中冻结相位切换（手势路径不经过被 mask 挡住的 canvas，需显式守卫）
    set({ phase: 'blooming', focusIndex: -1, lyricFocus: null, gestureActionAt: Date.now() })
    resetAlbumPulse() // 兜底：星云联动光效在非星云态不适用，切态统一清理（防残留）
    progressTween?.kill()
    gsap.killTweensOf(anim.anticipation)
    const tl = gsap.timeline({
      onComplete: () => {
        anim.anticipation.value = 0
        set({ phase: 'nebula' })
      },
    })
    // 预备：星星增强、树体收紧、蓄力（0.3s）
    tl.to(anim.anticipation, { value: 1, duration: 0.3, ease: 'power2.out' })
    // 爆散：预备力释放，粒子向外运动（总时长 ~2.4s）
    tl.to(anim.anticipation, { value: 0, duration: 0.5, ease: 'power2.inOut' }, 0.3)
    progressTween = gsap.to(anim.progress, {
      value: 1,
      duration: 2.3,
      ease: 'power2.inOut',
      delay: 0.25,
    })
  },

  /** 星云 → 分层收回 → 树 */
  triggerCollapse: () => {
    const { phase } = get()
    if (phase !== 'nebula') return
    if (get().flow) return // 同上：流程进行中冻结
    set({ phase: 'collapsing', focusIndex: -1, lyricFocus: null, gestureActionAt: Date.now() })
    resetAlbumPulse() // 星云 → 收回：联动光效随星云态结束统一清理
    ringTween?.kill()
    progressTween?.kill()
    gsap.killTweensOf(anim.anticipation)
    progressTween = gsap.to(anim.progress, {
      value: 0,
      duration: 2.0,
      ease: 'power2.inOut',
      onComplete: () => {
        anim.anticipation.value = 0
        anim.ring.value = 0
        set({ phase: 'tree' })
      },
    })
  },

  /** 照片环旋转，dir = +1 / -1 */
  rotateRing: (dir) => {
    if (get().phase !== 'nebula' || get().focusIndex >= 0) return
    ringTween?.kill()
    ringTween = gsap.to(anim.ring, {
      value: anim.ring.value + dir * RING_STEP,
      duration: 0.8,
      ease: 'power2.inOut',
    })
  },

  /**
   * 专辑点击 → 星云粒子联动（Stage B-1）：
   * 记录点击命中点世界坐标，GSAP 唯一写入者驱动 anim.albumPulse.t 0→1（2.4s），
   * 粒子 shader 据此计算传播前沿。新事件 kill 旧事件，不出现多个 pulse 同时写入。
   * point 在 action 内 copy 进共享 Vector3，不保存 R3F 事件临时引用。
   *
   * Stage B-2 追加：同一 action 内驱动 starBoost 顶星反馈时间轴——
   * 0.7s 延迟（粒子先响应，星星不抢焦点）→ 1.4s 升至柔和峰值 → 0.8s 自然恢复，
   * 总时长约 2.9s。用 .to()（非 fromTo）从当前值续接，重触发时无跳变。
   */
  triggerAlbumPulse: (point) => {
    if (get().phase !== 'nebula') return
    if (get().flow) return // 流程覆盖层打开时不做场景光效（对齐 triggerBloom 守卫）
    if (!point) return
    anim.albumPulse.point.set(point.x, point.y, point.z)
    albumPulseTween?.kill()
    gsap.killTweensOf(anim.albumPulse.t)
    albumPulseTween = gsap.fromTo(
      anim.albumPulse.t,
      { value: 0 },
      {
        value: 1,
        duration: 2.4,
        ease: 'none',
        onComplete: () => {
          anim.albumPulse.t.value = -1
          anim.albumPulse.point.set(0, -100, 0)
          albumPulseTween = null
        },
      }
    )
    // 顶星反馈：唯一 GSAP 写入者；重触发时 kill 旧时间轴再续接（kill 后由 resetAlbumPulse 兜底复位）
    starBoostTween?.kill()
    gsap.killTweensOf(anim.starBoost)
    starBoostTween = gsap
      .timeline()
      .to(anim.starBoost, { value: 1, duration: 1.4, delay: 0.7, ease: 'sine.inOut' })
      .to(anim.starBoost, { value: 0, duration: 0.8, ease: 'sine.inOut' })
  },

  setFocusIndex: (focusIndex) => {
    // 只埋「从无聚焦进入某张专辑」；专辑间左右切换（src 已是 FOCUS）不重复计
    const prev = get().focusIndex
    if (focusIndex >= 0 && prev < 0) trackEvent('album_focus', { index: focusIndex })
    return set((s) => ({ focusIndex, lyricFocus: focusIndex >= 0 ? null : s.lyricFocus }))
  },
}))

// 调试钩子：供自动化测试读取状态（必须在 useStore 声明之后）
if (typeof window !== 'undefined') {
  window.__store = useStore
  window.__anim = anim
}

/**
 * 场景状态 → 首页 UI 可见性映射（产品状态与 UI 分离，不侵入 3D 逻辑）
 * TREE：Hero + CTA + 播放器 + 手势提示
 * BLOOMING：Hero/CTA 淡出
 * NEBULA：隐藏 Hero，显示探索提示
 * FOCUS：隐藏全部首页 UI
 * COLLAPSING：首页 UI 逐渐恢复
 */
export function uiVis(phase, focusIndex, lyricFocus = null) {
  const focused = focusIndex >= 0 || !!lyricFocus
  return {
    header: !focused,
    hero: phase === 'tree' && !focused,
    hint: !focused && (phase === 'tree' || phase === 'nebula'),
    player: !focused && (phase === 'tree' || phase === 'nebula' || phase === 'blooming'),
    nebulaActions: phase === 'nebula' && !focused,
    focusActions: focusIndex >= 0, // 照片返回按钮：仅照片聚焦（歌词聚焦的关闭在 LyricFocusCard 内）
    lyricCard: !!lyricFocus, // 歌词聚焦卡（LyricFocusCard 唯一消费方）
  }
}

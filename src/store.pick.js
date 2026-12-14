/**
 * Stage 2-B · PICK YOUR EASON NIGHT 选择状态。
 * 独立 localStorage key；不触碰 IndexedDB MemoryStars / 用户记忆 / 服务端。
 * 数据只保存 sessionId + selectedAt，不收集任何个人身份信息。
 */
import { create } from 'zustand'
import { getSession } from './data/recordingSessions'
import { useRecordingStore } from './store.recording'
import { useStore } from './store'
import { trackEvent } from './utils/eventTracking'

export const PICK_KEY = 'eason-night-pick'

const memoryStorage = {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {},
}

function storage() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return memoryStorage
    // 隐私模式下 localStorage 可能抛出；静默降级为内存存储
    window.localStorage.getItem(PICK_KEY)
    return window.localStorage
  } catch {
    return memoryStorage
  }
}

/** 读取并校验持久化 PICK；无效 sessionId / 非法结构一律清除，不进入状态 */
export function readStoredPick(store = storage()) {
  try {
    const raw = store.getItem(PICK_KEY)
    if (!raw) return { sessionId: null, selectedAt: null }
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') throw new Error('bad shape')
    if (typeof parsed.sessionId !== 'string' || !getSession(parsed.sessionId)) throw new Error('bad id')
    if (typeof parsed.selectedAt !== 'string' || Number.isNaN(Date.parse(parsed.selectedAt))) {
      throw new Error('bad time')
    }
    return { sessionId: parsed.sessionId, selectedAt: parsed.selectedAt }
  } catch {
    try { store.removeItem(PICK_KEY) } catch { /* 无法写入时忽略 */ }
    return { sessionId: null, selectedAt: null }
  }
}

function writePick(pick, store = storage()) {
  try {
    store.setItem(PICK_KEY, JSON.stringify(pick))
  } catch {
    // 存储不可用时仍允许本次会话内选择
  }
}

const initial = readStoredPick()

export const usePickStore = create((set, get) => ({
  sessionId: initial.sessionId,
  selectedAt: initial.selectedAt,
  panelOpen: false,
  posterOpen: false,
  pendingOpen: false, // 首页主入口在树态触发：等既有 phase 到 nebula 后再打开，不新增状态机
  albumContext: null, // { albumName, sessionIds }：从 FOCUS 进入时的关联场次上下文
  focusSessionId: null, // 从 FOCUS 进入时优先定位的场次
  notice: null, // 分享操作反馈（成功 / 取消 / 降级）

  /** 唯一选择入口：任意已核实 sessionId 可选，可反复更换；无效 ID 直接拒绝 */
  setPick: (sessionId) => {
    if (!getSession(sessionId)) return false
    const pick = { sessionId, selectedAt: new Date().toISOString() }
    writePick(pick)
    set(pick)
    trackEvent('session_pick', { sessionId, number: getSession(sessionId)?.sessionNumber })
    // 3D 星只读取该字段做轻微放大/光晕，不改变日历 selectedId
    useRecordingStore.getState().setPickedId(sessionId)
    return true
  },

  clearPick: () => {
    try { storage().removeItem(PICK_KEY) } catch { /* 忽略 */ }
    set({ sessionId: null, selectedAt: null })
    useRecordingStore.getState().setPickedId(null)
  },

  openPanel: (context = null, focusSessionId = null, source = null) => {
    // source 显式传入时优先；否则沿用原有 focus/calendar 规则，保持既有埋点可比性
    trackEvent('pick_open', { source: source || (context ? 'focus' : 'calendar') })
    set({ panelOpen: true, posterOpen: false, albumContext: context, focusSessionId, notice: null })
  },

  closePanel: () => set({ panelOpen: false, posterOpen: false, pendingOpen: false }),

  /** 首页主入口：星云态直接开，树/过渡态先记请求，等 phase 就绪由 PickYourNight 消费 */
  requestOpen: () => {
    if (typeof window !== 'undefined' && useStore.getState().phase === 'nebula') {
      set({ panelOpen: true, posterOpen: false, pendingOpen: false })
    } else {
      set({ pendingOpen: true })
    }
  },
  cancelPendingOpen: () => set({ pendingOpen: false }),
  consumePendingOpen: () => {
    trackEvent('pick_open', { source: 'pending' })
    set({ pendingOpen: false, panelOpen: true, posterOpen: false })
  },

  openPoster: () => {
    if (!get().sessionId) return false
    trackEvent('poster_generate', { sessionId: get().sessionId })
    set({ posterOpen: true, notice: null })
    return true
  },

  closePoster: () => set({ posterOpen: false }),
  setNotice: (notice) => set({ notice }),
}))

// 初始已从 localStorage 恢复的选择同步给 3D 星（不写回存储）
if (initial.sessionId) useRecordingStore.getState().setPickedId(initial.sessionId)

if (typeof window !== 'undefined') {
  window.__pickStore = usePickStore
  window.__pickStorageKey = PICK_KEY
}

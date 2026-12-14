/**
 * 录音星历功能独立状态（Stage 1）。
 * 不写全局 store.js：phase / focusIndex / setFocusIndex 等状态机保持原样，
 * 本 store 只管「星历面板开关 / 月份 / 选中场次 / FOCUS 返回现场」。
 */
import { create } from 'zustand'
import { MONTHS, SESSIONS } from './data/recordingSessions'
import { useStore } from './store'

export const useRecordingStore = create((set, get) => ({
  open: false, // 星历面板是否显示（FOCUS 期间由组件层隐藏，状态不清空）
  view: 'calendar', // 'calendar' | 'detail'
  month: MONTHS[0].key,
  selectedId: null,
  hoverId: null,
  pickedId: null, // Stage 2-B：PICK 星标高亮，独立于日历 selectedId，不打开详情
  focusReturnId: null, // 进入专辑 FOCUS 前保存的场次 ID
  pendingAlbumIndex: null, // 等待 FOCUS 可用的专辑索引（树态点击时先绽放，桥接组件等星云态再聚焦）
  sessionFocusIndex: null, // Stage 3-B：从专辑 FOCUS 打开场次详情前保存的专辑索引（返回时恢复）

  openCalendar: () => set({ open: true, view: 'calendar', focusReturnId: null, sessionFocusIndex: null }),

  /** 选中场次（3D 星与星历列表共用）：同步高亮 + 打开详情 */
  selectSession: (id) => {
    if (!SESSIONS.some((s) => s.id === id)) return
    const session = SESSIONS.find((s) => s.id === id)
    set({ open: true, view: 'detail', selectedId: id, month: session.month })
  },

  /** 从详情返回星历列表（不清 selectedId，星体高亮保持）；FOCUS 来源的详情则恢复原专辑 FOCUS */
  backToCalendar: () => {
    if (get().leaveSessionDetail()) return
    set({ view: 'calendar' })
  },

  /** 月份切换：只改面板状态，不触碰场景状态机 */
  setMonth: (month) => set({ month }),

  setHover: (hoverId) => set({ hoverId }),

  /** PICK 星标：只影响轻微放大/光晕，不改变星历选中态 */
  setPickedId: (pickedId) => set({ pickedId }),

  close: () => {
    if (get().leaveSessionDetail()) return
    set({ open: false, view: 'calendar', hoverId: null, focusReturnId: null })
  },

  /** Stage 3-B：从专辑 FOCUS 打开场次详情。复用 selectSession 的数据路径，不建第二套详情状态：
   *  保存原专辑索引 → 打开既有详情 → 退出 FOCUS（面板要求 focusIndex < 0 才可见）。
   *  RecordingFocusBridge 的恢复逻辑只认 focusReturnId（此处恒为 null），不会误触发。 */
  openSessionFromFocus: (id, albumIndex) => {
    if (!SESSIONS.some((s) => s.id === id)) return false
    const session = SESSIONS.find((s) => s.id === id)
    set({ open: true, view: 'detail', selectedId: id, month: session.month, sessionFocusIndex: albumIndex })
    useStore.getState().setFocusIndex(-1) // 退回星云墙让星历面板可见；返回时由 leaveSessionDetail 还原
    return true
  },

  /** 从 FOCUS 打开的详情返回/关闭：关面板并恢复原专辑 FOCUS；非 FOCUS 来源返回 false 走原路径 */
  leaveSessionDetail: () => {
    const idx = get().sessionFocusIndex
    if (idx === null || idx < 0) return false
    set({ open: false, view: 'calendar', hoverId: null, sessionFocusIndex: null })
    useStore.getState().setFocusIndex(idx)
    return true
  },

  /** 进入专辑 FOCUS 前保存场次，供返回时恢复详情 */
  prepareFocusReturn: () => {
    const id = get().selectedId
    if (id) set({ focusReturnId: id })
  },

  /** FOCUS 返回后恢复原场次详情；无保存现场则不做任何事 */
  restoreFromFocus: () => {
    const id = get().focusReturnId
    if (!id) return false
    set({ open: true, view: 'detail', selectedId: id, focusReturnId: null })
    return true
  },

  clearFocusReturn: () => set({ focusReturnId: null }),

  requestAlbumFocus: (index) => set({ pendingAlbumIndex: index }),
  clearPendingAlbumFocus: () => set({ pendingAlbumIndex: null }),
}))

// 调试钩子：与 window.__store / window.__anim 同范式，供自动化测试读取与驱动
if (typeof window !== 'undefined') {
  window.__recordingStore = useRecordingStore
}

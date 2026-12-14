import { useEffect, useRef } from 'react'
import { MONTHS, sessionsByMonth, sessionStatus, getSession } from '../../data/recordingSessions'
import { useRecordingStore } from '../../store.recording'
import { useStore } from '../../store'
import { usePickStore } from '../../store.pick'
import { photoSlot } from '../../utils/geometry'
import RecordingSessionDetail from './RecordingSessionDetail'

const STATUS_LABEL = { upcoming: '即将', recording: '今日', completed: '已过' }

/**
 * FOCUS 桥接（常驻、不渲染）：
 * - 等待星云态就绪后执行既有 setFocusIndex + triggerAlbumPulse（不重写聚焦动画）；
 * - 检测 FOCUS 退出（focusIndex ≥0 → -1），恢复进入前保存的场次详情。
 * 这样即使面板在绽放/聚焦期间隐藏，状态也不会丢。
 */
export function RecordingFocusBridge() {
  const phase = useStore((s) => s.phase)
  const focusIndex = useStore((s) => s.focusIndex)
  const pending = useRecordingStore((s) => s.pendingAlbumIndex)
  const prevFocus = useRef(focusIndex)

  useEffect(() => {
    if (pending === null || phase !== 'nebula' || focusIndex >= 0) return
    const idx = pending
    useRecordingStore.getState().clearPendingAlbumFocus()
    const s = useStore.getState()
    s.setFocusIndex(idx) // 唯一专辑聚焦入口，与点击照片完全一致
    s.triggerAlbumPulse(photoSlot(idx).pos) // 沿用既有星云联动，不改 pulse 时长/颜色
  }, [pending, phase, focusIndex])

  useEffect(() => {
    if (prevFocus.current >= 0 && focusIndex < 0) {
      useRecordingStore.getState().restoreFromFocus()
    }
    prevFocus.current = focusIndex
  }, [focusIndex])

  return null
}

/** 独立星历面板：三月份 tabs + 场次列表；选中后切到场次详情 */
export default function RecordingCalendar() {
  const open = useRecordingStore((s) => s.open)
  const view = useRecordingStore((s) => s.view)
  const month = useRecordingStore((s) => s.month)
  const selectedId = useRecordingStore((s) => s.selectedId)
  const setMonth = useRecordingStore((s) => s.setMonth)
  const selectSession = useRecordingStore((s) => s.selectSession)
  const backToCalendar = useRecordingStore((s) => s.backToCalendar)
  const close = useRecordingStore((s) => s.close)
  const openPickPanel = usePickStore((s) => s.openPanel)
  const pickPanelOpen = usePickStore((s) => s.panelOpen)
  const pickPosterOpen = usePickStore((s) => s.posterOpen)

  const phase = useStore((s) => s.phase)
  const focusIndex = useStore((s) => s.focusIndex)
  const flow = useStore((s) => s.flow)
  const lyricFocus = useStore((s) => s.lyricFocus)
  const memoryMapOpen = useStore((s) => s.memoryMapOpen)

  // 首页（树态）保持纯净：星历面板只在点击圣诞树绽放后的星云态显示。
  // FOCUS / 流程 / 星图 / 形态过渡期间隐藏面板，但不清空 recording store。
  const show =
    open &&
    phase === 'nebula' &&
    !flow &&
    !memoryMapOpen &&
    focusIndex < 0 &&
    !pickPanelOpen &&
    !pickPosterOpen

  // ESC 分层：面板打开时先关面板，不让全局 ESC 误改场景状态
  useEffect(() => {
    if (!show) return undefined
    const onKey = (e) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopPropagation()
      e.stopImmediatePropagation()
      close()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [show, close])

  if (!show) return null

  const months = sessionsByMonth()
  const current = months.find((m) => m.key === month) || months[0]
  const session = view === 'detail' ? getSession(selectedId) : null

  return (
    <div className="rc-panel" data-testid="recording-calendar" role="dialog" aria-label="录音星历">
      <div className="rc-head">
        <div>
          <p className="rc-head__eyebrow">RECORDING CONSTELLATION</p>
          <h2 className="rc-head__title">26 夜录音星历</h2>
        </div>
        <button className="rc-pick-btn" onClick={() => openPickPanel()} data-testid="rc-pick-entry">
          PICK YOUR NIGHT
        </button>
        <button className="rc-close" onClick={close} aria-label="关闭星历" data-testid="rc-close">
          ✕
        </button>
      </div>

      <div className="rc-tabs" role="tablist">
        {MONTHS.map((m) => (
          <button
            key={m.key}
            role="tab"
            aria-selected={m.key === current.key}
            className={`rc-tab ${m.key === current.key ? 'rc-tab--on' : ''}`}
            data-testid={`rc-month-${m.key}`}
            onClick={() => setMonth(m.key)}
          >
            {m.label}
          </button>
        ))}
      </div>

      {session ? (
        <RecordingSessionDetail session={session} onBack={backToCalendar} />
      ) : (
        <div className="rc-list" data-testid="rc-session-list">
          {current.sessions.map((s) => {
            const status = sessionStatus(s)
            return (
              <button
                key={s.id}
                className="rc-row"
                data-testid={`rc-session-${s.id}`}
                onClick={() => selectSession(s.id)}
              >
                <span className={`rc-row__dot rc-row__dot--${status}`} aria-hidden />
                <span className="rc-row__date">{String(s.day).padStart(2, '0')} {s.weekday}</span>
                <span className="rc-row__no">#{String(s.sessionNumber).padStart(2, '0')}</span>
                <span className="rc-row__status">{STATUS_LABEL[status]}</span>
                <span className="rc-row__chevron" aria-hidden>›</span>
              </button>
            )
          })}
        </div>
      )}

      <p className="rc-foot">来源：官方场次表 · 共 26 场</p>
    </div>
  )
}

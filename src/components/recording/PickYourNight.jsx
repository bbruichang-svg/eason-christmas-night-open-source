import { useEffect, useMemo, useRef, useState } from 'react'
import ALBUMS from '../../data/albums'
import {
  MONTHS, SESSIONS, getSession, sessionsByMonth, findAlbumIndex,
} from '../../data/recordingSessions'
import { usePickStore } from '../../store.pick'
import { useStore } from '../../store'
import { useAlbumPickStats } from '../../utils/fanpicks/useAlbumPickStats'
import { setPick as fpSetPick } from '../../utils/fanpicks/fanPicksApi'
import { syncLocalPickToSupabase } from '../../utils/fanpicks/localPickMigration'

const dateLabel = (s) => `${s.date} ${s.weekday}`

function verifiedAlbums(session) {
  return session.albumIds
    .map((id) => ({ id, index: findAlbumIndex(id) }))
    .filter((a) => a.index >= 0 && a.index < ALBUMS.length)
}

/**
 * 26 选 1 面板：复用 SESSIONS（不新增第二套数据）。
 * 从星历或 FOCUS 进入；FOCUS 进入时带 albumContext，标记该专辑的关联场次。
 */
export default function PickYourNight() {
  const panelOpen = usePickStore((s) => s.panelOpen)
  const posterOpen = usePickStore((s) => s.posterOpen)
  const pendingOpen = usePickStore((s) => s.pendingOpen)
  const sessionId = usePickStore((s) => s.sessionId)
  const albumContext = usePickStore((s) => s.albumContext)
  const focusSessionId = usePickStore((s) => s.focusSessionId)
  const setPick = usePickStore((s) => s.setPick)
  const openPoster = usePickStore((s) => s.openPoster)
  const closePanel = usePickStore((s) => s.closePanel)
  const closePoster = usePickStore((s) => s.closePoster)
  const phase = useStore((s) => s.phase)

  const focusSession = focusSessionId ? getSession(focusSessionId) : null
  const [month, setMonth] = useState(focusSession?.month || MONTHS[0].key)
  const listRef = useRef(null)

  // 场景离开星云态时收起弹层；不改变 PICK 本身
  useEffect(() => {
    if (panelOpen && phase !== 'nebula') closePanel()
  }, [panelOpen, phase, closePanel])

  // 面板打开时做一次旧本地选择迁移（幂等；未配置/失败静默，不影响界面交互）
  useEffect(() => {
    if (!panelOpen || phase !== 'nebula') return
    syncLocalPickToSupabase().catch(() => { /* 身份/网络失败静默：不产生控制台错误 */ })
  }, [panelOpen, phase])

  /** 本地立即选中；Supabase 写入最佳努力（未配置/失败静默），成功后统计自动失效并重取 */
  const pickRow = (sid) => {
    const ok = setPick(sid)
    if (!ok) return
    fpSetPick(sid).catch(() => { /* 统计与写入失败均静默：本地体验不受影响 */ })
  }

  // 首页主入口：树态提交的请求在星云态就绪后消费（不新增 phase，不重写 bloom）
  useEffect(() => {
    if (pendingOpen && phase === 'nebula') {
      usePickStore.getState().consumePendingOpen()
    }
  }, [pendingOpen, phase])

  // ESC 分层：海报先关，再关选择面板；不让全局 ESC 误退出 FOCUS
  useEffect(() => {
    if (!panelOpen) return undefined
    const onKey = (e) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopPropagation()
      e.stopImmediatePropagation()
      if (usePickStore.getState().posterOpen) closePoster()
      else closePanel()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [panelOpen, closePanel, closePoster])

  // 从 FOCUS 进入时定位到当前专辑的关联场次
  useEffect(() => {
    if (!panelOpen || !focusSessionId || posterOpen) return
    setMonth(getSession(focusSessionId)?.month || MONTHS[0].key)
    const t = setTimeout(() => {
      const list = listRef.current
      const el = list?.querySelector(`[data-testid="pyn-session-${focusSessionId}"]`)
      if (!list || !el) return
      // 统一顶部对齐：列表固定整数行高，居中定位会让上下行都露出半截
      const delta = el.getBoundingClientRect().top - list.getBoundingClientRect().top
      list.scrollTop += delta - 4
    }, 80)
    return () => clearTimeout(t)
  }, [panelOpen, focusSessionId, posterOpen])

  const months = useMemo(() => sessionsByMonth(), [])
  const current = months.find((m) => m.key === month) || months[0]
  const picked = sessionId ? getSession(sessionId) : null
  const contextIds = albumContext?.sessionIds || []
  const show = panelOpen && phase === 'nebula' && !posterOpen

  // 专辑真实人气（Stage 2-E-B2）：三态由 Hook 统一管理；未配置/失败 → 暂不可用，不伪造 0
  const pickStats = useAlbumPickStats()

  if (!show) return null

  return (
    <div
      className="pyn-overlay pyn-overlay--picker"
      data-testid="pyn-picker-overlay"
      onClick={(e) => { if (e.target === e.currentTarget) closePanel() }}
    >
    <div className="pyn-panel" data-testid="pick-your-night" role="dialog" aria-modal="true" aria-label="PICK YOUR EASON NIGHT">
      <div className="pyn-head">
        <div>
          <p className="pyn-eyebrow">PICK YOUR EASON NIGHT</p>
          <h2 className="pyn-title">选出你的那一夜</h2>
          <p className="pyn-question">26 场重录音乐会，你最想亲临哪一场？</p>
        </div>
        <button className="pyn-close" onClick={closePanel} aria-label="关闭选择面板" data-testid="pyn-close">✕</button>
      </div>

      {albumContext && (
        <div className="pyn-context" data-testid="pyn-context">
          <span className="pyn-context__tag">ALBUM CONTEXT</span>
          <span className="pyn-context__name">{albumContext.albumName}</span>
          <span className="pyn-context__hint">已标记该专辑关联场次</span>
        </div>
      )}

      <div className="pyn-tabs" role="tablist">
        {months.map((m) => (
          <button
            key={m.key}
            role="tab"
            aria-selected={m.key === current.key}
            className={`pyn-tab ${m.key === current.key ? 'pyn-tab--on' : ''}`}
            data-testid={`pyn-month-${m.key}`}
            onClick={() => setMonth(m.key)}
          >
            {m.label}
          </button>
        ))}
      </div>

      {/* 真实人气状态行：加载中 / 暂不可用才显示；成功时人数直接标在场次专辑上（含真实 0） */}
      {pickStats.status === 'unavailable' && (
        <p className="pyn-stats pyn-stats--unavailable" data-testid="pyn-stats">人气统计暂不可用</p>
      )}
      {pickStats.status === 'loading' && pickStats.byAlbum.size === 0 && (
        <p className="pyn-stats" data-testid="pyn-stats">人气统计加载中…</p>
      )}

      <div className="pyn-list" ref={listRef} data-testid="pyn-session-list">
        {current.sessions.map((s) => {
          const albums = verifiedAlbums(s)
          const selected = s.id === sessionId
          return (
            <button
              key={s.id}
              className={`pyn-row ${selected ? 'pyn-row--on' : ''}`}
              aria-pressed={selected}
              data-testid={`pyn-session-${s.id}`}
              onClick={() => pickRow(s.id)}
            >
              <span className="pyn-row__star" aria-hidden>{selected ? '★' : '☆'}</span>
              <span className="pyn-row__main">
                <span className="pyn-row__no">#{String(s.sessionNumber).padStart(2, '0')}</span>
                <span className="pyn-row__date">{dateLabel(s)}</span>
                {contextIds.includes(s.id) && <span className="pyn-row__context">THIS ALBUM</span>}
              </span>
              {albums.length > 0 ? (
                <span className="pyn-row__albums">
                  {albums.map((a) => {
                    const count = pickStats.byAlbum.get(a.id)
                    return (
                      <span className="pyn-row__album" key={a.id} title={ALBUMS[a.index].name}>
                        <img src={ALBUMS[a.index].url} alt="" />
                        <em>{ALBUMS[a.index].name}</em>
                        {count !== undefined && (
                          <b className="pyn-row__count" data-testid={`pyn-count-${a.id}`}>{count}人</b>
                        )}
                      </span>
                    )
                  })}
                </span>
              ) : (
                <span className="pyn-row__unknown">专辑关联待核实</span>
              )}
            </button>
          )
        })}
      </div>

      <div className="pyn-foot">
        <div className="pyn-current" data-testid="pyn-current">
          {picked ? (
            <>
              <span data-testid="pyn-current-no">#{String(picked.sessionNumber).padStart(2, '0')}</span>
              <span data-testid="pyn-current-date">{dateLabel(picked)}</span>
            </>
          ) : (
            <span>尚未选择 · 点击任意场次</span>
          )}
        </div>
        <button
          className="pyn-generate"
          onClick={openPoster}
          disabled={!sessionId}
          data-testid="pyn-generate"
        >
          GENERATE POSTER ↗
        </button>
      </div>
    </div>
    </div>
  )
}

/** 供测试/调试读取的选择摘要（不含任何个人身份信息） */
export function pickSummary() {
  const id = usePickStore.getState().sessionId
  const s = id ? getSession(id) : null
  return s ? { sessionId: s.id, number: s.sessionNumber, date: s.date } : null
}

export { SESSIONS }

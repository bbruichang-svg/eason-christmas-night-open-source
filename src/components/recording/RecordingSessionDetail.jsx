import ALBUMS from '../../data/albums'
import { findAlbumIndex, sessionStatus, RECORDING_INFO } from '../../data/recordingSessions'
import { useRecordingStore } from '../../store.recording'
import { useStore } from '../../store'
import { usePickStore } from '../../store.pick'

const STATUS_LABEL = {
  upcoming: '即将到来',
  recording: '今日场次',
  completed: '已结束',
}

/** 场次详情：日期/编号/时间/场地/关联专辑；专辑入口复用现有 FOCUS，不重写动画 */
export default function RecordingSessionDetail({ session, onBack }) {
  const prepareFocusReturn = useRecordingStore((s) => s.prepareFocusReturn)
  const requestAlbumFocus = useRecordingStore((s) => s.requestAlbumFocus)
  const openPickPanel = usePickStore((s) => s.openPanel)
  const status = sessionStatus(session)
  const albums = session.albumIds
    .map((id) => ({ id, index: findAlbumIndex(id) }))
    .filter((a) => a.index >= 0 && a.index < ALBUMS.length)

  const enterAlbum = (index) => {
    prepareFocusReturn() // 保存场次，FOCUS 返回后由 bridge 恢复本详情
    requestAlbumFocus(index)
    const s = useStore.getState()
    if (s.phase === 'tree') s.triggerBloom() // 现有 FOCUS 只在星云态可用；沿用既有绽放入口
  }

  return (
    <div className="rc-detail" data-testid="recording-session-detail">
      <button className="rc-back" onClick={onBack} data-testid="rc-detail-back">
        ← 返回星历
      </button>

      <p className="rc-detail__no" data-testid="rc-detail-number">
        SESSION {String(session.sessionNumber).padStart(2, '0')} / 26
      </p>
      <h3 className="rc-detail__date" data-testid="rc-detail-date">
        {session.date} <span>{session.weekday}</span>
      </h3>
      <p className={`rc-detail__status rc-detail__status--${status}`} data-testid="rc-detail-status">
        {STATUS_LABEL[status]}
        {status === 'recording' && ' · 仅按日期提示'}
      </p>

      <button
        className="rc-detail__pick"
        onClick={() => openPickPanel(null, session.id)}
        data-testid="rc-detail-pick"
      >
        PICK THIS NIGHT ↗
      </button>

      <dl className="rc-detail__meta">
        <div><dt>开始时间</dt><dd>{session.startTime}</dd></div>
        <div><dt>演出场地</dt><dd>{session.venue}</dd></div>
        <div><dt>场次来源</dt><dd>{RECORDING_INFO.title} · 官方场次表</dd></div>
      </dl>

      <div className="rc-detail__albums">
        <p className="rc-detail__section">关联专辑</p>
        {albums.length === 0 ? (
          <p className="rc-detail__unknown" data-testid="rc-albums-unknown">
            专辑关联信息待核实
            {session.unmapped?.length > 0 && (
              <span className="rc-detail__raw">（原表文字：{session.unmapped.join('、')}）</span>
            )}
          </p>
        ) : (
          <div className="rc-album-list">
            {albums.map((a) => (
              <button
                key={a.id}
                className="rc-album"
                data-testid={`rc-album-${a.index}`}
                onClick={() => enterAlbum(a.index)}
              >
                <span className="rc-album__name">{ALBUMS[a.index].name}</span>
                <span className="rc-album__go">进入专辑 ↗</span>
              </button>
            ))}
          </div>
        )}
        {session.unmapped?.length > 0 && albums.length > 0 && (
          <p className="rc-detail__raw">另有待核实文字：{session.unmapped.join('、')}</p>
        )}
      </div>
    </div>
  )
}

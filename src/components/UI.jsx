import { useEffect, useRef, useState } from 'react'
import { useStore, uiVis, PHOTO_COUNT } from '../store'
import ALBUMS from '../data/albums'
import { sessionsByAlbumId } from '../data/recordingSessions'
import { PLAYABLE_SONGS } from '../data/songs'
import { songEngine } from '../utils/songPlayer'
import ChristmasHeader from './ChristmasHeader'
import ChristmasHero from './ChristmasHero'
import GestureHint from './GestureHint'
import MemoryFlowModal from './flow/MemoryFlowModal'
import LyricFocusCard from './LyricFocusCard'
import MemoryCardModal from './MemoryCardModal'
import MyStarsBody from './MyStarsBody'
import MemoryMap from './memory-map/MemoryMap'
import RecordingCalendar, { RecordingFocusBridge } from './recording/RecordingCalendar'
import PickYourNight from './recording/PickYourNight'
import PickSharePoster from './recording/PickSharePoster'
import { usePickStore } from '../store.pick'
import { useRecordingStore } from '../store.recording'
import { useAlbumPickStats } from '../utils/fanpicks/useAlbumPickStats'

// ---------- UI 组件 ----------

/** 音乐播放器：两首真音频切换 + 播放暂停 + 音量 + 静音 + 淡入淡出；设置 localStorage 持久化 */
function MusicPlayer() {
  const [playing, setPlaying] = useState(false)
  const musicRequest = useStore((s) => s.musicRequest)
  const musicTrack = useStore((s) => s.musicTrack)
  const setMusicTrack = useStore((s) => s.setMusicTrack)
  const phase = useStore((s) => s.phase)
  const focusIndex = useStore((s) => s.focusIndex)
  const lyricFocus = useStore((s) => s.lyricFocus)
  const vis = uiVis(phase, focusIndex, lyricFocus)

  // 音量/静音设置持久化（播放状态/曲目不持久化 —— 遵守浏览器自动播放限制）
  const [volume, setVolume] = useState(() => {
    const v = parseFloat(localStorage.getItem('xmas.volume'))
    return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0.8
  })
  const [muted, setMuted] = useState(() => localStorage.getItem('xmas.muted') === '1')

  // 切曲目前先停掉当前音频，避免两首歌叠加
  const stopAll = async () => {
    await songEngine.pause()
  }

  const toggleRef = useRef(() => {})
  const toggle = async () => {
    if (playing) {
      await stopAll()
      setPlaying(false)
    } else {
      const song = PLAYABLE_SONGS.find((s) => s.id === musicTrack) || PLAYABLE_SONGS[0]
      if (!song) return
      await stopAll()
      const ok = await songEngine.play(song.audio, volume, muted)
      if (!ok) return // 音频异常时不翻转状态
      if (musicTrack !== song.id) setMusicTrack(song.id)
      setPlaying(true)
    }
  }
  toggleRef.current = toggle

  // Header「Music」菜单 → 切换播放（信号计数驱动）
  const lastReq = useRef(0)
  useEffect(() => {
    if (musicRequest === lastReq.current) return
    lastReq.current = musicRequest
    toggleRef.current()
  }, [musicRequest])

  /** 点曲目芯片：切曲目并立即播放（用户手势内，合规自动播放）；再次点当前曲目 = 暂停 */
  const pickTrack = async (trackId) => {
    if (musicTrack === trackId) {
      await toggleRef.current() // 同曲目再点 → 播放/暂停切换
      return
    }
    const song = PLAYABLE_SONGS.find((s) => s.id === trackId)
    if (!song) return
    await stopAll()
    setMusicTrack(trackId)
    const ok = await songEngine.play(song.audio, volume, muted)
    if (!ok) return
    setPlaying(true)
  }

  const changeVolume = (v) => {
    setVolume(v)
    localStorage.setItem('xmas.volume', String(v))
    songEngine.setLevel(v, muted, playing)
    if (muted && v > 0) {
      setMuted(false)
      localStorage.setItem('xmas.muted', '0')
    }
  }

  const toggleMute = () => {
    const m = !muted
    setMuted(m)
    localStorage.setItem('xmas.muted', m ? '1' : '0')
    songEngine.setLevel(volume, m, playing)
  }

  // 卸载时确保真音频停止
  useEffect(() => () => songEngine.dispose(), [])

  return (
    <div
      className={`absolute inset-x-0 z-10 flex justify-center transition-all duration-500 ${
        vis.player ? 'opacity-100' : 'pointer-events-none translate-y-2 opacity-0'
      }`}
      style={{ bottom: 'calc(20px + env(safe-area-inset-bottom))' }}
    >
      <div className="ambient-player flex items-center gap-2 rounded-full py-2 pl-3.5 pr-3.5">
        <button
          onClick={toggle}
          className="flex items-center gap-1.5 active:scale-[0.97]"
          aria-label={playing ? '暂停音乐' : '播放音乐'}
        >
          <span className={`text-sm text-[#56D0DC] ${playing ? 'animate-breathe' : 'opacity-50'}`}>♫</span>
          <span className="text-[9px] tracking-[0.2em] text-[#C6A96B]/70">
            {playing ? 'ON' : 'OFF'}
          </span>
        </button>
        <span className="h-3.5 w-px bg-white/15" />
        {/* 曲目芯片：仅两首真音频 */}
        {PLAYABLE_SONGS.map((s) => (
          <button
            key={s.id}
            onClick={() => pickTrack(s.id)}
            className={`track-chip ${musicTrack === s.id ? 'track-chip--active' : ''}`}
            data-testid={`track-${s.id}`}
            aria-label={`播放 ${s.title}`}
          >
            {s.title}
          </button>
        ))}
        <span className="h-3.5 w-px bg-white/15" />
        <button
          onClick={toggleMute}
          className="text-xs opacity-80 transition hover:opacity-100"
          aria-label={muted ? '取消静音' : '静音'}
        >
          {muted || volume === 0 ? '🔇' : '🔊'}
        </button>
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={muted ? 0 : volume}
          onChange={(e) => changeVolume(parseFloat(e.target.value))}
          className="volume-slider w-14 md:w-20"
          aria-label="音量"
        />
      </div>
    </div>
  )
}

/**
 * 场景操作按钮（Stage 2-C）：首页树态不再有按钮条，记忆能力收进「我的音乐记忆」内部；
 * 星云态保留克制的「PICK YOUR NIGHT」常驻入口与「复原」，聚焦态只保留「返回」，不遮挡树体。
 */
function SceneActions() {
  const phase = useStore((s) => s.phase)
  const focusIndex = useStore((s) => s.focusIndex)
  const lyricFocus = useStore((s) => s.lyricFocus)
  const vis = uiVis(phase, focusIndex, lyricFocus)
  const visible = vis.nebulaActions || vis.focusActions
  const openPickPanel = usePickStore((s) => s.openPanel)
  return (
    <div
      aria-hidden={!visible}
      className={`scene-actions absolute right-4 z-10 flex flex-col items-end gap-2 transition-all duration-500 md:right-5 ${
        visible ? 'opacity-100' : 'pointer-events-none invisible translate-x-2 opacity-0'
      }`}
    >
      {vis.focusActions && (
        <button
          onClick={() => useStore.getState().setFocusIndex(-1)}
          className="action-btn px-2.5 py-2 text-[11px] md:px-4 md:text-xs"
        >
          <span aria-hidden>←</span> 返回
        </button>
      )}
      {vis.nebulaActions && (
        <>
          <button
            data-testid="nebula-pick-entry"
            onClick={() => openPickPanel(null, null, 'nebula')}
            className="action-btn action-btn--primary px-2.5 py-2 text-[11px] md:px-4 md:text-xs"
            aria-label="打开 PICK YOUR EASON NIGHT 选择面板"
          >
            <span aria-hidden>↗</span> PICK YOUR NIGHT
          </button>
          <button
            onClick={() => useStore.getState().triggerCollapse()}
            className="action-btn px-2.5 py-2 text-[11px] md:px-4 md:text-xs"
          >
            🌲 复原圣诞树
          </button>
        </>
      )}
    </div>
  )
}

/** 占位 Modal：About / Settings。移动端 Bottom Sheet，桌面居中对话框 */
function PanelModal() {
  const panel = useStore((s) => s.panel)
  const setPanel = useStore((s) => s.setPanel)
  const setCameraPanelOpen = useStore((s) => s.setCameraPanelOpen)
  const cameraPanelOpen = useStore((s) => s.cameraPanelOpen)
  const lyricHaloOn = useStore((s) => s.lyricHaloOn)
  const setLyricHaloOn = useStore((s) => s.setLyricHaloOn)
  if (!panel) return null

  const close = () => setPanel(null)

  let title = ''
  let body = null
  if (panel === 'about') {
    title = 'About'
    body = (
      <div className="space-y-3 text-sm leading-relaxed text-[#A9B4D0]">
        <p>
          在一个安静的圣诞夜里，打开一颗由记忆组成的星球。
        </p>
        <p className="text-xs text-[#A9B4D0]/70">
          一棵由光组成的圣诞树，绽放成承载音乐记忆的星云。
          划过树体感受水波微光，张开手掌让它绽放，
          在星海中走近每一张专辑、每一段回忆。
        </p>
        <p className="text-[10px] tracking-widest text-[#C6A96B]/70">MERRY CHRISTMAS · 2026</p>
      </div>
    )
  } else if (panel === 'settings') {
    title = 'Settings'
    body = (
      <div className="space-y-4 text-sm text-[#A9B4D0]">
        <label className="flex cursor-pointer items-center justify-between">
          <span>手势摄像头预览</span>
          <button
            onClick={() => setCameraPanelOpen(!cameraPanelOpen)}
            className={`relative h-6 w-11 rounded-full transition-colors duration-200 ${
              cameraPanelOpen ? 'bg-[#2BA8B8]' : 'bg-white/15'
            }`}
            aria-label="切换手势摄像头预览"
          >
            <span
              className={`absolute top-0.5 h-5 w-5 rounded-full bg-[#E6EEF5] transition-all duration-200 ${
                cameraPanelOpen ? 'left-[22px]' : 'left-0.5'
              }`}
            />
          </button>
        </label>
        <p className="text-xs text-[#A9B4D0]/60">
          开启后右上角出现摄像头面板，授权即可使用手掌手势：✋ 张开手掌绽放 / 左右挥手旋转星海 / ✊ 握拳复原。
        </p>
        <label className="flex cursor-pointer items-center justify-between pt-2">
          <span>歌词光环</span>
          <button
            data-testid="lyric-halo-toggle"
            onClick={() => setLyricHaloOn(!lyricHaloOn)}
            className={`relative h-6 w-11 rounded-full transition-colors duration-200 ${
              lyricHaloOn ? 'bg-[#2BA8B8]' : 'bg-white/15'
            }`}
            aria-label="切换歌词光环"
          >
            <span
              className={`absolute top-0.5 h-5 w-5 rounded-full bg-[#E6EEF5] transition-all duration-200 ${
                lyricHaloOn ? 'left-[22px]' : 'left-0.5'
              }`}
            />
          </button>
        </label>
        <p className="text-xs text-[#A9B4D0]/60">
          歌词以星轨形式环绕圣诞树缓慢旋转，点击任意一句可聚焦细读。
        </p>
      </div>
    )
  } else if (panel === 'stars') {
    title = '我的星星'
    body = <MyStarsBody />
  }

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center md:items-center" onClick={close}>
      <div className="modal-mask absolute inset-0" />
      <div
        className="modal-card relative w-full max-w-sm rounded-t-3xl p-6 pb-8 md:rounded-3xl md:pb-6"
        style={{ marginBottom: 'env(safe-area-inset-bottom)' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* 移动端 Bottom Sheet 把手 */}
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-white/15 md:hidden" onClick={close} />
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-serif text-lg text-[#E6EEF5]">{title}</h2>
          <button
            onClick={close}
            className="flex h-7 w-7 items-center justify-center rounded-full text-[#A9B4D0] transition hover:bg-white/10 hover:text-[#E6EEF5]"
            aria-label="关闭"
          >
            ✕
          </button>
        </div>
        {body}
      </div>
    </div>
  )
}

/** 场次卡星期全称显示（数据存 SAT/SUN 等缩写） */
const WEEKDAY_FULL = {
  MON: 'MONDAY', TUE: 'TUESDAY', WED: 'WEDNESDAY',
  THU: 'THURSDAY', FRI: 'FRIDAY', SAT: 'SATURDAY', SUN: 'SUNDAY',
}

/**
 * FocusInfo（Stage 2-A 专辑展厅）：复用既有 FOCUS / focusIndex，不新建第二套聚焦机制。
 * 布局：左侧专辑视觉舞台（DOM 大封面为主视觉）+ 右侧信息面板（场次 / 曲目独立分区）。
 * 数据源全部按 ID 关联，沿用 Stage 1 的 sessionsByAlbumId 与 album.songs。
 * 沿用全部 data-testid，保证既有自动验收不失效。
 */
function FocusInfo() {
  const phase = useStore((s) => s.phase)
  const focusIndex = useStore((s) => s.focusIndex)
  const lyricFocus = useStore((s) => s.lyricFocus)
  const vis = uiVis(phase, focusIndex, lyricFocus)
  const setFocusIndex = useStore((s) => s.setFocusIndex)
  const openPickPanel = usePickStore((s) => s.openPanel)
  const pickPanelOpen = usePickStore((s) => s.panelOpen)
  const openSessionFromFocus = useRecordingStore((s) => s.openSessionFromFocus)
  const album = focusIndex >= 0 && focusIndex < ALBUMS.length ? ALBUMS[focusIndex] : null
  const sessions = album ? sessionsByAlbumId(album.name) : []
  const tracks = album?.songs || []
  const cardMeta = [album?.year, album?.label].filter(Boolean).join(' · ')
  const [trackPos, setTrackPos] = useState(1)
  // 专辑真实人气（Stage 2-E-B2）：三态统一处理；未配置/失败 → 暂不可用，不伪造 0
  const pickStats = useAlbumPickStats()
  const pickCount = album ? pickStats.byAlbum.get(album.name) : undefined

  // 专辑切换复用现有机制：与 PhotoWall 方向键完全相同的 PHOTO_COUNT 环回公式
  const switchAlbum = (dir) => setFocusIndex((focusIndex + dir + PHOTO_COUNT) % PHOTO_COUNT)

  // 曲目列表滚动位置：随专辑切换复位
  useEffect(() => { setTrackPos(1) }, [focusIndex])
  const onTrackScroll = (e) => {
    const el = e.currentTarget
    const max = el.scrollHeight - el.clientHeight
    const row = el.querySelector('.af-track')
    const step = row ? row.getBoundingClientRect().height + 6 : 34
    const pos = max > 0 ? Math.min(tracks.length, Math.max(1, Math.round(el.scrollTop / step) + 1)) : 1
    setTrackPos(pos)
  }

  return (
    <div
      className={`af-exhibition pointer-events-none fixed inset-0 z-10 transition-opacity duration-500 ${
        vis.focusActions && album ? 'opacity-100' : 'opacity-0'
      }`}
      data-testid="album-focus-panel"
    >
      {album && (
        <>
          {/* FOCUS 专用氛围遮罩：把 3D 场景统一压暗为展厅背景，click 可穿透以保留点空白退出 */}
          <div className="af-veil" aria-hidden="true" />

          {/* 左：专辑视觉舞台 —— 封面是第一视觉焦点 */}
          <section className="af-stage pointer-events-auto" aria-label="专辑视觉舞台">
            <div className="af-stage__art">
              <span className="af-stage__vinyl" aria-hidden="true" />
              <img className="af-stage__cover" src={album.url} alt={`${album.name} 封面`} data-testid="af-cover" />
            </div>
            <div className="af-stage__caption">
              <p className="af-stage__name" data-testid="af-title">{album.name}</p>
              {album.year && (
                <p className="af-stage__year" data-testid="af-year">{album.year}</p>
              )}
            </div>
            <div className="af-stage__nav">
              <button onClick={() => switchAlbum(-1)} aria-label="上一张专辑" data-testid="af-prev">←</button>
              <span className="af-stage__counter">{String(focusIndex + 1).padStart(2, '0')} / {PHOTO_COUNT}</span>
              <button onClick={() => switchAlbum(1)} aria-label="下一张专辑" data-testid="af-next">→</button>
            </div>
          </section>

          {/* 右：专辑信息面板 —— PICK 主入口置顶，场次与曲目两个独立分区 */}
          <aside
            className={`af-card pointer-events-auto${pickPanelOpen ? ' af-card--suppressed' : ''}`}
            aria-hidden={pickPanelOpen || undefined}
            aria-label="专辑详情"
          >
            <header className="af-card__head">
              <h2 className="af-card__title" data-testid="af-card-title">{album.name}</h2>
              {cardMeta && <p className="af-card__sub" data-testid="af-card-meta">{cardMeta}</p>}
              <p
                className={`af-card__picks${pickCount === undefined && pickStats.status !== 'ready' ? ' af-card__picks--pending' : ''}`}
                data-testid="af-pick-count"
                aria-live="polite"
              >
                {pickStats.status === 'unavailable'
                  ? '人气统计暂不可用'
                  : pickCount === undefined && pickStats.status === 'loading'
                    ? '人气统计加载中…'
                    : `${pickCount ?? 0} 人已选这一夜`}
              </p>
              {sessions.length > 0 && (
                <button
                  className="af-pick-btn"
                  data-testid="af-pick-entry"
                  onClick={() => openPickPanel(
                    { albumName: album.name, sessionIds: sessions.map((s) => s.id) },
                    sessions[0].id,
                  )}
                  aria-label={`为 ${album.name} 选择一场演出并生成专属海报`}
                >
                  <span aria-hidden>↗</span> PICK THIS NIGHT
                </button>
              )}
            </header>

            <div className="af-card__body">
              <section className="af-block af-block--sessions" data-testid="af-sessions">
                {sessions.length > 0 ? (
                  <>
                    <ul className="af-list af-list--sessions">
                      {sessions.map((s) => (
                        <li key={s.id}>
                          <button
                            type="button"
                            className="af-session"
                            data-testid={`af-session-${s.id}`}
                            onClick={() => openSessionFromFocus(s.id, focusIndex)}
                            aria-label={`查看第 ${String(s.sessionNumber).padStart(2, '0')} 场录音详情：${s.date} ${s.weekday} ${s.startTime}，${s.venue}`}
                          >
                            <span className="af-session__row">
                              <span className="af-session__no">#{String(s.sessionNumber).padStart(2, '0')}</span>
                              <time className="af-session__date" dateTime={s.date}>{s.date.replaceAll('-', '.')}</time>
                            </span>
                            <span className="af-session__when">{WEEKDAY_FULL[s.weekday] ?? s.weekday} · {s.startTime}</span>
                            <span className="af-session__venue">{s.venue}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </>
                ) : (
                  <p className="af-empty" data-testid="af-session-empty">场次信息待核实</p>
                )}
              </section>

              <section className="af-block af-block--tracks" data-testid="af-tracks">
                <h3 className="af-block__title">
                  专辑曲目 <span>{tracks.length}</span>
                  {tracks.length > 0 && (
                    <em className="af-block__pos">{String(trackPos).padStart(2, '0')} / {tracks.length}</em>
                  )}
                </h3>
                <p className="af-block__note" data-testid="af-track-disclaimer">仅供参考，以实际为准。</p>
                {tracks.length > 0 ? (
                  <ol className="af-list af-list--tracks" onScroll={onTrackScroll}>
                    {tracks.map((title, i) => (
                      <li key={`${title}-${i}`} className="af-track" data-testid={`af-track-${i + 1}`}>
                        <span className="af-track__no">{String(i + 1).padStart(2, '0')}</span>
                        <span className="af-track__name">{title}</span>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="af-empty" data-testid="af-track-empty">曲目待补充</p>
                )}
              </section>
            </div>
          </aside>
        </>
      )}
    </div>
  )
}

export default function UI() {
  return (
    <>
      <ChristmasHeader />
      <ChristmasHero />
      <GestureHint />
      <FocusInfo />
      <MusicPlayer />
      <SceneActions />
      <PanelModal />
      <MemoryMap />
      <RecordingFocusBridge />
      <RecordingCalendar />
      <PickYourNight />
      <PickSharePoster />
      <MemoryFlowModal />
      <MemoryCardModal />
      <LyricFocusCard />
    </>
  )
}


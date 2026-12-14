import { useEffect, useMemo, useRef, useState } from 'react'
import ALBUMS from '../../data/albums'
import { SONGS_BY_ALBUM } from '../../data/albumSongs'
import { LYRICS } from '../../data/lyrics'
import { getSession } from '../../data/recordingSessions'
import { usePickStore } from '../../store.pick'
import {
  SHARE_LINK_URL, buildShareText, copyText, downloadBlob, exportPosterToPng, shareLink,
} from '../../utils/posterExport'
import { trackEvent } from '../../utils/eventTracking'

const FONT = '"Microsoft YaHei", "PingFang SC", "Segoe UI", Arial, sans-serif'

/** 复古邮票卡片配色：暖米白纸张 + 黑色简洁排版 */
const PAPER = '#F1ECE2'
const INK = '#191713'
const SUB = '#6F675A'
const COVER_TRAY = '#E6DFD0'

/** 齿孔参数：52px 网格，孔径 12px，孔心落在纸张边缘形成扇贝形齿边 */
const TILE = 52
const HOLE_R = 12
const CEN = TILE / 2

const CARD_W = 1080
const CARD_H = 1600

/** 邮票纸张：暖米白底 + 四边齿孔（transparent 圆孔透出卡片外背景） */
const paperStyle = {
  position: 'relative',
  boxSizing: 'border-box',
  width: `${CARD_W}px`,
  height: `${CARD_H}px`,
  overflow: 'hidden',
  fontFamily: FONT,
  backgroundColor: PAPER,
  backgroundImage: [
    `radial-gradient(circle ${HOLE_R}px at ${CEN}px ${CEN}px, rgba(0,0,0,0) ${HOLE_R - 1}px, ${PAPER} ${HOLE_R - 0.5}px)`,
    `radial-gradient(circle ${HOLE_R}px at ${CEN}px ${CEN}px, rgba(0,0,0,0) ${HOLE_R - 1}px, ${PAPER} ${HOLE_R - 0.5}px)`,
    `radial-gradient(circle ${HOLE_R}px at ${CEN}px ${CEN}px, rgba(0,0,0,0) ${HOLE_R - 1}px, ${PAPER} ${HOLE_R - 0.5}px)`,
    `radial-gradient(circle ${HOLE_R}px at ${CEN}px ${CEN}px, rgba(0,0,0,0) ${HOLE_R - 1}px, ${PAPER} ${HOLE_R - 0.5}px)`,
  ].join(', '),
  backgroundSize: `${TILE}px ${TILE}px`,
  backgroundRepeat: 'repeat-x, repeat-x, repeat-y, repeat-y',
  backgroundPosition: `0px -${CEN}px, 0px calc(100% - ${CEN}px), -${CEN}px 0px, calc(100% - ${CEN}px) 0px`,
  color: INK,
  display: 'flex',
  flexDirection: 'column',
}

/**
 * 独立竖版邮票卡片（1080×1600）：
 * 场次表专辑名 + 场次编号 → 原始专辑封面（等比完整呈现）→ 随机歌词 + 歌名 → 日期/时间。
 * 场馆与落款不进入分享卡片；封面来自所选场次当天关联的专辑，演出信息来自该场次，「换一句」只更新歌词区。
 */
function StampCard({ session, album, pick }) {
  const hasLyric = !!pick && !pick.empty
  const headerAlbum = session.albumLabels?.length
    ? session.albumLabels.join(' / ')
    : (album?.name || '')
  return (
    <div style={paperStyle} data-testid="pyn-share-card">
      {/* 头部：场次对应的专辑名（场次表原文）· 场次编号 */}
      <div style={{
        flex: 'none', display: 'flex', alignItems: 'baseline', justifyContent: 'space-between',
        padding: '60px 76px 34px',
      }}>
        <span style={{ fontSize: 30, fontWeight: 700, letterSpacing: 10, color: INK }}>{headerAlbum}</span>
        <span style={{ fontSize: 46, fontWeight: 700, letterSpacing: 2, color: INK }}>
          NO.{String(session.sessionNumber).padStart(2, '0')}
        </span>
      </div>

      {/* 主视觉：当前专辑原始封面，等比完整呈现，不重绘不裁切 */}
      <div style={{
        flex: 'none', margin: '0 84px', height: 980, display: 'flex',
        alignItems: 'center', justifyContent: 'center', background: COVER_TRAY, overflow: 'hidden',
      }} data-testid="pyn-poster-art">
        {album ? (
          <img
            src={album.url}
            alt={album.name}
            style={{ maxWidth: '100%', maxHeight: '100%', display: 'block' }}
            data-testid="stamp-cover"
          />
        ) : (
          <span style={{ fontSize: 26, letterSpacing: 6, color: SUB }}>本场次暂无已核实专辑封面</span>
        )}
      </div>
      {album && (
        <div style={{
          flex: 'none', margin: '18px 84px 0', textAlign: 'center',
          fontSize: 24, letterSpacing: 6, color: SUB,
        }}>
          {album.name}
        </div>
      )}

      {/* 歌词区：随机真实歌词 + 歌名；无数据时不编造 */}
      <div style={{
        flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center',
        justifyContent: 'center', padding: '10px 96px', textAlign: 'center', minHeight: 0,
      }}>
        {hasLyric ? (
          <>
            <div style={{ fontSize: 42, lineHeight: 1.5, color: INK, fontWeight: 600 }}>
              {pick.lines[0]}
            </div>
            <div style={{ fontSize: 42, lineHeight: 1.5, color: INK, opacity: 0.68 }}>
              {pick.lines[1]}
            </div>
            <div style={{ marginTop: 16, fontSize: 26, letterSpacing: 4, color: SUB }}>
              《{pick.songTitle}》
            </div>
          </>
        ) : (
          <div style={{ fontSize: 34, letterSpacing: 6, color: SUB }}>暂无可分享歌词</div>
        )}
      </div>

      {/* 场次信息：仅保留日期 · 时间；场馆与落款已移除 */}
      <div style={{ flex: 'none', padding: '0 84px 58px', textAlign: 'center' }}>
        <div style={{ fontSize: 26, letterSpacing: 6, color: INK, fontWeight: 600 }}>
          {session.date} {session.weekday} · {session.startTime}
        </div>
      </div>
    </div>
  )
}

/** 从当前专辑有歌词数据的歌曲中随机选一首，再抽一段真实歌词（连续 2 句）。
 *  albumName 对齐 SONGS_BY_ALBUM 的 key → songId 前缀 album-{ai}-；无数据返回 empty。 */
function randomAlbumLyric(albumName, excludeKey) {
  const ai = Object.keys(SONGS_BY_ALBUM).indexOf(albumName)
  const pool = ai < 0
    ? []
    : LYRICS.filter((l) => typeof l.songId === 'string' && l.songId.startsWith(`album-${ai}-`) && l.lyrics?.length)
  if (pool.length === 0) {
    return { albumName: albumName || null, empty: true, songTitle: '', lines: [], songId: null, seg: -1, sourceCount: 0 }
  }
  let song = pool[0]
  let seg = 0
  let lines = ['']
  for (let t = 0; t < 8; t += 1) {
    song = pool[Math.floor(Math.random() * pool.length)]
    seg = Math.floor(Math.random() * Math.max(1, song.lyrics.length - 1))
    lines = [
      song.lyrics[seg]?.text || '',
      (song.lyrics[seg + 1] || song.lyrics[seg])?.text || '',
    ]
    if (`${song.songId}#${seg}` !== excludeKey) break
  }
  return {
    albumName,
    empty: false,
    songTitle: song.songTitle || '',
    songId: song.songId,
    seg,
    lines,
    sourceCount: pool.length,
  }
}

/**
 * 单弹窗分享：独立竖版邮票卡片（1080×1600），预览 + 换一句 + 保存图片/分享链接给好友/复制文案。
 * 「换一句」只重新抽取歌词；封面与演出信息保持不变。
 */
export default function PickSharePoster() {
  const posterOpen = usePickStore((s) => s.posterOpen)
  const sessionId = usePickStore((s) => s.sessionId)
  const closePoster = usePickStore((s) => s.closePoster)
  const notice = usePickStore((s) => s.notice)
  const setNotice = usePickStore((s) => s.setNotice)

  const [pick, setPick] = useState(null)
  const [album, setAlbum] = useState(null) // 本次海报锁定的封面专辑：{ name, url }
  const [scale, setScale] = useState(0.3)
  const [busy, setBusy] = useState(false)
  const [preview, setPreview] = useState(null)
  const cardRef = useRef(null)

  const session = sessionId ? getSession(sessionId) : null
  // 海报锁：同一次打开（同一场次）内封面固定，只有重新打开或换场次才重随机
  const posterKey = posterOpen ? sessionId : null

  // 封面 + 歌词统一来自所选场次当天关联的专辑：
  // albumIds 按封面文件名（= ALBUMS.name）匹配；多专辑场次随机取一张，单专辑场次即该张。
  // 不读 FOCUS / albumContext，避免「从 A 专辑进 PICK 选 B 场次」配成 A 的封面与歌词。
  useEffect(() => {
    if (!posterKey) {
      setAlbum(null)
      setPick(null)
      return
    }
    const s = getSession(posterKey)
    if (!s) return
    const candidates = ALBUMS.filter((a) => s.albumIds.includes(a.name) && a.url)
    const chosen = candidates.length ? candidates[Math.floor(Math.random() * candidates.length)] : null
    const nextAlbum = chosen ? { name: chosen.name, url: chosen.url } : null
    setAlbum(nextAlbum)
    setPick(randomAlbumLyric(nextAlbum?.name))
  }, [posterKey])

  const shareAlbumName = album?.name || null

  const shareText = useMemo(() => {
    const base = buildShareText(session)
    if (!pick || pick.empty) return base
    return `${base}\n“${pick.lines.join(' / ')}”\n—— 陈奕迅《${pick.songTitle}》`
  }, [session, pick])

  // 预览缩放：桌面按高度自适应；移动端以宽度优先、允许纵向滚动
  useEffect(() => {
    if (!posterOpen) return undefined
    const update = () => {
      const mobile = window.innerWidth < 768
      const s = mobile
        ? Math.min(0.36, (window.innerWidth - 40) / CARD_W)
        : Math.min(0.36, (window.innerWidth - 40) / CARD_W, (window.innerHeight - 300) / CARD_H)
      setScale(Math.max(0.14, s))
    }
    update()
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [posterOpen])

  // 单张竖版卡片导出：换歌词时重新导出，封面与演出信息 DOM 不变
  useEffect(() => {
    let alive = true
    if (!posterOpen || !session || !cardRef.current) return undefined
    // 换场次瞬间可能短暂保留上一场封面/歌词，等锁定 effect 写入本场次数据后再导出
    if (album && !session.albumIds.includes(album.name)) return undefined
    if (pick && pick.albumName !== (album?.name || null)) return undefined
    setBusy(true)
    setPreview(null)
    exportPosterToPng(cardRef.current, { width: CARD_W, height: CARD_H })
      .then((result) => {
        if (!alive) return
        setPreview(result)
        if (typeof window !== 'undefined') {
          window.__pickPoster = {
            sessionId: session.id,
            albumName: album?.name || null,
            width: result.width,
            height: result.height,
            bytes: result.blob.size,
            coverCount: result.coverCount,
            dataUrl: result.dataUrl,
          }
          window.__pickLyricShare = {
            albumName: pick?.albumName || null,
            empty: !!pick?.empty,
            songTitle: pick?.songTitle || null,
            songId: pick?.songId || null,
            lines: pick?.lines || [],
            sourceCount: pick?.sourceCount || 0,
          }
        }
      })
      .catch((error) => {
        if (!alive) return
        setNotice(`分享卡片生成失败：${error.message}`)
      })
      .finally(() => { if (alive) setBusy(false) })
    return () => { alive = false }
  }, [posterOpen, session, album, pick, setNotice])

  if (!posterOpen || !session) return null

  const filename = `eason-christmas-stamp-${session.id}.png`

  const onSave = () => {
    if (!preview) return
    downloadBlob(preview.blob, filename)
    setNotice('邮票卡片已保存为 PNG')
  }
  const onCopy = async () => {
    const ok = await copyText(shareText)
    setNotice(ok ? '分享文案已复制' : '复制失败，请手动选择文案')
  }
  const onShare = async () => {
    // 点击即记录（不等 await）：clipboard 在部分浏览器会卡在权限 Promise，避免埋点被延迟或漏记
    trackEvent('share_link', { sessionId })
    const result = await shareLink({ url: SHARE_LINK_URL, text: shareText, title: 'PICK YOUR EASON NIGHT' })
    if (result.status === 'shared') {
      setNotice('已打开系统分享')
    } else if (result.status === 'cancelled') {
      setNotice('已取消分享（选择仍保留）')
    } else if (result.status === 'copied') {
      setNotice('分享链接已复制，发给好友吧')
    } else {
      setNotice('复制失败，请手动复制链接')
    }
  }

  return (
    <div className="pyn-overlay" onClick={closePoster} data-testid="pyn-overlay">
      <div
        className="pyn-dialog pyn-dialog--bare"
        data-testid="pyn-poster-modal"
        role="dialog"
        aria-label="分享你的 Eason Night"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="pyn-modal__head">
          <span />
          <button className="pyn-close" onClick={closePoster} aria-label="关闭分享" data-testid="pyn-poster-close">✕</button>
        </div>

        <div className="pyn-modal__body">
          {/* 独立竖版邮票卡片 */}
          <div className="pyn-poster-frame" style={{ width: CARD_W * scale, height: CARD_H * scale }}>
            <div style={{ transform: `scale(${scale})`, transformOrigin: 'top left', width: CARD_W, height: CARD_H }}>
              <div ref={cardRef} style={{ width: CARD_W, height: CARD_H }}>
                <StampCard session={session} album={album} pick={pick} />
              </div>
            </div>
          </div>

          {/* 分享操作：换一句 + 保存 / 分享 / 复制（状态提示仅在有内容时显示） */}
          <div className="pyn-actions">
            {(busy || notice) && (
              <p className="pyn-notice" data-testid="pyn-notice" role="status">
                {busy ? '正在生成分享卡片…' : notice}
              </p>
            )}
            <div className="pyn-buttons">
              <button
                className="pyn-lyric-again"
                onClick={() => setPick((prev) => randomAlbumLyric(shareAlbumName, prev ? `${prev.songId}#${prev.seg}` : null))}
                disabled={!pick || pick.empty}
                data-testid="pyn-lyric-again"
              >
                换一句
              </button>
              <button onClick={onSave} disabled={!preview} data-testid="pyn-poster-save">保存图片</button>
              <button onClick={onShare} data-testid="pyn-poster-share">分享链接给好友</button>
              <button onClick={onCopy} data-testid="pyn-poster-copy">复制文案</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

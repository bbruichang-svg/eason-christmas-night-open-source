import { useEffect } from 'react'
import { useStore } from '../../store'
import MemoryMapStars from './MemoryMapStars'
import { RecentView, SongsView, SongDetailView } from './MemoryMapPanel'

/**
 * MemoryMap：我的星图（Sprint 4）。
 * - fixed 覆盖层（z-30），UI 状态不进场景状态机，不暂停音乐，关闭即恢复场景
 * - 与 flow 互斥（store.openMemoryMap/closeFlow 收口）；星图内不打开创建流程
 * - ESC 层级（任务书 §2，显式规则非两个监听器碰巧）：
 *     MemoryCardModal 的 ESC 监听仅在 selectedStarId 非空时注册；
 *     本组件的 ESC 监听在 selectedStarId 非空时显式跳过 → 任意时刻恰好一个监听器生效：
 *     卡开着 → ESC 只关卡；卡关着 → ESC 关星图。绝无一次关两层。
 * - 记忆卡关闭后回到星图（MemoryCardModal 只清 selectedStarId，不动 memoryMapOpen）
 */

const VIEWS = [
  { key: 'map', label: '星图' },
  { key: 'recent', label: '最近' },
  { key: 'songs', label: '歌曲' },
]

export default function MemoryMap() {
  const open = useStore((s) => s.memoryMapOpen)
  const view = useStore((s) => s.memoryMapView)
  const songId = useStore((s) => s.memoryMapSongId)
  const stars = useStore((s) => s.memoryStars)
  const selectedStarId = useStore((s) => s.selectedStarId)
  const setMemoryMapView = useStore((s) => s.setMemoryMapView)
  const closeMemoryMap = useStore((s) => s.closeMemoryMap)
  const openFlow = useStore((s) => s.openFlow)
  const setPanel = useStore((s) => s.setPanel)
  const showMemoryStars = useStore((s) => s.showMemoryStars)
  const setShowMemoryStars = useStore((s) => s.setShowMemoryStars)

  // ESC 层级控制（挂载期间常驻，用 getState 读实时值避免闭包过期）
  useEffect(() => {
    if (!open) return
    const onKey = (e) => {
      if (e.key !== 'Escape') return
      if (useStore.getState().selectedStarId) return // 记忆卡开着：让卡自己的监听关卡（本监听跳过）
      useStore.getState().closeMemoryMap()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  if (!open) return null

  const songGroup = stars.find((s) => (s.songId || s.songTitle || '未知歌曲') === songId)

  return (
    <div className="mm-overlay" data-testid="memory-map" role="dialog" aria-label="星空回忆">
      {/* 顶栏：标题 + 视图切换 + 关闭 */}
      <header className="mm-topbar">
        <h2 className="mm-title">
          <span aria-hidden className="mm-title__icon">✦</span>星空回忆
          <span className="mm-title__count" data-testid="mm-count">{stars.length} 颗</span>
        </h2>
        <nav className="mm-tabs" aria-label="星图视图">
          {VIEWS.map((v) => (
            <button
              key={v.key}
              data-testid={`mm-tab-${v.key}`}
              onClick={() => setMemoryMapView(v.key)}
              className={`mm-tab ${view === v.key || (view === 'song-detail' && v.key === 'songs') ? 'mm-tab--on' : ''}`}
              aria-pressed={view === v.key}
            >
              {v.label}
            </button>
          ))}
        </nav>
        <button className="mm-close" onClick={closeMemoryMap} aria-label="关闭星图" data-testid="mm-close">
          ✕
        </button>
      </header>

      {/* Stage 2-C：原首页四个记忆按钮收进「我的音乐记忆」内部，创建/查看/删除能力不删 */}
      <div className="mm-hub" data-testid="memory-hub" aria-label="音乐记忆工具">
        <button
          className="mm-hub__btn mm-hub__btn--primary"
          onClick={() => openFlow('song')}
          data-testid="entry-star-btn"
        >
          ✦ 给歌留星
        </button>
        <button className="mm-hub__btn" onClick={() => setPanel('stars')} data-testid="my-stars-btn">
          ★ 我的星星
        </button>
        <button
          className="mm-hub__btn"
          onClick={() => setShowMemoryStars(!showMemoryStars)}
          data-testid="scene-star-toggle"
          aria-label={showMemoryStars ? '隐藏记忆星' : '显示记忆星'}
        >
          <span className={showMemoryStars ? 'text-[#E8C15A]' : 'opacity-50'}>★</span> 记忆星
          <span className="ml-1 text-[#A9B4D0]/70">{stars.length}</span>
        </button>
        <button
          className="mm-hub__btn"
          onClick={() => setMemoryMapView('map')}
          data-testid="memory-map-btn"
        >
          ✧ 星空回忆 <span className="ml-1 text-[#A9B4D0]/70">{stars.length}</span>
        </button>
      </div>

      {/* 主体 */}
      {stars.length === 0 ? (
        <div className="mm-empty" data-testid="mm-empty">
          <span aria-hidden className="mm-empty__star" />
          <p className="mm-empty__title">这里还没有留下星星</p>
          <p className="mm-empty__sub">选一首歌，留下一段属于你的记忆。</p>
          <button className="mm-empty__cta" onClick={() => openFlow('song')} data-testid="mm-empty-cta">
            创建第一颗星
          </button>
        </div>
      ) : view === 'map' ? (
        <MemoryMapStars stars={stars} />
      ) : view === 'recent' ? (
        <RecentView stars={stars} />
      ) : view === 'songs' ? (
        <SongsView stars={stars} />
      ) : (
        <SongDetailView stars={stars} songId={songId} songTitle={songGroup?.songTitle || songId} />
      )}
    </div>
  )
}

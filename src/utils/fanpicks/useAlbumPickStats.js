/**
 * Stage 2-E-B2 · 专辑真实人气 Hook。
 *
 * 消费 fanPicksApi 的统计接口，统一三态给 UI：
 *   loading      — 首次拉取或写操作后重取中
 *   ready        — 拿到真实聚合（含真实的 0：不在结果里的专辑即 0 人）
 *   unavailable  — 未配置 / 网络失败 / 权限失败 → UI 显示「暂不可用」，绝不显示伪造 0
 *
 * 刷新策略：模块级 60s TTL 缓存（fanPicksApi 内部）+ 写操作失效订阅；
 * 多组件共享同一份缓存，不逐渲染请求。写库成功由 fanPicksApi 自动失效并触发本 Hook 重取。
 */
import { useEffect, useRef, useState } from 'react'
import { getAlbumPickStats, subscribePickStatsInvalidate } from './fanPicksApi'

const EMPTY_MAP = new Map()

export function useAlbumPickStats() {
  const [state, setState] = useState({ status: 'loading', byAlbum: EMPTY_MAP })
  const genRef = useRef(0)

  useEffect(() => {
    let alive = true

    const load = async () => {
      const gen = ++genRef.current
      // 重取时保留上一次的 byAlbum，避免已有数字闪烁消失；首次为空 Map
      setState((s) => ({ ...s, status: 'loading' }))
      try {
        const rows = await getAlbumPickStats()
        if (!alive || gen !== genRef.current) return
        const byAlbum = new Map(rows.map((r) => [r.albumId, r.pickCount]))
        setState({ status: 'ready', byAlbum })
      } catch {
        if (!alive || gen !== genRef.current) return
        setState({ status: 'unavailable', byAlbum: EMPTY_MAP })
      }
    }

    load()
    const off = subscribePickStatsInvalidate(load)
    return () => { alive = false; off() }
  }, [])

  return state
}

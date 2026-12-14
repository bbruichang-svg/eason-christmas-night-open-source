/**
 * 星星颜色：UI 选择与 Sprint 2 星体渲染共用的单一来源。
 * key 为存储值，hex 为渲染值。
 * Sprint 2 五色板（Aurora Cyan / Ice Blue / Nebula Purple / Moonlight White / Memory Gold）。
 * forest-green 为历史 key（Sprint 2 之前创建的记录），读取时映射到 aurora-cyan。
 */
export const STAR_COLORS = [
  { key: 'aurora-cyan', label: '极光青', hex: '#7FD7E8' },
  { key: 'ice-blue', label: '冰蓝', hex: '#C6DEF2' },
  { key: 'star-purple', label: '星云紫', hex: '#9B8BE0' },
  { key: 'moon-white', label: '月光白', hex: '#E6EEF5' },
  { key: 'warm-gold', label: '忆金', hex: '#E8C15A' },
]

/** 历史 key → 现行 key（老记录兼容渲染） */
const LEGACY_ALIASES = { 'forest-green': 'aurora-cyan' }

/** 按 key 取色，未知 key 回落忆金 */
export function starColorByKey(key) {
  const k = LEGACY_ALIASES[key] || key
  return STAR_COLORS.find((c) => c.key === k) || STAR_COLORS[0]
}

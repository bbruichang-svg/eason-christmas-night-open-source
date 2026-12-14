/**
 * Stage 2-E-B1 · FAN PICKS 数据访问层（RPC 封装）；Stage 2-E-B2 契约强化。
 *
 * 只调用数据库受控 RPC，不直接读写原始选择表：
 *   set_eason_night_pick(text)   → 原子新增/更新（一人一选）
 *   clear_eason_night_pick()     → 删除当前身份选择
 *   get_eason_album_pick_stats() → 只读聚合（album_id + 人数）
 *
 * 错误契约（B2 强化）：所有错误对象统一携带
 *   code    — 业务错误码（INVALID_SESSION / SB_NOT_CONFIGURED / RPC_*_FAILED）
 *   sqlState— Supabase/PostgREST 原始 SQLSTATE（如 42501 权限、22023 非法参数），无则为 null
 *   detail  — 原始错误信息
 * 调用方据此区分：未配置 / 网络或服务失败 / 权限失败（42501）/ 参数非法（22023）。
 *
 * 统计缓存：TTL 60s + 写操作后失效（invalidatePickStats），避免每次渲染重复请求；
 * 订阅失效事件用于 UI 层重新拉取。所有写操作先等匿名身份就绪；身份失败时抛错，
 * 调用方不得把本地选择当成已同步。
 */
import { ensureAnonymousIdentity, getClient, isConfigured } from './supabaseClient'

/** 统一错误包装：业务码 + SQLSTATE + 原始信息 */
function toApiError(error, fallbackCode) {
  const e = new Error(error?.message || String(error || 'unknown error'))
  e.code = fallbackCode
  // supabase-js 的 PostgREST 错误对象把 SQLSTATE 放在 code 字段（如 '42501'、'22023'）
  e.sqlState = typeof error?.code === 'string' && /^[0-9AP][0-9A-Z]{4}$/.test(error.code) ? error.code : null
  e.detail = error?.message || null
  return e
}

/** 等待匿名身份就绪，返回 client；失败抛出带 code 的错误 */
async function readyClient() {
  try {
    const { client } = await ensureAnonymousIdentity()
    return client
  } catch (error) {
    throw toApiError(error, error?.code || 'SB_IDENTITY_FAILED')
  }
}

/**
 * 设置/更换当前用户的场次选择（幂等）。成功后使统计缓存失效。
 * @param {string} sessionId 必须是已验证场次 ID（数据库侧也会校验）
 * @returns {Promise<{sessionId:string, createdAt:string, updatedAt:string}>}
 */
export async function setPick(sessionId) {
  if (typeof sessionId !== 'string' || !sessionId) {
    const e = new Error('sessionId required')
    e.code = 'INVALID_SESSION'; e.sqlState = null; e.detail = null
    throw e
  }
  const sb = await readyClient()
  const { data, error } = await sb.rpc('set_eason_night_pick', { p_session_id: sessionId })
  if (error) throw toApiError(error, 'RPC_SET_FAILED')
  invalidatePickStats() // 写路径成功 → 统计口径变化，通知 UI 重取
  const row = Array.isArray(data) ? data[0] : data
  return { sessionId: row?.session_id ?? sessionId, createdAt: row?.created_at ?? null, updatedAt: row?.updated_at ?? null }
}

/** 取消当前用户选择（幂等）。成功后使统计缓存失效。 */
export async function clearPick() {
  const sb = await readyClient()
  const { error } = await sb.rpc('clear_eason_night_pick')
  if (error) throw toApiError(error, 'RPC_CLEAR_FAILED')
  invalidatePickStats()
  return true
}

/**
 * 读取当前用户已有选择（用 RLS 保护的 select，仅自己的行）。
 * 用于本地迁移判空：库里没有才允许把本地选择写上去。
 * @returns {Promise<{sessionId:string}|null>}
 */
export async function getMyPick() {
  const sb = await readyClient()
  const { data, error } = await sb
    .from('eason_night_picks')
    .select('session_id')
    .limit(1)
    .maybeSingle()
  if (error) throw toApiError(error, 'RPC_GET_FAILED')
  return data?.session_id ? { sessionId: data.session_id } : null
}

// ---------- 专辑人气统计：TTL 缓存 + 失效订阅（B2） ----------
const STATS_TTL_MS = 60_000
let statsCache = null // { at, rows }
const statsListeners = new Set()

/** 使统计缓存失效并通知订阅方（写操作成功后由 setPick/clearPick 自动调用） */
export function invalidatePickStats() {
  statsCache = null
  for (const cb of statsListeners) {
    try { cb() } catch { /* 单个监听器异常不影响其他 */ }
  }
}

/** 订阅统计失效事件；返回取消订阅函数 */
export function subscribePickStatsInvalidate(cb) {
  statsListeners.add(cb)
  return () => statsListeners.delete(cb)
}

/** 仅供测试：清空统计缓存（生产代码不要调用） */
export function __clearStatsCacheForTest() {
  statsCache = null
}

/**
 * 读取全站专辑人气聚合（只读，不含用户明细）。
 *
 * 契约（B2 修复 P1-2）：
 * - 未配置 Supabase → 抛 { code:'SB_NOT_CONFIGURED' }，绝不返回 [] 冒充真实零票数；
 * - 网络/服务失败 → 抛 { code:'RPC_STATS_FAILED', sqlState, detail }；
 * - 成功 → 返回 [{ albumId, pickCount }]（含真实的 0；未出现在结果中的专辑即 0 人）。
 * 结果带 60s TTL 缓存；force=true 跳过缓存。
 * @returns {Promise<Array<{albumId:string, pickCount:number}>>}
 */
export async function getAlbumPickStats({ force = false } = {}) {
  if (!force && statsCache && Date.now() - statsCache.at < STATS_TTL_MS) return statsCache.rows
  // 已就绪 client 优先（含测试注入的 mock）；都没有且未配置 → 明确抛错，不返回 [] 冒充真实零票
  let sb = getClient()
  if (!sb) {
    if (!isConfigured) {
      const e = new Error('Supabase frontend env not configured')
      e.code = 'SB_NOT_CONFIGURED'; e.sqlState = null
      e.detail = 'VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY missing'
      throw e
    }
    try {
      sb = await readyClient()
    } catch (error) {
      throw error.code ? error : toApiError(error, 'SB_IDENTITY_FAILED')
    }
  }
  const { data, error } = await sb.rpc('get_eason_album_pick_stats')
  if (error) throw toApiError(error, 'RPC_STATS_FAILED')
  const rows = (data || []).map((r) => ({ albumId: r.album_id, pickCount: Number(r.pick_count) || 0 }))
  statsCache = { at: Date.now(), rows }
  return rows
}

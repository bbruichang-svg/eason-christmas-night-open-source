/**
 * Stage 2-E-B1 · 本地 eason-night-pick → Supabase 兼容迁移。
 *
 * 规则（严格对齐需求第七节）：
 * - 不删除、不改写原有 localStorage 选择机制（本模块只读 eason-night-pick）。
 * - 匿名身份初始化完成后才允许同步；身份失败 → 返回 'identity_failed'，不误报已同步。
 * - 数据库已有选择 → 以库为准，不覆盖（返回 'remote_exists'）。
 * - 数据库没有且本地有 → 用 setPick 幂等写入（返回 'migrated'）。
 * - 本地没有 → 无需迁移（返回 'no_local'）。
 * - 幂等：模块级 Promise 去重 + 会话内标记，刷新页面重复调用不会重复建记录
 *   （数据库 user_id UNIQUE + RPC 幂等是最终防线）。
 *
 * 本模块不参与 UI，不修改 store.pick.js；由 Stage 2-E-B2 前端阶段接线。
 */
import { readStoredPick, PICK_KEY } from '../../store.pick'
import { ensureAnonymousIdentity } from './supabaseClient'
import { getMyPick, setPick } from './fanPicksApi'

const SYNC_FLAG = 'eason.fanpicks.synced.v1'
let migrationPromise = null

function flagStore() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null
    window.localStorage.getItem(SYNC_FLAG)
    return window.localStorage
  } catch {
    return null
  }
}

function alreadySynced() {
  const s = flagStore()
  if (!s) return false
  try { return s.getItem(SYNC_FLAG) === '1' } catch { return false }
}

function markSynced() {
  const s = flagStore()
  if (!s) return
  try { s.setItem(SYNC_FLAG, '1') } catch { /* 存储不可用：靠 DB 唯一约束兜底 */ }
}

/**
 * 执行一次迁移（幂等，返回状态对象）。
 * @returns {Promise<{status:string, sessionId?:string, error?:string}>}
 *   status: 'skipped' | 'no_local' | 'remote_exists' | 'migrated' | 'identity_failed' | 'failed'
 */
export async function syncLocalPickToSupabase() {
  if (migrationPromise) return migrationPromise
  migrationPromise = doSync().finally(() => { migrationPromise = null })
  return migrationPromise
}

async function doSync() {
  if (alreadySynced()) return { status: 'skipped' }

  // 1. 先等匿名身份就绪；失败不误报
  try {
    await ensureAnonymousIdentity()
  } catch (err) {
    return { status: 'identity_failed', error: err?.message || String(err) }
  }

  // 2. 读库：已有选择以库为准
  let remote
  try {
    remote = await getMyPick()
  } catch (err) {
    return { status: 'failed', error: err?.message || String(err) }
  }
  if (remote?.sessionId) {
    markSynced()
    return { status: 'remote_exists', sessionId: remote.sessionId }
  }

  // 3. 库空 → 读本地选择（只读，不修改原机制）
  const local = readStoredPick()
  if (!local?.sessionId) {
    markSynced()
    return { status: 'no_local' }
  }

  // 4. 把本地选择写进库（RPC 幂等 + user_id UNIQUE 防重复）
  try {
    const result = await setPick(local.sessionId)
    markSynced()
    return { status: 'migrated', sessionId: result.sessionId }
  } catch (err) {
    // 失败不标记 synced，下次可重试；本地选择仍保留
    return { status: 'failed', error: err?.message || String(err) }
  }
}

/** 仅供测试：清除内存去重与同步标记 */
export function __resetForTest() {
  migrationPromise = null
  const s = flagStore()
  if (s) { try { s.removeItem(SYNC_FLAG) } catch { /* 忽略 */ } }
}

export { SYNC_FLAG, PICK_KEY }

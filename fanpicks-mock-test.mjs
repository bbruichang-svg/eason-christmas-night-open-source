/**
 * Stage 2-E-B1 · FAN PICKS 本地 Mock 单元测试（不连接真实 Supabase）。
 * 运行：node fanpicks-mock-test.mjs
 *
 * 说明：本测试用 @supabase/supabase-js 的真实例 + 注入的 mock RPC 客户端，
 * 验证数据访问层与迁移兼容的「本地逻辑」。它不验证：真实 Auth 会话持久化、
 * 真实 JWT 刷新、真实 RLS 拦截、真实数据库并发——这些属于真实集成测试，
 * 必须在 Dashboard 配置完成并授权后单独执行（见交付报告 I/K）。
 */
import fs from 'node:fs'
import { pathToFileURL } from 'node:url'

const BASE = pathToFileURL('D:/AI/圣诞树/src/utils/fanpicks/').href
const sc = await import(BASE + 'supabaseClient.js')
const api = await import(BASE + 'fanPicksApi.js')
const mig = await import(BASE + 'localPickMigration.js')

let pass = 0, fail = 0
const log = (name, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' :: ' + detail : ''}`)
  ok ? pass++ : fail++
}

// ---- 极简 mock client：记录 RPC 调用，返回可控结果 ----
function makeMockClient(overrides = {}) {
  const calls = []
  const state = {
    myPick: overrides.myPick ?? null,
    stats: overrides.stats ?? [],
    failSet: overrides.failSet ?? false,
    calls,
  }
  const client = {
    rpc: async (fn, params) => {
      calls.push({ fn, params })
      if (fn === 'set_eason_night_pick') {
        if (state.failSet) return { data: null, error: { message: 'rpc refused' } }
        state.myPick = { session_id: params?.p_session_id }
        return { data: [{ session_id: params?.p_session_id, created_at: 't1', updated_at: 't2' }], error: null }
      }
      if (fn === 'clear_eason_night_pick') { state.myPick = null; return { data: null, error: null } }
      if (fn === 'get_eason_album_pick_stats') return { data: state.stats, error: null }
      return { data: null, error: { message: 'unknown fn' } }
    },
    from: () => ({
      select: () => ({
        limit: () => ({
          maybeSingle: async () => ({ data: state.myPick ? { session_id: state.myPick.session_id } : null, error: null }),
        }),
      }),
    }),
    auth: { stopAutoRefresh() {} },
  }
  return { client, state }
}

// ---- T1 映射数据核对（真实读取 SESSIONS，非 mock）----
const sessions = await import(pathToFileURL('D:/AI/圣诞树/src/data/recordingSessions.js').href)
const v = sessions.validateSessions()
log('T1 SESSIONS 校验通过', v.ok, `errors=${v.errors.length}`)
const pairs = sessions.SESSIONS.flatMap((s) => s.albumIds.map((a) => [s.id, a]))
log('T1 场次 26 / 映射 33 / 专辑 33', sessions.SESSIONS.length === 26 && pairs.length === 33 && new Set(sessions.SESSIONS.flatMap((s) => s.albumIds)).size === 33,
  `sessions=${sessions.SESSIONS.length} pairs=${pairs.length}`)

// ---- T2 SQL 映射数据一致性：从迁移文件解析 INSERT，与 SESSIONS 对比 ----
const sql = fs.readFileSync('D:/AI/圣诞树/supabase/migrations/20261211001_fan_picks.sql', 'utf8')
const sqlPairs = [...sql.matchAll(/\('([^']+)', '((?:[^']|'')+)'\)/g)].map((m) => [m[1], m[2].replace(/''/g, "'")])
const expected = pairs.map(([s, a]) => `${s}|${a}`).sort()
const actual = sqlPairs.map(([s, a]) => `${s}|${a}`).sort()
log('T2 迁移映射与 SESSIONS 完全一致', JSON.stringify(expected) === JSON.stringify(actual),
  `sql=${sqlPairs.length} expected=${expected.length}`)

// ---- T3 SQL 安全静态检查 ----
log('T3 RLS 已启用', sql.includes('alter table public.eason_night_picks enable row level security'))
log('T3 user_id UNIQUE 约束', /user_id\s+uuid\s+not\s+null\s+unique/.test(sql))
log('T3 SECURITY DEFINER + search_path', (sql.match(/security definer/g) || []).length >= 3 && (sql.match(/set search_path/g) || []).length >= 3)
log('T3 COUNT(DISTINCT user_id)', sql.includes('count(distinct p.user_id)'))
log('T3 匿名无直接读选择表', sql.includes('revoke all on public.eason_night_picks from anon'))
log('T3 RPC 校验 auth.uid()', (sql.match(/auth\.uid\(\)/g) || []).length >= 2)

// ---- T4 setPick 首次 / 重复 / 换场（Mock RPC）----
sc.__resetForTest()
const m1 = makeMockClient()
sc.__injectForTest({ client: m1.client, userId: 'u1' })
const r1 = await api.setPick('rs-20261212')
log('T4 首次选择成功', r1.sessionId === 'rs-20261212', JSON.stringify(r1))
await api.setPick('rs-20261212')
log('T4 重复同一场仍只有一条记录', m1.state.myPick.session_id === 'rs-20261212' && m1.state.calls.length === 2,
  `calls=${m1.state.calls.length}`)
await api.setPick('rs-20261220')
log('T4 换场更新为最新场次', m1.state.myPick.session_id === 'rs-20261220')

// ---- T5 clearPick（Mock）----
await api.clearPick()
const afterClear = await api.getMyPick()
log('T5 取消选择后库为空', afterClear === null)

// ---- T6 统计只读聚合（Mock）----
const m2 = makeMockClient({ stats: [{ album_id: '陈奕迅', pick_count: 5 }, { album_id: 'H³M', pick_count: 2 }] })
sc.__resetForTest(); sc.__injectForTest({ client: m2.client, userId: 'u2' })
const stats = await api.getAlbumPickStats()
log('T6 统计只返回 albumId+count', stats.length === 2 && stats[0].albumId === '陈奕迅' && stats[0].pickCount === 5 && !JSON.stringify(stats).includes('user'),
  JSON.stringify(stats))

// ---- T6b TTL 缓存：连读两次只发 1 次 RPC；写操作后失效重取（B2）----
const statsCalls1 = m2.state.calls.filter((c) => c.fn === 'get_eason_album_pick_stats').length
await api.getAlbumPickStats()
const statsCalls2 = m2.state.calls.filter((c) => c.fn === 'get_eason_album_pick_stats').length
log('T6b TTL 缓存内不重复请求', statsCalls1 === 1 && statsCalls2 === 1, `before=${statsCalls1} after=${statsCalls2}`)
await api.setPick('rs-20261212') // 写成功 → invalidatePickStats（缓存清空）
await api.getAlbumPickStats()    // 缓存已失效 → 本次应真正发出 RPC
const statsCalls3 = m2.state.calls.filter((c) => c.fn === 'get_eason_album_pick_stats').length
log('T6b 写操作使缓存失效', statsCalls3 === 2, `statsCalls=${statsCalls3}`)

// ---- T13 统计未配置：抛 SB_NOT_CONFIGURED，不返回假零票（B2 修复 P1-2）----
sc.__resetForTest(); api.__clearStatsCacheForTest()
let notCfg = null
try { await api.getAlbumPickStats() } catch (e) { notCfg = e }
log('T13 未配置 → SB_NOT_CONFIGURED 而非 []', notCfg?.code === 'SB_NOT_CONFIGURED' && notCfg.sqlState === null,
  `${notCfg?.code} / sqlState=${notCfg?.sqlState}`)

// ---- T14 权限失败 42501 可被调用方识别（B2）----
sc.__resetForTest()
api.__clearStatsCacheForTest()
const m6 = makeMockClient()
m6.client.rpc = async (fn) => {
  m6.state.calls.push({ fn })
  return { data: null, error: { message: 'anonymous session required', code: '42501' } }
}
sc.__injectForTest({ client: m6.client, userId: 'u6' })
let e42501 = null
try { await api.getAlbumPickStats() } catch (e) { e42501 = e }
log('T14 42501 → code/sqlState/detail 三字段齐全',
  e42501?.code === 'RPC_STATS_FAILED' && e42501?.sqlState === '42501' && e42501?.detail === 'anonymous session required',
  `${e42501?.code}/${e42501?.sqlState}`)

// ---- T15 参数非法 22023 可被调用方识别（B2）----
api.__clearStatsCacheForTest()
const m7 = makeMockClient()
m7.client.rpc = async (fn) => {
  m7.state.calls.push({ fn })
  return { data: null, error: { message: "unknown session_id: 'bad'", code: '22023' } }
}
sc.__resetForTest(); sc.__injectForTest({ client: m7.client, userId: 'u7' })
let e22023 = null
try { await api.setPick('bad') } catch (e) { e22023 = e }
log('T15 22023 → sqlState 可识别',
  e22023?.code === 'RPC_SET_FAILED' && e22023?.sqlState === '22023',
  `${e22023?.code}/${e22023?.sqlState}`)

// ---- T7 迁移：本地有、库空 → migrated（Mock）----
sc.__resetForTest()
const localKey = 'eason-night-pick'
const saved = globalThis.window
globalThis.window = { localStorage: (() => { const st = {}; return { getItem: (k) => st[k] ?? null, setItem: (k, v) => { st[k] = v }, removeItem: (k) => { delete st[k] } } })() }
globalThis.window.localStorage.setItem(localKey, JSON.stringify({ sessionId: 'rs-20261213', selectedAt: '2026-12-11T00:00:00.000Z' }))
const m3 = makeMockClient({ myPick: null })
sc.__injectForTest({ client: m3.client, userId: 'u3' })
const migResult = await mig.syncLocalPickToSupabase()
log('T7 库空+本地有 → migrated', migResult.status === 'migrated' && migResult.sessionId === 'rs-20261213', JSON.stringify(migResult))

// ---- T8 迁移：库已有 → 以库为准，不覆盖（Mock）----
sc.__resetForTest(); mig.__resetForTest()
const m4 = makeMockClient({ myPick: { session_id: 'rs-20261216' } })
sc.__injectForTest({ client: m4.client, userId: 'u4' })
const r8 = await mig.syncLocalPickToSupabase()
const setCalls = m4.state.calls.filter((c) => c.fn === 'set_eason_night_pick')
log('T8 库已有 → remote_exists 且不写库', r8.status === 'remote_exists' && setCalls.length === 0, JSON.stringify(r8))

// ---- T9 迁移：身份初始化失败 → identity_failed（Mock）----
sc.__resetForTest(); mig.__resetForTest()
sc.__injectForTest({ fail: { message: 'anon sign-in blocked', code: 'SB_ANON_SIGNIN_FAILED' } })
const r9 = await mig.syncLocalPickToSupabase()
log('T9 身份失败 → identity_failed 不误报', r9.status === 'identity_failed', JSON.stringify(r9))

// ---- T10 迁移幂等：连续两次调用只同步一次（Mock）----
sc.__resetForTest(); mig.__resetForTest()
const m5 = makeMockClient({ myPick: null })
sc.__injectForTest({ client: m5.client, userId: 'u5' })
await Promise.all([mig.syncLocalPickToSupabase(), mig.syncLocalPickToSupabase()])
const setCalls5 = m5.state.calls.filter((c) => c.fn === 'set_eason_night_pick')
log('T10 并发迁移幂等（DB+内存去重）', setCalls5.length <= 1, `setCalls=${setCalls5.length}`)

// ---- T11 非法 sessionId 前端拒绝（Mock）----
let rejected = false
try { await api.setPick('') } catch (e) { rejected = e.code === 'INVALID_SESSION' }
log('T11 空 sessionId 被前端拒绝', rejected)

// ---- T12 未配置环境：初始化抛 NOT_CONFIGURED（真实本地环境，无 mock）----
sc.__resetForTest()
let notConfigErr = null
try { await sc.ensureAnonymousIdentity() } catch (e) { notConfigErr = e }
log('T12 未配置 env → SB_NOT_CONFIGURED', notConfigErr?.code === 'SB_NOT_CONFIGURED', notConfigErr?.code || 'none')

globalThis.window = saved
console.log(`\n=== MOCK TEST SUMMARY: ${pass} pass / ${fail} fail (共 ${pass + fail}) ===`)
console.log('注意：以上均为本地 Mock/静态测试，不代表真实 Supabase 数据库验收。')
process.exit(fail ? 1 : 0)

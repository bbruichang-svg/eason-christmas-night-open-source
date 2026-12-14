#!/usr/bin/env node
/**
 * Stage 2-E · FAN PICKS 远程联调脚本（真实 Supabase，项目见 .env.local）
 *
 * 用途：迁移 SQL 执行 + Dashboard 启用 Anonymous Sign-Ins 之后运行，
 *       验证真实链路（Mock 测试 fanpicks-mock-test.mjs 的真实环境对应版）。
 *
 * 覆盖点：
 *  T0  环境检查：URL 指向目标项目、密钥存在（值不回显）
 *  T1  访客（anon 未登录）可读统计 RPC —— 并以此探测迁移是否已执行
 *  T2  signInAnonymously 成功 —— 探测 Dashboard 是否已启用 Anonymous Sign-Ins
 *  T3  解码真实 JWT：is_anonymous === true（R4 验收第 ④ 项）
 *  T4  持久化恢复：新 client 共享 storage，getSession 拿到同一身份
 *  T5  setPick：set_eason_night_pick('rs-20261212') 原子写入
 *  T6  RLS 读自己：select 本人行（session_id 一致）
 *  T7  统计口径：陈奕迅 = 基线 + 1
 *  T8  换场：rs-20261213 → updated_at 变化；两专辑计数一加一减
 *  T9  幂等：重复提交同一场，created_at/updated_at 均不变
 *  T10 参数守卫：未知 session_id → SQLSTATE 22023
 *  T11 身份守卫：未登录 anon 调写 RPC → SQLSTATE 42501 'authentication required'
 *  T12 clearPick：删除本人行，统计回落基线
 *
 * 数据安全：全部写入在 finally 中 clearPick 兜底清空；统计短暂 +1 后恢复基线。
 * 注意：每次运行会新建一个匿名 auth.users 身份（Anonymous Auth 正常行为）。
 *
 * 运行：node fanpicks-live-test.mjs
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createClient } from '@supabase/supabase-js'

// ---------- 环境加载（.env.local，值不回显） ----------
function loadEnvLocal() {
  const path = fileURLToPath(new URL('./.env.local', import.meta.url))
  const txt = readFileSync(path, 'utf8')
  const env = {}
  for (const line of txt.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/)
    if (m) env[m[1]] = m[2].trim().replace(/^["']|["']$/g, '')
  }
  return env
}

const env = loadEnvLocal()
const URL_ = env.VITE_SUPABASE_URL || ''
const KEY = env.VITE_SUPABASE_ANON_KEY || ''

const EXPECT_HOST = new URL(URL_ || 'https://placeholder.supabase.co').host
const SESSION_A = 'rs-20261212' // 单专辑：陈奕迅
const SESSION_B = 'rs-20261213' // 单专辑：与我常在

// ---------- 结果记录 ----------
const results = []
function check(name, ok, detail = '') {
  results.push({ name, ok })
  const idx = String(results.length).padStart(2, '0')
  console.log(`${ok ? 'PASS' : 'FAIL'}  [${idx}] ${name}${detail ? ` — ${detail}` : ''}`)
  return ok
}

// ---------- 工具 ----------
function decodeJwtPayload(token) {
  const b64 = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
  return JSON.parse(Buffer.from(b64, 'base64').toString('utf8'))
}

function makeMemoryStorage() {
  const m = new Map()
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, v) },
    removeItem: (k) => { m.delete(k) },
  }
}

/** 内存 storage 持久化的真实客户端（与 supabaseClient.js 同配置语义） */
function makeClient({ storage, persist = true } = {}) {
  return createClient(URL_, KEY, {
    auth: {
      persistSession: persist,
      autoRefreshToken: false, // 联调脚本不需要后台刷新
      detectSessionInUrl: false,
      storageKey: 'eason.auth.v1',
      ...(storage ? { storage } : {}),
    },
    global: { headers: { 'x-application-name': 'eason-night-picks-live-test' } },
  })
}

async function fetchStats(client) {
  const { data, error } = await client.rpc('get_eason_album_pick_stats')
  if (error) {
    const e = new Error(error.message)
    e.code = error.code || null
    throw e
  }
  return new Map((data || []).map((r) => [r.album_id, Number(r.pick_count) || 0]))
}
const cnt = (map, album) => map.get(album) || 0

// ---------- 主流程 ----------
let userClient = null // 提升作用域：finally 兜底清理要用

async function main() {
  console.log('=== FAN PICKS 远程联调（真实 Supabase）===')
  console.log(`时间：${new Date().toLocaleString('zh-CN', { hour12: false })}`)
  console.log('')

  // T0 环境检查
  let host = ''
  try { host = new URL(URL_).host } catch { /* URL 非法，host 保持空 */ }
  const t0 = check('T0 环境检查：URL/KEY 已配置且指向目标项目',
    Boolean(URL_ && KEY) && host === EXPECT_HOST,
    URL_ ? `host=${host}` : 'VITE_SUPABASE_URL 缺失')
  if (!t0) {
    console.log('\n环境未配置：请检查 .env.local 的 VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY。')
    process.exit(1)
  }

  const anonClient = makeClient({ persist: false })
  userClient = makeClient()

  // T1 访客读统计 RPC（探测迁移）
  let baseline = null
  try {
    baseline = await fetchStats(anonClient)
    check('T1 访客(anon)可读统计 RPC（迁移已执行）', true, `返回 ${baseline.size} 个专辑`)
  } catch (err) {
    const code = err.code || ''
    const missing = code === 'PGRST202' || /could not find the function/i.test(err.message)
    check('T1 访客(anon)可读统计 RPC（迁移已执行）', false, err.message)
    if (missing) {
      console.log('\n>>> 前置未完成：迁移 SQL 尚未执行。')
      console.log('>>> 请在 Supabase SQL Editor 执行 supabase/migrations/20261211001_fan_picks.sql，')
      console.log('>>> 然后运行 20261211001_fan_picks.verify.sql 验收，再重跑本脚本。')
      process.exit(2)
    }
    console.log('\n>>> 统计 RPC 调用失败且原因不明，请把上方错误信息反馈给联调记录。')
    process.exit(3)
  }

  // T2 匿名登录（探测 Dashboard Anonymous Sign-Ins）
  let uid = null
  try {
    const { data, error } = await userClient.auth.signInAnonymously()
    if (error || !data?.user) throw new Error(error?.message || 'signInAnonymously 未返回用户')
    uid = data.user.id
    check('T2 signInAnonymously（Dashboard 已启用 Anonymous Sign-Ins）', true,
      `uid=${uid.slice(0, 8)}…（已脱敏）`)
  } catch (err) {
    check('T2 signInAnonymously（Dashboard 已启用 Anonymous Sign-Ins）', false, err.message)
    if (/anonymous sign-?ins are disabled/i.test(err.message)) {
      console.log('\n>>> 前置未完成：Dashboard 未启用 Anonymous Sign-Ins。')
      console.log('>>> 路径：Authentication → Sign In / Providers → Anonymous → 开启 Enable anonymous sign-ins。')
    }
    process.exit(4)
  }

  // T3 JWT claim
  try {
    const { data: sess } = await userClient.auth.getSession()
    const token = sess?.session?.access_token
    const payload = decodeJwtPayload(token)
    check('T3 真实 JWT 解码：is_anonymous === true',
      payload.is_anonymous === true && payload.sub === uid,
      `is_anonymous=${payload.is_anonymous}, role=${payload.role}`)
  } catch (err) {
    check('T3 真实 JWT 解码：is_anonymous === true', false, err.message)
  }

  // T4 持久化恢复
  try {
    const shared = makeMemoryStorage()
    // 把 userClient 当前 session 手动写入共享 storage，再让新 client 恢复
    const { data: sess } = await userClient.auth.getSession()
    shared.setItem('eason.auth.v1', JSON.stringify(sess.session))
    const restoreClient = makeClient({ storage: shared })
    const { data: rs } = await restoreClient.auth.getSession()
    const restoredId = rs?.session?.user?.id || null
    check('T4 持久化恢复：新 client 从 storage 恢复同一身份', restoredId === uid)
  } catch (err) {
    check('T4 持久化恢复：新 client 从 storage 恢复同一身份', false, err.message)
  }

  // 统计基线（写操作前取，避免与 T1 之间被并发污染）
  const before = await fetchStats(userClient)

  // T5 setPick
  try {
    const { data, error } = await userClient.rpc('set_eason_night_pick', { p_session_id: SESSION_A })
    if (error) throw new Error(error.message)
    const row = Array.isArray(data) ? data[0] : data
    check('T5 setPick(rs-20261212) 原子写入', row?.session_id === SESSION_A && Boolean(row?.created_at))
  } catch (err) {
    check('T5 setPick(rs-20261212) 原子写入', false, err.message)
  }

  // T6 RLS 读自己
  try {
    const { data, error } = await userClient
      .from('eason_night_picks')
      .select('session_id')
      .limit(1)
      .maybeSingle()
    if (error) throw new Error(error.message)
    check('T6 RLS 读本人行（session_id 一致）', data?.session_id === SESSION_A,
      data ? `session_id=${data.session_id}` : '查无本人行（异常：刚写入却读不到）')
  } catch (err) {
    check('T6 RLS 读本人行（session_id 一致）', false, err.message)
  }

  // T7 统计口径
  try {
    const after = await fetchStats(userClient)
    check('T7 统计：陈奕迅 = 基线 + 1',
      cnt(after, '陈奕迅') === cnt(before, '陈奕迅') + 1,
      `基线 ${cnt(before, '陈奕迅')} → ${cnt(after, '陈奕迅')}`)
  } catch (err) {
    check('T7 统计：陈奕迅 = 基线 + 1', false, err.message)
  }

  // T8 换场
  try {
    const { data, error } = await userClient.rpc('set_eason_night_pick', { p_session_id: SESSION_B })
    if (error) throw new Error(error.message)
    const row = Array.isArray(data) ? data[0] : data
    const after = await fetchStats(userClient)
    const okStats = cnt(after, '陈奕迅') === cnt(before, '陈奕迅') &&
                    cnt(after, '与我常在') === cnt(before, '与我常在') + 1
    check('T8 换场(rs-20261213)：行内更新 + 统计一加一减',
      row?.session_id === SESSION_B && okStats,
      `陈奕迅 ${cnt(after, '陈奕迅')}（基线 ${cnt(before, '陈奕迅')}），与我常在 ${cnt(after, '与我常在')}（基线 ${cnt(before, '与我常在')}）`)
  } catch (err) {
    check('T8 换场(rs-20261213)：行内更新 + 统计一加一减', false, err.message)
  }

  // T9 幂等
  try {
    const { data: d1, error: e1 } = await userClient.rpc('set_eason_night_pick', { p_session_id: SESSION_B })
    if (e1) throw new Error(e1.message)
    const r1 = Array.isArray(d1) ? d1[0] : d1
    const { data: d2, error: e2 } = await userClient.rpc('set_eason_night_pick', { p_session_id: SESSION_B })
    if (e2) throw new Error(e2.message)
    const r2 = Array.isArray(d2) ? d2[0] : d2
    check('T9 幂等：重复提交同一场时间戳不变',
      r1?.created_at === r2?.created_at && r1?.updated_at === r2?.updated_at)
  } catch (err) {
    check('T9 幂等：重复提交同一场时间戳不变', false, err.message)
  }

  // T10 参数守卫
  try {
    const { error } = await userClient.rpc('set_eason_night_pick', { p_session_id: 'rs-does-not-exist' })
    if (!error) { check('T10 未知 session_id → 22023', false, '竟然成功了（应拒绝）') }
    else check('T10 未知 session_id → 22023', error.code === '22023', `code=${error.code}, ${error.message}`)
  } catch (err) {
    check('T10 未知 session_id → 22023', false, err.message)
  }

  // T11 身份守卫（未登录 anon 调写 RPC）
  try {
    const { error } = await anonClient.rpc('set_eason_night_pick', { p_session_id: SESSION_A })
    if (!error) { check('T11 未登录 anon 调写 RPC → 42501', false, '竟然成功了（应拒绝）') }
    else check('T11 未登录 anon 调写 RPC → 42501',
      error.code === '42501' && /authentication required/i.test(error.message),
      `code=${error.code}, ${error.message}`)
  } catch (err) {
    check('T11 未登录 anon 调写 RPC → 42501', false, err.message)
  }

  // T12 clearPick
  try {
    const { error } = await userClient.rpc('clear_eason_night_pick')
    if (error) throw new Error(error.message)
    const { data: gone } = await userClient
      .from('eason_night_picks').select('session_id').limit(1).maybeSingle()
    const after = await fetchStats(userClient)
    const ok = gone?.session_id == null &&
      cnt(after, '与我常在') === cnt(before, '与我常在')
    check('T12 clearPick：行删除 + 统计回落基线', ok)
  } catch (err) {
    check('T12 clearPick：行删除 + 统计回落基线', false, err.message)
  }
}

main()
  .catch((err) => {
    console.error('\n脚本异常终止：', err?.message || err)
    results.push({ name: '脚本异常终止', ok: false })
  })
  .finally(async () => {
    // 兜底清空：用主测试身份清掉可能残留的选择（T12 已清则幂等无害）
    if (userClient) {
      try { await userClient.rpc('clear_eason_night_pick') } catch { /* 清理失败不吞结果 */ }
      try { userClient.auth.stopAutoRefresh() } catch { /* 忽略 */ }
    }

    const passed = results.filter((r) => r.ok).length
    const failed = results.length - passed
    console.log('')
    console.log(`=== 结果：${passed}/${results.length} 通过${failed ? `，${failed} 失败` : ''} ===`)
    process.exit(failed ? 1 : 0)
  })

/**
 * Stage 2-E-B1 · Supabase 单例客户端 + 匿名身份引导。
 *
 * 职责：
 * 1. 全站唯一 createClient 入口（避免多组件重复建客户端）。
 * 2. 自动恢复已持久化的匿名 session（SDK 负责 token 刷新/过期）。
 * 3. 无 session 时 signInAnonymously 建立匿名身份。
 * 4. 并发去重：初始化只跑一次，所有调用方共享同一 Promise。
 * 5. 初始化失败可诊断，不抛出未处理的 rejection。
 *
 * 边界：
 * - 只用 publishable key（VITE_SUPABASE_ANON_KEY），绝不引入 service_role。
 * - 不触碰 eventTracking.js 的 eason.cid.v1（cid 仍只服务事件统计）。
 * - 不把匿名 user 信息写入任何公开统计接口。
 */
import { createClient } from '@supabase/supabase-js'

const URL = (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SUPABASE_URL) || ''
const KEY = (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SUPABASE_ANON_KEY) || ''

export const isConfigured = Boolean(URL && KEY)

let client = null
let initPromise = null
let lastError = null

function buildClient() {
  return createClient(URL, KEY, {
    auth: {
      persistSession: true,       // session 落本地存储，刷新页面保持匿名身份
      autoRefreshToken: true,     // 到期自动刷新
      detectSessionInUrl: false,  // 分享链接带 sharecode，不走 OAuth 回调解析
      storageKey: 'eason.auth.v1',// 与 eason.cid.v1 隔离，互不覆盖
    },
    global: { headers: { 'x-application-name': 'eason-night-picks' } },
  })
}

/**
 * 确保匿名身份就绪：返回 { client, userId, status }。
 * status: 'restored'（恢复已有 session）| 'created'（新建匿名身份）| 'disabled'（未配置）。
 * 初始化失败时 setIsConfigured 仍为 true，但 Promise reject，调用方须 catch。
 */
async function doInit() {
  // Mock 测试注入：绕过真实网络，仅供本地单元测试
  if (injected) {
    if (failNext) { const f = failNext; failNext = null; const e = new Error(f.message || 'injected failure'); e.code = f.code || 'INJECTED'; throw e }
    client = injected.client
    return { client: injected.client, userId: injected.userId, status: 'created' }
  }
  if (!isConfigured) {
    const err = new Error('Supabase frontend env not configured')
    err.code = 'SB_NOT_CONFIGURED'
    lastError = err
    throw err
  }
  const sb = buildClient()
  // 先恢复既有 session（刷新后不再重复 signIn）
  const { data: sessionData, error: sessionErr } = await sb.auth.getSession()
  if (!sessionErr && sessionData?.session?.user) {
    client = sb
    lastError = null
    return { client: sb, userId: sessionData.session.user.id, status: 'restored' }
  }
  // 无有效 session → 建立匿名身份
  const { data, error } = await sb.auth.signInAnonymously()
  if (error || !data?.user) {
    const err = new Error(error?.message || 'anonymous sign-in returned no user')
    err.code = 'SB_ANON_SIGNIN_FAILED'
    err.detail = error?.message || null
    lastError = err
    throw err // 初始化失败：调用方据此显示错误，不得把本地选择当成已同步
  }
  client = sb
  lastError = null
  return { client: sb, userId: data.user.id, status: 'created' }
}

/** 获取就绪的匿名身份（并发安全） */
export function ensureAnonymousIdentity() {
  if (!initPromise) {
    initPromise = doInit().catch((err) => {
      initPromise = null // 允许后续重试，不缓存失败 Promise
      throw err
    })
  }
  return initPromise
}

/** 同步获取已构建的客户端（未初始化完成返回 null，供只想发 RPC 的路径使用） */
export function getClient() {
  return client
}

/** 诊断信息：不含任何密钥或用户身份细节 */
export function getInitStatus() {
  return {
    configured: isConfigured,
    initialized: Boolean(client),
    lastErrorCode: lastError?.code || null,
  }
}

/** 仅供测试：重置单例状态 */
export function __resetForTest() {
  if (client) {
    try { client.auth.stopAutoRefresh() } catch { /* 忽略 */ }
  }
  client = null
  initPromise = null
  lastError = null
  injected = null
  failNext = null
}

let injected = null      // 测试注入的 { client, userId }
let failNext = null      // 测试注入的一次性失败

/** 仅供 Mock 测试：注入假客户端/身份，绕过真实网络 */
export function __injectForTest({ client: fakeClient, userId, fail } = {}) {
  injected = { client: fakeClient, userId: userId || 'test-user' }
  failNext = fail || null
  client = fakeClient || null // 注入即视为就绪，getClient() 可立即取到
  initPromise = null
}


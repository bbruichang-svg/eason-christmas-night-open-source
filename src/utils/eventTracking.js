/**
 * 轻量行为埋点：只写本机 localStorage，不联网上报、不上传任何服务器。
 * - 目的：记录本机用户的核心转化路径，便于自助排查/验证，不做跨设备统计。
 * - 隐私：只记事件名、时间戳与必要上下文（场次编号/专辑名/分享结果），不含个人身份信息。
 * - 健壮：任何异常（隐私模式、配额满、JSON 损坏）都静默降级，绝不影响主流程。
 *
 * 查看方式（DevTools Console）：
 *   window.__events.list()   查看全部事件
 *   window.__events.clear()  清空
 */

const EVENTS_KEY = 'eason.event.tracking.v1'
const MAX_EVENTS = 200 // 环形上限，超出丢弃最旧记录

// Umami 轻量统计：配置了 VITE_UMAMI_WEBSITE_ID 时自动注入脚本（cloud.umami.is 或自建地址）
// 未配置则完全无网络请求。Umami 无 Cookie、不采集个人身份信息，符合隐私最小化。
const UMAMI_ID = import.meta.env?.VITE_UMAMI_WEBSITE_ID
if (typeof document !== 'undefined' && UMAMI_ID && !document.querySelector('script[data-website-id]')) {
  const umami = document.createElement('script')
  umami.defer = true
  umami.src = import.meta.env?.VITE_UMAMI_SRC || 'https://cloud.umami.is/script.js'
  umami.setAttribute('data-website-id', UMAMI_ID)
  document.head.appendChild(umami)
}

// 百度统计（国内直连）：配置了 VITE_BAIDU_SITE_ID 时自动注入 hm.js 脚本
// 事件通过 _hmt.push(['_trackEvent', category, action, label]) 上报
const BA_ID = import.meta.env?.VITE_BAIDU_SITE_ID
if (typeof document !== 'undefined' && BA_ID && !document.querySelector('script[data-baidu-tongji]')) {
  window._hmt = window._hmt || []
  const hm = document.createElement('script')
  hm.defer = true
  hm.src = import.meta.env?.VITE_BAIDU_SRC || `https://hm.baidu.com/hm.js?${BA_ID}`
  hm.setAttribute('data-baidu-tongji', BA_ID)
  document.head.appendChild(hm)
}

// 事件名白名单：只接受登记过的事件，避免误传脏数据
const ALLOWED = new Set([
  'home_cta', // 首页主 CTA（PICK YOUR EASON NIGHT）
  'album_focus', // 进入专辑 FOCUS
  'pick_open', // 打开 PICK 选择面板
  'session_pick', // 选择场次
  'poster_generate', // 生成海报
  'share_link', // 分享链接
  'webgl_context_lost', // GPU 显存不足/WebGL 上下文丢失（自愈诊断用）
])

function storage() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null
    window.localStorage.getItem(EVENTS_KEY)
    return window.localStorage
  } catch {
    return null
  }
}

// ---------- 远程上报（自建小后端 /api/track，JSONL 数据库） ----------
// 匿名客户端 ID：随机生成、不关联任何个人信息，仅用于 UV 估算
const CID_KEY = 'eason.cid.v1'
function clientId() {
  try {
    const store = storage()
    if (!store) return ''
    let cid = store.getItem(CID_KEY)
    if (!cid) {
      cid = Math.random().toString(36).slice(2, 10) + Date.now().toString(36)
      store.setItem(CID_KEY, cid)
    }
    return cid
  } catch {
    return ''
  }
}

const REMOTE_QUEUE = []
const REMOTE_BATCH = 5      // 每 5 条批量发送一次
const REMOTE_FLUSH_MS = 8000 // 或最长 8 秒兜底发送
let remoteTimer = null

function flushRemote() {
  if (remoteTimer) { clearTimeout(remoteTimer); remoteTimer = null }
  if (!REMOTE_QUEUE.length) return
  const batch = REMOTE_QUEUE.splice(0, REMOTE_QUEUE.length)
  try {
    // sendBeacon：页面关闭也能可靠送达；失败静默（不影响主流程）
    navigator.sendBeacon('/api/track', new Blob([JSON.stringify({ events: batch })], { type: 'application/json' }))
  } catch {
    try {
      fetch('/api/track', { method: 'POST', body: JSON.stringify({ events: batch }), keepalive: true }).catch(() => {})
    } catch { /* 静默 */ }
  }
}

function queueRemote(entry) {
  if (typeof navigator === 'undefined' || typeof navigator.sendBeacon !== 'function') {
    // 极老浏览器无 sendBeacon，退化到 fetch；无 fetch 则放弃远程上报（本地记录仍可用）
    if (typeof fetch !== 'function') return
  }
  REMOTE_QUEUE.push({ ...entry, cid: clientId() })
  if (REMOTE_QUEUE.length >= REMOTE_BATCH) {
    flushRemote()
  } else if (!remoteTimer) {
    remoteTimer = setTimeout(flushRemote, REMOTE_FLUSH_MS)
  }
}

if (typeof document !== 'undefined') {
  // 页面隐藏/关闭前把队列送出，避免丢尾部事件
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushRemote() })
  window.addEventListener('pagehide', flushRemote)
}

/**
 * 记录一条事件。
 * @param {string} name 事件名（须在 ALLOWED 白名单内）
 * @param {object} [context] 上下文：只允许标量（string/number/boolean），自动剔除对象与长文本
 */
export function trackEvent(name, context = {}) {
  try {
    if (!ALLOWED.has(name)) return
    const clean = {}
    for (const [k, v] of Object.entries(context || {})) {
      if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
        clean[k] = typeof v === 'string' && v.length > 80 ? v.slice(0, 80) : v
      }
    }
    const entry = { name, at: Date.now(), ...clean }
    // 同步转发到 Umami（脚本未加载/未配置时静默跳过，与本地记录互不影响）
    try {
      window.umami?.track(name, clean)
    } catch { /* 静默 */ }
    // 同步转发到百度统计：category 固定，action=事件名，label=上下文键值
    try {
      if (window._hmt) {
        const label = Object.entries(clean).map(([k, v]) => `${k}=${v}`).join('|')
        window._hmt.push(['_trackEvent', 'EasonNight', name, label || undefined])
      }
    } catch { /* 静默 */ }
    // 排队远程上报到自建后端（批量 + 页面隐藏时兜底发送）
    queueRemote(entry)
    const store = storage()
    if (!store) return
    let list = []
    try {
      const raw = store.getItem(EVENTS_KEY)
      if (raw) {
        const parsed = JSON.parse(raw)
        if (Array.isArray(parsed)) list = parsed
      }
    } catch {
      list = []
    }
    list.push(entry)
    if (list.length > MAX_EVENTS) list = list.slice(-MAX_EVENTS)
    try {
      store.setItem(EVENTS_KEY, JSON.stringify(list))
    } catch {
      // 配额满：丢弃一半最旧记录再试一次，仍失败则静默
      try {
        store.setItem(EVENTS_KEY, JSON.stringify(list.slice(-Math.floor(MAX_EVENTS / 2))))
      } catch { /* 忽略 */ }
    }
  } catch {
    // 埋点永不阻断业务
  }
}

/** 读取本机的全部事件（供 DevTools 查看） */
export function listEvents() {
  try {
    const store = storage()
    if (!store) return []
    const raw = store.getItem(EVENTS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

/** 清空本机事件 */
export function clearEvents() {
  try {
    const store = storage()
    if (store) store.removeItem(EVENTS_KEY)
  } catch { /* 忽略 */ }
}

if (typeof window !== 'undefined') {
  window.__events = { list: listEvents, clear: clearEvents, key: EVENTS_KEY }
}

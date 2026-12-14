/**
 * Merry Christmas 陈奕迅之夜 —— 零依赖生产服务器（Node.js 20）
 *
 * 职责：
 * 1. 托管同目录下的静态站点（index.html + assets/）
 * 2. POST /api/track  —— 前端埋点批量上报，追加写入 JSONL 数据库
 * 3. GET  /api/stats  —— 聚合统计（PICK 次数、聚焦专辑、PV 估算等）
 * 4. GET  /api/export —— 原始事件备份下载
 *
 * 数据库：JSONL 追加文件，位于 ${TMPDIR:-/tmp}/eason-events/events.jsonl
 * 注意：平台约定运行时文件系统非持久（重启/重新部署/实例替换后清空），
 *       需要长期留存请定期下载 /api/export。
 */
import http from 'node:http'
import {
  createReadStream, existsSync, statSync, mkdirSync, appendFileSync,
  readFileSync, writeFileSync,
} from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PORT = Number(process.env.PORT) || 8000
const HOST = '0.0.0.0'
// 静态站点在构建产物 dist/（vite build 输出），server.mjs 位于 server/ 子目录
const STATIC_ROOT = path.resolve(__dirname, '../dist')

// 数据目录：平台约定写到临时目录，显式创建父目录
const TMP_ROOT = process.env.TMPDIR || process.env.TEMP || '/tmp'
const DATA_DIR = path.join(TMP_ROOT, 'eason-events')
const DATA_FILE = path.join(DATA_DIR, 'events.jsonl')
mkdirSync(DATA_DIR, { recursive: true })

// ---------- Supabase（持久数据库，可选） ----------
// 配置来源：server/runtime-config.json（优先）或环境变量 SUPABASE_URL / SUPABASE_ANON_KEY
// - 写入：本地 JSONL 缓冲 + Supabase REST 异步落库（主库）
// - 读取：优先从 Supabase 聚合，失败时降级读本地 JSONL
function loadRuntimeConfig() {
  try {
    const cfgFile = path.join(__dirname, 'runtime-config.json')
    if (existsSync(cfgFile)) return JSON.parse(readFileSync(cfgFile, 'utf8'))
  } catch { /* 配置文件损坏则退回环境变量 */ }
  return {}
}
const _cfg = loadRuntimeConfig()
const SUPABASE_URL = (_cfg.supabaseUrl || process.env.SUPABASE_URL || '').replace(/\/+$/, '')
const SUPABASE_ANON_KEY = _cfg.supabaseKey || process.env.SUPABASE_ANON_KEY || ''
const SUPABASE_ON = SUPABASE_URL && SUPABASE_ANON_KEY
// publishable key（sb_publishable_*）只放 apikey 头；legacy anon key 需要再加 Bearer
const SB_HEADERS = SUPABASE_ANON_KEY.startsWith('sb_publishable_')
  ? { apikey: SUPABASE_ANON_KEY }
  : { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` }
// Supabase REST 服务端单页上限 1000 行，分页大小必须小于它，否则只会拉到第一页
const SB_PAGE = 500
const SB_MAX_ROWS = 100000

async function sbInsert(rows) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/events`, {
    method: 'POST',
    headers: { ...SB_HEADERS, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify(rows),
  })
  if (!res.ok) throw new Error(`supabase insert ${res.status}: ${(await res.text()).slice(0, 120)}`)
}

async function sbFetchAll() {
  const rows = []
  for (let offset = 0; offset < SB_MAX_ROWS; offset += SB_PAGE) {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/events?select=name,at,cid,ctx&order=id.asc&limit=${SB_PAGE}&offset=${offset}`,
      { headers: SB_HEADERS },
    )
    if (!res.ok) throw new Error(`supabase select ${res.status}`)
    const page = await res.json()
    rows.push(...page)
    if (page.length < SB_PAGE) break
  }
  return rows.map((r) => {
    const e = { name: r.name, at: Number(r.at) || 0 }
    if (r.cid) e.cid = r.cid
    if (r.ctx && typeof r.ctx === 'object') Object.assign(e, r.ctx)
    return e
  })
}

/** 事件落库：JSONL 同步缓冲 + Supabase 异步主库（不阻塞响应） */
function persistEvents(list) {
  const lines = list.map((e) => JSON.stringify(e)).join('\n') + '\n'
  appendFileSync(DATA_FILE, lines, 'utf8')
  if (SUPABASE_ON) {
    const rows = list.map((e) => {
      const { name, at, cid, ...ctx } = e
      const row = { name, at, cid: cid || null, ctx: Object.keys(ctx).length ? ctx : null }
      return row
    })
    sbInsert(rows).catch((err) => console.error('supabase write failed:', err.message))
  }
}

// 事件持久化统一入口（兼容旧调用名）
const appendEvents = persistEvents

// 与前端 eventTracking.js 白名单保持一致
const ALLOWED = new Set([
  'home_cta', 'album_focus', 'pick_open', 'session_pick',
  'poster_generate', 'share_link', 'webgl_context_lost',
])

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webm': 'video/webm',
  '.mp4': 'video/mp4',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
}

/** 清洗单条事件：白名单 + 标量上下文（≤6 键，字符串 ≤80 字符） */
function sanitizeEvent(raw) {
  if (!raw || typeof raw !== 'object') return null
  if (!ALLOWED.has(raw.name)) return null
  const at = Number.isFinite(raw.at) ? Math.min(Math.max(raw.at, 0), Date.now() + 86400000) : Date.now()
  const clean = { name: raw.name, at }
  let keys = 0
  for (const [k, v] of Object.entries(raw)) {
    if (k === 'name' || k === 'at' || keys >= 6) continue
    if (typeof v === 'string') { clean[k] = v.slice(0, 80); keys++ }
    else if (typeof v === 'number' && Number.isFinite(v)) { clean[k] = v; keys++ }
    else if (typeof v === 'boolean') { clean[k] = v; keys++ }
  }
  if (typeof raw.cid === 'string' && raw.cid) clean.cid = raw.cid.slice(0, 64)
  return clean
}

function readEvents() {
  try {
    if (!existsSync(DATA_FILE)) return []
    const raw = readFileSync(DATA_FILE, 'utf8')
    const out = []
    for (const line of raw.split('\n')) {
      if (!line.trim()) continue
      try { out.push(JSON.parse(line)) } catch { /* 跳过损坏行 */ }
    }
    return out
  } catch {
    return []
  }
}

/** 聚合统计：Supabase 主库优先，失败降级本地 JSONL */
async function buildStats() {
  let events = []
  if (SUPABASE_ON) {
    try {
      events = await sbFetchAll()
    } catch (err) {
      console.error('supabase read failed, fallback to local:', err.message)
      events = readEvents()
    }
  } else {
    events = readEvents()
  }
  const byName = {}
  const picks = {}
  const focus = {}
  const cids = new Set()
  let firstAt = null, lastAt = null
  for (const e of events) {
    byName[e.name] = (byName[e.name] || 0) + 1
    if (e.cid) cids.add(e.cid)
    if (e.name === 'session_pick' && e.sessionId) picks[e.sessionId] = (picks[e.sessionId] || 0) + 1
    if (e.name === 'album_focus') focus[e.index ?? '?'] = (focus[e.index ?? '?'] || 0) + 1
    if (firstAt === null || e.at < firstAt) firstAt = e.at
    if (lastAt === null || e.at > lastAt) lastAt = e.at
  }
  return {
    totalEvents: events.length,
    uniqueClients: cids.size,
    byName,
    picksBySession: picks,
    focusByAlbum: focus,
    firstAt, lastAt,
    generatedAt: Date.now(),
  }
}

function sendJSON(res, code, obj) {
  const body = JSON.stringify(obj)
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  })
  res.end(body)
}

/** 静态文件服务（带路径穿越防护 + index.html 兜底） */
function serveStatic(req, res, urlPath) {
  let rel = decodeURIComponent(urlPath.split('?')[0])
  if (rel === '/') rel = '/index.html'
  const filePath = path.join(STATIC_ROOT, rel)
  if (!filePath.startsWith(STATIC_ROOT)) { // 防路径穿越
    res.writeHead(403); res.end('Forbidden'); return
  }
  let target = filePath
  if (!existsSync(target) || statSync(target).isDirectory()) {
    // SPA 兜底：未命中文件时回 index.html（本站为单页应用）
    target = path.join(STATIC_ROOT, 'index.html')
    if (!existsSync(target)) { res.writeHead(404); res.end('Not Found'); return }
  }
  const ext = path.extname(target).toLowerCase()
  const stat = statSync(target)
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Content-Length': stat.size,
    'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=86400',
  })
  if (req.method === 'HEAD') { res.end(); return }
  createReadStream(target).pipe(res)
}

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/')

  // ---- 埋点上报 ----
  if (req.method === 'POST' && urlPath === '/api/track') {
    const chunks = []
    let size = 0
    let aborted = false
    req.on('data', (c) => {
      size += c.length
      if (size > 32768) { aborted = true; res.writeHead(413); res.end('{"ok":false,"error":"payload too large"}'); req.destroy() }
      else chunks.push(c)
    })
    req.on('end', () => {
      if (aborted) return
      try {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
        const rawList = Array.isArray(body.events) ? body.events.slice(0, 50) : []
        const cleanList = rawList.map(sanitizeEvent).filter(Boolean)
        if (cleanList.length) appendEvents(cleanList)
        sendJSON(res, 200, { ok: true, accepted: cleanList.length })
      } catch {
        sendJSON(res, 400, { ok: false, error: 'invalid json' })
      }
    })
    req.on('error', () => { try { res.destroy() } catch { /* 忽略 */ } })
    return
  }

  // ---- 聚合统计 ----
  if (req.method === 'GET' && urlPath === '/api/stats') {
    buildStats().then((stats) => sendJSON(res, 200, { ok: true, stats }))
      .catch((err) => sendJSON(res, 500, { ok: false, error: err.message }))
    return
  }

  // ---- 原始数据备份 ----
  if (req.method === 'GET' && urlPath === '/api/export') {
    res.writeHead(200, {
      'Content-Type': 'text/plain; charset=utf-8',
      'Content-Disposition': 'attachment; filename="eason-events.jsonl"',
      'Cache-Control': 'no-store',
    })
    if (existsSync(DATA_FILE)) res.write(readFileSync(DATA_FILE, 'utf8'))
    res.end()
    return
  }

  // ---- 健康检查 ----
  if (req.method === 'GET' && urlPath === '/api/health') {
    sendJSON(res, 200, { ok: true, uptime: process.uptime() })
    return
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405); res.end('Method Not Allowed'); return
  }
  serveStatic(req, res, urlPath)
})

server.listen(PORT, HOST, () => {
  console.log(`server listening on http://${HOST}:${PORT}, data dir: ${DATA_DIR}`)
})
server.on('error', (err) => {
  console.error('server error:', err.message)
  process.exit(1)
})

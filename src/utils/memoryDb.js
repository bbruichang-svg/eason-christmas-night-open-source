/**
 * 记忆星星本地存储：零依赖手写 IndexedDB 封装 + localStorage 降级。
 * - 库 xmas-memories / store stars（keyPath id）/ 索引 by_createdAt
 * - 打开带 2s 超时（防 Safari 无痕等场景挂起），失败 / 被阻塞一律降级 LS
 * - 降级决定一次性缓存（backend 固化），两后端 API 语义一致；无存量数据不做迁移
 * - LS 后端：单 key JSON 数组（xmas.memories），写入 QuotaExceeded 直接向上抛
 */
const DB_NAME = 'xmas-memories'
const DB_VERSION = 1
const STORE = 'stars'
const LS_KEY = 'xmas.memories'
const OPEN_TIMEOUT_MS = 2000

let db = null
let backend = null // 'idb' | 'ls'（init 后固化）
let initPromise = null

function openDb() {
  return new Promise((resolve, reject) => {
    let req
    try {
      req = indexedDB.open(DB_NAME, DB_VERSION)
    } catch (e) {
      reject(e)
      return
    }
    req.onupgradeneeded = () => {
      const d = req.result
      if (!d.objectStoreNames.contains(STORE)) {
        const os = d.createObjectStore(STORE, { keyPath: 'id' })
        os.createIndex('by_createdAt', 'createdAt')
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error || new Error('indexedDB open failed'))
    req.onblocked = () => reject(new Error('indexedDB blocked'))
  })
}

function init() {
  if (typeof window === 'undefined' || !window.indexedDB) return Promise.resolve('ls')
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve('ls'), OPEN_TIMEOUT_MS)
    openDb()
      .then((d) => {
        clearTimeout(timer)
        db = d
        // store 意外缺失（升级中断等）也降级，避免后续事务抛错
        resolve(d.objectStoreNames.contains(STORE) ? 'idb' : 'ls')
      })
      .catch(() => {
        clearTimeout(timer)
        resolve('ls')
      })
  })
}

function ensureBackend() {
  if (!initPromise) {
    initPromise = init().then((b) => {
      backend = b
      return b
    })
  }
  return initPromise
}

// ---------- IndexedDB 后端 ----------
function idbRun(mode, run) {
  return new Promise((resolve, reject) => {
    let req
    try {
      req = run(db.transaction(STORE, mode).objectStore(STORE))
    } catch (e) {
      reject(e)
      return
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error || new Error('indexedDB request failed'))
  })
}

// ---------- localStorage 后端 ----------
function lsRead() {
  try {
    const arr = JSON.parse(localStorage.getItem(LS_KEY) || '[]')
    return Array.isArray(arr) ? arr : []
  } catch {
    return []
  }
}
function lsWrite(arr) {
  localStorage.setItem(LS_KEY, JSON.stringify(arr)) // QuotaExceededError 直接向上抛
}

// ---------- 公开 API（两后端语义一致） ----------

/** 新增或覆盖一条记录 */
export async function putMemoryStar(record) {
  const b = await ensureBackend()
  if (b === 'idb') return idbRun('readwrite', (s) => s.put(record))
  const arr = lsRead().filter((r) => r.id !== record.id)
  arr.push(record)
  lsWrite(arr)
}

/** 按 id 取单条，不存在返回 null */
export async function getMemoryStar(id) {
  const b = await ensureBackend()
  if (b === 'idb') {
    const r = await idbRun('readonly', (s) => s.get(id))
    return r || null
  }
  return lsRead().find((r) => r.id === id) || null
}

/** 全量列表，按 createdAt 降序（新在前） */
export async function listMemoryStars() {
  const b = await ensureBackend()
  const arr = b === 'idb' ? (await idbRun('readonly', (s) => s.getAll())) || [] : lsRead()
  return arr.slice().sort((a, z) => (z.createdAt || 0) - (a.createdAt || 0))
}

/** 按 id 删除 */
export async function deleteMemoryStar(id) {
  const b = await ensureBackend()
  if (b === 'idb') return idbRun('readwrite', (s) => s.delete(id))
  lsWrite(lsRead().filter((r) => r.id !== id))
}

/** 导出全部（备份 / Sprint 5 迁移用） */
export async function exportAllMemoryStars() {
  return listMemoryStars()
}

/** 批量导入（逐条 put 覆盖） */
export async function importAllMemoryStars(records) {
  for (const r of records || []) await putMemoryStar(r)
}

/** 当前存储后端：'idb' | 'ls' | null（未初始化），供诊断 */
export function memoryBackend() {
  return backend
}

// 诊断钩子：自动化测试读取降级状态
if (typeof window !== 'undefined') {
  window.__memoryBackend = () => backend
}

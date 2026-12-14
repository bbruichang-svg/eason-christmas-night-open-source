/** 端到端：页面真实埋点 → /api/track（vite 代理 → 本地后端 8800）→ /api/stats 聚合 */
import puppeteer from 'puppeteer-core'

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const DEV = 'http://127.0.0.1:5173/'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let pass = 0, fail = 0
const log = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${n}${d ? ' :: ' + d : ''}`); ok ? pass++ : fail++ }

const browser = await puppeteer.launch({
  executablePath: CHROME, headless: 'new', userDataDir: 'D:/AI/cbo-backend-test',
  args: ['--no-sandbox', '--use-gl=angle', '--enable-unsafe-swiftshader', '--mute-audio'],
})
const page = await browser.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
await page.setViewport({ width: 1440, height: 900 })
await page.goto(DEV, { waitUntil: 'domcontentloaded', timeout: 120000 })
await page.waitForFunction(() => window.__store && window.__scene, { timeout: 120000 })
await page.evaluate(() => localStorage.clear())
await page.reload({ waitUntil: 'domcontentloaded', timeout: 120000 })
await page.waitForFunction(() => window.__store && window.__scene, { timeout: 120000 })
await sleep(2000)

// E1: 健康检查经 vite 代理可达
const health = await page.evaluate(() => fetch('/api/health').then((r) => r.json()))
log('E1 /api/health 经代理可达', health?.ok === true, JSON.stringify(health))

// E2: 真实交互产生事件（首页 CTA → 绽放 → 聚焦专辑 0/1 → PICK）
await page.evaluate(() => document.querySelector('[data-testid="home-explore-entry"]')?.click() || window.__store.getState().triggerBloom())
await page.waitForFunction(() => window.__store.getState().phase === 'nebula', { timeout: 60000, polling: 300 })
await page.evaluate(() => window.__store.getState().setFocusIndex(0))
await sleep(1000)
await page.evaluate(() => window.__store.getState().setFocusIndex(1))
await sleep(1000)
await page.evaluate(() => window.__store.getState().setFocusIndex(-1))
await page.evaluate(() => window.__pickStore.getState().setPick('rs-20261212'))
await page.evaluate(() => window.__pickStore.getState().openPanel())
await sleep(500)
// 强制触发 visibilitychange 兜底发送（headless 不一定会触发 pagehide）
await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
// 直接补一刀兜底：等待 8s 兜底定时器
await sleep(9000)

// E3: 后端已收到事件
const stats = await page.evaluate(() => fetch('/api/stats').then((r) => r.json()))
const s = stats?.stats || {}
const names = s.byName || {}
log('E2 后端收到事件', (s.totalEvents || 0) >= 4, `total=${s.totalEvents} byName=${JSON.stringify(names)}`)
log('E3 album_focus 计数正确', (names.album_focus || 0) >= 2, `focusByAlbum=${JSON.stringify(s.focusByAlbum)}`)
log('E4 session_pick 归属正确', (s.picksBySession?.['rs-20261212'] || 0) >= 1, JSON.stringify(s.picksBySession))
log('E5 匿名客户端 ID 生效', (s.uniqueClients || 0) >= 1, `clients=${s.uniqueClients}`)
log('E6 无控制台错误', errors.length === 0, errors.join('|').slice(0, 200))

await browser.close().catch(() => {})
console.log(`\n==== ${pass} PASS / ${fail} FAIL ====`)
process.exit(fail ? 1 : 0)

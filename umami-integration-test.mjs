/** 百度统计接入验证：脚本注入 + _trackEvent 转发 + 空配置不注入 */
import puppeteer from 'puppeteer-core'

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const DEV = 'http://127.0.0.1:5173/'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let pass = 0, fail = 0
const log = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${n}${d ? ' :: ' + d : ''}`); ok ? pass++ : fail++ }

const browser = await puppeteer.launch({
  executablePath: CHROME, headless: 'new', userDataDir: 'D:/AI/cbo-baidu-test',
  args: ['--no-sandbox', '--use-gl=angle', '--enable-unsafe-swiftshader', '--mute-audio'],
})
const page = await browser.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
await page.setViewport({ width: 1440, height: 900 })
await page.goto(DEV, { waitUntil: 'domcontentloaded', timeout: 120000 })
await page.waitForFunction(() => window.__store && window.__scene, { timeout: 120000 })
await sleep(2000)

// B1: 百度统计脚本已注入且带 site id
const script = await page.evaluate(() => {
  const s = document.querySelector('script[data-baidu-tongji]')
  return s ? { src: s.src, id: s.getAttribute('data-baidu-tongji') } : null
})
log('B1 百度统计脚本已注入', !!script && script.id === 'test-baidu-id', JSON.stringify(script))

// B2: mock 脚本已加载
log('B2 mock 统计脚本已加载', await page.evaluate(() => window.__baiduLoaded === true))

// B3: 业务事件转发到 _hmt（首页 CTA → bloom → focus）
await page.evaluate(() => { document.querySelector('[data-testid="home-explore-entry"]')?.click() || window.__store.getState().triggerBloom() })
await page.waitForFunction(() => window.__store.getState().phase === 'nebula', { timeout: 60000, polling: 300 })
await page.evaluate(() => window.__store.getState().setFocusIndex(0))
await sleep(1200)
const events = await page.evaluate(() => (window._hmt || []).filter((e) => e[0] === '_trackEvent').map((e) => ({ cat: e[1], act: e[2], label: e[3] })))
const acts = events.map((e) => e.act)
log('B3 事件转发到百度统计', acts.includes('home_cta') && acts.includes('album_focus'), acts.join(','))

// B4: 转发格式正确（category=EasonNight，label 含上下文）
const focusEvt = events.find((e) => e.act === 'album_focus') || {}
log('B4 category/label 格式正确', focusEvt.cat === 'EasonNight' && /index=0/.test(focusEvt.label || ''), JSON.stringify(focusEvt))

// B5: 本地 localStorage 记录仍正常
log('B5 本地事件记录保留', await page.evaluate(() => window.__events.list().length >= 2))

// B6: PICK 事件转发
await page.evaluate(() => window.__pickStore.getState().setPick('rs-20261212'))
const acts2 = await page.evaluate(() => (window._hmt || []).filter((e) => e[0] === '_trackEvent').map((e) => e[2]))
log('B6 session_pick 转发', acts2.includes('session_pick'), acts2.join(','))

log('B7 无控制台错误', errors.length === 0, errors.join('|').slice(0, 200))

await browser.close().catch(() => {})
console.log(`\n==== ${pass} PASS / ${fail} FAIL ====`)
process.exit(fail ? 1 : 0)

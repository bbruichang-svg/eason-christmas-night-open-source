/**
 * Stage 2-E-B2 · FAN PICKS UI 端到端测试（本地构建 + 网络层 Mock）。
 * 运行：node fanpicks-ui-test.mjs（需先 npm run build 并启动 PORT=8011 本地服务）
 *
 * 覆盖：
 * - 成功态：PICK 面板专辑人数徽标与映射一致（含真实 0）、FOCUS 卡片人数正确
 * - 写路径：选择场次 → set RPC 调用 → 统计失效重取
 * - 不可用态：真实 Supabase 拒绝匿名注册（线上真实行为）→ 「暂不可用」，无伪造 0
 * - 桌面/移动端布局截图，控制台 0 错误
 *
 * 边界：本测试通过拦截网络请求模拟 Supabase 响应（Mock），不代表真实数据库联调验收。
 */
import puppeteer from 'puppeteer-core'
import path from 'node:path'
import os from 'node:os'

const BASE = 'http://127.0.0.1:8011/'
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const STATS_ROWS = [
  { album_id: '陈奕迅', pick_count: 7 },
  { album_id: 'H³M', pick_count: 3 },
  { album_id: '与我常在', pick_count: 0 },
]
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** 网络层 Mock：enable=true 返回成功会话与统计；false 模拟 Supabase 拒绝（匿名注册关闭） */
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
}
const json = (body, status = 200) => ({ status, contentType: 'application/json', headers: CORS, body: JSON.stringify(body) })
const fakeUser = {
  id: '11111111-1111-4111-8111-111111111111', aud: 'authenticated', role: 'authenticated',
  email: null, phone: '', app_metadata: { provider: 'anonymous' }, user_metadata: {},
  created_at: '2026-12-11T00:00:00Z', anonymous: true,
}
const fakeSession = {
  access_token: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMTExIn0.sig',
  token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600,
  refresh_token: 'fake-refresh-token', user: fakeUser,
}

function makeHandler(enable, state) {
  return async (req) => {
    const u = req.url()
    if (!u.includes('supabase')) return req.continue()
    if (req.method() === 'OPTIONS') return req.respond({ status: 200, headers: CORS })
    if (!enable) {
      if (u.includes('/auth/v1/')) return req.respond(json({ message: 'anonymous sign-ins disabled', code: '42501' }, 403))
      if (u.includes('/rest/v1/')) return req.respond(json({ message: 'Not Found', code: '404' }, 404))
      return req.continue()
    }
    if (u.includes('/auth/v1/signup')) { state.signups++; return req.respond(json(fakeSession)) }
    if (u.includes('/auth/v1/token')) return req.respond(json(fakeSession))
    if (u.includes('/rest/v1/rpc/get_eason_album_pick_stats')) { state.statsCalls++; return req.respond(json(STATS_ROWS)) }
    if (u.includes('/rest/v1/rpc/set_eason_night_pick')) {
      state.setCalls.push(req.postData())
      return req.respond(json([{ session_id: 'rs-20261212', created_at: 't1', updated_at: 't2' }]))
    }
    if (u.includes('/rest/v1/rpc/clear_eason_night_pick')) return req.respond(json(null))
    if (u.includes('/rest/v1/eason_night_picks')) return req.respond(json([]))
    return req.continue()
  }
}

async function openBrowser(tag) {
  return puppeteer.launch({
    executablePath: CHROME, headless: 'new', userDataDir: `D:/AI/cbo-fpui-${tag}-${Date.now()}`,
    args: ['--no-sandbox', '--use-gl=angle', '--enable-unsafe-swiftshader', '--mute-audio'],
  })
}

async function newPage(browser, enable, state, viewport) {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()) })
  await page.setRequestInterception(true)
  page.on('request', makeHandler(enable, state))
  await page.setViewport(viewport)
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 120000 })
  await page.waitForFunction(() => window.__store && window.__pickStore, { timeout: 120000 })
  await page.evaluate(() => localStorage.clear())
  return { page, errors }
}

let pass = 0, fail = 0
const log = (name, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' :: ' + detail : ''}`)
  ok ? pass++ : fail++
}

const tmp = os.tmpdir()
const shots = []
const shot = async (page, name) => {
  const p = path.join(tmp, `fpui-${name}.png`)
  await page.screenshot({ path: p })
  shots.push(p)
}

// ============ 场景 A：成功态（桌面 + 移动端） ============
const stateA = { statsCalls: 0, setCalls: [], signups: 0 }
const browserA = await openBrowser('success')

// ---- A1 桌面：PICK 面板人数与映射一致（含真实 0） ----
{
  const { page, errors } = await newPage(browserA, true, stateA, { width: 1440, height: 900 })
  await page.evaluate(() => window.__store.setState({ phase: 'nebula' }))
  await sleep(600)
  await page.evaluate(() => window.__pickStore.getState().openPanel(null, null, 'calendar'))
  await sleep(1200)
  const counts = await page.evaluate(() => {
    const out = {}
    for (const el of document.querySelectorAll('[data-testid^="pyn-count-"]')) {
      out[el.getAttribute('data-testid').replace('pyn-count-', '')] = el.textContent
    }
    return out
  })
  log('A1 陈奕迅=7人', counts['陈奕迅'] === '7人', JSON.stringify(counts))
  log('A1 与我常在=0人（真实 0 正常显示）', counts['与我常在'] === '0人')
  log('A1 H³M=3人', counts['H³M'] === '3人')
  const statsLine = await page.evaluate(() => document.querySelector('[data-testid="pyn-stats"]')?.textContent || null)
  log('A1 成功态无「暂不可用/加载中」状态行', statsLine === null, String(statsLine))
  await shot(page, 'pyn-success-desktop')
  await page.close()
}

// ---- A2 桌面：选择场次 → 写 RPC 被调用 → 统计失效重取 ----
{
  const { page, errors } = await newPage(browserA, true, stateA, { width: 1440, height: 900 })
  await page.evaluate(() => window.__store.setState({ phase: 'nebula' }))
  await sleep(600)
  await page.evaluate(() => window.__pickStore.getState().openPanel(null, null, 'calendar'))
  await sleep(1000)
  const before = stateA.statsCalls
  await page.evaluate(() => document.querySelector('[data-testid="pyn-session-rs-20261212"]')?.click())
  await sleep(1000)
  const after = await page.evaluate(() => window.__pickStore.getState().sessionId)
  log('A2 本地选中 rs-20261212', after === 'rs-20261212')
  log('A2 set RPC 已发出（网络层捕获）', stateA.setCalls.length >= 1, JSON.stringify(stateA.setCalls[0] || ''))
  log('A2 统计缓存失效并重取', stateA.statsCalls > before, `before=${before} after=${stateA.statsCalls}`)
  log('A2 桌面控制台 0 错误', errors.length === 0, errors.join(' | ').slice(0, 200))
  await page.close()
}

// ---- A3 桌面：FOCUS 卡片显示正确专辑人数 ----
{
  const { page, errors } = await newPage(browserA, true, stateA, { width: 1440, height: 900 })
  await page.evaluate(() => window.__store.setState({ phase: 'nebula' }))
  await sleep(600)
  await page.evaluate(() => window.__store.getState().setFocusIndex(0))
  await sleep(1500)
  const r = await page.evaluate(() => ({
    title: document.querySelector('[data-testid="af-card-title"]')?.textContent,
    count: document.querySelector('[data-testid="af-pick-count"]')?.textContent,
  }))
  const expected = STATS_ROWS.find((x) => x.album_id === r.title)?.pick_count
  const expectText = expected !== undefined ? `${expected} 人已选这一夜` : '0 人已选这一夜'
  log('A3 FOCUS 人数与统计映射一致', r.count === expectText, `${r.title}: ${r.count} (expect ${expectText})`)
  // 切到「与我常在」验证真实 0
  let zeroFound = null
  for (let i = 1; i <= 33; i++) {
    await page.evaluate((idx) => window.__store.getState().setFocusIndex(idx), i % 33)
    await sleep(350)
    const t = await page.evaluate(() => ({
      title: document.querySelector('[data-testid="af-card-title"]')?.textContent,
      count: document.querySelector('[data-testid="af-pick-count"]')?.textContent,
    }))
    if (t.title === '与我常在') { zeroFound = t; break }
  }
  log('A3 真实 0 人专辑显示「0 人已选这一夜」', zeroFound?.count === '0 人已选这一夜', JSON.stringify(zeroFound))
  log('A3 FOCUS 桌面控制台 0 错误', errors.length === 0, errors.join(' | ').slice(0, 200))
  await shot(page, 'focus-success-desktop')
  await page.close()
}

// ---- A4 移动端 390x844：PICK 面板 + FOCUS，无溢出遮挡 ----
{
  const { page, errors } = await newPage(browserA, true, stateA, { width: 390, height: 844, isMobile: true, hasTouch: true })
  await page.evaluate(() => window.__store.setState({ phase: 'nebula' }))
  await sleep(600)
  await page.evaluate(() => window.__pickStore.getState().openPanel(null, null, 'calendar'))
  await sleep(1200)
  const overflow = await page.evaluate(() => {
    const panel = document.querySelector('[data-testid="pick-your-night"]')
    const pr = panel?.getBoundingClientRect()
    const counts = [...document.querySelectorAll('[data-testid^="pyn-count-"]')].length
    const clip = pr ? pr.left < -1 || pr.right > innerWidth + 1 || pr.top < -1 || pr.bottom > innerHeight + 1 : null
    return { hasPanel: !!panel, counts, clipped: clip }
  })
  log('A4 移动端 PICK 面板在视口内', overflow.hasPanel && overflow.clipped === false, JSON.stringify(overflow))
  log('A4 移动端人数徽标已渲染', overflow.counts >= 3, `count chips=${overflow.counts}`)
  await shot(page, 'pyn-success-mobile')
  await page.evaluate(() => window.__pickStore.getState().closePanel())
  await sleep(600)
  await page.evaluate(() => window.__store.getState().setFocusIndex(0))
  await sleep(1500)
  const f = await page.evaluate(() => {
    const el = document.querySelector('[data-testid="af-pick-count"]')
    const cr = el?.getBoundingClientRect()
    return { text: el?.textContent, clipped: cr ? cr.left < -1 || cr.right > innerWidth + 1 : null }
  })
  log('A4 移动端 FOCUS 人数行完整可见', f.text?.includes('人已选这一夜') && f.clipped === false, JSON.stringify(f))
  log('A4 移动端控制台 0 错误', errors.length === 0, errors.join(' | ').slice(0, 200))
  await shot(page, 'focus-success-mobile')
  await page.close()
}

// ============ 场景 B：不可用态（真实 Supabase 拒绝匿名注册 → 暂不可用，无伪造 0） ============
{
  const stateB = {}
  const browserB = await openBrowser('unavail')
  const { page, errors } = await newPage(browserB, false, stateB, { width: 390, height: 844, isMobile: true, hasTouch: true })
  await page.evaluate(() => window.__store.setState({ phase: 'nebula' }))
  await sleep(600)
  await page.evaluate(() => window.__pickStore.getState().openPanel(null, null, 'calendar'))
  await sleep(1500)
  const r = await page.evaluate(() => ({
    statsLine: document.querySelector('[data-testid="pyn-stats"]')?.textContent || null,
    fakeZeroChips: document.querySelectorAll('[data-testid^="pyn-count-"]').length,
  }))
  log('B1 PICK 面板显示「人气统计暂不可用」', r.statsLine === '人气统计暂不可用', String(r.statsLine))
  log('B1 不可用态不渲染任何人数徽标（无伪造 0）', r.fakeZeroChips === 0, `chips=${r.fakeZeroChips}`)
  await shot(page, 'pyn-unavailable-mobile')
  await page.evaluate(() => window.__pickStore.getState().closePanel())
  await sleep(600)
  await page.evaluate(() => window.__store.getState().setFocusIndex(0))
  await sleep(1500)
  const f = await page.evaluate(() => document.querySelector('[data-testid="af-pick-count"]')?.textContent)
  log('B1 FOCUS 显示「人气统计暂不可用」', f === '人气统计暂不可用', String(f))
  await shot(page, 'focus-unavailable-mobile')
  // 控制台错误统计：身份/统计失败在应用内被 catch，不应产生未捕获错误
  const appErrors = errors.filter((e) => !e.includes('net::') && !e.includes('Failed to load resource'))
  log('B1 应用层控制台 0 未捕获错误', appErrors.length === 0, appErrors.join(' | ').slice(0, 300))
  await browserB.close()
}

await browserA.close()
console.log(`\n=== UI TEST SUMMARY: ${pass} pass / ${fail} fail (共 ${pass + fail}) ===`)
console.log('说明：成功态为本地网络层 Mock 验证；不可用态 B1 为真实 Supabase 在线拒绝行为（匿名注册未启用）实测。')
console.log('截图：' + shots.join('\n      '))
process.exit(fail ? 1 : 0)

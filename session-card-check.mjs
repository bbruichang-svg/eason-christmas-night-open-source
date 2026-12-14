/** FOCUS 场次卡片简化：桌面 + 移动端截图与点击链路检查 */
import fs from 'node:fs'
import puppeteer from 'puppeteer-core'

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const OUT = 'D:/AI/圣诞树/album-order-shots'
const DEV = 'http://127.0.0.1:5173/'
fs.mkdirSync(OUT, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let pass = 0, fail = 0
const log = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${n}${d ? ' :: ' + d : ''}`); ok ? pass++ : fail++ }

async function run(w, h, mobile, tag) {
  const browser = await puppeteer.launch({
    executablePath: CHROME, headless: 'new', userDataDir: `D:/AI/cbo-scard-${tag}`,
    args: ['--no-sandbox', '--use-gl=angle', '--enable-unsafe-swiftshader', '--mute-audio'],
  })
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  await page.setViewport({ width: w, height: h, isMobile: mobile, hasTouch: mobile })
  await page.goto(DEV, { waitUntil: 'domcontentloaded', timeout: 120000 })
  await page.waitForFunction(() => window.__store && window.__scene && window.__cam, { timeout: 120000 })
  await page.evaluate(() => localStorage.clear())
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 120000 })
  await page.waitForFunction(() => window.__store && window.__scene && window.__cam, { timeout: 120000 })
  await sleep(2600)
  await page.evaluate(() => window.__store.getState().triggerBloom())
  await sleep(3600)
  await page.waitForFunction(() => {
    let n = 0
    window.__scene.traverse((o) => {
      if (o.isMesh && o.geometry?.type === 'PlaneGeometry' && o.material?.type === 'MeshStandardMaterial' && o.material.color?.getHexString() === 'e6eef5') n++
    })
    return n >= 33
  }, { timeout: 120000, polling: 500 })
  await sleep(1600)

  await page.evaluate(() => window.__store.getState().setFocusIndex(0))
  await sleep(1300)
  const card = await page.evaluate(() => {
    const q = (sel) => document.querySelector(sel)
    const pickRect = q('[data-testid="af-pick-entry"]')?.getBoundingClientRect()
    const sessRect = q('[data-testid="af-session-rs-20261212"]')?.getBoundingClientRect()
    return {
      no: q('.af-session__no')?.textContent?.trim(),
      date: q('.af-session__date')?.textContent?.trim(),
      when: q('.af-session__when')?.textContent?.trim(),
      venue: q('.af-session__venue')?.textContent?.trim(),
      addr: q('.af-session__addr')?.textContent?.trim(),
      oldTitle: document.body.innerText.includes('第 01 场') || document.body.innerText.includes('第 1 场'),
      oldGone: !q('.af-item__go') && !q('.af-item__meta'),
      pickAbove: pickRect && sessRect ? pickRect.bottom <= sessRect.top + 2 : null,
      hasPick: !!q('[data-testid="af-pick-entry"]'),
    }
  })
  log(`${tag} 卡片四行内容正确`,
    card.no === '#01' && card.date === '2026.12.12' && card.when === 'SATURDAY · 20:00' &&
    card.venue === 'Lyric Theatre' && card.addr === 'The Hong Kong Academy for Performing Arts',
    JSON.stringify(card))
  log(`${tag} 旧「第 01 场」标题已删除`, card.oldTitle === false)
  log(`${tag} 旧 af-item 嵌套已移除`, card.oldGone === true)
  log(`${tag} PICK THIS NIGHT 在场次卡片上方`, card.hasPick && card.pickAbove === true)

  await page.screenshot({ path: `${OUT}/scard-${tag}.png` })

  // 点击链路：场次卡 → 场次详情 → 返回；PICK 面板
  await page.evaluate(() => document.querySelector('[data-testid="af-session-rs-20261212"]').click())
  await sleep(1200)
  const detailOpen = await page.evaluate(() => window.__store.getState().phase === 'nebula' &&
    !!document.querySelector('[data-testid="rc-detail"], .rc-detail, [class*="rc-detail"]'))
  log(`${tag} 场次卡点击 → 录音详情打开`, detailOpen)
  // 经既有「返回」按钮回 FOCUS（与回归脚本 D14 相同路径），不做真实导航
  await page.evaluate(() => document.querySelector('[data-testid="rc-detail-back"]')?.click())
  await sleep(1200)
  const backToFocus = await page.evaluate(() => !!document.querySelector('[data-testid="af-session-rs-20261212"]'))
  log(`${tag} 返回后 FOCUS 面板仍在`, backToFocus)
  await page.evaluate(() => document.querySelector('[data-testid="af-pick-entry"]').click())
  await sleep(1000)
  const pickOpen = await page.evaluate(() => !!document.querySelector('[class*="pyn"], [data-testid*="pyn"]'))
  log(`${tag} PICK THIS NIGHT → PICK 面板打开`, pickOpen)
  log(`${tag} 无控制台错误`, errors.length === 0, errors.join(' | ').slice(0, 200))
  await browser.close().catch(() => {})
}

await run(1440, 900, false, 'desktop')
await run(390, 844, true, 'mobile')
console.log(`\n==== ${pass} PASS / ${fail} FAIL ====`)
process.exit(fail ? 1 : 0)

/**
 * 移动端（390×844 竖屏）全流程视频导出
 * 流程与桌面版一致：开场拉近大头仔停留 → 绽放 → 星云环拖拽 → FOCUS → PICK 邮票卡换一句 → 收树
 * 输出：exports/eason-night-mobile.webm → mp4
 */
import fs from 'node:fs'
import puppeteer from 'puppeteer-core'

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const OUT = 'D:/AI/圣诞树/exports'
const DEV = 'http://127.0.0.1:5173/'
fs.mkdirSync(OUT, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let pass = 0, fail = 0
const log = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${n}${d ? ' :: ' + d : ''}`); ok ? pass++ : fail++ }

const browser = await puppeteer.launch({
  executablePath: CHROME, headless: false, userDataDir: 'D:/AI/cbo-video-mgpu',
  defaultViewport: { width: 390, height: 844, isMobile: true, hasTouch: true },
  args: ['--no-sandbox', '--mute-audio', '--hide-scrollbars',
    '--window-size=400,900', '--force-device-scale-factor=1',
    '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding',
    '--disable-background-timer-throttling', '--disable-features=CalculateNativeWinOcclusion'],
})
const page = await browser.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true })
await page.goto(DEV, { waitUntil: 'domcontentloaded', timeout: 120000 })
await page.waitForFunction(() => window.__store && window.__scene && window.__cam, { timeout: 120000 })
await page.evaluate(() => localStorage.clear())
await page.reload({ waitUntil: 'domcontentloaded', timeout: 120000 })
await page.waitForFunction(() => window.__store && window.__scene && window.__cam, { timeout: 120000 })

// ===== 录制开始（覆盖开场运镜全程） =====
const recorder = await page.screencast({
  path: `${OUT}/eason-night-mobile-gpu.webm`,
  format: 'webm',
  quality: 90,
})

// ===== 1. 开场运镜 =====
await sleep(1600)
const mid = await page.evaluate(() => ({ enabled: window.__controls?.enabled, pos: window.__cam.position.toArray() }))
log('M-V1 开场拉近进行中（控件锁定）', mid.enabled === false, JSON.stringify(mid.pos.map((v) => +v.toFixed(1))))
await sleep(2400)
await page.screenshot({ path: `${OUT}/m-frame-intro-close.png` })
await page.waitForFunction(() => window.__controls?.enabled === true, { timeout: 30000, polling: 200 })
const back = await page.evaluate(() => window.__cam.position.toArray())
log('M-V2 拉回默认树景 [0,5,18]', back.every((v, i) => Math.abs(v - [0, 5, 18][i]) < 0.3), JSON.stringify(back.map((v) => +v.toFixed(2))))

// ===== 2. 绽放 → 星云 =====
await page.evaluate(() => window.__store.getState().triggerBloom())
await page.waitForFunction(() => window.__store.getState().phase === 'nebula', { timeout: 60000, polling: 300 })
await page.waitForFunction(() => {
  let n = 0
  window.__scene.traverse((o) => {
    if (o.isMesh && o.geometry?.type === 'PlaneGeometry' && o.material?.type === 'MeshStandardMaterial' && o.material.color?.getHexString() === 'e6eef5') n++
  })
  return n >= 33
}, { timeout: 120000, polling: 500 })
await sleep(3200)

// ===== 3. 触控旋转照片环 =====
try {
  await page.touchscreen.touchStart(300, 420)
  for (let i = 1; i <= 10; i++) {
    await page.touchscreen.touchMove(300 - i * 12, 420 - i * 2)
    await sleep(60)
  }
  await page.touchscreen.touchEnd()
} catch (e) {
  console.log('touch 不可用，退回鼠标拖拽：', e.message.slice(0, 80))
  await page.mouse.move(300, 420)
  await page.mouse.down()
  for (let i = 1; i <= 10; i++) {
    await page.mouse.move(300 - i * 12, 420 - i * 2)
    await sleep(60)
  }
  await page.mouse.up()
}
await sleep(3600)

// ===== 4. FOCUS：进入 → 下一张 → 退出 =====
await page.evaluate(() => window.__store.getState().setFocusIndex(0))
await sleep(2200)
await page.screenshot({ path: `${OUT}/m-frame-focus.png` })
await page.evaluate(() => window.__store.getState().setFocusIndex(1))
await sleep(2000)
await page.evaluate(() => window.__store.getState().setFocusIndex(-1))
await sleep(1800)

// ===== 5. PICK → 邮票卡 → 换一句 =====
const clickT = async (sel) => {
  const ok = await page.evaluate((s) => !!document.querySelector(`[data-testid="${s}"]`), sel)
  if (!ok) {
    log(`M-点击 ${sel}`, false, '元素不存在')
    return false
  }
  await page.evaluate((s) => document.querySelector(`[data-testid="${s}"]`).click(), sel)
  return true
}
await page.evaluate(() => window.__pickStore.getState().setPick('rs-20261212'))
await page.evaluate(() => window.__pickStore.getState().openPanel())
await sleep(1500)
await page.evaluate(() => window.__pickStore.getState().openPoster())
await page.waitForFunction(() => window.__pickPoster, { timeout: 90000, polling: 400 })
await sleep(2600)
await page.screenshot({ path: `${OUT}/m-frame-poster.png` })
const lyricBefore = await page.evaluate(() => window.__pickLyricShare ? { song: window.__pickLyricShare.songTitle, lines: window.__pickLyricShare.lines } : null)
if (await clickT('pyn-lyric-again')) {
  try {
    await page.waitForFunction((before) => {
      const s = window.__pickLyricShare
      if (!s || !s.songTitle) return false
      return !before || s.songTitle !== before.song || JSON.stringify(s.lines) !== JSON.stringify(before.lines)
    }, { timeout: 60000, polling: 400 }, lyricBefore)
    await sleep(2600)
    log('M-V3 换一句：歌词已更新', true)
  } catch {
    log('M-V3 换一句：歌词已更新', false, JSON.stringify(lyricBefore))
  }
  await sleep(1800)
  await page.screenshot({ path: `${OUT}/m-frame-lyric.png` })
}
await clickT('pyn-poster-close')
await sleep(700)
await page.evaluate(() => window.__pickStore.getState().closePanel())
await sleep(900)

// ===== 6. 收树收尾 =====
await page.evaluate(() => window.__store.getState().triggerCollapse())
await page.waitForFunction(() => window.__store.getState().phase === 'tree', { timeout: 60000, polling: 300 })
await sleep(3600)
await page.screenshot({ path: `${OUT}/m-frame-finale.png` })

// ===== 停止录制 =====
await recorder.stop()
const size = fs.existsSync(`${OUT}/eason-night-mobile-gpu.webm`) ? fs.statSync(`${OUT}/eason-night-mobile-gpu.webm`).size : 0
log('M-V4 视频文件已写出（>200KB）', size > 200 * 1024, `${(size / 1024 / 1024).toFixed(2)} MB`)
log('M-V5 全流程无控制台错误', errors.length === 0, errors.join('|').slice(0, 200))

await browser.close().catch(() => {})
console.log(`\n==== ${pass} PASS / ${fail} FAIL ====`)
process.exit(fail ? 1 : 0)

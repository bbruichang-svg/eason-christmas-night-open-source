/**
 * 移动端高清全流程视频（DPR 2 → 780×1688，真实时间戳逐帧合成）
 * 页面加载带 ?dpr=2 强制画布渲染倍率；流程与实时版一致。
 */
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import puppeteer from 'puppeteer-core'

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const OUT = 'D:/AI/圣诞树/exports'
const TMP = `${OUT}/rt-frames-hd`
const DEV = 'http://127.0.0.1:5173/?dpr=2'
fs.rmSync(TMP, { recursive: true, force: true })
fs.mkdirSync(TMP, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let pass = 0, fail = 0
const log = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${n}${d ? ' :: ' + d : ''}`); ok ? pass++ : fail++ }

const browser = await puppeteer.launch({
  executablePath: CHROME, headless: 'new', userDataDir: 'D:/AI/cbo-video-mhd',
  args: ['--no-sandbox', '--use-gl=angle', '--enable-unsafe-swiftshader', '--mute-audio',
    '--window-size=390,844', '--force-device-scale-factor=1'],
})
const page = await browser.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
await page.goto(DEV, { waitUntil: 'domcontentloaded', timeout: 120000 })
await page.waitForFunction(() => window.__store && window.__scene && window.__cam, { timeout: 120000 })
await page.evaluate(() => localStorage.clear())
await page.reload({ waitUntil: 'domcontentloaded', timeout: 120000 })
await page.waitForFunction(() => window.__store && window.__scene && window.__cam, { timeout: 120000 })

// 画布实际像素倍率确认
const dprCheck = await page.evaluate(() => {
  const c = document.querySelector('canvas')
  return c ? { w: c.width, h: c.height } : null
})
log('HD-V0 画布渲染分辨率', dprCheck && dprCheck.w >= 760, JSON.stringify(dprCheck))

// ===== CDP 逐帧抓取（真实时间戳，2× 分辨率） =====
const cdp = await page.createCDPSession()
const frameTimes = []
let frameIdx = 0
let capturing = true
cdp.on('Page.screencastFrame', async (ev) => {
  if (!capturing) return
  try {
    const idx = frameIdx++
    fs.writeFileSync(`${TMP}/frame-${String(idx).padStart(6, '0')}.jpg`, Buffer.from(ev.data, 'base64'))
    frameTimes.push(Date.now())
    await cdp.send('Page.screencastFrameAck', { sessionId: ev.sessionId })
  } catch { /* 单帧失败忽略 */ }
})
await cdp.send('Page.startScreencast', {
  format: 'jpeg', quality: 90, maxWidth: 780, maxHeight: 1688, everyNthFrame: 1,
})

const clickT = async (sel) => {
  const ok = await page.evaluate((s) => !!document.querySelector(`[data-testid="${s}"]`), sel)
  if (!ok) { log(`M-点击 ${sel}`, false, '元素不存在'); return false }
  await page.evaluate((s) => document.querySelector(`[data-testid="${s}"]`).click(), sel)
  return true
}

// 1. 开场运镜
await sleep(12000)
await page.waitForFunction(() => window.__controls?.enabled === true, { timeout: 30000, polling: 200 })
log('HD-V1 开场运镜结束回默认树景', true)

// 2. 绽放 → 星云
await page.evaluate(() => window.__store.getState().triggerBloom())
await page.waitForFunction(() => window.__store.getState().phase === 'nebula', { timeout: 60000, polling: 300 })
await page.waitForFunction(() => {
  let n = 0
  window.__scene.traverse((o) => {
    if (o.isMesh && o.geometry?.type === 'PlaneGeometry' && o.material?.type === 'MeshStandardMaterial' && o.material.color?.getHexString() === 'e6eef5') n++
  })
  return n >= 33
}, { timeout: 120000, polling: 500 })
await sleep(4000)

// 3. 触控旋转照片环
try {
  await page.touchscreen.touchStart(300, 420)
  for (let i = 1; i <= 10; i++) {
    await page.touchscreen.touchMove(300 - i * 12, 420 - i * 2)
    await sleep(80)
  }
  await page.touchscreen.touchEnd()
} catch {
  await page.mouse.move(300, 420)
  await page.mouse.down()
  for (let i = 1; i <= 10; i++) {
    await page.mouse.move(300 - i * 12, 420 - i * 2)
    await sleep(80)
  }
  await page.mouse.up()
}
await sleep(4500)

// 4. FOCUS
await page.evaluate(() => window.__store.getState().setFocusIndex(0))
await sleep(3000)
await page.evaluate(() => window.__store.getState().setFocusIndex(1))
await sleep(2800)
await page.evaluate(() => window.__store.getState().setFocusIndex(-1))
await sleep(2400)

// 5. PICK → 邮票卡 → 换一句
await page.evaluate(() => window.__pickStore.getState().setPick('rs-20261212'))
await page.evaluate(() => window.__pickStore.getState().openPanel())
await sleep(2200)
await page.evaluate(() => window.__pickStore.getState().openPoster())
await page.waitForFunction(() => window.__pickPoster, { timeout: 90000, polling: 400 })
await sleep(4000)
const lyricBefore = await page.evaluate(() => window.__pickLyricShare ? { song: window.__pickLyricShare.songTitle } : null)
if (await clickT('pyn-lyric-again')) {
  await sleep(6000)
  log('HD-V2 换一句已执行', true, `before=${lyricBefore?.song ?? 'none'}`)
}
await clickT('pyn-poster-close')
await sleep(1100)
await page.evaluate(() => window.__pickStore.getState().closePanel())
await sleep(1500)

// 6. 收树收尾
await page.evaluate(() => window.__store.getState().triggerCollapse())
await page.waitForFunction(() => window.__store.getState().phase === 'tree', { timeout: 60000, polling: 300 })
await sleep(5000)

// ===== 停止抓取并按真实时间戳合成 =====
capturing = false
await cdp.send('Page.stopScreencast').catch(() => {})
log('HD-V3 抓取帧数', frameTimes.length > 200, `${frameTimes.length} 帧 / 总时长 ${((frameTimes.at(-1) - frameTimes[0]) / 1000).toFixed(1)}s`)

const concatPath = `${TMP}/list.txt`
let list = 'ffconcat version 1.0\n'
for (let i = 0; i < frameTimes.length; i++) {
  const dur = i + 1 < frameTimes.length ? (frameTimes[i + 1] - frameTimes[i]) / 1000 : 0.1
  list += `file 'frame-${String(i).padStart(6, '0')}.jpg'\nduration ${Math.max(dur, 0.01).toFixed(3)}\n`
}
list += `file 'frame-${String(frameTimes.length - 1).padStart(6, '0')}.jpg'\n`
fs.writeFileSync(concatPath, list)

const MP4 = `${OUT}/eason-night-mobile-hd.mp4`
execFileSync('ffmpeg', [
  '-y', '-f', 'concat', '-safe', '0', '-i', concatPath,
  '-fps_mode', 'vfr', '-c:v', 'libx264', '-preset', 'medium', '-crf', '19', '-pix_fmt', 'yuv420p',
  '-movflags', '+faststart', MP4,
], { stdio: 'ignore', timeout: 900000 })

const size = fs.existsSync(MP4) ? fs.statSync(MP4).size : 0
log('HD-V4 高清视频已写出', size > 500 * 1024, `${(size / 1024 / 1024).toFixed(2)} MB`)
log('HD-V5 全流程无控制台错误', errors.length === 0, errors.join('|').slice(0, 200))

fs.rmSync(TMP, { recursive: true, force: true })
await browser.close().catch(() => {})
console.log(`\n==== ${pass} PASS / ${fail} FAIL ====`)
process.exit(fail ? 1 : 0)

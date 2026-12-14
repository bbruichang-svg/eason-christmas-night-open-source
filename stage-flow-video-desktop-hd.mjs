/**
 * 桌面端高清全流程视频（2160×1350 = 1440×900 × DPR1.5 全画布像素，真实时间戳合成）
 * 画布渲染分辨率与常规桌面访问一致（dpr 上限 1.5），仅抓帧提升到设备像素全分辨率。
 */
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import puppeteer from 'puppeteer-core'

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const OUT = 'D:/AI/圣诞树/exports'
const TMP = `${OUT}/rt-frames-dhd`
const DEV = 'http://127.0.0.1:5173/'
fs.rmSync(TMP, { recursive: true, force: true })
fs.mkdirSync(TMP, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let pass = 0, fail = 0
const log = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${n}${d ? ' :: ' + d : ''}`); ok ? pass++ : fail++ }

const browser = await puppeteer.launch({
  executablePath: CHROME, headless: 'new', userDataDir: 'D:/AI/cbo-video-dhd',
  args: ['--no-sandbox', '--use-gl=angle', '--enable-unsafe-swiftshader', '--mute-audio'],
})
const page = await browser.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1.5 })
await page.goto(DEV, { waitUntil: 'domcontentloaded', timeout: 120000 })
await page.waitForFunction(() => window.__store && window.__scene && window.__cam, { timeout: 120000 })
await page.evaluate(() => localStorage.clear())
await page.reload({ waitUntil: 'domcontentloaded', timeout: 120000 })
await page.waitForFunction(() => window.__store && window.__scene && window.__cam, { timeout: 120000 })

const dprCheck = await page.evaluate(() => {
  const c = document.querySelector('canvas')
  return c ? { w: c.width, h: c.height } : null
})
log('DHD-V0 画布渲染分辨率', dprCheck && dprCheck.w >= 2100, JSON.stringify(dprCheck))

// ===== CDP 逐帧抓取（真实时间戳，2160×1350） =====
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
  format: 'jpeg', quality: 90, maxWidth: 2160, maxHeight: 1350, everyNthFrame: 1,
})

const clickT = async (sel) => {
  const ok = await page.evaluate((s) => !!document.querySelector(`[data-testid="${s}"]`), sel)
  if (!ok) { log(`点击 ${sel}`, false, '元素不存在'); return false }
  await page.evaluate((s) => document.querySelector(`[data-testid="${s}"]`).click(), sel)
  return true
}

// 1. 开场运镜
await sleep(12000)
await page.waitForFunction(() => window.__controls?.enabled === true, { timeout: 30000, polling: 200 })
log('DHD-V1 开场运镜结束回默认树景', true)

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

// 3. 鼠标拖拽旋转照片环
await page.mouse.move(1100, 450)
await page.mouse.down()
for (let i = 1; i <= 10; i++) {
  await page.mouse.move(1100 - i * 30, 450 - i * 3)
  await sleep(70)
}
await page.mouse.up()
await sleep(4000)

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
  log('DHD-V2 换一句已执行', true, `before=${lyricBefore?.song ?? 'none'}`)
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
log('DHD-V3 抓取帧数', frameTimes.length > 200, `${frameTimes.length} 帧 / 总时长 ${((frameTimes.at(-1) - frameTimes[0]) / 1000).toFixed(1)}s`)

const concatPath = `${TMP}/list.txt`
let list = 'ffconcat version 1.0\n'
for (let i = 0; i < frameTimes.length; i++) {
  const dur = i + 1 < frameTimes.length ? (frameTimes[i + 1] - frameTimes[i]) / 1000 : 0.1
  list += `file 'frame-${String(i).padStart(6, '0')}.jpg'\nduration ${Math.max(dur, 0.01).toFixed(3)}\n`
}
list += `file 'frame-${String(frameTimes.length - 1).padStart(6, '0')}.jpg'\n`
fs.writeFileSync(concatPath, list)

const MP4 = `${OUT}/eason-night-full-hd.mp4`
execFileSync('ffmpeg', [
  '-y', '-f', 'concat', '-safe', '0', '-i', concatPath,
  '-fps_mode', 'vfr', '-c:v', 'libx264', '-preset', 'medium', '-crf', '19', '-pix_fmt', 'yuv420p',
  '-movflags', '+faststart', MP4,
], { stdio: 'ignore', timeout: 900000 })

const size = fs.existsSync(MP4) ? fs.statSync(MP4).size : 0
log('DHD-V4 高清视频已写出', size > 500 * 1024, `${(size / 1024 / 1024).toFixed(2)} MB`)
log('DHD-V5 全流程无控制台错误', errors.length === 0, errors.join('|').slice(0, 200))

fs.rmSync(TMP, { recursive: true, force: true })
await browser.close().catch(() => {})
console.log(`\n==== ${pass} PASS / ${fail} FAIL ====`)
process.exit(fail ? 1 : 0)

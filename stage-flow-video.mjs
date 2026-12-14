/**
 * 开场运镜验证 + 全流程视频导出
 * 流程：开场拉近大头仔停留 → 绽放 → 星云环旋转 → FOCUS 聚焦切换 → PICK 海报/歌词卡 → 收树收尾
 * 输出：exports/eason-night-full.webm（puppeteer 内置 screencast，无需 ffmpeg）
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
  executablePath: CHROME, headless: 'new', userDataDir: 'D:/AI/cbo-video',
  args: ['--no-sandbox', '--use-gl=angle', '--enable-unsafe-swiftshader', '--mute-audio',
    '--window-size=1280,720', '--force-device-scale-factor=1'],
})
const page = await browser.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
await page.setViewport({ width: 1280, height: 720 })
await page.goto(DEV, { waitUntil: 'domcontentloaded', timeout: 120000 })
await page.waitForFunction(() => window.__store && window.__scene && window.__cam, { timeout: 120000 })
await page.evaluate(() => localStorage.clear())
await page.reload({ waitUntil: 'domcontentloaded', timeout: 120000 })
await page.waitForFunction(() => window.__store && window.__scene && window.__cam, { timeout: 120000 })

// ===== 录制开始（覆盖开场运镜全程） =====
const recorder = await page.screencast({
  path: `${OUT}/eason-night-full.webm`,
  format: 'webm',
  quality: 90,
})

// ===== 1. 开场运镜：拉近 → 停留观察大头仔 → 拉回 =====
await sleep(1600)
const mid = await page.evaluate(() => ({ pos: window.__cam.position.toArray(), enabled: window.__controls?.enabled, target: window.__controls?.target.toArray() }))
log('V1 开场拉近进行中（相机离开默认位、控件锁定）', mid.enabled === false, JSON.stringify({ pos: mid.pos.map((v) => +v.toFixed(1)), target: mid.target.map((v) => +v.toFixed(1)) }))
await sleep(2400)
await page.screenshot({ path: `${OUT}/frame-intro-close.png` })
const dwell = await page.evaluate(() => window.__cam.position.toArray())
log('V2 停留观察中（贴近树面 y≈4.1）', Math.abs(dwell[1] - 4.1) < 0.6 && dwell[2] < 12, JSON.stringify(dwell.map((v) => +v.toFixed(1))))
await page.waitForFunction(() => window.__controls?.enabled === true, { timeout: 30000, polling: 200 })
const back = await page.evaluate(() => window.__cam.position.toArray())
log('V3 拉回默认树景 [0,5,18] 且控件解锁', back.every((v, i) => Math.abs(v - [0, 5, 18][i]) < 0.3), JSON.stringify(back.map((v) => +v.toFixed(2))))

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

// ===== 3. 拖拽旋转照片环（真实指针拖动） =====
await page.mouse.move(640, 400)
await page.mouse.down()
for (let i = 1; i <= 10; i++) {
  await page.mouse.move(640 - i * 28, 400 - i * 4)
  await sleep(60)
}
await page.mouse.up()
await sleep(3600)

// ===== 4. FOCUS 聚焦：进入 → 切下一张 → 退出 =====
await page.evaluate(() => window.__store.getState().setFocusIndex(0))
await sleep(2200)
await page.screenshot({ path: `${OUT}/frame-focus.png` })
await page.evaluate(() => window.__store.getState().setFocusIndex(1))
await sleep(2000)
await page.evaluate(() => window.__store.getState().setFocusIndex(-1))
await sleep(1800)

// ===== 5. PICK → 海报 → 歌词卡 =====
const clickT = async (sel) => {
  const ok = await page.evaluate((s) => !!document.querySelector(`[data-testid="${s}"]`), sel)
  if (!ok) {
    const diag = await page.evaluate(() => ({
      posterOpen: window.__pickStore?.getState()?.posterOpen ?? null,
      panelOpen: window.__pickStore?.getState()?.panelOpen ?? null,
      sessionId: window.__pickStore?.getState()?.sessionId ?? null,
      hasModal: !!document.querySelector('[data-testid="pyn-poster-modal"]'),
      bodyKids: document.body.children.length,
    }))
    log(`V-点击 ${sel}`, false, `${JSON.stringify(diag)} | pageErrors: ${errors.join('|').slice(0, 200)}`)
    await page.screenshot({ path: `${OUT}/debug-${sel}.png` })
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
await page.screenshot({ path: `${OUT}/frame-poster.png` })
// 换一句：歌词区重新抽取（封面与场次信息不变）
const lyricBefore = await page.evaluate(() => window.__pickLyricShare ? { song: window.__pickLyricShare.songTitle, lines: window.__pickLyricShare.lines } : null)
if (await clickT('pyn-lyric-again')) {
  try {
    await page.waitForFunction((before) => {
      const s = window.__pickLyricShare
      if (!s || !s.songTitle) return false
      return !before || s.songTitle !== before.song || JSON.stringify(s.lines) !== JSON.stringify(before.lines)
    }, { timeout: 60000, polling: 400 }, lyricBefore)
    await sleep(2600)
    const lyricAfter = await page.evaluate(() => window.__pickLyricShare ? { song: window.__pickLyricShare.songTitle, lines: window.__pickLyricShare.lines } : null)
    log('V6 换一句：歌词已更新', JSON.stringify(lyricAfter) !== JSON.stringify(lyricBefore), `${JSON.stringify(lyricBefore)} -> ${JSON.stringify(lyricAfter)}`)
  } catch (e) {
    const diag = await page.evaluate(() => ({
      lyric: window.__pickLyricShare || null,
      notice: document.querySelector('[data-testid="pyn-notice"]')?.textContent || null,
      btnDisabled: document.querySelector('[data-testid="pyn-lyric-again"]')?.disabled ?? null,
    }))
    log('V6 换一句：歌词已更新', false, `${e.message.slice(0, 80)} | ${JSON.stringify(diag)}`)
    await page.screenshot({ path: `${OUT}/debug-lyric.png` })
  }
  await sleep(1800)
  await page.screenshot({ path: `${OUT}/frame-lyric.png` })
}
await clickT('pyn-poster-close')
await sleep(700)
await page.evaluate(() => window.__pickStore.getState().closePanel())
await sleep(900)

// ===== 6. 收树收尾 =====
await page.evaluate(() => window.__store.getState().triggerCollapse())
await page.waitForFunction(() => window.__store.getState().phase === 'tree', { timeout: 60000, polling: 300 })
await sleep(3600)
await page.screenshot({ path: `${OUT}/frame-finale.png` })

// ===== 停止录制 =====
await recorder.stop()
const size = fs.existsSync(`${OUT}/eason-night-full.webm`) ? fs.statSync(`${OUT}/eason-night-full.webm`).size : 0
log('V4 视频文件已写出（>200KB）', size > 200 * 1024, `${(size / 1024 / 1024).toFixed(2)} MB`)
log('V5 全流程无控制台错误', errors.length === 0, errors.join('|').slice(0, 200))

await browser.close().catch(() => {})
console.log(`\n==== ${pass} PASS / ${fail} FAIL ====`)
process.exit(fail ? 1 : 0)

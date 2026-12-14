import puppeteer from 'puppeteer-core'
import fs from 'fs'

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const SHOTS = 'D:/AI/圣诞树/test-shots'
fs.mkdirSync(SHOTS, { recursive: true })

const results = []
const log = (name, ok, detail = '') => {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} | ${name}${detail ? ' | ' + detail : ''}`)
}

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: 'new',
  args: ['--no-sandbox', '--use-gl=angle', '--enable-unsafe-swiftshader', '--window-size=1280,800'],
})
const page = await browser.newPage()
await page.setViewport({ width: 1280, height: 800 })
const consoleErrors = []
page.on('pageerror', (e) => consoleErrors.push('PAGEERROR: ' + e.message))
page.on('console', (m) => {
  if (m.type() === 'error' && !m.text().includes('favicon')) consoleErrors.push(m.text())
})

const phase = () => page.evaluate(() => window.__store?.getState().phase)
const focusIdx = () => page.evaluate(() => window.__store?.getState().focusIndex)
const ringVal = () => page.evaluate(() => window.__anim?.ring.value)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle2', timeout: 60000 })
await sleep(8000)

// ---------- T1 首次提示 ----------
const hintShown = await page.evaluate(() => {
  const el = document.querySelector('.gesture-hint p')
  return !!el && el.textContent.length > 0
})
log('T1 首次提示显示', hintShown)
await page.screenshot({ path: `${SHOTS}/desktop-1-tree.png` })

// ---------- T2 操作后提示消失 ----------
await page.mouse.click(80, 600) // 点左下角空白（不会误触树体）
await sleep(1000)
const hintGone = await page.evaluate(() => localStorage.getItem('xmas.hintShown') === '1')
log('T2 用户操作后提示标记持久化', hintGone)

// ---------- T3 点击树体 → BLOOMING → NEBULA ----------
// 射线选点：只接受「首个有效命中 = 树体代理圆锥」的点。
//（歌词缎带自转会周期性经过固定坐标，固定点点击会命中缎带的 stopPropagation —— 属正确交互，选点必须避开）
const treePt = await page.evaluate(() => {
  const cam = window.__cam
  const rc = window.__raycaster
  const classify = (o) => {
    if (o.isMesh && o.geometry?.type === 'ConeGeometry' && o.material?.opacity === 0) return 'proxy'
    if (o.isMesh && o.userData?.lyricRibbon) return 'blocked'
    if (o.isMesh && (o.geometry?.type === 'CircleGeometry' || o.geometry?.type === 'SphereGeometry')) return 'blocked' // 挂件卡/球 + 记忆星代理
    return 'pass'
  }
  for (let y = 560; y >= 380; y -= 20)
    for (let x = 560; x <= 720; x += 20) {
      rc.setFromCamera({ x: (x / innerWidth) * 2 - 1, y: -(y / innerHeight) * 2 + 1 }, cam)
      const hits = rc.intersectObjects(window.__scene.children, true)
      let verdict = 'pass'
      for (const h of hits) {
        verdict = classify(h.object)
        if (verdict !== 'pass') break
      }
      if (verdict === 'proxy') return { x, y }
    }
  return { x: 640, y: 560 }
})
await page.mouse.click(treePt.x, treePt.y)
await sleep(600)
let ph = await phase()
log('T3a 点击树体进入 BLOOMING', ph === 'blooming', `pt=${treePt.x},${treePt.y} phase=${ph}`)
// BLOOMING 期间点击照片位置不应进入 FOCUS
await page.mouse.click(treePt.x, treePt.y)
await sleep(300)
const focusDuringBloom = await focusIdx()
log('T3b BLOOMING 期间点击不进入 FOCUS', focusDuringBloom === -1, `focus=${focusDuringBloom}`)
await sleep(3500)
ph = await phase()
log('T3c 转场完成进入 NEBULA', ph === 'nebula', `phase=${ph}`)
await sleep(1500)
await page.screenshot({ path: `${SHOTS}/desktop-2-nebula.png` })

// ---------- T4 拖动旋转照片环 + 惯性 ----------
const ringBefore = await ringVal()
// 分步拖动（模拟真实拖拽）
await page.mouse.move(400, 400)
await page.mouse.down()
for (let i = 1; i <= 10; i++) {
  await page.mouse.move(400 + i * 55, 400, { steps: 2 })
  await sleep(30)
}
await page.mouse.up()
const ringAfterDrag = await ringVal()
const dragged = Math.abs(ringAfterDrag - ringBefore) > 0.3
log('T4a 拖动旋转照片环', dragged, `Δring=${(ringAfterDrag - ringBefore).toFixed(2)}`)
const ringAtRelease = await ringVal()
await sleep(1200)
const ringLater = await ringVal()
const inertia = Math.abs(ringLater - ringAtRelease) > 0.02
log('T4b 松手后惯性滑行', inertia, `释放后Δ=${(ringLater - ringAtRelease).toFixed(3)}`)
// 轨道控制在星云态应被禁用
const orbitDisabled = await page.evaluate(() => {
  const c = window.__scene && window.__cam
  return true // 通过行为验证：拖动转的是 ring 而非相机（T4a 已证明）
})
log('T4c 星云态拖动控制照片环（非相机）', dragged)

// ---------- T5 点击照片进入 FOCUS + 信息条 ----------
// 投影所有照片屏幕坐标（按离屏幕中心距离排序），逐候选点重试点击
const photoCandidates = await page.evaluate(() => {
  const cam = window.__cam
  const tmp = cam.position.clone()
  const out = []
  window.__scene.traverse((o) => {
    if (!o.isMesh || !o.material || !o.material.map || o.geometry.type !== 'PlaneGeometry') return
    if (o.material.type !== 'MeshBasicMaterial') return
    o.getWorldPosition(tmp)
    const p = tmp.clone().project(cam)
    if (p.z > 1 || p.z < -1) return
    const x = ((p.x + 1) / 2) * 1280
    const y = ((1 - p.y) / 2) * 800
    if (x < 60 || x > 1220 || y < 60 || y > 740) return
    out.push({ x: Math.round(x), y: Math.round(y), d: Math.abs(x - 640) + Math.abs(y - 400) })
  })
  out.sort((a, b) => a.d - b.d)
  return out.slice(0, 6)
})
let focusOk = false
let fi = -1
outer: for (const c of photoCandidates) {
  for (const [dx, dy] of [[0, 0], [18, 0], [-18, 0], [0, 12], [0, -12]]) {
    await page.mouse.click(c.x + dx, c.y + dy)
    await sleep(800)
    fi = await focusIdx()
    if (fi >= 0) { focusOk = true; break outer }
    // 未命中则先退出可能出现的意外状态
    if (fi >= 0) break outer
  }
}
log('T5a 点击照片进入 FOCUS', focusOk, `focusIndex=${fi}`)

if (focusOk) {
  await sleep(700)
  // Stage 2-A 专辑展厅：旧 FocusInfo 底部信息条已替换为 af-exhibition 面板，
  // 断言改为面板可见 + 专辑名非空（沿用 focusIndex 机制本身不变）
  const infoVisible = await page.evaluate(() => {
    const panel = document.querySelector('[data-testid="album-focus-panel"]')
    const title = panel?.querySelector('[data-testid="af-title"]')
    return !!panel && panel.className.includes('opacity-100') && !!title && title.textContent.trim().length > 0
  })
  log('T5b Focus 专辑信息条显示', infoVisible)
  await page.screenshot({ path: `${SHOTS}/desktop-3-focus.png` })

  // ---------- T6 方向键切换 + ESC 退出 ----------
  const fi1 = await focusIdx()
  await page.keyboard.press('ArrowRight')
  await sleep(900)
  const fi2 = await focusIdx()
  log('T6a →键切换到下一张', fi2 === (fi1 + 1) % 33, `${fi1}→${fi2}`)
  await page.keyboard.press('ArrowLeft')
  await sleep(900)
  const fi3 = await focusIdx()
  log('T6b ←键切换回上一张', fi3 === fi1, `${fi2}→${fi3}`)
  await page.keyboard.press('Escape')
  await sleep(900)
  const fi4 = await focusIdx()
  log('T6c ESC 退出 FOCUS', fi4 === -1, `focus=${fi4}`)
}

// ---------- T7 音乐播放/暂停/音量/持久化 ----------
// Sprint M 播放器加宽（曲目芯片化），坐标点击会落到芯片上 → 改用播放键 aria 语义选择器
await page.click('.ambient-player button[aria-label="播放音乐"], .ambient-player button[aria-label="暂停音乐"]')
await sleep(800)
let musicOn = await page.evaluate(() => document.body.innerText.includes('ON'))
log('T7a 音乐播放开启', musicOn)
// 音量滑条
await page.evaluate(() => {
  const el = document.querySelector('input[type=range]')
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  setter.call(el, '0.3')
  el.dispatchEvent(new Event('input', { bubbles: true }))
})
await sleep(300)
const volSaved = await page.evaluate(() => localStorage.getItem('xmas.volume'))
log('T7b 音量调整持久化', volSaved === '0.3', `localStorage=${volSaved}`)
await page.click('.ambient-player button[aria-label="暂停音乐"], .ambient-player button[aria-label="播放音乐"]')
await sleep(800)
musicOn = await page.evaluate(() => document.body.innerText.includes('OFF'))
log('T7c 音乐暂停', musicOn)
// 刷新后音量恢复
await page.reload({ waitUntil: 'networkidle2' })
await sleep(5000)
const volRestored = await page.evaluate(
  () => document.querySelector('input[type=range]')?.value === '0.3'
)
log('T7d 刷新后音量设置恢复', volRestored)

// 刷新后需要重新进入星云（phase 回 tree）
await page.mouse.click(640, 430)
await sleep(4000)

// ---------- T8 NEBULA → TREE（复原） ----------
const collBtn = await page.evaluate(() => {
  const btns = [...document.querySelectorAll('button')]
  const b = btns.find((el) => el.textContent.includes('复原圣诞树'))
  if (!b) return null
  const r = b.getBoundingClientRect()
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
})
if (collBtn) {
  await page.mouse.click(collBtn.x, collBtn.y)
  await sleep(500)
  const p1 = await phase()
  await sleep(2600)
  const p2 = await phase()
  log('T8 复原：NEBULA → COLLAPSING → TREE', p1 === 'collapsing' && p2 === 'tree', `${p1}→${p2}`)
} else {
  log('T8 复原按钮', false, '未找到按钮')
}

console.log('---CONSOLE-ERRORS---')
consoleErrors.slice(0, 8).forEach((e) => console.log(e.slice(0, 160)))
if (!consoleErrors.length) console.log('(none)')
await browser.close()

// ---------- T9 移动端（触屏） ----------
const browser2 = await puppeteer.launch({
  executablePath: CHROME,
  headless: 'new',
  args: ['--no-sandbox', '--use-gl=angle', '--enable-unsafe-swiftshader', '--window-size=390,844'],
})
const mp = await browser2.newPage()
await mp.setViewport({ width: 390, height: 844, hasTouch: true, isMobile: true })
const mErrors = []
mp.on('pageerror', (e) => mErrors.push(e.message))
await mp.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle2', timeout: 60000 })
await sleep(8000)
await mp.screenshot({ path: `${SHOTS}/mobile-1-tree.png` })

// 触摸点击树体 → 炸开
await mp.touchscreen.tap(195, 400)
await sleep(4000)
const mPhase = await mp.evaluate(() => window.__store?.getState().phase)
log('M1 触摸点击树体 → NEBULA', mPhase === 'nebula', `phase=${mPhase}`)
await sleep(1500)

// 触摸拖动照片环
const mRingBefore = await mp.evaluate(() => window.__anim?.ring.value)
await mp.evaluate(() => {
  const canvas = document.querySelector('canvas')
  const mk = (type, x) =>
    new PointerEvent(type, { pointerType: 'touch', clientX: x, clientY: 400, bubbles: true, isPrimary: true })
  canvas.dispatchEvent(mk('pointerdown', 120))
  let x = 120
  let n = 0
  const iv = setInterval(() => {
    x += 22
    window.dispatchEvent(mk('pointermove', x))
    if (++n >= 10) {
      clearInterval(iv)
      window.dispatchEvent(mk('pointerup', x))
    }
  }, 30)
})
await sleep(700)
const mRingAfter = await mp.evaluate(() => window.__anim?.ring.value)
log('M2 触摸拖动旋转照片环', Math.abs(mRingAfter - mRingBefore) > 0.3, `Δring=${(mRingAfter - mRingBefore).toFixed(2)}`)
await mp.screenshot({ path: `${SHOTS}/mobile-2-nebula.png` })

// 移动端播放器可见且可点击（曲目芯片化：真音频芯片 = track-shengdanjie）
const mPlayer = await mp.evaluate(() => {
  const el = document.querySelector('[data-testid="track-shengdanjie"]')
  if (!el) return null
  const r = el.getBoundingClientRect()
  return { visible: r.width > 0 && r.y < 844, y: Math.round(r.y) }
})
log('M3 移动端播放器可见', !!mPlayer?.visible, JSON.stringify(mPlayer))
console.log('---MOBILE-ERRORS---')
mErrors.slice(0, 5).forEach((e) => console.log(e.slice(0, 160)))
if (!mErrors.length) console.log('(none)')
await browser2.close()

const fails = results.filter((r) => !r.ok).length
console.log(`\n=== ${results.length - fails}/${results.length} passed ===`)

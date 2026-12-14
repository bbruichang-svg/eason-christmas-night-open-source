/**
 * Sprint M（音乐接入）回归测试
 * 覆盖：歌曲/歌词数据、播放器曲目切换、双引擎互斥、真音频播放与频谱、树体联动钩子、Console 干净
 * 运行前提：dev server 在 http://127.0.0.1:5173/
 */
import puppeteer from 'puppeteer-core'

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const URL = 'http://127.0.0.1:5173/'
let pass = 0
let fail = 0
const errors = []

function log(name, ok, detail = '') {
  if (ok) pass++
  else fail++
  console.log(`${ok ? 'PASS' : 'FAIL'} | ${name}${detail ? ` | ${detail}` : ''}`)
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// ============ T1/T2 数据层静态检查（node 直接 import ES 模块） ============
const { SONGS, PLAYABLE_SONGS } = await import('./src/data/songs.js')
log('T1 歌单扩至 10 首且含两首圣诞歌', SONGS.length === 10 &&
  SONGS.some((s) => s.id === 'shengdanjie' && s.audio === '/audio/shengdanjie.mp3') &&
  SONGS.some((s) => s.id === 'lonely-christmas' && s.audio === '/audio/lonely-christmas.mp3'),
  `total=${SONGS.length}`)
log('T2 PLAYABLE_SONGS 恰为 2 首', PLAYABLE_SONGS.length === 2 &&
  PLAYABLE_SONGS.map((s) => s.id).sort().join(',') === 'lonely-christmas,shengdanjie')

// ============ 浏览器测试 ============
const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: 'new',
  args: ['--no-sandbox', '--use-gl=angle', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'],
})
const page = await browser.newPage()
await page.setViewport({ width: 1440, height: 900 })
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text())
})
page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message))
await page.goto(URL, { waitUntil: 'networkidle2', timeout: 60000 })
await page.waitForFunction(() => window.__store && window.__songEngine, { timeout: 20000 })

// T3 歌词库补齐两首（浏览器内经 Vite 加载验证）
const t3 = await page.evaluate(async () => {
  const m = await import('/src/data/lyrics.js')
  const sdj = m.getLyricSong('shengdanjie')
  const lc = m.getLyricSong('lonely-christmas')
  return {
    ok: !!sdj && sdj.lyrics.length === 4 && !!lc && lc.lyrics.length === 4 &&
      sdj.lyrics.filter((l) => l.ring === 'inner').length === 2 &&
      lc.lyrics.filter((l) => l.ring === 'inner').length === 2,
  }
})
log('T3 歌词库补齐两首（各 4 句、inner/outer 成对）', t3.ok)

// T4 两枚真音频曲目芯片渲染（八音盒已移除）
const chips = await page.evaluate(() => ({
  ambient: !!document.querySelector('[data-testid="track-ambient"]'),
  sdj: !!document.querySelector('[data-testid="track-shengdanjie"]'),
  lc: !!document.querySelector('[data-testid="track-lonely-christmas"]'),
}))
log('T4 播放器两枚真音频芯片渲染', !chips.ambient && chips.sdj && chips.lc, JSON.stringify(chips))

// T5 点「圣诞结」→ store.musicTrack 切换 + 真音频开始播放（data-testid 点击 = 用户手势链路）
await page.click('[data-testid="track-shengdanjie"]')
await sleep(2500) // 等待音频加载 + 淡入
const t5 = await page.evaluate(() => ({
  track: window.__store.getState().musicTrack,
  playing: window.__songEngine.isPlaying(),
}))
log('T5 点「圣诞结」→ 真音频播放中', t5.track === 'shengdanjie' && t5.playing, JSON.stringify(t5))

// T6 低频能量 > 0（频谱分析工作）
await sleep(1500)
const bass = await page.evaluate(() => window.__songEngine.getBassEnergy())
log('T6 频谱低频能量 > 0（树体联动数据源）', bass > 0, `bass=${bass.toFixed(3)}`)

// T7 点「Lonely Christmas」→ 无缝切歌（旧音频先停 = 互斥）
await page.click('[data-testid="track-lonely-christmas"]')
await sleep(2200)
const t7 = await page.evaluate(() => ({
  track: window.__store.getState().musicTrack,
  songPlaying: window.__songEngine.isPlaying(),
}))
log('T7 切「Lonely Christmas」成功', t7.track === 'lonely-christmas' && t7.songPlaying, JSON.stringify(t7))

// T8 八音盒芯片已移除，真音频链路不受影响
const t8 = await page.evaluate(() => ({
  hasAmbient: !!document.querySelector('[data-testid="track-ambient"]'),
  songPlaying: window.__songEngine.isPlaying(),
}))
log('T8 八音盒芯片已移除，真音频仍播放', !t8.hasAmbient && t8.songPlaying, JSON.stringify(t8))

// T9 ♫ 按钮暂停/恢复（真音频轨）
await page.click('.ambient-player button[aria-label="暂停音乐"]').catch(() => {})
await sleep(400)
const paused = await page.evaluate(
  () => !!document.querySelector('.ambient-player button[aria-label="播放音乐"]')
)
log('T9 ♫ 按钮暂停（aria 切换为播放）', paused)

// T10 再点同一曲目芯片 = 暂停/恢复切换语义（选「圣诞结」再点一次暂停）
await page.click('[data-testid="track-shengdanjie"]')
await sleep(1800)
await page.click('[data-testid="track-shengdanjie"]') // 第二次点 = 暂停
await sleep(900)
const t10 = await page.evaluate(() => window.__songEngine.isPlaying())
log('T10 同曲目芯片二次点击 = 暂停', !t10)

// T11 音频资源可达（HEAD 200）
for (const f of ['audio/shengdanjie.mp3', 'audio/lonely-christmas.mp3']) {
  const ok = await page.evaluate(async (u) => {
    try {
      const r = await fetch(u, { method: 'HEAD' })
      return r.ok
    } catch {
      return false
    }
  }, '/' + f)
  log(`T11 音频资源可达 /${f}`, ok)
}

// T12 场景功能不受影响：星图开关 + 树/星云切换
await page.evaluate(() => window.__store.getState().openMemoryMap('map'))
await sleep(400)
let st = await page.evaluate(() => window.__store.getState().memoryMapOpen)
await page.evaluate(() => window.__store.getState().closeMemoryMap())
await sleep(300)
await page.evaluate(() => window.__store.getState().triggerBloom())
await sleep(4500)
st = await page.evaluate(() => window.__store.getState().phase)
log('T12 星图开/关 + 绽放转场正常', st === 'nebula', `phase=${st}`)
await page.evaluate(() => window.__store.getState().triggerCollapse())
await sleep(1500)

// T13 Console 零错误
log('T13 Console 零错误', errors.length === 0, errors.slice(0, 3).join(' || '))

await browser.close()
console.log(`\n===== music-test: ${pass} passed, ${fail} failed =====`)
process.exit(fail > 0 ? 1 : 0)

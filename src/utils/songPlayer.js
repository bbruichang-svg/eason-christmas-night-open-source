/**
 * 真音频播放引擎（圣诞结 / Lonely Christmas）：
 * Audio 元素 → MediaElementSource → AnalyserNode（取低频能量） → master Gain → 输出。
 * 由 MusicPlayer 组件调度，切歌时先 pause 旧音频再 play 新音频。
 *
 * 设计要点：
 * - 遵守自动播放限制：play() 仅在用户手势回调中调用（内部 resume AudioContext）
 * - 淡入淡出统一走 master gain ramp，避免声音截断
 * - getBassEnergy() 供 Scene 每帧读取：低频段（~0-250Hz）均一化到 0..1，驱动树体暖光呼吸
 * - 循环播放：氛围场景不中断
 */

const FFT_SIZE = 64
// fftSize 64 → 32 个 bin（每 bin ≈ 689Hz @44.1k）；低频（鼓/贝斯）集中在前 1-2 bins
const BASS_BINS = 2

function createSongEngine() {
  let ctx = null
  let master = null
  let analyser = null
  let freqData = null
  let audio = null
  let currentUrl = null

  function ensure() {
    if (ctx) return
    ctx = new (window.AudioContext || window.webkitAudioContext)()
    master = ctx.createGain()
    master.gain.value = 0
    analyser = ctx.createAnalyser()
    analyser.fftSize = FFT_SIZE
    analyser.smoothingTimeConstant = 0.82
    freqData = new Uint8Array(analyser.frequencyBinCount)
    analyser.connect(master)
    master.connect(ctx.destination)
  }

  function ensureAudio(url) {
    if (!audio) {
      audio = new Audio()
      audio.loop = true
      audio.preload = 'auto'
      audio.crossOrigin = 'anonymous'
      ctx.createMediaElementSource(audio).connect(analyser)
    }
    if (currentUrl !== url) {
      audio.src = url
      currentUrl = url
    }
  }

  function ramp(target, dur) {
    const g = master.gain
    g.cancelScheduledValues(ctx.currentTime)
    g.setValueAtTime(Math.max(g.value, 0.0001), ctx.currentTime)
    g.linearRampToValueAtTime(Math.max(target, 0.0001), ctx.currentTime + dur)
  }

  return {
    /** 播放指定曲目（url 来自 songs.js audio 字段） */
    async play(url, vol, muted) {
      ensure()
      ensureAudio(url)
      await ctx.resume()
      if (audio.paused) {
        try {
          await audio.play()
        } catch {
          return false // 资源缺失等异常：交由调用方回退
        }
      }
      ramp(muted ? 0 : vol * 0.72, 0.6)
      return true
    },
    async pause() {
      if (!ctx || !audio) return
      ramp(0, 0.45)
      setTimeout(() => {
        if (audio && !audio.paused && master.gain.value < 0.02) audio.pause()
      }, 500)
    },
    setLevel(vol, muted, active) {
      if (!ctx || !active || ctx.state !== 'running') return
      ramp(muted ? 0 : vol * 0.72, 0.25)
    },
    /** 低频能量 0..1（Scene 每帧读取；未激活时恒 0） */
    getBassEnergy() {
      if (!ctx || !audio || audio.paused || ctx.state !== 'running') return 0
      analyser.getByteFrequencyData(freqData)
      let sum = 0
      for (let i = 0; i < BASS_BINS; i++) sum += freqData[i]
      return Math.min(1, (sum / BASS_BINS / 255) * 1.6) // 1.6 增益补偿低频 bin 平均偏低
    },
    isPlaying() {
      return !!(ctx && audio && !audio.paused && ctx.state === 'running')
    },
    dispose() {
      if (audio) {
        audio.pause()
        audio.src = ''
        audio = null
      }
      ctx?.close()
      ctx = null
      master = null
      analyser = null
      currentUrl = null
    },
  }
}

/** 模块级单例：Scene 的 useFrame 直接读取低频能量，不经过 React 状态（避免重渲染） */
export const songEngine = createSongEngine()

// 测试钩子（与 window.__store / __anim 同模式）
if (typeof window !== 'undefined') window.__songEngine = songEngine

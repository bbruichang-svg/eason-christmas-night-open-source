import { useRef, useState, useEffect, useCallback } from 'react'
import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision'
import { useStore } from '../store'

const WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.15/wasm'
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task'

const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
]

function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

/** 手势判定：Open Palm / Closed Fist */
function analyzeGesture(lm) {
  const wrist = lm[0]
  const palm = lm[9] // 掌心
  let extended = 0
  const fingerPairs = [
    [8, 6],
    [12, 10],
    [16, 14],
    [20, 18],
  ]
  for (const [tip, pip] of fingerPairs) {
    if (dist(lm[tip], wrist) > dist(lm[pip], wrist) * 1.1) extended++
  }
  // 拇指：指尖远离小指根
  const thumbExt = dist(lm[4], lm[17]) > dist(lm[2], lm[17]) * 1.1
  const total = extended + (thumbExt ? 1 : 0)

  if (total >= 4) return 'open'
  if (extended <= 1) {
    const palmR = dist(wrist, palm) || 0.001
    const avg =
      (dist(lm[8], palm) + dist(lm[12], palm) + dist(lm[16], palm) + dist(lm[20], palm)) / 4
    if (avg < palmR * 1.05) return 'fist'
  }
  return 'none'
}

let landmarkerPromise = null

function loadLandmarker(delegate = 'GPU') {
  if (delegate === 'GPU' && landmarkerPromise) return landmarkerPromise
  const create = async () => {
    const vision = await FilesetResolver.forVisionTasks(WASM_URL)
    return await HandLandmarker.createFromOptions(vision, {
      baseOptions: { modelAssetPath: MODEL_URL, delegate },
      runningMode: 'VIDEO',
      numHands: 1,
    })
  }
  if (delegate === 'GPU') {
    // GPU delegate 失败 → CPU 重试
    landmarkerPromise = create().catch(create)
  }
  return create()
}

export default function HandTracker() {
  const videoRef = useRef(null)
  const canvasRef = useRef(null)
  const [status, setStatus] = useState('idle') // idle | loading | running | error
  const [errorMsg, setErrorMsg] = useState('')
  const cameraPanelOpen = useStore((s) => s.cameraPanelOpen)
  const cameraOn = useStore((s) => s.cameraOn)
  const gesture = useStore((s) => s.gesture)
  const streamRef = useRef(null)
  const landmarkerRef = useRef(null)
  const rafRef = useRef(0)
  const lastVideoTime = useRef(-1)

  // 手势防抖与滑动检测状态
  const candidate = useRef({ gesture: 'none', count: 0 })
  const confirmed = useRef('none')
  const palmHistory = useRef([]) // {t, x}
  const lastPageRef = useRef(0)
  const detectErrs = useRef(0) // 连续检测报错计数（GPU 失效时自动降级 CPU）
  const switchingRef = useRef(false)
  const handSeenRef = useRef(false)
  const [handSeen, setHandSeen] = useState(false) // 最近是否检测到手（诊断显示）

  const stopCamera = useCallback(() => {
    cancelAnimationFrame(rafRef.current)
    trackRef.current = null
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null
    if (videoRef.current) videoRef.current.srcObject = null
    useStore.getState().setCameraOn(false)
    useStore.getState().setGesture('none')
    handSeenRef.current = false
    setHandSeen(false)
    setTrackMuted(false)
    setStatus('idle')
  }, [])

  const handleGesture = useCallback((gesture, palmX) => {
    const store = useStore.getState()
    const now = Date.now() // 与 store.gestureActionAt（Date.now）同一时间基准
    const { phase } = store

    // 提交手势到状态（供 UI 显示）
    if (gesture !== confirmed.current) {
      confirmed.current = gesture
      store.setGesture(gesture)
      // 动作触发（仅相位切换手势；3s 冷却防止连续误触）
      const cooled = now - (store.gestureActionAt || 0) > 3000
      if (cooled) {
        if (gesture === 'open' && phase === 'tree') store.triggerBloom()
        if (gesture === 'fist' && phase === 'nebula') store.triggerCollapse()
      }
    }

    // Open Palm 左右挥动翻页（仅星云形态）
    if (gesture === 'open' && phase === 'nebula') {
      palmHistory.current.push({ t: now, x: palmX })
      palmHistory.current = palmHistory.current.filter((h) => now - h.t < 600)
      const hist = palmHistory.current
      if (hist.length >= 2) {
        const dx = palmX - hist[0].x
        if (Math.abs(dx) > 0.2 && now - lastPageRef.current > 900) {
          // 原始坐标 → 镜像显示语义：dx 负 = 用户向右挥
          store.rotateRing(dx < 0 ? 1 : -1)
          lastPageRef.current = now
          palmHistory.current = []
        }
      }
    }
  }, [])

  const detectLoop = useCallback(() => {
    const video = videoRef.current
    const landmarker = landmarkerRef.current
    if (!video || !landmarker || video.readyState < 2) {
      rafRef.current = requestAnimationFrame(detectLoop)
      return
    }
    if (video.currentTime !== lastVideoTime.current) {
      lastVideoTime.current = video.currentTime
      try {
        const results = landmarker.detectForVideo(video, performance.now())
        const canvas = canvasRef.current
        if (canvas) {
          const ctx = canvas.getContext('2d')
          ctx.clearRect(0, 0, canvas.width, canvas.height)
          if (results.landmarks && results.landmarks.length > 0) {
            detectErrs.current = 0
            if (!handSeenRef.current) {
              handSeenRef.current = true
              setHandSeen(true)
            }
            const lm = results.landmarks[0]
            // 画关键点与连线
            ctx.fillStyle = '#7fd7ff'
            ctx.strokeStyle = 'rgba(255,255,255,0.7)'
            ctx.lineWidth = 1.5
            for (const [a, b] of HAND_CONNECTIONS) {
              ctx.beginPath()
              ctx.moveTo(lm[a].x * canvas.width, lm[a].y * canvas.height)
              ctx.lineTo(lm[b].x * canvas.width, lm[b].y * canvas.height)
              ctx.stroke()
            }
            for (const p of lm) {
              ctx.beginPath()
              ctx.arc(p.x * canvas.width, p.y * canvas.height, 2.2, 0, Math.PI * 2)
              ctx.fill()
            }
            // 手势判定 + 防抖
            const g = analyzeGesture(lm)
            if (g === candidate.current.gesture) {
              candidate.current.count++
            } else {
              candidate.current = { gesture: g, count: 1 }
            }
            if (candidate.current.count >= 4) {
              handleGesture(g, lm[9].x)
            }
          } else {
            if (handSeenRef.current) {
              handSeenRef.current = false
              setHandSeen(false)
            }
            candidate.current.count = 0
            if (confirmed.current !== 'none') {
              confirmed.current = 'none'
              useStore.getState().setGesture('none')
            }
          }
        }
      } catch {
        // 检测单帧失败忽略，但连续失败（GPU delegate 半失效的典型表现）自动降级 CPU
        detectErrs.current++
        if (detectErrs.current > 60 && !switchingRef.current) {
          switchingRef.current = true
          loadLandmarker('CPU')
            .then((l) => {
              try {
                landmarkerRef.current?.close()
              } catch {
                /* ignore */
              }
              landmarkerRef.current = l
              detectErrs.current = 0
            })
            .catch(() => {})
            .finally(() => {
              switchingRef.current = false
            })
        }
      }
    }
    rafRef.current = requestAnimationFrame(detectLoop)
  }, [handleGesture])

  const [devices, setDevices] = useState([]) // 可用摄像头列表（授权后才有名称）
  const [deviceId, setDeviceId] = useState('')
  const [trackMuted, setTrackMuted] = useState(false) // 视频轨道无信号（被占用/物理遮挡）
  const trackRef = useRef(null)

  const startCamera = useCallback(
    async (devId) => {
      const useId = devId ?? deviceId
      setStatus('loading')
      setErrorMsg('')
      setTrackMuted(false)
      try {
        const video = useId
          ? { deviceId: { exact: useId }, width: 640, height: 480 }
          : { width: 640, height: 480, facingMode: 'user' }
        const stream = await navigator.mediaDevices.getUserMedia({ video, audio: false })
        streamRef.current = stream
        videoRef.current.srcObject = stream
        await videoRef.current.play()
        // 视频轨道信号检测：被其他程序占用 / 镜头物理遮挡时 track 会静音
        trackRef.current = stream.getVideoTracks()[0]
        setTrackMuted(trackRef.current.muted)
        trackRef.current.addEventListener('mute', () => setTrackMuted(true))
        trackRef.current.addEventListener('unmute', () => setTrackMuted(false))
        landmarkerRef.current = await loadLandmarker()
        setStatus('running')
        useStore.getState().setCameraOn(true)
        rafRef.current = requestAnimationFrame(detectLoop)
        // 授权后枚举摄像头，供用户切换
        try {
          const ds = await navigator.mediaDevices.enumerateDevices()
          setDevices(ds.filter((d) => d.kind === 'videoinput'))
        } catch {
          /* ignore */
        }
      } catch (err) {
        streamRef.current?.getTracks().forEach((t) => t.stop())
        streamRef.current = null
        setStatus('error')
        if (err?.name === 'NotAllowedError') {
          setErrorMsg('摄像头权限被拒绝，可在浏览器地址栏重新授权')
        } else if (err?.name === 'NotFoundError') {
          setErrorMsg('未检测到摄像头设备')
        } else if (err?.name === 'NotReadableError') {
          setErrorMsg('摄像头被其他程序占用，请关闭后重试')
        } else {
          setErrorMsg('手势模块加载失败（需联网加载模型），可用鼠标交互替代')
        }
      }
    },
    [detectLoop, deviceId]
  )

  useEffect(() => {
    return () => {
      cancelAnimationFrame(rafRef.current)
      streamRef.current?.getTracks().forEach((t) => t.stop())
    }
  }, [])

  return (
    <div className="pointer-events-auto fixed right-4 top-16 z-20 md:top-20">
      {/* 收起态：仅一个 36px 图标入口（默认隐藏预览，点击展开） */}
      {!cameraPanelOpen && (
        <button
          onClick={() => useStore.getState().setCameraPanelOpen(true)}
          className="relative flex h-9 w-9 items-center justify-center rounded-full border border-[#56D0DC]/20 bg-[#102038]/70 text-sm text-[#A9B4D0] backdrop-blur-md transition hover:text-[#E6EEF5]"
          aria-label="展开手势摄像头"
        >
          📷
          {cameraOn && (
            <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-[#56D0DC]" />
          )}
        </button>
      )}

      {/* 展开态：完整摄像头面板 */}
      {cameraPanelOpen && (
        <div className="glass w-44 rounded-2xl p-2.5 shadow-lg">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[9px] tracking-[0.2em] text-[#A9B4D0]/70">GESTURE</span>
            <button
              onClick={() => useStore.getState().setCameraPanelOpen(false)}
              className="text-xs text-[#A9B4D0]/70 transition hover:text-[#E6EEF5]"
              aria-label="收起面板"
            >
              ✕
            </button>
          </div>
          <div className="relative mb-2 h-32 w-full overflow-hidden rounded-xl bg-black/50">
            <video
              ref={videoRef}
              playsInline
              muted
              className="h-full w-full scale-x-[-1] object-cover"
              style={{ opacity: status === 'running' ? 1 : 0.25 }}
            />
            <canvas
              ref={canvasRef}
              width={176}
              height={128}
              className="absolute inset-0 h-full w-full scale-x-[-1]"
            />
            {status !== 'running' && (
              <div className="absolute inset-0 flex items-center justify-center text-[11px] text-white/70">
                {status === 'loading' ? '加载手势模型…' : status === 'error' ? '手势不可用' : '摄像头未开启'}
              </div>
            )}
          </div>
          {/* 手势实时反馈 */}
          <div className="mb-1.5 flex items-center justify-between px-0.5 text-[10px] text-[#A9B4D0]/80">
            <span>手势</span>
            <span className={gesture === 'none' ? 'opacity-50' : 'font-medium text-[#56D0DC]'}>
              {gesture === 'open' ? '✋ OPEN' : gesture === 'fist' ? '✊ FIST' : '—'}
            </span>
          </div>
          {status === 'running' && (
            <div className="mb-1.5 flex items-center justify-between px-0.5 text-[10px] text-[#A9B4D0]/80">
              <span>检测</span>
              {trackMuted ? (
                <span className="font-medium text-[#C77C78]">⚠ 无信号</span>
              ) : handSeen ? (
                <span className="font-medium text-[#56D0DC]">● 已识别到手</span>
              ) : (
                <span className="opacity-50">○ 画面中无手</span>
              )}
            </div>
          )}
          {status === 'running' && trackMuted && (
            <p className="mb-1.5 text-[10px] leading-tight text-[#C77C78]/90">
              摄像头画面无信号：可能被其他程序占用、镜头被物理遮挡，或当前是虚拟摄像头。
              {devices.length > 1 && ' 试试下方切换摄像头。'}
            </p>
          )}
          {status === 'running' && devices.length > 1 && (
            <select
              value={deviceId}
              onChange={(e) => {
                setDeviceId(e.target.value)
                stopCamera()
                setTimeout(() => startCamera(e.target.value), 150)
              }}
              className="mb-1.5 w-full rounded-lg border border-white/10 bg-[#102038] px-1.5 py-1 text-[10px] text-[#A9B4D0] outline-none"
              title="切换摄像头"
            >
              {devices.map((d, i) => (
                <option key={d.deviceId || i} value={d.deviceId}>
                  {d.label || `摄像头 ${i + 1}`}
                </option>
              ))}
            </select>
          )}
          <button
            onClick={() => (status === 'running' ? stopCamera() : startCamera())}
            disabled={status === 'loading'}
            className="w-full rounded-lg border border-[#56D0DC]/20 bg-white/5 px-2 py-1.5 text-xs font-medium tracking-wider text-[#E6EEF5]/90 transition hover:bg-white/10 disabled:opacity-50"
          >
            {status === 'running' ? 'CLOSE CAMERA' : status === 'loading' ? 'LOADING…' : 'OPEN CAMERA'}
          </button>
          {status === 'idle' && !errorMsg && (
            <p className="mt-1.5 text-[10px] leading-tight text-[#A9B4D0]/60">
              不开启摄像头也可用鼠标 / 触控完成全部操作
            </p>
          )}
          {errorMsg && <p className="mt-1.5 text-[10px] leading-tight text-[#C77C78]/90">{errorMsg}</p>}
        </div>
      )}
    </div>
  )
}

import { Suspense, Component, useMemo, useRef, useEffect, useState } from 'react'
import * as THREE from 'three'
import { useFrame, useThree } from '@react-three/fiber'
import { Stars, Sparkles, Environment, OrbitControls } from '@react-three/drei'
import { EffectComposer, Bloom, Vignette } from '@react-three/postprocessing'
import ChristmasTree from './ChristmasTree'
import PhotoWall from './PhotoWall'
import RecordingConstellation from './recording/RecordingConstellation'
import LyricHalo from './LyricHalo'
import { anim } from '../store'
import { songEngine } from '../utils/songPlayer'
import { IS_SMALL_SCREEN } from '../utils/geometry'

/**
 * 移动端自适应降级监测：进入场景 3 秒后采样 FPS，连续 3 秒低于 26fps 则关掉后期处理。
 * 只降不升（避免反复横跳），且只在移动端挂载；桌面端不参与。
 */
function AdaptiveQuality({ onDowngrade }) {
  const st = useRef({ warm: 0, window: 0, frames: 0, lowSeconds: 0, done: false })
  useFrame((_, delta) => {
    const s = st.current
    if (s.done) return
    s.warm += delta
    if (s.warm < 3) return
    s.window += delta
    s.frames += 1
    if (s.window >= 1) {
      const fps = s.frames / s.window
      s.lowSeconds = fps < 26 ? s.lowSeconds + s.window : 0
      s.window = 0
      s.frames = 0
      if (s.lowSeconds >= 3) {
        s.done = true
        onDowngrade()
      }
    }
  })
  return null
}

/**
 * 音乐 → 树体暖光联动：真音频播放时低频能量驱动树底暖金光呼吸（Sprint M）。
 * 独立附加灯，不动 ChristmasTree 现有灯光/粒子；未播放时强度恒 0（视觉零变化）。
 */
function MusicGlow() {
  const lightRef = useRef(null)
  const cur = useRef(0)
  useFrame((_, dt) => {
    const l = lightRef.current
    if (!l) return
    const target = songEngine.getBassEnergy() * 16 // 峰值附加强度
    // 指数平滑：鼓点起落自然，未播放时平滑归零
    cur.current += (target - cur.current) * Math.min(1, dt * 6)
    l.intensity = cur.current
    l.visible = cur.current > 0.05
  })
  return (
    <pointLight
      ref={lightRef}
      position={[4, 6, 5]}
      color="#C6A96B"
      intensity={0}
      distance={30}
      decay={2}
    />
  )
}

/** 背景渐变：树形态午夜蓝 → 星云形态蓝紫加深（统一时间轴 progress 驱动，无跳变） */
function BackgroundShift() {
  const scene = useThree((s) => s.scene)
  const pal = useMemo(
    () => ({
      a: new THREE.Color('#0B1020'),
      b: new THREE.Color('#141031'),
      tmp: new THREE.Color(),
    }),
    []
  )
  useFrame(() => {
    const p = Math.min(1, Math.max(0, anim.progress.value))
    pal.tmp.copy(pal.a).lerp(pal.b, p)
    if (scene.background && scene.background.isColor) scene.background.copy(pal.tmp)
    if (scene.fog) scene.fog.color.copy(pal.tmp)
  })
  return null
}

/** Environment 加载失败时静默降级为纯灯光照明 */
class EnvBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { failed: false }
  }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    if (this.state.failed) return null
    return this.props.children
  }
}

function Env() {
  return (
    <EnvBoundary>
      <Suspense fallback={null}>
        <Environment files="/hdri/potsdamer_platz_1k.hdr" />
      </Suspense>
    </EnvBoundary>
  )
}

/** 调试钩子：暴露默认 controls 给自动化测试（禁用后可自由摆相机截图） */
function ControlsHook() {
  const controls = useThree((s) => s.controls)
  useEffect(() => {
    window.__controls = controls
  }, [controls])
  return null
}

export default function Scene() {
  // prefers-reduced-motion：降低动态元素数量与速度
  const reducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  // 移动端自适应：默认保留后期处理，持续低帧时由 AdaptiveQuality 关闭（只降不升）
  const [postFx, setPostFx] = useState(true)
  // 调试钩子：供验收读取当前后期处理档位（与 window.__cam 等一致）
  useEffect(() => { window.__perf = { postFx, isMobile: IS_SMALL_SCREEN } }, [postFx])

  return (
    <>
      {/* Aurora Midnight 午夜蓝底，替代纯黑 */}
      <color attach="background" args={['#0B1020']} />
      <fog attach="fog" args={['#0B1020', 26, 72]} />

      {/* 环境光：午夜蓝底色氛围（略提强度护住大头仔贴图色彩） */}
      <ambientLight intensity={0.18} color="#5E6FA3" />
      {/* 顶部柔光：极光青主光 + 弱暖白补光 */}
      <spotLight
        position={[0, 16, 2]}
        angle={0.55}
        penumbra={0.8}
        intensity={110}
        color="#7CDDE8"
        distance={44}
        target-position={[0, 4, 0]}
      />

      <Env />

      {/* 背景层：极远景星点（几乎静止）→ 中景粒子（轻微视差）→ 近景光尘 */}
      <Stars
        radius={90}
        depth={50}
        count={reducedMotion ? 1200 : IS_SMALL_SCREEN ? 1500 : 3800}
        factor={3.2}
        saturation={0.25}
        fade
        speed={reducedMotion ? 0.2 : 0.5}
      />
      {/* 光尘层：中心抬升至树体中部、范围收拢（远离相机，避免近景大软斑） */}
      <Sparkles count={reducedMotion ? 60 : IS_SMALL_SCREEN ? 60 : 130} position={[0, 5.5, 0]} scale={[22, 14, 22]} size={1.7} speed={0.28} color="#C6A96B" opacity={0.5} />
      <Sparkles count={reducedMotion ? 30 : IS_SMALL_SCREEN ? 40 : 80} position={[0, 5.5, 0]} scale={[24, 15, 24]} size={2.2} speed={0.2} color="#DCE8F5" opacity={0.38} />
      {/* 星云辅助色：少量蓝紫光尘，仅点缀 */}
      <Sparkles count={IS_SMALL_SCREEN ? 15 : 30} position={[0, 4, 0]} scale={[20, 13, 20]} size={2.0} speed={0.18} color="#8B84C8" opacity={0.33} />

      {/* 移动端树粒子减半（桌面保持 5200） */}
      <ChristmasTree count={IS_SMALL_SCREEN ? 2400 : 5200} />
      <RecordingConstellation />
      <MusicGlow />
      <PhotoWall />
      <LyricHalo />
      <BackgroundShift />
      <ControlsHook />

      <OrbitControls
        makeDefault
        enablePan={false}
        target={[0, 4, 0]}
        minDistance={6}
        maxDistance={32}
        maxPolarAngle={Math.PI * 0.78}
        minPolarAngle={Math.PI * 0.15}
      />

      {/* 移动端帧率监测：持续低帧则关掉后期处理（只降不升），桌面端不挂载 */}
      {IS_SMALL_SCREEN && <AdaptiveQuality onDowngrade={() => setPostFx(false)} />}

      {/* 后期：光有层次而非发光最多 —— 中阈值 Bloom 保粒子清晰，星星/星光高亮区才有辉光
          multisampling 2：默认 8x MSAA 在核显上代价过高，2x 视觉差异极小
          移动端若被自适应判定为低帧则整块卸载，改用纯色背景+灯光 */}
      {postFx && (
        <EffectComposer multisampling={2}>
          <Bloom mipmapBlur intensity={0.7} luminanceThreshold={0.45} luminanceSmoothing={0.4} />
          <Vignette offset={0.26} darkness={0.4} />
        </EffectComposer>
      )}
    </>
  )
}

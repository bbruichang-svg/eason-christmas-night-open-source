import { useEffect } from 'react'
import { Canvas } from '@react-three/fiber'
import Scene from './components/Scene'
import UI from './components/UI'
import HandTracker from './components/HandTracker'
import { useStore } from './store'
import { CAMERA_CONFIG, IS_SMALL_SCREEN } from './utils/geometry'
import { trackEvent } from './utils/eventTracking'

/**
 * WebGL 上下文丢失自愈：微信等内置浏览器显存配额小，贴图超限时会丢上下文导致白屏。
 * preventDefault 允许浏览器恢复上下文；恢复后把全部贴图标脏让 three 重新上传。
 * 同时埋点到 localStorage，白屏能自证原因。
 */
function setupContextLostGuard(gl, scene) {
  const canvas = gl.domElement
  const tip = document.createElement('div')
  tip.textContent = IS_SMALL_SCREEN ? '画面显存不足，正在自动恢复…' : '图形上下文中断，正在自动恢复…'
  tip.style.cssText =
    'position:fixed;left:0;right:0;bottom:12vh;margin:0 auto;width:max-content;max-width:82%;' +
    'padding:10px 16px;background:rgba(10,16,32,.88);color:#dfe7ff;font-size:13px;' +
    'border-radius:10px;z-index:9999;opacity:0;pointer-events:none;transition:opacity .3s;text-align:center'
  document.body.appendChild(tip)

  const markAllTexturesDirty = () => {
    scene.traverse((obj) => {
      if (!obj.material) return
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
      mats.forEach((m) => {
        for (const k in m) {
          const v = m[k]
          if (v && v.isTexture) v.needsUpdate = true
        }
      })
    })
  }

  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault() // 关键：允许后续 webglcontextrestored
    tip.style.opacity = '1'
    trackEvent('webgl_context_lost', { smallScreen: IS_SMALL_SCREEN })
  })
  canvas.addEventListener('webglcontextrestored', () => {
    markAllTexturesDirty()
    tip.style.opacity = '0'
  })
}

// ?dpr=2 强制渲染倍率（视频导出用）：仅显式传参时生效，正常访问不受影响
const HD_DPR =
  typeof window !== 'undefined'
    ? Number(new URLSearchParams(window.location.search).get('dpr')) || null
    : null

export default function App() {
  // 启动加载记忆星星（幂等；含 Sprint 1 存量 null treePosition 的惰性迁移）
  useEffect(() => {
    useStore.getState().loadStars()
  }, [])

  return (
    <div className="fixed inset-0 bg-[#0B1020]">
      <Canvas
        dpr={[1, HD_DPR ?? (IS_SMALL_SCREEN ? 1 : 1.5)]}
        camera={{ position: CAMERA_CONFIG.position, fov: CAMERA_CONFIG.fov, near: 0.1, far: 200 }}
        onCreated={({ camera, scene, raycaster, gl }) => {
          // 调试钩子：供自动化测试定位相机/场景/射线（T10 点树选点用）
          window.__cam = camera
          window.__scene = scene
          window.__raycaster = raycaster
          setupContextLostGuard(gl, scene)
        }}
        onPointerMissed={() => {
          const s = useStore.getState()
          if (s.focusIndex >= 0) s.setFocusIndex(-1)
          if (s.lyricFocus) s.setLyricFocus(null) // 点空白退出歌词聚焦
          // 点击空白清除挂件 hover/click 反馈
          s._clearOrnamentFx?.()
        }}
      >
        <Scene />
      </Canvas>
      <UI />
      {/* 摄像头手势在移动端为可选功能，小屏默认不加载 */}
      {!IS_SMALL_SCREEN && <HandTracker />}
    </div>
  )
}

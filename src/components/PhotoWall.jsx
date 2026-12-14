import { useEffect, useMemo, useRef, Suspense, Component } from 'react'
import * as THREE from 'three'
import { useFrame, useThree } from '@react-three/fiber'
import { useTexture } from '@react-three/drei'
import gsap from 'gsap'
import { anim, useStore, PHOTO_COUNT } from '../store'
import {
  photoSlot,
  photoHome,
  NEBULA_Y,
  PHOTO_BASE_SCALE,
  PHOTO_FOCUS_SCALE,
  TREE_CAMERA,
  NEBULA_CAMERA,
  IS_SMALL_SCREEN,
} from '../utils/geometry'
import ALBUMS from '../data/albums'
import { SONGS } from '../data/songs'

const MAX_PHOTO_W = 1.5
const MAX_PHOTO_H = 1.4

/** 纹理加载失败时静默降级（照片墙隐藏，其余场景正常） */
class TextureBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { failed: false, error: null }
  }
  static getDerivedStateFromError(error) {
    // 诊断日志：静默降级前先暴露真实错误
    console.error('[PhotoWall] TextureBoundary caught:', error)
    return { failed: true, error }
  }
  render() {
    return this.state.failed ? null : this.props.children
  }
}

function Photo({ index, texture }) {
  const groupRef = useRef()
  const innerRef = useRef()
  const frameMatRef = useRef()
  const photoMatRef = useRef()
  const backMatRef = useRef()
  const qParent = useMemo(() => new THREE.Quaternion(), []) // 环的世界四元数（临时复用）
  const setFocusIndex = useStore((s) => s.setFocusIndex)
  const phase = useStore((s) => s.phase)
  const focusIndex = useStore((s) => s.focusIndex)
  const focused = focusIndex === index
  const dimmed = focusIndex >= 0 && !focused

  // 按图片真实宽高比适配拍立得相框：照片区占卡片高 78-82%，底部留白 18-22%
  const imgW = texture.image?.width || 1
  const imgH = texture.image?.height || 1
  const aspect = imgW / imgH
  const [pw, ph] =
    aspect >= 1
      ? [MAX_PHOTO_W, MAX_PHOTO_W / aspect]
      : [MAX_PHOTO_H * aspect, MAX_PHOTO_H]
  const fw = pw + 0.14
  const fh = ph + 0.26
  const photoY = (fh - ph) / 2 - 0.06 // 底部留白大于顶部（拍立得样式）
  const slot = useMemo(() => photoSlot(index), [index])
  const home = useMemo(() => photoHome(index), [index])
  // 连续单环：所有封面统一基准尺寸，近大远小仅由透视产生
  const baseScale = PHOTO_BASE_SCALE

  useEffect(() => {
    texture.colorSpace = THREE.SRGBColorSpace
  }, [texture])

  // 初始隐藏在树心
  useEffect(() => {
    const g = groupRef.current
    if (!g) return
    g.position.set(home[0], home[1], home[2])
    g.scale.setScalar(0.0001)
  }, [home])

  // 阶段驱动的进出场动画（照片延迟进入轨道，收回时分层退场）
  useEffect(() => {
    const g = groupRef.current
    if (!g) return
    gsap.killTweensOf(g.position)
    gsap.killTweensOf(g.scale)

    if (phase === 'blooming') {
      // 延迟出现：星云先形成，照片随后进入轨道（900-1600ms 区间）
      gsap.to(g.position, {
        x: slot.pos[0],
        y: slot.pos[1],
        z: slot.pos[2],
        duration: 1.5,
        ease: 'power3.out',
        delay: 0.9 + index * 0.03,
      })
      gsap.to(g.scale, {
        x: 1, y: 1, z: 1,
        duration: 0.6,
        ease: 'back.out(1.6)',
        delay: 0.9 + index * 0.03,
      })
    } else if (phase === 'collapsing') {
      // 单环收回：按索引轻微错峰，不做跨层收口
      gsap.to(g.position, {
        x: home[0],
        y: home[1],
        z: home[2],
        duration: 1.0,
        ease: 'power2.in',
        delay: index * 0.015,
      })
      gsap.to(g.scale, {
        x: 0.0001, y: 0.0001, z: 0.0001,
        duration: 0.45,
        ease: 'power2.in',
        delay: 0.45 + index * 0.015,
      })
    } else if (phase === 'nebula') {
      // 兜底：贴图加载慢时照片可能在绽放开始后才挂载，
      // 此时已错过 blooming 分支 —— 直接就位并淡入，避免永远隐藏在树心
      const isHidden = g.scale.x < 0.01
      if (isHidden) {
        g.position.set(slot.pos[0], slot.pos[1], slot.pos[2])
        gsap.fromTo(
          g.scale,
          { x: 0.0001, y: 0.0001, z: 0.0001 },
          { x: 1, y: 1, z: 1, duration: 0.6, ease: 'back.out(1.6)', delay: 0.1 + index * 0.03 }
        )
      }
    } else if (phase === 'tree') {
      g.position.set(home[0], home[1], home[2])
      g.scale.setScalar(0.0001)
    }
  }, [phase, slot, home, index])

  // 聚焦 / 变暗：其他照片亮度降低 → 当前卡片放大；退出时带轻微回弹
  useEffect(() => {
    const g = innerRef.current
    if (!g) return
    gsap.killTweensOf(g.userData?.focusScale || {})
    const mats = [frameMatRef.current, photoMatRef.current, backMatRef.current]
    if (focused || dimmed) {
      mats.forEach((m) => {
        if (!m) return
        m.transparent = true
        gsap.to(m, { opacity: dimmed ? 0.22 : 1, duration: 0.35, ease: 'power2.out' })
      })
    } else {
      mats.forEach((m) => {
        if (!m) return
        gsap.to(m, { opacity: 1, duration: 0.3, ease: 'power2.out' })
      })
    }
  }, [focused, dimmed])

  // 星云形态悬浮上下浮动 + 微摆（聚焦时暂停，由聚焦位姿接管）
  useFrame((state) => {
    const inner = innerRef.current
    const outer = groupRef.current
    if (!inner || !outer) return
    if (focused) {
      // 聚焦：卡片面向相机（世界坐标换算 —— 局部四元数需除掉环的世界旋转）
      const t = state.clock.elapsedTime
      const outer2 = outer
      outer2.updateWorldMatrix(true, false)
      outer2.getWorldQuaternion(qParent)
      inner.quaternion.copy(qParent.invert()).multiply(state.camera.quaternion)
      const baseY = outer.userData.focusY ?? NEBULA_Y + 1.4
      outer.position.y = baseY + Math.sin(t * 1.2) * 0.02
      return
    }
    if (phase === 'nebula' && focusIndex < 0) {
      const t = state.clock.elapsedTime
      inner.position.y = Math.sin(t * 0.8 + index * 1.7) * 0.09
      // 螺旋上升时靠中心的卡片没有前排遮挡，若仍按切线朝向会露出黑背面；
      // 统一做 billboard 面向相机，并保留轻微倾斜与摆动维持立体感
      outer.updateWorldMatrix(true, false)
      outer.getWorldQuaternion(qParent)
      inner.quaternion.copy(qParent.invert()).multiply(state.camera.quaternion)
      inner.rotateZ(slot.tilt * 0.6 + Math.sin(t * 0.5 + index) * 0.02)
    }
  })

  /** 点击聚焦：卡片从轨道移向相机前方并放大（世界坐标在外层组，450-700ms） */
  const focusToCamera = () => {
    const outer = groupRef.current
    const inner = innerRef.current
    const cam = useStore.getState()._camera
    if (!outer || !inner || !cam) return
    const camDir = cam.position.clone().setY(0).normalize()
    const worldTarget = camDir.multiplyScalar(6.5)
    // 目标是「世界坐标」，但卡片挂在旋转中的环上 —— 逆旋转回环局部坐标系
    const ringA = anim.ring.value
    const cosA = Math.cos(ringA)
    const sinA = Math.sin(ringA)
    const localX = worldTarget.x * cosA - worldTarget.z * sinA
    const localZ = worldTarget.x * sinA + worldTarget.z * cosA
    const baseY = NEBULA_Y + 1.4
    outer.userData.focusY = baseY
    gsap.killTweensOf(outer.position)
    gsap.to(outer.position, {
      x: localX,
      y: baseY,
      z: localZ,
      duration: 0.6,
      ease: 'power3.out',
    })
    gsap.to(inner.scale, {
      x: PHOTO_FOCUS_SCALE, y: PHOTO_FOCUS_SCALE, z: PHOTO_FOCUS_SCALE,
      duration: 0.6, ease: 'back.out(1.4)',
    })
    gsap.to(inner.rotation, { x: 0, y: 0, z: 0, duration: 0.6, ease: 'power3.out' })
  }

  /** 退出聚焦：反向执行 + 轻微惯性回弹（世界坐标回槽位，姿态复原到槽位朝向） */
  const unfocusFromCamera = () => {
    const outer = groupRef.current
    const inner = innerRef.current
    if (!outer || !inner) return
    gsap.killTweensOf(outer.position)
    gsap.to(outer.position, {
      x: slot.pos[0],
      y: slot.pos[1],
      z: slot.pos[2],
      duration: 0.55,
      ease: 'power3.inOut',
    })
    gsap.to(inner.scale, {
      x: baseScale, y: baseScale, z: baseScale,
      duration: 0.55,
      ease: 'back.out(1.8)',
    })
    // 姿态复原：聚焦期间四元数被逐帧改写，退场时回到槽位朝向
    // 姿态不在这里还原：星云态 useFrame 每帧让卡片 billboard 面向相机（螺旋靠中心的卡片
    // 若按切线朝向会露黑背面）。这里若再写 inner.rotation 会与 billboard 打架。
  }

  useEffect(() => {
    if (focused) focusToCamera()
    else if (phase === 'nebula') unfocusFromCamera()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focused])

  return (
    <group ref={groupRef}>
      <group
        ref={innerRef}
        scale={baseScale}
        rotation={[slot.tilt, Math.PI / 2 - slot.theta, slot.tilt * 0.6]}
        onClick={(e) => {
          e.stopPropagation()
          // 拖动后不触发聚焦（拖动距离阈值过滤误触）
          if (useStore.getState().phase === 'nebula' && anim.drag.distance < 6) {
            setFocusIndex(index)
            // Stage B-1：星云粒子联动 —— 记录命中点世界坐标并触发独立 pulse
            // （action 内 copy 进共享 Vector3，不保存 R3F 事件临时引用）
            useStore.getState().triggerAlbumPulse(e.point)
          }
        }}
        onPointerOver={() => {
          document.body.style.cursor = 'pointer'
          // Photo Hover：轻微放大 + 亮度提升
          const g = innerRef.current
          if (g && focusIndex < 0 && phase === 'nebula') {
            gsap.to(g.scale, { x: baseScale * 1.08, y: baseScale * 1.08, z: baseScale * 1.08, duration: 0.24, ease: 'power2.out' })
            ;[frameMatRef.current, photoMatRef.current].forEach(
              (m) => m && gsap.to(m.color, { r: 1.35, g: 1.35, b: 1.35, duration: 0.25, overwrite: 'auto' })
            )
          }
        }}
        onPointerOut={() => {
          document.body.style.cursor = 'auto'
          const g = innerRef.current
          if (g && focusIndex < 0 && phase === 'nebula') {
            gsap.to(g.scale, { x: baseScale, y: baseScale, z: baseScale, duration: 0.24, ease: 'power2.out' })
            ;[frameMatRef.current, photoMatRef.current].forEach(
              (m) => m && gsap.to(m.color, { r: 1, g: 1, b: 1, duration: 0.25, overwrite: 'auto' })
            )
          }
        }}
      >
        {/* 拍立得暖纸白相框（柔和边框，不叠加强阴影） */}
        <mesh>
          <planeGeometry args={[fw, fh]} />
          <meshStandardMaterial
            ref={frameMatRef}
            color="#E6EEF5"
            roughness={0.88}
            metalness={0}
            side={THREE.DoubleSide}
          />
        </mesh>
        {/* 照片面（前置防 z-fighting，拍立得底部留白） */}
        <mesh position={[0, photoY, 0.012]}>
          <planeGeometry args={[pw, ph]} />
          <meshBasicMaterial ref={photoMatRef} map={texture} side={THREE.DoubleSide} toneMapped={false} />
        </mesh>
        {/* 深色背面支撑防穿透：夜空深蓝哑光（P1-1：原暗绿 #0d1f18 与夜空底色冲突形成视觉噪音） */}
        <mesh position={[0, 0, -0.006]}>
          <planeGeometry args={[fw, fh]} />
          <meshStandardMaterial ref={backMatRef} color="#111C33" roughness={0.95} side={THREE.DoubleSide} />
        </mesh>
      </group>
    </group>
  )
}

function PhotoRing() {
  const ringRef = useRef()

  // 星云态慢速自动旋转：Focus 时停止；拖动/惯性/补间进行中时让位（不叠加打架）
  useFrame((state, delta) => {
    if (!ringRef.current) return
    const { phase, focusIndex } = useStore.getState()
    const userBusy = gsap.isTweening(anim.ring) || anim.drag.active || Math.abs(anim.drag.vel) > 0.05
    if (phase === 'nebula' && focusIndex < 0 && !userBusy) {
      anim.ring.value += 0.06 * Math.min(delta, 0.05) // 约 105s/圈，缓慢漂移
    }
    ringRef.current.rotation.y = anim.ring.value
  })

  return (
    // 轨道整体轻微倾斜，避免平整二维圆环的观感；内层 group 承担旋转
    <group rotation={[0.07, 0, 0.03]}>
      <group ref={ringRef}>
        {ALBUMS.map((album, i) => (
          <TextureBoundary key={i}>
            <Suspense fallback={null}>
              {/* 小屏用 512px WebP 缩略图：降低 GPU 显存（微信内置浏览器易因显存超限崩上下文） */}
              <PhotoWithTexture
                url={IS_SMALL_SCREEN && album.thumb ? album.thumb : album.url}
                index={i}
              />
            </Suspense>
          </TextureBoundary>
        ))}
      </group>
    </group>
  )
}

/** 单张贴图加载器：useTexture 一次只加载一个 URL，失败时仅该卡片隐藏 */
function PhotoWithTexture({ url, index }) {
  const texture = useTexture(url)
  return <Photo index={index} texture={texture} />
}

/** 拖动旋转照片环（Pointer 事件统一鼠标/触摸）；星云态接管 OrbitControls 旋转，松手带惯性 */
function RingDrag() {
  const gl = useThree((s) => s.gl)
  const controls = useThree((s) => s.controls)
  const vel = useRef(0)
  const st = useRef({ down: false, x: 0, lastT: 0 })

  // 星云态（非聚焦）禁用轨道旋转，拖动改为控制照片环；其余状态恢复轨道
  useEffect(() => {
    const apply = (s) => {
      if (!controls) return
      controls.enableRotate = !(s.phase === 'nebula' && s.focusIndex < 0)
    }
    apply(useStore.getState())
    return useStore.subscribe(apply)
  }, [controls])

  useEffect(() => {
    const el = gl.domElement
    const onDown = (e) => {
      const s = useStore.getState()
      anim.drag.active = false
      anim.drag.distance = 0
      anim.drag.vel = 0
      if (s.phase !== 'nebula' || s.focusIndex >= 0) return
      if (e.pointerType === 'mouse' && e.button !== 0) return
      st.current.down = true
      st.current.x = e.clientX
      st.current.lastT = performance.now()
      vel.current = 0
    }
    const onMove = (e) => {
      const s = st.current
      if (!s.down) return
      const now = performance.now()
      const dx = e.clientX - s.x
      s.x = e.clientX
      const dt = Math.max(1, now - s.lastT)
      s.lastT = now
      anim.ring.value += dx * 0.0062
      vel.current = vel.current * 0.72 + dx * 0.0062 * (1000 / dt) * 0.28
      anim.drag.distance += Math.abs(dx)
      anim.drag.active = anim.drag.distance > 4
      anim.drag.vel = vel.current
    }
    const onUp = () => {
      st.current.down = false // 惯性衰减交给 useFrame
    }
    el.addEventListener('pointerdown', onDown)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    return () => {
      el.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
    }
  }, [gl])

  // 松手惯性：速度指数衰减，低速后归还给自动漂移
  useFrame((_, delta) => {
    if (st.current.down) return
    const s = useStore.getState()
    if (s.phase !== 'nebula' || s.focusIndex >= 0) {
      vel.current = 0
      anim.drag.active = false
      anim.drag.vel = 0
      return
    }
    if (Math.abs(vel.current) > 0.02) {
      anim.ring.value += vel.current * Math.min(delta, 0.05)
      vel.current *= Math.pow(0.12, Math.min(delta, 0.05))
      anim.drag.vel = vel.current
    } else if (anim.drag.active) {
      anim.drag.active = false
      anim.drag.vel = 0
    }
  })
  return null
}

/** 相机聚焦辅助：聚焦时轻微推近，退出复原（背景保持低速活着） */
function CameraRig() {
  const focusIndex = useStore((s) => s.focusIndex)
  const phase = useStore((s) => s.phase)
  const camera = useThree((s) => s.camera)
  const controls = useThree((s) => s.controls)
  // 记录上一帧是否处于聚焦态：推近只在「非聚焦 → 聚焦」那一刻执行一次。
  // 否则专辑间切换（focusIndex 17→16）会重复乘 0.8，相机逐次贴脸、聚焦卡被放大裁切。
  const wasFocused = useRef(false)
  // 进入聚焦前的场景相机（位置/FOV/target），退出时原样返回
  const preFocus = useRef(null)
  const fovTween = useRef(null)

  // 把相机暴露给 Photo 组件做聚焦位姿计算
  useEffect(() => {
    useStore.setState({ _camera: camera })
  }, [camera])

  useEffect(() => {
    if (!controls) return
    const isFocused = focusIndex >= 0
    const wasFocusedBefore = wasFocused.current
    const enteringFocus = isFocused && !wasFocusedBefore
    const exitingFocus = !isFocused && wasFocusedBefore
    wasFocused.current = isFocused

    gsap.killTweensOf(camera.position)
    gsap.killTweensOf(controls.target)
    fovTween.current?.kill()

    const tweenTo = (dest, duration) => {
      const [x, y, z] = dest.position
      const [tx, ty, tz] = dest.target || [0, 4, 0]
      const close = camera.position.distanceTo(new THREE.Vector3(x, y, z)) < 0.05 &&
        Math.abs(camera.fov - dest.fov) < 0.05 &&
        controls.target.distanceTo(new THREE.Vector3(tx, ty, tz)) < 0.05
      if (close) return
      gsap.to(camera.position, {
        x, y, z,
        duration,
        ease: 'power2.inOut',
        onUpdate: () => controls.update(),
      })
      gsap.to(controls.target, {
        x: tx, y: ty, z: tz,
        duration,
        ease: 'power2.inOut',
        onUpdate: () => controls.update(),
        onComplete: () => {
          controls.enabled = true
        },
      })
      if (Math.abs(camera.fov - dest.fov) > 0.05) {
        const state = { fov: camera.fov }
        fovTween.current = gsap.to(state, {
          fov: dest.fov,
          duration,
          ease: 'power2.inOut',
          onUpdate: () => {
            camera.fov = state.fov
            camera.updateProjectionMatrix()
          },
        })
      }
    }

    if (enteringFocus) {
      // 记录进入前的场景相机，退出时原样返回
      preFocus.current = {
        position: camera.position.toArray(),
        fov: camera.fov,
        target: controls.target.toArray(),
      }
      // 卡片自己飞向中心；相机只轻微推近增强沉浸感（仅进入聚焦时一次，切换专辑不重复）
      gsap.to(camera.position, {
        x: camera.position.x * 0.8,
        y: 5.4,
        z: camera.position.z * 0.8,
        duration: 0.9,
        ease: 'power2.inOut',
        onUpdate: () => controls.update(),
      })
    } else if (isFocused) {
      // 已在聚焦态内切换专辑：相机保持不动，由卡片自己飞向新焦点
      return
    } else if (exitingFocus && preFocus.current && phase === 'nebula') {
      // 正常退出聚焦：回到进入前的位置（含用户此前的缩放/旋转）
      tweenTo({ ...preFocus.current, target: preFocus.current.target }, 1.1)
    } else {
      // TREE ↔ NEBULA / 收树流程：按 phase 在两套配置间平滑过渡
      const toTree = phase === 'tree' || phase === 'collapsing'
      const dest = toTree ? TREE_CAMERA : NEBULA_CAMERA
      // 绽放 2.55s / 收树 2.0s，相机动画略短于状态机，避免二次补间
      tweenTo({ position: dest.position, fov: dest.fov }, toTree ? 1.8 : 2.2)
    }
    if (exitingFocus) preFocus.current = null
  }, [focusIndex, phase, camera, controls])

  // 开场运镜（每次页面加载仅一次）：拉近树面 → 停留观察「大头仔」挂件 → 拉回默认树景。
  // 用户提前触发绽放时，上方 phase effect 的 killTweensOf 会中断本序列并接管相机；
  // tweenTo 的 onComplete 会重新 enable controls，不会出现控件永久锁死。
  const introDone = useRef(false)
  useEffect(() => {
    if (introDone.current || !controls || !camera) return
    introDone.current = true
    controls.enabled = false
    const seq = gsap.timeline({
      onComplete: () => { controls.enabled = true },
    })
    // 拉近：默认树景 → 贴近树面挂件层（大头仔球/圆卡最密集的 y≈4 一带）
    seq.to(camera.position, {
      x: 2.4, y: 4.1, z: 8.6, duration: 2.2, ease: 'power2.inOut',
      onUpdate: () => controls.update(),
    }, 0)
    seq.to(controls.target, {
      x: 0, y: 4.0, z: 0, duration: 2.2, ease: 'power2.inOut',
      onUpdate: () => controls.update(),
    }, 0)
    // 停留观察：缓慢横移扫过挂件
    seq.to(camera.position, {
      x: -1.8, duration: 4.6, ease: 'sine.inOut',
      onUpdate: () => controls.update(),
    })
    // 拉回默认树景
    seq.to(camera.position, {
      x: 0, y: 5, z: 18, duration: 2.0, ease: 'power2.inOut',
      onUpdate: () => controls.update(),
    })
    seq.to(controls.target, {
      x: 0, y: 4, z: 0, duration: 2.0, ease: 'power2.inOut',
      onUpdate: () => controls.update(),
    }, '-=2.0')
    return () => {
      seq.kill()
      controls.enabled = true
    }
  }, [camera, controls])

  // ESC 退出聚焦（歌词聚焦优先，两态互斥）；←/→ 聚焦态切换照片/歌词聚焦态切歌、星云态旋转照片环
  useEffect(() => {
    const onKey = (e) => {
      const s = useStore.getState()
      if (e.key === 'Escape') {
        if (s.lyricFocus) s.setLyricFocus(null)
        else s.setFocusIndex(-1)
      } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        const dir = e.key === 'ArrowRight' ? 1 : -1
        if (s.lyricFocus) {
          const i = SONGS.findIndex((x) => x.id === s.lyricSongId)
          s.setLyricSongId(SONGS[(i + dir + SONGS.length) % SONGS.length].id)
        } else if (s.focusIndex >= 0) {
          s.setFocusIndex((s.focusIndex + dir + PHOTO_COUNT) % PHOTO_COUNT)
        } else if (s.phase === 'nebula') {
          s.rotateRing(dir)
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return null
}

export default function PhotoWall() {
  return (
    <>
      <PhotoRing />
      <CameraRig />
      <RingDrag />
    </>
  )
}

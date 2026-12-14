import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import { SESSIONS, sessionStatus } from '../../data/recordingSessions'
import { RECORDING_SLOTS } from '../../utils/recordingSlots'
import { useRecordingStore } from '../../store.recording'
import { useStore, anim } from '../../store'

/** Aurora Christmas 色彩体系（任务书 §4.7） */
const PALETTE = {
  aurora: new THREE.Color('#35C6C0'),
  ice: new THREE.Color('#9BDCF0'),
  nebula: new THREE.Color('#9B8BDE'),
  gold: new THREE.Color('#E8C98C'),
}

/** 日期状态 → 星色；recording 仅表示当天，不代表实时录制中 */
function statusColor(status) {
  if (status === 'recording') return PALETTE.gold
  if (status === 'completed') return PALETTE.nebula
  return PALETTE.ice
}

function RecordingStar({ session, slot }) {
  const groupRef = useRef(null)
  const coreRef = useRef(null)
  const glowRef = useRef(null)

  const selectedId = useRecordingStore((s) => s.selectedId)
  const pickedId = useRecordingStore((s) => s.pickedId)
  const hoverId = useRecordingStore((s) => s.hoverId)
  const setHover = useRecordingStore((s) => s.setHover)
  const selectSession = useRecordingStore((s) => s.selectSession)

  const phase = useStore((s) => s.phase)
  const focusIndex = useStore((s) => s.focusIndex)
  const flow = useStore((s) => s.flow)
  const lyricFocus = useStore((s) => s.lyricFocus)
  const memoryMapOpen = useStore((s) => s.memoryMapOpen)

  const baseColor = useMemo(() => statusColor(sessionStatus(session)), [session])
  const currentColor = useRef(baseColor.clone())
  const hoverCurrent = useRef(0)

  // 只允许树态 / 星云态、无聚焦、无流程/星图覆盖层时响应；
  // 拖拽（anim.drag.distance）超过阈值视为转环/转相机，不当作点击。
  const canInteract = () => {
    const s = useStore.getState()
    return (
      (s.phase === 'tree' || s.phase === 'nebula') &&
      s.focusIndex < 0 &&
      !s.flow &&
      !s.lyricFocus &&
      !s.memoryMapOpen &&
      anim.drag.distance < 6
    )
  }

  useFrame((state, dt) => {
    const g = groupRef.current
    if (!g) return
    const active = selectedId === session.id
    const picked = pickedId === session.id // Stage 2-B：PICK 只需轻微放大/增强光晕
    const hovered = hoverId === session.id
    const k = Math.min(1, dt * 8)

    // 轻微放大 / 光晕增强；未选中保持低亮度
    const targetScale = active ? 1.7 : picked ? 1.32 : hovered ? 1.3 : 1
    const s = g.scale.x + (targetScale - g.scale.x) * k
    g.scale.setScalar(s)

    hoverCurrent.current += ((hovered ? 1 : 0) - hoverCurrent.current) * k
    const target = active || picked ? PALETTE.gold : baseColor
    currentColor.current.lerp(target, k)
    if (coreRef.current) {
      coreRef.current.color.copy(currentColor.current)
      coreRef.current.opacity = active ? 1 : picked ? 0.96 : 0.82 + hoverCurrent.current * 0.18
    }
    if (glowRef.current) {
      glowRef.current.color.copy(currentColor.current)
      glowRef.current.opacity = active ? 0.3 : picked ? 0.2 : 0.06 + hoverCurrent.current * 0.12
    }

    // 极缓呼吸/浮动，不随 PhotoWall 的 anim.ring 旋转
    const t = state.clock.elapsedTime
    g.position.y = slot.position[1] + Math.sin(t * 0.6 + slot.index * 1.7) * 0.055
  })

  const handlers = {
    onClick(e) {
      if (!canInteract()) return
      e.stopPropagation() // 不穿透到 TreeProxy / PhotoWall，也不触发 Canvas onPointerMissed
      selectSession(session.id)
    },
    onPointerOver(e) {
      if (!canInteract()) return
      e.stopPropagation()
      setHover(session.id)
      document.body.style.cursor = 'pointer'
    },
    onPointerOut(e) {
      e.stopPropagation()
      setHover(null)
      document.body.style.cursor = 'auto'
    },
  }

  return (
    <group ref={groupRef} position={slot.position} {...handlers}>
      {/* 核心星点 */}
      <mesh>
        <sphereGeometry args={[0.085, 12, 12]} />
        <meshBasicMaterial
          ref={coreRef}
          color={baseColor}
          transparent
          opacity={0.82}
          toneMapped={false}
          depthWrite={false}
        />
      </mesh>
      {/* 紧凑光晕：加色混合小半径球，避免形成大片灰白圆盘（HUD 感） */}
      <mesh>
        <sphereGeometry args={[0.26, 12, 12]} />
        <meshBasicMaterial
          ref={glowRef}
          color={baseColor}
          transparent
          opacity={0.06}
          blending={THREE.AdditiveBlending}
          toneMapped={false}
          depthWrite={false}
        />
      </mesh>
    </group>
  )
}

/**
 * 26 颗录音星：独立于 ChristmasTree / PhotoWall 的 scene-root Group。
 * 不修改粒子树生成算法、TreeStar、挂件或照片环的任何逻辑。
 */
export default function RecordingConstellation() {
  const phase = useStore((s) => s.phase)
  // 首页（树态）保持纯净：26 颗录音星只在点击圣诞树绽放后的星云态出现。
  // blooming 期间专辑仍在飞入，此时不显示，避免录音星抢在专辑前面。
  const visible = phase === 'nebula'

  useEffect(() => {
    if (typeof window !== 'undefined') window.__recordingSlots = RECORDING_SLOTS
  }, [])

  if (!visible) return null

  return (
    <group name="recording-constellation">
      {SESSIONS.map((session, i) => (
        <RecordingStar key={session.id} session={session} slot={RECORDING_SLOTS[i]} />
      ))}
    </group>
  )
}

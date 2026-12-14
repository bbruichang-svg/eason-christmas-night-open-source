import * as THREE from 'three'

/**
 * MemoryStarInstances：记忆星的纯实例层（每星一个 group）。
 * - 命中代理：透明稍大球（扩大 0.09 星体的点击热区）；HIDE 淡出后 group.visible=false，射线不可达
 * - 星体：八面体小星（明显小于树顶星 0.42）；材质 per-star（透明度/emissive 独立驱动，
 *   5 色各一份共享光晕 CanvasTexture —— 几何体 per-instance 但均为低面数 8×8/4 面，无性能热点）
 * - 交互 handlers 由 MemoryStarInteraction 工厂生成（闭包携带星 id/槽位）
 */
export default function MemoryStarInstances({
  meta,
  groupRefs,
  starMatRefs,
  haloMatRefs,
  haloSprRefs,
  makeHandlers,
}) {
  return (
    <>
      {meta.map((m) => {
        const handlers = makeHandlers(m)
        return (
          <group
            key={m.id}
            position={m.treePos}
            userData={{ memoryStar: true, starId: m.id }}
            ref={(el) => {
              if (el) groupRefs.current[m.id] = el
              else delete groupRefs.current[m.id]
            }}
          >
            {/* 命中代理：透明稍大球，扩大点击热区 */}
            <mesh onClick={handlers.onClick} onPointerOver={handlers.onPointerOver} onPointerOut={handlers.onPointerOut}>
              <sphereGeometry args={[0.26, 8, 8]} />
              <meshBasicMaterial transparent opacity={0} depthWrite={false} />
            </mesh>

            {/* 星体：八面体小星 */}
            <mesh>
              <octahedronGeometry args={[0.09, 0]} />
              <meshStandardMaterial
                ref={(el) => {
                  if (el) starMatRefs.current[m.id] = el
                  else delete starMatRefs.current[m.id]
                }}
                color={m.hex}
                emissive={m.hex}
                emissiveIntensity={1.6}
                metalness={0.6}
                roughness={0.25}
                transparent
              />
            </mesh>

            {/* 按星色染的光晕（点亮动画期间收缩，模拟粒子聚集） */}
            <sprite
              ref={(el) => {
                if (el) haloSprRefs.current[m.id] = el
                else delete haloSprRefs.current[m.id]
              }}
              scale={[0.55, 0.55, 1]}
            >
              <spriteMaterial
                ref={(el) => {
                  if (el) haloMatRefs.current[m.id] = el
                  else delete haloMatRefs.current[m.id]
                }}
                map={m.haloTex}
                transparent
                opacity={0.5}
                depthWrite={false}
                blending={THREE.AdditiveBlending}
              />
            </sprite>
          </group>
        )
      })}
    </>
  )
}

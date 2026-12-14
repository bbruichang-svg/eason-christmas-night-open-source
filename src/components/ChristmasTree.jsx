import { useMemo, useRef, useEffect, Suspense } from 'react'
import * as THREE from 'three'
import { useFrame, useThree } from '@react-three/fiber'
import { useTexture } from '@react-three/drei'
import gsap from 'gsap'
import { anim, useStore, resetAlbumPulse } from '../store'
import { usePickStore } from '../store.pick'
import MemoryStarLayer from './memory-star/MemoryStarLayer'
import {
  generateTreeLayered,
  generateNebulaPositions,
  generateScatterDirections,
  generateOrnamentTreePositions,
  generateOrnamentNebulaPositions,
  TREE_HEIGHT,
  TREE_RADIUS,
} from '../utils/geometry'

// 挂件素材（两套）：
// - ornament-spheres/：21 张城市徽章 → 球面贴图（立体装饰球，各站大头仔）
// - duotouzi/：23 张完整彩卡设计 → 扁平圆卡片（大头仔小圆卡）
const SPHERE_URLS = Object.values(
  import.meta.glob('../assets/ornament-spheres/*.webp', { eager: true, query: '?url', import: 'default' })
)
const CARD_URLS = Object.values(
  import.meta.glob('../assets/duotouzi/*.webp', { eager: true, query: '?url', import: 'default' })
)
const N_SPHERE = SPHERE_URLS.length
const N_CARD = CARD_URLS.length
const N_ALL = N_SPHERE + N_CARD

/*
 * 粒子着色器（规范第四、八章）
 * - 颜色由高度与粒子类型共同决定：底部深绿 → 中部翡翠 → 上部浅绿；边缘淡金绿；星光暖白
 * - 星云阶段：绿 → 蓝紫过渡（Emerald + Violet + Blue）
 * - 每粒子独立 phase：缓慢上下浮动 + 极小随机偏移，避免整体同步呼吸
 * - uAnticipation：爆散预备动作（树体轻微收紧）
 */
const vertexShader = /* glsl */ `
  attribute vec3 aNebulaPos;
  attribute vec3 aScatterDir;
  attribute float aRand;
  attribute float aKind;   // 0主体 1枝层 2螺旋 3边缘 4星光
  attribute float aPhase;
  uniform float uTime;
  uniform float uProgress;
  uniform float uAnticipation;
  uniform vec3 uMouse;
  uniform float uMouseStrength;
  uniform vec3 uClickPoint;
  uniform float uClickT;
  uniform float uAlbumT;     // 专辑联动进度 0~1（-1 = 未激活，Stage B-1）
  uniform vec3 uAlbumPoint;  // 专辑点击命中点（世界坐标；粒子无父级变换，局部即世界）
  uniform float uSize;
  varying float vRand;
  varying float vKind;
  varying float vGlow;
  varying float vClick;
  varying float vAlbum;
  varying float vBurst;
  varying float vTreeY;
  varying float vP;
  varying float vNear;

  void main() {
    float p = smoothstep(0.0, 1.0, uProgress);
    vP = p;
    // 爆散时间差：不同粒子错峰起跑（0-15% 相位差），收尾仍同步归位
    float stag = clamp((p - aRand * 0.15) / 0.85, 0.0, 1.0);
    float burst = sin(stag * 3.14159265);

    // 预备动作：树体向轴心轻微收紧（约 10%）
    vec3 treePos = position;
    treePos.xz *= 1.0 - 0.10 * uAnticipation;
    treePos.y *= 1.0 - 0.04 * uAnticipation;

    vec3 pos = mix(treePos, aNebulaPos, p);
    pos += aScatterDir * burst * (2.0 + 6.0 * aRand);

    // 独立相位浮动：不同粒子不同速度，杜绝同步呼吸
    float bobAmp = mix(0.025, 0.06, aRand) * (1.0 - burst);
    pos.y += sin(uTime * (0.45 + aRand * 0.7) + aPhase * 6.2831) * bobAmp;

    // 螺旋粒子绕树体缓慢旋转（Tree 状态为主，星云时减弱）
    float isSpiral = step(1.5, aKind) * step(aKind, 2.5);
    float spinAng = uTime * 0.14 * (1.0 - p * 0.8) * isSpiral;
    float rr = length(pos.xz);
    float baseA = atan(pos.z, pos.x);
    pos.x = cos(baseA + spinAng) * rr;
    pos.z = sin(baseA + spinAng) * rr;

    // 水波纹斥力
    vec3 diff = pos - uMouse;
    float d = length(diff);
    float fall = exp(-d * d / 6.5);
    float wave = 0.55 + 0.45 * sin(d * 6.0 - uTime * 6.0);
    vec3 dir = d > 0.001 ? diff / d : vec3(0.0);
    pos += dir * fall * uMouseStrength * 0.95 * wave;

    // 点击光波：从命中点向外扩散的环形波（纯视觉反馈，与 Bloom 状态切换解耦）
    float ct = uClickT;
    vClick = 0.0;
    if (ct > 0.0 && ct < 2.2) {
      vec3 cdiff = pos - uClickPoint;
      float cd = length(cdiff);
      float ringW = exp(-pow((cd - ct * 4.2) * 1.35, 2.0)) * exp(-ct * 1.5);
      vec3 cdir = cd > 0.001 ? cdiff / cd : vec3(0.0);
      pos += cdir * ringW * 0.75;
      vClick = ringW;
    }

    vGlow = fall * uMouseStrength;

    // 专辑联动亮起（Stage B-1）：自命中点向外的传播前沿 + 尾随余晖。
    // 与 uClickT 光波完全独立；nebulaGate 保证只在星云形态生效（TREE/BLOOMING/COLLAPSING 零影响）。
    vAlbum = 0.0;
    if (uAlbumT >= 0.0) {
      vec3 adiff = pos - uAlbumPoint;
      float ad = length(adiff);
      float front = uAlbumT * 13.5;                                   // 传播前沿：2.4s 扫过星云环直径
      float band = exp(-pow((ad - front) * 0.85, 2.0));               // 前沿亮带（能辨认触发位置）
      float wake = (1.0 - smoothstep(front - 2.5, front + 1.2, ad)) * 0.32; // 尾随余晖（由近及远的先后顺序）
      float env = smoothstep(0.0, 0.05, uAlbumT) * (1.0 - smoothstep(0.7, 1.0, uAlbumT)); // 总包络：快起缓衰
      float nebulaGate = smoothstep(0.55, 0.8, p);                    // 粒子抵达星云位后才允许响应
      vAlbum = min(band + wake, 1.3) * env * nebulaGate;
    }

    vRand = aRand;
    vBurst = burst;
    vKind = aKind;
    vTreeY = clamp(treePos.y / ${TREE_HEIGHT.toFixed(1)}, 0.0, 1.0);

    vec4 mv = modelViewMatrix * vec4(pos, 1.0);
    // 低频自然闪烁（周期 5-11s），避免高频频闪
    float twinkle = 0.75 + 0.25 * sin(uTime * (0.55 + aRand * 0.75) + aPhase * 40.0);
    // 尺寸分布：主体 0.6-1.0 / 枝层 0.8-1.3 / 边缘 1.0-1.5 / 星光 1.5-2.5
    float sizeMul = mix(0.6, 1.0, aRand);
    sizeMul = mix(sizeMul, mix(0.8, 1.3, aRand), step(0.5, aKind) * step(aKind, 1.5));
    sizeMul = mix(sizeMul, mix(1.0, 1.5, aRand), step(2.5, aKind) * step(aKind, 3.5));
    sizeMul = mix(sizeMul, mix(1.5, 2.5, aRand), step(3.5, aKind));
    gl_PointSize = uSize * sizeMul * twinkle * (1.0 + burst * 0.8) / -mv.z;
    // 上限保护：防止贴近相机的粒子渲染成巨大白斑
    gl_PointSize = min(gl_PointSize, uSize * 0.5);
    // 近相机淡出：距离相机 6.5 单位以内的粒子逐渐透明（星云环前端不产生白斑）
    vNear = 1.0 - smoothstep(-6.5, -2.2, mv.z);
    gl_Position = projectionMatrix * mv;
  }
`

const fragmentShader = /* glsl */ `
  uniform float uTime;
  varying float vRand;
  varying float vKind;
  varying float vGlow;
  varying float vBurst;
  varying float vClick;
  varying float vAlbum;
  varying float vTreeY;
  varying float vP;
  varying float vNear;

  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv);
    if (d > 0.5) discard;
    // 实核 + 柔边：保证 Bloom 下树体轮廓清晰、粒子不融合
    float alpha = smoothstep(0.5, 0.17, d);
    alpha = pow(alpha, 1.55);

    // 类型掩码：0核心 1枝层 2螺旋 3边缘 4星光
    float isCore = 1.0 - step(0.5, vKind);
    float isBranch = step(0.5, vKind) * (1.0 - step(1.5, vKind));
    float isSpiral = step(1.5, vKind) * (1.0 - step(2.5, vKind));
    float isEdge = step(2.5, vKind) * (1.0 - step(3.5, vKind));
    float isSpark = step(3.5, vKind);

    // 高度基色（Aurora 五段渐变）：底 #0B2E45 深蓝青 → #165E78 青蓝 → #3FC9C0 极光青 → #8FD8E8 冰蓝 → 顶 #E6EEF5 月光白
    vec3 deep = vec3(0.043, 0.180, 0.271);
    vec3 teal = vec3(0.086, 0.369, 0.471);
    vec3 aurora = vec3(0.247, 0.788, 0.753);
    vec3 ice = vec3(0.560, 0.847, 0.910);
    vec3 moon = vec3(0.902, 0.933, 0.961);
    vec3 treeCol = vTreeY < 0.35
      ? mix(deep, teal, vTreeY / 0.35)
      : vTreeY < 0.62
        ? mix(teal, aurora, (vTreeY - 0.35) / 0.27)
        : mix(aurora, mix(ice, moon, (vTreeY - 0.62) / 0.38), 1.0);

    // 分层配色：
    vec3 col = mix(treeCol, treeCol * 0.62, isCore);              // 核心：压暗，稳定轮廓
    col = mix(col, teal * 1.35, isBranch);                        // 枝层：青蓝提亮
    vec3 champagne = vec3(0.776, 0.663, 0.42);
    // 螺旋：极光青与香槟金交替（P2-2：金灯串亮度 1.3→1.45 提升灯串识别度，保持粒子质感不做连续线条）
    col = mix(col, mix(aurora * 1.18, champagne * 1.45, step(0.5, vRand)), isSpiral);
    col = mix(col, ice * 1.05, isEdge);                           // 边缘：冰蓝光晕
    // 星光：冷白与金交替
    col = mix(col, mix(vec3(0.88, 0.93, 1.0), vec3(1.0, 0.84, 0.5), step(0.55, vRand)), isSpark);

    // 亮度层次：核心最暗、装饰层亮，避免所有粒子同样明亮
    float bright = 0.72;
    bright = mix(bright, 0.92, isBranch);
    bright = mix(bright, 1.0, isSpiral);
    bright = mix(bright, 0.82, isEdge);
    bright = mix(bright, 1.0, isSpark);

    // 星云过渡：Aurora → Starlight Blue / Nebula Violet（按粒子随机偏蓝或偏紫）
    vec3 violet = vec3(0.545, 0.518, 0.784);
    vec3 blue = vec3(0.498, 0.639, 0.847);
    vec3 nebCol = mix(aurora, mix(blue, violet, vRand), 0.85);
    col = mix(col, nebCol, vP);

    // 斥力冰蓝 / 爆散月光白闪 / 点击光波极光青晕 / 专辑联动冰蓝传播（独立计算，不改 uClickT 路径）
    col += vec3(0.55, 0.85, 1.0) * vGlow * 1.4;
    col += vec3(0.45, 0.90, 0.92) * vClick * 1.3;
    col += vec3(0.85, 0.92, 1.0) * vBurst * 0.3;
    col += vec3(0.55, 0.85, 1.0) * vAlbum * 1.1;
    // 星云阶段整体降透明度：照片环成为主角，粒子退为氛围背景
    alpha *= mix(1.0, 0.62, vP);
    alpha *= vNear;
    gl_FragColor = vec4(col, alpha * bright);
  }
`

/** 树体斥力命中代理（不可见圆锥，接收指针事件） */
function TreeProxy({ targetMouse }) {
  const setGestureHint = useStore((s) => s.setGesture)
  const triggerBloom = useStore((s) => s.triggerBloom)

  return (
    <mesh
      position={[0, TREE_HEIGHT / 2, 0]}
      onPointerMove={(e) => {
        e.stopPropagation()
        targetMouse.current.copy(e.point)
        if (anim.mouseStrength.value < 0.01) {
          gsap.to(anim.mouseStrength, { value: 1, duration: 0.35, overwrite: 'auto' })
        }
        setGestureHint('hover')
      }}
      onPointerOut={() => {
        gsap.to(anim.mouseStrength, { value: 0, duration: 0.7, overwrite: 'auto' })
        setGestureHint('none')
      }}
      onClick={(e) => {
        e.stopPropagation()
        // 点击树只做树体反馈 + 绽放：清掉首页 PICK CTA 可能留下的悬挂打开请求，
        // 避免 phase 到 nebula 后被 PickYourNight 消费、误以为“点树打开了 PICK”
        usePickStore.getState().cancelPendingOpen()
        // 点击光波反馈（纯视觉，与 Bloom 状态切换解耦：波形由独立 uniform 驱动）
        anim.clickPoint.copy(e.point)
        gsap.killTweensOf(anim.clickT)
        anim.clickT.value = 0
        gsap.to(anim.clickT, {
          value: 2.2,
          duration: 2.2,
          ease: 'none',
          onComplete: () => {
            anim.clickT.value = -1
          },
        })
        // 鼠标替代手势：点击树体炸开
        triggerBloom()
      }}
    >
      <coneGeometry args={[TREE_RADIUS + 0.25, TREE_HEIGHT, 24, 1, true]} />
      <meshBasicMaterial transparent opacity={0} depthWrite={false} side={THREE.DoubleSide} />
    </mesh>
  )
}

/** 5200+ GPU 粒子圣诞树（分层构成） */
function Particles({ count }) {
  const { size, viewport } = useThree()
  const targetMouse = useRef(new THREE.Vector3(0, -100, 0))

  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry()
    const { positions, kinds } = generateTreeLayered(count)
    g.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    g.setAttribute('aNebulaPos', new THREE.BufferAttribute(generateNebulaPositions(count), 3))
    g.setAttribute('aScatterDir', new THREE.BufferAttribute(generateScatterDirections(count), 3))
    const rand = new Float32Array(count)
    const phase = new Float32Array(count)
    for (let i = 0; i < count; i++) {
      rand[i] = Math.random()
      phase[i] = Math.random()
    }
    g.setAttribute('aRand', new THREE.BufferAttribute(rand, 1))
    g.setAttribute('aKind', new THREE.BufferAttribute(kinds, 1))
    g.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1))
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 4, 0), 30)
    return g
  }, [count])

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uProgress: anim.progress,
      uAnticipation: anim.anticipation,
      uMouse: anim.mouse, // 与装饰球共享同一命中点
      uMouseStrength: anim.mouseStrength,
      uClickT: anim.clickT, // 点击光波（GSAP 驱动）
      uClickPoint: { value: anim.clickPoint },
      uAlbumT: anim.albumPulse.t, // 专辑联动进度（Stage B-1，GSAP 唯一写入者）
      uAlbumPoint: { value: anim.albumPulse.point },
      uSize: { value: 95 },
    }),
    []
  )

  useEffect(() => {
    uniforms.uSize.value = 95 * viewport.dpr
  }, [viewport.dpr, uniforms])

  // 卸载清理：终止 albumPulse tween 并复位哨兵值（防页面切走后 GSAP 残留写共享对象）
  useEffect(() => () => resetAlbumPulse(), [])

  useFrame((state) => {
    uniforms.uTime.value = state.clock.elapsedTime
    // 命中点平滑追踪，产生拖尾感（写入共享 anim.mouse，装饰球同步使用）
    anim.mouse.value.lerp(targetMouse.current, 0.22)
  })

  return (
    <>
      <TreeProxy targetMouse={targetMouse} />
      <points geometry={geometry} frustumCulled={false}>
        <shaderMaterial
          vertexShader={vertexShader}
          fragmentShader={fragmentShader}
          uniforms={uniforms}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>
    </>
  )
}

/**
 * 「大头仔」球面贴图（对齐实物周边样式）：
 * 等距柱状投影画布（2:1），整体填充徽章底色（圆外透明区 → 同色底），
 * 脸按比例缩印在正面中央 —— 纯色球 + 居中小脸，极点无透明洞。
 */
function makeBallTexture(srcTex) {
  const img = srcTex.image
  const w = 1024
  const h = 512
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')

  let bg = '#f5f1e8'
  try {
    const sc = document.createElement('canvas')
    sc.width = sc.height = 64
    const sctx = sc.getContext('2d')
    sctx.drawImage(img, 0, 0, 64, 64)
    const data = sctx.getImageData(0, 0, 64, 64).data
    let best = -1
    let bestLum = -1
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2
      const px = Math.round(32 + Math.cos(a) * 13)
      const py = Math.round(32 + Math.sin(a) * 13)
      const idx = (py * 64 + px) * 4
      const lum = data[idx] * 0.3 + data[idx + 1] * 0.6 + data[idx + 2] * 0.1
      if (data[idx + 3] > 128 && lum > bestLum) {
        bestLum = lum
        best = idx
      }
    }
    if (best >= 0) bg = `rgb(${data[best]},${data[best + 1]},${data[best + 2]})`
  } catch {
    // 采样失败用默认米白
  }

  // 整球底色
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, w, h)

  // 脸缩印在正面中央：约占画布宽 30%（对应球面约 108°，视觉约占可见半球一半，与实物一致）
  const s = Math.round(w * 0.3)
  ctx.drawImage(img, (w - s) / 2, (h - s) / 2, s, s)

  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** 采样圆卡盘面主色（避开中心黑脸，取半径 0.7 处的不透明像素），用于卡片侧缘配色 */
function sampleDiscColor(srcTex) {
  try {
    const img = srcTex.image
    const c = document.createElement('canvas')
    c.width = c.height = 32
    const ctx = c.getContext('2d')
    ctx.drawImage(img, 0, 0, 32, 32)
    const d = ctx.getImageData(0, 0, 32, 32).data
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2
      const x = Math.round(16 + Math.cos(a) * 11)
      const y = Math.round(16 + Math.sin(a) * 11)
      const idx = (y * 32 + x) * 4
      if (d[idx + 3] < 128) continue
      const lum = d[idx] * 0.3 + d[idx + 1] * 0.6 + d[idx + 2] * 0.1
      if (lum > 60) return `rgb(${d[idx]},${d[idx + 1]},${d[idx + 2]})`
    }
  } catch {
    // 采样失败走默认色
  }
  return '#f5f1e8'
}

/**
 * 双层挂件：21 颗「大头仔」装饰球（ornament-spheres）+ 23 张「大头仔」圆卡（duotouzi）。
 * 两套沿同一条螺旋线错位分布（卡片角向偏移半步 + 略微外浮），互不穿插；
 * 均参与树面螺旋 ↔ 星云环流转、爆散与水波斥力、Hover/Click 反馈。
 */
// P1-2：星云态挂件缩放系数（随转场 progress 平滑插值，降低挂件在专辑轨道中的视觉权重）
const NEBULA_ORNAMENT_SCALE = 0.65
function Ornaments() {
  const textures = useTexture([...SPHERE_URLS, ...CARD_URLS])
  const groupRefs = useRef([])
  const matRefs = useRef([])
  const mouseV = useMemo(() => new THREE.Vector3(), [])
  const phase = useStore((s) => s.phase)
  const focusIndex = useStore((s) => s.focusIndex)
  const canInteract = phase === 'tree' || phase === 'nebula'

  // 星云态专辑聚焦时挂件整体压暗让位（修复挂件球悬在相机与聚焦卡之间造成遮挡）。
  // 用颜色压暗而非 opacity：卡面/球面材质带 alphaTest，降 opacity 会触发整块消失；也无 shader 重编译。
  const dimVal = useRef(new Float32Array(N_ALL))
  const matsCache = useRef([])
  const collectMats = (i, group) => {
    if (matsCache.current[i]) return matsCache.current[i]
    const arr = []
    group.traverse((o) => {
      if (o.material) {
        const m = o.material
        if (!m.userData.__ornBase) m.userData.__ornBase = { color: m.color.clone() }
        arr.push(m)
      }
    })
    if (arr.length) matsCache.current[i] = arr
    return arr
  }

  // 球用球面贴图（Canvas 合成），卡直接用原图
  const texList = useMemo(
    () => textures.map((t, i) => (i < N_SPHERE ? makeBallTexture(t) : t)),
    [textures]
  )

  // 卡片侧缘颜色：逐张采样盘面主色
  const cardEdgeColors = useMemo(() => {
    const arr = []
    for (let i = N_SPHERE; i < N_ALL; i++) arr.push(sampleDiscColor(textures[i]))
    return arr
  }, [textures])

  // Hover / Click 反馈状态（useFrame 内逐帧消费，避免与 GSAP 抢写 transform）
  const hoverTarget = useRef(new Float32Array(N_ALL))
  const hoverVal = useRef(new Float32Array(N_ALL))
  const clickFx = useRef(Array.from({ length: N_ALL }, () => ({ t: -1 })))

  // 注册「点击空白清除挂件反馈」回调（App 的 onPointerMissed 调用）
  useEffect(() => {
    useStore.setState({
      _clearOrnamentFx: () => {
        clickFx.current.forEach((c) => (c.t = -1))
        hoverTarget.current.fill(0)
      },
    })
  }, [])

  const data = useMemo(() => {
    // 球走主螺旋；卡片角向偏移半步、略微外浮，两套错位不穿插
    const treeS = generateOrnamentTreePositions(N_SPHERE, 7, 0, 0)
    const treeC = generateOrnamentTreePositions(N_CARD, 7, Math.PI / 7, 0.1)
    const tree = new Float32Array(N_ALL * 3)
    tree.set(treeS, 0)
    tree.set(treeC, N_SPHERE * 3)
    const nebS = generateOrnamentNebulaPositions(N_SPHERE)
    const nebC = generateOrnamentNebulaPositions(N_CARD)
    const nebula = new Float32Array(N_ALL * 3)
    nebula.set(nebS, 0)
    nebula.set(nebC, N_SPHERE * 3)
    const scatter = generateScatterDirections(N_ALL)
    const rand = new Float32Array(N_ALL)
    for (let i = 0; i < N_ALL; i++) rand[i] = Math.random()
    return { tree, nebula, scatter, rand }
  }, [])

  // 每颗挂件的静态参数：大/中/小三级尺寸 + 与尺寸反相关的摆动幅度
  const meta = useMemo(
    () =>
      Array.from({ length: N_ALL }, (_, i) => {
        const r = data.rand[i]
        const isCard = i >= N_SPHERE
        // 三级尺寸：3 颗重点大球 / 5 颗中球 / 其余辅助小球（确定性分配，刷新不变）
        const tier = i % 7 === 0 ? 0 : i % 3 === 0 ? 1 : 2
        const base = [0.27, 0.205, 0.15][tier]
        // 卡片是平的，同尺寸视觉上更"大"，略缩小一档
        const scale = (base + 0.022 * r) * (isCard ? 0.86 : 1)
        // 大球摆幅小、小球摆幅略大，自然产生层次
        const swingAmp = 0.105 - tier * 0.026
        return { scale, swingAmp, phase: i * 1.37, isCard }
      }),
    [data]
  )

  useFrame((state, delta) => {
    const p = anim.progress.value
    const sp = p * p * (3 - 2 * p) // smoothstep，与粒子 shader 一致
    const t = state.clock.elapsedTime
    mouseV.copy(anim.mouse.value)
    const strength = anim.mouseStrength.value

    for (let i = 0; i < N_ALL; i++) {
      const group = groupRefs.current[i]
      if (!group) continue
      const i3 = i * 3
      const bx = data.tree[i3] * (1 - sp) + data.nebula[i3] * sp
      const by = data.tree[i3 + 1] * (1 - sp) + data.nebula[i3 + 1] * sp
      const bz = data.tree[i3 + 2] * (1 - sp) + data.nebula[i3 + 2] * sp
      // 爆散时间差：每颗球错峰起跑、同步收尾
      const stag = data.rand[i] * 0.16
      const spL = Math.min(1, Math.max(0, (sp - stag) / (1 - 0.16)))
      const burstL = Math.sin(spL * Math.PI)
      const sAmp = (0.9 + 2.2 * data.rand[i]) * (1 + meta[i].swingAmp * 2)
      let x = bx + data.scatter[i3] * burstL * sAmp
      let y = by + data.scatter[i3 + 1] * burstL * sAmp
      let z = bz + data.scatter[i3 + 2] * burstL * sAmp

      // CPU 斥力（与粒子 shader 同公式）
      if (strength > 0.001) {
        const dx = x - mouseV.x
        const dy = y - mouseV.y
        const dz = z - mouseV.z
        const d2 = dx * dx + dy * dy + dz * dz
        const fall = Math.exp(-d2 / 6.5)
        if (fall > 0.01) {
          const d = Math.sqrt(d2) || 0.001
          const wave = 0.55 + 0.45 * Math.sin(d * 6.0 - t * 6.0)
          const push = (fall * strength * 0.95 * wave) / d
          x += dx * push
          y += dy * push
          z += dz * push
        }
      }

      // 树形态轻微呼吸浮动（独立 phase）
      const bob = (1 - sp) * Math.sin(t * 1.4 + meta[i].phase) * 0.04
      group.position.set(x, y + bob, z)

      // Hover 反馈：摆幅增强 + 亮度提升（平滑过渡，转场期间自动归零）
      const hTarget = canInteract ? hoverTarget.current[i] : 0
      hoverVal.current[i] += (hTarget - hoverVal.current[i]) * Math.min(1, delta * 9)
      const hv = hoverVal.current[i]
      // Click 反馈：0.9s 弹跳 + 旋转 + 高光脉冲，结束后自动复位
      const cf = clickFx.current[i]
      let pop = 0
      let spin = 0
      if (cf.t >= 0) {
        cf.t += delta
        if (cf.t >= 0.9) cf.t = -1
        else {
          pop = Math.sin((cf.t / 0.9) * Math.PI)
          spin = cf.t * 7 * (1 - cf.t / 0.9)
        }
      }
      // 星云态缩小挂件（P1-2）：按转场 progress 平滑插值，树态/BLOOMING 起点不受影响
      const phaseScale = 1 - (1 - NEBULA_ORNAMENT_SCALE) * sp
      group.scale.setScalar(meta[i].scale * phaseScale * (1 + 0.13 * hv + pop * 0.22))

      // 聚焦让位压暗：专辑聚焦态时挂件（含正背面/侧缘/绳/挂钩）整体压暗至 15%，平滑过渡
      const dimT = phase === 'nebula' && focusIndex >= 0 ? 0.15 : 1
      const prevDim = dimVal.current[i]
      const dim = prevDim + (dimT - prevDim) * Math.min(1, delta * 8)
      dimVal.current[i] = dim
      const mats = collectMats(i, group)
      if (mats) {
        for (const m of mats) {
          const base = m.userData.__ornBase.color
          // 主贴图材质保留 hover/click 提亮逻辑，其余材质仅乘让位系数
          m.color.copy(base).multiplyScalar(dim * (m === matRefs.current[i] ? 1 + 0.45 * hv + pop * 0.5 : 1))
        }
      }

      // 朝向树外（径向）：球的脸在局部 +X（yaw = -atan2(z,x)）；
      // 卡的脸在局部 +Z（yaw = atan2(x,z)），配合 'YXZ' 顺序做挂绳钟摆式倾斜，图案保持端正
      const faceAngle = -Math.atan2(z, x)
      const m = meta[i]
      const swingBoost = 1 + 1.6 * hv + pop * 2.0
      if (m.isCard) {
        group.rotation.set(
          Math.sin(t * 0.8 + m.phase) * m.swingAmp * 0.75 * swingBoost, // 前后倾（钟摆主摆）
          Math.atan2(x, z) + Math.sin(t * 1.1 + m.phase * 2.1) * m.swingAmp * 0.45 * swingBoost + spin, // 卡面朝外 + 轻微左右转
          Math.sin(t * 1.35 + m.phase * 1.7) * m.swingAmp * 0.3 * swingBoost // 极轻微平面内摆（≈2°）
        )
      } else {
        group.rotation.set(
          Math.sin(t * 0.8 + m.phase) * m.swingAmp * 0.6 * swingBoost,
          faceAngle + Math.sin(t * 1.1 + m.phase * 2.1) * m.swingAmp * 2.4 * swingBoost + spin,
          0
        )
      }
    }
  })

  const hookMat = (
    <meshStandardMaterial color="#C6A96B" metalness={0.85} roughness={0.32} />
  )

  return (
    <>
      {texList.map((tex, i) => {
        const isCard = i >= N_SPHERE
        const handlers = {
          onPointerOver: (e) => {
            if (!canInteract) return
            e.stopPropagation()
            hoverTarget.current[i] = 1
            document.body.style.cursor = 'pointer'
          },
          onPointerOut: () => {
            hoverTarget.current[i] = 0
            document.body.style.cursor = 'auto'
          },
          onClick: (e) => {
            if (!canInteract) return
            e.stopPropagation()
            clickFx.current[i].t = 0
          },
        }
        return (
          <group
            key={i}
            ref={(el) => {
              if (el) el.rotation.order = isCard ? 'YXZ' : 'XYZ' // 卡：先摆正朝向后钟摆倾斜
              groupRefs.current[i] = el
            }}
          >
            {isCard ? (
              /* 扁平圆卡：正/背圆面（circleGeometry UV 以 +Y 为上，图案端正）
                 + 主色侧缘 + 卡顶细绳连向树枝，挂绳钟摆式摆动 */
              <group {...handlers}>
                {/* 正面 */}
                <mesh position={[0, 0, 0.02]}>
                  <circleGeometry args={[1, 40]} />
                  <meshPhysicalMaterial
                    ref={(el) => (matRefs.current[i] = el)}
                    map={tex}
                    transparent
                    alphaTest={0.5}
                    roughness={0.42}
                    metalness={0.08}
                    clearcoat={0.5}
                    clearcoatRoughness={0.32}
                    envMapIntensity={0.7}
                  />
                </mesh>
                {/* 背面（同图案镜像） */}
                <mesh position={[0, 0, -0.02]} rotation={[0, Math.PI, 0]}>
                  <circleGeometry args={[1, 40]} />
                  <meshPhysicalMaterial
                    map={tex}
                    transparent
                    alphaTest={0.5}
                    roughness={0.42}
                    metalness={0.08}
                    envMapIntensity={0.7}
                  />
                </mesh>
                {/* 卡侧缘：采样盘面主色 */}
                <mesh rotation={[Math.PI / 2, 0, 0]}>
                  <cylinderGeometry args={[1, 1, 0.055, 40, 1, true]} />
                  <meshStandardMaterial
                    color={cardEdgeColors[i - N_SPHERE]}
                    roughness={0.55}
                    metalness={0.05}
                  />
                </mesh>
                {/* 细绳：从卡顶夹扣连向树枝（随卡轻微摆动） */}
                <mesh position={[0, 1.72, 0]}>
                  <cylinderGeometry args={[0.05, 0.05, 1.5, 8]} />
                  <meshStandardMaterial color="#A8895B" roughness={0.85} metalness={0.1} />
                </mesh>
                {/* 卡顶小夹扣 + 挂环 */}
                <mesh position={[0, 1.03, 0]}>
                  <cylinderGeometry args={[0.26, 0.3, 0.1, 16]} />
                  {hookMat}
                </mesh>
                <mesh position={[0, 1.14, 0]} rotation={[Math.PI / 2, 0, 0]}>
                  <torusGeometry args={[0.11, 0.035, 10, 20]} />
                  {hookMat}
                </mesh>
              </group>
            ) : (
              /* 立体装饰球（球面贴图自带底色；clearcoat 提供釉面高光） */
              <mesh {...handlers}>
                <sphereGeometry args={[1, 28, 28]} />
                <meshPhysicalMaterial
                  ref={(el) => (matRefs.current[i] = el)}
                  map={tex}
                  transparent
                  alphaTest={0.05}
                  roughness={0.34}
                  metalness={0.12}
                  clearcoat={0.55}
                  clearcoatRoughness={0.28}
                  envMapIntensity={0.85}
                />
              </mesh>
            )}
            {/* Layer 01 · 金属挂钩：挂环 + 顶盖 */}
            <mesh position={[0, 1.04, 0]}>
              <cylinderGeometry args={[0.3, 0.38, 0.14, 16]} />
              {hookMat}
            </mesh>
            <mesh position={[0, 1.18, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <torusGeometry args={[0.14, 0.045, 10, 20]} />
              {hookMat}
            </mesh>
          </group>
        )
      })}
    </>
  )
}

/** 顶部发光星星（Champagne Gold + 柔和光晕，克制发光） */
function TopStar() {
  const ref = useRef()
  const haloRef = useRef()
  const lightRef = useRef()

  // 卸载清理：starBoost 残留 tween kill + 复位 0（复用统一入口，同时覆盖 albumPulse）
  useEffect(() => () => resetAlbumPulse(), [])

  // 径向渐变光晕纹理
  const haloTex = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = c.height = 128
    const ctx = c.getContext('2d')
    const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 64)
    // 月光白为主，尾端残留香槟金暖意
    g.addColorStop(0, 'rgba(220, 235, 255, 0.55)')
    g.addColorStop(0.4, 'rgba(255, 222, 160, 0.15)')
    g.addColorStop(1, 'rgba(255, 215, 150, 0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 128, 128)
    const tex = new THREE.CanvasTexture(c)
    tex.colorSpace = THREE.SRGBColorSpace
    return tex
  }, [])

  // 十字星芒纹理（偶尔闪光用）
  const spikeTex = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = c.height = 256
    const ctx = c.getContext('2d')
    ctx.translate(128, 128)
    const ray = (len, wid, a) => {
      const g = ctx.createLinearGradient(-len, 0, len, 0)
      g.addColorStop(0, 'rgba(210,230,255,0)')
      g.addColorStop(0.5, `rgba(255,230,180,${a})`)
      g.addColorStop(1, 'rgba(210,230,255,0)')
      ctx.fillStyle = g
      ctx.fillRect(-len, -wid / 2, len * 2, wid)
    }
    ray(120, 8, 0.9)
    ctx.save()
    ctx.rotate(Math.PI / 2)
    ray(120, 8, 0.9)
    ctx.restore()
    ctx.save()
    ctx.rotate(Math.PI / 4)
    ray(72, 5, 0.45)
    ctx.rotate(Math.PI / 2)
    ray(72, 5, 0.45)
    ctx.restore()
    const tex = new THREE.CanvasTexture(c)
    tex.colorSpace = THREE.SRGBColorSpace
    return tex
  }, [])

  const spikeRef = useRef()
  const haloMatRef = useRef()
  const starMatRef = useRef()

  useFrame((state) => {
    const t = state.clock.elapsedTime
    const breathe = 1 + Math.sin(t * 2.2) * 0.1 // 星星呼吸约 3s
    // 转场预备期增亮（统一时间轴：anticipation 0-0.3s 蓄力段）
    const boost = Math.max(anim.anticipation.value, 0)
    // 专辑联动星反馈（Stage B-2）：anim.starBoost 由 GSAP 唯一写入者驱动（triggerAlbumPulse 时间轴），
    // 这里只读应用；pulse=0 时全部恢复原始值，position.y 原本无人写入，可安全占用
    const pulse = anim.starBoost.value
    if (ref.current) {
      ref.current.scale.setScalar(breathe * (1 + boost * 0.5 + pulse * 0.25))
      ref.current.rotation.y = t * 0.6
      ref.current.position.y = pulse * 0.28 // 轻微上浮 0.28 世界单位
    }
    if (haloRef.current) {
      const halo = 2.1 + Math.sin(t * 2.2) * 0.18 + boost * 1.8 + pulse * 0.7
      haloRef.current.scale.set(halo, halo, 1)
    }
    if (haloMatRef.current) haloMatRef.current.opacity = 0.55 + boost * 0.45 + pulse * 0.2
    if (starMatRef.current)
      starMatRef.current.emissiveIntensity = 2.0 + boost * 3.4 + pulse * 1.2
    // 偶尔星芒：低频正弦取高次幂 → 大部分时间熄灭，数秒一次短暂闪光
    const flash = Math.pow(Math.max(0, Math.sin(t * 0.85 + 2.0)), 30.0)
    if (spikeRef.current) {
      const s = 2.4 + flash * 1.6
      spikeRef.current.scale.set(s, s, 1)
      spikeRef.current.material.opacity = 0.12 + flash * 0.8
      spikeRef.current.material.rotation = t * 0.15
    }
    if (lightRef.current) {
      lightRef.current.intensity =
        2.0 + Math.sin(t * 2.2) * 0.5 + flash * 1.6 + boost * 9 + pulse * 3
    }
  })

  return (
    <group position={[0, TREE_HEIGHT + 0.55, 0]}>
      <sprite ref={haloRef} scale={[2.1, 2.1, 1]}>
        <spriteMaterial
          ref={haloMatRef}
          map={haloTex}
          transparent
          opacity={0.55}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </sprite>
      <sprite ref={spikeRef} scale={[2.4, 2.4, 1]}>
        <spriteMaterial
          map={spikeTex}
          transparent
          opacity={0.12}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </sprite>
      <mesh ref={ref}>
        <octahedronGeometry args={[0.42, 0]} />
        <meshStandardMaterial
          ref={starMatRef}
          color="#E6EEF5"
          emissive="#CFE4F5"
          emissiveIntensity={2.0}
          metalness={0.8}
          roughness={0.2}
        />
      </mesh>
      <pointLight ref={lightRef} color="#D8E6F8" intensity={2.0} distance={12} />
    </group>
  )
}

/** 画一颗雪花的 canvas 纹理 */
function makeSnowflakeTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const ctx = c.getContext('2d')
  ctx.translate(32, 32)
  ctx.strokeStyle = 'rgba(255,255,255,0.95)'
  ctx.lineWidth = 2.4
  ctx.lineCap = 'round'
  for (let i = 0; i < 6; i++) {
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.lineTo(0, -26)
    ctx.stroke()
    // 侧枝
    ctx.beginPath()
    ctx.moveTo(0, -10)
    ctx.lineTo(6, -16)
    ctx.moveTo(0, -10)
    ctx.lineTo(-6, -16)
    ctx.moveTo(0, -18)
    ctx.lineTo(5, -23)
    ctx.moveTo(0, -18)
    ctx.lineTo(-5, -23)
    ctx.stroke()
    ctx.rotate(Math.PI / 3)
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/**
 * 飘落雪花：近/中/远三层纵深。
 * layer 0 远景：数量多、尺寸小、亮度低、速度慢
 * layer 1 中景：主要飘落层
 * layer 2 近景：数量少、尺寸大、速度稍快（避开树体半径）
 * 移动端 / reduced-motion 自动降数量。
 */
function Snow({ layer = 1 }) {
  const reduced =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  const config = [
    // Aurora 分层：远景冰蓝 / 中景银白主层 / 近景极少量淡紫点缀
    { count: reduced ? 18 : 34, rMin: 7, rMax: 12.5, sMin: 0.14, sMax: 0.28, op: 0.4, fall: 0.32, drift: 0.1, tint: '#BFD9EE' },
    { count: reduced ? 12 : 20, rMin: 4.6, rMax: 8.5, sMin: 0.3, sMax: 0.5, op: 0.62, fall: 0.55, drift: 0.18, tint: '#E8F0F8' },
    { count: reduced ? 5 : 9, rMin: 3.8, rMax: 6.2, sMin: 0.5, sMax: 0.85, op: 0.85, fall: 0.8, drift: 0.26, tint: '#D8D0EE' },
  ][layer]
  const { count, rMin, rMax, sMin, sMax, op, fall, drift, tint } = config

  const tex = useMemo(makeSnowflakeTexture, [])
  const items = useMemo(
    () =>
      Array.from({ length: count }, () => ({
        r: rMin + Math.random() * (rMax - rMin),
        y0: Math.random() * 11,
        fall: fall * (0.7 + Math.random() * 0.6),
        drift: (drift * (0.6 + Math.random() * 0.8)) * (Math.random() > 0.5 ? 1 : -1),
        phase: Math.random() * Math.PI * 2,
        scale: sMin + Math.random() * (sMax - sMin),
      })),
    [count, rMin, rMax, sMin, sMax, fall, drift]
  )
  const refs = useRef([])
  useFrame((state) => {
    const t = state.clock.elapsedTime
    items.forEach((it, i) => {
      const spr = refs.current[i]
      if (!spr) return
      // 缓慢飘落 + 环绕漂移，超出下界后循环回顶部
      const y = 0.4 + ((it.y0 - t * it.fall) % 11 + 11) % 11
      const a = it.phase + t * it.drift
      spr.position.set(Math.cos(a) * it.r, y, Math.sin(a) * it.r)
      spr.material.rotation = a * 2.0
    })
  })
  return (
    <>
      {items.map((it, i) => (
        <sprite key={i} ref={(el) => (refs.current[i] = el)} scale={[it.scale, it.scale, 1]}>
          <spriteMaterial
            map={tex}
            color={tint}
            transparent
            opacity={op}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </sprite>
      ))}
    </>
  )
}

/** 转场光波：从树顶向外扩散的环形冲击波（统一时间轴 progress 0.02-0.42 段驱动） */
function makeRingTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const ctx = c.getContext('2d')
  const g = ctx.createRadialGradient(128, 128, 40, 128, 128, 128)
  g.addColorStop(0, 'rgba(255,225,150,0)')
  g.addColorStop(0.42, 'rgba(255,225,150,0)')
  g.addColorStop(0.55, 'rgba(255,228,165,0.9)')
  g.addColorStop(0.72, 'rgba(255,200,110,0.25)')
  g.addColorStop(1, 'rgba(255,200,110,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 256, 256)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function TopWave() {
  const ref = useRef()
  const tex = useMemo(makeRingTexture, [])
  useFrame(() => {
    const v = ref.current
    if (!v) return
    const p = anim.progress.value
    const active = p > 0.02 && p < 0.42
    v.visible = active
    if (active) {
      const tt = (p - 0.02) / 0.4
      const s = 1.2 + tt * 11
      v.scale.set(s, s, 1)
      v.material.opacity = 0.85 * (1 - tt)
    }
  })
  return (
    <sprite ref={ref} position={[0, TREE_HEIGHT + 0.55, 0]} scale={[1.2, 1.2, 1]} visible={false}>
      <spriteMaterial map={tex} transparent opacity={0} depthWrite={false} blending={THREE.AdditiveBlending} />
    </sprite>
  )
}

export default function ChristmasTree({ count = 5200 }) {
  return (
    <>
      <Particles count={count} />
      <Suspense fallback={null}>
        <Ornaments />
      </Suspense>
      <TopStar />
      <MemoryStarLayer />
      <TopWave />
      {/* 雪花三层纵深：远景（小暗慢）/ 中景（主要层）/ 近景（少大快），均避开树体半径 */}
      <Snow layer={0} />
      <Snow layer={1} />
      <Snow layer={2} />
      {/* 树底暖金补光（P2-1：22→28 小幅提升圣诞暖意，防过曝保持冷色主视觉） */}
      <pointLight position={[4, 6, 5]} color="#C6A96B" intensity={28} distance={30} decay={2} />
      {/* 冷色星蓝补光（弱） */}
      <pointLight position={[-6, 3, -4]} color="#5B8CFF" intensity={12} distance={30} decay={2} />
    </>
  )
}

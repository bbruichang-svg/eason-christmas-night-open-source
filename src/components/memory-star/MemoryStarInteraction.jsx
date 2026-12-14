import { fireTreeWave } from './MemoryStarEffects'

/**
 * MemoryStarInteraction：记忆星指针交互 handlers 工厂（Sprint 3.1 §7）。
 * 每颗星在实例层调用一次 makeStarInteraction({...})（闭包携带自身 id / treePos）。
 * - SHOW（canInteract=true）：hover 提亮（写 hoverTarget 由 useFrame 平滑追赶）+ 点击开记忆卡
 *   + 轻微树体光波反馈；stopPropagation 防 TreeProxy 穿透误触炸树
 * - HIDE（canInteract=false）：完全静默 —— 不响应悬停/点击、不触发光波、光标不变
 */
export function makeStarInteraction({ canInteract, starId, treePos, hoverTarget, onSelect }) {
  return {
    onClick(e) {
      if (!canInteract()) return
      e.stopPropagation() // 星星位于 TreeProxy 圆锥内，穿透会误触炸树
      fireTreeWave(treePos) // 轻微粒子反馈
      onSelect(starId)
    },
    onPointerOver(e) {
      if (!canInteract()) return
      e.stopPropagation()
      hoverTarget.current[starId] = 1
      document.body.style.cursor = 'pointer'
    },
    onPointerOut() {
      hoverTarget.current[starId] = 0
      document.body.style.cursor = 'auto'
    },
  }
}

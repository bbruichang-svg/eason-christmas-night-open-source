/**
 * 确定性伪随机（0..1）：与 geometry.js prand 同式（fract(sin) 抖动散列）。
 * 星星的爆散方向 / 呼吸相位 / 淡入错峰由此驱动，刷新不变。
 */
export const prand = (i, salt) => {
  const x = Math.sin((i + 1) * salt) * 43758.5453
  return x - Math.floor(x)
}

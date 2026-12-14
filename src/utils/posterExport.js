/**
 * Stage 2-B · 轻量海报导出：独立 DOM → SVG foreignObject → Canvas 2D → PNG。
 * 不引入大型截图依赖，不截取 WebGL 画布；所有图片内联为 data URL 以避免 canvas 污染。
 */

const DEFAULT_SIZE = { width: 1080, height: 1350 }

async function toDataUrl(src) {
  const res = await fetch(src)
  if (!res.ok) throw new Error(`cover fetch failed: ${res.status}`)
  const blob = await res.blob()
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(new Error('cover read failed'))
    reader.readAsDataURL(blob)
  })
}

/** 克隆节点并内联封面；返回 { clone, coverCount }，不修改屏幕上的 DOM。
 *  带 data-export-ignore 的节点（如「换一句」按钮）在克隆中移除，只留在屏幕上，不进 PNG。 */
async function cloneWithInlineImages(node) {
  const clone = node.cloneNode(true)
  clone.querySelectorAll('[data-export-ignore]').forEach((el) => el.remove())
  const originals = Array.from(node.querySelectorAll('img'))
  const copies = Array.from(clone.querySelectorAll('img'))
  await Promise.all(copies.map(async (img, i) => {
    const src = originals[i]?.getAttribute('src')
    if (!src) return
    if (src.startsWith('data:')) {
      img.setAttribute('src', src)
      return
    }
    try {
      img.setAttribute('src', await toDataUrl(src))
    } catch {
      // 单张封面失败不阻断海报；保留原 src，在报告里记录 coverCount 供验收发现
    }
  }))
  return { clone, coverCount: copies.length }
}

/** 导出 1080×1350 PNG；返回 blob / dataUrl / 实际封面数 */
export async function exportPosterToPng(node, size = DEFAULT_SIZE) {
  const { width, height } = size
  const { clone, coverCount } = await cloneWithInlineImages(node)
  clone.style.width = `${width}px`
  clone.style.height = `${height}px`
  clone.style.transform = 'none'

  const html = new XMLSerializer().serializeToString(clone)
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `<foreignObject x="0" y="0" width="${width}" height="${height}">`,
    `<div xmlns="http://www.w3.org/1999/xhtml">${html}</div>`,
    '</foreignObject></svg>',
  ].join('')
  // data URL（而非 blob URL）：Chrome 下 blob URL 的 SVG foreignObject 会污染 canvas
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`

  try {
    const image = new Image()
    await new Promise((resolve, reject) => {
      image.onload = resolve
      image.onerror = () => reject(new Error('poster svg render failed'))
      image.src = url
    })
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    ctx.drawImage(image, 0, 0, width, height)
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
    if (!blob) throw new Error('poster png encode failed')
    return {
      blob,
      dataUrl: canvas.toDataURL('image/png'),
      width: canvas.width,
      height: canvas.height,
      coverCount,
    }
  } finally {
    // data URL 无需 revoke；保留结构以便后续替换导出后端
  }
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1500)
}

export async function copyText(text) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // 权限被拒时走 execCommand 降级
  }
  try {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    const ok = document.execCommand('copy')
    ta.remove()
    return ok
  } catch {
    return false
  }
}

/** 分享文案：固定主句 + 动态场次编号/日期 */
export function buildShareText(session) {
  if (!session) return ''
  const no = String(session.sessionNumber).padStart(2, '0')
  return [
    '26 场重录音乐会，如果只能选一场，我选了这一天。我的 Eason Night，你呢？',
    `#${no} · ${session.date} ${session.weekday}`,
  ].join('\n')
}

/**
 * 分享给好友的落地页链接（占位）：拿到正式线上地址后只改这一处常量。
 * 链接不带任何参数，好友打开即进入首页，自行点选场次。
 */
export const SHARE_LINK_URL = 'https://REPLACE_WITH_YOUR_LIVE_URL/'

/**
 * 分享链接给好友：优先调用系统分享面板发送 { title, text, url }；
 * 不支持或失败时降级为复制「文案 + 链接」，由调用方按 status 提示。
 * 用户主动取消（AbortError）不算失败，也不复制。
 */
export async function shareLink({ url, text, title }) {
  const combined = `${text}\n${url}`
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, text, url })
      return { status: 'shared' }
    } catch (error) {
      if (error?.name === 'AbortError') return { status: 'cancelled' }
      // 系统分享失败（权限 / 策略 / 浏览器限制）→ 降级复制
    }
  }
  const ok = await copyText(combined)
  return { status: ok ? 'copied' : 'copy_failed', text: combined }
}

/**
 * 系统分享（旧：分享 PNG 文件）：保留供其他调用方使用；分享弹窗已改用 shareLink。
 * 必须同时具备 share + canShare，且 canShare 明确支持带文件的 payload。
 * 取消（AbortError）不是失败；不支持/失败时由调用方走下载+复制降级。
 */
export async function sharePoster({ blob, filename, text }) {
  if (typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function') {
    return { status: 'unsupported' }
  }
  const file = new File([blob], filename, { type: 'image/png' })
  const candidates = [
    { files: [file], title: 'PICK YOUR EASON NIGHT', text },
    { files: [file] },
  ]
  let payload = null
  for (const candidate of candidates) {
    try {
      if (navigator.canShare(candidate)) {
        payload = candidate
        break
      }
    } catch {
      // canShare 抛错视为不支持该 payload
    }
  }
  if (!payload) return { status: 'unsupported' }
  try {
    await navigator.share(payload)
    return { status: 'shared' }
  } catch (error) {
    if (error?.name === 'AbortError') return { status: 'cancelled' }
    return { status: 'failed', error }
  }
}

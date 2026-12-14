import { useRef, useState } from 'react'
import { useStore } from '../store'
import { starColorByKey } from '../data/starColors'
import { exportAllMemoryStars, importAllMemoryStars } from '../utils/memoryDb'
import { STAR_CLIP } from './flow/StepCustomizer'

/** 日期短格式：12月24日 */
function shortDate(ts) {
  const d = new Date(ts)
  return `${d.getMonth() + 1}月${d.getDate()}日`
}

/**
 * 「我的星星」列表（PanelModal panel==='stars' 的 body）：
 * 每条 = 颜色星形 + 歌名 + 日期 + 摘要 + 删除（原地确认）。
 * 删除走 store.deleteStar（存储 + 树上渲染同步消失）。
 * 底部：JSON 导出 / 导入（本地文件，无上传）。
 */
export default function MyStarsBody() {
  const stars = useStore((s) => s.memoryStars)
  const deleteStar = useStore((s) => s.deleteStar)
  const refreshStars = useStore((s) => s.refreshStars)
  const setSelectedStarId = useStore((s) => s.setSelectedStarId)
  const [confirmId, setConfirmId] = useState(null)
  const [ioMsg, setIoMsg] = useState(null) // { ok, text }
  const ioTimer = useRef(null)
  const fileRef = useRef(null)

  /** 提示统一入口：新提示设置前清掉上一个的自动清除定时器（防旧定时器吞掉新提示） */
  const showIo = (ok, text) => {
    setIoMsg({ ok, text })
    if (ioTimer.current) clearTimeout(ioTimer.current)
    ioTimer.current = setTimeout(() => setIoMsg(null), 2500)
  }

  const doExport = async () => {
    try {
      const records = await exportAllMemoryStars()
      const blob = new Blob([JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), stars: records }, null, 2)], {
        type: 'application/json',
      })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `xmas-memories-${new Date().toISOString().slice(0, 10)}.json`
      a.click()
      URL.revokeObjectURL(url)
      showIo(true, `已导出 ${records.length} 颗星`)
    } catch {
      showIo(false, '导出失败')
    }
  }

  const doImport = async (file) => {
    if (!file) return
    try {
      const data = JSON.parse(await file.text())
      const records = Array.isArray(data) ? data : data.stars
      if (!Array.isArray(records) || records.length === 0) throw new Error('empty')
      await importAllMemoryStars(records)
      await refreshStars()
      showIo(true, `已导入 ${records.length} 颗星`)
    } catch {
      showIo(false, '导入失败：文件格式不正确')
    }
    if (fileRef.current) fileRef.current.value = ''
  }

  if (stars.length === 0) {
    return (
      <div className="py-8 text-center" data-testid="stars-empty">
        <p className="text-sm text-[#A9B4D0]">还没有留下一颗星。</p>
        <p className="mt-2 text-xs text-[#A9B4D0]/60">在树下给一首歌留个位置吧。</p>
        <IoRow doExport={doExport} doImport={doImport} fileRef={fileRef} ioMsg={ioMsg} />
      </div>
    )
  }

  return (
    <div>
      <ul className="max-h-72 space-y-1.5 overflow-y-auto" data-testid="my-stars-list">
      {stars.map((r) => {
        const hex = starColorByKey(r.starColor).hex
        const summary = (r.memoryText || '').slice(0, 40)
        return (
          <li key={r.id} data-testid={`star-item-${r.id}`}>
            {confirmId === r.id ? (
              /* 原地删除确认 */
              <div className="flex items-center justify-between rounded-xl border border-[#C77C78]/40 bg-[#2A1A18]/40 px-4 py-2.5">
                <span className="text-xs text-[#C77C78]">删除这颗星？</span>
                <span className="flex gap-2">
                  <button
                    onClick={async () => {
                      setConfirmId(null)
                      await deleteStar(r.id)
                    }}
                    className="rounded-full border border-[#C77C78]/50 px-3 py-1 text-xs text-[#C77C78] transition hover:bg-[#C77C78]/15"
                    data-testid={`star-confirm-${r.id}`}
                  >
                    删除
                  </button>
                  <button
                    onClick={() => setConfirmId(null)}
                    className="rounded-full border border-white/10 px-3 py-1 text-xs text-[#A9B4D0] transition hover:bg-white/5"
                    data-testid={`star-cancel-${r.id}`}
                  >
                    取消
                  </button>
                </span>
              </div>
            ) : (
              <div className="flex items-center gap-3 rounded-xl border border-white/10 px-4 py-2.5 transition hover:border-[#56D0DC]/30 hover:bg-white/5">
                {/* 点击条目 = 打开记忆卡片 */}
                <button
                  onClick={() => setSelectedStarId(r.id)}
                  className="flex min-w-0 flex-1 items-center gap-3 text-left"
                  aria-label={`查看《${r.songTitle}》的记忆`}
                >
                  <span
                    className="block h-3.5 w-3.5 shrink-0"
                    style={{
                      clipPath: STAR_CLIP,
                      background: hex,
                      filter: `drop-shadow(0 0 5px ${hex}88)`,
                    }}
                    aria-hidden
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm text-[#E6EEF5]">《{r.songTitle}》</span>
                    <span className="block truncate text-xs text-[#A9B4D0]/70">
                      {summary ? summary : '（没有留下文字）'}
                    </span>
                  </span>
                  <span className="shrink-0 text-[10px] tabular-nums text-[#C6A96B]/70">
                    {shortDate(r.createdAt)}
                  </span>
                </button>
                <button
                  onClick={() => setConfirmId(r.id)}
                  className="shrink-0 rounded-full px-2 py-1 text-xs text-[#A9B4D0]/60 transition hover:bg-[#C77C78]/15 hover:text-[#C77C78]"
                  aria-label={`删除《${r.songTitle}》的星`}
                  data-testid={`star-delete-${r.id}`}
                >
                  删除
                </button>
              </div>
            )}
          </li>
        )
      })}
      </ul>
      <IoRow doExport={doExport} doImport={doImport} fileRef={fileRef} ioMsg={ioMsg} />
    </div>
  )
}

/** 导出/导入行：本地 JSON，无上传 */
function IoRow({ doExport, doImport, fileRef, ioMsg }) {
  return (
    <div className="mt-4 border-t border-white/10 pt-3" data-testid="stars-io">
      <div className="flex gap-2">
        <button
          onClick={doExport}
          className="cta-btn flex-1 justify-center py-2 text-xs"
          data-testid="stars-export"
        >
          ⬇ 导出 JSON
        </button>
        <button
          onClick={() => fileRef.current?.click()}
          className="cta-btn flex-1 justify-center py-2 text-xs"
          data-testid="stars-import"
        >
          ⬆ 导入 JSON
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(e) => doImport(e.target.files?.[0])}
          data-testid="stars-import-file"
        />
      </div>
      {ioMsg && (
        <p
          className={`mt-2 text-center text-xs ${ioMsg.ok ? 'text-[#7FE8C8]' : 'text-[#C77C78]'}`}
          data-testid="stars-io-msg"
        >
          {ioMsg.text}
        </p>
      )}
    </div>
  )
}

import { useState } from 'react'
import { useStore } from '../store'
import { useRecordingStore } from '../store.recording'

const NAV_ITEMS = [
  { id: 'recording', label: '星历' },
  { id: 'about', label: 'About' },
  { id: 'music', label: 'Music' },
  { id: 'settings', label: 'Settings' },
]

/**
 * 顶部导航：右侧 About / Music / Settings（左上角旧 Logo 已按需求移除）。
 * 桌面端完整显示；移动端只保留菜单入口。
 * Music 项通过 store.musicRequest 信号通知播放器切换（播放逻辑仍在播放器内）。
 */
export default function ChristmasHeader() {
  const setPanel = useStore((s) => s.setPanel)
  const requestMusicToggle = useStore((s) => s.requestMusicToggle)
  const setCameraPanelOpen = useStore((s) => s.setCameraPanelOpen)
  const cameraOn = useStore((s) => s.cameraOn)
  const phase = useStore((s) => s.phase)
  const [menuOpen, setMenuOpen] = useState(false)

  // 首页（树态）保持纯净：星历入口只在点击圣诞树绽放后的星云态出现。
  const navItems = phase === 'nebula' ? NAV_ITEMS : NAV_ITEMS.filter((item) => item.id !== 'recording')

  const handleNav = (id) => {
    setMenuOpen(false)
    if (id === 'recording') {
      useRecordingStore.getState().openCalendar()
      return
    }
    if (id === 'music') {
      requestMusicToggle()
      return
    }
    if (id === 'settings') {
      setPanel('settings')
      return
    }
    setPanel(id)
  }

  return (
    <header className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center justify-end px-5 pt-4 md:px-8 md:pt-5">
      {/* 桌面端导航 */}
      <nav className="pointer-events-auto hidden items-center gap-1 md:flex">
        {navItems.map((item) => (
          <button
            key={item.id}
            onClick={() => handleNav(item.id)}
            className="rounded-full px-4 py-1.5 text-xs tracking-[0.12em] text-[#A9B4D0] transition-colors duration-200 hover:text-[#E6EEF5]"
          >
            {item.label}
            {item.id === 'settings' && cameraOn && (
              <span className="ml-1.5 inline-block h-1.5 w-1.5 rounded-full bg-[#56D0DC] align-middle" />
            )}
          </button>
        ))}
      </nav>

      {/* 移动端菜单入口 */}
      <button
        className="pointer-events-auto flex h-10 w-10 items-center justify-center rounded-full text-[#A9B4D0] transition hover:text-[#E6EEF5] md:hidden"
        onClick={() => setMenuOpen((v) => !v)}
        aria-label="菜单"
      >
        <span className="relative block h-3 w-4">
          <span
            className={`absolute left-0 h-px w-4 bg-current transition-all duration-300 ${
              menuOpen ? 'top-1.5 rotate-45' : 'top-0'
            }`}
          />
          <span
            className={`absolute left-0 top-1.5 h-px w-4 bg-current transition-opacity duration-200 ${
              menuOpen ? 'opacity-0' : 'opacity-100'
            }`}
          />
          <span
            className={`absolute left-0 h-px w-4 bg-current transition-all duration-300 ${
              menuOpen ? 'top-1.5 -rotate-45' : 'top-3'
            }`}
          />
        </span>
      </button>

      {/* 移动端下拉菜单 */}
      {menuOpen && (
        <div
          className="pointer-events-auto absolute right-4 top-16 w-44 overflow-hidden rounded-2xl border border-[#56D0DC]/15 bg-[#102038]/90 backdrop-blur-md md:hidden"
          onClick={() => setMenuOpen(false)}
        >
          {navItems.map((item) => (
            <button
              key={item.id}
              onClick={() => handleNav(item.id)}
              className="block w-full px-5 py-3 text-left text-xs tracking-[0.12em] text-[#A9B4D0] transition-colors hover:bg-white/5 hover:text-[#E6EEF5]"
            >
              {item.label}
            </button>
          ))}
          <button
            onClick={() => {
              setMenuOpen(false)
              setCameraPanelOpen(!useStore.getState().cameraPanelOpen)
            }}
            className="block w-full px-5 py-3 text-left text-xs tracking-[0.12em] text-[#A9B4D0] transition-colors hover:bg-white/5 hover:text-[#E6EEF5] md:hidden"
          >
            Camera
          </button>
        </div>
      )}
    </header>
  )
}

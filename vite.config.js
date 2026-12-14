import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import os from 'node:os'

// 线上沙箱通过 PORT 环境变量注入公网端口（需绑定 0.0.0.0 并放行反代域名）；
// 本地开发无 PORT，保持 127.0.0.1:5173 不变。
const isCloud = Boolean(process.env.PORT)
const host = isCloud ? '0.0.0.0' : '127.0.0.1'
const port = isCloud ? Number(process.env.PORT) : 5173

export default defineConfig({
  plugins: [react()],
  // 依赖预构建缓存放本机临时目录：缓存不随项目盘跨机漂移，
  // 换电脑后首次启动自动全新构建，避开安全删除对缓存目录的批量拦截。
  // 用 os.tmpdir() 自适应当前用户（此前硬编码原作者用户名，换机后 EPERM 无法预构建）。
  cacheDir: `${os.tmpdir().replace(/\\/g, '/')}/vite-xmas-cache`,
  server: {
    host,
    port,
    allowedHosts: true,
    // 开发期把埋点代理到本地小后端（node server/server.mjs，端口 8800）
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8800',
        changeOrigin: true,
      },
    },
  },
  preview: {
    host,
    port,
    allowedHosts: true,
  },
})

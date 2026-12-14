#!/usr/bin/env node
/**
 * 切回「真实素材态」：从项目外备份把真实音频/封面/歌词复制回项目。
 * 用途：自己要重新部署、想让线上恢复真实素材时，部署前跑一次：node scripts/restore-assets.mjs
 *
 * 备份目录默认 <用户主目录>/Backup/圣诞树-真实素材-20261214/real
 * 可用环境变量 ASSETS_BACKUP 指定其他位置（该目录下需有 real/ 子目录）。
 * 注意：备份目录不在项目内、不会被开源上传；若不存在脚本会安全退出。
 */
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { resolve, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { copyFile, copyDir } from './_assetIO.mjs'

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)))
const BACKUP = process.env.ASSETS_BACKUP
  ? resolve(process.env.ASSETS_BACKUP)
  : join(homedir(), 'Backup', '圣诞树-真实素材-20261214')
const SRC = join(BACKUP, 'real')

if (!existsSync(SRC)) {
  console.error(`[restore-assets] 未找到真实素材备份：${SRC}`)
  console.error('[restore-assets] 请先把备份放到该路径，或用 ASSETS_BACKUP 环境变量指定位置。未做任何改动。')
  process.exit(1)
}

// { 备份子路径: 项目目标路径 } —— 目标均为文件，逐项复制覆盖
const FILES = [
  ['src/data/albumLyrics.js', 'src/data/albumLyrics.js'],
  ['src/data/lyrics.js', 'src/data/lyrics.js'],
  ['src/data/christmas-lyrics.js', 'src/data/christmas-lyrics.js'],
  ['src/data/songs.js', 'src/data/songs.js'],
]
const DIRS = [
  ['src/assets/albums', 'src/assets/albums'],
  ['src/assets/albums-small', 'src/assets/albums-small'],
  ['public/audio', 'public/audio'],
]

let n = 0
for (const [from, to] of FILES) {
  if (copyFile(join(SRC, from), join(ROOT, to))) n++
  else console.warn(`  跳过（备份缺失）：${from}`)
}
for (const [from, to] of DIRS) {
  const c = copyDir(join(SRC, from), join(ROOT, to))
  if (c) n++
  else console.warn(`  跳过（备份缺失）：${from}`)
}
console.log(`[restore-assets] 已完成：真实音频/封面/歌词已恢复回项目（${n} 项）。`)
console.log('[restore-assets] 现在 npm run build 后即可部署带真实素材的版本。')
console.log('[restore-assets] 提醒：真实素材受版权保护，勿提交到公开仓库；做完部署记得跑 strip-assets.mjs 切回。')

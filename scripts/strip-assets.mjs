#!/usr/bin/env node
/**
 * 切回「占位开源态」：把占位封面/歌词复制回项目，并删除真实音频。
 * 用途：开源维护时保持工作区干净，或在部署完真实版后切回：node scripts/strip-assets.mjs
 *
 * 备份目录默认 <用户主目录>/Backup/圣诞树-真实素材-20261214/placeholder
 * 可用环境变量 ASSETS_BACKUP 指定其他位置。
 * 本脚本会把真实素材从工作区移除（备份里仍保留，可随时 restore 回来）。
 */
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { resolve, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { copyFile, copyDir, removeDir } from './_assetIO.mjs'

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)))
const BACKUP = process.env.ASSETS_BACKUP
  ? resolve(process.env.ASSETS_BACKUP)
  : join(homedir(), 'Backup', '圣诞树-真实素材-20261214')
const SRC = join(BACKUP, 'placeholder')

if (!existsSync(SRC)) {
  console.error(`[strip-assets] 未找到占位素材备份：${SRC}`)
  console.error('[strip-assets] 未做任何改动。')
  process.exit(1)
}

const FILES = [
  'src/data/albumLyrics.js',
  'src/data/lyrics.js',
  'src/data/christmas-lyrics.js',
  'src/data/songs.js',
]
const DIRS = ['src/assets/albums', 'src/assets/albums-small']

let n = 0
for (const rel of FILES) {
  if (copyFile(join(SRC, rel), join(ROOT, rel))) n++
  else console.warn(`  跳过（备份缺失）：${rel}`)
}
for (const rel of DIRS) {
  const c = copyDir(join(SRC, rel), join(ROOT, rel))
  if (c) n++
  else console.warn(`  跳过（备份缺失）：${rel}`)
}
// 真实音频不进开源仓库：删除项目内音频目录（备份 real/public/audio 仍保留）
const audioDir = join(ROOT, 'public/audio')
if (existsSync(audioDir)) {
  removeDir(audioDir)
  console.log('  已移除 public/audio/（真实音频，备份中仍保留）')
}
console.log(`[strip-assets] 已完成：占位封面/歌词已就位（${n} 项），工作区回到开源态。`)

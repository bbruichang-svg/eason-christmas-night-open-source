/** 切换脚本共用的文件写入工具：逐文件 writeFileSync，规避 Windows 上 cpSync 覆盖报错。 */
import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'

/** 复制单个文件（先建目录，再整内容写入） */
export function copyFile(src, dst) {
  if (!existsSync(src)) return false
  mkdirSync(dirname(dst), { recursive: true })
  writeFileSync(dst, readFileSync(src))
  return true
}

/** 递归复制目录内容（覆盖同名文件），返回复制的文件数 */
export function copyDir(src, dst) {
  if (!existsSync(src)) return 0
  mkdirSync(dst, { recursive: true })
  let n = 0
  for (const ent of readdirSync(src, { withFileTypes: true })) {
    const s = join(src, ent.name)
    const d = join(dst, ent.name)
    if (ent.isDirectory()) n += copyDir(s, d)
    else { writeFileSync(d, readFileSync(s)); n++ }
  }
  return n
}

/** 安全删除目录（存在才删） */
export function removeDir(p) {
  if (existsSync(p)) rmSync(p, { recursive: true, force: true })
}

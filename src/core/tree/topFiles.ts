import type { ScannedFile } from '../types'

/** The N biggest files in a single pass (no full sort of 100k+ entries). */
export function topFiles(files: readonly ScannedFile[], n = 10): ScannedFile[] {
  const top: ScannedFile[] = []
  for (const f of files) {
    if (top.length === n && f.size <= top[n - 1].size) continue
    let i = top.length
    while (i > 0 && top[i - 1].size < f.size) i--
    top.splice(i, 0, f)
    if (top.length > n) top.pop()
  }
  return top
}

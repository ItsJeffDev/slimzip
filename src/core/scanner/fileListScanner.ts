import { isSkippedDir } from '../rules/skipDirs'
import type { ScanResult, ScannedFile, SkippedDir } from '../types'

export interface FlatEntry { path: string; size: number }

/**
 * Fallback for browsers without the File System Access API
 * (<input webkitdirectory>). Paths look like "myproject/src/a.ts".
 * Sizes are already known, so skipped folders are measured exactly for free.
 */
export function scanFileList(entries: FlatEntry[]): ScanResult {
  const files: ScannedFile[] = []
  const skippedMap = new Map<string, SkippedDir>()
  let rootName = ''

  for (const e of entries) {
    const parts = e.path.split('/')
    if (!rootName) rootName = parts[0]
    const rel = parts.slice(1)
    if (!rel.length) continue
    // Only directory segments can be skipped (not the file name itself).
    const idx = rel.slice(0, -1).findIndex(isSkippedDir)
    if (idx >= 0) {
      const key = rel.slice(0, idx + 1).join('/')
      const s = skippedMap.get(key) ?? { path: key, size: 0, files: 0, exact: true }
      s.size += e.size; s.files++
      skippedMap.set(key, s)
    } else files.push({ path: rel.join('/'), size: e.size })
  }
  return { rootName: rootName || 'project', files, skipped: [...skippedMap.values()], errors: [] }
}

import { isSkippedDir } from '../rules/skipDirs'
import type { ScanProgress, ScanResult, ScannedFile, SkippedDir } from '../types'

const BATCH = 64            // parallel getFile() calls
const PROBE_BUDGET = 2000   // max files measured inside a skipped folder

export interface ScanOptions { onProgress?: (p: ScanProgress) => void; signal?: AbortSignal }

const childrenOf = (h: FileSystemDirectoryHandle) =>
  (h as unknown as { values(): AsyncIterable<FileSystemHandle> }).values()

/** Cheap, budgeted size estimate of a folder we will not scan. */
async function probeDirectory(root: FileSystemDirectoryHandle, path: string): Promise<SkippedDir> {
  let size = 0, files = 0, exact = true
  const stack = [root]
  const pending: FileSystemFileHandle[] = []
  outer: while (stack.length) {
    const dir = stack.pop()!
    try {
      for await (const e of childrenOf(dir)) {
        if (e.kind === 'directory') stack.push(e as FileSystemDirectoryHandle)
        else {
          if (pending.length >= PROBE_BUDGET) { exact = false; break outer }
          pending.push(e as FileSystemFileHandle)
        }
      }
    } catch { exact = false }
  }
  for (let i = 0; i < pending.length; i += BATCH) {
    const results = await Promise.all(pending.slice(i, i + BATCH).map(async (handle) => {
      try { return (await handle.getFile()).size }
      catch { exact = false; return null }
    }))
    for (const result of results) if (result !== null) { size += result; files++ }
  }
  return { path, size, files, exact }
}

/** Walk a directory handle. Runs inside a Web Worker. Never modifies anything. */
export async function scanDirectoryHandle(root: FileSystemDirectoryHandle, opts: ScanOptions = {}): Promise<ScanResult> {
  const files: ScannedFile[] = []
  const skipped: SkippedDir[] = []
  const errors: string[] = []
  let bytes = 0
  let lastReport = 0
  const queue = [{ handle: root, path: '' }]

  while (queue.length) {
    if (opts.signal?.aborted) throw new DOMException('Scan cancelled', 'AbortError')
    const { handle, path } = queue.pop()!
    const pending: { path: string; handle: FileSystemFileHandle }[] = []
    try {
      for await (const entry of childrenOf(handle)) {
        const childPath = path ? `${path}/${entry.name}` : entry.name
        if (entry.kind === 'directory') {
          if (isSkippedDir(entry.name)) skipped.push(await probeDirectory(entry as FileSystemDirectoryHandle, childPath))
          else queue.push({ handle: entry as FileSystemDirectoryHandle, path: childPath })
        } else pending.push({ path: childPath, handle: entry as FileSystemFileHandle })
      }
    } catch (e) {
      errors.push(`Could not read folder "${path || root.name}": ${(e as Error).message}`)
      continue
    }
    for (let i = 0; i < pending.length; i += BATCH) {
      await Promise.all(pending.slice(i, i + BATCH).map(async (p) => {
        try {
          const size = (await p.handle.getFile()).size
          files.push({ path: p.path, size }); bytes += size
        } catch (e) { errors.push(`Could not read "${p.path}": ${(e as Error).message}`) }
      }))
    }
    const now = Date.now()
    if (now - lastReport > 150) { lastReport = now; opts.onProgress?.({ files: files.length, bytes, current: path }) }
  }
  opts.onProgress?.({ files: files.length, bytes, current: '' })
  return { rootName: root.name, files, skipped, errors }
}

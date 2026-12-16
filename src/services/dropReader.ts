import { isSkippedDir, type ScanResult, type ScannedFile, type SkippedDir } from '../core'

const PROBE_BUDGET = 500

const readBatch = (r: FileSystemDirectoryReader) => new Promise<FileSystemEntry[]>((res, rej) => r.readEntries(res, rej))
const fileOf = (e: FileSystemFileEntry) => new Promise<File>((res, rej) => e.file(res, rej))

async function listDir(d: FileSystemDirectoryEntry): Promise<FileSystemEntry[]> {
  const reader = d.createReader()
  const all: FileSystemEntry[] = []
  for (;;) {
    const batch = await readBatch(reader)   // readEntries returns max ~100 per call
    if (!batch.length) return all
    all.push(...batch)
  }
}

async function probe(root: FileSystemDirectoryEntry, path: string): Promise<SkippedDir> {
  let size = 0, files = 0, exact = true
  const stack = [root]
  outer: while (stack.length) {
    for (const e of await listDir(stack.pop()!).catch(() => { exact = false; return [] })) {
      if (e.isDirectory) stack.push(e as FileSystemDirectoryEntry)
      else {
        if (files >= PROBE_BUDGET) { exact = false; break outer }
        size += (await fileOf(e as FileSystemFileEntry).catch(() => ({ size: 0 }))).size
        files++
      }
    }
  }
  return { path, size, files, exact }
}

/** Fallback for dropped folders in browsers without getAsFileSystemHandle (Firefox, Safari). */
export async function scanEntry(root: FileSystemDirectoryEntry): Promise<{ result: ScanResult; files: Map<string, File> }> {
  const files: ScannedFile[] = [], skipped: SkippedDir[] = [], errors: string[] = []
  const refs = new Map<string, File>()   // kept so the zipper can read them later
  const stack: { dir: FileSystemDirectoryEntry; path: string }[] = [{ dir: root, path: '' }]
  while (stack.length) {
    const { dir, path } = stack.pop()!
    let kids: FileSystemEntry[]
    try { kids = await listDir(dir) } catch (e) { errors.push(`Could not read folder "${path || root.name}": ${(e as Error).message}`); continue }
    for (const k of kids) {
      const p = path ? `${path}/${k.name}` : k.name
      if (k.isDirectory) {
        if (isSkippedDir(k.name)) skipped.push(await probe(k as FileSystemDirectoryEntry, p))
        else stack.push({ dir: k as FileSystemDirectoryEntry, path: p })
      } else {
        try { const f = await fileOf(k as FileSystemFileEntry); files.push({ path: p, size: f.size }); refs.set(p, f) }
        catch (e) { errors.push(`Could not read "${p}": ${(e as Error).message}`) }
      }
    }
  }
  return { result: { rootName: root.name, files, skipped, errors }, files: refs }
}

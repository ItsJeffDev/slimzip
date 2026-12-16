import { Zip, ZipDeflate, ZipPassThrough, type DeflateOptions } from 'fflate'
import { isIncompressible } from '../size/estimate'

/** Where file bytes come from. Browser and (later) Node CLI each provide one. */
export interface OpenedFile {
  chunks: AsyncIterable<Uint8Array>
  mtime?: number
  /** Store the entry under a different path (an image re-encoded as .webp, say). */
  outPath?: string
}
export interface ZipSource { open(path: string): Promise<OpenedFile> }

export interface ZipExtra { path: string; data: Uint8Array }
export interface ZipProgress { done: number; total: number; bytes: number; current: string }
export interface ZipOptions {
  /** Folder name that wraps every entry, e.g. "my-app/". The original structure is kept below it. */
  prefix?: string
  level?: DeflateOptions['level']
  /** Generated files (PROJECT_MAP.md ...) added after the project files. */
  extras?: ZipExtra[]
  onProgress?: (p: ZipProgress) => void
  signal?: AbortSignal
}
export interface ZipOutput {
  chunks: Uint8Array[]
  size: number
  added: number
  failed: { path: string; reason: string }[]
}

// The zip format cannot store dates outside 1980-2099.
const zipDate = (ms?: number): Date => {
  const d = new Date(ms ?? Date.now())
  const t = d.getTime()
  if (Number.isNaN(t) || t < Date.UTC(1980, 0, 2)) return new Date(Date.UTC(1980, 0, 2))
  return t > Date.UTC(2099, 11, 30) ? new Date(Date.UTC(2099, 11, 30)) : d
}
const reason = (e: unknown) => (e instanceof Error ? e.message : String(e))

/**
 * Stream files into a zip, one at a time, so memory stays near the size of the OUTPUT
 * rather than the input. Files are only read, never modified. A file that cannot be
 * read is skipped and reported instead of failing the whole zip.
 */
export async function zipFiles(paths: readonly string[], source: ZipSource, opts: ZipOptions = {}): Promise<ZipOutput> {
  const prefix = opts.prefix ?? ''
  const level = opts.level ?? 6
  const chunks: Uint8Array[] = []
  const failed: ZipOutput['failed'] = []
  let size = 0, added = 0, bytes = 0

  let finish!: () => void
  let fail!: (e: Error) => void
  const finished = new Promise<void>((res, rej) => { finish = res; fail = rej })
  const zip = new Zip((err, chunk, final) => {
    if (err) return fail(err)
    chunks.push(chunk); size += chunk.length
    if (final) finish()
  })

  const total = paths.length + (opts.extras?.length ?? 0)
  const report = (current: string) => opts.onProgress?.({ done: added + failed.length, total, bytes, current })

  for (const path of paths) {
    if (opts.signal?.aborted) { zip.terminate(); throw new DOMException('Zip cancelled', 'AbortError') }
    let opened: OpenedFile
    try { opened = await source.open(path) }
    catch (e) { failed.push({ path, reason: reason(e) }); report(path); continue }   // nothing written for it

    const name = prefix + (opened.outPath ?? path)
    const entry = isIncompressible(opened.outPath ?? path) ? new ZipPassThrough(name) : new ZipDeflate(name, { level })
    entry.mtime = zipDate(opened.mtime)
    zip.add(entry)
    try {
      for await (const c of opened.chunks) { entry.push(c, false); bytes += c.length }
      added++
    } catch (e) {
      failed.push({ path, reason: `Read error, entry may be truncated: ${reason(e)}` })
    }
    entry.push(new Uint8Array(0), true)
    report(path)
  }

  for (const x of opts.extras ?? []) {
    const entry = new ZipDeflate(prefix + x.path, { level })
    entry.mtime = zipDate()
    zip.add(entry)
    entry.push(x.data, true)
    added++; bytes += x.data.length
    report(x.path)
  }

  zip.end()
  await finished
  return { chunks, size, added, failed }
}

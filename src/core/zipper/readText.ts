import type { OpenedFile } from './zipper'

/** Read a whole file as UTF-8 text. Returns null if it is bigger than maxBytes or looks binary (NUL bytes). */
export async function readText(opened: OpenedFile, maxBytes: number): Promise<string | null> {
  const parts: Uint8Array[] = []
  let total = 0
  for await (const c of opened.chunks) {
    if (parts.length === 0 && c.subarray(0, 8192).includes(0)) return null
    total += c.length
    if (total > maxBytes) return null
    parts.push(c)
  }
  const all = new Uint8Array(total)
  let o = 0
  for (const p of parts) { all.set(p, o); o += p.length }
  return new TextDecoder('utf-8').decode(all)
}

/** Read a whole file as bytes. Returns null if it is bigger than maxBytes. */
export async function readBytes(opened: OpenedFile, maxBytes: number): Promise<Uint8Array | null> {
  const parts: Uint8Array[] = []
  let total = 0
  for await (const c of opened.chunks) {
    total += c.length
    if (total > maxBytes) return null
    parts.push(c)
  }
  const all = new Uint8Array(total)
  let o = 0
  for (const p of parts) { all.set(p, o); o += p.length }
  return all
}

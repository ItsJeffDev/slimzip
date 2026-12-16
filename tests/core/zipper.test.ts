import { describe, expect, it } from 'vitest'
import { unzipSync, strFromU8 } from 'fflate'
import { buildTree, listIncludedFiles, scanFileList, zipFiles, type ZipSource } from '../../src/core'

const enc = new TextEncoder()
/** In-memory source that yields each file in two chunks, like a real stream. */
const memSource = (files: Record<string, string | Error>, mtime?: number): ZipSource => ({
  async open(path) {
    const v = files[path]
    if (v === undefined || v instanceof Error) throw v ?? new Error('missing')
    const bytes = enc.encode(v)
    const mid = Math.floor(bytes.length / 2)
    return { mtime, chunks: (async function* () { yield bytes.slice(0, mid); yield bytes.slice(mid) })() }
  },
})
const zipAll = async (paths: string[], source: ZipSource, opts = {}) => {
  const out = await zipFiles(paths, source, opts)
  const buf = new Uint8Array(out.size)
  let o = 0
  for (const c of out.chunks) { buf.set(c, o); o += c.length }
  return { out, entries: unzipSync(buf) }
}

describe('zipFiles', () => {
  it('round-trips content and preserves folder structure under a prefix', async () => {
    const files = { 'package.json': '{"a":1}', 'src/main.ts': 'console.log("hi")\n'.repeat(50), 'src/ui/a.vue': '<template/>' }
    const { out, entries } = await zipAll(Object.keys(files), memSource(files), { prefix: 'app/' })
    expect(Object.keys(entries).sort()).toEqual(['app/package.json', 'app/src/main.ts', 'app/src/ui/a.vue'])
    expect(strFromU8(entries['app/src/main.ts'])).toBe(files['src/main.ts'])
    expect(out.added).toBe(3)
    expect(out.failed).toEqual([])
  })
  it('actually compresses text and stores images as-is', async () => {
    const text = 'abcabcabc'.repeat(2000)
    const { out } = await zipAll(['a.ts'], memSource({ 'a.ts': text }))
    expect(out.size).toBeLessThan(text.length / 5)
    const png = 'x'.repeat(5000)
    const stored = await zipAll(['a.png'], memSource({ 'a.png': png }))
    expect(stored.out.size).toBeGreaterThan(5000)   // passthrough: bytes + headers
    expect(strFromU8(stored.entries['a.png'])).toBe(png)
  })
  it('handles empty files', async () => {
    const { entries } = await zipAll(['empty.txt'], memSource({ 'empty.txt': '' }))
    expect(entries['empty.txt'].length).toBe(0)
  })
  it('skips unreadable files and reports them instead of failing', async () => {
    const files = { 'ok.ts': 'fine', 'locked.ts': new Error('Permission denied') }
    const { out, entries } = await zipAll(['ok.ts', 'locked.ts'], memSource(files))
    expect(Object.keys(entries)).toEqual(['ok.ts'])
    expect(out.failed).toEqual([{ path: 'locked.ts', reason: 'Permission denied' }])
  })
  it('accepts odd timestamps without throwing', async () => {
    await expect(zipAll(['a.ts'], memSource({ 'a.ts': 'x' }, 0))).resolves.toBeTruthy()          // 1970
    await expect(zipAll(['a.ts'], memSource({ 'a.ts': 'x' }, 9e12))).resolves.toBeTruthy()       // year 2255
  })
  it('adds generated extra files', async () => {
    const { entries } = await zipAll(['a.ts'], memSource({ 'a.ts': 'x' }), { extras: [{ path: 'PROJECT_MAP.md', data: enc.encode('# map') }] })
    expect(strFromU8(entries['PROJECT_MAP.md'])).toBe('# map')
  })
  it('reports progress and supports cancellation', async () => {
    const seen: number[] = []
    await zipAll(['a', 'b'], memSource({ a: '1', b: '2' }), { onProgress: (p: { done: number }) => seen.push(p.done) })
    expect(seen).toEqual([1, 2])
    const ctl = new AbortController(); ctl.abort()
    await expect(zipFiles(['a'], memSource({ a: '1' }), { signal: ctl.signal })).rejects.toThrow('cancelled')
  })
})

describe('listIncludedFiles', () => {
  const root = buildTree(scanFileList(['p/a.ts', 'p/src/b.ts', 'p/dist/c.js', 'p/node_modules/x/y.js'].map((path) => ({ path, size: 10 }))))
  it('lists only included files, never skipped folders, sorted', () => {
    expect(listIncludedFiles(root, new Set(['dist']))).toEqual(['a.ts', 'src/b.ts'])
  })
})

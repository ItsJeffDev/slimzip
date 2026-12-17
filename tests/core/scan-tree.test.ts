import { describe, expect, it } from 'vitest'
import { buildTree, computeIncluded, flattenVisible, scanDirectoryHandle, scanFileList, setIncluded, topFiles, isSkippedDir } from '../../src/core'

const sample = scanFileList([
  { path: 'app/package.json', size: 100 },
  { path: 'app/src/main.ts', size: 400 },
  { path: 'app/src/ui/Button.vue', size: 300 },
  { path: 'app/node_modules/a/index.js', size: 5000 },
  { path: 'app/node_modules/b/index.js', size: 7000 },
  { path: 'app/.git/objects/x', size: 900 },
])

describe('scanFileList', () => {
  it('skips heavy folders at directory level but measures them', () => {
    expect(sample.rootName).toBe('app')
    expect(sample.files.map((f) => f.path).sort()).toEqual(['package.json', 'src/main.ts', 'src/ui/Button.vue'])
    const nm = sample.skipped.find((s) => s.path === 'node_modules')!
    expect(nm.size).toBe(12000)
    expect(nm.files).toBe(2)
  })
  it('does not treat a file named like a skipped folder as skipped', () => {
    const r = scanFileList([{ path: 'p/venv', size: 1 }])
    expect(r.files).toHaveLength(1)
    expect(isSkippedDir('venv')).toBe(true)
  })
})

describe('scanDirectoryHandle', () => {
  it('measures skipped folder files in bounded parallel batches', async () => {
    let active = 0
    let peak = 0
    const handles = Array.from({ length: 130 }, (_, i) => ({
      name: `file-${i}.js`,
      kind: 'file',
      getFile: async () => {
        active++
        peak = Math.max(peak, active)
        await new Promise((resolve) => setTimeout(resolve, 0))
        active--
        return { size: 10 }
      },
    }))
    const skippedDir = {
      name: 'node_modules',
      kind: 'directory',
      async *values() { yield* handles },
    } as unknown as FileSystemDirectoryHandle
    const root = {
      name: 'app',
      kind: 'directory',
      async *values() { yield skippedDir },
    } as unknown as FileSystemDirectoryHandle

    const result = await scanDirectoryHandle(root)

    expect(result.files).toEqual([])
    expect(result.skipped).toEqual([{ path: 'node_modules', size: 1300, files: 130, exact: true }])
    expect(peak).toBeGreaterThan(1)
    expect(peak).toBeLessThanOrEqual(64)
  })
})

describe('buildTree', () => {
  const root = buildTree(sample)
  it('aggregates sizes and sorts by size', () => {
    expect(root.size).toBe(100 + 400 + 300 + 12000 + 900)
    expect(root.selectable).toBe(800)
    expect(root.children[0].name).toBe('node_modules')
  })
})

describe('selection', () => {
  const root = buildTree(sample)
  const src = root.children.find((c) => c.name === 'src')!
  it('excludes a folder and counts only included bytes', () => {
    const ex = setIncluded(src, false, new Set())
    expect(computeIncluded(root, ex).size).toBe(100)
  })
  it('re-including a child of an excluded folder keeps its siblings excluded', () => {
    const ex = setIncluded(src, false, new Set())
    const main = src.children.find((c) => c.name === 'main.ts')!
    const next = setIncluded(main, true, ex)
    expect(computeIncluded(root, next).size).toBe(100 + 400)
  })
  it('skipped folders never count', () => {
    expect(computeIncluded(root, new Set()).size).toBe(800)
  })
})

describe('flattenVisible + topFiles', () => {
  const root = buildTree(sample)
  it('shows only expanded folders, and search opens matching branches', () => {
    const base = { excluded: new Set<string>(), sort: 'size' as const }
    expect(flattenVisible(root, { ...base, expanded: new Set(), query: '' }).some((r) => r.node.name === 'Button.vue')).toBe(false)
    expect(flattenVisible(root, { ...base, expanded: new Set(), query: 'button' }).map((r) => r.node.name)).toEqual(['src', 'ui', 'Button.vue'])
  })
  it('returns the biggest files in order', () => {
    expect(topFiles(sample.files, 2).map((f) => f.size)).toEqual([400, 300])
  })
})

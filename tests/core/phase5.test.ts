import { describe, expect, it } from 'vitest'
import { unzipSync } from 'fflate'
import {
  buildTree, computeIncluded, domainOf, estimateImageBytes, generateProjectMap, imageNote, isProtected, listIncludedNodes,
  imageFormatFor, MB, outPathFor, planAutoFit, planSplit, replacementSource, scanFileList, summarizeImages, swapExt, targetSize, valueOf, zipFiles,
  DEFAULT_IMAGE_SETTINGS, type ImageSettings, type ZipSource,
} from '../../src/core'

const f = (path: string, size: number) => ({ path, size, est: size })

describe('auto-fit', () => {
  const files = [
    f('src/main.ts', 5 * MB), f('package.json', 1000), f('README.md', 2 * MB), f('docs/guide.md', 3 * MB),
    f('assets/video.mp4', 12 * MB), f('assets/hero.png', 6 * MB), f('tests/a.test.ts', 1 * MB), f('data/big.csv', 8 * MB), f('logs/app.log', 4 * MB),
  ]
  const total = files.reduce((s, x) => s + x.est, 0)

  it('removes the lowest-value tier first, biggest first, and stops as soon as it fits', () => {
    const r = planAutoFit(files, total, 28 * MB)     // total is ~41 MB, target ~26.6 MB
    expect(r.removed.map((x) => x.path)).toEqual(['assets/video.mp4', 'logs/app.log'])
    expect(r.fits).toBe(true)
    expect(r.finalEst).toBeLessThanOrEqual(28 * MB * 0.95)
    expect(r.savedEst).toBe(16 * MB)
  })
  it('moves to images and data, then tests and docs, as needed', () => {
    const r = planAutoFit(files, total, 8 * MB)
    const paths = r.removed.map((x) => x.path)
    expect(paths.slice(0, 2)).toEqual(['assets/video.mp4', 'logs/app.log'])
    expect(paths.indexOf('data/big.csv')).toBeLessThan(paths.indexOf('docs/guide.md'))
    expect(paths.indexOf('assets/hero.png')).toBeLessThan(paths.indexOf('tests/a.test.ts'))
  })
  it('never removes source code, manifests or the README, and says when it cannot fit', () => {
    const r = planAutoFit(files, total, 1 * MB)
    const kept = new Set(files.map((x) => x.path))
    r.removed.forEach((x) => kept.delete(x.path))
    expect([...kept].sort()).toEqual(['README.md', 'package.json', 'src/main.ts'])
    expect(r.fits).toBe(false)
  })
  it('does nothing when it already fits', () => {
    expect(planAutoFit(files, 1 * MB, 25 * MB).removed).toEqual([])
  })
  it('classifies files with a reason', () => {
    expect(valueOf('a/b.mp4', 1)?.reason).toBe('Video or audio')
    expect(valueOf('src/__snapshots__/x.snap', 1)?.reason).toBe('Test fixture')
    expect(valueOf('x/data.json', 300 * 1024)?.reason).toBe('Large data file')
    expect(valueOf('x/data.json', 1000)).toBeNull()      // small json can be code config
    expect(valueOf('src/app.ts', 1)).toBeNull()
    expect(isProtected('tsconfig.app.json')).toBe(true)
    expect(isProtected('vite.config.ts')).toBe(true)
  })
})

describe('split mode', () => {
  const mk = (n: number, dir: string, size: number) => Array.from({ length: n }, (_, i) => ({ path: `${dir}/f${i}.ts`, est: size }))
  const files = [
    { path: 'package.json', est: 1000 }, { path: 'README.md', est: 2000 },
    ...mk(10, 'frontend/src', 1 * MB), ...mk(10, 'backend/api', 1 * MB), ...mk(4, 'tests/unit', 1 * MB), ...mk(3, 'docs', 1 * MB),
  ]
  const limit = 10 * MB

  it('puts every file in exactly one part and keeps every part under the cap', () => {
    const parts = planSplit(files, limit, 0.9)
    const all = parts.flatMap((p) => p.paths)
    expect(all.length).toBe(files.length)
    expect(new Set(all).size).toBe(files.length)
    for (const p of parts) expect(p.est).toBeLessThanOrEqual(limit * 0.9)
    expect(parts.length).toBeGreaterThan(2)
  })
  it('groups related folders and puts config (package.json, README) in Part 1', () => {
    const parts = planSplit(files, limit, 0.9)
    expect(parts[0].paths).toContain('package.json')
    expect(parts[0].label.startsWith('Part 1:')).toBe(true)
    const holding = (prefix: string) => new Set(parts.filter((p) => p.paths.some((x) => x.startsWith(prefix))).map((p) => p.label))
    expect(holding('docs/').size).toBe(1)
    expect(holding('tests/').size).toBe(1)
  })
  it('returns a single part when everything fits', () => {
    expect(planSplit(files.slice(0, 4), limit)).toHaveLength(1)
    expect(planSplit([], limit)).toEqual([])
  })
  it('breaks an oversized folder into sub-folders, then single files, and gives a lone huge file its own part', () => {
    const big = [...mk(30, 'frontend/src/a', 1 * MB), ...mk(30, 'frontend/src/b', 1 * MB), { path: 'assets/huge.bin', est: 40 * MB }]
    const parts = planSplit(big, limit, 0.9)
    expect(parts.flatMap((p) => p.paths).length).toBe(big.length)
    expect(parts.find((p) => p.paths.includes('assets/huge.bin'))!.paths).toEqual(['assets/huge.bin'])
  })
  it('is deterministic', () => {
    expect(planSplit(files, limit)).toEqual(planSplit([...files].reverse(), limit))
  })
  it('classifies folders into logical domains', () => {
    expect(domainOf('package.json')).toBe('Config')
    expect(domainOf('frontend/src/a.ts')).toBe('Frontend')
    expect(domainOf('src/components/Button.vue')).toBe('Frontend')
    expect(domainOf('src/api/user.ts')).toBe('Backend')
    expect(domainOf('app/controllers/a.php')).toBe('Backend')
    expect(domainOf('tests/a.ts')).toBe('Tests')
    expect(domainOf('lib/util.ts')).toBe('Source')
  })
})

describe('image planning', () => {
  it('compresses images by default', () => {
    expect(DEFAULT_IMAGE_SETTINGS.mode).toBe('compress')
    expect(DEFAULT_IMAGE_SETTINGS.format).toBe('auto')
  })

  const S = (o: Partial<ImageSettings>): ImageSettings => ({ ...DEFAULT_IMAGE_SETTINGS, ...o })
  it('estimates sizes per mode and never grows a file', () => {
    expect(estimateImageBytes('a.png', 4 * MB, S({ mode: 'keep' }))).toBe(4 * MB)
    const compress = estimateImageBytes('a.png', 4 * MB, S({ mode: 'compress', quality: 0.75 }))
    expect(compress).toBe(4 * MB)
    expect(estimateImageBytes('a.png', 4 * MB, S({ mode: 'compress', format: 'webp' }))).toBeLessThan(4 * MB)
    expect(estimateImageBytes('a.jpg', 4 * MB, S({ mode: 'compress', quality: 0.75 }))).toBeLessThan(4 * MB)
    expect(estimateImageBytes('a.png', 4 * MB, S({ mode: 'downscale', maxDim: 800 }))).toBeLessThan(compress)
    expect(estimateImageBytes('a.png', 4 * MB, S({ mode: 'placeholder' }))).toBeLessThan(1000)
    expect(estimateImageBytes('a.png', 30_000, S({ mode: 'compress', quality: 0.95 }))).toBeLessThanOrEqual(30_000)
  })
  it('leaves small images and non-raster files alone', () => {
    expect(estimateImageBytes('icon.png', 5000, S({ mode: 'placeholder' }))).toBe(5000)
    expect(estimateImageBytes('logo.svg', 90_000, S({ mode: 'compress' }))).toBe(Math.ceil(90_000 * 0.28))
  })
  it('computes target dimensions without enlarging', () => {
    expect(targetSize(4000, 2000, 1000)).toEqual({ w: 1000, h: 500 })
    expect(targetSize(800, 600, 1600)).toEqual({ w: 800, h: 600 })
    expect(targetSize(1, 5000, 100)).toEqual({ w: 1, h: 100 })
  })
  it('renames extensions safely', () => {
    expect(swapExt('img/a.b.png', 'webp')).toBe('img/a.b.webp')
    expect(swapExt('img.d/logo', 'webp')).toBe('img.d/logo.webp')
    expect(outPathFor('x/photo.PNG', 'jpeg')).toBe('x/photo.jpg')
  })
  it('auto-matches each image format and preserves its extension when possible', () => {
    expect(imageFormatFor('x/photo.PNG', 'auto')).toBe('png')
    expect(imageFormatFor('x/photo.jpeg', 'auto')).toBe('jpeg')
    expect(imageFormatFor('x/photo.webp', 'auto')).toBe('webp')
    expect(imageFormatFor('x/photo.bmp', 'auto')).toBe('png')
    expect(outPathFor('x/photo.jpeg', 'auto')).toBe('x/photo.jpeg')
    expect(outPathFor('x/photo.bmp', 'auto')).toBe('x/photo.png')
  })
  it('summarizes included images only', () => {
    const root = buildTree(scanFileList([
      { path: 'p/a.png', size: 2 * MB }, { path: 'p/b.jpg', size: 1 * MB }, { path: 'p/tiny.png', size: 3000 }, { path: 'p/skip/c.png', size: 9 * MB },
    ]))
    const s = summarizeImages(root, new Set(['skip']), S({ mode: 'compress' }))
    expect(s.count).toBe(2); expect(s.tiny).toBe(1); expect(s.bytes).toBe(3 * MB); expect(s.estAfter).toBeLessThan(3 * MB)
  })
  it('records original name and dimensions in the map note', () => {
    const base = { path: 'img/hero.png', outPath: 'img/hero.webp', origW: 2400, origH: 1600, newW: 1200, newH: 800, origSize: 2 * MB, newSize: 150 * 1024 }
    expect(imageNote({ ...base, mode: 'downscale' })).toBe('now `img/hero.webp`; re-encoded 2400x1600 -> 1200x800, 2.0 MB -> 150 KB')
    expect(imageNote({ ...base, mode: 'placeholder', outPath: 'img/hero.png' })).toContain('original 2400x1600, 2.0 MB')
  })
})

describe('meter uses image estimates', () => {
  const root = buildTree(scanFileList([{ path: 'p/a.png', size: 4 * MB }, { path: 'p/b.ts', size: 1000 }]))
  it('computeIncluded accepts a custom estimator', () => {
    const before = computeIncluded(root, new Set()).est
    const after = computeIncluded(root, new Set(), (n) => (n.path.endsWith('.png') ? 100_000 : n.est)).est
    expect(before).toBeGreaterThan(4 * MB)
    expect(after).toBe(100_000 + Math.ceil(1000 * 0.28))
  })
  it('lists included file nodes sorted by path', () => {
    expect(listIncludedNodes(root, new Set(['a.png'])).map((n) => n.path)).toEqual(['b.ts'])
  })
})

describe('zipping processed images', () => {
  const enc = new TextEncoder()
  const base: ZipSource = { async open(path) { return { chunks: (async function* () { yield enc.encode('ORIGINAL ' + path) })() } } }
  it('stores replacement bytes under the new name and leaves other files alone', async () => {
    const repl = new Map([['img/hero.png', { path: 'img/hero.png', outPath: 'img/hero.webp', data: enc.encode('SMALL') }]])
    const out = await zipFiles(['img/hero.png', 'a.ts'], replacementSource(base, repl), { prefix: 'p/' })
    const buf = new Uint8Array(out.size); let o = 0
    for (const c of out.chunks) { buf.set(c, o); o += c.length }
    const files = unzipSync(buf)
    expect(Object.keys(files).sort()).toEqual(['p/a.ts', 'p/img/hero.webp'])
    expect(new TextDecoder().decode(files['p/img/hero.webp'])).toBe('SMALL')
  })
})

describe('project map for split archives', () => {
  const root = buildTree(scanFileList([{ path: 'demo/a.ts', size: 10 }, { path: 'demo/b.ts', size: 10 }]))
  it('explains which part you are reading and lists all parts', () => {
    const md = generateProjectMap({
      name: 'demo', root, excluded: new Set(), reasons: new Map(), includedFiles: new Set(['a.ts', 'b.ts']), detected: [], manifests: {},
      redacted: [], removedForSecrets: [], modified: [{ path: 'img/x.png', note: 'now `img/x.webp`; re-encoded' }],
      part: { index: 2, total: 3, parts: [{ label: 'Part 1: Config', files: 2 }, { label: 'Part 2: Frontend', files: 5 }, { label: 'Part 3: Backend', files: 4 }] },
    })
    expect(md).toContain('You are reading **Part 2 of 3**')
    expect(md).toContain('| Part 3: Backend | 4 |')
    expect(md).toContain('- `img/x.png`: now `img/x.webp`; re-encoded')
  })
})

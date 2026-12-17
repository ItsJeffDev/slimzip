import { describe, expect, it } from 'vitest'
import {
  buildGroups, buildReport, buildTree, compareToPrevious, computeIncluded, contextLevel, effectiveExcluded, estimateTokens, fenceFor,
  fileSection, formatPercent, formatTokens, isTextPath, langOf, loadHistory, loadProfiles, makeProfile, MB, parseGitignore, parseProfile, ProfileError,
  recordHistory, saveProfiles, savingsBreakdown, scanFileList, serializeProfile, singleFileHeader, summaryText, updateCustomGroup,
  upsertProfile, DEFAULT_IMAGE_SETTINGS, limitBytes, type KeyValueStorage, type Profile,
} from '../../src/core'

const memory = (): KeyValueStorage & { data: Map<string, string> } => {
  const data = new Map<string, string>()
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) }
}
const base = (over: Partial<Profile> = {}): Profile => makeProfile({
  name: 'web app', project: 'demo', limit: { mode: 'custom', customMb: 12 }, groups: { junk: true, locks: false, vue: true },
  customRules: ['*.snap', '/legacy/'], images: { ...DEFAULT_IMAGE_SETTINGS, mode: 'compress' }, includeMap: true, splitMode: true,
  excludePaths: ['src/big.ts'], includePaths: ['dist/keep.js'], ...over,
}, 1_700_000_000_000)

describe('limits', () => {
  it('the preset limit is 25 MB and the id carries no brand name', () => {
    expect(limitBytes({ mode: 'default', customMb: 1 })).toBe(25 * MB)
  })
  it('formats measured savings to the requested precision', () => {
    expect(formatPercent(395 * MB - 4.1 * MB, 395 * MB, 2)).toBe('98.96%')
  })
})

describe('profiles', () => {
  it('round-trips through JSON', () => {
    const p = base()
    expect(parseProfile(serializeProfile(p))).toEqual(p)
  })
  it('keeps an explicitly selected format from an imported profile', () => {
    const p = base({ images: { ...DEFAULT_IMAGE_SETTINGS, format: 'webp' } })
    expect(parseProfile(serializeProfile(p)).images.format).toBe('webp')
  })
  it('rejects things that are not profiles, with a friendly message', () => {
    expect(() => parseProfile('not json')).toThrow(ProfileError)
    expect(() => parseProfile('{"hello":1}')).toThrow(/does not look like a SlimZip profile/)
    expect(() => parseProfile(JSON.stringify({ format: 'slimzip-profile', version: 9 }))).toThrow(/version 9/)
  })
  it('validates and clamps untrusted input', () => {
    const evil = { format: 'slimzip-profile', version: 1, name: 'x\u0000\u0007y'.repeat(100), limit: { mode: 'rm -rf', customMb: -5 },
      groups: { vue: true, '../x': true, junk: 'yes' }, customRules: ['ok', 7, null, 'a'.repeat(999)],
      images: { mode: 'explode', quality: 9, maxDim: 1, format: 'gif' }, excludePaths: Array.from({ length: 9000 }, (_, i) => 'p' + i), splitMode: 'true' }
    const p = parseProfile(JSON.stringify(evil))
    expect(p.name.length).toBeLessThanOrEqual(80)
    expect(p.name).not.toMatch(/[\u0000-\u001f]/)
    expect(p.limit).toEqual({ mode: 'default', customMb: 0.1 })
    expect(p.groups).toEqual({ vue: true })
    expect(p.customRules).toEqual(['ok', 'a'.repeat(300)])
    expect(p.images).toEqual({ mode: 'compress', quality: 0.95, maxDim: 200, format: 'auto' })
    expect(p.excludePaths).toHaveLength(5000)
    expect(p.splitMode).toBe(false)
  })
  it('stores, replaces by name and survives corrupt storage', () => {
    const st = memory()
    expect(loadProfiles(st)).toEqual([])
    saveProfiles(st, upsertProfile(upsertProfile([], base({ name: 'a' })), base({ name: 'b' })))
    expect(loadProfiles(st).map((p) => p.name)).toEqual(['b', 'a'])
    expect(upsertProfile(loadProfiles(st), base({ name: 'a', splitMode: false })).map((p) => p.name)).toEqual(['a', 'b'])
    st.setItem('slimzip:profiles', '{{{')
    expect(loadProfiles(st)).toEqual([])
    st.setItem('slimzip:profiles', JSON.stringify([{ nope: 1 }, base()]))
    expect(loadProfiles(st)).toHaveLength(1)
  })
})

describe('.gitignore import', () => {
  it('keeps patterns, drops comments and blanks, counts unsupported negations', () => {
    const r = parseGitignore('# deps\nnode_modules/\n\n*.log\r\n!keep.log\n/dist/\n\\#literal\nnode_modules/\n')
    expect(r.patterns).toEqual(['node_modules/', '*.log', '/dist/', '#literal'])
    expect(r.unsupported).toBe(1)
  })
})

describe('custom rules group', () => {
  const files = ['package.json', 'src/a.ts', 'src/a.snap', 'legacy/old.js', 'dist/x.js']
  const root = buildTree(scanFileList(files.map((p) => ({ path: 'p/' + p, size: 1000 }))))
  const groups = buildGroups(root, files)
  it('adds a group whose matches are excluded, and removes them again when cleared', () => {
    const start = effectiveExcluded(groups)
    const a = updateCustomGroup(groups, root, ['*.snap', '/legacy/'], start)
    expect(a.groups.find((g) => g.id === 'custom')!.active).toBe(true)
    expect(a.excluded.has('src/a.snap')).toBe(true)
    expect(a.excluded.has('legacy')).toBe(true)
    const b = updateCustomGroup(a.groups, root, ['/legacy/'], a.excluded)
    expect(b.excluded.has('src/a.snap')).toBe(false)
    expect(b.excluded.has('legacy')).toBe(true)
    const c = updateCustomGroup(b.groups, root, [], b.excluded)
    expect(c.groups.some((g) => g.id === 'custom')).toBe(false)
    expect(c.excluded.has('legacy')).toBe(false)
  })
  it('does not release a path another active group still claims', () => {
    const a = updateCustomGroup(groups, root, ['dist/'], effectiveExcluded(groups))
    const b = updateCustomGroup(a.groups, root, [], a.excluded)
    expect(b.excluded.has('dist')).toBe(effectiveExcluded(groups).has('dist'))
  })
})

describe('token estimate', () => {
  it('estimates from text bytes and warns relative to a context window', () => {
    expect(estimateTokens(3600)).toBe(1000)
    expect(contextLevel(50_000)).toBe('ok')
    expect(contextLevel(150_000)).toBe('close')
    expect(contextLevel(250_000)).toBe('over')
    expect(formatTokens(950)).toBe('950'); expect(formatTokens(142_000)).toBe('142K'); expect(formatTokens(2_400_000)).toBe('2.4M')
  })
  it('counts only text files in the included total', () => {
    const root = buildTree(scanFileList([{ path: 'p/a.ts', size: 3600 }, { path: 'p/logo.png', size: 9_000_000 }, { path: 'p/b.mp4', size: 5000 }]))
    const t = computeIncluded(root, new Set())
    expect(t.textBytes).toBe(3600)
    expect(isTextPath('src/a.ts')).toBe(true); expect(isTextPath('x.png')).toBe(false); expect(isTextPath('Dockerfile')).toBe(true)
  })
})

describe('single-file export', () => {
  it('uses a fence longer than any backtick run inside the file', () => {
    expect(fenceFor('plain')).toBe('```')
    expect(fenceFor('has ``` inside')).toBe('````')
    expect(fenceFor('a ````` b')).toBe('``````')
  })
  it('writes a path header, a language and exactly one trailing newline', () => {
    expect(fileSection('src/a.ts', 'const a = 1')).toBe('## `src/a.ts`\n\n```ts\nconst a = 1\n```\n\n')
    expect(fileSection('x.md', 'hi\n')).toBe('## `x.md`\n\n```markdown\nhi\n```\n\n')
    expect(langOf('Dockerfile')).toBe('')
  })
  it('builds a header with the map and an index', () => {
    const h = singleFileHeader({ name: 'demo', files: ['a.ts', 'b.ts'], omitted: 3, tokens: 1234, mapText: '# PROJECT_MAP: demo' })
    expect(h).toContain('# demo: all source in one file')
    expect(h).toContain('2 text files, about 1,234 tokens (estimate)')
    expect(h).toContain('3 files were left out')
    expect(h).toContain('# PROJECT_MAP: demo')
    expect(h).toContain('- `a.ts`')
  })
})

describe('report and history', () => {
  const root = buildTree(scanFileList([
    { path: 'p/src/a.ts', size: 1000 }, { path: 'p/dist/x.js', size: 50_000 }, { path: 'p/package-lock.json', size: 20_000 },
    { path: 'p/node_modules/x/i.js', size: 900_000 }, { path: 'p/video/a.mp4', size: 30_000 },
  ]))
  const reasons = new Map([['dist', 'Vue'], ['package-lock.json', 'Lock files'], ['video/a.mp4', 'Auto-fit: Video or audio']])
  const excluded = new Set(['dist', 'package-lock.json', 'video/a.mp4'])

  it('attributes every excluded byte to the rule that removed it', () => {
    const cats = savingsBreakdown(root, excluded, reasons)
    expect(cats).toEqual([
      { label: 'Skipped folders', bytes: 900_000 }, { label: 'Vue', bytes: 50_000 }, { label: 'Auto-fit', bytes: 30_000 }, { label: 'Lock files', bytes: 20_000 },
    ])
    expect(savingsBreakdown(root, new Set(['dist']), new Map()).find((c) => c.label === 'Removed by you')!.bytes).toBe(50_000)
  })
  it('builds a report with image and compression savings, ordered, with a tail bucket', () => {
    const r = buildReport({
      originalSize: 1_000_000, originalApprox: false, finalSize: 100_000, includedRaw: 400_000, imageSaved: 50_000,
      filesIn: 10, filesOut: 90, categories: [{ label: 'A', bytes: 300_000 }, { label: 'B', bytes: 100_000 }, { label: 'C', bytes: 5 }, { label: 'D', bytes: 4 }, { label: 'E', bytes: 3 }],
    }, 4)
    expect(r.savedBytes).toBe(900_000)
    expect(r.savedPct).toBe(90)
    expect(r.parts.map((p) => p.label)).toEqual(['A', 'Zip compression', 'B', 'Image optimization', 'Other'])
    expect(r.parts.find((p) => p.label === 'Zip compression')!.bytes).toBe(250_000)
  })
  it('writes a shareable summary that omits the project name unless asked', () => {
    const r = buildReport({ originalSize: 2 * MB, originalApprox: true, finalSize: MB / 4, includedRaw: MB, imageSaved: 0, filesIn: 5, filesOut: 1200, categories: [{ label: 'Skipped folders', bytes: MB }] })
    const t = summaryText(r)
    expect(t).toContain('over 2.0 MB -> 256 KB (87.50% smaller)')
    expect(t).toContain('5 files kept, 1,200 left out')
    expect(t).toContain('Biggest savings: Skipped folders 1.0 MB')
    expect(t).not.toContain('secret-project')
    expect(summaryText(r, 'secret-project').startsWith('secret-project: ')).toBe(true)
  })
  it('remembers past sizes per project and compares with the last one', () => {
    const st = memory()
    expect(recordHistory(st, 'Demo', { t: 1, size: 30 * MB, original: 400 * MB, files: 100 })).toEqual([])
    const before = recordHistory(st, 'demo', { t: 2, size: 20 * MB, original: 400 * MB, files: 90 })   // same project, case-insensitive
    expect(before).toHaveLength(1)
    const c = compareToPrevious(before[before.length - 1], 20 * MB)!
    expect(c.prevSize).toBe(30 * MB); expect(Math.round(c.pct)).toBe(-33)
    expect(compareToPrevious(undefined, 5)).toBeNull()
    for (let i = 0; i < 20; i++) recordHistory(st, 'demo', { t: i, size: i + 1, original: 1, files: 1 })
    expect(loadHistory(st, 'demo')).toHaveLength(8)
    st.setItem('slimzip:history:demo', 'garbage')
    expect(loadHistory(st, 'demo')).toEqual([])
  })
})

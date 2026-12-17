import { describe, expect, it } from 'vitest'
import {
  applyRules, buildGroups, buildTree, compileRule, computeIncluded, createIndex, effectiveExcluded, estimateCompressed,
  limitBytes, matchesAny, compileRules, meterState, MB, scanFileList, toggleGroup, PRESETS,
} from '../../src/core'

const mk = (paths: string[]) => scanFileList(paths.map((p) => ({ path: 'proj/' + p, size: 1000 })))

describe('matcher', () => {
  const m = (pat: string, path: string, isDir = false) => matchesAny(compileRules([pat]), path, path.split('/').pop()!, isDir)
  it('dir patterns match folders at any depth, not files', () => {
    expect(m('dist/', 'dist', true)).toBe(true)
    expect(m('dist/', 'pkg/dist', true)).toBe(true)
    expect(m('dist/', 'dist', false)).toBe(false)
  })
  it('anchored patterns only match from the root', () => {
    expect(m('/build/', 'build', true)).toBe(true)
    expect(m('/build/', 'app/build', true)).toBe(false)
    expect(m('storage/logs/', 'storage/logs', true)).toBe(true)
    expect(m('storage/logs/', 'x/storage/logs', true)).toBe(false)
  })
  it('globs match file names', () => {
    expect(m('*.log', 'a/b/debug.log')).toBe(true)
    expect(m('*.log', 'a/b/debug.logic')).toBe(false)
    expect(m('*.egg-info/', 'pkg.egg-info', true)).toBe(true)
  })
  it('ignores comments and blanks', () => {
    expect(compileRule('# note')).toBeNull()
    expect(compileRule('  ')).toBeNull()
  })
})

describe('applyRules', () => {
  const root = buildTree(mk(['src/a.ts', 'dist/a.js', 'dist/b.js', 'src/dist/x.js', 'app.log', 'package.json']))
  it('returns topmost matches and total saved bytes', () => {
    const r = applyRules(root, ['dist/', '*.log'])
    expect([...r.paths].sort()).toEqual(['app.log', 'dist', 'src/dist'])
    expect(r.saved).toBe(4000)
  })
  it('never matches config or source files', () => {
    const r = applyRules(root, ['dist/', '*.log'])
    expect(r.paths.has('package.json')).toBe(false)
    expect(r.paths.has('src/a.ts')).toBe(false)
  })
})

describe('project detection', () => {
  const detect = (paths: string[]) => {
    const ix = createIndex(paths)
    return PRESETS.filter((p) => p.detect(ix)).map((p) => p.id)
  }
  it('detects Next.js without also calling it React', () => {
    expect(detect(['package.json', 'next.config.mjs', 'app/page.tsx'])).toEqual(['next', 'node'])
  })
  it('detects Vue, Laravel, Django, Flutter, Go, Rust, .NET, Angular', () => {
    expect(detect(['package.json', 'src/App.vue'])).toContain('vue')
    expect(detect(['artisan', 'composer.json'])).toContain('laravel')
    expect(detect(['manage.py'])).toContain('python')
    expect(detect(['pubspec.yaml'])).toContain('flutter')
    expect(detect(['go.mod'])).toContain('go')
    expect(detect(['Cargo.toml'])).toContain('rust')
    expect(detect(['App/App.csproj'])).toContain('dotnet')
    expect(detect(['angular.json', 'package.json'])).toContain('angular')
  })
  it('detects Android and iOS projects', () => {
    expect(detect(['app/src/main/AndroidManifest.xml', 'build.gradle'])).toContain('android')
    expect(detect(['App.xcodeproj/project.pbxproj'])).toContain('ios')
  })
  it('detects nothing for a plain folder', () => {
    expect(detect(['notes.txt'])).toEqual([])
  })
})

describe('groups', () => {
  const root = buildTree(mk(['package.json', 'package-lock.json', 'src/a.ts', 'dist/a.js', 'vendor/x.php', '.DS_Store', 'artisan', 'composer.json']))
  const files = ['package.json', 'package-lock.json', 'src/a.ts', 'dist/a.js', 'vendor/x.php', '.DS_Store', 'artisan', 'composer.json']
  const groups = buildGroups(root, files)
  it('activates detected presets, clutter and lock files by default', () => {
    const active = groups.filter((g) => g.active).map((g) => g.id)
    expect(active).toEqual(expect.arrayContaining(['junk', 'locks', 'laravel', 'node']))
    expect(effectiveExcluded(groups)).toEqual(new Set(['.DS_Store', 'package-lock.json', 'dist', 'vendor']))
  })
  it('excludes uploads and database files by default while leaving source in', () => {
    const root = buildTree(mk(['backend/uploads/users/profile.jpg', 'backups/prod.sql', 'data/cache.sqlite3', 'src/query.ts']))
    const paths = ['backend/uploads/users/profile.jpg', 'backups/prod.sql', 'data/cache.sqlite3', 'src/query.ts']
    const sensitive = buildGroups(root, paths).find((g) => g.id === 'privacy')!
    expect(sensitive.active).toBe(true)
    expect([...sensitive.paths].sort()).toEqual(['backend/uploads', 'backups/prod.sql', 'data/cache.sqlite3'])
    expect(computeIncluded(root, effectiveExcluded(buildGroups(root, paths))).size).toBe(1000)
  })
  it('keeps package.json and source in the zip', () => {
    const ex = effectiveExcluded(groups)
    expect(computeIncluded(root, ex).size).toBe(4000) // package.json, src/a.ts, artisan, composer.json
  })
  it('turning one group off keeps paths another active group still claims', () => {
    const r = toggleGroup(groups, 'laravel', false, effectiveExcluded(groups))
    expect(r.excluded.has('vendor')).toBe(false)
    expect(r.excluded.has('dist')).toBe(true) // still claimed by "node"
  })
})

describe('size calculator and meter', () => {
  it('estimates compression by file type', () => {
    expect(estimateCompressed('a.ts', 1000)).toBe(280)
    expect(estimateCompressed('a.png', 1000)).toBe(1000)
    expect(estimateCompressed('a.bin', 1000)).toBe(700)
  })
  it('maps usage to green / yellow / red', () => {
    const lim = limitBytes({ mode: 'default', customMb: 0 })!
    expect(lim).toBe(25 * MB)
    expect(meterState(10 * MB, lim).state).toBe('fits')
    expect(meterState(22 * MB, lim).state).toBe('close')
    expect(meterState(26 * MB, lim).state).toBe('over')
    expect(meterState(26 * MB, null).state).toBe('none')
  })
  it('supports custom limits', () => {
    expect(limitBytes({ mode: 'custom', customMb: 10 })).toBe(10 * MB)
  })
})

import { describe, expect, it } from 'vitest'
import { buildTree, generateProjectMap, listIncludedFiles, scanFileList, type ProjectMapInput } from '../../src/core'

const files = [
  ['package.json', 300], ['src/main.ts', 400], ['src/App.vue', 900], ['src/ui/Button.vue', 300], ['dist/app.js', 50_000],
  ['package-lock.json', 90_000], ['node_modules/vue/index.js', 7_000_000], ['.env', 80],
] as const
const root = buildTree(scanFileList(files.map(([p, size]) => ({ path: 'demo/' + p, size }))))
const excluded = new Set(['dist', 'package-lock.json', '.env'])
const included = new Set(listIncludedFiles(root, excluded))

const input = (over: Partial<ProjectMapInput> = {}): ProjectMapInput => ({
  name: 'demo', root, excluded, includedFiles: included, detected: ['Vue', 'Node / Express'],
  reasons: new Map([['dist', 'Vue'], ['package-lock.json', 'Lock files'], ['.env', 'Looked like a secret']]),
  manifests: { packageJson: {
    name: 'demo-app', version: '1.2.3', description: 'A demo', main: 'src/main.ts',
    scripts: { dev: 'vite', build: 'vue-tsc && vite build' },
    dependencies: { vue: '^3.5.0', pinia: '^2.2.0' }, devDependencies: { vite: '^5.0.0', typescript: '~5.6.0' },
  } },
  redacted: ['src/config.ts'], removedForSecrets: ['.env'], modified: [], generatedAt: new Date('2026-12-16'), ...over,
})

describe('generateProjectMap', () => {
  const md = generateProjectMap(input())
  it('describes the project, stack, scripts, dependencies and entry points', () => {
    expect(md).toContain('# PROJECT_MAP: demo')
    expect(md).toContain('Name: demo-app (v1.2.3)')
    expect(md).toContain('Project type: Vue, Node / Express')
    expect(md).toContain('Notable libraries: Vue, Pinia, Vite, TypeScript')
    expect(md).toContain('- `dev`: `vite`')
    expect(md).toContain('vue@^3.5.0')
    expect(md).toContain('- `src/main.ts`')
    expect(md).toContain('- `src/App.vue`')
  })
  it('shows only included files in the structure', () => {
    const structure = md.slice(md.indexOf('## Structure'), md.indexOf('## Not included'))
    expect(structure).toContain('Button.vue')
    expect(structure).not.toContain('app.js')
    expect(structure).not.toContain('node_modules')
  })
  it('lists everything that is missing and why', () => {
    const missing = md.slice(md.indexOf('## Not included'))
    expect(missing).toMatch(/`node_modules\/` \| .* \| Dependency or tool folder/)
    expect(missing).toContain('| `dist/` ')
    expect(missing).toContain('Lock files')
    expect(missing).toContain('Looked like a secret')
  })
  it('records redacted and removed files', () => {
    expect(md).toContain('Secret values replaced with `***REDACTED***` in: `src/config.ts`')
    expect(md).toContain('Removed because they looked like secrets: `.env`')
  })
  it('works without any manifest', () => {
    const bare = generateProjectMap(input({ manifests: {}, detected: [] }))
    expect(bare).toContain('Project type: not detected')
    expect(bare).not.toContain('## Scripts')
  })
  it('stays bounded on huge projects', () => {
    const many = scanFileList(Array.from({ length: 3000 }, (_, i) => ({ path: `big/d${i % 150}/f${i}.ts`, size: 10 })))
    const big = buildTree(many)
    const md2 = generateProjectMap(input({ root: big, excluded: new Set(), includedFiles: new Set(), reasons: new Map() }))
    expect(md2.split('\n').length).toBeLessThan(400)
    expect(md2).toContain('(structure truncated)')
  })
})

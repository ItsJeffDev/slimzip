import { extOf } from './size/estimate'

export interface FitFile { path: string; size: number; est: number }
export interface AutoFitItem { path: string; est: number; reason: string; tier: number }
export interface AutoFitResult {
  removed: AutoFitItem[]
  savedEst: number
  finalEst: number
  target: number
  /** false when everything low-value is gone and it still does not fit */
  fits: boolean
}

const has = (set: string, ext: string) => new Set(set.split(' ')).has(ext)

const PROTECTED_NAMES = new Set([
  'package.json', 'composer.json', 'pyproject.toml', 'requirements.txt', 'pipfile', 'go.mod', 'cargo.toml', 'pubspec.yaml',
  'dockerfile', 'makefile', 'license', 'gemfile', 'project_map.md', '.gitignore', 'manage.py', 'artisan',
])
/** Manifests, build config and READMEs are never auto-removed: they explain the project. */
export function isProtected(path: string): boolean {
  const n = path.slice(path.lastIndexOf('/') + 1).toLowerCase()
  return PROTECTED_NAMES.has(n) || /^tsconfig.*\.json$/.test(n) || /\.config\.[cm]?[jt]s$/.test(n) || n.startsWith('docker-compose') ||
    n.startsWith('readme') || /\.(csproj|sln|fsproj)$/.test(n) || n.startsWith('build.gradle') || n.startsWith('settings.gradle')
}

/**
 * How expendable is a file for an AI that only needs to understand the code?
 * tier 0 = pure bulk (media, binaries, logs), 1 = assets and data, 2 = tests and docs.
 * null = source code or anything unknown: auto-fit never touches it.
 */
export function valueOf(path: string, size: number): { tier: number; reason: string } | null {
  if (isProtected(path)) return null
  const lower = path.toLowerCase()
  const ext = extOf(path)
  if (has('mp4 mov webm avi mkv mp3 wav m4a ogg flac', ext)) return { tier: 0, reason: 'Video or audio' }
  if (has('zip gz tgz 7z rar bz2 xz tar exe dll so dylib bin class jar apk aab ipa wasm iso dmg', ext)) return { tier: 0, reason: 'Binary or archive' }
  if (has('sqlite sqlite3 db', ext)) return { tier: 0, reason: 'Database file' }
  if (ext === 'log' || ext === 'map' || /\.min\.(js|css)$/.test(lower)) return { tier: 0, reason: 'Log, source map or minified file' }
  if (ext === 'lock' || /(package-lock\.json|pnpm-lock\.yaml|go\.sum)$/.test(lower)) return { tier: 0, reason: 'Lock file' }
  if (has('png jpg jpeg gif webp bmp svg ico psd ai heic avif tiff', ext)) return { tier: 1, reason: 'Image' }
  if (has('woff woff2 ttf otf eot', ext)) return { tier: 1, reason: 'Font' }
  if (ext === 'pdf') return { tier: 1, reason: 'PDF' }
  if (has('csv tsv parquet jsonl ndjson', ext)) return { tier: 1, reason: 'Dataset' }
  if (has('json xml sql txt yaml yml', ext) && size > 200 * 1024) return { tier: 1, reason: 'Large data file' }
  if (/(^|\/)(__snapshots__|fixtures?|snapshots?|mocks?)\//.test(lower) || ext === 'snap') return { tier: 1, reason: 'Test fixture' }
  if (/(^|\/)(tests?|__tests__|e2e|cypress|spec)\//.test(lower) || /\.(test|spec)\.[a-z]+$/.test(lower)) return { tier: 2, reason: 'Tests' }
  if (/(^|\/)(docs?|documentation|examples?|samples?|demos?)\//.test(lower) || (has('md mdx rst', ext))) return { tier: 2, reason: 'Docs and examples' }
  return null
}

/**
 * Choose files to drop until the estimated zip fits. Lowest-value tier first, biggest files first inside a tier,
 * so the fewest files are removed. Source code is never removed; if that is not enough, fits is false.
 */
export function planAutoFit(files: readonly FitFile[], currentEst: number, limit: number, targetRatio = 0.95): AutoFitResult {
  const target = limit * targetRatio
  const candidates: AutoFitItem[] = []
  for (const f of files) {
    const v = valueOf(f.path, f.size)
    if (v && f.est > 0) candidates.push({ path: f.path, est: f.est, ...v })
  }
  candidates.sort((a, b) => a.tier - b.tier || b.est - a.est || (a.path < b.path ? -1 : 1))

  const removed: AutoFitItem[] = []
  let est = currentEst
  for (const c of candidates) {
    if (est <= target) break
    removed.push(c)
    est -= c.est
  }
  return { removed, savedEst: currentEst - est, finalEst: est, target, fits: est <= limit }
}

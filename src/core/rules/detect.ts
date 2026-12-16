import { extOf } from '../size/estimate'

/** What the detector knows about a project: file names, folder names, extension counts. */
export interface ProjectIndex {
  /** a file with this exact name within maxDepth path segments (1 = project root) */
  has(name: string, maxDepth?: number): boolean
  /** a file whose name starts with prefix (for next.config.js / .mjs / .ts) */
  hasPrefix(prefix: string, maxDepth?: number): boolean
  /** a file whose name ends with suffix, e.g. ".csproj" */
  hasSuffix(suffix: string, maxDepth?: number): boolean
  /** a folder whose name ends with suffix, e.g. ".xcodeproj" */
  hasDirSuffix(suffix: string): boolean
  count(ext: string): number
}

export function createIndex(paths: readonly string[]): ProjectIndex {
  const files: { name: string; depth: number }[] = []
  const dirs = new Set<string>()
  const exts = new Map<string, number>()
  for (const p of paths) {
    const parts = p.split('/')
    files.push({ name: parts[parts.length - 1], depth: parts.length })
    for (let i = 0; i < parts.length - 1; i++) dirs.add(parts[i])
    const e = extOf(p)
    if (e) exts.set(e, (exts.get(e) ?? 0) + 1)
  }
  const some = (test: (n: string) => boolean, maxDepth: number) => files.some((f) => f.depth <= maxDepth && test(f.name))
  return {
    has: (name, d = 2) => some((n) => n === name, d),
    hasPrefix: (pre, d = 2) => some((n) => n.startsWith(pre), d),
    hasSuffix: (suf, d = 2) => some((n) => n.endsWith(suf), d),
    hasDirSuffix: (suf) => [...dirs].some((d) => d.endsWith(suf)),
    count: (e) => exts.get(e.replace('.', '')) ?? 0,
  }
}

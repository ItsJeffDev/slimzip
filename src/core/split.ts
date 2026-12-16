export interface SplitFile { path: string; est: number }
export interface SplitPart { label: string; domains: string[]; paths: string[]; est: number }

const RESERVE = 16 * 1024   // room for PROJECT_MAP.md and zip headers in every part

const GROUPS: [string, string][] = [
  ['Frontend', 'frontend client web ui www public static components pages views styles css layouts'],
  ['Backend', 'backend server api services controllers routes models database migrations cmd internal pkg handlers middleware'],
  ['Mobile', 'ios android mobile'],
  ['Tests', 'test tests __tests__ e2e spec cypress'],
  ['Docs', 'docs doc documentation'],
  ['Assets', 'assets images img media data fixtures resources'],
  ['Config', '.github .gitlab .circleci config configs docker deploy infra scripts k8s helm terraform ci'],
]
const BY_NAME = new Map(GROUPS.flatMap(([g, names]) => names.split(' ').map((n) => [n, g] as const)))
const AMBIGUOUS = new Set(['src', 'app', 'lib', 'apps', 'packages'])   // look one level deeper

/** Which logical area of the project does a file belong to? Heuristic, based on folder names. */
export function domainOf(path: string): string {
  const seg = path.toLowerCase().split('/')
  if (seg.length === 1) return 'Config'
  for (let i = 0; i < Math.min(seg.length - 1, 3); i++) {
    const hit = BY_NAME.get(seg[i])
    if (hit) return hit
    if (!AMBIGUOUS.has(seg[i])) break
  }
  return 'Source'
}

interface Atom { domain: string; files: SplitFile[]; est: number }
const sum = (f: SplitFile[]) => f.reduce((s, x) => s + x.est, 0)
// Stable ordering key so equal-sized folders always sort the same way, whatever order the files arrive in.
const firstPath = (a: Atom) => a.files.reduce((m, x) => (x.path < m ? x.path : m), a.files[0].path)
const bySizeThenPath = (a: Atom, b: Atom) => b.est - a.est || (firstPath(a) < firstPath(b) ? -1 : firstPath(a) > firstPath(b) ? 1 : 0)

/** Break an atom into smaller folder-based atoms until each fits (or is a single file). */
function refine(a: Atom, cap: number, depth: number): Atom[] {
  if (a.est <= cap || a.files.length === 1) return [a]
  const groups = new Map<string, SplitFile[]>()
  for (const f of a.files) {
    const seg = f.path.split('/')
    const key = seg.length > depth + 1 ? seg.slice(0, depth + 1).join('/') : f.path
    ;(groups.get(key) ?? groups.set(key, []).get(key)!).push(f)
  }
  const parts = [...groups.values()]
  if (parts.length === 1) return a.files.map((f) => ({ domain: a.domain, files: [f], est: f.est }))   // no folders left to split on
  return parts.flatMap((files) => refine({ domain: a.domain, files, est: sum(files) }, cap, depth + 1))
}

/**
 * Split into parts that each fit under limit * margin. Related folders stay together (frontend with frontend),
 * config goes first so Part 1 always has the project's manifests, and every file lands in exactly one part.
 * Sizes are estimates, so the caller checks the real size of each part and retries with a smaller margin.
 */
export function planSplit(files: readonly SplitFile[], limit: number, margin = 0.9): SplitPart[] {
  if (!files.length) return []
  const cap = Math.max(limit * margin - RESERVE, limit * 0.2)

  const byDomain = new Map<string, SplitFile[]>()
  for (const f of files) { const d = domainOf(f.path); (byDomain.get(d) ?? byDomain.set(d, []).get(d)!).push(f) }
  const order = [...byDomain.entries()]
    .map(([domain, fs]) => ({ domain, files: fs, est: sum(fs) }))
    .sort((a, b) => (a.domain === 'Config' ? -1 : b.domain === 'Config' ? 1 : b.est - a.est || a.domain.localeCompare(b.domain)))

  const parts: { domains: Set<string>; files: SplitFile[]; est: number }[] = []
  const place = (atom: Atom, preferDomain: boolean) => {
    const fitting = parts.filter((p) => p.est + atom.est <= cap)
    const same = preferDomain ? fitting.filter((p) => p.domains.has(atom.domain)) : []
    const pool = same.length ? same : fitting
    const best = pool.sort((a, b) => b.est - a.est)[0]   // fullest part that still fits
    const part = best ?? (parts[parts.push({ domains: new Set(), files: [], est: 0 }) - 1])
    part.domains.add(atom.domain); part.files.push(...atom.files); part.est += atom.est
  }

  for (const d of order) {
    if (d.est <= cap) { place(d, true); continue }
    const atoms = refine({ domain: d.domain, files: d.files, est: d.est }, cap, 1).sort(bySizeThenPath)
    for (const a of atoms) place(a, true)
  }

  return parts.map((p, i) => {
    const domains = [...p.domains]
    return { label: `Part ${i + 1}: ${domains.join(', ')}`, domains, paths: p.files.map((f) => f.path).sort(), est: p.est }
  })
}

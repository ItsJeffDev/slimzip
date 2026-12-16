import { formatBytes } from './format'
import type { TreeNode } from './tree/buildTree'

export interface Category { label: string; bytes: number }

/** Where did the space go? Sizes of everything left out, grouped by the rule that removed it. */
export function savingsBreakdown(root: TreeNode, excluded: ReadonlySet<string>, reasons: ReadonlyMap<string, string>): Category[] {
  const by = new Map<string, number>()
  const add = (label: string, bytes: number) => bytes > 0 && by.set(label, (by.get(label) ?? 0) + bytes)
  const walk = (n: TreeNode) => {
    for (const c of n.children) {
      if (c.skipped) add('Skipped folders', c.size)
      else if (excluded.has(c.path)) {
        const why = reasons.get(c.path) ?? 'Removed by you'
        add(why.startsWith('Auto-fit') ? 'Auto-fit' : why === 'Looked like a secret' ? 'Secrets' : why, c.size)
      } else if (c.isDir) walk(c)
    }
  }
  walk(root)
  return [...by].map(([label, bytes]) => ({ label, bytes })).sort((a, b) => b.bytes - a.bytes)
}

export interface ReportInput {
  originalSize: number
  originalApprox: boolean
  finalSize: number
  includedRaw: number     // bytes of the included files before any processing
  imageSaved: number
  filesIn: number
  filesOut: number
  categories: Category[]
}
export interface Report extends ReportInput { savedBytes: number; savedPct: number; parts: Category[] }

/** Final numbers plus a short, ordered list of what saved the space (images and compression included). */
export function buildReport(i: ReportInput, maxCats = 5): Report {
  const extra: Category[] = [{ label: 'Image optimization', bytes: i.imageSaved }, { label: 'Zip compression', bytes: Math.max(0, i.includedRaw - i.imageSaved - i.finalSize) }]
  const all = [...i.categories, ...extra].filter((c) => c.bytes > 0).sort((a, b) => b.bytes - a.bytes)
  const head = all.slice(0, maxCats)
  const rest = all.slice(maxCats).reduce((s, c) => s + c.bytes, 0)
  const parts = rest > 0 ? [...head, { label: 'Other', bytes: rest }] : head
  const savedBytes = Math.max(0, i.originalSize - i.finalSize)
  return { ...i, savedBytes, savedPct: i.originalSize ? (savedBytes / i.originalSize) * 100 : 0, parts }
}

/** Plain-text summary for sharing. The project name is only included on request. */
export function summaryText(r: Report, name?: string): string {
  const pre = r.originalApprox ? 'over ' : ''
  const lines = [
    `${name ? name + ': ' : ''}${pre}${formatBytes(r.originalSize)} -> ${formatBytes(r.finalSize)} (${Math.round(r.savedPct)}% smaller)`,
    `${r.filesIn.toLocaleString()} files kept, ${r.filesOut.toLocaleString()} left out`,
  ]
  if (r.parts.length) lines.push('Biggest savings: ' + r.parts.slice(0, 3).map((p) => `${p.label} ${formatBytes(p.bytes)}`).join(', '))
  lines.push('Made with SlimZip. 100% local, nothing was uploaded.')
  return lines.join('\n')
}

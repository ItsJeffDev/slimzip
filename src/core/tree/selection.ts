import type { TreeNode } from './buildTree'
import { isBinaryPath } from '../secrets/files'

/**
 * Selection model: a Set of EXCLUDED paths. A node is out of the zip if it,
 * or any ancestor, is in the set. Skipped folders are always out.
 */
export type InclusionState = 'on' | 'off' | 'partial'

export interface IncludedTotals { size: number; est: number; textBytes: number; files: number; bySize: Map<TreeNode, number> }

export function computeIncluded(root: TreeNode, excluded: ReadonlySet<string>, estOf?: (n: TreeNode) => number): IncludedTotals {
  const bySize = new Map<TreeNode, number>()
  let files = 0
  let est = 0
  let textBytes = 0
  const walk = (n: TreeNode): number => {
    if (n.skipped || excluded.has(n.path)) return 0
    if (!n.isDir) { files++; est += estOf ? estOf(n) : n.est; if (!isBinaryPath(n.path)) textBytes += n.size; bySize.set(n, n.size); return n.size }
    let sum = 0
    for (const c of n.children) sum += walk(c)
    bySize.set(n, sum)
    return sum
  }
  const size = walk(root)
  return { size, est, textBytes, files, bySize }
}

export function stateOf(n: TreeNode, inheritedOff: boolean, totals: IncludedTotals): InclusionState {
  if (n.skipped || inheritedOff) return 'off'
  const inc = totals.bySize.get(n) ?? 0
  if (inc === n.selectable) return 'on'
  return inc === 0 ? 'off' : 'partial'
}

/** Returns a NEW excluded set with `node` included or excluded. */
export function setIncluded(node: TreeNode, include: boolean, excluded: ReadonlySet<string>): Set<string> {
  const next = new Set(excluded)
  if (!include) { next.add(node.path); return next }

  // Re-including: forget any exclusions inside the subtree...
  const clear = (n: TreeNode) => { next.delete(n.path); n.children.forEach(clear) }
  clear(node)

  // ...and if an ancestor was excluded, un-exclude it but keep its other children excluded.
  const chain: [TreeNode, TreeNode][] = []
  for (let child = node, a = node.parent; a; child = a, a = a.parent) chain.push([a, child])
  for (const [anc, via] of chain.reverse()) {
    if (!next.has(anc.path)) continue
    next.delete(anc.path)
    for (const sib of anc.children) if (sib !== via && !sib.skipped) next.add(sib.path)
  }
  return next
}

/** Paths of every file that will go into the zip, in a stable (sorted) order. */
export function listIncludedFiles(root: TreeNode, excluded: ReadonlySet<string>): string[] {
  const out: string[] = []
  const walk = (n: TreeNode) => {
    if (n.skipped || excluded.has(n.path)) return
    if (!n.isDir) out.push(n.path)
    else n.children.forEach(walk)
  }
  walk(root)
  return out.sort()
}

/** True if the path, or any folder above it, is excluded. */
export function isPathExcluded(path: string, excluded: ReadonlySet<string>): boolean {
  if (excluded.has('') || excluded.has(path)) return true
  for (let i = path.indexOf('/'); i >= 0; i = path.indexOf('/', i + 1)) if (excluded.has(path.slice(0, i))) return true
  return false
}

/** Every file node that will go into the zip, sorted by path. */
export function listIncludedNodes(root: TreeNode, excluded: ReadonlySet<string>): TreeNode[] {
  const out: TreeNode[] = []
  const walk = (n: TreeNode) => {
    if (n.skipped || excluded.has(n.path)) return
    if (!n.isDir) out.push(n)
    else n.children.forEach(walk)
  }
  walk(root)
  return out.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
}

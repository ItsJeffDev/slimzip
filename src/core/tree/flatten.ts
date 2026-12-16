import type { TreeNode } from './buildTree'

export interface Row { node: TreeNode; depth: number; inheritedOff: boolean; expanded: boolean }
export interface FlattenOptions {
  expanded: ReadonlySet<string>
  excluded: ReadonlySet<string>
  query: string
  sort: 'size' | 'name'
}

/** Visible rows only (respects expand state and search). Feeds the virtualized list. */
export function flattenVisible(root: TreeNode, o: FlattenOptions): Row[] {
  const q = o.query.trim().toLowerCase()
  const memo = new Map<TreeNode, boolean>()
  const hasMatch = (n: TreeNode): boolean => {
    let m = memo.get(n)
    if (m === undefined) {
      m = n.name.toLowerCase().includes(q) || n.children.some(hasMatch)
      memo.set(n, m)
    }
    return m
  }
  const order = (kids: TreeNode[]) =>
    o.sort === 'size' ? kids : [...kids].sort((a, b) => Number(b.isDir) - Number(a.isDir) || a.name.localeCompare(b.name))

  const rows: Row[] = []
  const walk = (kids: TreeNode[], depth: number, off: boolean) => {
    for (const n of order(kids)) {
      if (q && !hasMatch(n)) continue
      const nodeOff = off || o.excluded.has(n.path)
      const open = n.isDir && n.children.length > 0 && (q ? n.children.some(hasMatch) : o.expanded.has(n.path))
      rows.push({ node: n, depth, inheritedOff: off, expanded: open })
      if (open) walk(n.children, depth + 1, nodeOff)
    }
  }
  walk(root.children, 0, o.excluded.has(root.path))
  return rows
}

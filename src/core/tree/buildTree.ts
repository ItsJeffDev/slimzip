import type { ScanResult } from '../types'
import { estimateCompressed } from '../size/estimate'

export interface TreeNode {
  path: string          // relative to root, '' for the root itself
  name: string
  isDir: boolean
  size: number          // total bytes, INCLUDING skipped folders (shows what eats the space)
  selectable: number    // bytes that can actually go in the zip (excludes skipped folders)
  est: number           // estimated bytes inside the zip (compressible text counts less)
  fileCount: number
  children: TreeNode[]  // sorted by size, biggest first
  parent: TreeNode | null
  skipped: boolean      // folder that was not scanned (node_modules, .git ...)
  approx: boolean       // size is a lower-bound estimate
}

const make = (name: string, path: string, isDir: boolean, parent: TreeNode | null): TreeNode => ({
  name, path, isDir, parent, size: 0, selectable: 0, est: 0, fileCount: 0, children: [], skipped: false, approx: false,
})

const split = (p: string): [string, string] => {
  const i = p.lastIndexOf('/')
  return [i < 0 ? '' : p.slice(0, i), p.slice(i + 1)]
}

/** Turn the flat scan result into a nested tree with aggregated sizes. O(n). */
export function buildTree(result: ScanResult): TreeNode {
  const root = make(result.rootName, '', true, null)
  const dirs = new Map<string, TreeNode>([['', root]])

  const ensureDir = (path: string): TreeNode => {
    const hit = dirs.get(path)
    if (hit) return hit
    const [parentPath, name] = split(path)
    const parent = ensureDir(parentPath)
    const node = make(name, path, true, parent)
    parent.children.push(node)
    dirs.set(path, node)
    return node
  }

  for (const f of result.files) {
    const [dir, name] = split(f.path)
    const parent = ensureDir(dir)
    const n = make(name, f.path, false, parent)
    n.size = n.selectable = f.size
    n.est = estimateCompressed(f.path, f.size)
    n.fileCount = 1
    parent.children.push(n)
  }
  for (const s of result.skipped) {
    const [dir, name] = split(s.path)
    const parent = ensureDir(dir)
    const n = make(name, s.path, true, parent)
    n.skipped = true
    n.approx = !s.exact
    n.size = s.size
    n.fileCount = s.files
    parent.children.push(n)
  }

  const aggregate = (n: TreeNode) => {
    if (!n.isDir || n.skipped) return
    for (const c of n.children) {
      aggregate(c)
      n.size += c.size; n.selectable += c.selectable; n.est += c.est; n.fileCount += c.fileCount
      if (c.approx) n.approx = true
    }
    n.children.sort((a, b) => b.size - a.size)
  }
  aggregate(root)
  return root
}

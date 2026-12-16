import { computed, ref, shallowRef } from 'vue'
import { defineStore } from 'pinia'
import {
  buildTree, computeIncluded, flattenVisible, setIncluded, stateOf, topFiles,
  type ScanProgress, type ScanResult, type ScannedFile, type TreeNode,
} from '../core'
import { scanHandleInWorker } from '../services/scanClient'
import { friendlyError, type Source } from '../services/folderInput'

export const useProjectStore = defineStore('project', () => {
  const status = ref<'idle' | 'scanning' | 'ready'>('idle')
  const error = ref<string | null>(null)
  const progress = ref<ScanProgress>({ files: 0, bytes: 0, current: '' })
  const warnings = ref<string[]>([])

  // Large structures use shallowRef so Vue doesn't deep-proxy 100k+ nodes.
  const root = shallowRef<TreeNode | null>(null)
  const biggest = shallowRef<ScannedFile[]>([])
  const excluded = shallowRef<ReadonlySet<string>>(new Set())
  const expanded = shallowRef<ReadonlySet<string>>(new Set())

  const query = ref('')
  const sort = ref<'size' | 'name'>('size')

  const totals = computed(() => (root.value ? computeIncluded(root.value, excluded.value) : null))
  const rows = computed(() =>
    root.value ? flattenVisible(root.value, { expanded: expanded.value, excluded: excluded.value, query: query.value, sort: sort.value }) : [])
  const skippedDirs = computed(() => (root.value ? collectSkipped(root.value) : []))

  function collectSkipped(n: TreeNode, out: TreeNode[] = []) {
    if (n.skipped) out.push(n)
    else n.children.forEach((c) => c.isDir && collectSkipped(c, out))
    return out.sort((a, b) => b.size - a.size)
  }

  function ingest(result: ScanResult) {
    root.value = buildTree(result)
    biggest.value = topFiles(result.files, 10)
    excluded.value = new Set()
    expanded.value = new Set(root.value.children.filter((c) => c.isDir && !c.skipped).slice(0, 3).map((c) => c.path))
    warnings.value = result.errors.slice(0, 20)
    query.value = ''
    status.value = 'ready'
  }

  async function scan(source: Source) {
    error.value = null
    status.value = 'scanning'
    progress.value = { files: 0, bytes: 0, current: '' }
    try {
      const result = source.type === 'handle'
        ? await scanHandleInWorker(source.handle, (p) => (progress.value = p))
        : source.result
      if (!result.files.length && !result.skipped.length) throw new Error('That folder is empty.')
      ingest(result)
    } catch (e) {
      status.value = 'idle'
      if ((e as Error).name !== 'AbortError') error.value = friendlyError(e)
    }
  }

  function reset() {
    status.value = 'idle'; root.value = null; biggest.value = []; error.value = null
  }

  function toggleExpanded(path: string) {
    const next = new Set(expanded.value)
    next.has(path) ? next.delete(path) : next.add(path)
    expanded.value = next
  }

  function toggleIncluded(node: TreeNode, inheritedOff: boolean) {
    if (!totals.value || node.skipped) return
    const on = stateOf(node, inheritedOff, totals.value) !== 'off'
    excluded.value = setIncluded(node, !on, excluded.value)
  }

  return {
    status, error, progress, warnings, root, biggest, excluded, expanded, query, sort,
    totals, rows, skippedDirs, scan, reset, toggleExpanded, toggleIncluded,
  }
})

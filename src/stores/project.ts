import { computed, ref, shallowRef } from 'vue'
import { defineStore } from 'pinia'
import {
  buildGroups, buildTree, computeIncluded, effectiveExcluded, flattenVisible, limitBytes, listIncludedFiles, meterState,
  setIncluded, stateOf, toggleGroup, topFiles,
  type LimitConfig, type RuleGroup, type ScanProgress, type ZipProgress, type ScanResult, type ScannedFile, type TreeNode,
} from '../core'
import { scanHandleInWorker } from '../services/scanClient'
import { startZip } from '../services/zipClient'
import { friendlyError, type Source } from '../services/folderInput'

export interface ZipResult {
  blob: Blob
  name: string
  size: number            // REAL zip size in bytes
  added: number
  failed: { path: string; reason: string }[]
  originalSize: number    // whole project on disk (lower bound when approx)
  originalApprox: boolean
  rawSize: number         // bytes of the included files before compression
  filesRemoved: number
  ms: number
}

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

  const source = shallowRef<Source | null>(null)
  const zipStatus = ref<'idle' | 'working' | 'done'>('idle')
  const zipProgress = ref<ZipProgress>({ done: 0, total: 0, bytes: 0, current: '' })
  const zipResult = shallowRef<ZipResult | null>(null)
  let activeZip: { cancel: () => void } | null = null

  const groups = shallowRef<RuleGroup[]>([])
  const limit = ref<LimitConfig>({ mode: 'claude', customMb: 50 })

  const query = ref('')
  const sort = ref<'size' | 'name'>('size')

  const totals = computed(() => (root.value ? computeIncluded(root.value, excluded.value) : null))
  const rows = computed(() =>
    root.value ? flattenVisible(root.value, { expanded: expanded.value, excluded: excluded.value, query: query.value, sort: sort.value }) : [])
  const limitSize = computed(() => limitBytes(limit.value))
  // The meter compares the ESTIMATED zip size (after compression) with the limit.
  const meter = computed(() => meterState(totals.value?.est ?? 0, limitSize.value))
  // path -> name of the first active rule group that excludes it (shown as a badge in the tree)
  const reasons = computed(() => {
    const m = new Map<string, string>()
    for (const g of groups.value) if (g.active) g.paths.forEach((p) => m.has(p) || m.set(p, g.name))
    return m
  })
  const skippedDirs = computed(() => (root.value ? collectSkipped(root.value) : []))

  function collectSkipped(n: TreeNode, out: TreeNode[] = []) {
    if (n.skipped) out.push(n)
    else n.children.forEach((c) => c.isDir && collectSkipped(c, out))
    return out.sort((a, b) => b.size - a.size)
  }

  function ingest(result: ScanResult) {
    root.value = buildTree(result)
    biggest.value = topFiles(result.files, 10)
    groups.value = buildGroups(root.value, result.files.map((f) => f.path))
    excluded.value = effectiveExcluded(groups.value)   // detected presets are applied automatically
    expanded.value = new Set(root.value.children.filter((c) => c.isDir && !c.skipped).slice(0, 3).map((c) => c.path))
    warnings.value = result.errors.slice(0, 20)
    query.value = ''
    status.value = 'ready'
  }

  async function scan(src: Source) {
    source.value = src
    zipStatus.value = 'idle'; zipResult.value = null
    error.value = null
    status.value = 'scanning'
    progress.value = { files: 0, bytes: 0, current: '' }
    try {
      const result = src.type === 'handle'
        ? await scanHandleInWorker(src.handle, (p) => (progress.value = p))
        : src.result
      if (!result.files.length && !result.skipped.length) throw new Error('That folder is empty.')
      ingest(result)
    } catch (e) {
      status.value = 'idle'
      if ((e as Error).name !== 'AbortError') error.value = friendlyError(e)
    }
  }

  async function createZip() {
    const r = root.value, src = source.value, t = totals.value
    if (!r || !src || !t || !t.files) return
    error.value = null
    const paths = listIncludedFiles(r, excluded.value)
    zipStatus.value = 'working'
    zipProgress.value = { done: 0, total: paths.length, bytes: 0, current: '' }
    const t0 = performance.now()
    const job = {
      paths, prefix: `${r.name}/`,
      source: src.type === 'handle'
        ? { kind: 'handle' as const, handle: src.handle }
        : { kind: 'files' as const, files: new Map(paths.flatMap((p) => (src.files.has(p) ? [[p, src.files.get(p)!] as [string, File]] : []))) },
    }
    const run = startZip(job, (p) => (zipProgress.value = p))
    activeZip = run
    try {
      const out = await run.promise
      zipResult.value = {
        blob: out.blob, name: `${r.name}-slim.zip`, size: out.blob.size, added: out.added, failed: out.failed,
        originalSize: r.size, originalApprox: r.approx, rawSize: t.size, filesRemoved: Math.max(0, r.fileCount - out.added),
        ms: Math.round(performance.now() - t0),
      }
      zipStatus.value = 'done'
    } catch (e) {
      zipStatus.value = 'idle'
      if ((e as Error).name !== 'AbortError') error.value = friendlyError(e)
    } finally { activeZip = null }
  }

  function cancelZip() { activeZip?.cancel(); activeZip = null; zipStatus.value = 'idle' }

  /** Back to the review screen. The zip is discarded because the selection may change. */
  function backToReview() { zipStatus.value = 'idle'; zipResult.value = null }

  function reset() {
    cancelZip(); zipResult.value = null; source.value = null
    status.value = 'idle'; root.value = null; biggest.value = []; groups.value = []; error.value = null
  }

  function setGroupActive(id: string, active: boolean) {
    const r = toggleGroup(groups.value, id, active, excluded.value)
    groups.value = r.groups
    excluded.value = r.excluded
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
    status, error, progress, warnings, root, biggest, excluded, expanded, query, sort, groups, limit,
    totals, rows, skippedDirs, limitSize, meter, reasons, setGroupActive,
    zipStatus, zipProgress, zipResult, createZip, cancelZip, backToReview, scan, reset, toggleExpanded, toggleIncluded,
  }
})

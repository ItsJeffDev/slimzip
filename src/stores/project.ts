import { computed, ref, shallowRef } from 'vue'
import { defineStore } from 'pinia'
import {
  buildGroups, buildReport, buildTree, compareToPrevious, computeIncluded, DEFAULT_IMAGE_SETTINGS, effectiveExcluded,
  estimateImageBytes, estimateTokens, flattenVisible, generateProjectMap, imageNote, isRaster, isTextPath, limitBytes,
  listIncludedNodes, makeProfile, meterState, MIN_IMAGE_BYTES, planAutoFit, planSplit, readText, recordHistory,
  redactText, savingsBreakdown, setIncluded, stateOf, summarizeImages, toggleGroup, topFiles, updateCustomGroup,
  type AutoFitResult, type Comparison, type HistoryEntry, type ImageReplacement, type ImageSettings, type LimitConfig,
  type Profile, type Report, type RuleGroup, type ScanProgress, type ScanResult, type ScannedFile, type TreeNode, type ZipProgress,
} from '../core'
import { scanHandleInWorker } from '../services/scanClient'
import { startZip } from '../services/zipClient'
import { startImageJob } from '../services/imagesClient'
import { toSourceRef } from '../services/sourceRef'
import { toZipSource } from '../workers/types'
import { startSingleFile } from '../services/singleFileClient'
import { startTokenCount } from '../services/tokenClient'
import { safeStorage, saveBlob } from '../services/download'
import { friendlyError, type Source } from '../services/folderInput'
import { useSecretsStore } from './secrets'

export interface ZipResult {
  blob: Blob
  name: string
  size: number            // REAL zip size in bytes
  added: number
  failed: { path: string; reason: string }[]
  originalSize: number    // whole project on disk (lower bound when approx)
  originalApprox: boolean
  filesRemoved: number
  ms: number
  redacted: number        // files whose secret values were replaced
  removedSecrets: number  // files left out because they looked like secrets
  map: string | null      // name of the generated project map inside the zip
  images: number          // images re-encoded or replaced
  imageBytesSaved: number
  part: { index: number; total: number; label: string } | null
  rawSize: number         // bytes of this zip's files before processing and compression
}

/** Attempts when splitting: the estimate can be off, so retry with more headroom if a real part is too big. */
const SPLIT_MARGINS = [0.9, 0.72, 0.55]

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
  const zipStage = ref('')
  const zipProgress = ref<ZipProgress>({ done: 0, total: 0, bytes: 0, current: '' })
  const zipResults = shallowRef<ZipResult[]>([])
  let activeJob: { cancel: () => void } | null = null
  const tokenCounts = shallowRef<ReadonlyMap<string, number>>(new Map())
  const tokenCountStatus = ref<'idle' | 'working' | 'done' | 'error'>('idle')
  const tokenCountError = ref('')
  let tokenCountJob: { promise: Promise<ReadonlyMap<string, number>>; cancel: () => void } | null = null
  let tokenCountGeneration = 0

  const includeMap = ref(true)
  const splitMode = ref(false)
  const imageSettings = ref<ImageSettings>({ ...DEFAULT_IMAGE_SETTINGS })
  const autoFit = shallowRef<AutoFitResult | null>(null)
  const customRulesText = ref('')
  const zipReport = shallowRef<Report | null>(null)
  const zipCompare = shallowRef<Comparison | null>(null)
  const zipHistory = shallowRef<HistoryEntry[]>([])
  const exportStatus = ref<'idle' | 'working' | 'done'>('idle')
  const exportMessage = ref('')
  const groups = shallowRef<RuleGroup[]>([])
  const limit = ref<LimitConfig>({ mode: 'default', customMb: 50 })

  const query = ref('')
  const sort = ref<'size' | 'name'>('size')

  // Image processing changes sizes, so the meter asks "how big would this file be?" instead of reading node.est.
  const estOf = computed<((n: TreeNode) => number) | undefined>(() => {
    const s = imageSettings.value
    if (s.mode === 'keep') return undefined
    const snap = { ...s }
    return (n) => (isRaster(n.path) ? estimateImageBytes(n.path, n.size, snap) : n.est)
  })
  const totals = computed(() => (root.value ? computeIncluded(root.value, excluded.value, estOf.value) : null))
  const rows = computed(() =>
    root.value ? flattenVisible(root.value, { expanded: expanded.value, excluded: excluded.value, query: query.value, sort: sort.value }) : [])
  const limitSize = computed(() => limitBytes(limit.value))
  const tokensExact = computed(() => tokenCountStatus.value === 'done')
  const tokens = computed(() => {
    if (tokensExact.value && root.value) {
      return listIncludedNodes(root.value, excluded.value)
        .filter((n) => isTextPath(n.path))
        .reduce((sum, n) => sum + (tokenCounts.value.get(n.path) ?? 0), 0)
    }
    return estimateTokens(totals.value?.textBytes ?? 0)
  })
  // The meter compares the ESTIMATED zip size (after compression) with the limit.
  const meter = computed(() => meterState(totals.value?.est ?? 0, limitSize.value))
  const imageSummary = computed(() => (root.value ? summarizeImages(root.value, excluded.value, imageSettings.value) : null))

  // path -> name of the first rule that excludes it (shown as a badge in the tree and listed in PROJECT_MAP.md)
  const reasons = computed(() => {
    const m = new Map<string, string>()
    for (const g of groups.value) if (g.active) g.paths.forEach((p) => m.has(p) || m.set(p, g.name))
    for (const r of autoFit.value?.removed ?? []) m.set(r.path, `Auto-fit: ${r.reason}`)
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
    autoFit.value = null
    customRulesText.value = ''
    imageSettings.value = { ...DEFAULT_IMAGE_SETTINGS }
    status.value = 'ready'
    useSecretsStore().begin(result.files.map((f) => f.path))   // flags .env/keys now, scans contents in the background
  }

  function countProjectTokens(src: Source, files: ScannedFile[]) {
    tokenCountJob?.cancel()
    const generation = ++tokenCountGeneration
    const paths = files.filter((f) => isTextPath(f.path)).map((f) => f.path)
    tokenCounts.value = new Map()
    tokenCountError.value = ''
    tokenCountStatus.value = paths.length ? 'working' : 'done'
    if (!paths.length) return

    let run: ReturnType<typeof startTokenCount>
    try {
      run = startTokenCount(paths, toSourceRef(src, paths))
    } catch (e) {
      tokenCountStatus.value = 'error'
      tokenCountError.value = e instanceof Error ? e.message : String(e)
      return
    }
    tokenCountJob = run
    void run.promise.then((counts) => {
      if (generation !== tokenCountGeneration) return
      tokenCounts.value = counts
      tokenCountStatus.value = 'done'
    }).catch((e: unknown) => {
      if (generation !== tokenCountGeneration) return
      tokenCountStatus.value = 'error'
      tokenCountError.value = e instanceof Error ? e.message : String(e)
    }).finally(() => {
      if (generation === tokenCountGeneration) tokenCountJob = null
    })
  }

  async function scan(src: Source) {
    tokenCountGeneration++
    tokenCountJob?.cancel()
    tokenCountJob = null
    tokenCounts.value = new Map()
    tokenCountStatus.value = 'idle'
    tokenCountError.value = ''
    source.value = src
    zipStatus.value = 'idle'; zipResults.value = []
    error.value = null
    status.value = 'scanning'
    progress.value = { files: 0, bytes: 0, current: '' }
    try {
      const result = src.type === 'handle'
        ? await scanHandleInWorker(src.handle, (p) => (progress.value = p))
        : src.result
      if (!result.files.length && !result.skipped.length) throw new Error('That folder is empty.')
      ingest(result)
      countProjectTokens(src, result.files)
    } catch (e) {
      status.value = 'idle'
      if ((e as Error).name !== 'AbortError') error.value = friendlyError(e)
    }
  }

  // ---------- auto-fit

  /** Remove the lowest-value files until the estimated zip fits. Everything removed is listed and can be undone. */
  function runAutoFit() {
    const r = root.value, lim = limitSize.value, t = totals.value
    if (!r || lim === null || !t) return
    const files = listIncludedNodes(r, excluded.value).map((n) => ({ path: n.path, size: n.size, est: estOf.value ? estOf.value(n) : n.est }))
    const plan = planAutoFit(files, t.est, lim)
    const prev = autoFit.value?.removed ?? []
    const next = new Set(excluded.value)
    for (const x of plan.removed) next.add(x.path)
    excluded.value = next
    // keep earlier auto-fit removals so Undo restores all of them
    autoFit.value = { ...plan, removed: [...prev, ...plan.removed] }
    useSecretsStore().syncWithSelection()
  }

  function undoAutoFit() {
    const a = autoFit.value
    if (!a) return
    const next = new Set(excluded.value)
    for (const x of a.removed) next.delete(x.path)
    excluded.value = next
    autoFit.value = null
  }

  // ---------- zipping

  /** Run one worker job and remember it so Cancel can stop it. */
  async function track<T>(run: { promise: Promise<T>; cancel: () => void }): Promise<T> {
    activeJob = run
    try { return await run.promise } finally { activeJob = null }
  }

  async function createZip() {
    const r = root.value, src = source.value
    if (!r || !src || !totals.value?.files) return
    const sec = useSecretsStore()
    if (!sec.redactionsApproved) {
      error.value = 'Review and approve each proposed redaction in Secrets check before creating an export.'
      return
    }
    error.value = null
    zipStatus.value = 'working'
    const live = () => zipStatus.value === 'working'
    const stage = (text: string, total = 0) => { zipStage.value = text; zipProgress.value = { done: 0, total, bytes: 0, current: '' } }

    try {
      // 1. Never zip anything that has not been checked, even if a folder was re-included a moment ago.
      stage('Checking for secrets…')
      if (!(await sec.ensureScan())) {
        if (live()) { zipStatus.value = 'idle'; error.value = 'The secrets check could not finish, so no zip was created. Please try again.' }
        return
      }
      if (!live()) return
      if (!sec.redactionsApproved) {
        zipStatus.value = 'idle'
        error.value = 'Review and approve each proposed redaction in Secrets check before creating an export.'
        return
      }

      const nodes = listIncludedNodes(r, excluded.value)
      const paths = nodes.map((n) => n.path)
      const inZip = new Set(paths)
      const redact = sec.redactPaths(inZip)
      const removed = sec.removedPaths()

      // 2. Optional image processing (one pass, reused by every part)
      const images = await optimizeImages(nodes, src, inZip, stage)
      if (!live()) return

      // 3. Plan the parts and zip them. With split mode on, retry with more headroom if a real part is over the limit.
      const lim = limitSize.value
      const splitting = splitMode.value && lim !== null
      const estOfPath = new Map(nodes.map((n) => [n.path, n.est]))
      for (const rep of images.replacements) estOfPath.set(rep.path, rep.data.length)
      const rawOf = new Map(nodes.map((n) => [n.path, n.size]))
      const manifests = await readManifests(src, inZip)
      const modified = images.notes
      let results: ZipResult[] = []

      for (const margin of splitting ? SPLIT_MARGINS : [1]) {
        const plan = splitting
          ? planSplit(paths.map((p) => ({ path: p, est: estOfPath.get(p) ?? 0 })), lim!, margin)
          : [{ label: '', paths, domains: [] as string[], est: 0 }]
        results = []
        for (let i = 0; i < plan.length; i++) {
          const part = plan[i]
          const partSet = new Set(part.paths)
          const multi = plan.length > 1
          stage(multi ? `Zipping part ${i + 1} of ${plan.length}…` : 'Creating your zip…', part.paths.length)
          const extras = includeMap.value ? [mapFile(r, inZip, manifests, redact, removed, modified, multi ? {
            index: i + 1, total: plan.length, parts: plan.map((p) => ({ label: p.label, files: p.paths.length })),
          } : undefined)] : []
          const t0 = performance.now()
          const reps = images.replacements.filter((x) => partSet.has(x.path))
          const out = await track(startZip({
            paths: part.paths, prefix: `${r.name}/`, source: toSourceRef(src, part.paths),
            redact: redact.filter((p) => partSet.has(p)), extras, replacements: reps,
          }, (p) => (zipProgress.value = p)))
          if (!live()) return
          results.push({
            blob: out.blob, size: out.blob.size, added: out.added, failed: out.failed,
            name: multi ? `${r.name}-part-${i + 1}-of-${plan.length}.zip` : `${r.name}-slim.zip`,
            originalSize: r.size, originalApprox: r.approx, filesRemoved: Math.max(0, r.fileCount - paths.length),
            ms: Math.round(performance.now() - t0), redacted: redact.filter((p) => partSet.has(p)).length, removedSecrets: removed.length,
            map: extras[0]?.path ?? null, images: reps.length,
            imageBytesSaved: images.saved.filter((x) => partSet.has(x.path)).reduce((s, x) => s + x.bytes, 0),
            part: multi ? { index: i + 1, total: plan.length, label: part.label } : null,
            rawSize: part.paths.reduce((sum, p) => sum + (rawOf.get(p) ?? 0), 0),
          })
        }
        if (lim === null || results.every((x) => x.size <= lim)) break
      }
      finishReport(r, results, paths.length)
      zipResults.value = results
      zipStatus.value = 'done'
    } catch (e) {
      zipStatus.value = 'idle'
      if ((e as Error).name !== 'AbortError') error.value = friendlyError(e)
    }
  }

  /** Before/after numbers for the result screen, plus a comparison with the last zip of this project. */
  function finishReport(r: TreeNode, results: ZipResult[], filesIn: number) {
    const finalSize = results.reduce((s, x) => s + x.size, 0)
    zipReport.value = buildReport({
      originalSize: r.size, originalApprox: r.approx, finalSize,
      includedRaw: results.reduce((s, x) => s + x.rawSize, 0), imageSaved: results.reduce((s, x) => s + x.imageBytesSaved, 0),
      filesIn, filesOut: Math.max(0, r.fileCount - filesIn), categories: savingsBreakdown(r, excluded.value, reasons.value),
    })
    const st = safeStorage()
    if (!st) { zipCompare.value = null; zipHistory.value = []; return }
    const before = recordHistory(st, r.name, { t: Date.now(), size: finalSize, original: r.size, files: filesIn })
    zipHistory.value = before
    zipCompare.value = compareToPrevious(before[before.length - 1], finalSize)
  }

  async function optimizeImages(nodes: TreeNode[], src: Source, inZip: ReadonlySet<string>, stage: (t: string, total?: number) => void) {
    const none = { replacements: [] as ImageReplacement[], notes: [] as { path: string; note: string }[], saved: [] as { path: string; bytes: number }[] }
    const s = imageSettings.value
    if (s.mode === 'keep') return none
    const targets = nodes.filter((n) => isRaster(n.path) && n.size >= MIN_IMAGE_BYTES).map((n) => n.path)
    if (!targets.length) return none

    stage('Optimizing images…', targets.length)
    const done = await track(startImageJob({ paths: targets, source: toSourceRef(src, targets), settings: { ...s } },
      (p) => (zipProgress.value = { done: p.done, total: p.total, bytes: 0, current: p.current })))

    // Never let a renamed image overwrite another file (logo.png -> logo.webp when logo.webp already exists).
    const taken = new Set(inZip), outs = new Set<string>()
    for (const res of done.results) {
      if (res.outPath !== res.path && (taken.has(res.outPath) || outs.has(res.outPath))) continue
      outs.add(res.outPath)
      none.replacements.push({ path: res.path, outPath: res.outPath, data: res.data })
      none.notes.push({ path: res.path, note: imageNote(res) })
      none.saved.push({ path: res.path, bytes: Math.max(0, res.origSize - res.newSize) })
    }
    return none
  }

  async function readManifests(src: Source, inZip: ReadonlySet<string>) {
    const zs = toZipSource(toSourceRef(src, ['package.json', 'composer.json']))
    const readJson = async (name: string) => {
      if (!inZip.has(name)) return undefined
      try { const t = await readText(await zs.open(name), 512 * 1024); return t ? JSON.parse(t) : undefined } catch { return undefined }
    }
    return { packageJson: await readJson('package.json'), composerJson: await readJson('composer.json') }
  }

  /** PROJECT_MAP.md built from what is actually going into the zip. */
  function mapFile(
    r: TreeNode, inZip: ReadonlySet<string>, manifests: Awaited<ReturnType<typeof readManifests>>,
    redacted: string[], removed: string[], modified: { path: string; note: string }[],
    part?: { index: number; total: number; parts: { label: string; files: number }[] },
  ) {
    const why = new Map(reasons.value)
    removed.forEach((p) => why.set(p, 'Looked like a secret'))
    const text = generateProjectMap({
      name: r.name, root: r, excluded: excluded.value, reasons: why, includedFiles: inZip,
      detected: groups.value.filter((g) => g.kind === 'preset' && g.detected && g.active).map((g) => g.name),
      manifests, redacted, removedForSecrets: removed, modified, part,
    })
    // Safety net: the map itself must never carry a secret (a script or description could).
    const path = inZip.has('PROJECT_MAP.md') ? 'PROJECT_MAP.slimzip.md' : 'PROJECT_MAP.md'
    return { path, data: new TextEncoder().encode(redactText(path, text).text) }
  }

  // ---------- custom rules, profiles, .gitignore

  function setCustomRules(patterns: readonly string[]) {
    const r = root.value
    if (!r) return
    const out = updateCustomGroup(groups.value, r, patterns, excluded.value)
    groups.value = out.groups
    excluded.value = out.excluded
    customRulesText.value = patterns.join('\n')
    useSecretsStore().syncWithSelection()
  }

  /** Read the project's own .gitignore (root level) as a starting point. */
  async function readProjectGitignore(): Promise<string | null> {
    const src = source.value
    if (!src || !root.value?.children.some((c) => !c.isDir && c.name === '.gitignore')) return null
    try { return await readText(await toZipSource(toSourceRef(src, ['.gitignore'])).open('.gitignore'), 256 * 1024) } catch { return null }
  }

  function snapshotProfile(name: string): Profile {
    const base = effectiveExcluded(groups.value)
    autoFit.value?.removed.forEach((x) => base.add(x.path))
    useSecretsStore().removedPaths().forEach((p) => base.add(p))
    return makeProfile({
      name, project: root.value?.name ?? '', limit: { ...limit.value },
      groups: Object.fromEntries(groups.value.filter((g) => g.id !== 'custom').map((g) => [g.id, g.active])),
      customRules: customRulesText.value.split('\n').map((x) => x.trim()).filter(Boolean),
      images: { ...imageSettings.value }, includeMap: includeMap.value, splitMode: splitMode.value,
      excludePaths: [...excluded.value].filter((p) => !base.has(p)).slice(0, 5000),
      includePaths: [...base].filter((p) => !excluded.value.has(p)).slice(0, 5000),
    })
  }

  function applyProfile(p: Profile) {
    const r = root.value
    if (!r) return
    limit.value = { ...p.limit }; imageSettings.value = { ...p.images }
    includeMap.value = p.includeMap; splitMode.value = p.splitMode
    const sec = useSecretsStore()
    const c = updateCustomGroup(groups.value, r, p.customRules, excluded.value)
    let gs = c.groups, ex = c.excluded
    for (const [id, on] of Object.entries(p.groups)) {
      const g = gs.find((x) => x.id === id)
      if (g && g.active !== on) { const t = toggleGroup(gs, id, on, ex); gs = t.groups; ex = t.excluded }
    }
    const known = new Set<string>()
    const walk = (n: TreeNode) => { for (const k of n.children) { if (k.skipped) continue; known.add(k.path); if (k.isDir) walk(k) } }
    walk(r)
    for (const x of p.excludePaths) if (known.has(x)) ex.add(x)
    // A shared profile must never quietly bring back a file that was removed as a secret.
    const protectedPaths = new Set([
      ...sec.removedPaths(),
      ...(gs.find((g) => g.id === 'privacy' && g.active)?.paths ?? []),
    ])
    for (const x of p.includePaths) if (known.has(x) && !protectedPaths.has(x)) ex.delete(x)
    groups.value = gs; excluded.value = ex
    customRulesText.value = p.customRules.join('\n')
    autoFit.value = null
    sec.syncWithSelection()
  }

  // ---------- single-file export

  /** Merge every text file into one markdown file (with PROJECT_MAP at the top) and download it. */
  async function exportSingleFile() {
    const r = root.value, src = source.value
    if (!r || !src || !totals.value?.files || exportStatus.value === 'working' || zipStatus.value === 'working') return
    const sec = useSecretsStore()
    if (!sec.redactionsApproved) {
      error.value = 'Review and approve each proposed redaction in Secrets check before creating an export.'
      return
    }
    error.value = null; exportStatus.value = 'working'; exportMessage.value = 'Checking for secrets…'
    try {
      if (!(await sec.ensureScan())) { error.value = 'The secrets check could not finish, so nothing was exported.'; exportStatus.value = 'idle'; return }
      if (!sec.redactionsApproved) {
        error.value = 'Review and approve each proposed redaction in Secrets check before creating an export.'
        exportStatus.value = 'idle'
        return
      }
      const nodes = listIncludedNodes(r, excluded.value)
      const inZip = new Set(nodes.map((n) => n.path))
      const textPaths = nodes.filter((n) => isTextPath(n.path)).map((n) => n.path)
      const redact = sec.redactPaths(inZip), removed = sec.removedPaths()
      const map = mapFile(r, inZip, await readManifests(src, inZip), redact, removed, [])
      exportMessage.value = 'Merging files…'
      const out = await track(startSingleFile({
        paths: textPaths, source: toSourceRef(src, textPaths), redact, name: r.name, mapText: new TextDecoder().decode(map.data),
      }, (p) => (exportMessage.value = `Merging files… ${p.done.toLocaleString()} of ${p.total.toLocaleString()}`)))
      saveBlob(out.blob, `${r.name}-all.md`)
      exportMessage.value = `Saved ${r.name}-all.md: ${out.included.toLocaleString()} files, about ${out.tokens.toLocaleString()} tokens (estimate).`
      exportStatus.value = 'done'
    } catch (e) {
      exportStatus.value = 'idle'
      if ((e as Error).name !== 'AbortError') error.value = friendlyError(e)
    }
  }

  function cancelZip() { activeJob?.cancel(); activeJob = null; zipStatus.value = 'idle'; if (exportStatus.value === 'working') exportStatus.value = 'idle' }

  /** Back to the review screen. The zips are discarded because the selection may change. */
  function backToReview() { zipStatus.value = 'idle'; zipResults.value = []; zipReport.value = null }

  function reset() {
    tokenCountGeneration++
    tokenCountJob?.cancel(); tokenCountJob = null
    tokenCountStatus.value = 'idle'; tokenCounts.value = new Map(); tokenCountError.value = ''
    cancelZip(); zipResults.value = []; zipReport.value = null; source.value = null; exportStatus.value = 'idle'
    useSecretsStore().reset()
    status.value = 'idle'; root.value = null; biggest.value = []; groups.value = []; autoFit.value = null; error.value = null
  }

  function setGroupActive(id: string, active: boolean) {
    const r = toggleGroup(groups.value, id, active, excluded.value)
    groups.value = r.groups
    excluded.value = r.excluded
    useSecretsStore().syncWithSelection()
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
    useSecretsStore().syncWithSelection()
  }

  return {
    status, error, progress, warnings, root, source, biggest, excluded, expanded, includeMap, splitMode, imageSettings, autoFit,
    query, sort, groups, limit, totals, tokens, tokensExact, tokenCountError, customRulesText, zipReport, zipCompare, zipHistory, exportStatus, exportMessage,
    setCustomRules, readProjectGitignore, snapshotProfile, applyProfile, exportSingleFile, rows, skippedDirs, limitSize, meter, reasons, imageSummary,
    setGroupActive, runAutoFit, undoAutoFit,
    zipStatus, zipStage, zipProgress, zipResults, createZip, cancelZip, backToReview, scan, reset, toggleExpanded, toggleIncluded,
  }
})

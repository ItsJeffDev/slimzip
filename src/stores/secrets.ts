import { computed, ref, shallowRef, watch } from 'vue'
import { defineStore } from 'pinia'
import { classifyFile, fileFinding, isPathExcluded, isScannable, listIncludedFiles, type Finding } from '../core'
import { startSecretScan } from '../services/secretsClient'
import { toSourceRef } from '../services/sourceRef'
import { friendlyError } from '../services/folderInput'
import { useProjectStore } from './project'

export type Decision = 'remove' | 'redact' | 'keep'

export interface Flagged {
  path: string
  items: Finding[]
  kind: 'file' | 'content'
  redactable: boolean
  decision: Decision
  high: boolean
}

/**
 * Secrets scanning and the person's decision for each flagged file.
 * Defaults are protective: key/.env files are removed, other files get their secret values redacted.
 * Findings only ever hold MASKED previews.
 */
export const useSecretsStore = defineStore('secrets', () => {
  const project = useProjectStore()

  const status = ref<'idle' | 'scanning' | 'done' | 'failed'>('idle')
  const progress = ref({ done: 0, total: 0 })
  const error = ref<string | null>(null)
  const findings = shallowRef<Finding[]>([])
  const decisions = shallowRef<ReadonlyMap<string, Decision>>(new Map())
  const approvedRedactions = shallowRef<ReadonlySet<string>>(new Set())

  const scanned = new Set<string>()          // paths already read, so toggling folders only scans what is new
  let generation = 0
  let running: Promise<boolean> | null = null
  let cancel: (() => void) | null = null
  let timer: ReturnType<typeof setTimeout> | undefined

  const defaultFor = (f: Finding): Decision => (f.kind === 'file' ? 'remove' : 'redact')
  const redactableFile = (path: string, kind: 'file' | 'content') => (kind === 'content' ? true : classifyFile(path)?.redact === 'env')

  /** Called once per scanned folder, right after the tree exists. */
  function begin(allPaths: readonly string[]) {
    reset()
    const files = allPaths.map(fileFinding).filter((f): f is Finding => f !== null)
    findings.value = files
    const map = new Map<string, Decision>()
    const ex = new Set(project.excluded)
    for (const f of files) { map.set(f.path, 'remove'); ex.add(f.path) }   // never ship key files / .env by default
    decisions.value = map
    project.excluded = ex
    void ensureScan()
  }

  function reset() {
    generation++
    cancel?.(); cancel = null; running = null
    clearTimeout(timer)
    scanned.clear()
    findings.value = []; decisions.value = new Map()
    approvedRedactions.value = new Set()
    status.value = 'idle'; error.value = null
  }

  function merge(fresh: Finding[]) {
    if (!fresh.length) return
    findings.value = [...findings.value, ...fresh].slice(0, 5000)
    const map = new Map(decisions.value)
    for (const f of fresh) if (!map.has(f.path)) map.set(f.path, defaultFor(f))
    decisions.value = map
  }

  /** Scan every included text file that has not been read yet. Resolves true when everything included is covered. */
  async function ensureScan(): Promise<boolean> {
    for (;;) {
      if (running) { await running; continue }
      const r = project.root, src = project.source
      if (!r || !src) return false
      if (status.value === 'failed') return false
      const todo = listIncludedFiles(r, project.excluded).filter((p) => isScannable(p) && !scanned.has(p))
      if (!todo.length) { status.value = 'done'; return true }

      const gen = generation
      status.value = 'scanning'
      progress.value = { done: 0, total: todo.length }
      const run = startSecretScan({ paths: todo, source: toSourceRef(src, todo) }, (p) => (progress.value = p))
      cancel = run.cancel
      running = run.promise
        .then((res) => { if (gen === generation) { todo.forEach((p) => scanned.add(p)); merge(res.findings) } return true })
        .catch((e: Error) => {
          if (gen !== generation || e.name === 'AbortError') return false
          status.value = 'failed'; error.value = friendlyError(e)
          return false
        })
        .finally(() => { running = null; cancel = null })
      const ok = await running
      if (!ok && (status.value as string) === 'failed') return false
      if (gen !== generation) return false
    }
  }

  // Re-including a folder (say dist/) must never let unscanned files slip into the zip.
  watch(() => project.excluded, () => {
    if (project.status !== 'ready') return
    clearTimeout(timer)
    timer = setTimeout(() => void ensureScan(), 500)
  })

  const flagged = computed<Flagged[]>(() => {
    const by = new Map<string, Finding[]>()
    for (const f of findings.value) (by.get(f.path) ?? by.set(f.path, []).get(f.path)!).push(f)
    const out: Flagged[] = []
    for (const [path, items] of by) {
      const decision = decisions.value.get(path) ?? defaultFor(items[0])
      if (decision !== 'remove' && isPathExcluded(path, project.excluded)) continue   // already out of the zip for another reason
      const kind = items[0].kind
      out.push({ path, items, kind, redactable: redactableFile(path, kind), decision, high: items.some((i) => i.severity === 'high') })
    }
    return out.sort((a, b) => Number(b.high) - Number(a.high) || a.path.localeCompare(b.path))
  })

  const redactionKey = (path: string, item: Finding) => `${path}\0${item.start ?? 'file'}:${item.end ?? ''}`
  const redactions = computed(() => flagged.value
    .filter((f) => f.decision === 'redact' && f.redactable)
    .flatMap((f) => f.items.map((item) => ({ path: f.path, item, key: redactionKey(f.path, item) }))))
  const redactionsApproved = computed(() => redactions.value.every((r) => approvedRedactions.value.has(r.key)))

  function isRedactionApproved(path: string, item: Finding) {
    return approvedRedactions.value.has(redactionKey(path, item))
  }

  function setRedactionApproval(path: string, item: Finding, approved: boolean) {
    const key = redactionKey(path, item)
    const next = new Set(approvedRedactions.value)
    if (approved) next.add(key)
    else next.delete(key)
    approvedRedactions.value = next
  }

  function setDecision(path: string, d: Decision) {
    const prev = decisions.value.get(path)
    const map = new Map(decisions.value); map.set(path, d); decisions.value = map
    const ex = new Set(project.excluded)
    if (d === 'remove') ex.add(path)
    else if (prev === 'remove') ex.delete(path)
    project.excluded = ex
  }

  function setAll(d: Decision) {
    for (const f of flagged.value) if (d !== 'redact' || f.redactable) setDecision(f.path, d)
  }

  /** If someone re-ticks a removed file in the tree, that is an explicit choice: record it as "keep". */
  function syncWithSelection() {
    let map: Map<string, Decision> | null = null
    for (const [p, d] of decisions.value) {
      if (d === 'remove' && !project.excluded.has(p)) (map ??= new Map(decisions.value)).set(p, 'keep')
    }
    if (map) decisions.value = map
  }

  /** Files to redact while zipping (only those actually going into the zip). */
  const redactPaths = (inZip: ReadonlySet<string>): string[] =>
    flagged.value.filter((f) => f.decision === 'redact' && f.redactable && inZip.has(f.path)).map((f) => f.path)

  const removedPaths = (): string[] => [...decisions.value].filter(([, d]) => d === 'remove').map(([p]) => p)

  return {
    status, progress, error, findings, decisions, flagged, redactions, redactionsApproved, begin, reset, ensureScan,
    isRedactionApproved, setRedactionApproval, setDecision, setAll, syncWithSelection, redactPaths, removedPaths,
  }
})

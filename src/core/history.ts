import type { KeyValueStorage } from './profile'

export interface HistoryEntry { t: number; size: number; original: number; files: number }
const MAX = 8
const key = (project: string) => `slimzip:history:${project.toLowerCase().slice(0, 100)}`

export function loadHistory(st: KeyValueStorage, project: string): HistoryEntry[] {
  try {
    const raw = JSON.parse(st.getItem(key(project)) ?? '[]')
    return Array.isArray(raw)
      ? raw.filter((e) => e && [e.t, e.size, e.original, e.files].every((n) => typeof n === 'number' && Number.isFinite(n))).slice(-MAX)
      : []
  } catch { return [] }
}

/** Remember a finished zip so the next run can be compared with it. Returns the list BEFORE this entry. */
export function recordHistory(st: KeyValueStorage, project: string, e: HistoryEntry): HistoryEntry[] {
  const before = loadHistory(st, project)
  try { st.setItem(key(project), JSON.stringify([...before, e].slice(-MAX))) } catch { /* storage full or blocked */ }
  return before
}

export interface Comparison { prevSize: number; delta: number; pct: number; t: number }
export function compareToPrevious(prev: HistoryEntry | undefined, size: number): Comparison | null {
  if (!prev || prev.size <= 0) return null
  return { prevSize: prev.size, delta: size - prev.size, pct: ((size - prev.size) / prev.size) * 100, t: prev.t }
}

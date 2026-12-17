import { classifyFile } from './files'
import { findMatches, REDACTED, type Severity } from './detectors'

export interface Finding {
  path: string
  /** 1-based line, 0 for whole-file findings (.env, key files) */
  line: number
  ruleId: string
  label: string
  severity: Severity
  kind: 'content' | 'file'
  /** Character offsets identify an individual finding without retaining its secret value. */
  start?: number
  end?: number
  /** Masked. The full secret is NEVER stored or shown. */
  preview: string
}

export const MAX_SCAN_BYTES = 1024 * 1024

/** Show just enough to recognise a secret, never enough to use it. */
export function maskSecret(value: string, ruleId = ''): string {
  if (ruleId === 'private-key') return 'private key block'
  if (value.length <= 8) return '\u2022\u2022\u2022\u2022'
  return `${value.slice(0, 3)}\u2022\u2022\u2022\u2022 (${value.length} chars)`
}

// Minified bundles are one giant line full of high-entropy noise. Not worth flagging.
const isMinified = (t: string) => t.length > 20_000 && t.split('\n', 6).length <= 5

function lineStarts(text: string): number[] {
  const starts = [0]
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === 10) starts.push(i + 1)
  return starts
}
function lineOf(starts: number[], pos: number): number {
  let lo = 0, hi = starts.length - 1
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid] <= pos) lo = mid; else hi = mid - 1 }
  return lo + 1
}

/** Find secrets inside a file's text. Whole-file findings (.env etc.) come from fileFinding(). */
export function scanText(path: string, text: string): Finding[] {
  if (text.length > MAX_SCAN_BYTES || isMinified(text)) return []
  const matches = findMatches(text)
  if (!matches.length) return []
  const starts = lineStarts(text)
  return matches.map((m) => ({
    path, line: lineOf(starts, m.start), ruleId: m.ruleId, label: m.label, severity: m.severity, kind: 'content' as const,
    start: m.start, end: m.end, preview: maskSecret(text.slice(m.start, m.end), m.ruleId),
  }))
}

/** Name-based finding for .env files, SSH keys, keystores... */
export function fileFinding(path: string): Finding | null {
  const c = classifyFile(path)
  return c ? { path, line: 0, ruleId: c.id, label: c.label, severity: 'high', kind: 'file', preview: 'entire file' } : null
}

const ENV_LINE = /^(\s*(?:export\s+)?[A-Za-z_][A-Za-z0-9_.-]*\s*=\s*)(.+)$/

/** Replace secret values with ***REDACTED***. .env files keep their keys and lose every value. */
export function redactText(path: string, text: string): { text: string; count: number } {
  if (classifyFile(path)?.redact === 'env') {
    let count = 0
    const out = text.split('\n').map((line) => {
      const m = ENV_LINE.exec(line.replace(/\r$/, ''))
      if (!m || m[2].trim() === REDACTED) return line
      count++
      return m[1] + REDACTED + (line.endsWith('\r') ? '\r' : '')
    }).join('\n')
    return { text: out, count }
  }
  const matches = findMatches(text)
  if (!matches.length) return { text, count: 0 }
  let out = '', pos = 0
  for (const m of matches) { out += text.slice(pos, m.start) + REDACTED; pos = m.end }
  return { text: out + text.slice(pos), count: matches.length }
}

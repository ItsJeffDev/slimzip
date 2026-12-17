import { shannonEntropy } from './entropy'

export type Severity = 'high' | 'medium'
export interface Match { start: number; end: number; ruleId: string; label: string; severity: Severity }
export const REDACTED = '***REDACTED***'

const PLACEHOLDER_HINTS = [
  'example', 'your', 'xxxx', 'changeme', 'change_me', 'placeholder', 'dummy', 'sample', 'redacted',
  'secret_here', '<', '>', '${', '{{', 'process.env', 'null', 'undefined', 'todo',
]

/** Values that are obviously fake, templated or already redacted (also keeps redaction idempotent). */
export function isPlaceholder(v: string): boolean {
  const l = v.toLowerCase()
  return PLACEHOLDER_HINTS.some((h) => l.includes(h)) || /^(.)\1+$/.test(v) || /^[*x.\u2022-]+$/i.test(v)
}

interface Rule {
  id: string
  label: string
  severity: Severity
  re: RegExp          // must be global and have the "d" flag (match indices)
  group: number       // capture group that holds the secret value (0 = whole match)
  verify?: (value: string) => boolean
}

const looksLikeSecret = (v: string): boolean =>
  v.length >= 8 && !isPlaceholder(v) &&
  !/[(){}[\]$<>]/.test(v) &&                     // code or template syntax, not a literal
  !/^[!~+-]/.test(v) &&                           // unary expressions such as !showLoginPassword
  !/^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*$/.test(v) && // identifiers and property access, not literal values
  shannonEntropy(v) >= 3.0

const looksRandom = (v: string): boolean =>
  !isPlaceholder(v) && !/^sha\d+-/i.test(v) && !/^[0-9a-f]+$/i.test(v) &&   // hashes are not secrets
  /[a-z]/.test(v) && /[A-Z]/.test(v) && /\d/.test(v) && shannonEntropy(v) >= 4.5

// Order matters: specific vendor rules first, generic heuristics last (earlier wins on overlap).
const RULES: Rule[] = [
  { id: 'private-key', label: 'Private key', severity: 'high', group: 0,
    re: /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY(?: BLOCK)?-----[\s\S]*?(?:-----END (?:[A-Z]+ )*PRIVATE KEY(?: BLOCK)?-----|$)/dg },
  { id: 'aws-access-key', label: 'AWS access key ID', severity: 'high', group: 0,
    re: /\b(?:AKIA|ASIA|AGPA|AIDA|AROA|ANPA)[A-Z0-9]{16}\b/dg },
  { id: 'aws-secret', label: 'AWS secret access key', severity: 'high', group: 1,
    re: /aws[_-]?secret[_-]?access[_-]?key["']?\s*[:=]\s*["']?([A-Za-z0-9/+=]{40})\b/dgi },
  { id: 'github-token', label: 'GitHub token', severity: 'high', group: 0,
    re: /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{22,})\b/dg },
  { id: 'slack-token', label: 'Slack token', severity: 'high', group: 0, re: /\bxox[abeprs]-[A-Za-z0-9-]{10,}\b/dg },
  { id: 'stripe-key', label: 'Stripe secret key', severity: 'high', group: 0, re: /\b[sr]k_(?:live|test)_[A-Za-z0-9]{16,}\b/dg },
  { id: 'google-api-key', label: 'Google API key', severity: 'high', group: 0, re: /\bAIza[0-9A-Za-z_-]{35}\b/dg },
  { id: 'sk-key', label: 'API key (sk-...)', severity: 'high', group: 0, re: /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{20,}\b/dg },
  { id: 'jwt', label: 'JSON Web Token', severity: 'medium', group: 0,
    re: /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/dg },
  { id: 'connection-string', label: 'Database connection string', severity: 'high', group: 1,
    re: /\b(?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|rediss?|amqps?|mssql):\/\/[^\s:@/'"]+:([^\s@/'"]+)@[^\s'"]+/dgi,
    verify: (v) => !isPlaceholder(v) },
  { id: 'basic-auth-url', label: 'Password inside a URL', severity: 'high', group: 1,
    re: /\bhttps?:\/\/[^\s:@/'"]+:([^\s@/'"]{3,})@[^\s'"]+/dg, verify: (v) => !isPlaceholder(v) },
  { id: 'secret-assignment', label: 'Password / secret / token value', severity: 'medium', group: 2,
    re: /\b([A-Za-z0-9_.-]{0,40}(?:password|passwd|pwd|secret|token|api[_-]?key|apikey|access[_-]?key|private[_-]?key|auth[_-]?key)[A-Za-z0-9_.-]{0,40})["']?\s*[:=]\s*["']?([^\s"'#,;)}\]]{8,})/dgi,
    verify: looksLikeSecret },
  { id: 'high-entropy', label: 'High-entropy string', severity: 'medium', group: 2,
    re: /(["'`])([A-Za-z0-9+/=_-]{32,200})\1/dg, verify: looksRandom },
]

/** All secret value spans in a text, non-overlapping, in order. Pure and side-effect free. */
export function findMatches(text: string): Match[] {
  const all: Match[] = []
  for (const r of RULES) {
    for (const m of text.matchAll(r.re)) {
      const span = (m as RegExpMatchArray & { indices?: [number, number][] }).indices?.[r.group]
      const value = m[r.group]
      if (!span || value === undefined || (r.verify && !r.verify(value))) continue
      all.push({ start: span[0], end: span[1], ruleId: r.id, label: r.label, severity: r.severity })
    }
  }
  all.sort((a, b) => a.start - b.start || b.end - a.end)
  const out: Match[] = []
  let lastEnd = -1
  for (const m of all) if (m.start >= lastEnd) { out.push(m); lastEnd = m.end }
  return out
}

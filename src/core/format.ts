export function formatBytes(n: number, digits = 1): string {
  if (n < 1024) return `${n} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let v = n / 1024
  let i = 0
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++ }
  return `${v.toFixed(v >= 100 ? 0 : digits)} ${units[i]}`
}

export function formatPercent(part: number, total: number, decimals?: number): string {
  if (!total || !part) return '0%'
  const p = (part / total) * 100
  if (decimals !== undefined) return `${p.toFixed(decimals)}%`
  if (p >= 10) return `${Math.round(p)}%`
  return p >= 0.1 ? `${p.toFixed(1)}%` : '<0.1%'
}

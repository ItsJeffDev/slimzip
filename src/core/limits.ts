export const MB = 1024 * 1024
export const DEFAULT_LIMIT = 25 * MB

export type LimitMode = 'default' | 'custom' | 'none'
export interface LimitConfig { mode: LimitMode; customMb: number }

/** Limit in bytes, or null for "no limit". */
export function limitBytes(c: LimitConfig): number | null {
  if (c.mode === 'none') return null
  if (c.mode === 'default') return DEFAULT_LIMIT
  return Math.max(0.1, c.customMb || 0) * MB
}

export type MeterState = 'none' | 'fits' | 'close' | 'over'
export interface Meter { state: MeterState; ratio: number; remaining: number }

export const CLOSE_RATIO = 0.85

/** green = fits, yellow = within 15% of the limit, red = over. */
export function meterState(used: number, limit: number | null): Meter {
  if (limit === null) return { state: 'none', ratio: 0, remaining: Infinity }
  const ratio = used / limit
  const state: MeterState = ratio > 1 ? 'over' : ratio >= CLOSE_RATIO ? 'close' : 'fits'
  return { state, ratio, remaining: limit - used }
}

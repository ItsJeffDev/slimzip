import { isBinaryPath } from './secrets/files'
import { isIncompressible } from './size/estimate'

/** Rough average for source code with common tokenizers. This is an ESTIMATE, not a count. */
export const BYTES_PER_TOKEN = 3.6
/** A typical chat context window. Used only for the warning. */
export const CONTEXT_WINDOW = 200_000

export const estimateTokens = (textBytes: number): number => Math.round(textBytes / BYTES_PER_TOKEN)
export const isTextPath = (path: string): boolean => !isBinaryPath(path) && !isIncompressible(path)

export type ContextLevel = 'ok' | 'close' | 'over'
export function contextLevel(tokens: number, window = CONTEXT_WINDOW): ContextLevel {
  const r = tokens / window
  return r > 1 ? 'over' : r >= 0.7 ? 'close' : 'ok'
}

export function formatTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  return n >= 1000 ? `${Math.round(n / 1000)}K` : String(n)
}

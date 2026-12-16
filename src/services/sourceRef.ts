import type { Source } from './folderInput'
import type { SourceRef } from '../workers/types'

/** Hand workers only the files they need (File objects for Firefox/Safari, the root handle for Chromium). */
export function toSourceRef(src: Source, paths: readonly string[]): SourceRef {
  if (src.type === 'handle') return { kind: 'handle', handle: src.handle }
  const files = new Map<string, File>()
  for (const p of paths) { const f = src.files.get(p); if (f) files.set(p, f) }
  return { kind: 'files', files }
}

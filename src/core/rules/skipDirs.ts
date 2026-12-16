/**
 * Folders that are never source code and are huge. The scanner skips them at the
 * directory level (it never lists their contents) and only samples their size.
 * Smart presets (Phase 2) handle the "maybe" folders like dist, build, vendor.
 */
export const SKIP_DIR_NAMES: ReadonlySet<string> = new Set([
  'node_modules', '.git', '.next', '.nuxt', '.svelte-kit', '.turbo', '.parcel-cache',
  '.venv', 'venv', '__pycache__', '.gradle', 'Pods', '.dart_tool',
])

export const isSkippedDir = (name: string): boolean => SKIP_DIR_NAMES.has(name)

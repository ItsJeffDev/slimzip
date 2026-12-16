import { isSkippedDir, scanFileList, type ScanResult } from '../core'
import { scanEntry } from './dropReader'

export type Source =
  | { type: 'handle'; handle: FileSystemDirectoryHandle }   // Chromium: scanned in a worker
  | { type: 'result'; result: ScanResult; files: Map<string, File> }  // Firefox/Safari: already scanned, File refs kept

export const hasDirectoryPicker = () => 'showDirectoryPicker' in window

/** "Choose folder" button on Chromium. Returns null if the person cancels. */
export async function pickFolder(): Promise<Source | null> {
  try {
    const handle = await (window as unknown as { showDirectoryPicker(o?: object): Promise<FileSystemDirectoryHandle> })
      .showDirectoryPicker({ mode: 'read' })
    return { type: 'handle', handle }
  } catch (e) {
    if ((e as Error).name === 'AbortError') return null
    throw e
  }
}

/** <input webkitdirectory> fallback. */
export function readInputFiles(files: FileList): Source {
  const entries = Array.from(files, (f) => ({ path: f.webkitRelativePath || f.name, size: f.size }))
  const refs = new Map<string, File>()
  for (const f of files) {
    const rel = (f.webkitRelativePath || f.name).split('/').slice(1)
    if (rel.length && !rel.slice(0, -1).some(isSkippedDir)) refs.set(rel.join('/'), f)
  }
  return { type: 'result', result: scanFileList(entries), files: refs }
}

/**
 * Drag-and-drop. The handle/entry MUST be requested synchronously inside the
 * drop event, before any await, or the browser invalidates them.
 */
export async function readDrop(dt: DataTransfer): Promise<Source | null> {
  const item = dt.items?.[0]
  if (!item) return null
  const handleP = 'getAsFileSystemHandle' in item
    ? (item as unknown as { getAsFileSystemHandle(): Promise<FileSystemHandle | null> }).getAsFileSystemHandle()
    : null
  const entry = item.webkitGetAsEntry?.() ?? null

  if (handleP) {
    const h = await handleP
    if (h?.kind === 'directory') return { type: 'handle', handle: h as FileSystemDirectoryHandle }
  } else if (entry?.isDirectory) {
    const r = await scanEntry(entry as FileSystemDirectoryEntry)
    return { type: 'result', result: r.result, files: r.files }
  }
  throw new Error('Drop a folder, not a single file.')
}

/** Translate low-level errors into messages a person can act on. */
export function friendlyError(e: unknown): string {
  const err = e as Error
  if (err?.name === 'NotAllowedError' || err?.name === 'SecurityError')
    return 'Permission denied. Allow read access to the folder and try again.'
  if (err?.name === 'NotFoundError') return 'That folder could not be found. It may have been moved or deleted.'
  return err?.message || 'Something went wrong while reading the folder.'
}

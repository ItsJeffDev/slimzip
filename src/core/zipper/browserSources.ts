import type { OpenedFile, ZipSource } from './zipper'

/** Read a File/Blob in chunks (works where ReadableStream is not async-iterable, e.g. Safari). */
async function* fileChunks(file: Blob): AsyncGenerator<Uint8Array> {
  const reader = file.stream().getReader()
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return
      yield value
    }
  } finally { reader.releaseLock() }
}

const openFile = (file: File): OpenedFile => ({ chunks: fileChunks(file), mtime: file.lastModified })

/** Chromium: re-resolve each path from the chosen root folder (no per-file handles are kept in memory). */
export function handleSource(root: FileSystemDirectoryHandle): ZipSource {
  const dirs = new Map<string, FileSystemDirectoryHandle>([['', root]])
  const dirFor = async (path: string): Promise<FileSystemDirectoryHandle> => {
    const hit = dirs.get(path)
    if (hit) return hit
    const i = path.lastIndexOf('/')
    const parent = await dirFor(i < 0 ? '' : path.slice(0, i))
    const dir = await parent.getDirectoryHandle(path.slice(i + 1))
    dirs.set(path, dir)
    return dir
  }
  return {
    async open(path) {
      const i = path.lastIndexOf('/')
      const dir = await dirFor(i < 0 ? '' : path.slice(0, i))
      return openFile(await (await dir.getFileHandle(path.slice(i + 1))).getFile())
    },
  }
}

/** Firefox/Safari: File objects captured at scan time. */
export function fileMapSource(files: ReadonlyMap<string, File>): ZipSource {
  return {
    async open(path) {
      const f = files.get(path)
      if (!f) throw new Error('File is no longer available')
      return openFile(f)
    },
  }
}

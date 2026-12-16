import { fileMapSource, handleSource, zipFiles, type ZipProgress } from '../core'

export type ZipJob = {
  paths: string[]
  prefix: string
  source: { kind: 'handle'; handle: FileSystemDirectoryHandle } | { kind: 'files'; files: Map<string, File> }
}

// Zips off the main thread. Progress is throttled so messaging never becomes the bottleneck.
self.onmessage = async (e: MessageEvent<ZipJob>) => {
  const { paths, prefix, source } = e.data
  let last = 0
  try {
    const out = await zipFiles(paths, source.kind === 'handle' ? handleSource(source.handle) : fileMapSource(source.files), {
      prefix,
      onProgress: (p: ZipProgress) => {
        const now = Date.now()
        if (now - last > 100 || p.done === p.total) { last = now; self.postMessage({ type: 'progress', ...p }) }
      },
    })
    const blob = new Blob(out.chunks as BlobPart[], { type: 'application/zip' })
    self.postMessage({ type: 'done', blob, added: out.added, failed: out.failed })
  } catch (err) {
    self.postMessage({ type: 'error', name: (err as Error).name, message: (err as Error).message })
  }
}

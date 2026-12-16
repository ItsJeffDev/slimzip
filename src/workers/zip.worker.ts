import { redactingSource, replacementSource, zipFiles, type ImageReplacement, type ZipProgress } from '../core'
import { toZipSource, type SourceRef } from './types'

export type ZipJob = {
  paths: string[]
  prefix: string
  source: SourceRef
  /** files whose secret values must be replaced before they enter the zip */
  redact: string[]
  /** re-encoded images served instead of the originals */
  replacements: ImageReplacement[]
  /** generated files such as PROJECT_MAP.md */
  extras: { path: string; data: Uint8Array }[]
}

// Zips off the main thread. Progress is throttled so messaging never becomes the bottleneck.
self.onmessage = async (e: MessageEvent<ZipJob>) => {
  const { paths, prefix, source, redact, extras, replacements } = e.data
  let last = 0
  try {
    let src = toZipSource(source)
    if (replacements.length) src = replacementSource(src, new Map(replacements.map((r) => [r.path, r])))
    if (redact.length) src = redactingSource(src, new Set(redact))
    const out = await zipFiles(paths, src, {
      prefix,
      extras,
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

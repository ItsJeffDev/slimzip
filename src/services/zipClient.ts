import type { ZipProgress } from '../core'
import type { ZipJob } from '../workers/zip.worker'

export interface ZipDone { blob: Blob; added: number; failed: { path: string; reason: string }[] }

/** Start a zip in a worker. cancel() stops it immediately; the original files are never touched. */
export function startZip(job: ZipJob, onProgress: (p: ZipProgress) => void) {
  const worker = new Worker(new URL('../workers/zip.worker.ts', import.meta.url), { type: 'module' })
  let abort: (e: Error) => void = () => {}
  const promise = new Promise<ZipDone>((resolve, reject) => {
    abort = reject
    worker.onmessage = (e) => {
      const m = e.data
      if (m.type === 'progress') return onProgress(m)
      worker.terminate()
      if (m.type === 'done') resolve(m)
      else reject(Object.assign(new Error(m.message), { name: m.name }))
    }
    worker.onerror = (e) => { worker.terminate(); reject(new Error(e.message || 'The zip worker crashed.')) }
    worker.postMessage(job)
  })
  return { promise, cancel: () => { worker.terminate(); abort(new DOMException('Zip cancelled', 'AbortError')) } }
}

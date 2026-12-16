import type { ImageJob, ImageResult } from '../workers/images.worker'

export interface ImagesDone { results: ImageResult[]; failed: { path: string; reason: string }[] }

/** Re-encode images in a worker. cancel() stops it at once. */
export function startImageJob(job: ImageJob, onProgress: (p: { done: number; total: number; current: string }) => void) {
  const worker = new Worker(new URL('../workers/images.worker.ts', import.meta.url), { type: 'module' })
  let abort: (e: Error) => void = () => {}
  const promise = new Promise<ImagesDone>((resolve, reject) => {
    abort = reject
    worker.onmessage = (e) => {
      const m = e.data
      if (m.type === 'progress') return onProgress(m)
      worker.terminate()
      if (m.type === 'done') resolve(m)
      else reject(Object.assign(new Error(m.message), { name: m.name }))
    }
    worker.onerror = (e) => { worker.terminate(); reject(new Error(e.message || 'The image worker crashed.')) }
    worker.postMessage(job)
  })
  return { promise, cancel: () => { worker.terminate(); abort(new DOMException('Cancelled', 'AbortError')) } }
}

import type { SingleFileJob } from '../workers/singlefile.worker'

export interface SingleFileDone { blob: Blob; included: number; omitted: number; tokens: number }

export function startSingleFile(job: SingleFileJob, onProgress: (p: { done: number; total: number }) => void) {
  const worker = new Worker(new URL('../workers/singlefile.worker.ts', import.meta.url), { type: 'module' })
  let abort: (e: Error) => void = () => {}
  const promise = new Promise<SingleFileDone>((resolve, reject) => {
    abort = reject
    worker.onmessage = (e) => {
      const m = e.data
      if (m.type === 'progress') return onProgress(m)
      worker.terminate()
      if (m.type === 'done') resolve(m)
      else reject(Object.assign(new Error(m.message), { name: m.name }))
    }
    worker.onerror = (e) => { worker.terminate(); reject(new Error(e.message || 'The export worker crashed.')) }
    worker.postMessage(job)
  })
  return { promise, cancel: () => { worker.terminate(); abort(new DOMException('Cancelled', 'AbortError')) } }
}

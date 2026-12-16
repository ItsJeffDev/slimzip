import type { Finding } from '../core'
import type { SecretsJob } from '../workers/secrets.worker'

/** Run the secrets scan in a worker. cancel() stops it at once. */
export function startSecretScan(job: SecretsJob, onProgress: (p: { done: number; total: number }) => void) {
  const worker = new Worker(new URL('../workers/secrets.worker.ts', import.meta.url), { type: 'module' })
  let abort: (e: Error) => void = () => {}
  const promise = new Promise<{ findings: Finding[] }>((resolve, reject) => {
    abort = reject
    worker.onmessage = (e) => {
      const m = e.data
      if (m.type === 'progress') return onProgress(m)
      worker.terminate()
      if (m.type === 'done') resolve(m)
      else reject(Object.assign(new Error(m.message), { name: m.name }))
    }
    worker.onerror = (e) => { worker.terminate(); reject(new Error(e.message || 'The secrets scan crashed.')) }
    worker.postMessage(job)
  })
  return { promise, cancel: () => { worker.terminate(); abort(new DOMException('Scan cancelled', 'AbortError')) } }
}

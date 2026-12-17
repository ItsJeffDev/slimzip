import type { SourceRef } from '../workers/types'

export function startTokenCount(paths: string[], source: SourceRef) {
  const worker = new Worker(new URL('../workers/tokens.worker.ts', import.meta.url), { type: 'module' })
  let abort: (e: Error) => void = () => {}
  const promise = new Promise<ReadonlyMap<string, number>>((resolve, reject) => {
    abort = reject
    worker.onmessage = (e) => {
      worker.terminate()
      if (e.data.type === 'done') resolve(new Map(e.data.counts))
      else reject(new Error(e.data.message))
    }
    worker.onerror = (e) => { worker.terminate(); reject(new Error(e.message || 'The token counting worker crashed.')) }
    worker.postMessage({ paths, source })
  })
  return { promise, cancel: () => { worker.terminate(); abort(new DOMException('Token counting cancelled', 'AbortError')) } }
}

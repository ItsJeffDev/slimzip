import type { ScanProgress, ScanResult } from '../core'

/** Run the directory scan in a Web Worker and resolve with the result. */
export function scanHandleInWorker(handle: FileSystemDirectoryHandle, onProgress: (p: ScanProgress) => void): Promise<ScanResult> {
  const worker = new Worker(new URL('../workers/scan.worker.ts', import.meta.url), { type: 'module' })
  return new Promise((resolve, reject) => {
    worker.onmessage = (e) => {
      const m = e.data
      if (m.type === 'progress') return onProgress(m)
      worker.terminate()
      if (m.type === 'done') resolve(m.result)
      else reject(Object.assign(new Error(m.message), { name: m.name }))
    }
    worker.onerror = (e) => { worker.terminate(); reject(new Error(e.message || 'The scan worker crashed.')) }
    worker.postMessage({ handle })
  })
}

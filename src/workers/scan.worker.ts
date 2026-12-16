import { scanDirectoryHandle } from '../core'

// Scans a directory handle off the main thread so the UI never freezes.
self.onmessage = async (e: MessageEvent<{ handle: FileSystemDirectoryHandle }>) => {
  try {
    const result = await scanDirectoryHandle(e.data.handle, {
      onProgress: (p) => self.postMessage({ type: 'progress', ...p }),
    })
    self.postMessage({ type: 'done', result })
  } catch (err) {
    self.postMessage({ type: 'error', name: (err as Error).name, message: (err as Error).message })
  }
}

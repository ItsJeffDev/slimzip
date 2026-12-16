import { readText, scanText, MAX_SCAN_BYTES, type Finding } from '../core'
import { toZipSource, type SourceRef } from './types'

export type SecretsJob = { paths: string[]; source: SourceRef }

const BATCH = 16
const CAP = 5000   // a pathological project should not flood the UI

// Reads each candidate file (read-only), looks for secrets, and sends back MASKED findings only.
self.onmessage = async (e: MessageEvent<SecretsJob>) => {
  const { paths, source } = e.data
  const src = toZipSource(source)
  const findings: Finding[] = []
  let done = 0, last = 0
  try {
    for (let i = 0; i < paths.length; i += BATCH) {
      await Promise.all(paths.slice(i, i + BATCH).map(async (path) => {
        try {
          const text = await readText(await src.open(path), MAX_SCAN_BYTES)
          if (text !== null && findings.length < CAP) findings.push(...scanText(path, text))
        } catch { /* unreadable file: the zipper reports it later */ }
        done++
      }))
      const now = Date.now()
      if (now - last > 120) { last = now; self.postMessage({ type: 'progress', done, total: paths.length }) }
    }
    self.postMessage({ type: 'done', findings: findings.slice(0, CAP) })
  } catch (err) {
    self.postMessage({ type: 'error', name: (err as Error).name, message: (err as Error).message })
  }
}

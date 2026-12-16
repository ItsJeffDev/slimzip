import { fileSection, readText, redactText, singleFileHeader, estimateTokens, MAX_SCAN_BYTES } from '../core'
import { toZipSource, type SourceRef } from './types'

export type SingleFileJob = { paths: string[]; source: SourceRef; redact: string[]; name: string; mapText: string }
const BATCH = 16

// Merges every text file into one markdown document with path headers. Read-only; secrets chosen for redaction are masked.
self.onmessage = async (e: MessageEvent<SingleFileJob>) => {
  const { paths, source, redact, name, mapText } = e.data
  const src = toZipSource(source)
  const redactSet = new Set(redact)
  const sections: string[] = []
  const included: string[] = []
  let omitted = 0, chars = 0, last = 0
  try {
    for (let i = 0; i < paths.length; i += BATCH) {
      const texts = await Promise.all(paths.slice(i, i + BATCH).map(async (p) => {
        try { return await readText(await src.open(p), MAX_SCAN_BYTES) } catch { return null }
      }))
      texts.forEach((t, k) => {
        const p = paths[i + k]
        if (t === null) { omitted++; return }
        const body = redactSet.has(p) ? redactText(p, t).text : t
        chars += body.length
        included.push(p)
        sections.push(fileSection(p, body))
      })
      const now = Date.now()
      if (now - last > 100) { last = now; self.postMessage({ type: 'progress', done: Math.min(i + BATCH, paths.length), total: paths.length }) }
    }
    const header = singleFileHeader({ name, files: included, omitted, tokens: estimateTokens(chars), mapText })
    const blob = new Blob([header, ...sections], { type: 'text/markdown' })
    self.postMessage({ type: 'done', blob, included: included.length, omitted, tokens: estimateTokens(chars) })
  } catch (err) {
    self.postMessage({ type: 'error', name: (err as Error).name, message: (err as Error).message })
  }
}

import { encode } from 'gpt-tokenizer/model/gpt-4o'
import { isTextPath, readText } from '../core'
import { toZipSource, type SourceRef } from './types'

self.onmessage = async (e: MessageEvent<{ paths: string[]; source: SourceRef }>) => {
  const source = toZipSource(e.data.source)
  const counts: [string, number][] = []
  const failed: string[] = []

  for (const path of e.data.paths) {
    if (!isTextPath(path)) continue
    try {
      const text = await source.open(path).then((opened) => readText(opened, Number.MAX_SAFE_INTEGER))
      if (text === null) throw new Error('The file is not readable as text.')
      counts.push([path, encode(text).length])
    } catch {
      failed.push(path)
    }
  }

  if (failed.length) self.postMessage({ type: 'error', message: `Could not count tokens in ${failed.length} text file${failed.length === 1 ? '' : 's'}.` })
  else self.postMessage({ type: 'done', counts })
}

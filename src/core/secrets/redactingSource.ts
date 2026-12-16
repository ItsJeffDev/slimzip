import type { ZipSource } from '../zipper/zipper'
import { readText } from '../zipper/readText'
import { redactText } from './scan'

const enc = new TextEncoder()

/** Wrap a ZipSource so chosen files are redacted on the fly. The original files are never written to. */
export function redactingSource(base: ZipSource, redact: ReadonlySet<string>): ZipSource {
  return {
    async open(path) {
      const opened = await base.open(path)
      if (!redact.has(path)) return opened
      const text = await readText(opened, 4 * 1024 * 1024)
      if (text === null) throw new Error('File is too large or binary to redact safely')
      const bytes = enc.encode(redactText(path, text).text)
      return { mtime: opened.mtime, chunks: (async function* () { yield bytes })() }
    },
  }
}

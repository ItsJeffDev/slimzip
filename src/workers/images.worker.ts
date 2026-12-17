import { extOf, imageFormatFor, MIN_IMAGE_BYTES, outPathFor, readBytes, swapExt, targetSize, type ImageChange, type ImageSettings } from '../core'
import { toZipSource, type SourceRef } from './types'

export type ImageJob = { paths: string[]; source: SourceRef; settings: ImageSettings }
export type ImageResult = ImageChange & { data: Uint8Array }
const MAX_INPUT = 60 * 1024 * 1024

const MIME = { webp: 'image/webp', jpeg: 'image/jpeg', png: 'image/png' } as const

/** Draw to an OffscreenCanvas and re-encode. Returns null if the browser cannot produce that format. */
async function encode(bmp: ImageBitmap, w: number, h: number, type: string, quality: number, flatten: boolean): Promise<Blob | null> {
  const canvas = new OffscreenCanvas(w, h)
  const ctx = canvas.getContext('2d')!
  if (flatten) { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h) }   // JPEG has no transparency
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bmp, 0, 0, w, h)
  const blob = await canvas.convertToBlob({ type, quality })
  return blob.type === type ? blob : null
}

async function process(path: string, bytes: Uint8Array, s: ImageSettings): Promise<ImageResult | null> {
  const bmp = await createImageBitmap(new Blob([bytes as BlobPart]))
  try {
    const base = { path, mode: s.mode, origW: bmp.width, origH: bmp.height, origSize: bytes.length }

    if (s.mode === 'placeholder') {
      // Same name and type, so references in the code still resolve. Contents are a tiny flat grey tile.
      const ext = extOf(path)
      const type = ext === 'jpg' || ext === 'jpeg' ? MIME.jpeg : ext === 'webp' ? MIME.webp : MIME.png
      const blob = (await encode(bmp, 16, 16, type, 0.5, type === MIME.jpeg).catch(() => null)) ?? (await encode(bmp, 16, 16, MIME.png, 1, false))
      if (!blob) return null
      const outPath = type === MIME.png && ext !== 'png' ? swapExt(path, 'png') : path
      return { ...base, outPath, newW: 16, newH: 16, newSize: blob.size, data: new Uint8Array(await blob.arrayBuffer()) }
    }

    const { w, h } = s.mode === 'downscale' ? targetSize(bmp.width, bmp.height, s.maxDim) : { w: bmp.width, h: bmp.height }
    let format = imageFormatFor(path, s.format)
    let blob = await encode(bmp, w, h, MIME[format], s.quality, format === 'jpeg')
    if (!blob && format === 'webp' && s.format !== 'auto') { format = 'jpeg'; blob = await encode(bmp, w, h, MIME.jpeg, s.quality, true) }   // e.g. Safari cannot encode WebP
    if (!blob || blob.size >= bytes.length * 0.95) return null                                                     // never make a file bigger
    return { ...base, outPath: outPathFor(path, format), newW: w, newH: h, newSize: blob.size, data: new Uint8Array(await blob.arrayBuffer()) }
  } finally { bmp.close() }
}

// Reads images (read-only), re-encodes them and sends back the new bytes. Originals are never touched.
self.onmessage = async (e: MessageEvent<ImageJob>) => {
  const { paths, source, settings } = e.data
  if (typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined') {
    return self.postMessage({ type: 'error', name: 'Unsupported', message: 'This browser cannot process images in the background. Choose "Keep" for images, or use Chrome, Edge or Firefox.' })
  }
  const src = toZipSource(source)
  const results: ImageResult[] = []
  const failed: { path: string; reason: string }[] = []
  let last = 0
  for (let i = 0; i < paths.length; i++) {
    const path = paths[i]
    try {
      const bytes = await readBytes(await src.open(path), MAX_INPUT)
      if (bytes && bytes.length >= MIN_IMAGE_BYTES) { const r = await process(path, bytes, settings); if (r) results.push(r) }
    } catch (err) { failed.push({ path, reason: (err as Error).message }) }
    const now = Date.now()
    if (now - last > 100 || i === paths.length - 1) { last = now; self.postMessage({ type: 'progress', done: i + 1, total: paths.length, current: path }) }
  }
  self.postMessage({ type: 'done', results, failed }, results.map((r) => r.data.buffer as ArrayBuffer))
}

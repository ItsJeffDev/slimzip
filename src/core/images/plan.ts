import { formatBytes } from '../format'
import { estimateCompressed, extOf } from '../size/estimate'
import type { TreeNode } from '../tree/buildTree'
import type { ZipSource } from '../zipper/zipper'

export type ImageMode = 'keep' | 'compress' | 'downscale' | 'placeholder'
export type ImageFormat = 'auto' | 'webp' | 'jpeg'
export type EncodedImageFormat = 'webp' | 'jpeg' | 'png'
export interface ImageSettings { mode: ImageMode; quality: number; maxDim: number; format: ImageFormat }
export const DEFAULT_IMAGE_SETTINGS: ImageSettings = { mode: 'compress', quality: 0.75, maxDim: 1600, format: 'auto' }

/** Images smaller than this are left alone: re-encoding them saves almost nothing. */
export const MIN_IMAGE_BYTES = 20 * 1024
export const PLACEHOLDER_BYTES = 700

const RASTER = new Set(['png', 'jpg', 'jpeg', 'webp', 'bmp'])
export const isRaster = (path: string): boolean => RASTER.has(extOf(path))

/** Rough size after processing, used for the live meter and auto-fit. The real size is measured when zipping. */
export function estimateImageBytes(path: string, size: number, s: ImageSettings): number {
  if (s.mode === 'keep' || !isRaster(path) || size < MIN_IMAGE_BYTES) return estimateCompressed(path, size)
  if (s.mode === 'placeholder') return PLACEHOLDER_BYTES
  const format = imageFormatFor(path, s.format)
  let est = size * (format === 'png' ? 1 : 0.2 + 0.5 * s.quality)
  if (s.mode === 'downscale') est *= Math.min(1, Math.max(0.05, (s.maxDim / 2400) ** 2))
  return Math.max(1500, Math.min(size, Math.ceil(est)))
}

/** Fit (w, h) inside maxDim x maxDim, never enlarging. */
export function targetSize(w: number, h: number, maxDim: number): { w: number; h: number } {
  const scale = Math.min(1, maxDim / Math.max(w, h))
  return { w: Math.max(1, Math.round(w * scale)), h: Math.max(1, Math.round(h * scale)) }
}

export function swapExt(path: string, ext: string): string {
  const slash = path.lastIndexOf('/')
  const dot = path.lastIndexOf('.')
  return (dot > slash + 1 ? path.slice(0, dot) : path) + '.' + ext
}
export function imageFormatFor(path: string, format: ImageFormat): EncodedImageFormat {
  if (format !== 'auto') return format
  const ext = extOf(path)
  if (ext === 'webp') return 'webp'
  if (ext === 'jpg' || ext === 'jpeg') return 'jpeg'
  return 'png'
}

export function outPathFor(path: string, format: ImageFormat | EncodedImageFormat): string {
  const outputFormat = format === 'auto' ? imageFormatFor(path, format) : format
  const inputFormat = imageFormatFor(path, 'auto')
  if (outputFormat === inputFormat && extOf(path) !== 'bmp') return path
  return swapExt(path, outputFormat === 'jpeg' ? 'jpg' : outputFormat)
}

export interface ImageSummary { count: number; bytes: number; estAfter: number; tiny: number }

/** Included raster images: how many, how big, and about how big after processing. */
export function summarizeImages(root: TreeNode, excluded: ReadonlySet<string>, s: ImageSettings): ImageSummary {
  const out: ImageSummary = { count: 0, bytes: 0, estAfter: 0, tiny: 0 }
  const walk = (n: TreeNode) => {
    if (n.skipped || excluded.has(n.path)) return
    if (n.isDir) return n.children.forEach(walk)
    if (!isRaster(n.path)) return
    if (n.size < MIN_IMAGE_BYTES) { out.tiny++; return }
    out.count++; out.bytes += n.size; out.estAfter += estimateImageBytes(n.path, n.size, s)
  }
  walk(root)
  return out
}

/** What changed, in words, for PROJECT_MAP.md. Records original name and dimensions. */
export interface ImageChange {
  path: string; outPath: string; mode: ImageMode
  origW: number; origH: number; newW: number; newH: number; origSize: number; newSize: number
}
export function imageNote(c: ImageChange): string {
  const was = `original ${c.origW}x${c.origH}, ${formatBytes(c.origSize)}`
  if (c.mode === 'placeholder') return `replaced with a tiny placeholder (${was}); the real image is not in this archive`
  const rename = c.outPath !== c.path ? `now \`${c.outPath}\`; ` : ''
  const dims = c.newW !== c.origW || c.newH !== c.origH ? `${c.origW}x${c.origH} -> ${c.newW}x${c.newH}` : `${c.origW}x${c.origH}`
  return `${rename}re-encoded ${dims}, ${formatBytes(c.origSize)} -> ${formatBytes(c.newSize)}`
}

export interface ImageReplacement { path: string; outPath: string; data: Uint8Array }

/** Serve processed image bytes (and their new names) instead of the originals. */
export function replacementSource(base: ZipSource, repl: ReadonlyMap<string, ImageReplacement>): ZipSource {
  return {
    async open(path) {
      const r = repl.get(path)
      if (!r) return base.open(path)
      return { outPath: r.outPath, chunks: (async function* () { yield r.data })() }
    },
  }
}

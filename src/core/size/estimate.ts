/**
 * Size calculator: estimates how big a file will be INSIDE a zip.
 * Text compresses hard (~70%), media is already compressed (~0%).
 * These are heuristics; Phase 3 measures the real zip size.
 */
const INCOMPRESSIBLE = new Set([
  'png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'heic', 'mp3', 'mp4', 'mov', 'webm', 'm4a', 'ogg', 'zip', 'gz', 'tgz',
  '7z', 'rar', 'bz2', 'xz', 'woff', 'woff2', 'pdf', 'jar', 'apk', 'aab', 'ipa',
])
const TEXT = new Set([
  'js', 'mjs', 'cjs', 'ts', 'jsx', 'tsx', 'vue', 'svelte', 'css', 'scss', 'sass', 'less', 'html', 'json', 'md', 'txt',
  'xml', 'svg', 'yml', 'yaml', 'toml', 'py', 'php', 'go', 'rs', 'java', 'kt', 'swift', 'cs', 'rb', 'c', 'cpp', 'h',
  'dart', 'sql', 'csv', 'lock', 'sh', 'gradle', 'properties', 'env', 'ini', 'cfg',
])

export const extOf = (path: string): string => {
  const name = path.slice(path.lastIndexOf('/') + 1)
  const i = name.lastIndexOf('.')
  return i <= 0 ? '' : name.slice(i + 1).toLowerCase()
}

export function compressionRatio(path: string): number {
  const ext = extOf(path)
  if (INCOMPRESSIBLE.has(ext)) return 1
  return TEXT.has(ext) ? 0.28 : 0.7
}

export const estimateCompressed = (path: string, size: number): number => Math.ceil(size * compressionRatio(path))

/** Media and archives gain nothing from deflate, so the zipper stores them as-is. */
export const isIncompressible = (path: string): boolean => INCOMPRESSIBLE.has(extOf(path))

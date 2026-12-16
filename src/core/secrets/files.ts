import { extOf } from '../size/estimate'

/** File-level detection by NAME, before any content is read. */
export interface FileClass { id: string; label: string; redact: 'env' | null }

const SAFE_ENV_SUFFIX = ['.example', '.sample', '.template', '.dist', '.defaults', '.schema']
const KEY_NAMES = new Set(['id_rsa', 'id_dsa', 'id_ecdsa', 'id_ed25519'])
const KEY_EXTS = new Set(['p12', 'pfx', 'jks', 'keystore', 'ppk', 'key'])
const CRED_NAMES = new Set(['.netrc', '.pgpass', '.htpasswd'])

export function classifyFile(path: string): FileClass | null {
  const name = path.slice(path.lastIndexOf('/') + 1).toLowerCase()
  if (name === '.env' || name.startsWith('.env.') || name.endsWith('.env')) {
    if (SAFE_ENV_SUFFIX.some((s) => name.endsWith(s))) return null   // templates carry no real values
    return { id: 'env-file', label: 'Environment file', redact: 'env' }
  }
  if (KEY_NAMES.has(name)) return { id: 'ssh-key-file', label: 'SSH private key file', redact: null }
  if (KEY_EXTS.has(extOf(name))) return { id: 'key-file', label: 'Key or certificate store', redact: null }
  if (CRED_NAMES.has(name)) return { id: 'credentials-file', label: 'Credentials file', redact: null }
  return null
}

const BINARY_EXTS = new Set([
  'png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'heic', 'ico', 'bmp', 'tiff', 'mp3', 'mp4', 'mov', 'webm', 'm4a', 'ogg', 'wav',
  'zip', 'gz', 'tgz', '7z', 'rar', 'bz2', 'xz', 'woff', 'woff2', 'ttf', 'otf', 'eot', 'pdf', 'jar', 'apk', 'aab', 'ipa',
  'exe', 'dll', 'so', 'dylib', 'class', 'o', 'a', 'bin', 'wasm', 'db', 'sqlite', 'sqlite3', 'map', 'lock', 'psd', 'ai',
])

/** Worth reading for secrets? Skips media, binaries, source maps, lock files, minified bundles and classified files. */
export function isScannable(path: string): boolean {
  const name = path.slice(path.lastIndexOf('/') + 1).toLowerCase()
  if (name.endsWith('.min.js') || name.endsWith('.min.css')) return false
  return !BINARY_EXTS.has(extOf(path)) && classifyFile(path) === null
}

/** Media, archives and other binaries. */
export const isBinaryPath = (path: string): boolean => BINARY_EXTS.has(extOf(path))

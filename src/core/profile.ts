import { DEFAULT_IMAGE_SETTINGS, type ImageSettings } from './images/plan'
import type { LimitConfig } from './limits'

/** A saved set of rules and options. Stored in localStorage and exchanged as a .slimzip.json file. */
export interface Profile {
  format: 'slimzip-profile'
  version: 1
  name: string
  /** the project folder name it was saved from (a hint, not a requirement) */
  project: string
  savedAt: number
  limit: LimitConfig
  /** rule group id -> on/off ("junk", "locks", "vue", ...) */
  groups: Record<string, boolean>
  customRules: string[]
  images: ImageSettings
  includeMap: boolean
  splitMode: boolean
  /** paths the person excluded / re-included by hand */
  excludePaths: string[]
  includePaths: string[]
}

export class ProfileError extends Error {}

export type ProfileInput = Omit<Profile, 'format' | 'version' | 'savedAt'>
export const makeProfile = (i: ProfileInput, now = Date.now()): Profile => ({ format: 'slimzip-profile', version: 1, savedAt: now, ...i })
export const serializeProfile = (p: Profile): string => JSON.stringify(p, null, 2)

const clean = (s: unknown, max: number): string =>
  typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, max) : ''
const strings = (a: unknown, maxItems: number, maxLen: number): string[] =>
  Array.isArray(a) ? a.filter((x): x is string => typeof x === 'string').slice(0, maxItems).map((x) => clean(x, maxLen)).filter(Boolean) : []
const oneOf = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(v as T) ? (v as T) : fallback)
const num = (v: unknown, min: number, max: number, fallback: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback

/** Parse and VALIDATE untrusted JSON (a file someone shared). Unknown fields are dropped, values are clamped. */
export function parseProfile(text: string): Profile {
  let raw: any
  try { raw = JSON.parse(text) } catch { throw new ProfileError('That file is not valid JSON.') }
  if (!raw || typeof raw !== 'object' || raw.format !== 'slimzip-profile') throw new ProfileError('That does not look like a SlimZip profile (.slimzip.json).')
  if (raw.version !== 1) throw new ProfileError(`This profile uses version ${String(raw.version)}, which this app does not understand.`)

  const groups: Record<string, boolean> = {}
  if (raw.groups && typeof raw.groups === 'object') {
    for (const [k, v] of Object.entries(raw.groups).slice(0, 60)) if (typeof v === 'boolean' && /^[a-z0-9_-]{1,30}$/.test(k)) groups[k] = v
  }
  const d = DEFAULT_IMAGE_SETTINGS
  const img = raw.images ?? {}
  return {
    format: 'slimzip-profile', version: 1,
    name: clean(raw.name, 80) || 'Imported profile',
    project: clean(raw.project, 120),
    savedAt: num(raw.savedAt, 0, 8.64e15, Date.now()),
    limit: { mode: oneOf(raw.limit?.mode, ['default', 'custom', 'none'] as const, 'default'), customMb: num(raw.limit?.customMb, 0.1, 100_000, 50) },
    groups,
    customRules: strings(raw.customRules, 500, 300),
    images: {
      mode: oneOf(img.mode, ['keep', 'compress', 'downscale', 'placeholder'] as const, d.mode),
      quality: num(img.quality, 0.4, 0.95, d.quality),
      maxDim: num(img.maxDim, 200, 8000, d.maxDim),
      format: oneOf(img.format, ['auto', 'webp', 'jpeg'] as const, d.format),
    },
    includeMap: raw.includeMap !== false,
    splitMode: raw.splitMode === true,
    excludePaths: strings(raw.excludePaths, 5000, 1000),
    includePaths: strings(raw.includePaths, 5000, 1000),
  }
}

/** Minimal Storage interface so tests can use an in-memory fake. */
export interface KeyValueStorage { getItem(k: string): string | null; setItem(k: string, v: string): void }
const PROFILES_KEY = 'slimzip:profiles'

export function loadProfiles(st: KeyValueStorage): Profile[] {
  try {
    const list = JSON.parse(st.getItem(PROFILES_KEY) ?? '[]')
    return Array.isArray(list) ? list.flatMap((p) => { try { return [parseProfile(JSON.stringify(p))] } catch { return [] } }) : []
  } catch { return [] }
}
export function saveProfiles(st: KeyValueStorage, list: Profile[]): void { st.setItem(PROFILES_KEY, JSON.stringify(list.slice(0, 50))) }

/** Replace a profile with the same name, or add it. Newest first. */
export const upsertProfile = (list: Profile[], p: Profile): Profile[] => [p, ...list.filter((x) => x.name !== p.name)]

/**
 * Turn .gitignore text into SlimZip patterns. Comments and blanks are dropped.
 * Negations (!pattern) are not supported; they are counted so the UI can say so.
 */
export function parseGitignore(text: string): { patterns: string[]; unsupported: number } {
  const patterns: string[] = []
  let unsupported = 0
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim()
    if (!t || t.startsWith('#')) continue
    if (t.startsWith('!')) { unsupported++; continue }
    patterns.push(t.replace(/^\\([#!])/, '$1'))
  }
  return { patterns: [...new Set(patterns)].slice(0, 500), unsupported }
}

import type { TreeNode } from '../tree/buildTree'
import { createIndex } from './detect'
import { applyRules } from './matcher'
import { JUNK_PATTERNS, LOCK_PATTERNS, PRESETS, PRIVATE_DATA_PATTERNS } from './presets'

/** One switchable bundle of exclusion rules, already resolved against the project tree. */
export interface RuleGroup {
  id: string
  name: string
  description: string
  kind: 'preset' | 'junk' | 'locks' | 'privacy' | 'custom'
  detected: boolean
  active: boolean
  patterns: string[]
  paths: ReadonlySet<string>   // topmost matching paths in THIS project
  saved: number                // bytes these paths hold
}

/** Detect the project type and resolve every group's rules against the tree. */
export function buildGroups(root: TreeNode, filePaths: readonly string[]): RuleGroup[] {
  const ix = createIndex(filePaths)
  const make = (g: Omit<RuleGroup, 'paths' | 'saved'>): RuleGroup => ({ ...g, ...applyRules(root, g.patterns) })
  return [
    make({ id: 'junk', name: 'Clutter', kind: 'junk', detected: true, active: true, patterns: JUNK_PATTERNS,
      description: 'OS files, logs, editor folders, coverage' }),
    make({ id: 'privacy', name: 'Personal data & database files', kind: 'privacy', detected: true, active: true, patterns: PRIVATE_DATA_PATTERNS,
      description: 'Uploads, SQL files and local database files (review before including)' }),
    make({ id: 'locks', name: 'Lock files', kind: 'locks', detected: true, active: true, patterns: LOCK_PATTERNS,
      description: 'package-lock.json, yarn.lock, composer.lock ...' }),
    ...PRESETS.map((p) => {
      const detected = p.detect(ix)
      return make({ id: p.id, name: p.name, kind: 'preset', detected, active: detected, patterns: p.patterns, description: p.description })
    }),
  ]
}

/** Union of the paths of every active group. */
export function effectiveExcluded(groups: readonly RuleGroup[]): Set<string> {
  const out = new Set<string>()
  for (const g of groups) if (g.active) g.paths.forEach((p) => out.add(p))
  return out
}

/**
 * Switch one group on or off while keeping manual changes: only that group's
 * paths are touched, and a path still claimed by another active group stays excluded.
 */
export function toggleGroup(groups: readonly RuleGroup[], id: string, active: boolean, excluded: ReadonlySet<string>) {
  const next = groups.map((g) => (g.id === id ? { ...g, active } : g))
  const target = next.find((g) => g.id === id)!
  const out = new Set(excluded)
  if (active) target.paths.forEach((p) => out.add(p))
  else {
    const stillClaimed = new Set<string>()
    for (const g of next) if (g.active) g.paths.forEach((p) => stillClaimed.add(p))
    target.paths.forEach((p) => { if (!stillClaimed.has(p)) out.delete(p) })
  }
  return { groups: next, excluded: out }
}

/**
 * Replace the "Custom rules" group (patterns typed by the user or imported from .gitignore / a profile).
 * Paths of the old group are released unless another active group still claims them.
 */
export function updateCustomGroup(groups: readonly RuleGroup[], root: TreeNode, patterns: readonly string[], excluded: ReadonlySet<string>) {
  const old = groups.find((g) => g.id === 'custom')
  const rest = groups.filter((g) => g.id !== 'custom')
  const out = new Set(excluded)
  if (old) {
    const claimed = new Set<string>()
    for (const g of rest) if (g.active) g.paths.forEach((p) => claimed.add(p))
    old.paths.forEach((p) => { if (!claimed.has(p)) out.delete(p) })
  }
  const clean = patterns.map((p) => p.trim()).filter(Boolean)
  if (!clean.length) return { groups: rest, excluded: out }
  const group: RuleGroup = {
    id: 'custom', name: 'Custom rules', kind: 'custom', detected: true, active: true, patterns: clean,
    description: `${clean.length} pattern${clean.length > 1 ? 's' : ''} you added`, ...applyRules(root, clean),
  }
  group.paths.forEach((p) => out.add(p))
  return { groups: [...rest, group], excluded: out }
}

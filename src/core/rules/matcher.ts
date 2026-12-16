import type { TreeNode } from '../tree/buildTree'

/**
 * A small gitignore-style matcher.
 *   "dist/"      any folder named dist, at any depth
 *   "*.log"      any file ending in .log, at any depth
 *   "/dist/"     only the root-level dist folder
 *   "app/build/" contains a slash, so it is anchored to the root
 *   "**" and "?" are supported. Negation (!) is not.
 */
export interface CompiledRule { source: string; dirOnly: boolean; anchored: boolean; re: RegExp }

function globToRegex(g: string): RegExp {
  let out = ''
  for (let i = 0; i < g.length; i++) {
    const c = g[i]
    if (g.startsWith('**/', i)) { out += '(?:.*/)?'; i += 2 }
    else if (g.startsWith('**', i)) { out += '.*'; i += 1 }
    else if (c === '*') out += '[^/]*'
    else if (c === '?') out += '[^/]'
    else out += c.replace(/[.+^${}()|[\]\\]/g, '\\$&')
  }
  return new RegExp(`^${out}$`)
}

export function compileRule(pattern: string): CompiledRule | null {
  let p = pattern.trim()
  if (!p || p.startsWith('#')) return null
  const dirOnly = p.endsWith('/')
  if (dirOnly) p = p.slice(0, -1)
  const anchored = p.startsWith('/') || p.includes('/')
  if (p.startsWith('/')) p = p.slice(1)
  return p ? { source: pattern, dirOnly, anchored, re: globToRegex(p) } : null
}

export const compileRules = (patterns: readonly string[]): CompiledRule[] =>
  patterns.map(compileRule).filter((r): r is CompiledRule => r !== null)

export function matchesAny(rules: readonly CompiledRule[], path: string, name: string, isDir: boolean): boolean {
  return rules.some((r) => (!r.dirOnly || isDir) && r.re.test(r.anchored ? path : name))
}

/**
 * Walk the tree and collect the topmost paths matching the patterns.
 * Matching folders are not descended into. Skipped folders (node_modules...) are ignored.
 */
export function applyRules(root: TreeNode, patterns: readonly string[]): { paths: Set<string>; saved: number } {
  const rules = compileRules(patterns)
  const paths = new Set<string>()
  let saved = 0
  const walk = (n: TreeNode) => {
    for (const c of n.children) {
      if (c.skipped) continue
      if (matchesAny(rules, c.path, c.name, c.isDir)) { paths.add(c.path); saved += c.size }
      else if (c.isDir) walk(c)
    }
  }
  walk(root)
  return { paths, saved }
}

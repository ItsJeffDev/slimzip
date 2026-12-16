import { extOf } from './size/estimate'

const LANG: Record<string, string> = {
  ts: 'ts', tsx: 'tsx', js: 'js', jsx: 'jsx', mjs: 'js', cjs: 'js', vue: 'vue', svelte: 'svelte', py: 'python', rb: 'ruby',
  php: 'php', go: 'go', rs: 'rust', java: 'java', kt: 'kotlin', swift: 'swift', cs: 'csharp', dart: 'dart', sh: 'bash',
  json: 'json', yml: 'yaml', yaml: 'yaml', toml: 'toml', md: 'markdown', html: 'html', css: 'css', scss: 'scss', sql: 'sql', xml: 'xml',
}
export const langOf = (path: string): string => LANG[extOf(path)] ?? ''

/** A code fence longer than any backtick run inside the text, so file contents can never break out of it. */
export function fenceFor(text: string): string {
  let longest = 0
  for (const m of text.matchAll(/`+/g)) longest = Math.max(longest, m[0].length)
  return '`'.repeat(Math.max(3, longest + 1))
}

/** One file as a markdown section with its path as the header. */
export function fileSection(path: string, text: string): string {
  const fence = fenceFor(text)
  return `## \`${path}\`\n\n${fence}${langOf(path)}\n${text.endsWith('\n') ? text : text + '\n'}${fence}\n\n`
}

export interface SingleFileHeader { name: string; files: string[]; omitted: number; tokens: number; mapText?: string }

/** Title, notes, optional PROJECT_MAP and a table of contents, placed before the file sections. */
export function singleFileHeader(h: SingleFileHeader): string {
  const out = [`# ${h.name}: all source in one file`, '']
  out.push(`> Created by SlimZip. ${h.files.length.toLocaleString()} text files, about ${h.tokens.toLocaleString()} tokens (estimate).`)
  if (h.omitted) out.push(`> ${h.omitted.toLocaleString()} files were left out because they are binary, too large or excluded.`)
  out.push('')
  if (h.mapText) out.push('---', '', h.mapText.trimEnd(), '', '---', '')
  out.push('## Files', '', ...h.files.slice(0, 2000).map((f) => `- \`${f}\``))
  if (h.files.length > 2000) out.push(`- ...and ${h.files.length - 2000} more`)
  out.push('', '---', '', '')
  return out.join('\n')
}

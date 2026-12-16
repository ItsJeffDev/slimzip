<script setup lang="ts">
import { computed, ref } from 'vue'
import { parseGitignore } from '../core'
import { useProjectStore } from '../stores/project'
import { useProfilesStore } from '../stores/profiles'

const store = useProjectStore()
const profiles = useProfilesStore()
const name = ref('')
const note = ref('')
const hasGitignore = computed(() => !!store.root?.children.some((c) => !c.isDir && c.name === '.gitignore'))

function apply() {
  const { patterns } = parseGitignore(store.customRulesText)   // same parser: comments and blanks are dropped
  store.setCustomRules(patterns)
  note.value = patterns.length ? `${patterns.length} rule${patterns.length > 1 ? 's' : ''} applied.` : 'Custom rules cleared.'
}
function useText(text: string) {
  const { patterns, unsupported } = parseGitignore(text)
  store.customRulesText = patterns.join('\n')
  store.setCustomRules(patterns)
  note.value = `${patterns.length} rule${patterns.length === 1 ? '' : 's'} imported.` + (unsupported ? ` ${unsupported} negation line${unsupported > 1 ? 's' : ''} (!pattern) not supported and skipped.` : '')
}
async function fromProject() {
  const t = await store.readProjectGitignore()
  note.value = t === null ? 'Could not read .gitignore.' : ''
  if (t !== null) useText(t)
}
async function fromFile(e: Event) {
  const f = (e.target as HTMLInputElement).files?.[0]
  if (f && f.size < 512 * 1024) useText(await f.text()); else if (f) note.value = 'That file is too large for a .gitignore.'
  ;(e.target as HTMLInputElement).value = ''
}
async function importProfile(e: Event) {
  const f = (e.target as HTMLInputElement).files?.[0]
  if (f) await profiles.importFile(f)
  ;(e.target as HTMLInputElement).value = ''
}
function save() { profiles.save(name.value); name.value = '' }
</script>

<template>
  <section class="rounded-lg border border-line bg-surface p-4" aria-labelledby="prof-h">
    <h3 id="prof-h" class="text-sm font-semibold">Custom rules and profiles</h3>

    <label class="mt-3 block text-xs text-muted" for="custom-rules">Your own exclude patterns, one per line</label>
    <textarea id="custom-rules" v-model="store.customRulesText" rows="4" spellcheck="false" placeholder="dist/&#10;*.snap&#10;/legacy/"
              class="mt-1 w-full rounded-md border border-line bg-bg px-2.5 py-2 font-mono text-xs" />
    <div class="mt-2 flex flex-wrap gap-2 text-xs">
      <button type="button" class="rounded-md bg-accent px-3 py-1.5 font-medium text-surface hover:opacity-90" @click="apply">Apply rules</button>
      <button v-if="hasGitignore" type="button" class="rounded-md border border-line px-3 py-1.5 text-muted hover:text-ink" @click="fromProject">Use project .gitignore</button>
      <label class="cursor-pointer rounded-md border border-line px-3 py-1.5 text-muted hover:text-ink">
        Import .gitignore<input type="file" class="sr-only" @change="fromFile" />
      </label>
    </div>
    <p v-if="note" class="mt-2 text-xs text-muted" role="status">{{ note }}</p>

    <div class="mt-4 border-t border-line pt-3">
      <label class="block text-xs text-muted" for="profile-name">Save these settings as a profile</label>
      <div class="mt-1 flex gap-2">
        <input id="profile-name" v-model="name" type="text" maxlength="80" :placeholder="store.root?.name ?? 'Profile name'"
               class="min-w-0 flex-1 rounded-md border border-line bg-bg px-2.5 py-1.5 text-sm" @keydown.enter="save" />
        <button type="button" class="shrink-0 rounded-md border border-line px-3 py-1.5 text-xs hover:border-accent" @click="save">Save</button>
      </div>

      <ul v-if="profiles.list.length" class="mt-3 space-y-1.5">
        <li v-for="p in profiles.list" :key="p.name" class="flex items-center justify-between gap-2 rounded-md border border-line px-2.5 py-1.5">
          <span class="min-w-0 truncate text-sm" :title="p.project ? `Saved from ${p.project}` : p.name">{{ p.name }}</span>
          <span class="flex shrink-0 gap-1 text-xs">
            <button type="button" class="rounded px-2 py-1 text-accent hover:bg-accent/10" @click="profiles.load(p)">Load</button>
            <button type="button" class="rounded px-2 py-1 text-muted hover:text-ink" :aria-label="`Export ${p.name}`" @click="profiles.exportFile(p)">Export</button>
            <button type="button" class="rounded px-2 py-1 text-muted hover:text-bad" :aria-label="`Delete ${p.name}`" @click="profiles.remove(p.name)">Delete</button>
          </span>
        </li>
      </ul>
      <label class="mt-2 inline-block cursor-pointer text-xs text-muted hover:text-ink">
        Import a .slimzip.json file<input type="file" accept=".json,application/json" class="sr-only" @change="importProfile" />
      </label>
      <p v-if="profiles.message" class="mt-2 text-xs" :class="profiles.message.kind === 'error' ? 'text-bad' : 'text-muted'" :role="profiles.message.kind === 'error' ? 'alert' : 'status'">
        {{ profiles.message.text }}
      </p>
      <p class="mt-2 text-xs text-muted">Profiles stay in this browser. A shared profile can never bring back a file that was removed as a secret.</p>
    </div>
  </section>
</template>

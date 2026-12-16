import { ref, shallowRef } from 'vue'
import { defineStore } from 'pinia'
import { loadProfiles, parseProfile, ProfileError, saveProfiles, serializeProfile, upsertProfile, type Profile } from '../core'
import { safeStorage, saveBlob } from '../services/download'
import { useProjectStore } from './project'

/** Saved profiles live in localStorage (this browser only). They can be exported and imported as .slimzip.json. */
export const useProfilesStore = defineStore('profiles', () => {
  const list = shallowRef<Profile[]>(safeStorage() ? loadProfiles(safeStorage()!) : [])
  const message = ref<{ kind: 'ok' | 'error'; text: string } | null>(null)

  const say = (kind: 'ok' | 'error', text: string) => (message.value = { kind, text })
  const persist = (next: Profile[]) => {
    list.value = next
    try { const st = safeStorage(); if (st) saveProfiles(st, next) } catch { say('error', 'Could not save: browser storage is full or blocked.') }
  }

  function save(name: string) {
    const project = useProjectStore()
    const n = name.trim() || project.root?.name || 'My profile'
    persist(upsertProfile(list.value, project.snapshotProfile(n.slice(0, 80))))
    say('ok', `Saved "${n}".`)
  }
  function load(p: Profile) { useProjectStore().applyProfile(p); say('ok', `Applied "${p.name}".`) }
  function remove(name: string) { persist(list.value.filter((p) => p.name !== name)) }
  function exportFile(p: Profile) { saveBlob(new Blob([serializeProfile(p)], { type: 'application/json' }), `${p.name.replace(/[^\w.-]+/g, '-')}.slimzip.json`) }

  async function importFile(file: File) {
    if (file.size > 2 * 1024 * 1024) return say('error', 'That file is too large to be a profile.')
    try {
      const p = parseProfile(await file.text())
      persist(upsertProfile(list.value, p))
      say('ok', `Imported "${p.name}". Click Load to apply it.`)
    } catch (e) { say('error', e instanceof ProfileError ? e.message : 'Could not read that file.') }
  }

  return { list, message, save, load, remove, exportFile, importFile }
})

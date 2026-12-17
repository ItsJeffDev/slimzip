<script setup lang="ts">
import { computed } from 'vue'
import { formatBytes } from '../core'
import { useProjectStore } from '../stores/project'

const store = useProjectStore()
const a = computed(() => store.autoFit)
const canRun = computed(() => store.limitSize !== null && store.meter.state !== 'fits')

// Group the removed files by reason for a readable summary.
const groups = computed(() => {
  const by = new Map<string, { reason: string; files: { path: string; est: number }[]; est: number }>()
  for (const r of a.value?.removed ?? []) {
    const g = by.get(r.reason) ?? by.set(r.reason, { reason: r.reason, files: [], est: 0 }).get(r.reason)!
    g.files.push({ path: r.path, est: r.est }); g.est += r.est
  }
  return [...by.values()].sort((x, y) => y.est - x.est)
})
const total = computed(() => (a.value?.removed ?? []).reduce((s, r) => s + r.est, 0))
</script>

<template>
  <section v-if="store.limitSize !== null" class="rounded-lg border border-line bg-surface p-4" aria-labelledby="fit-h">
    <h3 id="fit-h" class="text-sm font-semibold">Auto-fit</h3>
    <p class="mt-1 text-xs text-muted">
      Removes the biggest low-value files first (media, binaries, images, data, tests, docs) until it fits. Source code and config are never touched.
    </p>

    <div class="mt-3 flex flex-wrap gap-2">
      <button type="button" class="rounded-md bg-accent px-3 py-1.5 text-xs font-medium text-surface hover:opacity-90 disabled:opacity-50"
              :disabled="!canRun" :title="canRun ? '' : 'Already fits'" @click="store.runAutoFit()">Auto-fit to limit</button>
      <button v-if="a" type="button" class="rounded-md border border-line px-3 py-1.5 text-xs text-muted hover:text-ink" @click="store.undoAutoFit()">Undo</button>
    </div>

    <template v-if="a">
      <p class="mt-3 text-xs" role="status">
        Removed <strong>{{ a.removed.length }}</strong> file{{ a.removed.length === 1 ? '' : 's' }}, about {{ formatBytes(total) }} in the zip.
      </p>
      <p v-if="!a.fits" class="mt-1 text-xs text-warn" role="alert">
        It still does not fit: only source and config are left. Try compressing images, or turn on "Split into parts".
      </p>
      <ul class="mt-2 space-y-1">
        <li v-for="g in groups" :key="g.reason">
          <details>
            <summary class="flex cursor-pointer justify-between gap-2 text-xs">
              <span>{{ g.reason }} <span class="text-muted">({{ g.files.length }})</span></span>
              <span class="font-mono tabular-nums text-muted">−{{ formatBytes(g.est) }}</span>
            </summary>
            <ul class="mt-1 space-y-0.5 pl-2 font-mono text-xs text-muted">
              <li v-for="f in g.files.slice(0, 40)" :key="f.path" class="flex justify-between gap-2">
                <span class="min-w-0 truncate" :title="f.path">{{ f.path }}</span><span class="shrink-0 tabular-nums">{{ formatBytes(f.est) }}</span>
              </li>
              <li v-if="g.files.length > 40">and {{ g.files.length - 40 }} more</li>
            </ul>
          </details>
        </li>
      </ul>
    </template>
  </section>
</template>

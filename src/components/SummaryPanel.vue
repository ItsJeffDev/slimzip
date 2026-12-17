<script setup lang="ts">
import { computed } from 'vue'
import { formatBytes } from '../core'
import { useProjectStore } from '../stores/project'

const store = useProjectStore()
const skippedTotal = computed(() => store.skippedDirs.reduce((s, n) => s + n.size, 0))
</script>

<template>
  <section v-if="store.root && store.totals" class="rounded-lg border border-line bg-surface p-4" aria-label="Project summary">
    <div class="flex items-start justify-between gap-3">
      <div class="min-w-0">
        <h2 class="truncate text-base font-semibold" :title="store.root.name">{{ store.root.name }}</h2>
        <p class="text-xs text-muted">{{ store.root.fileCount.toLocaleString() }} files found</p>
      </div>
      <button type="button" class="shrink-0 rounded-md border border-line px-2.5 py-1 text-xs text-muted hover:text-ink" @click="store.reset()">
        New folder
      </button>
    </div>

    <dl class="mt-4 grid grid-cols-2 gap-3">
      <div>
        <dt class="text-xs text-muted">Goes into the zip</dt>
        <dd class="font-mono text-xl font-semibold tabular-nums">{{ formatBytes(store.totals.size) }}</dd>
        <dd class="text-xs text-muted">{{ store.totals.files.toLocaleString() }} files</dd>
      </div>
      <div>
        <dt class="text-xs text-muted">On disk</dt>
        <dd class="font-mono text-xl font-semibold tabular-nums">{{ store.root.approx ? '≥ ' : '' }}{{ formatBytes(store.root.size) }}</dd>
        <dd class="text-xs text-muted">before slimming</dd>
      </div>
    </dl>

    <div v-if="store.skippedDirs.length" class="mt-4 border-t border-line pt-3">
      <h3 class="text-xs font-medium">Skipped without opening ({{ formatBytes(skippedTotal) }})</h3>
      <ul class="mt-2 space-y-1">
        <li v-for="d in store.skippedDirs.slice(0, 6)" :key="d.path" class="flex justify-between gap-2 font-mono text-xs">
          <span class="min-w-0 truncate text-muted" :title="d.path">{{ d.path }}</span>
          <span class="shrink-0 tabular-nums">{{ d.approx ? '≥ ' : '' }}{{ formatBytes(d.size) }}</span>
        </li>
      </ul>
    </div>

    <div v-if="store.warnings.length" class="mt-4 rounded-md border border-warn/40 bg-warn/10 p-2.5 text-xs text-warn" role="alert">
      {{ store.warnings.length }} item{{ store.warnings.length > 1 ? 's' : '' }} could not be read and will be left out.
      <span class="mt-1 block truncate opacity-80" :title="store.warnings[0]">{{ store.warnings[0] }}</span>
    </div>
  </section>
</template>

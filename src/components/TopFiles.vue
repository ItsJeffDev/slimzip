<script setup lang="ts">
import { formatBytes } from '../core'
import { useProjectStore } from '../stores/project'
const store = useProjectStore()
</script>

<template>
  <section v-if="store.biggest.length" class="rounded-lg border border-line bg-surface p-4" aria-labelledby="top-files">
    <h3 id="top-files" class="text-sm font-semibold">10 biggest files</h3>
    <ol class="mt-3 space-y-1.5">
      <li v-for="f in store.biggest" :key="f.path" class="flex justify-between gap-3 font-mono text-xs">
        <span class="min-w-0 truncate text-muted" :title="f.path">{{ f.path }}</span>
        <span class="shrink-0 tabular-nums">{{ formatBytes(f.size) }}</span>
      </li>
    </ol>
  </section>
</template>

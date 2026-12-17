<script setup lang="ts">
import { formatBytes } from '../core'
import { useProjectStore } from '../stores/project'
const store = useProjectStore()
// Ghost rows that look like the file tree that is about to appear; a beam sweeps over them while the folder is read.
const rows = [[0, 38, 12], [0, 52, 10], [1, 30, 14], [1, 44, 9], [1, 36, 11], [0, 48, 13], [1, 28, 10], [0, 40, 12]]
</script>

<template>
  <div class="mx-auto w-full max-w-3xl overflow-hidden rounded-xl border border-line bg-surface" role="status" aria-live="polite">
    <div class="flex flex-wrap items-end justify-between gap-3 border-b border-line p-4 sm:p-5">
      <div>
        <p class="text-sm text-muted">Please wait — estimated time: 0.1s - 5s</p>
        <p class="font-mono text-3xl font-semibold tabular-nums sm:text-4xl">{{ store.progress.files.toLocaleString() }}<span class="ml-2 text-base font-normal text-muted">files</span></p>
      </div>
      <p class="font-mono text-sm tabular-nums text-muted">{{ formatBytes(store.progress.bytes) }} found</p>
    </div>

    <div class="relative p-4 sm:p-5">
      <div class="space-y-2.5" aria-hidden="true">
        <div v-for="(r, i) in rows" :key="i" class="flex items-center gap-3" :style="{ paddingLeft: r[0] * 22 + 'px' }">
          <div class="skeleton h-4 w-4 shrink-0" :style="{ animationDelay: i * 90 + 'ms' }" />
          <div class="skeleton h-4" :style="{ width: r[1] + '%', animationDelay: i * 90 + 'ms' }" />
          <div class="skeleton ml-auto h-4" :style="{ width: r[2] + '%', animationDelay: i * 90 + 'ms' }" />
        </div>
      </div>
      <div class="beam" aria-hidden="true" />
    </div>

    <p class="truncate border-t border-line px-5 py-3 font-mono text-xs text-muted">{{ store.progress.current || 'Skipping node_modules and .git without opening them…' }}</p>
  </div>
</template>

<style scoped>
.beam {
  position: absolute; left: 0; right: 0; top: 0; height: 64px; pointer-events: none;
  background: linear-gradient(180deg, transparent, rgb(var(--accent) / 0.18) 70%, rgb(var(--accent) / 0.55) 100%);
  border-bottom: 2px solid rgb(var(--accent)); animation: sweep 2.2s cubic-bezier(0.4, 0, 0.2, 1) infinite;
}
@keyframes sweep { 0% { transform: translateY(-64px); opacity: 0 } 15% { opacity: 1 } 85% { opacity: 1 } 100% { transform: translateY(260px); opacity: 0 } }
</style>

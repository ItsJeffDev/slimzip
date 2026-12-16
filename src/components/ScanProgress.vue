<script setup lang="ts">
import { formatBytes } from '../core'
import { useProjectStore } from '../stores/project'
const store = useProjectStore()
</script>

<template>
  <div class="rounded-xl border border-line bg-surface p-10 text-center" role="status" aria-live="polite">
    <div class="mx-auto h-1.5 w-48 overflow-hidden rounded-full bg-line" aria-hidden="true">
      <div class="h-full w-1/3 animate-[slide_1.1s_ease-in-out_infinite] rounded-full bg-accent" />
    </div>
    <p class="mt-5 text-lg font-medium">Scanning…</p>
    <p class="mt-1 font-mono text-sm tabular-nums text-muted">
      {{ store.progress.files.toLocaleString() }} files · {{ formatBytes(store.progress.bytes) }}
    </p>
    <p class="mx-auto mt-2 max-w-md truncate font-mono text-xs text-muted">{{ store.progress.current || ' ' }}</p>
  </div>
</template>

<style scoped>
@keyframes slide { 0% { transform: translateX(-100%) } 100% { transform: translateX(300%) } }
</style>

<script setup lang="ts">
import { computed } from 'vue'
import { formatBytes } from '../core'
import { useProjectStore } from '../stores/project'

const store = useProjectStore()
const p = computed(() => store.zipProgress)
const pct = computed(() => (p.value.total ? Math.round((p.value.done / p.value.total) * 100) : 0))
</script>

<template>
  <div class="mx-auto w-full max-w-xl rounded-xl border border-line bg-surface p-8 text-center" role="status" aria-live="polite">
    <p class="text-lg font-medium">{{ store.zipStage || 'Working…' }}</p>
    <div class="mt-5 h-2 overflow-hidden rounded-full bg-line" role="progressbar" :aria-valuenow="pct" aria-valuemin="0" aria-valuemax="100">
      <div class="h-full rounded-full bg-accent transition-[width] duration-150" :style="{ width: pct + '%' }" />
    </div>
    <p v-if="p.total" class="mt-3 font-mono text-sm tabular-nums text-muted">
      {{ p.done.toLocaleString() }} of {{ p.total.toLocaleString() }} files<template v-if="p.bytes"> · {{ formatBytes(p.bytes) }} read</template>
    </p>
    <p class="mx-auto mt-1 max-w-md truncate font-mono text-xs text-muted">{{ p.current || ' ' }}</p>
    <button type="button" class="mt-6 rounded-md border border-line px-4 py-2 text-sm text-muted hover:text-ink" @click="store.cancelZip()">Cancel</button>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { formatBytes } from '../core'
import { useProjectStore } from '../stores/project'
import SqueezeAnimation from './SqueezeAnimation.vue'

const store = useProjectStore()
const p = computed(() => store.zipProgress)
const pct = computed(() => (p.value.total ? Math.round((p.value.done / p.value.total) * 100) : undefined))
</script>

<template>
  <div class="mx-auto w-full max-w-xl rounded-xl border border-line bg-surface p-4 text-center sm:p-8" role="status" aria-live="polite">
    <SqueezeAnimation :progress="pct" />
    <p class="mt-4 text-lg font-medium">{{ store.zipStage || 'Working…' }}</p>
    <p v-if="p.total" class="mt-1 font-mono text-sm tabular-nums text-muted">
      {{ pct }}% · {{ p.done.toLocaleString() }} of {{ p.total.toLocaleString() }} files<template v-if="p.bytes"> · {{ formatBytes(p.bytes) }} read</template>
    </p>
    <p class="mx-auto mt-1 max-w-md truncate font-mono text-xs text-muted">{{ p.current || ' ' }}</p>
    <button type="button" class="mt-6 rounded-md border border-line px-4 py-2 text-sm text-muted hover:text-ink" @click="store.cancelZip()">Cancel</button>
  </div>
</template>

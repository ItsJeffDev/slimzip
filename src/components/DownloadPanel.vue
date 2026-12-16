<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { formatBytes, formatPercent, meterState } from '../core'
import { useProjectStore } from '../stores/project'

const store = useProjectStore()
const r = computed(() => store.zipResult!)
const btn = ref<HTMLButtonElement | null>(null)

// Judged on the REAL zip size, not the estimate.
const meter = computed(() => meterState(r.value.size, store.limitSize))
const tone = computed(() => ({ none: 'text-ink', fits: 'text-ok', close: 'text-warn', over: 'text-bad' })[meter.value.state])
const bar = computed(() => ({ none: 'bg-accent', fits: 'bg-ok', close: 'bg-warn', over: 'bg-bad' })[meter.value.state])
const message = computed(() => {
  const lim = store.limitSize
  if (lim === null) return 'Ready to upload.'
  if (meter.value.state === 'over') return `Still ${formatBytes(-meter.value.remaining)} over the limit. Go back and exclude more.`
  if (meter.value.state === 'close') return `Fits, but close: ${formatBytes(meter.value.remaining)} to spare.`
  return `Fits, with ${formatBytes(meter.value.remaining)} to spare.`
})
const saved = computed(() => formatPercent(Math.max(0, r.value.originalSize - r.value.size), r.value.originalSize))
const approx = computed(() => (r.value.originalApprox ? '≥ ' : ''))

onMounted(() => btn.value?.focus())

function download() {
  const url = URL.createObjectURL(r.value.blob)
  const a = document.createElement('a')
  a.href = url; a.download = r.value.name
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
</script>

<template>
  <section class="mx-auto w-full max-w-2xl rounded-xl border border-line bg-surface p-6 sm:p-8" aria-labelledby="done-h">
    <h2 id="done-h" class="text-sm text-muted">Your zip is ready</h2>
    <p class="mt-1 font-mono text-5xl font-semibold tabular-nums" :class="tone">
      {{ formatBytes(r.size) }}
      <span v-if="store.limitSize" class="text-lg font-normal text-muted">of {{ formatBytes(store.limitSize, 0) }}</span>
    </p>
    <div v-if="store.limitSize" class="mt-4 h-3 overflow-hidden rounded-full bg-line" role="meter" :aria-valuemin="0"
         :aria-valuemax="store.limitSize" :aria-valuenow="r.size" :aria-valuetext="message">
      <div class="h-full rounded-full" :class="bar" :style="{ width: Math.min(100, meter.ratio * 100) + '%' }" />
    </div>
    <p class="mt-2 text-sm font-medium" :class="tone" aria-live="polite">{{ message }}</p>

    <dl class="mt-6 grid grid-cols-2 gap-x-6 gap-y-4 border-t border-line pt-5 sm:grid-cols-4">
      <div><dt class="text-xs text-muted">Original</dt><dd class="font-mono tabular-nums">{{ approx }}{{ formatBytes(r.originalSize) }}</dd></div>
      <div><dt class="text-xs text-muted">Saved</dt><dd class="font-mono tabular-nums">{{ saved }}</dd></div>
      <div><dt class="text-xs text-muted">Files in zip</dt><dd class="font-mono tabular-nums">{{ r.added.toLocaleString() }}</dd></div>
      <div><dt class="text-xs text-muted">Files left out</dt><dd class="font-mono tabular-nums">{{ approx }}{{ r.filesRemoved.toLocaleString() }}</dd></div>
    </dl>

    <ul class="mt-4 space-y-1 text-sm text-muted">
      <li v-if="r.map">Includes <span class="font-mono text-ink">{{ r.map }}</span> describing the structure and what was left out.</li>
      <li v-if="r.redacted">Secret values were redacted in {{ r.redacted }} file{{ r.redacted > 1 ? 's' : '' }}.</li>
      <li v-if="r.removedSecrets">{{ r.removedSecrets }} file{{ r.removedSecrets > 1 ? 's' : '' }} left out because they looked like secrets.</li>
    </ul>

    <div v-if="r.failed.length" class="mt-5 rounded-md border border-warn/40 bg-warn/10 p-3 text-sm text-warn" role="alert">
      {{ r.failed.length }} file{{ r.failed.length > 1 ? 's' : '' }} could not be read and
      {{ r.failed.length > 1 ? 'are' : 'is' }} not complete in the zip.
      <ul class="mt-1 space-y-0.5 font-mono text-xs opacity-90">
        <li v-for="f in r.failed.slice(0, 5)" :key="f.path" class="truncate" :title="f.reason">{{ f.path }}</li>
        <li v-if="r.failed.length > 5">and {{ r.failed.length - 5 }} more</li>
      </ul>
    </div>

    <div class="mt-7 flex flex-wrap items-center gap-3">
      <button ref="btn" type="button" class="rounded-md bg-accent px-6 py-2.5 text-sm font-medium text-surface hover:opacity-90" @click="download">
        Download {{ r.name }}
      </button>
      <button type="button" class="rounded-md border border-line px-4 py-2.5 text-sm text-muted hover:text-ink" @click="store.backToReview()">
        Back to review
      </button>
    </div>
    <p class="mt-4 text-xs text-muted">Built in {{ (r.ms / 1000).toFixed(1) }} s on your device. Your original files were only read, never changed.</p>
  </section>
</template>

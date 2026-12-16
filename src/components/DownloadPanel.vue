<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { formatBytes, formatPercent, meterState } from '../core'
import { useProjectStore, type ZipResult } from '../stores/project'

const store = useProjectStore()
const results = computed(() => store.zipResults)
const multi = computed(() => results.value.length > 1)
const first = computed(() => results.value[0])
const btn = ref<HTMLButtonElement | null>(null)

const totalSize = computed(() => results.value.reduce((s, r) => s + r.size, 0))
const totalFiles = computed(() => results.value.reduce((s, r) => s + r.added, 0))
const failed = computed(() => results.value.flatMap((r) => r.failed))
const imagesChanged = computed(() => results.value.reduce((s, r) => s + r.images, 0))
const imageSaved = computed(() => results.value.reduce((s, r) => s + r.imageBytesSaved, 0))
const saved = computed(() => formatPercent(Math.max(0, first.value.originalSize - totalSize.value), first.value.originalSize))
const approx = computed(() => (first.value.originalApprox ? '≥ ' : ''))

// A single zip is judged against the limit; each part of a split is judged on its own.
const stateOf = (r: ZipResult) => meterState(r.size, store.limitSize)
const tone = (r: ZipResult) => ({ none: 'text-ink', fits: 'text-ok', close: 'text-warn', over: 'text-bad' })[stateOf(r).state]
const bar = (r: ZipResult) => ({ none: 'bg-accent', fits: 'bg-ok', close: 'bg-warn', over: 'bg-bad' })[stateOf(r).state]
const message = (r: ZipResult) => {
  const m = stateOf(r)
  if (store.limitSize === null) return 'Ready to upload.'
  if (m.state === 'over') return `Still ${formatBytes(-m.remaining)} over the limit. Go back and exclude more${multi.value ? '' : ' or split into parts'}.`
  if (m.state === 'close') return `Fits, but close: ${formatBytes(m.remaining)} to spare.`
  return `Fits, with ${formatBytes(m.remaining)} to spare.`
}
const anyOver = computed(() => results.value.some((r) => stateOf(r).state === 'over'))

onMounted(() => btn.value?.focus())

function download(r: ZipResult) {
  const url = URL.createObjectURL(r.blob)
  const a = document.createElement('a')
  a.href = url; a.download = r.name
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
// Browsers may ask permission for several downloads; a short gap keeps them from being dropped.
async function downloadAll() { for (const r of results.value) { download(r); await new Promise((res) => setTimeout(res, 450)) } }
</script>

<template>
  <section v-if="first" class="mx-auto w-full max-w-2xl rounded-xl border border-line bg-surface p-6 sm:p-8" aria-labelledby="done-h">
    <h2 id="done-h" class="text-sm text-muted">{{ multi ? `Your ${results.length} zips are ready` : 'Your zip is ready' }}</h2>

    <template v-if="!multi">
      <p class="mt-1 font-mono text-5xl font-semibold tabular-nums" :class="tone(first)">
        {{ formatBytes(first.size) }}
        <span v-if="store.limitSize" class="text-lg font-normal text-muted">of {{ formatBytes(store.limitSize, 0) }}</span>
      </p>
      <div v-if="store.limitSize" class="mt-4 h-3 overflow-hidden rounded-full bg-line" role="meter" :aria-valuemin="0"
           :aria-valuemax="store.limitSize" :aria-valuenow="first.size" :aria-valuetext="message(first)">
        <div class="h-full rounded-full" :class="bar(first)" :style="{ width: Math.min(100, stateOf(first).ratio * 100) + '%' }" />
      </div>
      <p class="mt-2 text-sm font-medium" :class="tone(first)" aria-live="polite">{{ message(first) }}</p>
    </template>

    <template v-else>
      <p class="mt-1 font-mono text-4xl font-semibold tabular-nums" :class="anyOver ? 'text-bad' : 'text-ok'">
        {{ formatBytes(totalSize) }}
        <span class="text-lg font-normal text-muted">in {{ results.length }} parts, each under {{ store.limitSize ? formatBytes(store.limitSize, 0) : 'the limit' }}</span>
      </p>
      <ul class="mt-4 space-y-2">
        <li v-for="r in results" :key="r.name" class="rounded-md border border-line p-3">
          <div class="flex items-center justify-between gap-3">
            <div class="min-w-0">
              <p class="truncate text-sm font-medium">{{ r.part?.label }}</p>
              <p class="text-xs text-muted">{{ r.added.toLocaleString() }} files · <span :class="tone(r)" class="font-mono tabular-nums">{{ formatBytes(r.size) }}</span></p>
            </div>
            <button type="button" class="shrink-0 rounded-md border border-line px-3 py-1.5 text-xs hover:border-accent" @click="download(r)">Download</button>
          </div>
          <div v-if="store.limitSize" class="mt-2 h-1.5 overflow-hidden rounded-full bg-line" aria-hidden="true">
            <div class="h-full rounded-full" :class="bar(r)" :style="{ width: Math.min(100, stateOf(r).ratio * 100) + '%' }" />
          </div>
          <p v-if="stateOf(r).state === 'over'" class="mt-1 text-xs text-bad" role="alert">{{ message(r) }}</p>
        </li>
      </ul>
      <p class="mt-3 text-xs text-muted">Every part has its own PROJECT_MAP.md that explains how the parts fit together.</p>
    </template>

    <dl class="mt-6 grid grid-cols-2 gap-x-6 gap-y-4 border-t border-line pt-5 sm:grid-cols-4">
      <div><dt class="text-xs text-muted">Original</dt><dd class="font-mono tabular-nums">{{ approx }}{{ formatBytes(first.originalSize) }}</dd></div>
      <div><dt class="text-xs text-muted">Saved</dt><dd class="font-mono tabular-nums">{{ saved }}</dd></div>
      <div><dt class="text-xs text-muted">Files in zip</dt><dd class="font-mono tabular-nums">{{ totalFiles.toLocaleString() }}</dd></div>
      <div><dt class="text-xs text-muted">Files left out</dt><dd class="font-mono tabular-nums">{{ approx }}{{ first.filesRemoved.toLocaleString() }}</dd></div>
    </dl>

    <ul class="mt-4 space-y-1 text-sm text-muted">
      <li v-if="first.map">Includes <span class="font-mono text-ink">{{ first.map }}</span> describing the structure and what was left out.</li>
      <li v-if="imagesChanged">{{ imagesChanged }} image{{ imagesChanged > 1 ? 's' : '' }} optimized, saving {{ formatBytes(imageSaved) }}. Changes are listed in the map.</li>
      <li v-if="first.redacted">Secret values were redacted in {{ first.redacted }} file{{ first.redacted > 1 ? 's' : '' }}.</li>
      <li v-if="first.removedSecrets">{{ first.removedSecrets }} file{{ first.removedSecrets > 1 ? 's' : '' }} left out because they looked like secrets.</li>
    </ul>

    <div v-if="failed.length" class="mt-5 rounded-md border border-warn/40 bg-warn/10 p-3 text-sm text-warn" role="alert">
      {{ failed.length }} file{{ failed.length > 1 ? 's' : '' }} could not be read and
      {{ failed.length > 1 ? 'are' : 'is' }} not complete in the zip.
      <ul class="mt-1 space-y-0.5 font-mono text-xs opacity-90">
        <li v-for="f in failed.slice(0, 5)" :key="f.path" class="truncate" :title="f.reason">{{ f.path }}</li>
        <li v-if="failed.length > 5">and {{ failed.length - 5 }} more</li>
      </ul>
    </div>

    <div class="mt-7 flex flex-wrap items-center gap-3">
      <button ref="btn" type="button" class="rounded-md bg-accent px-6 py-2.5 text-sm font-medium text-surface hover:opacity-90"
              @click="multi ? downloadAll() : download(first)">
        {{ multi ? `Download all ${results.length} parts` : `Download ${first.name}` }}
      </button>
      <button type="button" class="rounded-md border border-line px-4 py-2.5 text-sm text-muted hover:text-ink" @click="store.backToReview()">Back to review</button>
    </div>
    <p class="mt-4 text-xs text-muted">Built in {{ (results.reduce((s, r) => s + r.ms, 0) / 1000).toFixed(1) }} s on your device. Your original files were only read, never changed.</p>
  </section>
</template>

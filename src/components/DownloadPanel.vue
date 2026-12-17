  <script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { formatBytes, formatPercent, meterState, summaryText } from '../core'
import { useProjectStore, type ZipResult } from '../stores/project'
import { useSound } from '../composables/useSound'
import { renderSummaryCard } from '../services/summaryCard'
import { saveBlob } from '../services/download'

const store = useProjectStore()
const sound = useSound()
const results = computed(() => store.zipResults)
const multi = computed(() => results.value.length > 1)
const first = computed(() => results.value[0])
const report = computed(() => store.zipReport)
const heading = ref<HTMLHeadingElement | null>(null)
const shareName = ref(false)
const shareNote = ref('')

const totalSize = computed(() => results.value.reduce((s, r) => s + r.size, 0))
const totalFiles = computed(() => results.value.reduce((s, r) => s + r.added, 0))
const failed = computed(() => results.value.flatMap((r) => r.failed))
const imagesChanged = computed(() => results.value.reduce((s, r) => s + r.images, 0))
const imageSaved = computed(() => results.value.reduce((s, r) => s + r.imageBytesSaved, 0))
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
const success = computed(() => !anyOver.value)

// where the space went: one colour per category, shown as a stacked bar
const palette = ['bg-accent', 'bg-ok', 'bg-warn', 'bg-bad', 'bg-muted', 'bg-line']
const segments = computed(() => {
  const r = report.value
  const total = r ? r.parts.reduce((s, p) => s + p.bytes, 0) : 0
  return r ? r.parts.map((p, i) => ({ ...p, pct: total ? (p.bytes / total) * 100 : 0, cls: palette[i % palette.length] })) : []
})
const finalFrac = computed(() => (report.value && report.value.originalSize ? Math.max(0.02, report.value.finalSize / report.value.originalSize) : 1))

const history = computed(() => [...store.zipHistory.map((h) => h.size), totalSize.value])
const maxHist = computed(() => Math.max(...history.value, 1))
const cmp = computed(() => store.zipCompare)
const cmpText = computed(() => {
  const c = cmp.value
  if (!c) return ''
  const when = new Date(c.t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  const pct = Math.abs(Math.round(c.pct))
  return `Last time (${when}): ${formatBytes(c.prevSize)}. Now ${formatBytes(totalSize.value)}, ${c.delta < 0 ? `${pct}% smaller` : c.delta > 0 ? `${pct}% bigger` : 'the same'}.`
})

// celebration: confetti pieces with random-but-fixed trajectories (skipped by reduced-motion CSS)
const confetti = Array.from({ length: 14 }, (_, i) => {
  const a = (i / 14) * Math.PI * 2
  return { x: Math.cos(a) * (70 + (i % 3) * 22), y: Math.sin(a) * (60 + (i % 4) * 14) - 20, r: (i * 47) % 360, d: (i % 5) * 40, c: ['bg-accent', 'bg-ok', 'bg-warn'][i % 3] }
})

onMounted(() => { heading.value?.focus({ preventScroll: true }); if (success.value) sound.playDone() })

const download = (r: ZipResult) => saveBlob(r.blob, r.name)
// Browsers may ask permission for several downloads; a short gap keeps them from being dropped.
async function downloadAll() { for (const r of results.value) { download(r); await new Promise((res) => setTimeout(res, 450)) } }

async function saveCard() {
  if (!report.value) return
  try { saveBlob(await renderSummaryCard(report.value, { name: shareName.value ? first.value.name.replace(/-slim$/, '') : undefined }), 'slimzip-summary.png'); shareNote.value = 'Card saved.' }
  catch { shareNote.value = 'Could not draw the card in this browser.' }
}
async function copySummary() {
  if (!report.value) return
  try { await navigator.clipboard.writeText(summaryText(report.value, shareName.value ? store.root?.name : undefined)); shareNote.value = 'Summary copied.' }
  catch { shareNote.value = 'Copy was blocked by the browser.' }
}
</script>

<template>
  <section v-if="first" class="mx-auto w-full max-w-2xl rounded-xl border border-line bg-surface p-4 sm:p-8" aria-labelledby="done-h">
    <div class="flex items-center gap-4">
      <div class="relative grid h-12 w-12 shrink-0 place-items-center sm:h-14 sm:w-14">
        <span v-for="(c, i) in confetti" v-show="success" :key="i" class="absolute left-1/2 top-1/2 h-2 w-1 rounded-sm opacity-0" :class="c.c"
              :style="{ '--x': c.x + 'px', '--y': c.y + 'px', '--r': c.r + 'deg', animation: `confetti 0.9s ${c.d}ms ease-out forwards` }" aria-hidden="true" />
        <svg viewBox="0 0 56 56" class="h-12 w-12 sm:h-14 sm:w-14" style="animation: pop 0.45s ease-out both" aria-hidden="true">
          <circle cx="28" cy="28" r="26" :class="success ? 'fill-ok/15 stroke-ok' : 'fill-warn/15 stroke-warn'" stroke-width="2" />
          <path v-if="success" d="m17 29 8 8 14-17" fill="none" class="stroke-ok" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"
                style="stroke-dasharray: 40; stroke-dashoffset: 40; animation: draw 0.5s 0.25s ease-out forwards" />
          <path v-else d="M28 16v15m0 7v.5" fill="none" class="stroke-warn" stroke-width="3.5" stroke-linecap="round" />
        </svg>
      </div>
      <div>
        <h2 id="done-h" ref="heading" tabindex="-1" class="text-sm text-muted">{{ multi ? `Your ${results.length} zips are ready` : 'Your zip is ready' }}</h2>
        <p v-if="!multi" class="font-mono text-3xl font-semibold tabular-nums sm:text-5xl" :class="tone(first)">
          {{ formatBytes(first.size) }}<span v-if="store.limitSize" class="ml-2 text-lg font-normal text-muted">of {{ formatBytes(store.limitSize, 0) }}</span>
        </p>
        <p v-else class="font-mono text-3xl font-semibold tabular-nums" :class="anyOver ? 'text-bad' : 'text-ok'">
          {{ formatBytes(totalSize) }}<span class="ml-2 text-base font-normal text-muted">in {{ results.length }} parts</span>
        </p>
      </div>
    </div>

    <template v-if="!multi">
      <div v-if="store.limitSize" class="mt-4 h-3 overflow-hidden rounded-full bg-line" role="meter" :aria-valuemin="0"
           :aria-valuemax="store.limitSize" :aria-valuenow="first.size" :aria-valuetext="message(first)">
        <div class="h-full rounded-full" :class="bar(first)" :style="{ width: Math.min(100, stateOf(first).ratio * 100) + '%' }" />
      </div>
      <p class="mt-2 text-sm font-medium" :class="tone(first)" aria-live="polite">{{ message(first) }}</p>
    </template>
    <ul v-else class="mt-4 space-y-2">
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

    <!-- before / after report -->
    <div v-if="report" class="mt-6 rounded-lg border border-line bg-bg/50 p-4">
      <div class="flex items-baseline justify-between gap-3">
        <h3 class="text-sm font-semibold">Before and after</h3>
        <p class="font-mono text-2xl font-semibold tabular-nums text-accent">−{{ report.savedPct.toFixed(2) }}%</p>
      </div>
      <div class="mt-3 space-y-2 text-xs">
        <div>
          <div class="flex justify-between text-muted"><span>Original</span><span class="font-mono tabular-nums text-ink">{{ approx }}{{ formatBytes(report.originalSize) }}</span></div>
          <div class="mt-1 h-2.5 rounded-full bg-muted/40" />
        </div>
        <div>
          <div class="flex justify-between text-muted"><span>Final</span><span class="font-mono tabular-nums text-ink">{{ formatBytes(report.finalSize) }}</span></div>
          <div class="mt-1 h-2.5 overflow-hidden rounded-full bg-line"><div class="h-full rounded-full bg-accent transition-[width] duration-700" :style="{ width: finalFrac * 100 + '%' }" /></div>
        </div>
      </div>

      <template v-if="segments.length">
        <p class="mt-4 text-xs text-muted">Where the space went</p>
        <div class="mt-1.5 flex h-2.5 overflow-hidden rounded-full bg-line" role="img" :aria-label="segments.map((s) => `${s.label} ${formatBytes(s.bytes)}`).join(', ')">
          <div v-for="s in segments" :key="s.label" :class="s.cls" :style="{ width: s.pct + '%' }" />
        </div>
        <ul class="mt-2 grid gap-x-4 gap-y-1 text-xs sm:grid-cols-2">
          <li v-for="s in segments" :key="s.label" class="flex items-center justify-between gap-2">
            <span class="flex min-w-0 items-center gap-1.5"><span class="h-2 w-2 shrink-0 rounded-full" :class="s.cls" /><span class="truncate">{{ s.label }}</span></span>
            <span class="font-mono tabular-nums text-muted">−{{ formatBytes(s.bytes) }}</span>
          </li>
        </ul>
      </template>

      <div v-if="cmp || history.length > 1" class="mt-4 border-t border-line pt-3">
        <p class="text-xs text-muted">Compared with past sizes of this project</p>
        <p v-if="cmpText" class="mt-1 text-sm">{{ cmpText }}</p>
        <div class="mt-2 flex h-10 items-end gap-1" role="img" :aria-label="`Past zip sizes: ${history.map((h) => formatBytes(h)).join(', ')}`">
          <div v-for="(h, i) in history" :key="i" class="w-6 rounded-t" :class="i === history.length - 1 ? 'bg-accent' : 'bg-muted/50'"
               :style="{ height: Math.max(8, (h / maxHist) * 100) + '%' }" :title="formatBytes(h)" />
        </div>
      </div>

      <div class="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-3 text-xs">
        <button type="button" class="rounded-md border border-line px-3 py-1.5 hover:border-accent" @click="saveCard">Save summary card</button>
        <button type="button" class="rounded-md border border-line px-3 py-1.5 hover:border-accent" @click="copySummary">Copy summary</button>
        <label class="flex cursor-pointer items-center gap-1.5 text-muted"><input v-model="shareName" type="checkbox" class="h-3.5 w-3.5 accent-[rgb(var(--accent))]" />Include project name</label>
        <span v-if="shareNote" class="text-muted" role="status">{{ shareNote }}</span>
      </div>
    </div>

    <dl class="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">
      <div><dt class="text-xs text-muted">Files in zip</dt><dd class="font-mono tabular-nums">{{ totalFiles.toLocaleString() }}</dd></div>
      <div><dt class="text-xs text-muted">Files left out</dt><dd class="font-mono tabular-nums">{{ approx }}{{ first.filesRemoved.toLocaleString() }}</dd></div>
      <div><dt class="text-xs text-muted">Saved</dt><dd class="font-mono tabular-nums">{{ formatPercent(Math.max(0, first.originalSize - totalSize), first.originalSize, 2) }}</dd></div>
    </dl>

    <ul class="mt-4 space-y-1 text-sm text-muted">
      <li v-if="first.map">Includes <span class="font-mono text-ink">{{ first.map }}</span> describing the structure and what was left out.</li>
      <li v-if="imagesChanged">{{ imagesChanged }} image{{ imagesChanged > 1 ? 's' : '' }} optimized, saving {{ formatBytes(imageSaved) }}. Changes are listed in the map.</li>
      <li v-if="first.redacted">Secret values were redacted in {{ first.redacted }} file{{ first.redacted > 1 ? 's' : '' }}.</li>
      <li v-if="first.removedSecrets">{{ first.removedSecrets }} file{{ first.removedSecrets > 1 ? 's' : '' }} left out because they looked like secrets.</li>
    </ul>

    <div v-if="failed.length" class="mt-5 rounded-md border border-warn/40 bg-warn/10 p-3 text-sm text-warn" role="alert">
      {{ failed.length }} file{{ failed.length > 1 ? 's' : '' }} could not be read and {{ failed.length > 1 ? 'are' : 'is' }} not complete in the zip.
      <ul class="mt-1 space-y-0.5 font-mono text-xs opacity-90">
        <li v-for="f in failed.slice(0, 5)" :key="f.path" class="truncate" :title="f.reason">{{ f.path }}</li>
        <li v-if="failed.length > 5">and {{ failed.length - 5 }} more</li>
      </ul>
    </div>

    <div class="mt-7 flex flex-wrap items-center gap-3">
      <button type="button" class="w-full rounded-md bg-accent px-6 py-2.5 text-sm font-medium text-surface hover:opacity-90 sm:w-auto" @click="multi ? downloadAll() : download(first)">
        {{ multi ? `Download all ${results.length} parts` : `Download ${first.name}` }}
      </button>
      <button type="button" class="w-full rounded-md border border-line px-4 py-2.5 text-sm text-muted hover:text-ink sm:w-auto" @click="store.backToReview()">Back to review</button>
    </div>
    <p class="mt-4 text-xs text-muted">Built in {{ (results.reduce((s, r) => s + r.ms, 0) / 1000).toFixed(1) }} s on your device. Your original files were only read, never changed.</p>
  </section>
</template>

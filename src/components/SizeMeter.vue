<script setup lang="ts">
import { computed } from 'vue'
import { contextLevel, CONTEXT_WINDOW, formatBytes, formatPercent, formatTokens, type LimitMode } from '../core'
import { useProjectStore } from '../stores/project'

const store = useProjectStore()
const m = computed(() => store.meter)
const est = computed(() => store.totals?.est ?? 0)

const tone = computed(() => ({ none: 'bg-accent', fits: 'bg-ok', close: 'bg-warn', over: 'bg-bad' })[m.value.state])
const text = computed(() => ({ none: 'text-ink', fits: 'text-ok', close: 'text-warn', over: 'text-bad' })[m.value.state])
const message = computed(() => {
  const lim = store.limitSize
  if (lim === null) return 'No limit set. Choose one to see whether this fits.'
  switch (m.value.state) {
    case 'fits': return `Fits, with ${formatBytes(m.value.remaining)} to spare.`
    case 'close': return `Close: ${formatPercent(est.value, lim)} of the limit, ${formatBytes(m.value.remaining)} left.`
    default: return `Too big by ${formatBytes(-m.value.remaining)}. Exclude more files or folders.`
  }
})
const level = computed(() => contextLevel(store.tokens))
const saved = computed(() => {
  const o = store.root?.size ?? 0
  return o ? Math.max(0, Math.round((1 - est.value / o) * 100)) : 0
})
const fill = computed(() => (store.limitSize ? Math.min(100, m.value.ratio * 100) : 100))

const modes: { id: LimitMode; label: string }[] = [
  { id: 'default', label: '25 MB' }, { id: 'custom', label: 'Custom' }, { id: 'none', label: 'No limit' },
]
</script>

<template>
  <section class="rounded-lg border border-line bg-surface p-4 sm:p-5" aria-label="Size meter">
    <div class="flex flex-wrap items-end justify-between gap-4">
      <div>
        <p class="text-xs text-muted">Estimated zip size</p>
        <p class="font-mono text-3xl font-semibold tabular-nums sm:text-5xl" :class="text">
          {{ formatBytes(est) }}
          <span v-if="store.limitSize" class="text-lg font-normal text-muted">of {{ formatBytes(store.limitSize, 0) }}</span>
        </p>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <div class="flex rounded-md border border-line p-0.5 text-xs" role="radiogroup" aria-label="Target size limit">
          <button v-for="o in modes" :key="o.id" type="button" role="radio" :aria-checked="store.limit.mode === o.id"
                  class="rounded px-2.5 py-1.5" :class="store.limit.mode === o.id ? 'bg-accent text-surface' : 'text-muted hover:text-ink'"
                  @click="store.limit.mode = o.id">{{ o.label }}</button>
        </div>
        <label v-if="store.limit.mode === 'custom'" class="flex items-center gap-1.5 text-xs text-muted">
          <input v-model.number="store.limit.customMb" type="number" min="0.1" step="1" aria-label="Custom limit in megabytes"
                 class="w-20 rounded-md border border-line bg-bg px-2 py-1.5 font-mono text-sm text-ink" />
          MB
        </label>
      </div>
    </div>

    <div class="mt-4 h-3 overflow-hidden rounded-full bg-line" role="meter" aria-label="Estimated zip size compared with the limit"
         :aria-valuemin="0" :aria-valuemax="store.limitSize ?? undefined" :aria-valuenow="est"
         :aria-valuetext="message">
      <div class="h-full rounded-full transition-[width] duration-300" :class="tone" :style="{ width: fill + '%' }" />
    </div>
    <p class="mt-2 flex flex-wrap justify-between gap-x-4 text-sm" aria-live="polite">
      <span :class="text" class="font-medium">{{ message }}</span>
      <span class="text-xs text-muted">
        {{ formatBytes(store.totals?.size ?? 0) }} before compression. Estimate; the real size is measured when zipping.
      </span>
    </p>

    <div class="mt-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-1 border-t border-line pt-3 text-xs text-muted">
      <p>
        Was <span class="font-mono text-ink">{{ store.root?.approx ? '≥ ' : '' }}{{ formatBytes(store.root?.size ?? 0) }}</span>,
        now about <span class="font-mono text-ink">{{ formatBytes(est) }}</span>
        <span v-if="saved" class="ml-1 rounded bg-ok/15 px-1.5 py-0.5 font-medium text-ok">−{{ saved }}%</span>
      </p>
      <p :class="level === 'over' ? 'text-bad' : level === 'close' ? 'text-warn' : ''" :title="`Estimate: about 3.6 bytes of code per token. Compared with a typical ${formatTokens(CONTEXT_WINDOW)}-token context window.`">
        ≈ <span class="font-mono text-ink">{{ formatTokens(store.tokens) }}</span> tokens (estimate)
        <template v-if="level === 'over'"> · likely too large for one chat context window</template>
        <template v-else-if="level === 'close'"> · close to a typical context window</template>
      </p>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import {
  formatBytes, isRaster, listIncludedNodes, MIN_IMAGE_BYTES, planSplit, type SplitPart, type TreeNode,
} from '../core'
import { useProjectStore } from '../stores/project'
import { useSecretsStore } from '../stores/secrets'
import Skeleton from './Skeleton.vue'

const emit = defineEmits<{ close: []; create: [] }>()
const store = useProjectStore()
const sec = useSecretsStore()

const ROW = 30
const loading = ref(true)
const nodes = ref<TreeNode[]>([])
const parts = ref<SplitPart[]>([])
const part = ref(0)
const filter = ref('')
const scrollTop = ref(0)
const box = ref<HTMLElement | null>(null)
const closeBtn = ref<HTMLButtonElement | null>(null)
const dialog = ref<HTMLElement | null>(null)

onMounted(async () => {
  closeBtn.value?.focus()
  document.addEventListener('keydown', onKey)
  await nextTick()
  requestAnimationFrame(() => {   // paint the skeleton first, then do the (possibly heavy) listing
    const r = store.root!
    nodes.value = listIncludedNodes(r, store.excluded)
    if (store.splitMode && store.limitSize !== null) {
      const est = new Map(nodes.value.map((n) => [n.path, store.imageSettings.mode !== 'keep' && isRaster(n.path) ? n.est : n.est]))
      parts.value = planSplit(nodes.value.map((n) => ({ path: n.path, est: est.get(n.path) ?? 0 })), store.limitSize)
    }
    loading.value = false
  })
})
onBeforeUnmount(() => document.removeEventListener('keydown', onKey))

function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') return emit('close')
  if (e.key !== 'Tab' || !dialog.value) return
  const f = [...dialog.value.querySelectorAll<HTMLElement>('button, input, select, [tabindex="0"]')].filter((x) => !x.hasAttribute('disabled'))
  if (!f.length) return
  const first = f[0], last = f[f.length - 1]
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
}

const redact = computed(() => new Set(sec.flagged.filter((f) => f.decision === 'redact' && f.redactable).map((f) => f.path)))
const removed = computed(() => sec.flagged.filter((f) => f.decision === 'remove'))
const kept = computed(() => sec.flagged.filter((f) => f.decision === 'keep'))
const imageMode = computed(() => store.imageSettings.mode)

const visibleNodes = computed(() => {
  const inPart = parts.value.length ? new Set(parts.value[part.value]?.paths) : null
  const q = filter.value.trim().toLowerCase()
  return nodes.value.filter((n) => (!inPart || inPart.has(n.path)) && (!q || n.path.toLowerCase().includes(q)))
})
const start = computed(() => Math.max(0, Math.floor(scrollTop.value / ROW) - 6))
const slice = computed(() => visibleNodes.value.slice(start.value, start.value + 30).map((n, i) => ({ n, i: start.value + i })))
const partSize = computed(() => visibleNodes.value.reduce((s, n) => s + n.size, 0))

const badge = (n: TreeNode) => {
  if (redact.value.has(n.path)) return { text: 'redacted', cls: 'bg-warn/15 text-warn' }
  if (imageMode.value !== 'keep' && isRaster(n.path) && n.size >= MIN_IMAGE_BYTES) return { text: imageMode.value, cls: 'bg-accent/15 text-accent' }
  return null
}
async function copyList() { try { await navigator.clipboard.writeText(visibleNodes.value.map((n) => n.path).join('\n')) } catch { /* clipboard blocked */ } }
</script>

<template>
  <div class="fixed inset-0 z-50 grid place-items-center bg-black/50 p-3 backdrop-blur-sm" @mousedown.self="emit('close')">
    <div ref="dialog" class="rise flex max-h-[90vh] w-full max-w-3xl flex-col rounded-xl border border-line bg-surface shadow-2xl" role="dialog" aria-modal="true" aria-labelledby="dry-h">
      <header class="flex items-start justify-between gap-3 border-b border-line p-4">
        <div>
          <h2 id="dry-h" class="text-base font-semibold">Dry run</h2>
          <p class="text-xs text-muted">Exactly what would go into the zip. Nothing has been zipped yet.</p>
        </div>
        <button ref="closeBtn" type="button" class="rounded-md border border-line px-3 py-1.5 text-xs text-muted hover:text-ink" @click="emit('close')">Close</button>
      </header>

      <div v-if="loading" class="space-y-2 p-4" aria-busy="true" aria-label="Listing files">
        <Skeleton class="h-6 w-1/2" />
        <Skeleton v-for="i in 9" :key="i" class="h-5" :style="{ width: 55 + ((i * 17) % 40) + '%' }" />
      </div>

      <template v-else>
        <dl class="grid grid-cols-2 gap-3 border-b border-line p-4 text-sm sm:grid-cols-4">
          <div><dt class="text-xs text-muted">Files</dt><dd class="font-mono tabular-nums">{{ visibleNodes.length.toLocaleString() }}</dd></div>
          <div><dt class="text-xs text-muted">Before compression</dt><dd class="font-mono tabular-nums">{{ formatBytes(partSize) }}</dd></div>
          <div><dt class="text-xs text-muted">Estimated zip</dt><dd class="font-mono tabular-nums">{{ formatBytes(store.totals?.est ?? 0) }}</dd></div>
          <div><dt class="text-xs text-muted">Left out</dt><dd class="font-mono tabular-nums">{{ store.root!.fileCount - nodes.length >= 0 ? ((store.root!.approx ? '≥ ' : '') + (store.root!.fileCount - nodes.length).toLocaleString()) : '0' }}</dd></div>
        </dl>

        <div class="space-y-1 border-b border-line px-4 py-3 text-xs text-muted">
          <p v-if="store.includeMap">Plus a generated <span class="font-mono text-ink">PROJECT_MAP.md</span>{{ parts.length > 1 ? ' in every part' : '' }}.</p>
          <p v-if="removed.length">Left out as secrets: <span class="font-mono text-ink">{{ removed.slice(0, 4).map((f) => f.path).join(', ') }}</span><template v-if="removed.length > 4"> and {{ removed.length - 4 }} more</template>.</p>
          <p v-if="redact.size">{{ redact.size }} file{{ redact.size > 1 ? 's' : '' }} will have secret values replaced with ***REDACTED***.</p>
          <p v-if="kept.length" class="font-medium text-warn">{{ kept.length }} flagged file{{ kept.length > 1 ? 's' : '' }} will be zipped exactly as they are.</p>
          <p v-if="imageMode !== 'keep'">Images over {{ formatBytes(MIN_IMAGE_BYTES, 0) }} will be processed ({{ imageMode }}).</p>
        </div>

        <div class="flex flex-wrap items-center gap-2 border-b border-line p-3">
          <input v-model="filter" type="search" aria-label="Filter the file list" placeholder="Filter files" class="min-w-0 flex-1 rounded-md border border-line bg-bg px-3 py-1.5 text-sm" />
          <select v-if="parts.length > 1" v-model.number="part" aria-label="Show part" class="rounded-md border border-line bg-bg px-2 py-1.5 text-sm">
            <option v-for="(p, i) in parts" :key="i" :value="i">{{ p.label }}</option>
          </select>
          <button type="button" class="rounded-md border border-line px-3 py-1.5 text-xs text-muted hover:text-ink" @click="copyList">Copy list</button>
        </div>

        <div ref="box" class="min-h-[200px] flex-1 overflow-auto" tabindex="0" role="list" aria-label="Files that will be included"
             @scroll.passive="scrollTop = ($event.target as HTMLElement).scrollTop">
          <p v-if="!visibleNodes.length" class="p-6 text-center text-sm text-muted">No files match.</p>
          <div v-else class="relative" :style="{ height: visibleNodes.length * ROW + 'px' }">
            <div v-for="{ n, i } in slice" :key="n.path" role="listitem" class="absolute inset-x-0 flex items-center gap-3 px-4 text-xs"
                 :style="{ height: ROW + 'px', transform: `translateY(${i * ROW}px)` }">
              <span class="min-w-0 flex-1 truncate font-mono" :title="n.path">{{ n.path }}</span>
              <span v-if="badge(n)" class="shrink-0 rounded px-1.5 py-0.5 text-[11px]" :class="badge(n)!.cls">{{ badge(n)!.text }}</span>
              <span class="w-16 shrink-0 text-right font-mono tabular-nums text-muted">{{ formatBytes(n.size) }}</span>
            </div>
          </div>
        </div>
      </template>

      <footer class="flex justify-end gap-2 border-t border-line p-3">
        <button type="button" class="rounded-md border border-line px-4 py-2 text-sm text-muted hover:text-ink" @click="emit('close')">Back</button>
        <button type="button" class="rounded-md bg-accent px-5 py-2 text-sm font-medium text-surface hover:opacity-90 disabled:opacity-50" :disabled="loading" @click="emit('create')">Create zip</button>
      </footer>
    </div>
  </div>
</template>

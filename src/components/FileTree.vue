<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { formatBytes, formatPercent, stateOf } from '../core'
import { useProjectStore } from '../stores/project'

const ROW = 34
const OVERSCAN = 8
const store = useProjectStore()

const scroller = ref<HTMLElement | null>(null)
const search = ref<HTMLInputElement | null>(null)
const focusSearch = (e: KeyboardEvent) => {
  const t = e.target as HTMLElement
  if (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName)) { e.preventDefault(); search.value?.focus() }
}
const scrollTop = ref(0)
const viewport = ref(600)
const active = ref(0)
let ro: ResizeObserver | undefined

onMounted(() => {
  document.addEventListener('keydown', focusSearch)
  if (!scroller.value) return
  ro = new ResizeObserver(([e]) => (viewport.value = e.contentRect.height))
  ro.observe(scroller.value)
})
onBeforeUnmount(() => { ro?.disconnect(); document.removeEventListener('keydown', focusSearch) })
watch(() => store.rows.length, (n) => { if (active.value >= n) active.value = Math.max(0, n - 1) })

// Only the rows in view are rendered, so 100k+ files stay smooth.
const visible = computed(() => {
  const start = Math.max(0, Math.floor(scrollTop.value / ROW) - OVERSCAN)
  const end = Math.min(store.rows.length, start + Math.ceil(viewport.value / ROW) + OVERSCAN * 2)
  return store.rows.slice(start, end).map((row, i) => ({ row, index: start + i }))
})

const totalSize = computed(() => store.root?.size ?? 0)
const state = (i: number) => stateOf(store.rows[i].node, store.rows[i].inheritedOff, store.totals!)
const bandWidth = (size: number) => `${Math.max(0.4, (size / (totalSize.value || 1)) * 100)}%`

function reveal(i: number) {
  const el = scroller.value
  if (!el) return
  const top = i * ROW
  if (top < el.scrollTop) el.scrollTop = top
  else if (top + ROW > el.scrollTop + el.clientHeight) el.scrollTop = top + ROW - el.clientHeight
}
function move(i: number) {
  active.value = Math.min(Math.max(0, i), store.rows.length - 1)
  nextTick(() => reveal(active.value))
}

function onKey(e: KeyboardEvent) {
  const r = store.rows[active.value]
  if (!r) return
  switch (e.key) {
    case 'ArrowDown': move(active.value + 1); break
    case 'ArrowUp': move(active.value - 1); break
    case 'Home': move(0); break
    case 'End': move(store.rows.length - 1); break
    case 'ArrowRight':
      if (r.node.isDir && !r.expanded) store.toggleExpanded(r.node.path)
      else move(active.value + 1)
      break
    case 'ArrowLeft':
      if (r.expanded) store.toggleExpanded(r.node.path)
      else { const p = store.rows.findIndex((x) => x.node === r.node.parent); if (p >= 0) move(p) }
      break
    case ' ': case 'Enter': store.toggleIncluded(r.node, r.inheritedOff); break
    default: return
  }
  e.preventDefault()
}
</script>

<template>
  <section class="flex min-h-0 max-h-[max(12rem,calc(100vh-16rem))] flex-1 flex-col rounded-lg border border-line bg-surface lg:max-h-none" aria-label="Project files">
    <div class="flex flex-wrap items-center gap-2 border-b border-line p-2.5">
      <input ref="search" v-model="store.query" type="search" placeholder="Search files and folders  ( / )"
             aria-label="Search files and folders"
             class="min-w-0 flex-1 rounded-md border border-line bg-bg px-3 py-1.5 text-sm placeholder:text-muted" />
      <div class="flex rounded-md border border-line p-0.5 text-xs" role="group" aria-label="Sort by">
        <button v-for="s in (['size', 'name'] as const)" :key="s" type="button" :aria-pressed="store.sort === s"
                class="rounded px-2.5 py-1 capitalize" :class="store.sort === s ? 'bg-accent text-surface' : 'text-muted hover:text-ink'"
                @click="store.sort = s">{{ s }}</button>
      </div>
    </div>

    <div ref="scroller" class="file-tree-scroller relative min-h-0 flex-1 overflow-y-auto" tabindex="0" role="tree"
         aria-label="File tree. Arrow keys move, space includes or excludes." :aria-activedescendant="`row-${active}`"
         @scroll.passive="scrollTop = ($event.target as HTMLElement).scrollTop" @keydown="onKey">
      <p v-if="!store.rows.length" class="p-6 text-center text-sm text-muted">No files match "{{ store.query }}".</p>
      <div v-else class="relative" :style="{ height: store.rows.length * ROW + 'px' }">
        <div v-for="{ row, index } in visible" :id="`row-${index}`" :key="row.node.path" role="treeitem"
             :aria-level="row.depth + 1" :aria-expanded="row.node.isDir ? row.expanded : undefined" :aria-selected="index === active"
             class="absolute inset-x-0 flex items-center gap-2 pr-3 text-sm"
             :class="[index === active ? 'bg-accent/10 outline outline-1 -outline-offset-1 outline-accent/50' : 'hover:bg-bg',
                      state(index) === 'off' ? 'opacity-55' : '']"
             :style="{ height: ROW + 'px', transform: `translateY(${index * ROW}px)`, paddingLeft: 8 + row.depth * 18 + 'px' }"
             @click="active = index">
          <!-- size band: the row's share of the whole project -->
          <span class="pointer-events-none absolute inset-y-1 left-0 -z-0 rounded-r bg-accent/15" :style="{ width: bandWidth(row.node.size) }" aria-hidden="true" />

          <button v-if="row.node.isDir && row.node.children.length" type="button" tabindex="-1"
                  class="relative grid h-5 w-5 shrink-0 place-items-center text-muted"
                  :aria-label="(row.expanded ? 'Collapse ' : 'Expand ') + row.node.name" @click.stop="store.toggleExpanded(row.node.path)">
            <svg viewBox="0 0 12 12" class="h-3 w-3 transition-transform" :class="row.expanded ? 'rotate-90' : ''" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="m4 2 4 4-4 4" /></svg>
          </button>
          <span v-else class="w-5 shrink-0" />

          <input type="checkbox" tabindex="-1" class="relative h-4 w-4 shrink-0 accent-[rgb(var(--accent))]"
                 :checked="state(index) === 'on'" :indeterminate.prop="state(index) === 'partial'" :disabled="row.node.skipped"
                 :aria-label="`Include ${row.node.name}`" @click.stop @change="store.toggleIncluded(row.node, row.inheritedOff)" />

          <span class="relative min-w-0 flex-1 truncate" :class="row.node.isDir ? 'font-medium' : ''" :title="row.node.path">
            {{ row.node.name }}<span v-if="row.node.isDir" class="text-muted">/</span>
            <span v-if="store.reasons.get(row.node.path) && state(index) === 'off'" class="ml-2 rounded bg-line px-1.5 py-0.5 text-[11px] font-normal text-muted">excluded by {{ store.reasons.get(row.node.path) }}</span>
            <span v-if="row.node.skipped" class="ml-2 rounded bg-warn/15 px-1.5 py-0.5 text-[11px] font-normal text-warn">skipped, not opened</span>
          </span>

          <span class="relative w-20 shrink-0 text-right font-mono text-xs tabular-nums">{{ row.node.approx ? '≥ ' : '' }}{{ formatBytes(row.node.size) }}</span>
          <span class="relative hidden w-12 shrink-0 text-right font-mono text-xs tabular-nums text-muted sm:block">{{ formatPercent(row.node.size, totalSize) }}</span>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.file-tree-scroller {
  scrollbar-color: rgb(var(--muted) / 0.55) transparent;
  scrollbar-width: thin;
}

.file-tree-scroller::-webkit-scrollbar {
  width: 8px;
}

.file-tree-scroller::-webkit-scrollbar-thumb {
  border-radius: 9999px;
  background-color: rgb(var(--muted) / 0.55);
}
</style>

<script setup lang="ts">
import { computed } from 'vue'
import { formatBytes, type RuleGroup } from '../core'
import { useProjectStore } from '../stores/project'

const store = useProjectStore()
const common = computed(() => store.groups.filter((g) => g.kind !== 'preset'))
const detected = computed(() => store.groups.filter((g) => g.kind === 'preset' && g.detected))
const others = computed(() => store.groups.filter((g) => g.kind === 'preset' && !g.detected))
const on = (g: RuleGroup, e: Event) => store.setGroupActive(g.id, (e.target as HTMLInputElement).checked)
</script>

<template>
  <section class="rounded-lg border border-line bg-surface p-4" aria-labelledby="presets-h">
    <h3 id="presets-h" class="text-sm font-semibold">Smart rules</h3>
    <p class="mt-1 text-xs text-muted">
      <template v-if="detected.length">Detected: {{ detected.map((d) => d.name).join(', ') }}. Switch rules off to keep those files.</template>
      <template v-else>No framework detected. Common rules are applied.</template>
    </p>

    <ul class="mt-3 space-y-2.5">
      <li v-for="g in [...detected, ...common]" :key="g.id">
        <label class="flex cursor-pointer items-start gap-2.5">
          <input type="checkbox" role="switch" class="mt-0.5 h-4 w-4 shrink-0 accent-[rgb(var(--accent))]" :checked="g.active" @change="on(g, $event)" />
          <span class="min-w-0 flex-1">
            <span class="flex justify-between gap-2 text-sm">
              <span class="font-medium">{{ g.name }}</span>
              <span class="shrink-0 font-mono text-xs tabular-nums text-muted">{{ g.paths.size ? '−' + formatBytes(g.saved) : 'nothing found' }}</span>
            </span>
            <span class="block text-xs text-muted">{{ g.description }}</span>
          </span>
        </label>
      </li>
    </ul>

    <details v-if="others.length" class="mt-3 border-t border-line pt-3">
      <summary class="cursor-pointer text-xs text-muted hover:text-ink">Apply another project type ({{ others.length }})</summary>
      <ul class="mt-2 space-y-2">
        <li v-for="g in others" :key="g.id">
          <label class="flex cursor-pointer items-center gap-2.5 text-sm">
            <input type="checkbox" role="switch" class="h-4 w-4 accent-[rgb(var(--accent))]" :checked="g.active" @change="on(g, $event)" />
            <span class="flex-1">{{ g.name }}</span>
            <span class="font-mono text-xs tabular-nums text-muted">{{ g.paths.size ? '−' + formatBytes(g.saved) : 'nothing found' }}</span>
          </label>
        </li>
      </ul>
    </details>
  </section>
</template>

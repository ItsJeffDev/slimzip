<script setup lang="ts">
defineProps<{ current: 1 | 2 | 3 }>()
const steps = ['Drop folder', 'Review and slim', 'Download']
</script>

<template>
  <ol class="flex items-center gap-2 text-sm" aria-label="Progress">
    <li v-for="(label, i) in steps" :key="label" class="flex items-center gap-2"
        :aria-current="current === i + 1 ? 'step' : undefined">
      <span class="grid h-6 w-6 place-items-center rounded-full border text-xs font-medium transition-colors"
            :class="current > i + 1 ? 'border-accent bg-accent text-surface'
              : current === i + 1 ? 'border-accent text-accent' : 'border-line text-muted'">
        <svg v-if="current > i + 1" viewBox="0 0 16 16" class="h-3.5 w-3.5" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="m3.5 8.5 3 3 6-7" /></svg>
        <template v-else>{{ i + 1 }}</template>
      </span>
      <span :class="current === i + 1 ? 'font-medium text-ink' : 'text-muted'" class="hidden sm:inline">{{ label }}</span>
      <span v-if="i < steps.length - 1" class="mx-1 h-px w-6 bg-line sm:w-10" aria-hidden="true" />
    </li>
  </ol>
</template>

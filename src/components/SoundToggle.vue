<script setup lang="ts">
import { useSound } from '../composables/useSound'
const { enabled, toggle } = useSound()
</script>

<template>
  <button type="button" class="grid h-9 w-9 place-items-center rounded-md border border-line bg-surface text-muted hover:text-ink"
          :aria-pressed="enabled" :aria-label="enabled ? 'Mute completion sound' : 'Unmute completion sound'" @click="toggle">
    <svg viewBox="0 0 16 16" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M2.5 6v4h2.6L8.5 13V3L5.1 6H2.5Z" />
      <template v-if="enabled"><path d="M11 5.5a3.5 3.5 0 0 1 0 5" /><path d="M12.8 3.7a6 6 0 0 1 0 8.6" /></template>
      <path v-else d="m11 6 3.5 4m0-4L11 10" />
    </svg>
  </button>
</template>

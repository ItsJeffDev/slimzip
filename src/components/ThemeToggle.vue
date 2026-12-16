<script setup lang="ts">
import { useTheme } from '../composables/useTheme'
const { dark, toggle } = useTheme()
</script>

<template>
  <button type="button" class="grid h-9 w-9 place-items-center rounded-md border border-line bg-surface text-muted hover:text-ink"
          :aria-label="dark ? 'Switch to light mode' : 'Switch to dark mode'" :aria-pressed="dark" @click="toggle">
    <svg v-if="dark" viewBox="0 0 16 16" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
      <circle cx="8" cy="8" r="3" /><path d="M8 1.5v1.8M8 12.7v1.8M1.5 8h1.8M12.7 8h1.8M3.4 3.4l1.3 1.3M11.3 11.3l1.3 1.3M12.6 3.4l-1.3 1.3M4.7 11.3l-1.3 1.3" />
    </svg>
    <svg v-else viewBox="0 0 16 16" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M13.5 9.5A5.5 5.5 0 0 1 6.5 2.5a5.5 5.5 0 1 0 7 7Z" /></svg>
  </button>
</template>

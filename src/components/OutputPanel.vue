<script setup lang="ts">
import { useProjectStore } from '../stores/project'
import { useSecretsStore } from '../stores/secrets'
defineEmits<{ dryRun: [] }>()
const store = useProjectStore()
const sec = useSecretsStore()
</script>

<template>
  <section class="space-y-3 rounded-lg border border-line bg-surface p-4" aria-label="Output">
    <label class="flex items-start gap-2 text-xs text-muted" :class="store.limitSize === null ? 'opacity-50' : 'cursor-pointer'">
      <input v-model="store.splitMode" type="checkbox" :disabled="store.limitSize === null" class="mt-0.5 h-4 w-4 accent-[rgb(var(--accent))]" />
      <span>Split into parts if it does not fit, each under the limit</span>
    </label>
    <label class="flex cursor-pointer items-start gap-2 text-xs text-muted">
      <input v-model="store.includeMap" type="checkbox" class="mt-0.5 h-4 w-4 accent-[rgb(var(--accent))]" />
      <span>Add <span class="font-mono">PROJECT_MAP.md</span> so the AI knows the structure and what is missing</span>
    </label>

    <div class="flex flex-col gap-2 sm:flex-row">
      <button type="button" class="rounded-md border border-line px-3 py-2.5 text-sm hover:border-accent disabled:opacity-50 sm:flex-1"
              :disabled="!store.totals?.files" @click="$emit('dryRun')">Dry run</button>
      <button type="button" class="rounded-md bg-accent px-4 py-2.5 text-sm font-medium text-surface hover:opacity-90 disabled:opacity-50 sm:flex-[2]"
              :disabled="!store.totals?.files || sec.status === 'scanning' || !sec.redactionsApproved"
              :title="!store.totals?.files ? 'Nothing is selected' : sec.status === 'scanning' ? 'Wait for the secrets check to finish' : !sec.redactionsApproved ? 'Approve each proposed redaction in Secrets check first' : ''"
              @click="store.createZip()">Create zip</button>
    </div>
    <p v-if="sec.status === 'scanning' || !sec.redactionsApproved" class="rounded-md border border-warn/40 bg-warn/10 p-2 text-xs font-medium text-warn" role="status" aria-live="polite">
      {{ sec.status === 'scanning' ? 'Wait for the Secrets check to finish.' : 'Check Secrets check and approve every proposed redaction before creating the zip.' }}
    </p>

    <button type="button" class="w-full rounded-md border border-line px-3 py-2 text-xs text-muted hover:border-accent hover:text-ink disabled:opacity-50"
            :disabled="!store.totals?.files || store.exportStatus === 'working' || sec.status === 'scanning' || !sec.redactionsApproved"
            :title="sec.status === 'scanning' ? 'Wait for the secrets check to finish' : !sec.redactionsApproved ? 'Approve each proposed redaction in Secrets check first' : ''"
            @click="store.exportSingleFile()">
      {{ store.exportStatus === 'working' ? 'Exporting…' : 'Export everything as one .md file' }}
    </button>
    <p v-if="store.exportMessage && store.exportStatus !== 'idle'" class="text-xs text-muted" role="status">{{ store.exportMessage }}</p>
  </section>
</template>

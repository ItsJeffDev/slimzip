<script setup lang="ts">
import { computed } from 'vue'
import { useSecretsStore, type Decision } from '../stores/secrets'
import Skeleton from './Skeleton.vue'

const sec = useSecretsStore()
const count = computed(() => sec.flagged.length)
const kept = computed(() => sec.flagged.filter((f) => f.decision === 'keep').length)
const pct = computed(() => (sec.progress.total ? Math.round((sec.progress.done / sec.progress.total) * 100) : 0))

const labels: Record<Decision, string> = { remove: 'Remove file', redact: 'Redact values', keep: 'Keep as is' }
const summary = (items: { label: string }[]) => {
  const names = [...new Set(items.map((i) => i.label))]
  return names.slice(0, 2).join(', ') + (names.length > 2 ? ` +${names.length - 2}` : '')
}
const choose = (path: string, e: Event) => sec.setDecision(path, (e.target as HTMLSelectElement).value as Decision)
</script>

<template>
  <section class="rounded-lg border p-4" :class="count ? 'border-warn/50 bg-warn/5' : 'border-line bg-surface'" aria-labelledby="sec-h">
    <h3 id="sec-h" class="flex items-center gap-2 text-sm font-semibold">
      <svg viewBox="0 0 16 16" class="h-4 w-4" :class="count ? 'text-warn' : 'text-ok'" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">
        <path d="M8 1.5 2.5 3.8v4c0 3.2 2.3 5.3 5.5 6.7 3.2-1.4 5.5-3.5 5.5-6.7v-4L8 1.5Z" /><path v-if="!count" d="m5.5 8 1.8 1.8L10.7 6.4" />
      </svg>
      Secrets check
    </h3>

    <div v-if="sec.status === 'scanning'" class="mt-2" role="status" aria-live="polite">
      <p class="text-xs text-muted">Looking for keys, tokens and passwords… {{ pct }}%</p>
      <div class="mt-2 space-y-1.5" aria-hidden="true"><Skeleton class="h-3 w-4/5" /><Skeleton class="h-3 w-3/5" /><Skeleton class="h-3 w-2/3" /></div>
    </div>
    <p v-else-if="sec.status === 'failed'" class="mt-2 text-xs text-warn" role="alert">{{ sec.error }}</p>
    <p v-else-if="!count" class="mt-2 text-xs text-muted">Nothing that looks like a secret in the files going into the zip.</p>

    <template v-if="count">
      <p class="mt-2 text-xs text-muted">
        {{ count }} file{{ count > 1 ? 's' : '' }} may contain secrets. Values are masked here and never leave your browser.
        <span v-if="kept" class="font-medium text-warn"> {{ kept }} will be zipped as is.</span>
      </p>
      <div class="mt-2 flex gap-2 text-xs">
        <button type="button" class="rounded border border-line px-2 py-1 text-muted hover:text-ink" @click="sec.setAll('redact')">Redact all</button>
        <button type="button" class="rounded border border-line px-2 py-1 text-muted hover:text-ink" @click="sec.setAll('remove')">Remove all</button>
        <button type="button" class="rounded border border-line px-2 py-1 text-muted hover:text-ink" @click="sec.setAll('keep')">Keep all</button>
      </div>

      <ul class="mt-3 max-h-72 space-y-2 overflow-auto pr-1">
        <li v-for="f in sec.flagged" :key="f.path" class="rounded-md border border-line bg-surface p-2.5">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <p class="truncate font-mono text-xs font-medium" :title="f.path">{{ f.path }}</p>
              <p class="text-xs text-muted">{{ summary(f.items) }}<template v-if="f.kind === 'content'"> · {{ f.items.length }} found</template></p>
            </div>
            <select :value="f.decision" :aria-label="`What to do with ${f.path}`" class="shrink-0 rounded border border-line bg-bg px-1.5 py-1 text-xs"
                    :class="f.decision === 'keep' ? 'text-warn' : ''" @change="choose(f.path, $event)">
              <option value="remove">{{ labels.remove }}</option>
              <option v-if="f.redactable" value="redact">{{ labels.redact }}</option>
              <option value="keep">{{ labels.keep }}</option>
            </select>
          </div>
          <details v-if="f.kind === 'content'" class="mt-1.5">
            <summary class="cursor-pointer text-xs text-muted hover:text-ink">Review {{ f.items.length }} finding{{ f.items.length > 1 ? 's' : '' }}</summary>
            <ul class="mt-1 space-y-1.5 font-mono text-xs text-muted">
              <li v-for="(it, i) in f.items" :key="i" class="rounded border border-line p-2">
                <label class="flex items-start gap-2">
                  <input v-if="f.decision === 'redact'" type="checkbox" class="mt-0.5 h-3.5 w-3.5 accent-[rgb(var(--accent))]"
                         :checked="sec.isRedactionApproved(f.path, it)" @change="sec.setRedactionApproval(f.path, it, ($event.target as HTMLInputElement).checked)" />
                  <span>
                    <span v-if="f.decision === 'redact'" class="block text-ink">{{ sec.isRedactionApproved(f.path, it) ? 'Approved' : 'Approve redaction' }}</span>
                    line {{ it.line }}: {{ it.label }} <span class="text-ink">{{ it.preview }}</span>
                  </span>
                </label>
              </li>
            </ul>
          </details>
          <label v-if="f.kind === 'file' && f.decision === 'redact'" class="mt-2 flex items-start gap-2 text-xs text-muted">
            <input type="checkbox" class="mt-0.5 h-3.5 w-3.5 accent-[rgb(var(--accent))]"
                   :checked="sec.isRedactionApproved(f.path, f.items[0])"
                   @change="sec.setRedactionApproval(f.path, f.items[0], ($event.target as HTMLInputElement).checked)" />
            <span>Approve redacting values throughout this file</span>
          </label>
        </li>
      </ul>
      <p v-if="!sec.redactionsApproved" class="mt-2 text-xs font-medium text-warn">
        Review and approve every proposed redaction before exporting.
      </p>
    </template>
  </section>
</template>

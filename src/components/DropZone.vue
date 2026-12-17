<script setup lang="ts">
import { ref } from 'vue'
import { hasDirectoryPicker, pickFolder, readDrop, readInputFiles, friendlyError, type Source } from '../services/folderInput'

const emit = defineEmits<{ source: [Source]; fail: [string] }>()
const over = ref(false)
const input = ref<HTMLInputElement | null>(null)

async function run(job: () => Promise<Source | null> | Source | null) {
  try { const s = await job(); if (s) emit('source', s) } catch (e) { emit('fail', friendlyError(e)) }
}
// readDrop must start synchronously inside the event handler.
const onDrop = (e: DragEvent) => { over.value = false; if (e.dataTransfer) run(() => readDrop(e.dataTransfer!)) }
const choose = () => (hasDirectoryPicker() ? run(pickFolder) : input.value?.click())
const onInput = (e: Event) => {
  const files = (e.target as HTMLInputElement).files
  if (files?.length) run(() => readInputFiles(files))
}
</script>

<template>
  <div class="rounded-xl border-2 border-dashed p-6 text-center transition-colors sm:p-16"
       :class="over ? 'border-accent bg-accent/5' : 'border-line bg-surface'"
       @dragover.prevent="over = true" @dragleave.prevent="over = false" @drop.prevent="onDrop">
    <svg viewBox="0 0 48 48" class="mx-auto h-12 w-12 text-accent" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true">
      <path d="M6 14a3 3 0 0 1 3-3h9l4 5h17a3 3 0 0 1 3 3v17a3 3 0 0 1-3 3H9a3 3 0 0 1-3-3V14Z" />
      <path d="M24 33V22m0 0-4.5 4.5M24 22l4.5 4.5" stroke-linecap="round" />
    </svg>
    <h2 class="mt-5 text-lg font-semibold sm:text-xl">Drop your project folder here</h2>
    <p class="mx-auto mt-2 max-w-md text-sm text-muted">
      We list what is in it and show what takes up the space. node_modules and .git are skipped without being opened.
    </p>
    <button type="button" class="mt-6 rounded-md bg-accent px-5 py-2.5 text-sm font-medium text-surface hover:opacity-90" @click="choose">
      Choose folder
    </button>
    <input ref="input" type="file" class="sr-only" tabindex="-1" aria-label="Choose a project folder" webkitdirectory @change="onInput" />
    <p v-if="!hasDirectoryPicker()" class="mt-4 text-xs text-muted">
      This browser reads folders through the file picker. Chrome, Edge and Brave scan large projects faster.
    </p>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useProjectStore } from './stores/project'
import StepHeader from './components/StepHeader.vue'
import PrivacyBadge from './components/PrivacyBadge.vue'
import ThemeToggle from './components/ThemeToggle.vue'
import DropZone from './components/DropZone.vue'
import ScanProgress from './components/ScanProgress.vue'
import SummaryPanel from './components/SummaryPanel.vue'
import TopFiles from './components/TopFiles.vue'
import FileTree from './components/FileTree.vue'
import SizeMeter from './components/SizeMeter.vue'
import PresetPanel from './components/PresetPanel.vue'
import ImagePanel from './components/ImagePanel.vue'
import AutoFitPanel from './components/AutoFitPanel.vue'
import SecretsPanel from './components/SecretsPanel.vue'
import ZipProgress from './components/ZipProgress.vue'
import DownloadPanel from './components/DownloadPanel.vue'

const store = useProjectStore()
const step = computed<1 | 2 | 3>(() => (store.zipStatus === 'done' ? 3 : store.status === 'ready' ? 2 : 1))
</script>

<template>
  <div class="mx-auto flex min-h-screen max-w-6xl flex-col gap-6 px-4 py-6">
    <header class="flex flex-wrap items-center justify-between gap-4">
      <div class="flex items-center gap-3">
        <span class="grid h-9 w-9 place-items-center rounded-lg bg-accent text-surface" aria-hidden="true">
          <svg viewBox="0 0 20 20" class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 6h12M4 10h12M4 14h7" /></svg>
        </span>
        <h1 class="text-lg font-semibold tracking-tight">SlimZip</h1>
      </div>
      <StepHeader :current="step" />
      <div class="flex items-center gap-2"><PrivacyBadge class="hidden md:inline-flex" /><ThemeToggle /></div>
    </header>

    <PrivacyBadge class="self-start md:hidden" />

    <p v-if="store.error" class="rounded-md border border-warn/40 bg-warn/10 p-3 text-sm text-warn" role="alert">{{ store.error }}</p>

    <main class="flex min-h-0 flex-1 flex-col">
      <DropZone v-if="store.status === 'idle'" @source="store.scan" @fail="(m) => (store.error = m)" />
      <ScanProgress v-else-if="store.status === 'scanning'" />
      <ZipProgress v-else-if="store.zipStatus === 'working'" />
      <DownloadPanel v-else-if="store.zipStatus === 'done'" />
      <div v-else class="flex min-h-0 flex-1 flex-col gap-4">
        <SizeMeter />
        <div class="grid min-h-0 flex-1 gap-4 lg:grid-cols-[1fr_340px]" style="height: max(440px, calc(100vh - 330px))">
        <FileTree />
        <aside class="flex flex-col gap-4 overflow-auto">
          <PresetPanel />
          <ImagePanel />
          <AutoFitPanel />
          <SecretsPanel />
          <SummaryPanel />
          <TopFiles />
          <label class="flex items-start gap-2 text-xs text-muted" :class="store.limitSize === null ? 'opacity-50' : 'cursor-pointer'">
            <input v-model="store.splitMode" type="checkbox" :disabled="store.limitSize === null" class="mt-0.5 h-4 w-4 accent-[rgb(var(--accent))]" />
            <span>Split into parts if it does not fit, each under the limit</span>
          </label>
          <label class="flex cursor-pointer items-start gap-2 text-xs text-muted">
            <input v-model="store.includeMap" type="checkbox" class="mt-0.5 h-4 w-4 accent-[rgb(var(--accent))]" />
            <span>Add <span class="font-mono">PROJECT_MAP.md</span> so the AI knows the structure and what is missing</span>
          </label>
          <button type="button" class="rounded-md bg-accent px-4 py-2.5 text-sm font-medium text-surface hover:opacity-90 disabled:opacity-50"
                  :disabled="!store.totals?.files" :title="store.totals?.files ? '' : 'Nothing is selected'" @click="store.createZip()">
            Create zip
          </button>
        </aside>
        </div>
      </div>
    </main>
  </div>
</template>

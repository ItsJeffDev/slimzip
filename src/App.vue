<script setup lang="ts">
import { computed, ref } from 'vue'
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
import ProfilesPanel from './components/ProfilesPanel.vue'
import OutputPanel from './components/OutputPanel.vue'
import DryRunDialog from './components/DryRunDialog.vue'
import SoundToggle from './components/SoundToggle.vue'
import SecretsPanel from './components/SecretsPanel.vue'
import ZipProgress from './components/ZipProgress.vue'
import DownloadPanel from './components/DownloadPanel.vue'

const store = useProjectStore()
const dryRun = ref(false)
const createFromDialog = () => { dryRun.value = false; store.createZip() }
const step = computed<1 | 2 | 3>(() => (store.zipStatus === 'done' ? 3 : store.status === 'ready' ? 2 : 1))
</script>

<template>
  <a href="#main" class="sr-only-focusable absolute left-3 top-3 z-50 rounded-md bg-accent px-3 py-2 text-sm text-surface">Skip to content</a>
  <div class="mx-auto flex min-h-screen max-w-6xl flex-col gap-6 px-4 py-6">
    <header class="flex flex-wrap items-center justify-between gap-4">
      <div class="flex items-center gap-3">
        <span class="grid h-9 w-9 place-items-center rounded-lg bg-accent text-surface" aria-hidden="true">
          <svg viewBox="0 0 20 20" class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 6h12M4 10h12M4 14h7" /></svg>
        </span>
        <h1 class="text-lg font-semibold tracking-tight">SlimZip</h1>
      </div>
      <StepHeader :current="step" />
      <div class="flex items-center gap-2"><PrivacyBadge class="hidden md:inline-flex" /><SoundToggle /><ThemeToggle /></div>
    </header>

    <PrivacyBadge class="self-start md:hidden" />

    <p v-if="store.error" class="rounded-md border border-warn/40 bg-warn/10 p-3 text-sm text-warn" role="alert">{{ store.error }}</p>

    <main id="main" tabindex="-1" class="flex min-h-0 flex-1 flex-col outline-none">
      <DropZone v-if="store.status === 'idle'" @source="store.scan" @fail="(m) => (store.error = m)" />
      <ScanProgress v-else-if="store.status === 'scanning'" />
      <ZipProgress v-else-if="store.zipStatus === 'working'" />
      <DownloadPanel v-else-if="store.zipStatus === 'done'" />
      <div v-else class="flex min-h-0 flex-1 flex-col gap-4">
        <SizeMeter />
        <div class="grid min-h-0 flex-1 gap-4 lg:h-[max(440px,calc(100vh-330px))] lg:grid-cols-[1fr_340px]">
        <FileTree />
        <aside class="flex flex-col gap-4 lg:overflow-auto" aria-label="Slimming options">
          <OutputPanel class="lg:sticky lg:top-0 lg:z-10" @dry-run="dryRun = true" />
          <PresetPanel />
          <ImagePanel />
          <AutoFitPanel />
          <SecretsPanel />
          <ProfilesPanel />
          <SummaryPanel />
          <TopFiles />
        </aside>
        </div>
      </div>
    </main>
    <DryRunDialog v-if="dryRun" @close="dryRun = false" @create="createFromDialog" />
  </div>
</template>

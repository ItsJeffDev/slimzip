<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useProjectStore } from './stores/project'
import { Analytics } from "@vercel/analytics/vue"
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
const router = useRouter()
const dryRun = ref(false)
const createFromDialog = () => { dryRun.value = false; store.createZip() }
const step = computed<1 | 2 | 3>(() => (store.zipStatus === 'done' ? 3 : store.status === 'ready' ? 2 : 1))

watch(
  () => [store.status, store.zipStatus] as const,
  async () => {
    const path = store.zipStatus !== 'idle' ? '/download' : store.status === 'ready' ? '/review' : '/upload'
    if (router.currentRoute.value.path !== path) await router.replace(path)
    await nextTick()
    window.scrollTo(0, 0)
  },
  { immediate: true },
)
</script>

<template>
  <a href="#main" class="sr-only-focusable absolute left-3 top-3 z-50 rounded-md bg-accent px-3 py-2 text-sm text-surface">Skip to content</a>
  <div class="mx-auto flex min-h-screen max-w-6xl flex-col gap-4 px-3 py-4 sm:gap-6 sm:px-4 sm:py-6">
    <header class="flex flex-wrap items-center justify-between gap-3 sm:gap-4">
      <div class="flex items-center gap-2 sm:gap-3">
        <img src="/icon.png" alt="" class="h-10 w-10 object-contain sm:h-14 sm:w-14" aria-hidden="true" />
        <h1 class="text-base font-semibold tracking-tight sm:text-lg">SlimZip</h1>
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
          <div class="flex min-h-0 flex-col gap-4">
            <FileTree class="min-h-0" />
            <div class="grid shrink-0 gap-4 sm:grid-cols-2">
              <SummaryPanel />
              <TopFiles />
            </div>
          </div>
          <aside class="flex flex-col gap-4 lg:overflow-auto" aria-label="Slimming options">
            <OutputPanel class="lg:sticky lg:top-0 lg:z-10" @dry-run="dryRun = true" />
            <PresetPanel />
            <ImagePanel />
            <AutoFitPanel />
            <SecretsPanel />
            <ProfilesPanel />
          </aside>
        </div>
      </div>
    </main>
    <DryRunDialog v-if="dryRun" @close="dryRun = false" @create="createFromDialog" />
  </div>
  <Analytics />
</template>

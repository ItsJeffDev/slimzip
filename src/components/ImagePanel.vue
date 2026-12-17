<script setup lang="ts">
import { computed } from 'vue'
import { formatBytes, MIN_IMAGE_BYTES, type ImageMode } from '../core'
import { useProjectStore } from '../stores/project'

const store = useProjectStore()
const s = computed(() => store.imageSettings)
const sum = computed(() => store.imageSummary)
const hasImages = computed(() => (sum.value?.count ?? 0) > 0)

const modes: { id: ImageMode; label: string; help: string }[] = [
  { id: 'keep', label: 'Keep', help: 'Images go in unchanged.' },
  { id: 'compress', label: 'Compress', help: 'Re-encode at the same size using the selected format.' },
  { id: 'downscale', label: 'Downscale', help: 'Shrink large images, then re-encode using the selected format.' },
  { id: 'placeholder', label: 'Placeholder', help: 'Swap each image for a tiny same-named file. Names and sizes are recorded in PROJECT_MAP.md.' },
]
const help = computed(() => modes.find((m) => m.id === s.value.mode)!.help)
const dims = [800, 1280, 1600, 1920, 2560]
</script>

<template>
  <section class="rounded-lg border border-line bg-surface p-4" aria-labelledby="img-h">
    <h3 id="img-h" class="text-sm font-semibold">Images</h3>

    <p v-if="!hasImages" class="mt-1 text-xs text-muted">
      No PNG, JPEG, WebP or BMP images over {{ formatBytes(MIN_IMAGE_BYTES, 0) }} in the zip.
    </p>
    <template v-else>
      <p class="mt-1 text-xs text-muted">
        {{ sum!.count }} image{{ sum!.count > 1 ? 's' : '' }}, {{ formatBytes(sum!.bytes) }}.
        <template v-if="s.mode !== 'keep'">About <strong class="text-ink">{{ formatBytes(sum!.estAfter) }}</strong> after (estimate).</template>
      </p>

      <div class="mt-3 grid grid-cols-2 gap-1 rounded-md border border-line p-0.5 text-xs" role="radiogroup" aria-label="What to do with images">
        <button v-for="m in modes" :key="m.id" type="button" role="radio" :aria-checked="s.mode === m.id"
                class="rounded px-2 py-1.5" :class="s.mode === m.id ? 'bg-accent text-surface' : 'text-muted hover:text-ink'"
                @click="s.mode = m.id">{{ m.label }}</button>
      </div>
      <p class="mt-2 text-xs text-muted">{{ help }}</p>

      <div v-if="s.mode === 'compress' || s.mode === 'downscale'" class="mt-3 space-y-3 text-xs">
        <label class="block">
          <span class="flex justify-between text-muted"><span>Quality</span><span class="font-mono tabular-nums text-ink">{{ Math.round(s.quality * 100) }}%</span></span>
          <input v-model.number="s.quality" type="range" min="0.4" max="0.95" step="0.05" class="mt-1 w-full accent-[rgb(var(--accent))]" aria-label="Image quality" />
        </label>
        <div class="flex gap-3">
          <label v-if="s.mode === 'downscale'" class="flex-1">
            <span class="text-muted">Longest side</span>
            <select v-model.number="s.maxDim" class="mt-1 w-full rounded border border-line bg-bg px-2 py-1.5">
              <option v-for="d in dims" :key="d" :value="d">{{ d }} px</option>
            </select>
          </label>
          <label class="flex-1">
            <span class="text-muted">Format</span>
            <select v-model="s.format" class="mt-1 w-full rounded border border-line bg-bg px-2 py-1.5">
              <option value="auto">Auto (match source)</option>
              <option value="webp">WebP (smaller)</option><option value="jpeg">JPEG (universal)</option>
            </select>
          </label>
        </div>
        <p v-if="s.format !== 'auto'" class="rounded border border-warn/30 bg-warn/10 p-2 text-warn" role="status">
          Changing the format can change image filenames and extensions. Code or config that refers to the old filename may need updating. Each change is listed in PROJECT_MAP.md.
        </p>
        <p class="text-muted">
          Auto keeps each image's format and filename when possible (BMP is converted to PNG when it saves space). Quality affects JPEG/WebP; PNG stays lossless. Images under {{ formatBytes(MIN_IMAGE_BYTES, 0) }} and anything that would grow are left alone.
        </p>
      </div>
    </template>
  </section>
</template>

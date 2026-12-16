<script setup lang="ts">
// Two plates press a stack of "files" together: the more progress, the tighter the stack.
// Without a known progress (indeterminate) the plates breathe in and out on their own.
defineProps<{ progress?: number }>()
const widths = [92, 74, 100, 63, 88, 70, 96, 58, 82]
</script>

<template>
  <div class="squeeze" :class="{ indet: progress === undefined }" :style="{ '--p': Math.min(1, Math.max(0, (progress ?? 0) / 100)) }" aria-hidden="true">
    <span class="plate plate-l" />
    <div class="stack">
      <span v-for="(w, i) in widths" :key="i" class="row" :style="{ width: w + '%', animationDelay: i * 120 + 'ms' }" />
    </div>
    <span class="plate plate-r" />
  </div>
</template>

<style scoped>
.squeeze { position: relative; display: flex; align-items: center; justify-content: center; height: 128px; --reach: 26%; }
.stack { display: flex; flex-direction: column; gap: 7px; align-items: center; width: 56%; }
.row {
  height: 9px; border-radius: 5px; transform-origin: center;
  background: linear-gradient(90deg, rgb(var(--accent) / 0.35), rgb(var(--accent) / 0.9), rgb(var(--accent) / 0.35));
  background-size: 220% 100%; animation: flow 1.8s linear infinite;
  transform: scaleX(calc(1 - var(--p) * 0.55)); transition: transform 0.3s ease-out;
}
.plate {
  position: absolute; top: 4px; bottom: 4px; width: 10px; border-radius: 6px; background: rgb(var(--accent));
  box-shadow: 0 0 22px rgb(var(--accent) / 0.45); transition: transform 0.3s ease-out;
}
.plate-l { left: 8%; transform: translateX(calc(var(--p) * var(--reach) * 1.9)); }
.plate-r { right: 8%; transform: translateX(calc(var(--p) * var(--reach) * -1.9)); }
@keyframes flow { from { background-position: 0 0 } to { background-position: 220% 0 } }
@keyframes press-l { 0%, 100% { transform: translateX(0) } 50% { transform: translateX(calc(var(--reach) * 1.5)) } }
@keyframes press-r { 0%, 100% { transform: translateX(0) } 50% { transform: translateX(calc(var(--reach) * -1.5)) } }
@keyframes tight { 0%, 100% { transform: scaleX(1) } 50% { transform: scaleX(0.62) } }
.indet .plate-l { animation: press-l 1.8s ease-in-out infinite; }
.indet .plate-r { animation: press-r 1.8s ease-in-out infinite; }
.indet .row { animation: flow 1.8s linear infinite, tight 1.8s ease-in-out infinite; transform: none; }
</style>

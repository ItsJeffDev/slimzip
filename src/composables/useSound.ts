import { ref, watch } from 'vue'
import { safeStorage } from '../services/download'

const KEY = 'slimzip:sound'
const enabled = ref(safeStorage()?.getItem(KEY) !== 'off')
watch(enabled, (v) => { try { safeStorage()?.setItem(KEY, v ? 'on' : 'off') } catch { /* ignore */ } })

/** A soft two-note chime made with the Web Audio API (no audio file, no network). Muted when switched off. */
function playDone() {
  if (!enabled.value) return
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    const ctx = new Ctx()
    const now = ctx.currentTime
    ;[[659.25, 0], [987.77, 0.11]].forEach(([freq, delay]) => {
      const osc = ctx.createOscillator(), gain = ctx.createGain()
      osc.type = 'sine'; osc.frequency.value = freq
      gain.gain.setValueAtTime(0.0001, now + delay)
      gain.gain.exponentialRampToValueAtTime(0.05, now + delay + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + 0.5)
      osc.connect(gain).connect(ctx.destination)
      osc.start(now + delay); osc.stop(now + delay + 0.55)
    })
    setTimeout(() => void ctx.close(), 1200)
  } catch { /* audio unavailable: stay silent */ }
}

export const useSound = () => ({ enabled, toggle: () => (enabled.value = !enabled.value), playDone })

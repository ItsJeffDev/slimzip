import { ref, watch } from 'vue'

const dark = ref(document.documentElement.classList.contains('dark'))
watch(dark, (v) => {
  document.documentElement.classList.toggle('dark', v)
  try { localStorage.setItem('slimzip:theme', v ? 'dark' : 'light') } catch { /* storage unavailable */ }
})

export const useTheme = () => ({ dark, toggle: () => (dark.value = !dark.value) })

import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import { router } from './router'
import './style.css'

document.addEventListener('keydown', (event) => {
  if (!event.key) return

  const keyUpper = event.key.toUpperCase()
  if (
    keyUpper === 'F12' ||
    (event.ctrlKey && event.shiftKey && ['I', 'J', 'M'].includes(keyUpper)) ||
    (event.ctrlKey && keyUpper === 'U')
  ) {
    event.preventDefault()
  }
})

document.addEventListener('contextmenu', (event) => {
  event.preventDefault()
})

createApp(App).use(createPinia()).use(router).mount('#app')

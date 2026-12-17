import { createRouter, createWebHistory } from 'vue-router'
import App from './App.vue'

export const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  scrollBehavior: () => ({ top: 0 }),
  routes: [
    { path: '/', redirect: '/upload' },
    { path: '/:step(upload|review|download)', component: App },
    { path: '/:pathMatch(.*)*', redirect: '/upload' },
  ],
})

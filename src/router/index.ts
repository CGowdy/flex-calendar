import { createRouter, createWebHistory } from 'vue-router'
import LandingView from '@/features/calendar/views/LandingView.vue'
import CalendarDashboardView from '@/features/calendar/views/CalendarDashboardView.vue'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      name: 'landing',
      component: LandingView,
      meta: { entry: true },
    },
    {
      path: '/demo',
      name: 'demo',
      component: CalendarDashboardView,
      meta: { demo: true },
    },
    {
      // Non-demo app shell (future accounts). Same dashboard; no demo banner.
      path: '/app',
      name: 'calendar-dashboard',
      component: CalendarDashboardView,
      meta: { demo: false },
    },
  ],
})

export default router

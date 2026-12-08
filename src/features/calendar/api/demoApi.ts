import { apiFetch } from '../../../lib/apiClient'
import type { Calendar } from '../types/calendar'

export type DemoStatus = {
  demoMode: boolean
  seedOnBoot: boolean
  presetKey: string
  calendarId: string | null
  calendarName: string | null
  writeGuard: {
    enabled: boolean
    allowed?: readonly string[]
    forbidden?: readonly string[]
  }
}

export type DemoResetResponse = {
  ok: true
  calendar: Calendar
}

export async function fetchDemoStatus(): Promise<DemoStatus> {
  return apiFetch<DemoStatus>('/demo/status')
}

export async function resetDemo(): Promise<DemoResetResponse> {
  return apiFetch<DemoResetResponse>('/demo/reset', {
    method: 'POST',
  })
}

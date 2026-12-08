import { apiFetch } from '../../../lib/apiClient'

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
    maxLayers?: number
  }
}

export async function fetchDemoStatus(): Promise<DemoStatus> {
  return apiFetch<DemoStatus>('/demo/status')
}

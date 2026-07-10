import { fetchJson } from './httpClient'

const BASE = '/api'

export function fetchNodeDetail(id: string) {
  return fetchJson(
    `${BASE}/nodes/detail?id=${encodeURIComponent(id)}`,
    { error: 'Not found', id },
    5000,
  )
}

export function fetchTrafficSummaryByHub() {
  return fetchJson(
    `${BASE}/traffic/summary`,
    {
      updatedAt: new Date().toISOString(),
      summary: [],
    },
    5000,
  )
}

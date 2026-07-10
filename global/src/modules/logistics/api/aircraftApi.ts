import { fetchJson } from './httpClient'

const BASE = '/api'

export function fetchAircraftTraffic() {
  return fetchJson(
    `${BASE}/aircraft/traffic`,
    {
      updatedAt: new Date().toISOString(),
      aircraft: [],
      trails: [],
      summary: [],
    },
    5000,
  )
}

export function fetchAircraftLive() {
  return fetchJson(
    `${BASE}/aircraft/live`,
    {
      updatedAt: new Date().toISOString(),
      aircraft: [],
    },
    5000,
  )
}

export function fetchAircraftTrails() {
  return fetchJson(
    `${BASE}/aircraft/trails`,
    {
      updatedAt: new Date().toISOString(),
      trails: [],
    },
    5000,
  )
}

export function fetchAircraftSummary() {
  return fetchJson(
    `${BASE}/aircraft/summary`,
    {
      updatedAt: new Date().toISOString(),
      summary: [],
    },
    5000,
  )
}

export function fetchAircraftNearbySummary() {
  return fetchJson(
    `${BASE}/aircraft/nearby-summary`,
    { updatedAt: new Date().toISOString(), airports: [] },
    5000,
  )
}

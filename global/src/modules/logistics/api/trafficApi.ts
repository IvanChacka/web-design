import { fetchJson } from './httpClient'

const BASE = '/api'

export function fetchTrafficHubs() {
  return fetchJson(`${BASE}/traffic/hubs`, [], 8000)
}

export function fetchTrafficLive() {
  return fetchJson(
    `${BASE}/traffic/live`,
    {
      updatedAt: new Date().toISOString(),
      aircraft: [],
      vessels: [],
      trails: [],
      summary: [],
    },
    8000,
  )
}

export function fetchLiveAircraft() {
  return fetchJson(
    `${BASE}/traffic/aircraft/live`,
    {
      updatedAt: new Date().toISOString(),
      aircraft: [],
    },
    8000,
  )
}

export function fetchLiveVessels() {
  return fetchJson(
    `${BASE}/traffic/vessels/live`,
    {
      updatedAt: new Date().toISOString(),
      vessels: [],
    },
    8000,
  )
}

export function fetchTrafficTrails() {
  return fetchJson(
    `${BASE}/traffic/trails`,
    {
      updatedAt: new Date().toISOString(),
      trails: [],
    },
    8000,
  )
}

export function fetchTrafficSummary() {
  return fetchJson(
    `${BASE}/traffic/summary`,
    {
      updatedAt: new Date().toISOString(),
      summary: [],
    },
    8000,
  )
}

// ── AIS Live Vessel Data (replaces mock vessels) ──────

export interface AISLiveVessel {
  id: string
  name: string
  lat: number
  lon: number
  speed: number
  course: number
  vesselType: string
  state: string
  destination: string
  hubName?: string
}

export interface AISLiveResponse {
  updatedAt: string
  vessels: AISLiveVessel[]
}

export interface PortCongestion {
  portId: string
  portName: string
  portLat: number
  portLon: number
  totalVessels: number
  berthed: number
  anchored: number
  approaching: number
  departing: number
}

export interface RouteTransit {
  routeId: string
  fromName: string
  toName: string
  inTransit: number
  avgSpeed: number
  typeBreakdown: Record<string, number>
}

export interface AISSnapshotResponse {
  updatedAt: string
  mode: 'live' | 'warming'
  ports: PortCongestion[]
  transits: RouteTransit[]
  totalVessels: number
}

/**
 * Fetch live AIS vessel positions for the globe.
 * Returns real or smart-simulated vessels depending on server config.
 * Each vessel has lat/lon for the globe.
 */
export async function fetchLiveAISVessels(): Promise<AISLiveVessel[] | null> {
  try {
    const resp = await fetch(`${BASE}/vessels/live-ais`)
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
    const json: AISLiveResponse = await resp.json()
    return json.vessels || []
  } catch {
    console.warn('[trafficApi] AIS live endpoint unavailable, returning empty')
    return null
  }
}

/**
 * Fetch full AIS snapshot with port congestion data.
 */
export async function fetchAISSnapshot(): Promise<AISSnapshotResponse | null> {
  try {
    const resp = await fetch(`${BASE}/vessels/ais-snapshot`)
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
    return await resp.json()
  } catch {
    console.warn('[trafficApi] AIS snapshot unavailable')
    return null
  }
}

/**
 * Fetch port congestion summary only.
 */
export async function fetchPortCongestion(): Promise<PortCongestion[]> {
  try {
    const resp = await fetch(`${BASE}/vessels/port-congestion`)
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
    return await resp.json()
  } catch {
    console.warn('[trafficApi] Port congestion unavailable')
    return []
  }
}

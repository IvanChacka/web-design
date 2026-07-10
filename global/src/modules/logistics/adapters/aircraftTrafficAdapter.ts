// aircraftTrafficAdapter.ts — 将后端飞机数据适配成 Globe 可用格式
// 货机 -> 红色 (#ff6b6b)，客机 -> 黄色 (#ffd93d)
// 轨迹颜色统一 #ffd93d

export interface AircraftPoint {
  id: string
  type: 'aircraft'
  lat: number
  lon: number
  name: string
  callsign: string
  speed: number
  heading: number
  routeHeading: number
  altitude: number
  onGround: boolean
  isCargoCandidate: boolean
  pointColor: string
  pointAlt: number
  pointRadius: number
  label: string
  routeId?: string
  routeFromHubId?: string
  routeToHubId?: string
  routeFromHubName?: string
  routeToHubName?: string
  routeProgress?: number | null
  routeDirection?: number
}

export interface AircraftTrailData {
  id: string
  type: 'aircraftTrail'
  objectName: string
  coords: [number, number][]
  color: string
}

// 颜色与轮船保持一致：货机 = 货船绿，客机 = 默认蓝
const CARGO_COLOR = '#2ed573'
const PAX_COLOR = '#5dade2'
const GROUND_COLOR = '#8f9baa'
const TRAIL_COLOR = '#94abc3'

// 通过呼号前缀判断是否为货机
function isCargoAircraft(callsign: string): boolean {
  const cs = (callsign || '').toUpperCase()
  return /^(FDX|UPS|CKS|CLX|GTI|K4|CAC|CAL|AHK|SQC|PAC|ABW|EVA|NCA|KAL|MPH|BOX|DHK|BCS|JST|TNT)/.test(cs)
}

/**
 * Convert a backend aircraft object to a Globe moving point
 */
export function toMovingPoint(ac: any): AircraftPoint | null {
  if (!ac || ac.lat == null || ac.lon == null) return null
  if (!isFinite(ac.lat) || !isFinite(ac.lon)) return null

  return {
    id: ac.id,
    type: 'aircraft',
    lat: ac.lat,
    lon: ac.lon,
    name: ac.callsign || ac.hubName || '',
    callsign: ac.callsign || '',
    speed: ac.speed || 0,
    heading: ac.heading || 0,
    routeHeading: ac.displayHeading || ac.heading || 0,
    altitude: ac.altitude || 0,
    onGround: ac.onGround === true,
    isCargoCandidate: !!ac.isCargoCandidate,
    pointColor: ac.onGround ? GROUND_COLOR : (isCargoAircraft(ac.callsign) ? CARGO_COLOR : PAX_COLOR),
    pointAlt: buildMarkerAltitude(ac.altitude, ac.onGround),
    pointRadius: ac.onGround ? 0.19 : 0.24,
    label: ac.callsign || '',
    routeId: ac.routeId || '',
    routeFromHubId: ac.routeFromHubId || '',
    routeToHubId: ac.routeToHubId || '',
    routeFromHubName: ac.routeFromHubName || '',
    routeToHubName: ac.routeToHubName || '',
    routeProgress: typeof ac.routeProgress === 'number' ? ac.routeProgress : null,
    routeDirection: ac.routeDirection || 0,
  }
}

/**
 * Convert a backend trail object to Globe trail format
 */
export function toTrailData(trail: any): AircraftTrailData | null {
  if (!trail || !trail.coords || trail.coords.length < 2) return null

  return {
    id: trail.id,
    type: 'aircraftTrail',
    objectName: trail.callsign || trail.objectName || '',
    coords: trail.coords,
    color: TRAIL_COLOR,
  }
}

/**
 * Convert an array of backend aircraft to moving points
 */
export function toMovingPoints(aircraft: any[]): AircraftPoint[] {
  if (!aircraft || !aircraft.length) return []
  return aircraft.map(toMovingPoint).filter(Boolean) as AircraftPoint[]
}

/**
 * Convert an array of backend trails to globe-compatible trails
 */
export function toTrailDataArray(trails: any[]): AircraftTrailData[] {
  if (!trails || !trails.length) return []
  // Only include aircraft trails
  return trails
    .filter(t => t.type === 'aircraftTrail')
    .map(toTrailData)
    .filter(Boolean) as AircraftTrailData[]
}

function buildMarkerAltitude(altitudeFeet: number, onGround: boolean) {
  if (onGround) return 0.012
  const altitude = Number(altitudeFeet) || 0
  const normalized = Math.max(0, Math.min(1, altitude / 40000))
  return 0.02 + normalized * 0.018
}

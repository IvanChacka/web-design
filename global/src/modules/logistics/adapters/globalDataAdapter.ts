// Data adapter: converts unified API format → existing frontend data formats
import type { ApiGlobalEntities, ApiMovingObject } from '../api/globalApi'

// Color constants matching the globe component
const COLORS = {
  portPoint: '#00f0ff',
  airportPoint: '#ff9f43',
  shippingArc: '#00f0ff',
  airArc: '#ff9f43',
  tradeArc: '#64ffda',
  shippingDash: '#64ffda',
  airDash: '#ffd93d',
  tradeDash: '#a78bfa',
}

export interface GlobePort {
  id: string
  name: string
  country: string
  lat: number
  lng: number
  type: 'port'
  throughput: number
  riskLevel: string
  description: string
  metadata: Record<string, any>
  pointColor: string
  pointAlt: number
  pointRadius: number
}

export interface GlobeAirport {
  id: string
  name: string
  country: string
  iata: string
  lat: number
  lng: number
  type: 'airport'
  cargoVolume: number
  riskLevel: string
  description: string
  metadata: Record<string, any>
  pointColor: string
  pointAlt: number
  pointRadius: number
}

export interface GlobeRoute {
  id: string
  routeType: 'shipping' | 'air'
  fromId: string
  toId: string
  fromName: string
  toName: string
  startLat: number
  startLng: number
  endLat: number
  endLng: number
  volume: number
  delayIndex: number
  riskLevel: string
  metadata: Record<string, any>
  color: string
  dashColor: string
  altitude: number
}

export interface GlobeMovingPoint {
  id: string
  type: string
  name: string
  lat: number
  lon: number
  pointColor: string
  pointAlt: number
  pointRadius: number
  [key: string]: any
}

export interface AdaptedData {
  ports: GlobePort[]
  airports: GlobeAirport[]
  routes: GlobeRoute[]
  movingPoints: GlobeMovingPoint[]
}

/**
 * Convert unified API entities into the format the existing globe component expects
 */
export function adaptEntities(entities: ApiGlobalEntities): AdaptedData {
  const ports: GlobePort[] = []
  const airports: GlobeAirport[] = []

  for (const pt of entities.points) {
    if (pt.type === 'port') {
      ports.push({
        id: pt.id,
        name: pt.name,
        country: pt.country,
        lat: pt.lat,
        lng: pt.lon,
        type: 'port',
        throughput: (pt.metadata.throughput as number) || pt.value,
        riskLevel: pt.riskLevel,
        description: (pt.metadata.description as string) || '',
        metadata: pt.metadata || {},
        pointColor: COLORS.portPoint,
        pointAlt: 0.01,
        pointRadius: Math.max(0.15, Math.min(0.6, (pt.metadata.throughput as number || pt.value) / 8000)),
      })
    } else if (pt.type === 'airport') {
      airports.push({
        id: pt.id,
        name: pt.name,
        country: pt.country,
        iata: (pt.metadata.iata as string) || '',
        lat: pt.lat,
        lng: pt.lon,
        type: 'airport',
        cargoVolume: (pt.metadata.cargoVolume as number) || pt.value,
        riskLevel: pt.riskLevel,
        description: (pt.metadata.description as string) || '',
        metadata: pt.metadata || {},
        pointColor: COLORS.airportPoint,
        pointAlt: 0.01,
        pointRadius: Math.max(0.15, Math.min(0.6, (pt.metadata.cargoVolume as number || pt.value) / 6000)),
      })
    }
  }

  // Build routes: only shipping and air routes (trade routes are separate)
  const routeList: GlobeRoute[] = []
  for (const r of entities.routes) {
    if (r.type === 'trade') continue // Trade routes handled separately
    if (!r.from || !r.to || r.from.lat === 0 || r.to.lat === 0) continue

    const isShipping = r.type === 'shipping'
    routeList.push({
      id: r.id,
      routeType: isShipping ? 'shipping' as const : 'air' as const,
      fromId: `from-${r.id}`,
      toId: `to-${r.id}`,
      fromName: r.from.name,
      toName: r.to.name,
      startLat: r.from.lat,
      startLng: r.from.lon,
      endLat: r.to.lat,
      endLng: r.to.lon,
      volume: r.value,
      delayIndex: (r.metadata.delayIndex as number) || 0,
      riskLevel: (r.metadata.riskLevel as string) || 'low',
      metadata: r.metadata || {},
      color: isShipping ? COLORS.shippingArc : COLORS.airArc,
      dashColor: isShipping ? COLORS.shippingDash : COLORS.airDash,
      altitude: isShipping ? 0.12 : 0.25,
    })
  }

  // Build moving points for flights and vessels
  const movingPoints: GlobeMovingPoint[] = entities.movingObjects.map((m: ApiMovingObject) => ({
    id: m.id,
    type: m.type,
    name: m.name,
    lat: m.lat,
    lon: m.lon,
    speed: m.speed,
    course: m.course,
    altitude: m.altitude,
    observedAt: m.observedAt,
    metadata: m.metadata,
    pointColor: m.type === 'flight' ? '#ffd93d' : '#7bed9f',
    pointAlt: m.type === 'flight' ? 0.5 : 0.01,
    pointRadius: m.type === 'flight' ? 0.12 : 0.15,
  }))

  return { ports, airports, routes: routeList, movingPoints }
}

// Also export trade flows for charts
export interface TradeFlowPoint {
  year: number
  region: string
  tradeValue: number
  shippingVolume: number
  airCargoVolume: number
}

export function extractTradeFlows(entities: ApiGlobalEntities): TradeFlowPoint[] {
  // Extract from trade routes if available, otherwise return empty
  // The main trade flow data still comes from the static trade_flows.json
  return []
}

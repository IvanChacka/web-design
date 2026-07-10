import ports from '../data/coordinates/ports.json'
import airports from '../data/coordinates/airports.json'
import routes from '../data/routes/routes.json'
import tradeFlows from '../data/routes/trade_flows.json'
import mockFlights from '../data/traffic/mock-flights.json'
import mockVessels from '../data/traffic/mock-vessels.json'
import { requestJson } from './httpClient'

const API_BASE = '/api'

export interface ApiPoint {
  id: string
  type: 'port' | 'airport'
  name: string
  country: string
  lat: number
  lon: number
  value: number
  riskLevel: string
  metadata: Record<string, any>
}

export interface ApiMovingObject {
  id: string
  type: 'flight' | 'vessel'
  name: string
  lat: number
  lon: number
  speed: number
  course: number
  altitude?: number
  observedAt: string
  metadata: Record<string, any>
}

export interface ApiRoute {
  id: string
  type: 'shipping' | 'air' | 'trade'
  from: { name: string; lat: number; lon: number }
  to: { name: string; lat: number; lon: number }
  value: number
  metadata: Record<string, any>
}

export interface ApiRiskEvent {
  id: string
  type: string
  title: string
  severity: number
  lat: number
  lon: number
  description: string
  metadata: Record<string, any>
}

export interface ApiGlobalEntities {
  updatedAt: string
  points: ApiPoint[]
  movingObjects: ApiMovingObject[]
  routes: ApiRoute[]
  risks: ApiRiskEvent[]
}

export interface ApiSummary {
  updatedAt: string
  activePorts: number
  activeAirports: number
  activeFlights: number
  activeVessels: number
  totalRouteVolume: number
  avgDelayIndex: number
  highRiskCount: number
}

function buildLocalEntities(): ApiGlobalEntities {
  const now = new Date().toISOString()

  const portPoints: ApiPoint[] = ports.map((port: any) => ({
    id: port.id,
    type: 'port',
    name: port.name,
    country: port.country,
    lat: port.lat,
    lon: port.lng,
    value: port.throughput,
    riskLevel: port.riskLevel,
    metadata: { throughput: port.throughput, description: port.description },
  }))

  const airportPoints: ApiPoint[] = airports.map((airport: any) => ({
    id: airport.id,
    type: 'airport',
    name: airport.name,
    country: airport.country,
    lat: airport.lat,
    lon: airport.lng,
    value: airport.cargoVolume,
    riskLevel: airport.riskLevel,
    metadata: {
      iata: airport.iata,
      cargoVolume: airport.cargoVolume,
      description: airport.description,
    },
  }))

  const routeList: ApiRoute[] = routes.map((route: any) => ({
    id: route.id,
    type: route.routeType as 'shipping' | 'air',
    from: { name: route.fromName, lat: route.startLat, lon: route.startLng },
    to: { name: route.toName, lat: route.endLat, lon: route.endLng },
    value: route.volume,
    metadata: { delayIndex: route.delayIndex, riskLevel: route.riskLevel },
  }))

  const tradeRouteList: ApiRoute[] = tradeFlows
    .filter((flow: any) => flow.year === 2025)
    .map((flow: any, index: number) => ({
      id: `trade-local-${index}`,
      type: 'trade' as const,
      from: { name: flow.region, lat: 0, lon: 0 },
      to: { name: 'Global', lat: 0, lon: 0 },
      value: flow.tradeValue,
      metadata: {
        region: flow.region,
        shippingVolume: flow.shippingVolume,
        airCargoVolume: flow.airCargoVolume,
      },
    }))

  const flightList: ApiMovingObject[] = mockFlights.map((flight: any) => ({
    id: `flight-${flight.id}`,
    type: 'flight',
    name: flight.flight,
    lat: flight.lat + (Math.random() - 0.5) * 0.5,
    lon: flight.lon + (Math.random() - 0.5) * 0.5,
    speed: flight.speed + (Math.random() - 0.5) * 20,
    course: flight.course + (Math.random() - 0.5) * 10,
    altitude: flight.altitude,
    observedAt: now,
    metadata: { airline: flight.airline, departure: flight.departure, arrival: flight.arrival },
  }))

  const vesselList: ApiMovingObject[] = mockVessels.map((vessel: any) => ({
    id: `vessel-${vessel.id}`,
    type: 'vessel',
    name: vessel.name,
    lat: vessel.lat + (Math.random() - 0.5) * 0.2,
    lon: vessel.lon + (Math.random() - 0.5) * 0.2,
    speed: vessel.speed + (Math.random() - 0.5) * 2,
    course: vessel.course + (Math.random() - 0.5) * 5,
    observedAt: now,
    metadata: { mmsi: vessel.mmsi, vesselType: vessel.type, destination: vessel.destination },
  }))

  return {
    updatedAt: now,
    points: [...portPoints, ...airportPoints],
    movingObjects: [...flightList, ...vesselList],
    routes: [...routeList, ...tradeRouteList],
    risks: [],
  }
}

function buildLocalSummary(): ApiSummary {
  const entities = buildLocalEntities()
  const portsCount = entities.points.filter((point) => point.type === 'port').length
  const airportsCount = entities.points.filter((point) => point.type === 'airport').length
  const flights = entities.movingObjects.filter((item) => item.type === 'flight')
  const vessels = entities.movingObjects.filter((item) => item.type === 'vessel')
  const routeVolume = entities.routes.reduce((sum, route) => sum + (route.value || 0), 0)
  const delays = entities.routes
    .filter((route) => route.metadata.delayIndex != null)
    .map((route) => route.metadata.delayIndex as number)
  const avgDelay = delays.length ? delays.reduce((a, b) => a + b, 0) / delays.length : 0
  const highRiskCount = entities.routes.filter((route) => route.metadata.riskLevel === 'high').length

  return {
    updatedAt: entities.updatedAt,
    activePorts: portsCount,
    activeAirports: airportsCount,
    activeFlights: flights.length,
    activeVessels: vessels.length,
    totalRouteVolume: routeVolume,
    avgDelayIndex: Math.round(avgDelay * 10) / 10,
    highRiskCount,
  }
}

export async function fetchGlobalEntities(): Promise<ApiGlobalEntities> {
  try {
    const result = await requestJson<ApiGlobalEntities>(`${API_BASE}/global/entities`)
    console.info('[globalApi] API entities loaded', {
      points: result.points.length,
      routes: result.routes.length,
      moving: result.movingObjects.length,
      risks: result.risks.length,
    })
    return result
  } catch {
    const fallback = buildLocalEntities()
    console.warn('[globalApi] API fallback: using local mock', {
      points: fallback.points.length,
      routes: fallback.routes.length,
      moving: fallback.movingObjects.length,
    })
    return fallback
  }
}

export async function fetchSummary(): Promise<ApiSummary> {
  try {
    return await requestJson<ApiSummary>(`${API_BASE}/global/summary`)
  } catch {
    return buildLocalSummary()
  }
}

export async function fetchFlightsLatest(): Promise<ApiMovingObject[]> {
  try {
    return await requestJson<ApiMovingObject[]>(`${API_BASE}/flights/latest`)
  } catch {
    const now = new Date().toISOString()
    return mockFlights.map((flight: any) => ({
      id: `flight-${flight.id}`,
      type: 'flight',
      name: flight.flight,
      lat: flight.lat + (Math.random() - 0.5) * 0.5,
      lon: flight.lon + (Math.random() - 0.5) * 0.5,
      speed: flight.speed + (Math.random() - 0.5) * 20,
      course: flight.course + (Math.random() - 0.5) * 10,
      altitude: flight.altitude,
      observedAt: now,
      metadata: { airline: flight.airline, departure: flight.departure, arrival: flight.arrival },
    }))
  }
}

export async function fetchVesselsLatest(): Promise<ApiMovingObject[]> {
  try {
    return await requestJson<ApiMovingObject[]>(`${API_BASE}/vessels/latest`)
  } catch {
    const now = new Date().toISOString()
    return mockVessels.map((vessel: any) => ({
      id: `vessel-${vessel.id}`,
      type: 'vessel',
      name: vessel.name,
      lat: vessel.lat + (Math.random() - 0.5) * 0.2,
      lon: vessel.lon + (Math.random() - 0.5) * 0.2,
      speed: vessel.speed + (Math.random() - 0.5) * 2,
      course: vessel.course + (Math.random() - 0.5) * 5,
      observedAt: now,
      metadata: { mmsi: vessel.mmsi, vesselType: vessel.type, destination: vessel.destination },
    }))
  }
}

export async function fetchRoutes(): Promise<ApiRoute[]> {
  try {
    return await requestJson<ApiRoute[]>(`${API_BASE}/routes`)
  } catch {
    return buildLocalEntities().routes
  }
}

export async function fetchRisksLatest(): Promise<ApiRiskEvent[]> {
  try {
    return await requestJson<ApiRiskEvent[]>(`${API_BASE}/risks/latest`)
  } catch {
    return []
  }
}

import nodeDetails from '../data/storage/node-details.json'

const routeColors = {
  shipping: {
    main: '#78a9bf',
    glow: '#78a9bf',
    highlight: '#9fc3d4',
    gradient: ['#9fc3d4', '#78a9bf', '#78a9bf33'],
  },
  air: {
    main: '#67dcff',
    glow: '#51b8ff',
    highlight: '#d9fbff',
    gradient: ['#d9fbff', '#67dcff', '#67dcff33'],
  },
  fixedAir: {
    main: '#67dcff',
  },
}

/** Generate great-circle waypoints between two lat/lng points */
function greatCirclePoints(lat1: number, lon1: number, lat2: number, lon2: number, nPoints = 28) {
  const toRad = (d: number) => (d * Math.PI) / 180
  const toDeg = (r: number) => (r * 180) / Math.PI

  const φ1 = toRad(lat1)
  const λ1 = toRad(lon1)
  const φ2 = toRad(lat2)
  const λ2 = toRad(lon2)

  const Δφ = φ2 - φ1
  const Δλ = λ2 - λ1

  // Spherical distance (central angle)
  const a = Math.sin(Δφ / 2) ** 2 + Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) ** 2
  const δ = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))

  // Handle antipodal or zero-distance
  if (δ < 0.0001) return [{ lat: lat1, lng: lon1, _alt: 0 }, { lat: lat2, lng: lon2, _alt: 0 }]

  const points: { lat: number; lng: number; _alt: number }[] = []
  const peakAlt = Math.max(0.04, Math.min(0.10, 0.03 + δ / 4))

  for (let i = 0; i <= nPoints; i++) {
    const f = i / nPoints

    // Cosine altitude profile: 0 at ends, peak in middle
    const altFactor = 0.5 - 0.5 * Math.cos(f * 2 * Math.PI) // 0�?�?
    const alt = peakAlt * altFactor

    const A = Math.sin((1 - f) * δ) / Math.sin(δ)
    const B = Math.sin(f * δ) / Math.sin(δ)

    const x = A * Math.cos(φ1) * Math.cos(λ1) + B * Math.cos(φ2) * Math.cos(λ2)
    const y = A * Math.cos(φ1) * Math.sin(λ1) + B * Math.cos(φ2) * Math.sin(λ2)
    const z = A * Math.sin(φ1) + B * Math.sin(φ2)

    const lat = toDeg(Math.atan2(z, Math.sqrt(x * x + y * y)))
    const lng = toDeg(Math.atan2(y, x))

    points.push({ lat, lng, _alt: alt })
  }

  return points
}

type Waypoint = { lat: number; lng: number }
type RoutePoint = { lat: number; lng: number; _alt?: number }

function toRgba(hex: string, alpha: number) {
  const normalized = String(hex || '').replace('#', '')
  if (normalized.length !== 6) return hex
  const r = parseInt(normalized.slice(0, 2), 16)
  const g = parseInt(normalized.slice(2, 4), 16)
  const b = parseInt(normalized.slice(4, 6), 16)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

function withAltitudeProfile(points: RoutePoint[], peakAlt: number, edgeAlt = 0.002) {
  const total = Math.max(1, points.length - 1)
  return points.map((point, index) => {
    const progress = total === 0 ? 0 : index / total
    const profile = Math.sin(progress * Math.PI) ** 1.15
    const existingAlt = typeof point._alt === 'number' ? point._alt : 0
    return {
      ...point,
      _alt: Math.max(existingAlt, edgeAlt + peakAlt * profile),
    }
  })
}

function computeArcAltitude(lat1: number, lon1: number, lat2: number, lon2: number) {
  const toRad = (d: number) => (d * Math.PI) / 180
  const φ1 = toRad(lat1)
  const λ1 = toRad(lon1)
  const φ2 = toRad(lat2)
  const λ2 = toRad(lon2)
  const delta = 2 * Math.asin(Math.sqrt(
    Math.sin((φ2 - φ1) / 2) ** 2
    + Math.cos(φ1) * Math.cos(φ2) * Math.sin((λ2 - λ1) / 2) ** 2,
  ))

  return Math.max(0.12, Math.min(0.34, 0.08 + delta * 0.12))
}

function stableArcOffset(seed: string) {
  let hash = 0
  const text = String(seed || '')
  for (let i = 0; i < text.length; i++) {
    hash = ((hash << 5) - hash + text.charCodeAt(i)) | 0
  }
  return (Math.abs(hash) % 1000) / 1000
}

const fixedAirRoutePairs: [string, string][] = [
  ['PVG', 'HKG'], ['PVG', 'NRT'], ['PVG', 'ICN'], ['PVG', 'SIN'],
  ['PVG', 'TPE'], ['PVG', 'BKK'], ['PVG', 'LAX'],
  ['HKG', 'SIN'], ['HKG', 'BKK'], ['HKG', 'TPE'], ['HKG', 'CAN'],
  ['HKG', 'NRT'], ['HKG', 'ICN'], ['HKG', 'SZX'],
  ['SIN', 'BKK'], ['SIN', 'DXB'], ['SIN', 'SYD'], ['SIN', 'NRT'],
  ['ICN', 'NRT'], ['ICN', 'LAX'], ['ICN', 'ORD'], ['ICN', 'PVG'],
  ['NRT', 'LAX'], ['NRT', 'ORD'], ['NRT', 'SIN'],
  ['TPE', 'NRT'], ['TPE', 'HKG'], ['TPE', 'LAX'],
  ['BKK', 'DXB'], ['BKK', 'SIN'], ['BKK', 'HKG'],
  ['CAN', 'SZX'], ['CAN', 'HKG'], ['CAN', 'PVG'], ['CAN', 'BKK'],
  ['SZX', 'HKG'], ['SZX', 'PVG'], ['SZX', 'SIN'],
  ['SYD', 'SIN'], ['SYD', 'LAX'], ['SYD', 'NRT'],
  ['LAX', 'JFK'], ['LAX', 'ORD'], ['LAX', 'ATL'], ['LAX', 'PVG'],
  ['JFK', 'LHR'], ['JFK', 'CDG'], ['JFK', 'FRA'], ['JFK', 'ORD'],
  ['ORD', 'JFK'], ['ORD', 'LAX'], ['ORD', 'ATL'],
  ['ATL', 'JFK'], ['ATL', 'LAX'], ['ATL', 'ORD'], ['ATL', 'LHR'],
  ['LHR', 'CDG'], ['LHR', 'AMS'], ['LHR', 'FRA'], ['LHR', 'DXB'],
  ['LHR', 'JFK'], ['LHR', 'LAX'],
  ['CDG', 'AMS'], ['CDG', 'FRA'], ['CDG', 'DXB'], ['CDG', 'PVG'],
  ['AMS', 'FRA'], ['AMS', 'DXB'], ['AMS', 'PVG'],
  ['FRA', 'DXB'], ['FRA', 'DOH'], ['FRA', 'PVG'], ['FRA', 'SIN'],
  ['DXB', 'DOH'], ['DXB', 'BKK'], ['DXB', 'SIN'], ['DXB', 'LHR'],
  ['DXB', 'PVG'], ['DXB', 'NRT'],
  ['DOH', 'DXB'], ['DOH', 'SIN'], ['DOH', 'LHR'],
]

function buildLayeredRoutePaths(options: {
  id: string
  kind: string
  coords: RoutePoint[]
  family: 'shipping' | 'air'
  emphasis?: 'network' | 'track'
}) {
  const { id, kind, coords, family, emphasis = 'network' } = options

  if (!coords.length) return []

  if (family === 'shipping') {
    return [
      {
        id: `${id}-route`,
        kind: `${kind}-route`,
        _coords: coords,
        _color: toRgba(routeColors.shipping.main, 0.92),
        _stroke: 1.44,
        _dashLength: 0.04,
        _dashGap: 0.03,
        _dashAnimateTime: 22000,
      },
    ]
  }

  // Air routes: single dynamic dashed line (same style as shipping), colors stay air
  return [
    {
      id: `${id}-route`,
      kind: `${kind}-route`,
      _coords: coords,
      _color: toRgba(routeColors.air.main, 0.55),
      _stroke: 3.12,
      _dashLength: 0.08,
      _dashGap: 0.03,
      _dashAnimateTime: 22000,
    },
  ]
}

function buildCorridorSignature(points: Waypoint[]) {
  return points
    .map((point) => `${point.lat.toFixed(2)},${point.lng.toFixed(2)}`)
    .join('|')
}

function normalizeRouteName(value: any) {
  return String(value || '')
    .toLowerCase()
    .replace(/\b(international|airport)\b/g, ' ')
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '')
}

const shippingCorridors: Record<string, Waypoint[]> = {
  'sh-route-01': [
    { lat: 31.2304, lng: 121.4737 },
    { lat: 28.8, lng: 122.6 },
    { lat: 22.8, lng: 118.6 },
    { lat: 14.2, lng: 113.5 },
    { lat: 6.0, lng: 103.0 },
    { lat: 2.4, lng: 101.0 },
    { lat: 6.8, lng: 79.8 },
    { lat: 12.5, lng: 44.8 },
    { lat: 20.8, lng: 38.8 },
    { lat: 29.8, lng: 32.5 },
    { lat: 34.8, lng: 24.0 },
    { lat: 36.0, lng: -5.4 },
    { lat: 48.9, lng: -5.0 },
    { lat: 50.8, lng: 1.2 },
    { lat: 51.96, lng: 4.04 },
  ],
  'sh-route-02': [
    { lat: 31.2304, lng: 121.4737 },
    { lat: 33.0, lng: 128.0 },
    { lat: 36.0, lng: 145.0 },
    { lat: 40.0, lng: 165.0 },
    { lat: 39.0, lng: -170.0 },
    { lat: 37.0, lng: -150.0 },
    { lat: 35.0, lng: -135.0 },
    { lat: 33.74, lng: -118.27 },
  ],
  'sh-route-03': [
    { lat: 1.28, lng: 103.84 },
    { lat: 2.4, lng: 101.0 },
    { lat: 6.8, lng: 79.8 },
    { lat: 12.5, lng: 44.8 },
    { lat: 20.8, lng: 38.8 },
    { lat: 29.8, lng: 32.5 },
    { lat: 34.8, lng: 24.0 },
    { lat: 36.0, lng: -5.4 },
    { lat: 48.9, lng: -5.0 },
    { lat: 50.8, lng: 1.2 },
    { lat: 51.96, lng: 4.04 },
  ],
  'sh-route-04': [
    { lat: 1.28, lng: 103.84 },
    { lat: 2.4, lng: 101.0 },
    { lat: 6.8, lng: 79.8 },
    { lat: 12.5, lng: 58.4 },
    { lat: 20.5, lng: 61.0 },
    { lat: 24.0, lng: 58.0 },
    { lat: 25.01, lng: 55.07 },
  ],
  'sh-route-05': [
    { lat: 1.28, lng: 103.84 },
    { lat: 6.5, lng: 108.0 },
    { lat: 14.0, lng: 114.0 },
    { lat: 22.8, lng: 118.6 },
    { lat: 28.8, lng: 122.6 },
    { lat: 31.2304, lng: 121.4737 },
  ],
  'sh-route-06': [
    { lat: 51.96, lng: 4.04 },
    { lat: 51.65, lng: 3.8 },
    { lat: 51.28, lng: 4.35 },
  ],
  'sh-route-07': [
    { lat: 3.0, lng: 101.4 },
    { lat: 2.2, lng: 101.8 },
    { lat: 1.28, lng: 103.84 },
  ],
  'sh-route-08': [
    { lat: 25.01, lng: 55.07 },
    { lat: 20.5, lng: 61.0 },
    { lat: 12.5, lng: 58.4 },
    { lat: 6.8, lng: 79.8 },
    { lat: 2.4, lng: 101.0 },
    { lat: 10.5, lng: 109.5 },
    { lat: 21.5, lng: 118.0 },
    { lat: 32.0, lng: 140.0 },
    { lat: 34.0, lng: 170.0 },
    { lat: 33.0, lng: -155.0 },
    { lat: 33.74, lng: -118.27 },
  ],
  'sh-route-09': [
    { lat: 31.2304, lng: 121.4737 },
    { lat: 22.8, lng: 118.6 },
    { lat: 14.0, lng: 113.5 },
    { lat: 6.0, lng: 103.0 },
    { lat: 3.0, lng: 101.4 },
  ],
  'sh-route-10': [
    { lat: 35.1, lng: 129.05 },
    { lat: 32.0, lng: 126.0 },
    { lat: 22.8, lng: 118.6 },
    { lat: 14.2, lng: 113.5 },
    { lat: 6.0, lng: 103.0 },
    { lat: 2.4, lng: 101.0 },
    { lat: 6.8, lng: 79.8 },
    { lat: 12.5, lng: 44.8 },
    { lat: 20.8, lng: 38.8 },
    { lat: 29.8, lng: 32.5 },
    { lat: 34.8, lng: 24.0 },
    { lat: 36.0, lng: -5.4 },
    { lat: 48.9, lng: -5.0 },
    { lat: 50.8, lng: 1.2 },
    { lat: 51.96, lng: 4.04 },
  ],
  'sh-route-11': [
    { lat: 31.2304, lng: 121.4737 },
    { lat: 32.5, lng: 124.0 },
    { lat: 34.0, lng: 126.5 },
    { lat: 35.1, lng: 129.05 },
  ],
  'sh-route-12': [
    { lat: 33.74, lng: -118.27 },
    { lat: 23.0, lng: -112.0 },
    { lat: 13.5, lng: -102.0 },
    { lat: 8.95, lng: -79.56 },
    { lat: 13.0, lng: -76.0 },
    { lat: 25.5, lng: -79.0 },
    { lat: 36.5, lng: -73.0 },
    { lat: 43.0, lng: -59.0 },
    { lat: 49.0, lng: -5.0 },
    { lat: 50.8, lng: 1.2 },
    { lat: 51.96, lng: 4.04 },
  ],
  'sh-route-13': [
    { lat: 36.07, lng: 120.32 },
    { lat: 35.2, lng: 126.0 },
    { lat: 37.0, lng: 145.0 },
    { lat: 39.0, lng: 165.0 },
    { lat: 37.0, lng: -170.0 },
    { lat: 35.5, lng: -150.0 },
    { lat: 34.0, lng: -132.0 },
    { lat: 33.74, lng: -118.27 },
  ],
  'sh-route-14': [
    { lat: 38.97, lng: 117.73 },
    { lat: 35.0, lng: 122.0 },
    { lat: 28.0, lng: 122.0 },
    { lat: 22.8, lng: 118.6 },
    { lat: 14.2, lng: 113.5 },
    { lat: 6.0, lng: 103.0 },
    { lat: 2.4, lng: 101.0 },
    { lat: 6.8, lng: 79.8 },
    { lat: 12.5, lng: 44.8 },
    { lat: 20.8, lng: 38.8 },
    { lat: 29.8, lng: 32.5 },
    { lat: 34.8, lng: 24.0 },
    { lat: 36.0, lng: -5.4 },
    { lat: 48.9, lng: -5.0 },
    { lat: 50.8, lng: 1.2 },
    { lat: 53.55, lng: 9.99 },
  ],
  'sh-route-15': [
    { lat: -23.95, lng: -46.33 },
    { lat: -12.0, lng: -37.0 },
    { lat: 0.0, lng: -26.0 },
    { lat: 18.0, lng: -18.0 },
    { lat: 36.0, lng: -10.0 },
    { lat: 48.9, lng: -5.0 },
    { lat: 50.8, lng: 1.2 },
    { lat: 51.96, lng: 4.04 },
  ],
  'sh-route-16': [
    { lat: 6.95, lng: 79.85 },
    { lat: 5.5, lng: 88.0 },
    { lat: 3.0, lng: 96.0 },
    { lat: 1.28, lng: 103.84 },
  ],
  'sh-route-17': [
    { lat: 16.94, lng: 54.0 },
    { lat: 12.5, lng: 44.8 },
    { lat: 20.8, lng: 38.8 },
    { lat: 29.8, lng: 32.5 },
    { lat: 34.8, lng: 24.0 },
    { lat: 36.0, lng: -5.4 },
    { lat: 48.9, lng: -5.0 },
    { lat: 50.8, lng: 1.2 },
    { lat: 51.96, lng: 4.04 },
  ],
  'sh-route-18': [
    { lat: 22.62, lng: 120.28 },
    { lat: 25.0, lng: 125.0 },
    { lat: 30.0, lng: 145.0 },
    { lat: 34.0, lng: 170.0 },
    { lat: 34.0, lng: -160.0 },
    { lat: 34.0, lng: -140.0 },
    { lat: 33.74, lng: -118.27 },
  ],
  'sh-route-19': [
    { lat: 51.96, lng: 4.04 },
    { lat: 50.8, lng: 1.2 },
    { lat: 48.9, lng: -5.0 },
    { lat: 36.0, lng: -10.0 },
    { lat: 18.0, lng: -18.0 },
    { lat: 0.0, lng: -26.0 },
    { lat: -12.0, lng: -37.0 },
    { lat: -23.95, lng: -46.33 },
  ],
  'sh-route-20': [
    { lat: 53.55, lng: 9.99 },
    { lat: 53.0, lng: 4.0 },
    { lat: 48.5, lng: -4.8 },
    { lat: 39.0, lng: -10.0 },
    { lat: 28.14, lng: -15.42 },
  ],
  'sh-route-21': [
    { lat: 38.45, lng: 15.9 },
    { lat: 38.0, lng: 10.0 },
    { lat: 36.0, lng: -5.4 },
    { lat: 48.9, lng: -5.0 },
    { lat: 50.8, lng: 1.2 },
    { lat: 51.96, lng: 4.04 },
  ],
  'sh-route-22': [
    { lat: 1.28, lng: 103.84 },
    { lat: -7.5, lng: 106.0 },
    { lat: -18.0, lng: 90.0 },
    { lat: -28.0, lng: 55.0 },
    { lat: -34.5, lng: 18.4 },
    { lat: -30.0, lng: 0.0 },
    { lat: -22.0, lng: -20.0 },
    { lat: -23.95, lng: -46.33 },
  ],
  'sh-route-23': [
    { lat: 35.1, lng: 129.05 },
    { lat: 37.0, lng: 145.0 },
    { lat: 39.0, lng: 165.0 },
    { lat: 37.0, lng: -170.0 },
    { lat: 35.5, lng: -150.0 },
    { lat: 34.0, lng: -132.0 },
    { lat: 33.74, lng: -118.27 },
  ],
  'sh-route-24': [
    { lat: 29.89, lng: 122.07 },
    { lat: 28.8, lng: 122.6 },
    { lat: 22.8, lng: 118.6 },
    { lat: 14.2, lng: 113.5 },
    { lat: 6.0, lng: 103.0 },
    { lat: 2.4, lng: 101.0 },
    { lat: 6.8, lng: 79.8 },
    { lat: 12.5, lng: 44.8 },
    { lat: 20.8, lng: 38.8 },
    { lat: 29.8, lng: 32.5 },
    { lat: 34.8, lng: 24.0 },
    { lat: 36.0, lng: -5.4 },
    { lat: 48.9, lng: -5.0 },
    { lat: 50.8, lng: 1.2 },
    { lat: 53.55, lng: 9.99 },
  ],
  'sh-route-25': [
    { lat: 22.55, lng: 113.88 },
    { lat: 21.8, lng: 114.5 },
    { lat: 14.2, lng: 113.5 },
    { lat: 6.0, lng: 103.0 },
    { lat: 2.4, lng: 101.0 },
    { lat: 6.8, lng: 79.8 },
    { lat: 12.5, lng: 44.8 },
    { lat: 20.8, lng: 38.8 },
    { lat: 29.8, lng: 32.5 },
    { lat: 34.8, lng: 24.0 },
    { lat: 36.0, lng: -5.4 },
    { lat: 48.9, lng: -5.0 },
    { lat: 50.8, lng: 1.2 },
    { lat: 53.55, lng: 9.99 },
  ],
  'sh-route-26': [
    { lat: 25.01, lng: 55.07 },
    { lat: 24.0, lng: 58.0 },
    { lat: 16.0, lng: 56.0 },
    { lat: 12.5, lng: 44.8 },
    { lat: 20.8, lng: 38.8 },
    { lat: 29.8, lng: 32.5 },
    { lat: 34.8, lng: 24.0 },
    { lat: 36.0, lng: -5.4 },
    { lat: 48.9, lng: -5.0 },
    { lat: 50.8, lng: 1.2 },
    { lat: 51.96, lng: 4.04 },
  ],
  'sh-route-27': [
    { lat: 31.2304, lng: 121.4737 },
    { lat: 28.8, lng: 122.6 },
    { lat: 22.8, lng: 118.6 },
    { lat: 14.0, lng: 113.5 },
    { lat: 6.5, lng: 108.0 },
    { lat: 1.28, lng: 103.84 },
  ],
  'sh-route-28': [
    { lat: 33.74, lng: -118.27 },
    { lat: 35.0, lng: -135.0 },
    { lat: 37.0, lng: -150.0 },
    { lat: 39.0, lng: -170.0 },
    { lat: 40.0, lng: 165.0 },
    { lat: 36.0, lng: 145.0 },
    { lat: 33.0, lng: 128.0 },
    { lat: 31.2304, lng: 121.4737 },
  ],
  'sh-route-29': [
    { lat: 35.1, lng: 129.05 },
    { lat: 34.0, lng: 126.5 },
    { lat: 32.5, lng: 124.0 },
    { lat: 31.2304, lng: 121.4737 },
  ],
  'sh-route-30': [
    { lat: 3.0, lng: 101.4 },
    { lat: 2.4, lng: 101.0 },
    { lat: 6.8, lng: 79.8 },
    { lat: 12.5, lng: 44.8 },
    { lat: 20.8, lng: 38.8 },
    { lat: 29.8, lng: 32.5 },
    { lat: 34.8, lng: 24.0 },
    { lat: 36.0, lng: -5.4 },
    { lat: 48.9, lng: -5.0 },
    { lat: 50.8, lng: 1.2 },
    { lat: 51.96, lng: 4.04 },
  ],
}

export function buildGlobeNodes(ports: any[], airports: any[]) {
  const nodes = []

  for (const port of ports || []) {
    if (!isFinitePoint(port.lat, port.lng || port.lon)) continue
    const detail = (nodeDetails.ports || []).find((item) => item.id === port.id) || {}
    nodes.push({
      id: port.id || `port-${Math.random().toString(36).slice(2, 8)}`,
      _type: 'port',
      name: port.name || '',
      country: port.country || '',
      throughput: typeof port.throughput === 'number' ? port.throughput : port.value || 0,
      riskLevel: port.riskLevel || 'unknown',
      description: port.description || '',
      metadata: port.metadata || {},
      lat: port.lat,
      lon: port.lng || port.lon,
      top3Products: detail.top3Products || port.top3Products || '',
      portType: detail.portType || port.portType || '',
      throughput_mt: detail.throughput_mt || port.throughput_mt || 0,
    })
  }

  for (const airport of airports || []) {
    if (!isFinitePoint(airport.lat, airport.lng || airport.lon)) continue
    const detail = (nodeDetails.airports || []).find((item) => item.id === airport.id) || {}
    nodes.push({
      id: airport.id || `airport-${Math.random().toString(36).slice(2, 8)}`,
      _type: 'airport',
      name: airport.name || '',
      country: airport.country || '',
      iata: airport.iata || '',
      cargoVolume: typeof airport.cargoVolume === 'number' ? airport.cargoVolume : airport.value || 0,
      riskLevel: airport.riskLevel || 'unknown',
      description: airport.description || '',
      metadata: airport.metadata || {},
      lat: airport.lat,
      lon: airport.lng || airport.lon,
      top3Goods: detail.top3Goods || airport.top3Goods || '',
    })
  }

  return nodes
}

export function buildGlobeArcs(routes: any[], activeRouteType: string, activeRiskLevel: string) {
  return (routes || [])
    .filter((route) => activeRouteType === 'all' || route.routeType === activeRouteType)
    .filter((route) => activeRiskLevel === 'all' || route.riskLevel === activeRiskLevel)
    .filter((route) => isFinitePoint(route.startLat, route.startLng) && isFinitePoint(route.endLat, route.endLng))
    .map((route) => {
      const palette = route.routeType === 'shipping' ? routeColors.shipping : routeColors.air
      return {
        ...route,
        _c: palette.main,
        _cc: ['#00000000', '#00000000', '#00000000'],
        _arcStroke: route.routeType === 'shipping' ? 0.9 : 0.6,
      }
    })
}

export function buildMovingPointData(movingPoints: any[]) {
  return (movingPoints || [])
    .filter((point) => point.type === 'vessel')
    .map((point) => ({
      id: point.id,
      lat: point.lat,
      lon: point.lon,
      _alt: typeof point.pointAlt === 'number' ? point.pointAlt : 0.01,
      _color: point.pointColor || '#ffd93d',
      _radius: point.pointRadius || 0.25,
    }))
    .filter((point) => isFinitePoint(point.lat, point.lon))
}

export function buildAircraftMarkerData(movingPoints: any[]) {
  return (movingPoints || [])
    .filter((point) => point.type === 'aircraft')
    .map((point) => ({
      id: point.id,
      lat: point.lat,
      lon: point.lon,
      heading: point.routeHeading ?? point.heading ?? 0,
      color: point.pointColor || '#e4ebf2',
      altitude: typeof point.pointAlt === 'number' ? point.pointAlt : 0.022,
      scale: point.onGround ? 3.6 : (point.pointRadius ? Math.max(3.8, point.pointRadius * 20) : 4.4),
      callsign: point.callsign || point.label || point.name || '',
      isCargoCandidate: !!point.isCargoCandidate,
      onGround: point.onGround === true,
    }))
    .filter((point) => isFinitePoint(point.lat, point.lon))
}

export function buildVesselMarkerData(movingPoints: any[]) {
  return (movingPoints || [])
    .filter((point) => point.type === 'vessel')
    .map((point) => ({
      id: point.id,
      type: 'vessel',
      lat: point.lat,
      lon: point.lon,
      heading: point.heading ?? point.course ?? 0,
      color: point.pointColor || '#7bed9f',
      altitude: typeof point.pointAlt === 'number' ? point.pointAlt : 0.01,
      scale: point.pointRadius ? Math.max(2.5, point.pointRadius * 20) : 3.2,
      name: point.name || point.label || '',
    }))
    .filter((point) => isFinitePoint(point.lat, point.lon))
}

export function buildTrailPathData(trails: any[]) {
  return (trails || [])
    .filter((trail) => trail.type === 'vesselTrail')
    .filter((trail) => trail.coords && trail.coords.length >= 2)
    .map((trail) => ({
      id: trail.id,
      kind: 'vessel-trail',
      _coords: trail.coords.map((coord) => ({
        lat: coord[1],
        lng: coord[0],
      })),
      _color: trail.color || '#94abc3',
      _stroke: 0.35,
      _dashAnimateTime: 12000,
    }))
}

export function buildShippingRoutePathData(routes: any[], activeRouteType: string, activeRiskLevel: string) {
  const corridorMap = new Map()

  for (const route of (routes || [])
    .filter((route) => route.routeType === 'shipping')
    .filter((route) => activeRouteType === 'all' || route.routeType === activeRouteType)
    .filter((route) => activeRiskLevel === 'all' || route.riskLevel === activeRiskLevel)
    .filter((route) => isFinitePoint(route.startLat, route.startLng) && isFinitePoint(route.endLat, route.endLng))) {
    const corridor = shippingCorridors[route.id] || [
      { lat: route.startLat, lng: route.startLng },
      { lat: route.endLat, lng: route.endLng },
    ]
    const signature = buildCorridorSignature(corridor)
    const existing = corridorMap.get(signature)

    if (existing) {
      existing.routeIds.push(route.id)
      existing.routeCount += 1
      continue
    }

    corridorMap.set(signature, {
      id: `shipping-path-${route.id}`,
      routeId: route.id,
      routeIds: [route.id],
      routeCount: 1,
      kind: 'shipping-route',
        _coords: corridor,
    })
  }

  return Array.from(corridorMap.values()).flatMap((route) => buildLayeredRoutePaths({
    id: route.id,
    kind: route.kind,
    coords: route._coords,
    family: 'shipping',
  }))
}

export function buildFlightRoutePathData(trails: any[], activeRouteType: string) {
  return (trails || [])
    .filter((trail) => trail.type === 'aircraftTrail')
    .filter(() => activeRouteType === 'all' || activeRouteType === 'air')
    .filter((trail) => trail.coords && trail.coords.length >= 2)
    .map((trail) => ({
      id: `flight-path-${trail.id}`,
      kind: 'air-route',
      _coords: trail.coords.map((coord) => ({
        lat: coord[1],
        lng: coord[0],
      })),
      _color: trail.color || routeColors.air.main,
      _stroke: 1.8,
      _dashAnimateTime: 18000,
    }))
}

export function buildAssignedAirRoutePathData(movingPoints: any[], airports: any[], activeRouteType: string) {
  if (!(activeRouteType === 'all' || activeRouteType === 'air')) return []

  const airportById = new Map(
    (airports || []).map((airport) => [airport.id, airport]),
  )
  const airportByName = new Map(
    (airports || []).map((airport) => [normalizeRouteName(airport.name), airport]),
  )

  return (movingPoints || [])
    .filter((point) => point.type === 'aircraft')
    .filter((point) => !point.onGround)
    .filter((point) => point.routeFromHubName && point.routeToHubName)
    .map((point) => {
      const fromAirport = airportById.get(point.routeFromHubId)
        || airportByName.get(normalizeRouteName(point.routeFromHubName))
      const toAirport = airportById.get(point.routeToHubId)
        || airportByName.get(normalizeRouteName(point.routeToHubName))
      if (!fromAirport || !toAirport) return null

      return {
        id: `assigned-air-path-${point.id}`,
        kind: 'assigned-air-route',
        _coords: [
          { lat: fromAirport.lat, lng: fromAirport.lng || fromAirport.lon },
          { lat: point.lat, lng: point.lon },
          { lat: toAirport.lat, lng: toAirport.lng || toAirport.lon },
        ],
        _color: routeColors.air.main,
        _stroke: 1.8,
        _dashAnimateTime: 18000,
      }
    })
    .filter(Boolean)
}

export function buildFixedAirArcData(airports: any[], activeRouteType: string) {
  if (!(activeRouteType === 'all' || activeRouteType === 'air')) return []

  const airportByName = new Map(
    (airports || []).map((a) => [String(a.iata || a.name || '').toUpperCase(), a]),
  )

  const arcs: any[] = []

  for (const [fromCode, toCode] of fixedAirRoutePairs) {
    const from = airportByName.get(fromCode)
    const to = airportByName.get(toCode)
    if (!from || !to) continue

    const routeId = `fixed-air-route-${fromCode}-${toCode}`
    const startLng = from.lng ?? from.lon
    const endLng = to.lng ?? to.lon
    const altitude = Math.max(0.18, computeArcAltitude(from.lat, startLng, to.lat, endLng))
    const initialGap = stableArcOffset(routeId) * 1.6

    arcs.push({
      id: `${routeId}-glow`,
      routeId,
      routeType: 'air',
      fromName: from.name || fromCode,
      toName: to.name || toCode,
      startLat: from.lat,
      startLng,
      endLat: to.lat,
      endLng,
      _cc: toRgba(routeColors.air.glow, 0.5),
      _arcAltitude: altitude,
      _arcStroke: 1.8,
      _arcDashLength: 1,
      _arcDashGap: 0,
      _arcDashAnimateTime: 0,
      _arcCurveResolution: 96,
    })

    arcs.push({
      id: `${routeId}-core`,
      routeId,
      routeType: 'air',
      fromName: from.name || fromCode,
      toName: to.name || toCode,
      startLat: from.lat,
      startLng,
      endLat: to.lat,
      endLng,
      _cc: toRgba(routeColors.air.main, 0.96),
      _arcAltitude: altitude,
      _arcStroke: 1.0,
      _arcDashLength: 1,
      _arcDashGap: 0,
      _arcDashAnimateTime: 0,
      _arcCurveResolution: 96,
    })

    arcs.push({
      id: `${routeId}-flow`,
      routeId,
      routeType: 'air',
      fromName: from.name || fromCode,
      toName: to.name || toCode,
      startLat: from.lat,
      startLng,
      endLat: to.lat,
      endLng,
      _cc: '#ffffff',
      _arcAltitude: altitude,
      _arcStroke: 0.72,
      _arcDashLength: 0.12,
      _arcDashGap: 0.92,
      _arcDashInitialGap: initialGap,
      _arcDashAnimateTime: 3800,
      _arcCurveResolution: 96,
    })
  }

  return arcs
}

export function buildFixedAirRouteData(airports: any[], activeRouteType: string) {
  if (!(activeRouteType === 'all' || activeRouteType === 'air')) return []

  const airportByName = new Map(
    (airports || []).map((a) => [String(a.iata || a.name || '').toUpperCase(), a]),
  )

  // 覆盖所有机场，确保每个机场至少有一条航线
  const fixedRoutes: [string, string][] = [
    // 亚太 hub 之间
    ['PVG', 'HKG'], ['PVG', 'NRT'], ['PVG', 'ICN'], ['PVG', 'SIN'],
    ['PVG', 'TPE'], ['PVG', 'BKK'], ['PVG', 'LAX'],
    ['HKG', 'SIN'], ['HKG', 'BKK'], ['HKG', 'TPE'], ['HKG', 'CAN'],
    ['HKG', 'NRT'], ['HKG', 'ICN'], ['HKG', 'SZX'],
    ['SIN', 'BKK'], ['SIN', 'DXB'], ['SIN', 'SYD'], ['SIN', 'NRT'],
    ['ICN', 'NRT'], ['ICN', 'LAX'], ['ICN', 'ORD'], ['ICN', 'PVG'],
    ['NRT', 'LAX'], ['NRT', 'ORD'], ['NRT', 'SIN'],
    ['TPE', 'NRT'], ['TPE', 'HKG'], ['TPE', 'LAX'],
    ['BKK', 'DXB'], ['BKK', 'SIN'], ['BKK', 'HKG'],
    ['CAN', 'SZX'], ['CAN', 'HKG'], ['CAN', 'PVG'], ['CAN', 'BKK'],
    ['SZX', 'HKG'], ['SZX', 'PVG'], ['SZX', 'SIN'],
    ['SYD', 'SIN'], ['SYD', 'LAX'], ['SYD', 'NRT'],

    // 跨太平洋 & 美洲
    ['LAX', 'JFK'], ['LAX', 'ORD'], ['LAX', 'ATL'], ['LAX', 'PVG'],
    ['JFK', 'LHR'], ['JFK', 'CDG'], ['JFK', 'FRA'], ['JFK', 'ORD'],
    ['ORD', 'JFK'], ['ORD', 'LAX'], ['ORD', 'ATL'],
    ['ATL', 'JFK'], ['ATL', 'LAX'], ['ATL', 'ORD'], ['ATL', 'LHR'],

    // 跨大西洋 & 欧洲
    ['LHR', 'CDG'], ['LHR', 'AMS'], ['LHR', 'FRA'], ['LHR', 'DXB'],
    ['LHR', 'JFK'], ['LHR', 'LAX'],
    ['CDG', 'AMS'], ['CDG', 'FRA'], ['CDG', 'DXB'], ['CDG', 'PVG'],
    ['AMS', 'FRA'], ['AMS', 'DXB'], ['AMS', 'PVG'],
    ['FRA', 'DXB'], ['FRA', 'DOH'], ['FRA', 'PVG'], ['FRA', 'SIN'],

    // 中东 & 南亚
    ['DXB', 'DOH'], ['DXB', 'BKK'], ['DXB', 'SIN'], ['DXB', 'LHR'],
    ['DXB', 'PVG'], ['DXB', 'NRT'],
    ['DOH', 'DXB'], ['DOH', 'SIN'], ['DOH', 'LHR'],
  ]

  const paths: any[] = []

  for (const [fromCode, toCode] of fixedRoutes) {
    const from = airportByName.get(fromCode)
    const to = airportByName.get(toCode)
    if (!from || !to) { continue }

    const coords = greatCirclePoints(from.lat, from.lng, to.lat, to.lng)
    const elevatedCoords = withAltitudeProfile(coords, 0.082, 0.018)

    paths.push(...buildLayeredRoutePaths({
      id: `fixed-air-route-${fromCode}-${toCode}`,
      kind: 'air-route',
      coords: elevatedCoords,
      family: 'air',
    }))
  }

  return paths
}

export function buildSelectedNodePayload(node: any) {
  return {
    id: node.id || '',
    _type: node._type,
    type: node._type,
    name: node.name || '',
    country: node.country || '',
    throughput: typeof node.throughput === 'number' ? node.throughput : 0,
    cargoVolume: typeof node.cargoVolume === 'number' ? node.cargoVolume : 0,
    iata: node.iata || '',
    riskLevel: node.riskLevel || 'unknown',
    description: node.description || '',
    metadata: node.metadata || {},
    top3Products: node.top3Products || '',
    top3Goods: node.top3Goods || '',
    portType: node.portType || '',
    throughput_mt: node.throughput_mt || 0,
  }
}

export function buildArcTooltip(route: any) {
  const routeLabel = route.routeType === 'shipping' ? 'Shipping' : 'Air'
  return `<div style="background:rgba(9,20,40,0.96);border:1px solid ${route._c};border-radius:8px;padding:8px 12px;color:#fff;font-size:12px;min-width:180px">
  <div style="font-weight:700;font-size:13px;color:${route._c}">${route.fromName} to ${route.toName}</div>
  <div style="color:#8899aa">${routeLabel} Route</div></div>`
}

function isFinitePoint(lat: number, lon: number) {
  return Number.isFinite(lat) && Number.isFinite(lon)
}




import { ref, onBeforeUnmount } from 'vue'
import { fetchLiveVessels, fetchTrafficTrails, fetchLiveAISVessels } from '../api/trafficApi'
import { fetchAircraftLive, fetchAircraftTrails } from '../api/aircraftApi'
import {
  toMovingPoints as toAircraftPoints,
  toTrailDataArray as toAircraftTrails,
} from '../adapters/aircraftTrafficAdapter'

export interface TrafficMovingPoint {
  id: string
  type: 'aircraft' | 'vessel'
  lat: number
  lon: number
  name: string
  callsign?: string
  speed?: number
  heading?: number
  routeHeading?: number
  altitude?: number
  onGround?: boolean
  isCargoCandidate?: boolean
  vesselType?: string
  state?: string
  pointColor: string
  pointAlt?: number
  pointRadius: number
  label?: string
}

export interface TrafficTrailData {
  id: string
  type: 'aircraftTrail' | 'vesselTrail'
  objectName?: string
  coords: [number, number][]
  color?: string
}

function getVesselTypeColor(vesselType?: string) {
  const type = String(vesselType || '').toLowerCase()
  if (type.includes('tanker')) return '#ff9f43'
  if (type.includes('passenger')) return '#4ecdc4'
  if (type.includes('special') || type.includes('service')) return '#a29bfe'
  if (type.includes('cargo') || type.includes('container') || type.includes('bulk')) return '#2ed573'
  return '#5dade2'
}

export function useTrafficService() {
  const movingPoints = ref<TrafficMovingPoint[]>([])
  const trails = ref<TrafficTrailData[]>([])
  const isConnected = ref(false)
  const lastUpdated = ref('')

  let aircraftTimer: ReturnType<typeof setInterval> | null = null
  let aircraftTrailTimer: ReturnType<typeof setInterval> | null = null
  let vesselTimer: ReturnType<typeof setInterval> | null = null
  let trailTimer: ReturnType<typeof setInterval> | null = null

  async function refreshAircraft() {
    try {
      const data = await fetchAircraftLive()
      if (!data.aircraft?.length) return

      const aircraftPoints = toAircraftPoints(data.aircraft).map((point) => ({
        id: point.id,
        type: 'aircraft' as const,
        lat: point.lat,
        lon: point.lon,
        name: point.name,
        callsign: point.callsign,
        speed: point.speed,
        heading: point.heading,
        routeHeading: point.routeHeading,
        altitude: point.altitude,
        onGround: point.onGround,
        isCargoCandidate: point.isCargoCandidate,
        routeId: point.routeId,
        routeFromHubId: point.routeFromHubId,
        routeToHubId: point.routeToHubId,
        routeFromHubName: point.routeFromHubName,
        routeToHubName: point.routeToHubName,
        routeProgress: point.routeProgress,
        routeDirection: point.routeDirection,
        pointColor: point.pointColor,
        pointAlt: point.pointAlt,
        pointRadius: point.pointRadius,
        label: point.label,
      }))

      const vesselPoints = movingPoints.value.filter((point) => point.type === 'vessel')
      movingPoints.value = [...aircraftPoints, ...vesselPoints]
      lastUpdated.value = data.updatedAt
      isConnected.value = true
    } catch {
      // keep existing display state
    }
  }

  async function refreshAircraftTrails() {
    try {
      const data = await fetchAircraftTrails()
      if (!data.trails?.length) return

      const aircraftTrails = toAircraftTrails(data.trails)
        .map((trail) => ({
          id: trail.id,
          type: 'aircraftTrail' as const,
          objectName: trail.objectName,
          coords: trail.coords,
          color: trail.color,
        }))
        .filter((trail) => trail.coords.length >= 2)

      const vesselTrails = trails.value.filter((trail) => trail.type === 'vesselTrail')
      trails.value = [...aircraftTrails, ...vesselTrails]
    } catch {
      // keep existing display state
    }
  }

  async function refreshVessels() {
    try {
      const aisVessels = await fetchLiveAISVessels()
      if (aisVessels) {
        if (!aisVessels.length) return

        const aircraftPoints = movingPoints.value.filter((point) => point.type === 'aircraft')
        movingPoints.value = [
          ...aircraftPoints,
          ...aisVessels.map((vessel) => ({
            id: vessel.id,
            type: 'vessel' as const,
            lat: vessel.lat,
            lon: vessel.lon,
            name: vessel.name || vessel.hubName || 'Unknown',
            speed: vessel.speed,
            heading: vessel.course,
            vesselType: vessel.vesselType,
            state: vessel.state,
            pointColor: getVesselTypeColor(vessel.vesselType),
            pointRadius: 0.1,
            label: vessel.name || '',
          })),
        ]
        lastUpdated.value = new Date().toISOString()
        isConnected.value = true
        return
      }
    } catch {
      // fall through to legacy endpoint only when the live endpoint itself fails
    }

    try {
      const data = await fetchLiveVessels()
      if (!data.vessels?.length) return

      const aircraftPoints = movingPoints.value.filter((point) => point.type === 'aircraft')
      movingPoints.value = [
        ...aircraftPoints,
          ...data.vessels.map((vessel) => ({
            id: vessel.id,
            type: 'vessel' as const,
            lat: vessel.lat,
            lon: vessel.lon,
          name: vessel.name || vessel.hubName,
            speed: vessel.speed,
            heading: vessel.course,
            vesselType: vessel.vesselType,
            state: vessel.state,
            pointColor: getVesselTypeColor(vessel.vesselType),
            pointRadius: 0.1,
            label: vessel.name || '',
          })),
        ]
      lastUpdated.value = data.updatedAt
      isConnected.value = true
    } catch {
      // keep existing display state
    }
  }

  async function refreshTrails() {
    try {
      const data = await fetchTrafficTrails()
      if (!data.trails?.length) return

      const vesselTrails = data.trails
        .filter((trail) => trail.type === 'vesselTrail')
        .map((trail) => ({
          id: trail.id,
          type: 'vesselTrail' as const,
          objectName: trail.objectName,
          coords: trail.coords || [],
          color: '#7bed9f',
        }))
        .filter((trail) => trail.coords.length >= 2)

      const aircraftTrails = trails.value.filter((trail) => trail.type === 'aircraftTrail')
      trails.value = [...aircraftTrails, ...vesselTrails]
    } catch {
      // keep existing display state
    }
  }

  function startPolling() {
    stopPolling()
    refreshAircraft()
    refreshAircraftTrails()
    refreshVessels()
    refreshTrails()

    aircraftTimer = setInterval(refreshAircraft, 60_000)
    aircraftTrailTimer = setInterval(refreshAircraftTrails, 60_000)
    vesselTimer = setInterval(refreshVessels, 600_000)
    trailTimer = setInterval(refreshTrails, 300_000)
  }

  function stopPolling() {
    if (aircraftTimer) clearInterval(aircraftTimer)
    if (aircraftTrailTimer) clearInterval(aircraftTrailTimer)
    if (vesselTimer) clearInterval(vesselTimer)
    if (trailTimer) clearInterval(trailTimer)
    aircraftTimer = null
    aircraftTrailTimer = null
    vesselTimer = null
    trailTimer = null
  }

  onBeforeUnmount(() => stopPolling())

  return {
    movingPoints,
    trails,
    isConnected,
    lastUpdated,
    startPolling,
    stopPolling,
    refreshAircraft,
    refreshAircraftTrails,
    refreshVessels,
    refreshTrails,
  }
}

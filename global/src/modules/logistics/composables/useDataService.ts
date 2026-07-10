import { ref, onMounted, onBeforeUnmount } from 'vue'
import {
  fetchFlightsLatest,
  fetchGlobalEntities,
  fetchSummary,
  fetchVesselsLatest,
} from '../api/globalApi'
import { adaptEntities } from '../adapters/globalDataAdapter'
import type { ApiMovingObject, ApiSummary } from '../api/globalApi'
import type { AdaptedData } from '../adapters/globalDataAdapter'

export function useDataService() {
  const adaptedData = ref<AdaptedData>({
    ports: [],
    airports: [],
    routes: [],
    movingPoints: [],
  })

  const summary = ref<ApiSummary | null>(null)
  const isBackendConnected = ref(false)
  const lastUpdated = ref('')

  let flightTimer: ReturnType<typeof setInterval> | null = null
  let vesselTimer: ReturnType<typeof setInterval> | null = null
  let riskTimer: ReturnType<typeof setInterval> | null = null
  let refreshTimer: ReturnType<typeof setInterval> | null = null
  let entityTimer: ReturnType<typeof setInterval> | null = null
  let entityWarmTimer: ReturnType<typeof setTimeout> | null = null

  let latestFlights: ApiMovingObject[] = []
  let latestVessels: ApiMovingObject[] = []

  async function loadEntities() {
    try {
      const entities = await fetchGlobalEntities()
      const adapted = adaptEntities(entities)
      adapted.movingPoints = [
        ...mapFlightPoints(latestFlights),
        ...mapVesselPoints(latestVessels),
      ]
      adaptedData.value = adapted
      lastUpdated.value = entities.updatedAt
      isBackendConnected.value = true
      console.info('[useDataService] Globe data loaded:', {
        ports: adapted.ports.length,
        airports: adapted.airports.length,
        routes: adapted.routes.length,
        moving: adapted.movingPoints.length,
      })
    } catch {
      console.warn('[useDataService] Failed to load entities')
    }
  }

  async function refreshFlights() {
    try {
      latestFlights = await fetchFlightsLatest()
    } catch {
      latestFlights = []
    }
  }

  async function refreshVessels() {
    try {
      latestVessels = await fetchVesselsLatest()
    } catch {
      latestVessels = []
    }
  }

  async function refreshAllMoving() {
    await Promise.all([refreshFlights(), refreshVessels()])
    adaptedData.value = {
      ...adaptedData.value,
      movingPoints: [
        ...mapFlightPoints(latestFlights),
        ...mapVesselPoints(latestVessels),
      ],
    }
  }

  async function loadSummary() {
    try {
      summary.value = await fetchSummary()
    } catch {
      summary.value = null
    }
  }

  function startPolling() {
    stopPolling()
    flightTimer = setInterval(refreshFlights, 60_000)
    vesselTimer = setInterval(refreshVessels, 300_000)
    riskTimer = setInterval(() => {}, 600_000)
    refreshTimer = setInterval(refreshAllMoving, 30_000)
    entityTimer = setInterval(loadEntities, 600_000)
    entityWarmTimer = setTimeout(loadEntities, 15_000)
  }

  function stopPolling() {
    if (flightTimer) clearInterval(flightTimer)
    if (vesselTimer) clearInterval(vesselTimer)
    if (riskTimer) clearInterval(riskTimer)
    if (refreshTimer) clearInterval(refreshTimer)
    if (entityTimer) clearInterval(entityTimer)
    if (entityWarmTimer) clearTimeout(entityWarmTimer)
    flightTimer = null
    vesselTimer = null
    riskTimer = null
    refreshTimer = null
    entityTimer = null
    entityWarmTimer = null
  }

  onMounted(async () => {
    await loadEntities()
    startPolling()
  })

  onBeforeUnmount(() => {
    stopPolling()
  })

  return {
    adaptedData,
    summary,
    isBackendConnected,
    lastUpdated,
    loadEntities,
    refreshFlights,
    refreshVessels,
    refreshAllMoving,
    loadSummary,
  }
}

function mapFlightPoints(flights: ApiMovingObject[]) {
  return flights.map((flight) => ({
    id: flight.id,
    type: flight.type,
    name: flight.name,
    lat: flight.lat,
    lon: flight.lon,
    speed: flight.speed,
    course: flight.course,
    altitude: flight.altitude,
    observedAt: flight.observedAt,
    metadata: flight.metadata,
    pointColor: '#ffd93d',
    pointAlt: 0.5,
    pointRadius: 0.12,
  }))
}

function mapVesselPoints(vessels: ApiMovingObject[]) {
  return vessels.map((vessel) => ({
    id: vessel.id,
    type: vessel.type,
    name: vessel.name,
    lat: vessel.lat,
    lon: vessel.lon,
    speed: vessel.speed,
    course: vessel.course,
    observedAt: vessel.observedAt,
    metadata: vessel.metadata,
    pointColor: '#7bed9f',
    pointAlt: 0.01,
    pointRadius: 0.15,
  }))
}

import { ref, watch } from 'vue'
import { fetchAircraftSummary, fetchAircraftNearbySummary } from '../api/aircraftApi'
import { fetchNodeDetail, fetchTrafficSummaryByHub } from '../api/nodeApi'

function normalizeHubName(value: any) {
  return String(value || '')
    .toLowerCase()
    .replace(/\b(port of|port|harbor|harbour|airport|terminal)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, '')
}

function buildTrafficFallback(node: any) {
  const liveTraffic = node?.metadata?.liveTraffic
  if (!liveTraffic) return null

  const topVesselTypes = Array.isArray(liveTraffic.topVesselTypes)
    ? liveTraffic.topVesselTypes
    : Object.entries(liveTraffic.typeBreakdown || {})
      .sort((left: any, right: any) => right[1] - left[1])
      .slice(0, 4)
      .map(([type, count]) => ({ type, count }))

  return {
    hubId: node.id,
    hubName: node.name,
    activeVessels: liveTraffic.totalVessels ?? 0,
    underway: Math.max(
      0,
      (liveTraffic.totalVessels ?? 0)
        - (liveTraffic.berthed ?? 0)
        - (liveTraffic.anchored ?? 0)
        - (liveTraffic.approaching ?? 0),
    ),
    anchored: liveTraffic.anchored ?? 0,
    berthed: liveTraffic.berthed ?? 0,
    approaching: liveTraffic.approaching ?? 0,
    topVesselTypes,
    updatedAt: liveTraffic.updatedAt || null,
  }
}

export function useNodeDetail(nodeRef: any, routeRef: any) {
  const detail = ref(null)
  const loading = ref(false)
  const trafficCount = ref(null)
  const trafficFailed = ref(false)
  const airportAircraftSummary = ref(null)
  const nearbyAircraftDetails = ref(null)
  const adbAircraftLoading = ref(false)

  async function loadNodeDetail(node: any) {
    if (!node?.id) {
      reset()
      return
    }

    loading.value = true
    trafficFailed.value = false

    try {
      const [detailData, trafficSummaryData, aircraftSummaryData] = await Promise.all([
        fetchNodeDetail(node.id),
        fetchTrafficSummaryByHub(),
        fetchAircraftSummary(),
      ])

      // Load ADS-B nearby aircraft separately (don't block the main detail)
      loadNearbyAircraft(node.name)

      detail.value = detailData && !detailData.error ? detailData : null

      const summaries = Array.isArray(trafficSummaryData?.summary) ? trafficSummaryData.summary : []
      const normalizedNodeName = normalizeHubName(node.name)
      const matchedSummary = summaries.find((summary) => (
        summary.hubId === node.id
        || normalizeHubName(summary.hubName) === normalizedNodeName
      )) || null
      const fallbackTraffic = buildTrafficFallback(node)

      if (matchedSummary && fallbackTraffic && (matchedSummary.activeVessels ?? 0) === 0 && (fallbackTraffic.activeVessels ?? 0) > 0) {
        trafficCount.value = {
          ...matchedSummary,
          ...fallbackTraffic,
        }
      } else {
        trafficCount.value = matchedSummary || fallbackTraffic
      }

      const airportSummaries = Array.isArray(aircraftSummaryData?.summary) ? aircraftSummaryData.summary : []
      const nodeCode = String(node.iata || node.code || '').toLowerCase()
      const aircraftSummary = airportSummaries.find((summary) => (
        summary.hubId === node.id
        || String(summary.hubCode || '').toLowerCase() === nodeCode
        || normalizeHubName(summary.hubName) === normalizedNodeName
      ))

      airportAircraftSummary.value = aircraftSummary
        ? {
            activeAircraft: aircraftSummary.activeAircraft || 0,
            aircraftNearHubCount: aircraftSummary.aircraftNearHubCount || 0,
            cargoCandidates: aircraftSummary.cargoAircraftCandidates || 0,
            supportedRoutesCount: aircraftSummary.supportedRoutesCount || 0,
            connectedAirportsCount: aircraftSummary.connectedAirportsCount || 0,
            connectedAirports: aircraftSummary.connectedAirports || [],
            topCargoCategories: aircraftSummary.topCargoCategories || [],
          }
        : null
    } catch {
      const fallbackTraffic = buildTrafficFallback(node)
      trafficFailed.value = !fallbackTraffic
      detail.value = null
      trafficCount.value = fallbackTraffic
      airportAircraftSummary.value = null
    } finally {
      loading.value = false
    }
  }

  function reset() {
    detail.value = null
    trafficCount.value = null
    airportAircraftSummary.value = null
    trafficFailed.value = false
  }

  async function loadNearbyAircraft(nodeName: string) {
    if (!nodeName) return
    adbAircraftLoading.value = true
    try {
      const data = await fetchAircraftNearbySummary()
      const airports = data?.airports || []
      const normalizedName = normalizeHubName(nodeName)
      const matched = airports.find((ap) => normalizeHubName(ap.hubName) === normalizedName) || null
      nearbyAircraftDetails.value = matched
    } catch {
      nearbyAircraftDetails.value = null
    } finally {
      adbAircraftLoading.value = false
    }
  }
  watch(nodeRef, (node) => {
    if (node?.id) {
      loadNodeDetail(node)
      return
    }
    reset()
  })

  watch(routeRef, (route) => {
    if (route) {
      detail.value = null
    }
  })

  return {
    detail,
    loading,
    trafficCount,
    trafficFailed,
    airportAircraftSummary,
    nearbyAircraftDetails,
    adbAircraftLoading,
    loadNodeDetail,
  }
}

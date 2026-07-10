import { defineStore } from 'pinia'
import { ref, computed } from 'vue'

export const useLogisticsStore = defineStore('logistics', () => {
  const selectedNode = ref(null)
  const selectedRoute = ref(null)
  const activeRouteType = ref('all')
  const activeRiskLevel = ref('all')

  function setSelectedNode(node) {
    selectedNode.value = node
    selectedRoute.value = null
  }

  function setSelectedRoute(route) {
    selectedRoute.value = route
    selectedNode.value = null
  }

  function setActiveRouteType(type) {
    activeRouteType.value = type
  }

  function setActiveRiskLevel(level) {
    activeRiskLevel.value = level
  }

  const displayInfo = computed(() => {
    if (selectedNode.value) {
      const node = selectedNode.value
      const name = node.name || ''
      const country = node.country || ''

      if (node._type === 'port' || node.type === 'port') {
        const throughput = node.throughput || node.metadata?.throughput || 0
        const exports_ = Math.round(throughput * 0.48)
        const imports_ = throughput - exports_
        const liveTraffic = node.metadata?.liveTraffic || null
        const vesselsInPort = typeof liveTraffic?.totalVessels === 'number'
          ? liveTraffic.totalVessels
          : Math.round(throughput * 2.3 + 5)
        const vesselTypes = Array.isArray(liveTraffic?.topVesselTypes) && liveTraffic.topVesselTypes.length
          ? liveTraffic.topVesselTypes.map((item) => `${item.type}:${item.count}`).join(', ')
          : 'N/A'

        return {
          title: name,
          subtitle: country,
          type: 'Port',
          details: [
            { label: 'Total Throughput', value: `${throughput.toLocaleString()}K TEU` },
            { label: 'Exports', value: `${exports_.toLocaleString()}K TEU` },
            { label: 'Imports', value: `${imports_.toLocaleString()}K TEU` },
            { label: 'In-port Vessels', value: `${vesselsInPort}` },
            { label: 'Vessel Types', value: vesselTypes },
          ],
        }
      }

      if (node._type === 'airport' || node.type === 'airport') {
        const iata = node.iata || node.metadata?.iata || ''
        const cargoVolume = node.cargoVolume || node.metadata?.cargoVolume || 0
        const exports_ = Math.round(cargoVolume * 0.45)
        const imports_ = cargoVolume - exports_

        return {
          title: name,
          subtitle: iata ? `${country} (${iata})` : country,
          type: 'Airport',
          details: [
            { label: 'Total Cargo', value: `${cargoVolume.toLocaleString()}K tons` },
            { label: 'Exports', value: `${exports_.toLocaleString()}K tons` },
            { label: 'Imports', value: `${imports_.toLocaleString()}K tons` },
          ],
        }
      }
    }

    if (selectedRoute.value) {
      const route = selectedRoute.value
      const routeTypeLabel = route.routeType === 'shipping' ? 'Shipping' : 'Air'
      const activeVessels = route.metadata?.activeVessels
      const dominantTypes = route.metadata?.typeBreakdown
        ? Object.entries(route.metadata.typeBreakdown)
          .sort((left, right) => right[1] - left[1])
          .slice(0, 3)
          .map(([type, count]) => `${type}:${count}`)
          .join(', ')
        : ''

      return {
        title: `${route.fromName} to ${route.toName}`,
        subtitle: routeTypeLabel,
        type: route.routeType === 'shipping' ? 'Shipping Route' : 'Air Route',
        details: [
          { label: 'Volume', value: `${route.volume.toLocaleString()}K units` },
          ...(typeof activeVessels === 'number' ? [{ label: 'Active Vessels', value: `${activeVessels}` }] : []),
          ...(dominantTypes ? [{ label: 'Vessel Types', value: dominantTypes }] : []),
          { label: 'Delay Index', value: Number(route.delayIndex || 0).toFixed(1) },
          { label: 'Risk Level', value: String(route.riskLevel || '').toUpperCase() },
        ],
      }
    }

    return null
  })

  return {
    selectedNode,
    selectedRoute,
    activeRouteType,
    activeRiskLevel,
    displayInfo,
    setSelectedNode,
    setSelectedRoute,
    setActiveRouteType,
    setActiveRiskLevel,
  }
})

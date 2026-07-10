import { computed } from 'vue'
import staticPorts from '../data/coordinates/ports.json'
import staticAirports from '../data/coordinates/airports.json'
import staticRoutes from '../data/routes/routes.json'
import tradeFlows from '../data/routes/trade_flows.json'
import { useDataService } from './useDataService'
import { useTrafficService } from './useTrafficService'
import { computeGlobalKpis, computeMetricCards } from '../utils/dashboardMetrics'

export function useDashboardData() {
  const dataService = useDataService()
  const trafficService = useTrafficService()

  const availablePorts = computed(() => (
    dataService.adaptedData.value.ports.length > 0
      ? dataService.adaptedData.value.ports
      : staticPorts
  ))

  const availableAirports = computed(() => (
    dataService.adaptedData.value.airports.length > 0
      ? dataService.adaptedData.value.airports
      : staticAirports
  ))

  const availableRoutes = computed(() => (
    dataService.adaptedData.value.routes.length > 0
      ? dataService.adaptedData.value.routes
      : staticRoutes
  ))

  const globalKpis = computed(() => (
    computeGlobalKpis(availableRoutes.value, availablePorts.value, availableAirports.value)
  ))

  const metricCards = computed(() => (
    computeMetricCards(availableRoutes.value, availablePorts.value, availableAirports.value)
  ))

  return {
    dataService,
    trafficService,
    tradeFlows,
    availablePorts,
    availableAirports,
    availableRoutes,
    globalKpis,
    metricCards,
  }
}

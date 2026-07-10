<template>
  <div class="panel chart-card fade-in node-detail-panel">
    <div v-if="loading" class="panel-loading">
      <div class="spinner"></div>
      <span class="loading-text">Loading details...</span>
    </div>

    <div v-else-if="!node && !route" class="panel-empty">
      <span class="empty-text">Click a node on the globe for detailed data</span>
    </div>

    <div v-else-if="route" class="detail-wrapper">
      <div class="panel-title">Route Detail</div>
      <div class="detail-content">
        <div class="md-row">
          <span class="md-label">Route Type</span>
          <span class="md-value">{{ route.routeType === 'shipping' ? 'Shipping' : 'Air' }}</span>
        </div>
        <div class="md-row">
          <span class="md-label">From</span>
          <span class="md-value">{{ route.fromName }}</span>
        </div>
        <div class="md-row">
          <span class="md-label">To</span>
          <span class="md-value">{{ route.toName }}</span>
        </div>
        <div class="md-row">
          <span class="md-label">Volume</span>
          <span class="md-value">{{ Number(route.volume || 0).toLocaleString() }} K</span>
        </div>
        <div class="md-row" v-if="typeof route.metadata?.activeVessels === 'number'">
          <span class="md-label">Active Vessels</span>
          <span class="md-value">{{ route.metadata.activeVessels }}</span>
        </div>
        <div class="md-row" v-if="route.metadata?.typeBreakdown && Object.keys(route.metadata.typeBreakdown).length">
          <span class="md-label">Vessel Types</span>
          <div class="md-value md-value-multiline" style="font-size:11px">
            <div
              v-for="entry in Object.entries(route.metadata.typeBreakdown).sort((left, right) => right[1] - left[1]).slice(0, 3)"
              :key="entry[0]"
              class="cargo-cat-row"
            >
              <span class="cargo-cat-name">{{ entry[0] }}</span>
              <span class="cargo-cat-count">{{ entry[1] }}</span>
            </div>
          </div>
        </div>
        <div class="md-row">
          <span class="md-label">Delay Index</span>
          <span class="md-value">{{ (route.delayIndex || 0).toFixed(1) }}</span>
        </div>
        <div class="md-row" v-if="route.riskLevel">
          <span class="md-label">Risk Level</span>
          <span class="md-value">
            <span class="risk-badge" :class="'risk-' + (route.riskLevel || 'unknown')">{{ (route.riskLevel || '').toUpperCase() }}</span>
          </span>
        </div>
      </div>
    </div>

    <div v-else-if="detail" class="detail-wrapper">
      <div class="panel-title">{{ isPort ? 'Port Details' : 'Airport Details' }}</div>
      <div class="detail-content">
        <div class="md-row">
          <span class="md-label">Country</span>
          <span class="md-value">{{ detail.country || node.country || '-' }}</span>
        </div>
        <div class="md-row" v-if="isPort && detail.throughput_mt">
          <span class="md-label">Mass Throughput</span>
          <span class="md-value">{{ Number(detail.throughput_mt).toLocaleString() }} Mt</span>
        </div>
        <div class="md-row" v-if="detail.portType">
          <span class="md-label">Port Type</span>
          <span class="md-value">{{ detail.portType }}</span>
        </div>
        <div class="md-row" v-if="isAirport && detail.iata">
          <span class="md-label">IATA Code</span>
          <span class="md-value">{{ detail.iata }}</span>
        </div>
        <div class="md-row" v-if="isPort && detail.top3Products">
          <span class="md-label">Top 3 Products</span>
          <span class="md-value md-value-multiline">{{ detail.top3Products }}</span>
        </div>
        <div class="md-row" v-if="isAirport && detail.top3Goods">
          <span class="md-label">Top 3 Goods</span>
          <span class="md-value md-value-multiline">{{ detail.top3Goods }}</span>
        </div>
        <div class="md-row" v-if="detail.description && detail.description !== node.description">
          <span class="md-label">Description</span>
          <span class="md-value md-value-multiline">{{ detail.description }}</span>
        </div>
        <div class="md-row" v-if="airportAircraftSummary">
          <span class="md-label">Route Aircraft</span>
          <span class="md-value" style="font-size:11px">
            {{ airportAircraftSummary.activeAircraft }} ({{ airportAircraftSummary.cargoCandidates }} cargo)
          </span>
        </div>
        <div class="md-row" v-if="airportAircraftSummary">
          <span class="md-label">Aircraft Near Hub</span>
          <span class="md-value" style="font-size:11px">{{ airportAircraftSummary.aircraftNearHubCount }}</span>
        </div>
        <div class="md-row" v-if="airportAircraftSummary">
          <span class="md-label">Supported Routes</span>
          <span class="md-value" style="font-size:11px">
            {{ airportAircraftSummary.supportedRoutesCount }} routes / {{ airportAircraftSummary.connectedAirportsCount }} airports
          </span>
        </div>
        <div class="md-row" v-if="airportAircraftSummary?.topCargoCategories?.length">
          <span class="md-label">Cargo Categories</span>
          <div class="md-value md-value-multiline" style="font-size:11px">
            <div v-for="category in airportAircraftSummary.topCargoCategories.slice(0, 3)" :key="category.category" class="cargo-cat-row">
              <span class="cargo-cat-name">{{ category.category }}</span>
              <span class="cargo-cat-count">{{ category.count ?? 0 }}</span>
            </div>
          </div>
        </div>
        <div class="md-row" v-if="trafficCount">
          <span class="md-label">Vessel Traffic</span>
          <span class="md-value" style="font-size:11px">{{ trafficCount.activeVessels ?? 0 }}</span>
        </div>
        <div class="md-row" v-if="trafficCount?.topVesselTypes?.length">
          <span class="md-label">Nearby Types</span>
          <div class="md-value md-value-multiline" style="font-size:11px">
            <div v-for="item in trafficCount.topVesselTypes.slice(0, 3)" :key="item.type" class="cargo-cat-row">
              <span class="cargo-cat-name">{{ item.type }}</span>
              <span class="cargo-cat-count">{{ item.count ?? 0 }}</span>
            </div>
          </div>
        </div>
        <div class="md-row" v-else-if="trafficFailed">
          <span class="md-label">Current Traffic</span>
          <span class="md-value no-permit">Unavailable</span>
        </div>
        <div class="md-row" v-if="node.riskLevel">
          <span class="md-label">Risk Level</span>
          <span class="md-value">
            <span class="risk-badge" :class="'risk-' + (node.riskLevel || 'unknown')">{{ (node.riskLevel || '').toUpperCase() }}</span>
          </span>
        </div>
      </div>
    </div>

    <div v-else class="detail-wrapper">
      <div class="panel-title">{{ isPort ? 'Port' : 'Airport' }} Details</div>
      <div class="detail-content">
        <div class="md-row">
          <span class="md-label">Country</span>
          <span class="md-value">{{ node.country || '-' }}</span>
        </div>
        <div class="md-row" v-if="isPort && (node.throughput_mt || node.metadata?.throughput_mt)">
          <span class="md-label">Mass Throughput</span>
          <span class="md-value">{{ Number(node.throughput_mt || node.metadata?.throughput_mt || 0).toLocaleString() }} Mt</span>
        </div>
        <div class="md-row" v-if="isAirport && node.iata">
          <span class="md-label">IATA Code</span>
          <span class="md-value">{{ node.iata }}</span>
        </div>
        <div class="md-row" v-if="node.top3Products">
          <span class="md-label">Top 3 Products</span>
          <span class="md-value md-value-multiline">{{ node.top3Products }}</span>
        </div>
        <div class="md-row" v-if="node.top3Goods">
          <span class="md-label">Top 3 Goods</span>
          <span class="md-value md-value-multiline">{{ node.top3Goods }}</span>
        </div>
        <div class="md-row" v-if="node.description">
          <span class="md-label">Description</span>
          <span class="md-value md-value-multiline">{{ node.description }}</span>
        </div>
        <div class="md-row" v-if="airportAircraftSummary">
          <span class="md-label">Route Aircraft</span>
          <span class="md-value" style="font-size:11px">
            {{ airportAircraftSummary.activeAircraft }} ({{ airportAircraftSummary.cargoCandidates }} cargo)
          </span>
        </div>
        <div class="md-row" v-if="airportAircraftSummary">
          <span class="md-label">Aircraft Near Hub</span>
          <span class="md-value" style="font-size:11px">{{ airportAircraftSummary.aircraftNearHubCount }}</span>
        </div>
        <div class="md-row" v-if="airportAircraftSummary">
          <span class="md-label">Supported Routes</span>
          <span class="md-value" style="font-size:11px">
            {{ airportAircraftSummary.supportedRoutesCount }} routes / {{ airportAircraftSummary.connectedAirportsCount }} airports
          </span>
        </div>
        <div class="md-row" v-if="airportAircraftSummary?.topCargoCategories?.length">
          <span class="md-label">Cargo Categories</span>
          <div class="md-value md-value-multiline" style="font-size:11px">
            <div v-for="category in airportAircraftSummary.topCargoCategories.slice(0, 3)" :key="category.category" class="cargo-cat-row">
              <span class="cargo-cat-name">{{ category.category }}</span>
              <span class="cargo-cat-count">{{ category.count ?? 0 }}</span>
            </div>
          </div>
        </div>
        <div class="md-row" v-if="trafficCount">
          <span class="md-label">Vessel Traffic</span>
          <span class="md-value" style="font-size:11px">{{ trafficCount.activeVessels ?? 0 }}</span>
        </div>
        <div class="md-row" v-if="trafficCount?.topVesselTypes?.length">
          <span class="md-label">Nearby Types</span>
          <div class="md-value md-value-multiline" style="font-size:11px">
            <div v-for="item in trafficCount.topVesselTypes.slice(0, 3)" :key="item.type" class="cargo-cat-row">
              <span class="cargo-cat-name">{{ item.type }}</span>
              <span class="cargo-cat-count">{{ item.count ?? 0 }}</span>
            </div>
          </div>
        </div>
        <div class="md-row" v-else-if="trafficFailed">
          <span class="md-label">Current Traffic</span>
          <span class="md-value no-permit">Unavailable</span>
        </div>
                <div class="md-row" v-if="isAirport && nearbyAircraftDetails">
          <span class="md-label">ADS-B (100nm)</span>
          <span class="md-value" style="font-size:11px">{{ nearbyAircraftDetails.totalNearby }} aircraft</span>
        </div>
        <div class="md-row" v-if="isAirport && nearbyAircraftDetails?.aircraftTypes?.length">
          <span class="md-label">Nearby Types</span>
          <div class="md-value md-value-multiline" style="font-size:11px">
            <div v-for="item in nearbyAircraftDetails.aircraftTypes.slice(0, 6)" :key="item.type" class="cargo-cat-row">
              <span class="cargo-cat-name">{{ item.type || 'Unknown' }}</span>
              <span class="cargo-cat-count">{{ item.count }}</span>
            </div>
          </div>
        </div>
        <div class="md-row" v-else-if="isAirport && !nearbyAircraftDetails && !adbAircraftLoading">
          <span class="md-label">ADS-B (100nm)</span>
          <span class="md-value no-permit">Unavailable</span>
        </div><div class="md-row" v-if="node.riskLevel">
          <span class="md-label">Risk Level</span>
          <span class="md-value">
            <span class="risk-badge" :class="'risk-' + (node.riskLevel || 'unknown')">{{ (node.riskLevel || '').toUpperCase() }}</span>
          </span>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useLogisticsStore } from '../../storage/logisticsStore.js'
import { useNodeDetail } from '../../composables/useNodeDetail'

const store = useLogisticsStore()
const node = computed(() => store.selectedNode)
const route = computed(() => store.selectedRoute)
const isPort = computed(() => node.value?._type === 'port' || node.value?.type === 'port')
const isAirport = computed(() => node.value?._type === 'airport' || node.value?.type === 'airport')
const {
  detail,
  loading,
  trafficCount,
  trafficFailed,
  airportAircraftSummary,
  nearbyAircraftDetails,
  adbAircraftLoading,
} = useNodeDetail(node, route)
</script>

<style scoped>
.node-detail-panel {
  min-height: 0;
  overflow-y: auto;
}
.detail-wrapper {
  height: 100%;
  display: flex;
  flex-direction: column;
}
.panel-title {
  color: #81a1c1;
  font-size: 13px;
  font-weight: 600;
  margin-bottom: 10px;
  letter-spacing: 0.04em;
  flex-shrink: 0;
}
.detail-content {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.md-row {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  padding: 4px 0;
  border-bottom: 1px solid rgba(78, 106, 141, 0.25);
  gap: 8px;
}
.md-label {
  color: #81a1c1;
  font-size: 12px;
  white-space: nowrap;
  flex-shrink: 0;
}
.md-value {
  color: #fff;
  font-size: 12px;
  font-weight: 500;
  text-align: right;
  word-break: break-word;
  max-width: 65%;
}
.md-value-multiline {
  text-align: left;
  max-width: 100%;
}
.no-permit {
  color: #ff6644 !important;
  font-size: 11px;
}
.cargo-cat-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  padding: 2px 0;
}
.cargo-cat-name {
  color: #ffd93d;
  font-size: 10px;
  flex: 1;
}
.cargo-cat-count {
  color: #81a1c1;
  font-size: 10px;
  font-weight: 600;
  background: rgba(129, 161, 193, 0.15);
  padding: 0 6px;
  border-radius: 8px;
}
.risk-badge {
  display: inline-block;
  padding: 1px 8px;
  border-radius: 3px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.03em;
}
.risk-low {
  background: rgba(68, 255, 136, 0.15);
  color: #44ff88;
  border: 1px solid rgba(68, 255, 136, 0.3);
}
.risk-medium {
  background: rgba(255, 170, 68, 0.15);
  color: #ffaa44;
  border: 1px solid rgba(255, 170, 68, 0.3);
}
.risk-high {
  background: rgba(255, 50, 50, 0.15);
  color: #ff6644;
  border: 1px solid rgba(255, 50, 50, 0.3);
}
.risk-unknown {
  background: rgba(129, 161, 193, 0.15);
  color: #81a1c1;
  border: 1px solid rgba(129, 161, 193, 0.3);
}
.panel-empty, .panel-loading {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 80px;
}
.empty-text {
  color: #4e6a8d;
  font-size: 12px;
  text-align: center;
}
.loading-text {
  color: #81a1c1;
  font-size: 12px;
  margin-left: 8px;
}
.spinner {
  width: 16px;
  height: 16px;
  border: 2px solid rgba(0, 240, 255, 0.2);
  border-top-color: #00f0ff;
  border-radius: 50%;
  animation: spin 0.6s linear infinite;
  display: inline-block;
}
@keyframes spin {
  to { transform: rotate(360deg); }
}
</style>

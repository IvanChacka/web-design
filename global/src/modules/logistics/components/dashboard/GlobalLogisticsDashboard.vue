<template>
  <div class="viewport">
    <div class="stage" :style="stageStyle">
      <div class="screen" :class="screenEnterState">
        <header class="top top-bar panel fade-in">
          <div class="top-metrics top-metrics-left"></div>
          <div class="top-title">
            <div class="title-pedestal">
              <div class="pedestal-bg" aria-hidden="true">
                <svg class="pedestal-svg" viewBox="0 0 900 120" preserveAspectRatio="none">
                  <defs>
                    <linearGradient id="diamondLineLogistics" x1="0%" y1="50%" x2="100%" y2="50%">
                      <stop offset="0%" stop-color="#2fdcff" stop-opacity="0.2" />
                      <stop offset="30%" stop-color="#7cebff" stop-opacity="1" />
                      <stop offset="70%" stop-color="#37b8ff" stop-opacity="1" />
                      <stop offset="100%" stop-color="#2fdcff" stop-opacity="0.2" />
                    </linearGradient>
                    <filter id="diamondGlowLogistics" x="-20%" y="-60%" width="140%" height="220%">
                      <feGaussianBlur stdDeviation="3.8" result="blur" />
                      <feMerge>
                        <feMergeNode in="blur" />
                        <feMergeNode in="SourceGraphic" />
                      </feMerge>
                    </filter>
                  </defs>
                  <g filter="url(#diamondGlowLogistics)" fill="none" stroke="url(#diamondLineLogistics)" stroke-width="3">
                    <polygon points="140,62 220,35 300,62 220,89" />
                    <polygon points="300,62 450,16 600,62 450,108" />
                    <polygon points="600,62 680,35 760,62 680,89" />
                  </g>
                </svg>
              </div>
              <h1>Global Logistics &amp; Supply Chain Intelligence</h1>
            </div>
            <div class="title-subtitle">Shipping / Air Routes / Ports / Trade Flow</div>
          </div>
          <div class="top-metrics top-metrics-right">
            <div class="kpi-small" v-for="(kpi, i) in globalKpis" :key="i">
              <span class="kpi-small-value" :style="{ color: kpi.color }">{{ kpi.value }}</span>
              <span class="kpi-small-label">{{ kpi.label }}</span>
            </div>
          </div>
        </header>

        <section class="kpi-grid fade-in">
          <article v-for="item in metricCards" :key="item.label" class="panel kpi-card">
            <div class="kpi-head">
              <span class="kpi-icon">{{ item.icon }}</span>
              <span class="kpi-label">{{ item.label }}</span>
            </div>
            <div class="kpi-value" :style="{ color: item.color }">{{ item.value }} <small>{{ item.unit }}</small></div>
          </article>
        </section>

        <main class="dashboard-grid">
          <section class="left-col">
            <div class="panel chart-card fade-in">
              <TradeTrendChart :data="tradeFlows" />
            </div>
            <div class="panel chart-card fade-in">
              <PortRankingChart :ports="availablePorts" />
            </div>
            <div class="panel chart-card fade-in">
              <RouteVolumeChart :routes="availableRoutes" />
            </div>
          </section>

          <section class="center-col">
            <div class="panel map-card fade-in globe-card">
              <LogisticsGlobe
                :ports="availablePorts"
                :airports="availableAirports"
                :routes="availableRoutes"
                :activeRouteType="store.activeRouteType"
                :activeRiskLevel="store.activeRiskLevel"
                :movingPoints="trafficService.movingPoints.value"
                :trails="trafficService.trails.value"
                @select-node="store.setSelectedNode"
                @select-route="store.setSelectedRoute"
              />
            </div>
          </section>

          <section class="right-col">
            <div class="panel chart-card fade-in">
              <LogisticsInfoPanel />
            </div>
            <div class="panel chart-card fade-in">
              <NodeDetailPanel />
            </div>
          </section>
        </main>

        <div class="filter-bar fade-in">
          <div class="filter-group">
            <span class="filter-label">Route Type:</span>
            <button
              v-for="opt in routeTypeOptions"
              :key="opt.value"
              class="filter-btn"
              :class="{ active: store.activeRouteType === opt.value }"
              @click="store.setActiveRouteType(opt.value)"
            >{{ opt.label }}</button>
          </div>
          <div class="filter-group">
            <span class="filter-label">Risk Level:</span>
            <button
              v-for="opt in riskLevelOptions"
              :key="opt.value"
              class="filter-btn"
              :class="{ active: store.activeRiskLevel === opt.value }"
              @click="store.setActiveRiskLevel(opt.value)"
            >{{ opt.label }}</button>
          </div>
        </div>

        <aside class="legend-panel panel fade-in">
          <div class="legend-title">Legend</div>
          <div class="legend-row">
            <span class="legend-swatch legend-line legend-shipping"></span>
            <span class="legend-text">Shipping Route</span>
          </div>
          <div class="legend-row">
            <span class="legend-swatch legend-line legend-air"></span>
            <span class="legend-text">Air Route</span>
          </div>
          <div class="legend-row">
            <span class="legend-swatch legend-dot legend-cargo"></span>
            <span class="legend-text">Cargo / Container</span>
          </div>
          <div class="legend-row">
            <span class="legend-swatch legend-dot legend-tanker"></span>
            <span class="legend-text">Tanker</span>
          </div>
          <div class="legend-row">
            <span class="legend-swatch legend-dot legend-passenger"></span>
            <span class="legend-text">Passenger</span>
          </div>
          <div class="legend-row">
            <span class="legend-swatch legend-dot legend-service"></span>
            <span class="legend-text">Service / Special</span>
          </div>
        </aside>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useLogisticsStore } from '../../storage/logisticsStore.js'
import { useDashboardData } from '../../composables/useDashboardData'
import TradeTrendChart from '../charts/TradeTrendChart.vue'
import PortRankingChart from '../charts/PortRankingChart.vue'
import RouteVolumeChart from '../charts/RouteVolumeChart.vue'
import LogisticsGlobe from '../globe/LogisticsGlobe.vue'
import LogisticsInfoPanel from '../panels/LogisticsInfoPanel.vue'
import NodeDetailPanel from '../panels/NodeDetailPanel.vue'

const store = useLogisticsStore()
const {
  trafficService,
  tradeFlows,
  availablePorts,
  availableAirports,
  availableRoutes,
  globalKpis,
  metricCards,
} = useDashboardData()

const viewportWidth = ref(window.innerWidth)
const viewportHeight = ref(window.innerHeight)
const screenEnterState = ref('screen-enter-play')
const DESIGN_WIDTH = 1920
const DESIGN_HEIGHT = 1080
let clockTimer = null
const currentTime = ref('')

const stageStyle = computed(() => {
  const scale = Math.min(viewportWidth.value / DESIGN_WIDTH, viewportHeight.value / DESIGN_HEIGHT)
  const safeScale = Number.isFinite(scale) && scale > 0 ? scale : 1
  return {
    width: `${DESIGN_WIDTH}px`,
    height: `${DESIGN_HEIGHT}px`,
    transform: `scale(${safeScale})`,
  }
})

const routeTypeOptions = [
  { label: 'All', value: 'all' },
  { label: 'Shipping', value: 'shipping' },
  { label: 'Air', value: 'air' },
]

const riskLevelOptions = [
  { label: 'All', value: 'all' },
  { label: 'Low', value: 'low' },
  { label: 'Medium', value: 'medium' },
  { label: 'High', value: 'high' },
]

function formatDate(now = new Date()) {
  const pad = (num) => String(num).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`
}

function handleResize() {
  viewportWidth.value = window.innerWidth
  viewportHeight.value = window.innerHeight
}

onMounted(() => {
  currentTime.value = formatDate()
  clockTimer = setInterval(() => {
    currentTime.value = formatDate()
  }, 1000)
  window.addEventListener('resize', handleResize)
  trafficService.startPolling()
})

onBeforeUnmount(() => {
  if (clockTimer) clearInterval(clockTimer)
  trafficService.stopPolling()
  window.removeEventListener('resize', handleResize)
})
</script>

<style>
@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');

:root {
  font-family: 'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
  color: #ffffff;
  --route-shipping: #78a9bf;
  --route-shipping-glow: rgba(120, 169, 191, 0.34);
  --route-air: #67dcff;
  --route-air-glow: rgba(81, 184, 255, 0.5);
}

* { box-sizing: border-box; }

body {
  margin: 0;
  min-height: 100vh;
  overflow: hidden;
  background: radial-gradient(circle at 50% 0%, rgba(120,210,255,0.35), rgba(25,70,130,0.16) 26%, transparent 52%),
    radial-gradient(circle at 15% 18%, rgba(0,240,255,0.14), transparent 28%),
    radial-gradient(circle at 82% 78%, rgba(100,255,218,0.12), transparent 26%),
    linear-gradient(145deg, #0a192f 0%, #11294d 100%);
}

body::before {
  content: '';
  position: fixed;
  inset: 0;
  pointer-events: none;
  opacity: 0.5;
  background-image: linear-gradient(rgba(58,115,170,0.65) 1px, transparent 1px),
    linear-gradient(90deg, rgba(58,115,170,0.65) 1px, transparent 1px);
  background-size: 48px 48px;
  z-index: 0;
}

body::after {
  content: '';
  position: fixed;
  inset: 0;
  pointer-events: none;
  z-index: 0;
  opacity: 0.55;
  mix-blend-mode: screen;
  background-image:
    radial-gradient(rgba(255,255,255,0.95) 0.8px, rgba(255,255,255,0) 1.6px),
    radial-gradient(rgba(160,220,255,0.9) 0.7px, rgba(255,255,255,0) 1.6px),
    radial-gradient(rgba(130,255,220,0.85) 0.9px, rgba(255,255,255,0) 1.9px);
  background-size: 100px 100px, 200px 200px, 300px 300px;
  background-position: 0 0, 90px 60px, 160px 140px;
  filter: drop-shadow(0 0 6px rgba(255,255,255,0.26));
  will-change: background-position, opacity;
  animation: starsDrift 7s linear infinite, starsTwinkle 2.2s ease-in-out infinite;
}

@keyframes starsDrift {
  0% { background-position: 0 0, 90px 60px, 160px 140px; }
  100% { background-position: 180px 180px, 340px 310px, 580px 560px; }
}

@keyframes starsTwinkle {
  0%, 100% { opacity: 0.45; }
  50% { opacity: 0.95; }
}

#app {
  position: relative;
  z-index: 1;
  width: 100vw;
  height: 100vh;
}

.viewport {
  width: 100vw;
  height: 100vh;
  display: grid;
  place-items: center;
  overflow: hidden;
}

.stage { transform-origin: top left; }

.screen {
  position: relative;
  padding: 10px 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  width: 100%;
  height: 100%;
}

.panel {
  position: relative;
  background: rgba(17, 41, 77, 0.56);
  border: 1px solid rgba(0, 240, 255, 0.4);
  border-radius: 8px;
  box-shadow: 0 0 8px rgba(0, 240, 255, 0.4), inset 0 0 20px rgba(0, 240, 255, 0.05);
  transition: transform 0.25s ease, box-shadow 0.25s ease;
}

.panel:hover {
  box-shadow: 0 0 15px rgba(0, 240, 255, 0.3), 0 0 24px rgba(0, 240, 255, 0.2);
}

.fade-in {
  opacity: 1;
  animation: riseIn 1s ease forwards;
}

@keyframes riseIn {
  from { opacity: 0; }
  to { opacity: 1; }
}

.top-bar {
  height: 72px;
  padding: 0 18px;
  display: flex;
  align-items: center;
  justify-content: center;
  position: relative;
}

.top {
  height: 72px;
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(400px, 2fr) minmax(0, 1fr);
  align-items: center;
  gap: 10px;
  padding: 0 0 0 10px;
}

.top-metrics { display: flex; align-items: center; gap: 10px; min-width: 0; }
.top-metrics-left { justify-content: flex-end; }
.top-metrics-right { justify-content: flex-start; gap: 18px; }

.top-title {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
}

.title-pedestal {
  position: relative;
  width: 100%;
  min-height: 56px;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 2px 12px 0;
}

.pedestal-bg {
  position: absolute;
  left: 50%;
  top: 54%;
  transform: translate(-50%, -50%);
  width: calc(100% + 86px);
  max-width: 1060px;
  height: 42px;
  z-index: 0;
  pointer-events: none;
}

.pedestal-bg .pedestal-svg {
  width: 100%;
  height: 100%;
  display: block;
  opacity: 1;
  filter: drop-shadow(0 0 14px rgba(0,200,255,0.55));
}

.title-pedestal h1 {
  position: relative;
  z-index: 1;
  margin: 0;
  padding: 0 8px;
  font-size: clamp(22px, 2.2vw, 34px);
  line-height: 1.2;
  text-align: center;
  color: #f5fdff;
  font-weight: 900;
  letter-spacing: 0.05em;
  text-shadow: 0 0 12px rgba(80,200,255,0.95), 0 0 30px rgba(0,160,255,0.6), 0 0 52px rgba(0,120,220,0.4);
}

.title-subtitle {
  position: relative;
  z-index: 1;
  color: #81a1c1;
  font-size: 13px;
  letter-spacing: 0.08em;
  margin-top: -2px;
}

.kpi-small {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1px;
}

.kpi-small-value {
  font-size: 20px;
  font-weight: 700;
  line-height: 1;
}

.kpi-small-label {
  color: #81a1c1;
  font-size: 11px;
  letter-spacing: 0.04em;
}

.kpi-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
}

.kpi-card {
  padding: 10px 14px;
  min-height: 78px;
}

.kpi-card:hover { transform: translateY(-2px); }

.kpi-head {
  display: flex;
  align-items: center;
  gap: 8px;
}

.kpi-icon { font-size: 18px; }
.kpi-label { color: #81a1c1; font-size: 12px; }

.kpi-value {
  margin-top: 6px;
  font-size: 24px;
  font-weight: 700;
}

.kpi-value small {
  font-size: 13px;
  color: #81a1c1;
  margin-left: 2px;
}

.dashboard-grid {
  flex: 1;
  display: grid;
  grid-template-columns: 28% 44% 28%;
  gap: 12px;
  min-height: 0;
}

.left-col, .right-col {
  display: grid;
  grid-template-rows: minmax(0, 1fr) minmax(0, 1fr) minmax(0, 0.85fr);
  gap: 10px;
  min-height: 0;
}

.center-col {
  display: grid;
  grid-template-rows: 1fr;
  gap: 10px;
  min-height: 0;
}

.chart-card, .map-card {
  padding: 8px;
  min-height: 0;
}

.map-card {
  display: flex;
  flex-direction: column;
  gap: 6px;
  position: relative;
  overflow: hidden;
}

.globe-card {
  background:
    radial-gradient(circle at 50% 48%, rgba(90, 200, 255, 0.12), transparent 30%),
    radial-gradient(circle at 44% 56%, rgba(103, 245, 207, 0.08), transparent 36%),
    linear-gradient(180deg, rgba(4, 16, 36, 0.08), rgba(4, 16, 36, 0.26));
  border: 1px solid rgba(122, 231, 255, 0.28);
  box-shadow: inset 0 0 48px rgba(80, 180, 255, 0.08);
}

.globe-card::before {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
  background:
    radial-gradient(circle at 50% 50%, rgba(118, 233, 255, 0.12), transparent 24%),
    radial-gradient(circle at 30% 26%, rgba(103, 245, 207, 0.08), transparent 18%);
  mix-blend-mode: screen;
  opacity: 0.9;
}

.chart {
  width: 100%;
  height: 100%;
  min-height: 140px;
}

.filter-bar {
  display: flex;
  gap: 24px;
  align-items: center;
  justify-content: center;
  padding: 8px 0;
}

.filter-group {
  display: flex;
  align-items: center;
  gap: 6px;
}

.filter-label {
  color: #81a1c1;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.04em;
}

.filter-btn {
  padding: 4px 12px;
  border: 1px solid rgba(0, 240, 255, 0.3);
  border-radius: 4px;
  background: rgba(17, 41, 77, 0.5);
  color: #81a1c1;
  font-size: 11px;
  cursor: pointer;
  transition: all 0.2s ease;
}

.filter-btn:hover {
  border-color: rgba(0, 240, 255, 0.8);
  color: #fff;
}

.filter-btn.active {
  background: rgba(0, 240, 255, 0.15);
  border-color: #00f0ff;
  color: #00f0ff;
}

.legend-panel {
  position: absolute;
  right: 18px;
  bottom: 62px;
  width: 236px;
  padding: 14px 16px;
  z-index: 4;
  background: linear-gradient(180deg, rgba(7, 18, 34, 0.88), rgba(7, 18, 34, 0.74));
  border-color: rgba(120, 225, 255, 0.24);
  box-shadow: 0 0 24px rgba(72, 191, 255, 0.12), inset 0 0 18px rgba(255, 255, 255, 0.03);
  backdrop-filter: blur(10px);
}

.legend-title {
  color: #dff7ff;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.08em;
  margin-bottom: 10px;
}

.legend-row {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 22px;
}

.legend-row + .legend-row {
  margin-top: 4px;
}

.legend-swatch {
  flex-shrink: 0;
}

.legend-line {
  width: 34px;
  height: 6px;
  border-radius: 999px;
  border-top: 0;
  position: relative;
  overflow: visible;
}

.legend-line::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  top: 2px;
  height: 2px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.92);
  opacity: 0.95;
}

.legend-line::before {
  content: '';
  position: absolute;
  inset: -4px 0;
  border-radius: 999px;
  opacity: 0.65;
  filter: blur(6px);
}

.legend-shipping {
  color: var(--route-shipping);
  background: linear-gradient(90deg, rgba(103, 245, 207, 0.35), var(--route-shipping), rgba(103, 245, 207, 0.48));
  box-shadow: 0 0 12px var(--route-shipping-glow);
}

.legend-shipping::before {
  background: var(--route-shipping-glow);
}

.legend-air {
  color: var(--route-air);
  background: linear-gradient(90deg, rgba(103, 220, 255, 0.34), var(--route-air), rgba(103, 220, 255, 0.46));
  box-shadow: 0 0 12px var(--route-air-glow);
}

.legend-air::before {
  background: var(--route-air-glow);
}

.legend-dot {
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: currentColor;
  border: 2px solid rgba(5, 7, 10, 0.75);
  box-shadow: 0 0 8px rgba(255, 255, 255, 0.2);
}

.legend-cargo { color: #2ed573; }
.legend-tanker { color: #ff9f43; }
.legend-passenger { color: #4ecdc4; }
.legend-service { color: #a29bfe; }

.legend-text {
  color: #d9ebf4;
  font-size: 11px;
  letter-spacing: 0.03em;
}

::-webkit-scrollbar { width: 4px; }
::-webkit-scrollbar-track { background: transparent; }
::-webkit-scrollbar-thumb { background: rgba(0, 240, 255, 0.3); border-radius: 2px; }

@media (max-width: 1400px) {
  .dashboard-grid { grid-template-columns: 1fr; }
  .left-col, .center-col, .right-col { grid-template-rows: none; grid-template-columns: 1fr; }
}
</style>

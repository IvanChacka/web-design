<template>
  <div class="panel chart-card fade-in">
    <div class="panel-title">Selected Info</div>
    <div v-if="displayInfo" class="info-content">
      <div class="info-header">
        <div class="info-name">{{ displayInfo.title }}</div>
        <div class="info-subtitle">{{ displayInfo.subtitle }}</div>
        <div class="info-type-badge" :class="displayInfo.type.toLowerCase().replace(' ', '-')">{{ displayInfo.type }}</div>
      </div>
      <div class="info-details">
        <div v-for="(detail, index) in displayInfo.details" :key="index" class="info-row">
          <span class="info-label">{{ detail.label }}</span>
          <span class="info-value">{{ detail.value }}</span>
        </div>
      </div>
    </div>
    <div v-else class="info-placeholder">
      <div class="placeholder-icon">i</div>
      <div class="placeholder-text">Click a port, airport, or route on the globe to see details</div>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useLogisticsStore } from '../../storage/logisticsStore.js'

const store = useLogisticsStore()
const displayInfo = computed(() => store.displayInfo)
</script>

<style scoped>
.panel {
  background: rgba(17, 41, 77, 0.56);
  border: 1px solid rgba(0, 240, 255, 0.4);
  border-radius: 8px;
  padding: 12px;
  display: flex;
  flex-direction: column;
  overflow: auto;
}
.panel-title {
  color: #81a1c1;
  font-size: 13px;
  font-weight: 600;
  margin-bottom: 10px;
  letter-spacing: 0.04em;
}
.info-content {
  flex: 1;
}
.info-header {
  margin-bottom: 14px;
}
.info-name {
  color: #fff;
  font-size: 16px;
  font-weight: 700;
  line-height: 1.3;
}
.info-subtitle {
  color: #81a1c1;
  font-size: 13px;
  margin-top: 2px;
}
.info-type-badge {
  display: inline-block;
  margin-top: 6px;
  padding: 2px 8px;
  border-radius: 4px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.03em;
}
.port {
  background: rgba(0, 240, 255, 0.15);
  color: #00f0ff;
  border: 1px solid rgba(0, 240, 255, 0.3);
}
.airport {
  background: rgba(255, 159, 67, 0.15);
  color: #ff9f43;
  border: 1px solid rgba(255, 159, 67, 0.3);
}
.shipping-route {
  background: rgba(0, 240, 255, 0.15);
  color: #00f0ff;
  border: 1px solid rgba(0, 240, 255, 0.3);
}
.air-route,
.flight-route {
  background: rgba(255, 159, 67, 0.15);
  color: #ff9f43;
  border: 1px solid rgba(255, 159, 67, 0.3);
}
.info-details {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.info-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 4px 0;
  border-bottom: 1px solid rgba(78, 106, 141, 0.25);
}
.info-label {
  color: #81a1c1;
  font-size: 12px;
}
.info-value {
  color: #fff;
  font-size: 13px;
  font-weight: 500;
  text-align: right;
}
.info-placeholder {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  flex: 1;
  padding: 30px 10px;
}
.placeholder-icon {
  width: 48px;
  height: 48px;
  border-radius: 50%;
  border: 1px solid rgba(0, 240, 255, 0.4);
  color: #00f0ff;
  display: grid;
  place-items: center;
  font-size: 24px;
  margin-bottom: 12px;
  opacity: 0.7;
}
.placeholder-text {
  color: #4e6a8d;
  font-size: 13px;
  text-align: center;
  line-height: 1.5;
}
</style>

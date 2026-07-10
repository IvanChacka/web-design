<template>
  <div ref="chartRef" class="chart"></div>
</template>

<script setup>
import { ref, onMounted, onBeforeUnmount, watch, computed } from 'vue'
import * as echarts from 'echarts/core'
import { CanvasRenderer } from 'echarts/renderers'
import { BarChart, PieChart } from 'echarts/charts'
import { TitleComponent, TooltipComponent, GridComponent, LegendComponent } from 'echarts/components'

echarts.use([CanvasRenderer, BarChart, PieChart, TitleComponent, TooltipComponent, GridComponent, LegendComponent])

const props = defineProps({
  routes: { type: Array, default: () => [] }
})

const chartRef = ref(null)
let chart = null

const chartData = computed(() => {
  const shipping = (props.routes || []).filter(r => r.routeType === 'shipping')
  const air = (props.routes || []).filter(r => r.routeType === 'air')
  const shippingVol = shipping.reduce((s, r) => s + r.volume, 0)
  const airVol = air.reduce((s, r) => s + r.volume, 0)
  return [
    { name: 'Shipping', value: shippingVol, color: '#00f0ff' },
    { name: 'Air', value: airVol, color: '#ff9f43' }
  ]
})

function renderChart() {
  if (!chart) return
  const data = chartData.value
  const total = data.reduce((s, d) => s + d.value, 0)
  chart.setOption({
    backgroundColor: 'transparent',
    animationDuration: 800,
    title: {
      text: 'Shipping vs Air Volume',
      left: 12,
      top: 6,
      textStyle: { color: '#ffffff', fontSize: 14, fontWeight: 600 }
    },
    tooltip: {
      trigger: 'item',
      backgroundColor: 'rgba(10,25,47,0.94)',
      borderColor: 'rgba(0,240,255,0.5)',
      borderWidth: 1,
      textStyle: { color: '#ffffff' },
      formatter: (p) => `${p.name}<br/>Volume: ${p.value.toLocaleString()}K units<br/>Share: ${((p.value / total) * 100).toFixed(1)}%`
    },
    legend: {
      bottom: 8,
      left: 'center',
      textStyle: { color: '#81a1c1', fontSize: 11 },
      itemWidth: 12,
      itemHeight: 12
    },
    series: [{
      type: 'pie',
      radius: ['45%', '70%'],
      center: ['50%', '50%'],
      avoidLabelOverlap: true,
      itemStyle: {
        borderColor: '#0a192f',
        borderWidth: 2
      },
      label: {
        color: '#ffffff',
        fontSize: 12,
        formatter: (p) => `${p.name}\n${((p.value / total) * 100).toFixed(1)}%`
      },
      labelLine: { length: 12, length2: 8 },
      emphasis: { scale: true, scaleSize: 8 },
      data: data.map(d => ({ ...d, itemStyle: { color: d.color } }))
    }]
  })
}

function handleResize() {
  chart?.resize()
}

onMounted(() => {
  if (!chartRef.value) return
  chart = echarts.init(chartRef.value)
  renderChart()
  window.addEventListener('resize', handleResize)
})

watch(() => props.routes, renderChart, { deep: true })

onBeforeUnmount(() => {
  window.removeEventListener('resize', handleResize)
  chart?.dispose()
})
</script>

<style scoped>
.chart { width: 100%; height: 100%; min-height: 160px; }
</style>

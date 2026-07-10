<template>
  <div ref="chartRef" class="chart"></div>
</template>

<script setup>
import { ref, onMounted, onBeforeUnmount, watch } from 'vue'
import * as echarts from 'echarts/core'
import { CanvasRenderer } from 'echarts/renderers'
import { BarChart } from 'echarts/charts'
import { TitleComponent, TooltipComponent, GridComponent } from 'echarts/components'

echarts.use([CanvasRenderer, BarChart, TitleComponent, TooltipComponent, GridComponent])

const props = defineProps({
  ports: { type: Array, default: () => [] }
})

const chartRef = ref(null)
let chart = null

function renderChart() {
  if (!chart) return
  const sorted = [...(props.ports || [])].sort((a, b) => b.throughput - a.throughput).slice(0, 8)
  chart.setOption({
    backgroundColor: 'transparent',
    animationDuration: 800,
    title: {
      text: 'Port Throughput Ranking',
      left: 12,
      top: 6,
      textStyle: { color: '#ffffff', fontSize: 14, fontWeight: 600 }
    },
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      backgroundColor: 'rgba(10,25,47,0.94)',
      borderColor: 'rgba(0,240,255,0.5)',
      borderWidth: 1,
      textStyle: { color: '#ffffff' },
      formatter: (params) => {
        const d = params[0]
        const port = sorted[d.dataIndex]
        return `<div style="font-weight:700">${d.name}</div>
          <div>Throughput: ${d.value}K TEU</div>
          <div>Country: ${port.country}</div>
          <div>Risk: ${port.riskLevel.toUpperCase()}</div>`
      }
    },
    grid: { left: 8, right: 60, top: 38, bottom: 8 },
    xAxis: {
      type: 'value',
      axisLabel: { color: '#81a1c1', fontSize: 10, formatter: (v) => `${v}K` },
      splitLine: { lineStyle: { color: 'rgba(78,106,141,0.2)' } }
    },
    yAxis: {
      type: 'category',
      data: sorted.map(p => p.name),
      axisLabel: { color: '#81a1c1', fontSize: 10 },
      axisLine: { lineStyle: { color: '#4e6a8d' } },
      axisTick: { show: false }
    },
    series: [{
      type: 'bar',
      data: sorted.map(p => ({
        value: p.throughput,
        itemStyle: {
          color: new echarts.graphic.LinearGradient(0, 0, 1, 0, [
            { offset: 0, color: 'rgba(0, 240, 255, 0.3)' },
            { offset: 1, color: p.riskLevel === 'low' ? '#00f0ff' : p.riskLevel === 'medium' ? '#ff9f43' : '#ff4757' }
          ])
        }
      })),
      barWidth: 14,
      label: {
        show: true,
        position: 'right',
        color: '#64ffda',
        fontSize: 11,
        formatter: (p) => `${p.value}K`
      }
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

watch(() => props.ports, renderChart, { deep: true })

onBeforeUnmount(() => {
  window.removeEventListener('resize', handleResize)
  chart?.dispose()
})
</script>

<style scoped>
.chart { width: 100%; height: 100%; min-height: 160px; }
</style>

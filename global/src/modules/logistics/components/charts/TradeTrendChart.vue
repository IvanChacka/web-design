<template>
  <div ref="chartRef" class="chart"></div>
</template>

<script setup>
import { ref, onMounted, onBeforeUnmount, watch } from 'vue'
import * as echarts from 'echarts/core'
import { CanvasRenderer } from 'echarts/renderers'
import { LineChart } from 'echarts/charts'
import { TitleComponent, TooltipComponent, GridComponent, LegendComponent } from 'echarts/components'

echarts.use([CanvasRenderer, LineChart, TitleComponent, TooltipComponent, GridComponent, LegendComponent])

const props = defineProps({
  data: { type: Array, default: () => [] }
})

const chartRef = ref(null)
let chart = null

const REGION_COLORS = {
  'Asia-Pacific': '#00f0ff',
  'Europe': '#64ffda',
  'North America': '#ff9f43',
  'Middle East': '#f9f06b',
  'Africa': '#ff7e79',
  'Latin America': '#a78bfa'
}

function getRegions() {
  const regions = [...new Set(props.data.map(d => d.region))]
  return regions.sort()
}

function renderChart() {
  if (!chart) return
  const regions = getRegions()
  const years = [...new Set(props.data.map(d => d.year))].sort()
  const series = regions.map(region => ({
    name: region,
    type: 'line',
    smooth: true,
    symbol: 'circle',
    symbolSize: 4,
    lineStyle: { width: 2, color: REGION_COLORS[region] || '#00f0ff' },
    itemStyle: { color: REGION_COLORS[region] || '#00f0ff' },
    data: years.map(y => {
      const item = props.data.find(d => d.year === y && d.region === region)
      return item ? item.tradeValue : null
    })
  }))
  chart.setOption({
    backgroundColor: 'transparent',
    animationDuration: 800,
    title: {
      text: 'Trade Value by Region',
      left: 12,
      top: 6,
      textStyle: { color: '#ffffff', fontSize: 14, fontWeight: 600 }
    },
    tooltip: {
      trigger: 'axis',
      backgroundColor: 'rgba(10,25,47,0.94)',
      borderColor: 'rgba(0,240,255,0.5)',
      borderWidth: 1,
      textStyle: { color: '#ffffff' },
      formatter: (params) => {
        let html = `<div style="font-weight:700;margin-bottom:4px">${params[0].axisValue}</div>`
        params.forEach(p => {
          html += `<div style="display:flex;justify-content:space-between;gap:16px">
            <span><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${p.color};margin-right:6px"></span>${p.seriesName}</span>
            <span style="font-weight:600">${p.value ? '$' + p.value.toLocaleString() + 'M' : 'N/A'}</span>
          </div>`
        })
        return html
      }
    },
    grid: { left: 55, right: 16, top: 42, bottom: 28 },
    legend: {
      bottom: 2,
      right: 10,
      textStyle: { color: '#81a1c1', fontSize: 10 },
      itemWidth: 14,
      itemHeight: 8
    },
    xAxis: {
      type: 'category',
      data: years,
      axisLabel: { color: '#81a1c1', fontSize: 10 },
      axisLine: { lineStyle: { color: '#4e6a8d' } }
    },
    yAxis: {
      type: 'value',
      axisLabel: {
        color: '#81a1c1',
        fontSize: 10,
        formatter: (v) => `$${(v / 1000).toFixed(1)}B`
      },
      splitLine: { lineStyle: { color: 'rgba(78,106,141,0.25)' } }
    },
    series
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

watch(() => props.data, renderChart, { deep: true })

onBeforeUnmount(() => {
  window.removeEventListener('resize', handleResize)
  chart?.dispose()
})
</script>

<style scoped>
.chart { width: 100%; height: 100%; min-height: 160px; }
</style>

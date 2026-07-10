<template>
  <div ref="globeContainer" class="globe-container"></div>
</template>

<script setup>
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import * as THREE from 'three'
import Globe from 'globe.gl'
import { EARTH_LAYERS } from '../../assets/globe/earthLayers'
import {
  buildAircraftMarkerData,
  buildFixedAirArcData,
  buildFixedAirRouteData,
  buildGlobeNodes,
  buildSelectedNodePayload,
  buildShippingRoutePathData,
  buildVesselMarkerData,
} from '../../utils/globeDataBuilders'

const props = defineProps({
  ports: { type: Array, default: () => [] },
  airports: { type: Array, default: () => [] },
  routes: { type: Array, default: () => [] },
  activeRouteType: { type: String, default: 'all' },
  activeRiskLevel: { type: String, default: 'all' },
  movingPoints: { type: Array, default: () => [] },
  trails: { type: Array, default: () => [] },
})

const emit = defineEmits(['select-node', 'select-route'])
const globeContainer = ref(null)
let globe = null
let globeInitialized = false
const pointGroups = []
let visibilityRaf = null

function log(message, extra) {
  if (typeof extra === 'undefined') {
    console.log('[Globe]', message)
    return
  }
  console.log('[Globe]', message, extra)
}

const iconTextures = {}
function createIconTexture(type) {
  if (iconTextures[type]) return iconTextures[type]

  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 128
  const context = canvas.getContext('2d')
  const background = type === 'port' ? '#00a8ff' : '#e67e22'
  const label = type === 'port' ? 'P' : 'A'
  const gradient = context.createRadialGradient(64, 64, 20, 64, 64, 64)
  gradient.addColorStop(0, background)
  gradient.addColorStop(1, `${background}00`)
  context.fillStyle = gradient
  context.beginPath()
  context.arc(64, 64, 64, 0, 2 * Math.PI)
  context.fill()
  context.beginPath()
  context.arc(64, 64, 40, 0, 2 * Math.PI)
  context.fillStyle = 'rgba(9, 20, 40, 0.85)'
  context.fill()
  context.strokeStyle = background
  context.lineWidth = 3
  context.stroke()
  context.font = '700 34px sans-serif'
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillStyle = '#ffffff'
  context.fillText(label, 64, 65)

  const texture = new THREE.CanvasTexture(canvas)
  texture.needsUpdate = true
  iconTextures[type] = texture
  return texture
}

const glowTextures = {}
const aircraftTextures = {}

function createGlowTexture(color) {
  const key = `glow-${color}`
  if (glowTextures[key]) return glowTextures[key]

  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 128
  const context = canvas.getContext('2d')
  const gradient = context.createRadialGradient(64, 64, 5, 64, 64, 64)
  gradient.addColorStop(0, color)
  gradient.addColorStop(0.3, `${color}cc`)
  gradient.addColorStop(0.6, `${color}44`)
  gradient.addColorStop(1, `${color}00`)
  context.fillStyle = gradient
  context.fillRect(0, 0, 128, 128)

  const texture = new THREE.CanvasTexture(canvas)
  texture.needsUpdate = true
  glowTextures[key] = texture
  return texture
}

function createAircraftTexture(color) {
  const key = `aircraft-${color}`
  if (aircraftTextures[key]) return aircraftTextures[key]

  const canvas = document.createElement('canvas')
  canvas.width = 160
  canvas.height = 160
  const context = canvas.getContext('2d')
  context.clearRect(0, 0, canvas.width, canvas.height)
  context.translate(80, 80)
  context.fillStyle = color
  context.strokeStyle = 'rgba(24, 34, 44, 0.85)'
  context.lineWidth = 4
  context.shadowColor = 'rgba(228, 235, 242, 0.18)'
  context.shadowBlur = 12
  context.beginPath()
  context.moveTo(0, -54)
  context.lineTo(11, -18)
  context.lineTo(32, -8)
  context.lineTo(35, 4)
  context.lineTo(10, 0)
  context.lineTo(10, 27)
  context.lineTo(21, 42)
  context.lineTo(14, 49)
  context.lineTo(0, 35)
  context.lineTo(-14, 49)
  context.lineTo(-21, 42)
  context.lineTo(-10, 27)
  context.lineTo(-10, 0)
  context.lineTo(-35, 4)
  context.lineTo(-32, -8)
  context.lineTo(-11, -18)
  context.closePath()
  context.fill()
  context.stroke()
  context.shadowBlur = 0
  context.beginPath()
  context.moveTo(0, -54)
  context.lineTo(0, 48)
  context.strokeStyle = 'rgba(255,255,255,0.28)'
  context.lineWidth = 2
  context.stroke()

  const texture = new THREE.CanvasTexture(canvas)
  texture.needsUpdate = true
  aircraftTextures[key] = texture
  return texture
}

function createClickablePoint(node) {
  const group = new THREE.Group()
  group.userData = node
  pointGroups.push(group)

  const throughput = node.throughput || node.cargoVolume || 0
  const glowColor = throughput > 800 ? '#ff3b3b' : throughput > 300 ? '#ffaa44' : '#44ddff'
  const glowTexture = createGlowTexture(glowColor)
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    opacity: 0.7,
  }))
  const radius = Math.min(0.5 + (throughput / 1500) * 2, 3.5)
  glow.scale.set(radius, radius, radius)
  glow.userData = node
  group.add(glow)

  const iconTexture = createIconTexture(node._type)
  const icon = new THREE.Sprite(new THREE.SpriteMaterial({
    map: iconTexture,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  }))
  icon.scale.set(2.5, 2.5, 2.5)
  icon.userData = node

  const hitArea = new THREE.Mesh(
    new THREE.SphereGeometry(3, 16, 16),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
  )
  hitArea.userData = node

  group.add(hitArea)
  group.add(icon)
  return group
}

const worldPosition = new THREE.Vector3()
const worldNormal = new THREE.Vector3()
const cameraDirection = new THREE.Vector3()

function updatePointVisibility(camera) {
  if (!camera || !pointGroups.length) return
  const cameraPosition = camera.position

  for (const group of pointGroups) {
    if (!group) continue
    group.getWorldPosition(worldPosition)
    worldNormal.copy(worldPosition).normalize()
    cameraDirection.copy(cameraPosition).sub(worldPosition).normalize()
    group.visible = worldNormal.dot(cameraDirection) > 0.1
  }
}

function updateMarkerVisibility(camera) {
  if (!camera || !globe?.scene) return
  const cameraPosition = camera.position

  globe.scene().traverse((object) => {
    if (
      object?.userData?.type !== 'aircraft-marker'
      && object?.userData?.type !== 'vessel-marker'
    ) {
      return
    }

    object.getWorldPosition(worldPosition)
    worldNormal.copy(worldPosition).normalize()
    cameraDirection.copy(cameraPosition).sub(worldPosition).normalize()
    object.visible = worldNormal.dot(cameraDirection) > 0.02
  })
}

function startVisibilityLoop() {
  function tick() {
    if (!globe) {
      visibilityRaf = null
      return
    }
    updatePointVisibility(globe.camera())
    updateMarkerVisibility(globe.camera())
    visibilityRaf = requestAnimationFrame(tick)
  }

  visibilityRaf = requestAnimationFrame(tick)
}

function stopVisibilityLoop() {
  if (visibilityRaf) {
    cancelAnimationFrame(visibilityRaf)
    visibilityRaf = null
  }
}

function createAircraftMarker(marker) {
  const texture = createAircraftTexture(marker.color || '#e4ebf2')
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    opacity: 0.5,
  }))
  sprite.renderOrder = 20
  sprite.userData = { id: marker.id, type: 'aircraft-marker' }
  updateAircraftMarker(sprite, marker)
  return sprite
}

function updateAircraftMarker(sprite, marker) {
  if (!globe) return
  const coords = globe.getCoords(marker.lat, marker.lon, marker.altitude || 0.022)
  Object.assign(sprite.position, coords)
  sprite.scale.set(marker.scale || 4.4, marker.scale || 4.4, 1)
  sprite.material.rotation = THREE.MathUtils.degToRad(-(marker.heading || 0))
}

// ── Vessel custom sprite (ship icon) ──────────────────────────

const vesselTextures = {}

function createVesselTexture(color = '#5dade2') {
  const key = `vessel-${color}`
  if (vesselTextures[key]) return vesselTextures[key]

  const canvas = document.createElement('canvas')
  canvas.width = 160
  canvas.height = 160
  const ctx = canvas.getContext('2d')
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.translate(80, 80)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  const glow = ctx.createRadialGradient(0, 10, 8, 0, 10, 64)
  glow.addColorStop(0, `${color}40`)
  glow.addColorStop(0.55, `${color}18`)
  glow.addColorStop(1, `${color}00`)
  ctx.fillStyle = glow
  ctx.beginPath()
  ctx.arc(0, 10, 64, 0, Math.PI * 2)
  ctx.fill()

  ctx.strokeStyle = '#05070a'
  ctx.fillStyle = color
  ctx.lineWidth = 7

  ctx.beginPath()
  ctx.moveTo(-38, 24)
  ctx.lineTo(38, 24)
  ctx.lineTo(18, 58)
  ctx.lineTo(-18, 58)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()

  ctx.beginPath()
  ctx.moveTo(-44, 22)
  ctx.lineTo(44, 22)
  ctx.stroke()

  ctx.beginPath()
  ctx.moveTo(0, -44)
  ctx.lineTo(0, 22)
  ctx.stroke()

  ctx.beginPath()
  ctx.moveTo(-2, -34)
  ctx.lineTo(-2, 8)
  ctx.lineTo(-28, 8)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()

  ctx.beginPath()
  ctx.moveTo(2, -34)
  ctx.lineTo(2, 14)
  ctx.lineTo(30, 14)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()

  const texture = new THREE.CanvasTexture(canvas)
  texture.needsUpdate = true
  vesselTextures[key] = texture
  return texture
}

function createVesselMarker(marker) {
  const texture = createVesselTexture(marker.color || '#5dade2')
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    opacity: 0.5,
  }))
  sprite.renderOrder = 15
  sprite.userData = { id: marker.id, type: 'vessel-marker' }
  updateVesselMarker(sprite, marker)
  return sprite
}

function updateVesselMarker(sprite, marker) {
  if (!globe) return
  const coords = globe.getCoords(marker.lat, marker.lon, marker.altitude || 0.01)
  Object.assign(sprite.position, coords)
  sprite.scale.set(marker.scale || 3.2, marker.scale || 3.2, 1)
  sprite.material.rotation = THREE.MathUtils.degToRad(-(marker.heading || 0))
}

// ── Init / Update ──────────────────────────────────────────

function initGlobe() {
  const element = globeContainer.value
  if (!element || globeInitialized) return

  globeInitialized = true
  globe = Globe({ animateIn: true })(element)

  globe
    .width(element.clientWidth)
    .height(element.clientHeight)
    .backgroundColor(EARTH_LAYERS.backgroundColor)
    .globeImageUrl(EARTH_LAYERS.globeImageUrl)
    .bumpImageUrl(EARTH_LAYERS.bumpImageUrl)
    .backgroundImageUrl(EARTH_LAYERS.backgroundImageUrl)
    .pointOfView({ lat: 20, lng: 30, altitude: 2.2 })
    .objectsData([])
    .objectLat((node) => node.lat)
    .objectLng((node) => node.lon)
    .objectAltitude(0.01)
    .objectThreeObject((node) => createClickablePoint(node))
    .onObjectClick((node) => {
      if (!node || !node._type) return
      emit('select-node', buildSelectedNodePayload(node))
    })
    .arcsData([])
    .arcStartLat((route) => route.startLat)
    .arcStartLng((route) => route.startLng)
    .arcEndLat((route) => route.endLat)
    .arcEndLng((route) => route.endLng)
    .arcAltitude((route) => route._arcAltitude ?? null)
    .arcAltitudeAutoScale((route) => route._arcAltitudeAutoScale ?? 0.5)
    .arcColor((route) => route._cc || [route._c, `${route._c}33`])
    .arcCurveResolution((route) => route._arcCurveResolution ?? 64)
    .arcDashLength((route) => route._arcDashLength ?? 1)
    .arcDashGap((route) => route._arcDashGap ?? 0)
    .arcDashInitialGap((route) => route._arcDashInitialGap ?? 0)
    .arcDashAnimateTime((route) => route._arcDashAnimateTime ?? 0)
    .arcStroke((route) => route._arcStroke || 0.6)
    .onArcClick((route) => emit('select-route', route))
    .enablePointerInteraction(true)
    .pointsData([])
    .pointLat((point) => point.lat)
    .pointLng((point) => point.lon)
    .pointAltitude((point) => point._alt)
    .pointColor((point) => point._color)
    .pointRadius((point) => point._radius)
    .pointResolution(8)
    .customLayerData([])
    .customThreeObject((marker) => {
      if (marker.type === 'vessel') return createVesselMarker(marker)
      return createAircraftMarker(marker)
    })
    .customThreeObjectUpdate((sprite, marker) => {
      if (marker.type === 'vessel') updateVesselMarker(sprite, marker)
      else updateAircraftMarker(sprite, marker)
    })
    .pathsData([])
    .pathPoints((trail) => trail._coords)
    .pathPointLat((point) => point.lat)
    .pathPointLng((point) => point.lng)
    .pathColor((trail) => trail._color)
    .pathStroke((trail) => trail._stroke || 0.8)
    .pathDashLength((trail) => trail._dashLength ?? 1)
    .pathDashGap((trail) => trail._dashGap ?? 0)
    .pathDashInitialGap((trail) => trail._dashInitialGap ?? 0)
    .pathDashAnimateTime((trail) => trail._dashAnimateTime ?? 11000)
    .pathPointAlt((point) => point._alt || 0)

  startVisibilityLoop()
  log('instance created')
}

function updateGlobe() {
  if (!globe) return

  try {
    const nodes = buildGlobeNodes(props.ports, props.airports)
    const aircraftMarkers = buildAircraftMarkerData(props.movingPoints)
    const vesselMarkers = buildVesselMarkerData(props.movingPoints)
    const shippingRoutePaths = buildShippingRoutePathData(props.routes, props.activeRouteType, props.activeRiskLevel)
    // 固定航线，实时删除
    const fixedAirRoutes = buildFixedAirRouteData(props.airports, props.activeRouteType)
    const fixedAirRouteLayer = buildFixedAirRouteData(props.airports, props.activeRouteType)
    let pathData = [...shippingRoutePaths, ...fixedAirRouteLayer]
    let arcData = []

    if (props.activeRouteType === 'shipping') {
      pathData = shippingRoutePaths
    } else if (props.activeRouteType === 'air') {
      pathData = fixedAirRouteLayer
    }

    pointGroups.length = 0
    globe.objectsData(nodes)
    globe.arcsData([])
    globe.pointsData([])
    globe.customLayerData([...aircraftMarkers, ...vesselMarkers])
    globe.pathsData(pathData)

    log(`data: ${nodes.length} objects, 0 arcs, ${aircraftMarkers.length} aircraft, ${vesselMarkers.length} vessels (pts: 0), ${pathData.length} paths`)
  } catch (error) {
    console.error('[Globe] update error:', error)
  }
}

function resize() {
  if (globe && globeContainer.value) {
    globe.width(globeContainer.value.clientWidth).height(globeContainer.value.clientHeight)
  }
}

watch(() => [props.ports, props.airports, props.routes], () => nextTick(updateGlobe), { deep: true })
watch(() => [props.activeRouteType, props.activeRiskLevel], () => nextTick(updateGlobe))
watch(() => props.movingPoints, () => nextTick(updateGlobe), { deep: true })
watch(() => props.trails, () => nextTick(updateGlobe), { deep: true })

onMounted(() => {
  nextTick(() => {
    initGlobe()
    updateGlobe()
    window.addEventListener('resize', resize)
    log('initialised on nextTick')
  })
})

onBeforeUnmount(() => {
  stopVisibilityLoop()
  window.removeEventListener('resize', resize)
})
</script>

<style scoped>
.globe-container { width:100%; height:100%; position:relative; }
.globe-container :deep(canvas) { display:block; width:100%!important; height:100%!important; }
</style>

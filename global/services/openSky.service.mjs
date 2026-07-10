/**
 * openSky.service.mjs — ADSB 飞机位置抓取服务
 *
 * 职责：
 *   1. 定时从 OpenSky / adsb.lol API 查询指定机场周边 100nm 内的飞机
 *   2. 24 小时滚动存储飞机位置 + 轨迹
 *   3. 对外提供 fetchAircraftAroundAirports() 接口
 *
 * 不包含：
 *   - 模拟飞机 / coverage 数据
 *   - 航线匹配
 *   - 货种推断
 *   - rate limiting 以外的任何业务逻辑
 */

import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { readFileSync, existsSync, writeFileSync, mkdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

// ── 配置 ──────────────────────────────────────────────

const __dirname = dirname(fileURLToPath(import.meta.url))
const DATA_DIR = join(__dirname, '..', 'data')
const TRAIL_FILE = join(DATA_DIR, 'aircraft-trails.json')

const ADSB_RADIUS_NM = 100              // 搜索半径（海里）
const STALE_AIRCRAFT_MS = 30 * 60_000    // 超过这个时间的飞机不返回
const TRAIL_RETENTION_MS = 24 * 3600_000 // 轨迹保留 24 小时
const REQUEST_TIMEOUT_MS = 15_000        // 单次 API 请求超时
const BATCH_INTERVAL_MS = 15_000         // 批次间隔
const BATCH_SIZE = 5                     // 每批机场数

const execFileAsync = promisify(execFile)

// ── 状态 ──────────────────────────────────────────────

let trailStore = { aircraft: [], points: [] }   // 轨迹存储
let currentSnapshot = { aircraft: [], updatedAt: null }  // 当前快照
let refreshPromise = null

// ── 工具函数 ──────────────────────────────────────────

function deg2rad(deg) { return deg * Math.PI / 180 }

function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371
  const dLat = deg2rad(lat2 - lat1)
  const dLon = deg2rad(lon2 - lon1)
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(deg2rad(lat1)) * Math.cos(deg2rad(lat2)) * Math.sin(dLon / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

function nmToKm(nm) { return nm * 1.852 }

/**
 * 将机场坐标 + 半径转为 OpenSky API 的 bbox 参数
 * OpenSky 接收 lamin, lomin, lamax, lomax 四个参数
 */
function bboxAround(lat, lon, radiusNm) {
  const radiusKm = nmToKm(radiusNm)
  const latDelta = (radiusKm / 6371) * (180 / Math.PI)
  const lonDelta = latDelta / Math.cos(deg2rad(lat))
  return {
    lamin: Math.max(-90, lat - latDelta),
    lamax: Math.min(90, lat + latDelta),
    lomin: ((lon - lonDelta + 540) % 360) - 180,
    lomax: ((lon + lonDelta + 540) % 360) - 180,
  }
}

/**
 * 构建飞机记录（统一格式）
 */
function buildAircraftRecord(state, hubCode) {
  const icao24 = String(state[0] || '').trim()
  const callsign = String(state[1] || '').trim().replace(/\s+/g, '')
  const lat = state[6]
  const lon = state[5]
  const altitude = state[7]
  const speed = state[9]    // m/s
  const heading = state[10]
  const verticalRate = state[11]
  const category = state[17]

  return {
    id: icao24,
    callsign: callsign || icao24,
    icao24,
    lat,
    lon,
    altitude: altitude != null ? altitude * 0.3048 : null,      // ft → m
    speed: speed != null ? Math.round(speed * 1.944) : null,    // m/s → knots
    heading: heading != null ? Math.round(heading) : null,
    verticalRate: verticalRate != null ? Math.round(verticalRate * 60 * 3.28084) : null,  // m/s → ft/min
    category: category != null ? Number(category) : null,
    onGround: state[8] === true,
    dataSource: 'opensky',
    hub: hubCode,
    timestamp: Date.now(),
    originCountry: String(state[2] || ''),
  }
}

// ── 数据持久化 ────────────────────────────────────────

function ensureDataDir() {
  if (!existsSync(DATA_DIR)) {
    mkdirSync(DATA_DIR, { recursive: true })
  }
}

function loadTrails() {
  try {
    if (existsSync(TRAIL_FILE)) {
      const raw = readFileSync(TRAIL_FILE, 'utf-8')
      trailStore = JSON.parse(raw)
    }
  } catch (err) {
    console.error('[openSky] Failed to load trails:', err.message)
  }
}

function saveTrails() {
  try {
    ensureDataDir()
    writeFileSync(TRAIL_FILE, JSON.stringify(trailStore))
  } catch (err) {
    console.error('[openSky] Failed to save trails:', err.message)
  }
}

/**
 * 清理超过保留期的轨迹点
 */
function pruneTrails() {
  const cutoff = Date.now() - TRAIL_RETENTION_MS
  trailStore.points = trailStore.points.filter(p => p.t >= cutoff)
}

// ── ADSB 数据抓取 ────────────────────────────────────

/**
 * 查询单个机场的 OpenSky 数据
 */
async function queryAirportOpenSky(airport) {
  const { lat, lon, code } = airport
  if (lat == null || lon == null) return []

  const bbox = bboxAround(lat, lon, ADSB_RADIUS_NM)
  const url = `${'https://opensky-network.org/api/states/all'}?lamin=${bbox.lamin}&lomin=${bbox.lomin}&lamax=${bbox.lamax}&lomax=${bbox.lomax}`

  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) })
    if (!response.ok) {
      console.error(`[openSky] ${code}: HTTP ${response.status}`)
      return []
    }
    const data = await response.json()
    if (!data || !Array.isArray(data.states)) return []

    // 过滤：去除无效位置、计算实际距离
    const result = []
    for (const state of data.states) {
      const slat = state[6]
      const slon = state[5]
      if (slat == null || slon == null) continue
      // 确保在半径内（bbox 可能有边角超出）
      const dist = haversineKm(lat, lon, slat, slon)
      if (dist > nmToKm(ADSB_RADIUS_NM)) continue

      result.push(buildAircraftRecord(state, code))
    }

    return result
  } catch (err) {
    if (err.name === 'AbortError') {
      console.error(`[openSky] ${code}: timeout`)
    } else {
      console.error(`[openSky] ${code}: ${err.message}`)
    }
    return []
  }
}

/**
 * 查询单个机场的 adsb.lol 数据（备用）
 */
async function queryAirportAdsbLol(airport) {
  const { lat, lon, code } = airport
  if (lat == null || lon == null) return []

  const radiusKm = Math.round(nmToKm(ADSB_RADIUS_NM))
  const url = `https://api.adsb.lol/v2/lat/${lat}/lon/${lon}/dist/${radiusKm}`

  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) })
    if (!response.ok) {
      console.error(`[openSky] ${code} (adsb.lol): HTTP ${response.status}`)
      return []
    }
    const data = await response.json()
    if (!data || !Array.isArray(data.ac)) return []

    return data.ac.map(ac => ({
      id: ac.icao || ac.hex || '',
      callsign: (ac.flight || '').trim(),
      icao24: ac.icao || ac.hex || '',
      aircraftType: ac.t || '',
      lat: ac.lat,
      lon: ac.lon,
      altitude: ac.alt_geom != null ? ac.alt_geom * 0.3048 : (ac.alt_baro != null ? ac.alt_baro * 0.3048 : null),
      speed: ac.gs != null ? Math.round(ac.gs) : null,
      heading: ac.track != null ? Math.round(ac.track) : null,
      verticalRate: ac.baro_rate != null ? Math.round(ac.baro_rate * 60 * 3.28084) : null,
      category: null,
      onGround: ac.alt_geom === 0 || ac.gs === 0,
      dataSource: 'adsb.lol',
      hub: code,
      timestamp: Date.now(),
      originCountry: '',
    }))
  } catch (err) {
    if (err.name === 'AbortError') {
      console.error(`[openSky] ${code} (adsb.lol): timeout`)
    } else {
      console.error(`[openSky] ${code} (adsb.lol): ${err.message}`)
    }
    return []
  }
}

/**
 * 全量刷新：遍历所有机场，先试 OpenSky，失败则尝试 adsb.lol
 */
async function refreshAllAirports(airports) {
  const allAircraft = []
  const startTime = Date.now()

  for (let i = 0; i < airports.length; i += BATCH_SIZE) {
    const batch = airports.slice(i, i + BATCH_SIZE)
    console.log(`[openSky] Batch ${Math.floor(i / BATCH_SIZE) + 1}/${Math.ceil(airports.length / BATCH_SIZE)}: ${batch.map(a => a.code).join(', ')}`)

    const batchResults = await Promise.allSettled(
      batch.map(async (airport) => {
        let aircraft = await queryAirportOpenSky(airport)
        if (aircraft.length === 0) {
          aircraft = await queryAirportAdsbLol(airport)
        }
        return { code: airport.code, aircraft }
      })
    )

    for (const result of batchResults) {
      if (result.status === 'fulfilled') {
        allAircraft.push(...result.value.aircraft)
        console.log(`[openSky] ${result.value.code}: ${result.value.aircraft.length} aircraft`)
      }
    }

    // 批次间隔
    if (i + BATCH_SIZE < airports.length) {
      await new Promise(r => setTimeout(r, BATCH_INTERVAL_MS))
    }
  }

  console.log(`[openSky] Refresh done: ${allAircraft.length} unique aircraft in ${Date.now() - startTime}ms`)

  // 去重（按 icao24）
  const seen = new Map()
  for (const ac of allAircraft) {
    if (!seen.has(ac.icao24)) {
      seen.set(ac.icao24, ac)
    }
  }
  const unique = Array.from(seen.values())

  // 更新快照
  currentSnapshot = { aircraft: unique, updatedAt: new Date().toISOString() }

  // 更新轨迹
  const now = Date.now()
  for (const ac of unique) {
    trailStore.points.push({
      id: ac.icao24,
      cs: ac.callsign,
      t: now,
      lat: ac.lat,
      lon: ac.lon,
      h: ac.heading,
      s: ac.speed,
      alt: ac.altitude,
    })
  }

  // 裁剪过期轨迹 & 持久化
  pruneTrails()
  saveTrails()

  return unique
}

// ── 对外接口 ──────────────────────────────────────────

/**
 * 获取机场周边飞机数据
 *
 * @param {Array} airports - 机场列表 [{ code, lat, lon, name }]
 * @param {Object} opts
 * @param {boolean} opts.forceRefresh - 强制刷新（忽略缓存）
 * @returns {Promise<Array>} 飞机列表
 */
export async function fetchAircraftAroundAirports(airports, opts = {}) {
  const forceRefresh = opts && opts.forceRefresh

  // 如果已有快照且不过期，直接返回
  if (!forceRefresh && currentSnapshot.aircraft.length > 0) {
    const age = Date.now() - new Date(currentSnapshot.updatedAt).getTime()
    if (age < STALE_AIRCRAFT_MS) {
      return currentSnapshot.aircraft
    }
  }

  // 如果正在刷新，等待其结果
  if (refreshPromise) {
    try {
      return await refreshPromise
    } catch {
      // 失败则返回缓存
    }
  }

  // 启动刷新
  refreshPromise = refreshAllAirports(airports)
    .catch(err => {
      console.error('[openSky] Refresh failed:', err.message)
      return currentSnapshot.aircraft
    })
    .finally(() => {
      refreshPromise = null
    })

  return refreshPromise
}

/**
 * 获取飞机轨迹数据
 */
export function getTrails() {
  return trailStore
}

/**
 * AIS Ship Tracking Service
 *
 * Real-time AIS data from aisstream.io (WebSocket).
 * Maintains a persistent WebSocket connection and caches vessel positions.
 * Provides REST-friendly snapshots of vessel positions + port congestion.
 */

import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(__dirname, '..', '..', '..', 'data', 'static');
const STALE_TIMEOUT = 30 * 60 * 1000;
const PORT_RADIUS_NM = 25;
const ROUTE_ENDPOINT_EXCLUSION_NM = 3;
const PORT_RADIUS_OVERRIDES_NM: Record<string, number> = {
  'port-shanghai': 110,
  'port-ningbo': 90,
  'port-qingdao': 70,
  'port-tianjin': 70,
  'port-shenzhen': 60,
  'port-kwang': 60,
};

export interface AISVessel {
  id?: string;
  mmsi: number;
  name: string;
  lat: number;
  lon: number;
  speed: number;
  course: number;
  heading: number;
  navstat: number;
  vesselType: number;
  typeLabel: string;
  destination: string;
  eta: string;
  imo: number;
  length: number;
  width: number;
  draught: number;
  observedAt: string;
  lastUpdate: number;
}

export interface PortCongestion {
  portId: string;
  portName: string;
  portLat: number;
  portLon: number;
  totalVessels: number;
  berthed: number;
  anchored: number;
  approaching: number;
  departing: number;
  typeBreakdown: Record<string, number>;
  vessels: AISVessel[];
}

export interface RouteTransitVessel {
  id: string;
  mmsi?: number;
  name: string;
  lat: number;
  lon: number;
  speed: number;
  course: number;
  typeLabel: string;
  state: string;
  destination: string;
}

export interface RouteTransit {
  routeId: string;
  fromName: string;
  toName: string;
  inTransit: number;
  avgSpeed: number;
  typeBreakdown: Record<string, number>;
  vessels: RouteTransitVessel[];
}

export interface AISSnapshot {
  updatedAt: string;
  mode: 'live' | 'warming';
  ports: PortCongestion[];
  transits: RouteTransit[];
  totalVessels: number;
}

interface PortData {
  id: string;
  name: string;
  country: string;
  lat: number;
  lon: number;
  type: string;
  throughput: number;
  riskLevel: string;
}

interface RouteData {
  id: string;
  type: string;
  from: { name: string; lat: number; lon: number };
  to: { name: string; lat: number; lon: number };
  value: number;
  delayIndex: number;
  riskLevel: string;
}

interface CachedVessel {
  mmsi: number;
  name: string;
  lat: number;
  lon: number;
  speed: number;
  course: number;
  heading: number;
  navstat: number;
  vesselType: number;
  destination: string;
  eta: string;
  imo: number;
  length: number;
  width: number;
  draught: number;
  lastUpdate: number;
}

function loadJSON<T>(filename: string): T {
  const path = join(DATA_DIR, filename);
  return JSON.parse(readFileSync(path, 'utf-8')) as T;
}

function getTypeLabel(type: number): string {
  if (type >= 70 && type <= 79) return 'cargo';
  if (type >= 80 && type <= 89) return 'tanker';
  if (type >= 60 && type <= 69) return 'passenger';
  if (type >= 50 && type <= 59) return 'special';
  if (type >= 30 && type <= 39) return 'service';
  if (type === 40) return 'high-speed';
  return 'other';
}

function deriveState(vessel: CachedVessel): 'berthed' | 'anchored' | 'approaching' | 'underway' {
  if (vessel.navstat === 5 || vessel.speed < 0.5) return 'berthed';
  if (vessel.navstat === 1 || vessel.speed < 1) return 'anchored';
  if (vessel.speed < 3) return 'approaching';
  return 'underway';
}

function haversineNM(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 3440.07;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(lat1 * Math.PI / 180)
      * Math.cos(lat2 * Math.PI / 180)
      * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function bearing(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const y = Math.sin(dLon) * Math.cos(lat2 * Math.PI / 180);
  const x = Math.cos(lat1 * Math.PI / 180) * Math.sin(lat2 * Math.PI / 180)
    - Math.sin(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.cos(dLon);
  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
}

function normalizeText(value: string): string {
  return String(value || '')
    .toLowerCase()
    .replace(/\b(port of|port|harbor|harbour|terminal|anchorage|seaport)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, '');
}

function matchesPortName(portName: string, destination: string): boolean {
  const left = normalizeText(portName);
  const right = normalizeText(destination);
  if (!left || !right) return false;
  return left === right || left.includes(right) || right.includes(left);
}

function headingDelta(a: number, b: number): number {
  const delta = Math.abs((a || 0) - (b || 0)) % 360;
  return delta > 180 ? 360 - delta : delta;
}

function getPortRadiusNm(port: PortData): number {
  return PORT_RADIUS_OVERRIDES_NM[port.id] || PORT_RADIUS_NM;
}

const vesselCache = new Map<number, CachedVessel>();
const cacheStats = {
  updates: 0,
  connections: 0,
  connected: false,
  lastError: '',
  lastPing: 0,
  lastMessageAt: 0,
};

let ws: WebSocket | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let isConnecting = false;
let initialized = false;

function getApiKey(): string {
  return process.env.AISSTREAM_API_KEY || '';
}

function buildBoundingBoxes(): number[][][] {
  const ports: PortData[] = loadJSON('ports.json');
  const routes: RouteData[] = loadJSON('shipping-routes.json');
  const bboxes: number[][][] = [];
  const seen = new Set<string>();

  const addPoint = (lat: number, lon: number, buffer = 3) => {
    const key = `${Math.round(lat * 10)},${Math.round(lon * 10)},${buffer}`;
    if (seen.has(key)) return;
    seen.add(key);
    bboxes.push([
      [Math.max(-90, lat - buffer), Math.max(-180, lon - buffer)],
      [Math.min(90, lat + buffer), Math.min(180, lon + buffer)],
    ]);
  };

  for (const port of ports) addPoint(port.lat, port.lon, 3);
  for (const route of routes) {
    addPoint(route.from.lat, route.from.lon, 3);
    addPoint(route.to.lat, route.to.lon, 3);
  }

  bboxes.push([[12, 0], [35, 120]]);
  bboxes.push([[18, 108], [42, 126]]);
  bboxes.push([[20, 120], [36, 132]]);
  bboxes.push([[48, -10], [55, 10]]);
  bboxes.push([[1, 95], [10, 105]]);
  bboxes.push([[20, 30], [33, 38]]);
  bboxes.push([[5, -85], [12, -75]]);

  return bboxes;
}

function connectWebSocket(): void {
  if (isConnecting || ws) return;

  const apiKey = getApiKey();
  if (!apiKey) {
    cacheStats.lastError = 'AISSTREAM_API_KEY is not configured';
    cacheStats.connected = false;
    return;
  }

  isConnecting = true;

  try {
    ws = new WebSocket('wss://stream.aisstream.io/v0/stream');

    ws.on('open', () => {
      isConnecting = false;
      cacheStats.connected = true;
      cacheStats.lastError = '';
      cacheStats.connections += 1;

      const bboxes = buildBoundingBoxes();
      ws?.send(JSON.stringify({
        APIKey: apiKey,
        BoundingBoxes: bboxes,
        FilterMessageTypes: ['PositionReport', 'ShipStaticData'],
      }));
      console.log(`[AIS Live] Connected. Watching ${bboxes.length} zones`);
    });

    ws.on('message', (raw: WebSocket.RawData) => {
      cacheStats.lastPing = Date.now();
      cacheStats.lastMessageAt = cacheStats.lastPing;
      try {
        const payload = typeof raw === 'string' ? raw : raw.toString();
        handleAISMessage(JSON.parse(payload));
      } catch (error) {
        cacheStats.lastError = error instanceof Error ? error.message : String(error);
      }
    });

    ws.on('close', () => {
      cacheStats.connected = false;
      ws = null;
      isConnecting = false;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      reconnectTimer = setTimeout(connectWebSocket, 5000);
    });

    ws.on('error', (error) => {
      cacheStats.lastError = error.message;
    });
  } catch (error) {
    ws = null;
    isConnecting = false;
    cacheStats.connected = false;
    cacheStats.lastError = error instanceof Error ? error.message : String(error);
    if (reconnectTimer) clearTimeout(reconnectTimer);
    reconnectTimer = setTimeout(connectWebSocket, 10000);
  }
}

function handleAISMessage(message: any): void {
  const type = message?.MessageType;
  const meta = message?.Metadata || {};

  if (type === 'PositionReport' && message?.Message?.PositionReport) {
    const report = message.Message.PositionReport;
    const mmsi = Number(report.UserID);
    if (!Number.isFinite(mmsi)) return;

    const existing = vesselCache.get(mmsi);
    vesselCache.set(mmsi, {
      mmsi,
      name: existing?.name || meta.ShipName || `MMSI:${mmsi}`,
      lat: report.Latitude ?? meta.Latitude ?? existing?.lat ?? 0,
      lon: report.Longitude ?? meta.Longitude ?? existing?.lon ?? 0,
      speed: report.Sog ?? existing?.speed ?? 0,
      course: report.Cog ?? existing?.course ?? 0,
      heading: report.TrueHeading ?? meta.Heading ?? existing?.heading ?? 0,
      navstat: report.NavigationalStatus ?? existing?.navstat ?? 0,
      vesselType: existing?.vesselType ?? 0,
      destination: existing?.destination ?? '',
      eta: existing?.eta ?? '',
      imo: existing?.imo ?? 0,
      length: existing?.length ?? 0,
      width: existing?.width ?? 0,
      draught: existing?.draught ?? 0,
      lastUpdate: Date.now(),
    });
    cacheStats.updates += 1;
    return;
  }

  if (type === 'ShipStaticData' && message?.Message?.ShipStaticData) {
    const data = message.Message.ShipStaticData;
    const mmsi = Number(data.UserID);
    if (!Number.isFinite(mmsi)) return;

    const existing = vesselCache.get(mmsi) || {
      mmsi,
      name: '',
      lat: meta.Latitude ?? 0,
      lon: meta.Longitude ?? 0,
      speed: 0,
      course: 0,
      heading: 0,
      navstat: 0,
      vesselType: 0,
      destination: '',
      eta: '',
      imo: 0,
      length: 0,
      width: 0,
      draught: 0,
      lastUpdate: Date.now(),
    };

    existing.name = (data.Name || existing.name || '').trim();
    existing.vesselType = data.Type ?? existing.vesselType;
    existing.imo = data.ImoNumber ?? existing.imo;
    existing.length = data.Dimension?.Length ?? existing.length;
    existing.width = data.Dimension?.Beam ?? existing.width;
    existing.draught = data.MaximumStaticDraught ?? existing.draught;
    if (data.Destination) existing.destination = data.Destination.trim();
    if (data.Eta) existing.eta = data.Eta;
    existing.lastUpdate = Date.now();

    vesselCache.set(mmsi, existing);
    cacheStats.updates += 1;
  }
}

function getActiveVessels(): CachedVessel[] {
  const now = Date.now();
  const active: CachedVessel[] = [];

  for (const vessel of vesselCache.values()) {
    if (
      Number.isFinite(vessel.lat)
      && Number.isFinite(vessel.lon)
      && now - vessel.lastUpdate < STALE_TIMEOUT
    ) {
      active.push(vessel);
    }
  }

  return active;
}

function calcPortCongestion(ports: PortData[]): PortCongestion[] {
  const active = getActiveVessels();

  return ports.map((port) => {
    const portRadiusNm = getPortRadiusNm(port);
    const nearby: AISVessel[] = [];
    const typeBreakdown: Record<string, number> = {};
    let berthed = 0;
    let anchored = 0;
    let approaching = 0;
    let departing = 0;

    for (const vessel of active) {
      const dist = haversineNM(vessel.lat, vessel.lon, port.lat, port.lon);
      if (dist > portRadiusNm) continue;

      const typeLabel = getTypeLabel(vessel.vesselType);
      const state = deriveState(vessel);
      typeBreakdown[typeLabel] = (typeBreakdown[typeLabel] || 0) + 1;

      if (state === 'berthed') berthed += 1;
      else if (state === 'anchored') anchored += 1;
      else if (dist < Math.min(14, portRadiusNm * 0.4)) approaching += 1;
      else departing += 1;

      nearby.push({
        mmsi: vessel.mmsi,
        name: vessel.name,
        lat: Math.round(vessel.lat * 10000) / 10000,
        lon: Math.round(vessel.lon * 10000) / 10000,
        speed: Math.round(vessel.speed * 10) / 10,
        course: Math.round(vessel.course),
        heading: Math.round(vessel.heading),
        navstat: vessel.navstat,
        vesselType: vessel.vesselType,
        typeLabel,
        destination: vessel.destination,
        eta: vessel.eta,
        imo: vessel.imo,
        length: vessel.length,
        width: vessel.width,
        draught: vessel.draught,
        observedAt: new Date(vessel.lastUpdate).toISOString(),
        lastUpdate: vessel.lastUpdate,
      });
    }

    return {
      portId: port.id,
      portName: port.name,
      portLat: port.lat,
      portLon: port.lon,
      totalVessels: nearby.length,
      berthed,
      anchored,
      approaching,
      departing,
      typeBreakdown,
      vessels: nearby.sort((left, right) => left.name.localeCompare(right.name)),
    };
  });
}

function calcRouteTransits(routes: RouteData[]): RouteTransit[] {
  const active = getActiveVessels();
  const assignments = new Map<string, CachedVessel[]>();

  for (const route of routes) {
    assignments.set(route.id, []);
  }

  for (const vessel of active) {
    if (vessel.speed <= 2) continue;

    let bestRouteId = '';
    let bestScore = Number.POSITIVE_INFINITY;

    for (const route of routes) {
      const totalDist = haversineNM(route.from.lat, route.from.lon, route.to.lat, route.to.lon);
      const distFromStart = haversineNM(vessel.lat, vessel.lon, route.from.lat, route.from.lon);
      const distToEnd = haversineNM(vessel.lat, vessel.lon, route.to.lat, route.to.lon);

      if (distFromStart <= ROUTE_ENDPOINT_EXCLUSION_NM || distToEnd <= ROUTE_ENDPOINT_EXCLUSION_NM) continue;

      const corridorExcess = distFromStart + distToEnd - totalDist;
      const corridorLimit = Math.max(75, totalDist * 0.18);
      if (corridorExcess > corridorLimit) continue;

      const routeBearing = bearing(route.from.lat, route.from.lon, route.to.lat, route.to.lon);
      const headingPenalty = headingDelta(vessel.course || vessel.heading, routeBearing) * 0.55;
      const destinationBonus = matchesPortName(route.to.name, vessel.destination)
        ? 45
        : matchesPortName(route.from.name, vessel.destination)
          ? 20
          : 0;
      const score = corridorExcess + headingPenalty - destinationBonus;

      if (score < bestScore) {
        bestScore = score;
        bestRouteId = route.id;
      }
    }

    if (bestRouteId) {
      assignments.get(bestRouteId)?.push(vessel);
    }
  }

  return routes.map((route) => {
    const onRoute = assignments.get(route.id) || [];
    const typeBreakdown: Record<string, number> = {};

    for (const vessel of onRoute) {
      const label = getTypeLabel(vessel.vesselType);
      typeBreakdown[label] = (typeBreakdown[label] || 0) + 1;
    }

    const avgSpeed = onRoute.length
      ? onRoute.reduce((sum, vessel) => sum + vessel.speed, 0) / onRoute.length
      : 0;

    return {
      routeId: route.id,
      fromName: route.from.name,
      toName: route.to.name,
      inTransit: onRoute.length,
      avgSpeed: Math.round(avgSpeed * 10) / 10,
      typeBreakdown,
      vessels: onRoute.map((vessel) => ({
        id: `mmsi-${vessel.mmsi}`,
        name: vessel.name,
        lat: Math.round(vessel.lat * 10000) / 10000,
        lon: Math.round(vessel.lon * 10000) / 10000,
        speed: Math.round(vessel.speed * 10) / 10,
        course: Math.round(vessel.course),
        typeLabel: getTypeLabel(vessel.vesselType),
        state: deriveState(vessel),
        destination: vessel.destination || 'N/A',
      })),
    };
  });
}

function ensureInit(): void {
  if (initialized) return;
  initialized = true;
  connectWebSocket();
}

function buildGlobeVesselRecord(vessel: any, extra: Record<string, any> = {}) {
  const id = vessel.id || `mmsi-${vessel.mmsi}`;
  return {
    id,
    name: vessel.name,
    lat: Math.round(vessel.lat * 10000) / 10000,
    lon: Math.round(vessel.lon * 10000) / 10000,
    speed: Math.round((vessel.speed || 0) * 10) / 10,
    course: Math.round(vessel.course || 0),
    vesselType: vessel.typeLabel || vessel.vesselType || getTypeLabel(vessel.vesselType),
    state: vessel.state || deriveState(vessel),
    destination: vessel.destination || 'N/A',
    hubName: extra.hubName || vessel.destination || 'N/A',
    ...extra,
  };
}

export function warmAISConnection(): void {
  ensureInit();
}

export function getAISSnapshot(): AISSnapshot {
  ensureInit();

  const ports: PortData[] = loadJSON('ports.json');
  const routes: RouteData[] = loadJSON('shipping-routes.json');
  const activeCount = getActiveVessels().length;

  return {
    updatedAt: new Date().toISOString(),
    mode: activeCount > 0 ? 'live' : 'warming',
    ports: calcPortCongestion(ports),
    transits: calcRouteTransits(routes),
    totalVessels: activeCount,
  };
}

export function getAISVesselsForGlobe(): Array<{
  id: string;
  name: string;
  lat: number;
  lon: number;
  speed: number;
  course: number;
  vesselType: string;
  state: string;
  destination: string;
  hubName: string;
}> {
  ensureInit();
  const snapshot = getAISSnapshot();
  const visibleVessels = new Map<string, any>();

  for (const port of snapshot.ports) {
    const selectedPortVessels = [...(port.vessels || [])]
      .sort((left, right) => (right.speed - left.speed) || left.name.localeCompare(right.name))
      .slice(0, 8);

    for (const vessel of selectedPortVessels) {
      visibleVessels.set(
        vessel.id || `mmsi-${vessel.mmsi}`,
        buildGlobeVesselRecord(vessel, {
          hubId: port.portId,
          hubName: port.portName,
          trafficSource: 'port',
        }),
      );
    }
  }

  for (const transit of snapshot.transits) {
    const selectedTransitVessels = [...(transit.vessels || [])]
      .sort((left, right) => (right.speed - left.speed) || left.name.localeCompare(right.name))
      .slice(0, 10);

    for (const vessel of selectedTransitVessels) {
      visibleVessels.set(
        vessel.id || `mmsi-${vessel.mmsi}`,
        buildGlobeVesselRecord(vessel, {
          routeId: transit.routeId,
          hubName: transit.toName,
          trafficSource: 'route',
        }),
      );
    }
  }

  return Array.from(visibleVessels.values());
}

export function getPortCongestionSummary(): PortCongestion[] {
  return getAISSnapshot().ports;
}

export function getConnectionStatus(): object {
  ensureInit();
  return {
    connected: cacheStats.connected,
    vesselsCached: vesselCache.size,
    activeVessels: getActiveVessels().length,
    updates: cacheStats.updates,
    connections: cacheStats.connections,
    lastError: cacheStats.lastError,
    lastPing: cacheStats.lastPing ? new Date(cacheStats.lastPing).toISOString() : null,
    lastMessageAt: cacheStats.lastMessageAt ? new Date(cacheStats.lastMessageAt).toISOString() : null,
  };
}

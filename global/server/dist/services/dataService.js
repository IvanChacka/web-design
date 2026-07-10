import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { getAISSnapshot, getAISVesselsForGlobe, warmAISConnection, } from './aisService.js';
const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(__dirname, '..', '..', '..', 'data', 'static');
function loadJSON(filename) {
    const path = join(DATA_DIR, filename);
    const raw = readFileSync(path, 'utf-8');
    return JSON.parse(raw);
}
function normalizeText(value) {
    return String(value || '')
        .toLowerCase()
        .replace(/\b(port of|port|harbor|harbour|airport|terminal)\b/g, ' ')
        .replace(/[^a-z0-9]+/g, '');
}
function getPorts() {
    const rawPorts = loadJSON('ports.json');
    const snapshot = getAISSnapshot();
    const liveById = new Map(snapshot.ports.map((port) => [port.portId, port]));
    const liveByName = new Map(snapshot.ports.map((port) => [normalizeText(port.portName), port]));
    return rawPorts.map((port) => {
        const live = liveById.get(port.id) || liveByName.get(normalizeText(port.name));
        const topVesselTypes = Object.entries(live?.typeBreakdown || {})
            .sort((left, right) => right[1] - left[1])
            .slice(0, 4)
            .map(([type, count]) => ({ type, count }));
        return {
            id: port.id,
            type: 'port',
            name: port.name,
            country: port.country,
            lat: port.lat,
            lon: port.lon,
            value: port.throughput,
            riskLevel: port.riskLevel,
            metadata: {
                throughput: port.throughput,
                description: port.description,
                liveTraffic: live ? {
                    totalVessels: live.totalVessels,
                    berthed: live.berthed,
                    anchored: live.anchored,
                    approaching: live.approaching,
                    departing: live.departing,
                    typeBreakdown: live.typeBreakdown,
                    topVesselTypes,
                    updatedAt: snapshot.updatedAt,
                } : null,
            },
        };
    });
}
function getAirports() {
    const raw = loadJSON('airports.json');
    return raw.map((airport) => ({
        id: airport.id,
        type: 'airport',
        name: airport.name,
        country: airport.country,
        lat: airport.lat,
        lon: airport.lon,
        value: airport.cargoVolume,
        riskLevel: airport.riskLevel,
        metadata: {
            iata: airport.iata,
            cargoVolume: airport.cargoVolume,
            description: airport.description,
        },
    }));
}
function getStaticShippingRoutes() {
    const raw = loadJSON('shipping-routes.json');
    return raw.map((route) => ({
        id: route.id,
        type: 'shipping',
        from: route.from,
        to: route.to,
        value: route.value,
        metadata: {
            delayIndex: route.delayIndex,
            riskLevel: route.riskLevel,
        },
    }));
}
function getShippingRoutes() {
    const snapshot = getAISSnapshot();
    const transitsById = new Map(snapshot.transits.map((transit) => [transit.routeId, transit]));
    const staticRoutes = getStaticShippingRoutes();
    return staticRoutes.map((route) => {
        const transit = transitsById.get(route.id);
        return {
            ...route,
            metadata: {
                ...route.metadata,
                source: 'aisstream',
                activeVessels: transit?.inTransit || 0,
                avgSpeed: transit?.avgSpeed || 0,
                typeBreakdown: transit?.typeBreakdown || {},
                vesselPositions: transit?.vessels || [],
                updatedAt: snapshot.updatedAt,
            },
        };
    });
}
function getFlightRoutes() {
    const raw = loadJSON('flight-routes.json');
    return raw.map((route) => ({
        id: route.id,
        type: 'air',
        from: route.from,
        to: route.to,
        value: route.value,
        metadata: { delayIndex: route.delayIndex, riskLevel: route.riskLevel },
    }));
}
function getTradeRoutes() {
    const raw = loadJSON('trade-routes.json');
    return raw.map((route) => ({
        id: route.id,
        type: 'trade',
        from: route.from,
        to: route.to,
        value: route.value,
        metadata: { commodity: route.commodity, riskLevel: route.riskLevel },
    }));
}
function getMockFlights() {
    const raw = loadJSON('mock-flights.json');
    return raw.map((flight) => ({
        id: `flight-${flight.id}`,
        type: 'flight',
        name: flight.flight,
        lat: flight.lat,
        lon: flight.lon,
        speed: flight.speed,
        course: flight.course,
        altitude: flight.altitude,
        observedAt: new Date().toISOString(),
        metadata: { airline: flight.airline, departure: flight.departure, arrival: flight.arrival },
    }));
}
function getMockVessels() {
    const raw = loadJSON('mock-vessels.json');
    return raw.map((vessel) => ({
        id: `vessel-${vessel.id}`,
        type: 'vessel',
        name: vessel.name,
        lat: vessel.lat,
        lon: vessel.lon,
        speed: vessel.speed,
        course: vessel.course,
        observedAt: new Date().toISOString(),
        metadata: { mmsi: vessel.mmsi, vesselType: vessel.type, destination: vessel.destination },
    }));
}
function getRiskEvents() {
    const raw = loadJSON('risk-events.json');
    return raw.map((risk) => ({
        id: risk.id,
        type: risk.type,
        title: risk.title,
        severity: risk.severity,
        lat: risk.lat,
        lon: risk.lon,
        description: risk.description,
        metadata: {},
    }));
}
function jitterFlights(flights) {
    return flights.map((flight) => ({
        ...flight,
        lat: flight.lat + (Math.random() - 0.5) * 0.5,
        lon: flight.lon + (Math.random() - 0.5) * 0.5,
        speed: flight.speed + (Math.random() - 0.5) * 20,
        course: flight.course + (Math.random() - 0.5) * 10,
        observedAt: new Date().toISOString(),
    }));
}
function mapLiveVessels() {
    const vessels = getAISVesselsForGlobe();
    if (!vessels.length)
        return [];
    return vessels.map((vessel) => ({
        id: vessel.id,
        type: 'vessel',
        name: vessel.name,
        lat: vessel.lat,
        lon: vessel.lon,
        speed: vessel.speed,
        course: vessel.course,
        observedAt: new Date().toISOString(),
        metadata: {
            vesselType: vessel.vesselType,
            destination: vessel.destination,
            state: vessel.state,
            hubName: vessel.hubName,
        },
    }));
}
export function buildGlobalEntities() {
    warmAISConnection();
    const now = new Date();
    const ports = getPorts();
    const airports = getAirports();
    const shippingRoutes = getShippingRoutes();
    const flightRoutes = getFlightRoutes();
    const tradeRoutes = getTradeRoutes();
    const flights = getFlightsLive();
    const liveVessels = mapLiveVessels();
    const vessels = liveVessels.length > 0 ? liveVessels : getMockVessels();
    const risks = getRiskEvents();
    return {
        updatedAt: now.toISOString(),
        points: [...ports, ...airports],
        movingObjects: [...flights, ...vessels],
        routes: [...shippingRoutes, ...flightRoutes, ...tradeRoutes],
        risks,
    };
}
export function buildSummary() {
    const entities = buildGlobalEntities();
    const ports = entities.points.filter((point) => point.type === 'port');
    const airports = entities.points.filter((point) => point.type === 'airport');
    const flights = entities.movingObjects.filter((item) => item.type === 'flight');
    const vessels = entities.movingObjects.filter((item) => item.type === 'vessel');
    const totalVolume = entities.routes.reduce((sum, route) => sum + (route.value || 0), 0);
    const delays = entities.routes
        .filter((route) => route.metadata.delayIndex != null)
        .map((route) => route.metadata.delayIndex);
    const avgDelay = delays.length > 0
        ? delays.reduce((sum, delay) => sum + delay, 0) / delays.length
        : 0;
    const highRiskCount = entities.routes.filter((route) => route.metadata.riskLevel === 'high').length;
    return {
        updatedAt: entities.updatedAt,
        activePorts: ports.length,
        activeAirports: airports.length,
        activeFlights: flights.length,
        activeVessels: vessels.length,
        totalRouteVolume: totalVolume,
        avgDelayIndex: Math.round(avgDelay * 10) / 10,
        highRiskCount,
    };
}
export function getFlightsLatest() {
    return getFlightsLive();
}
// ── Real Aircraft from ADSB.lol (bypasses openSky.service.mjs) ─────
/**
 * Fetch real aircraft from ADSB.lol for top 20 airports.
 * Spawns a subprocess that uses hubCsvLoader + airRouteNetwork (imported via CJS require)
 * to load airport positions, then queries ADSB.lol directly.
 * Hard 70s timeout kills any stuck requests.
 */
export async function loadFlightsLive() {
    try {
        const servicesDir = join(__dirname, '..', '..', 'services');
        // Query the first 5 airports to get fast initial results (20 total takes too long with rate limits)
        const topAirports = [
            { code: 'HKG', lat: 22.3193, lon: 113.9188, radius: 200 },
            { code: 'ANC', lat: 61.1743, lon: -149.9962, radius: 200 },
            { code: 'LAX', lat: 33.9416, lon: -118.4085, radius: 200 },
            { code: 'DXB', lat: 25.2532, lon: 55.3657, radius: 200 },
            { code: 'MEM', lat: 35.0424, lon: -89.9767, radius: 200 },
        ];
        const results = [];
        for (const hub of topAirports) {
            try {
                const radiusNm = Math.round(Math.min(hub.radius, 200) * 0.54);
                const url = `https://api.adsb.lol/v2/point/${hub.lat}/${hub.lon}/${radiusNm}`;
                const json = await new Promise((resolve, reject) => {
                    const cmd = [
                        `try { (Invoke-RestMethod -Uri '${url}' -TimeoutSec 10 -UseBasicParsing).ac | ConvertTo-Json -Compress } catch { '' }`,
                    ].join(' ');
                    execFile('powershell', ['-NoProfile', '-Command', cmd], {
                        timeout: 15_000,
                        maxBuffer: 2 * 1024 * 1024,
                    }, (err, stdout) => {
                        if (stdout && stdout.trim())
                            resolve(stdout.trim());
                        else
                            reject(err || new Error('no data'));
                    });
                });
                const records = JSON.parse(json);
                if (!Array.isArray(records))
                    continue;
                for (const raw of records) {
                    const callsign = (raw.flight || '').trim().replace(/\s+/g, '');
                    if (!callsign || raw.lat == null || raw.lon == null)
                        continue;
                    const lat = parseFloat(raw.lat);
                    const lon = parseFloat(raw.lon);
                    if (isNaN(lat) || isNaN(lon))
                        continue;
                    results.push({
                        id: `${callsign}-${Date.now()}`,
                        type: 'flight',
                        name: callsign,
                        lat, lon,
                        speed: raw.gs ?? 0,
                        course: raw.track ?? 0,
                        altitude: raw.alt_baro ?? 0,
                        observedAt: new Date().toISOString(),
                        metadata: {
                            hubId: hub.code,
                            hubCode: hub.code,
                            hubName: hub.code,
                            icao24: String(raw.hex || '').trim(),
                            aircraftType: String(raw.t || '').trim(),
                            onGround: raw.alt_baro === 'ground' || false,
                            isCargoCandidate: false,
                            dataSource: 'adsb',
                            routeId: '',
                            routeFromHubName: '',
                            routeToHubName: '',
                        },
                    });
                }
            }
            catch {
                // airport failed, skip
            }
        }
        return results;
    }
    catch (err) {
        console.warn('[dataService] Failed to load live flights:', err instanceof Error ? err.message : String(err));
        return [];
    }
}
/** Cached live aircraft with TTL */
let liveAircraftCache = { data: [], updatedAt: 0 };
export async function refreshLiveAircraft() {
    const FLIGHT_CACHE_TTL_MS = 60_000;
    const now = Date.now();
    if (liveAircraftCache.data.length && (now - liveAircraftCache.updatedAt) < FLIGHT_CACHE_TTL_MS) {
        return;
    }
    const flights = await loadFlightsLive();
    if (flights.length) {
        liveAircraftCache = { data: flights, updatedAt: now };
        console.log(`[dataService] Loaded ${flights.length} live aircraft`);
    }
}
/** In-progress refresh; prevents concurrent refreshes */
let refreshInFlight = null;
export function getFlightsLive() {
    // If first time and cache empty, kick off refresh (won't await)
    if (!liveAircraftCache.data.length && !refreshInFlight) {
        refreshInFlight = refreshLiveAircraft().finally(() => { refreshInFlight = null; });
    }
    return liveAircraftCache.data;
}
/** Kick off first ADSB fetch in background (non-blocking) */
let preloadTriggered = false;
export function preloadLiveAircraft() {
    if (!preloadTriggered) {
        preloadTriggered = true;
        getFlightsLive(); // triggers refreshInFlight if cache empty
    }
}
export function getVesselsLatest() {
    const live = mapLiveVessels();
    return live.length > 0 ? live : getMockVessels();
}

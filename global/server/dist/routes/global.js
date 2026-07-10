import { buildGlobalEntities, buildSummary, getFlightsLatest, getVesselsLatest, refreshLiveAircraft, } from '../services/dataService.js';
import { getAISSnapshot, getAISVesselsForGlobe, getPortCongestionSummary, getConnectionStatus, } from '../services/aisService.js';
/** First flight request — triggers ADSB via subprocess, polls cache for up to 40s */
let firstFlightPromise = null;
function ensureFirstFlights() {
    if (!firstFlightPromise) {
        firstFlightPromise = (async () => {
            refreshLiveAircraft();
            const pollStart = Date.now();
            while (Date.now() - pollStart < 40_000) {
                if (getFlightsLatest().length > 0)
                    return;
                await new Promise((r) => setTimeout(r, 2_000));
            }
            console.log('[aircraft] First batch not ready within 40s (free API rate-limited), will retry on next request');
        })();
    }
    return firstFlightPromise;
}
export default async function globalRoutes(fastify) {
    // GET /api/global/entities - Main data endpoint
    fastify.get('/api/global/entities', async (_req, reply) => {
        await ensureFirstFlights();
        const data = buildGlobalEntities();
        return reply.send(data);
    });
    // GET /api/global/summary - KPI summary
    fastify.get('/api/global/summary', async (_req, reply) => {
        await ensureFirstFlights();
        const data = buildSummary();
        return reply.send(data);
    });
    // GET /api/flights/latest - Latest flight positions
    fastify.get('/api/flights/latest', async (_req, reply) => {
        await ensureFirstFlights();
        const data = getFlightsLatest();
        return reply.send(data);
    });
    // GET /api/vessels/latest - Latest vessel positions
    fastify.get('/api/vessels/latest', async (_req, reply) => {
        const data = getVesselsLatest();
        return reply.send(data);
    });
    // ── AIS Routes (new) ──────────────────────────────────
    // GET /api/vessels/live-ais - Real/simulated vessel positions for globe
    fastify.get('/api/vessels/live-ais', async (_req, reply) => {
        const vessels = getAISVesselsForGlobe();
        return reply.send({
            updatedAt: new Date().toISOString(),
            vessels,
        });
    });
    // GET /api/vessels/ais-snapshot - Full AIS snapshot with port congestion
    fastify.get('/api/vessels/ais-snapshot', async (_req, reply) => {
        return reply.send(getAISSnapshot());
    });
    // GET /api/vessels/port-congestion - Port congestion data only
    fastify.get('/api/vessels/port-congestion', async (_req, reply) => {
        return reply.send(getPortCongestionSummary());
    });
    // GET /api/vessels/ais-status - Connection status
    fastify.get('/api/vessels/ais-status', async (_req, reply) => {
        return reply.send(getConnectionStatus());
    });
    // ── Legacy Routes ────────────────────────────────────
    // GET /api/routes - All routes
    fastify.get('/api/routes', async (_req, reply) => {
        const entities = buildGlobalEntities();
        return reply.send(entities.routes);
    });
    // GET /api/risks/latest - Latest risk events
    fastify.get('/api/risks/latest', async (_req, reply) => {
        const entities = buildGlobalEntities();
        return reply.send(entities.risks);
    });
}

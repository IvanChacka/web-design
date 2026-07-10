import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { config } from 'dotenv';
// load .env from project root: server/src/ -> server/ -> global/ -> .env
const __dirname = dirname(fileURLToPath(import.meta.url));
config({ path: join(__dirname, '..', '..', '..', '.env') });
import Fastify from 'fastify';
import cors from '@fastify/cors';
import globalRoutes from './routes/global.js';
import { preloadLiveAircraft } from './services/dataService.js';
const PORT = parseInt(process.env.PORT || '3001', 10);
async function main() {
    const app = Fastify({ logger: { level: 'debug' } });
    await app.register(cors, {
        origin: true,
        methods: ['GET', 'POST', 'OPTIONS'],
    });
    // Register routes first (server starts responding immediately)
    await app.register(globalRoutes);
    // Kick off ADSB fetch in background — first API request will wait up to 40s
    preloadLiveAircraft();
    console.log('[server] ADSB preload triggered in background');
    try {
        await app.listen({ port: PORT, host: '0.0.0.0' });
        console.log(`🌐 Global server running on http://localhost:${PORT}`);
    }
    catch (err) {
        app.log.error(err);
        process.exit(1);
    }
}
main();
process.on('uncaughtException', (err) => {
    console.error('[FATAL] Uncaught exception:', err.message);
    if (err.stack)
        console.error(err.stack);
});
process.on('unhandledRejection', (reason) => {
    console.error('[FATAL] Unhandled rejection:', reason instanceof Error ? reason.message + '\n' + reason.stack : String(reason));
});
process.on('beforeExit', (code) => { console.error('[PROCESS] beforeExit, code:', code); });
process.on('exit', (code) => { console.error('[PROCESS] exit, code:', code); });

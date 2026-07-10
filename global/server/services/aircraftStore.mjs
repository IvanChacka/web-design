// aircraftStore.mjs — 飞机位置持久化（内存 + 可选文件）
// 存储结构: Map<icao24, point[]>
// point: { lat, lon, altitude, speed, heading, observedAt }
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(__dirname, '..', 'data');
const STORE_PATH = join(DATA_DIR, 'aircraft-points.json');

const MAX_AGE_MS = 24 * 3600 * 1000; // 24 hours
const CLEAN_INTERVAL_MS = 60 * 60 * 1000; // every hour

class AircraftStore {
  constructor() {
    /** @type {Map<string, Array<{lat: number, lon: number, altitude: number, speed: number, heading: number, observedAt: string}>>} */
    this._store = new Map();
    this._dirty = false;
    this._cleanTimer = null;

    // Load persisted data on startup
    this._loadFromFile();
    this._startCleanTimer();
  }

  /**
   * Add a point for an aircraft
   * @param {string} icao24
   * @param {{ lat: number, lon: number, altitude: number, speed: number, heading: number }} point
   */
  addPoint(icao24, point) {
    if (!icao24) return;
    const entry = {
      lat: point.lat,
      lon: point.lon,
      altitude: point.altitude || 0,
      speed: point.speed || 0,
      heading: point.heading || 0,
      displayHeading: point.displayHeading || point.heading || 0,
      onGround: point.onGround === true,
      dataSource: point.dataSource || '',
      callsign: point.callsign || '',
      hubId: point.hubId || '',
      hubCode: point.hubCode || '',
      routeId: point.routeId || '',
      routeFromHubId: point.routeFromHubId || '',
      routeToHubId: point.routeToHubId || '',
      routeProgress: typeof point.routeProgress === 'number' ? point.routeProgress : null,
      routeDirection: point.routeDirection || 0,
      observedAt: new Date().toISOString(),
    };

    if (!this._store.has(icao24)) {
      this._store.set(icao24, []);
    }
    this._store.get(icao24).push(entry);
    this._dirty = true;

    // Persist every 50 points to reduce IO
    if (this._dirty && this._store.size % 50 < 5) {
      this._persist();
    }
  }

  /**
   * Get trail points for an aircraft within the last hoursBack
   * @param {string} icao24
   * @param {number} hoursBack
   * @returns {Array<{lat: number, lon: number, altitude: number, speed: number, heading: number, observedAt: string}>}
   */
  getTrail(icao24, hoursBack = 24) {
    const points = this._store.get(icao24);
    if (!points || points.length === 0) return [];

    const cutoff = Date.now() - hoursBack * 3600 * 1000;
    return points.filter(p => new Date(p.observedAt).getTime() >= cutoff);
  }

  /**
   * Get all ICAO24 codes in the store
   * @returns {string[]}
   */
  getAllIcao24s() {
    return Array.from(this._store.keys());
  }

  /**
   * Get stale ICAO24s (no points in the last N hours)
   * @param {number} hoursStale
   * @returns {string[]}
   */
  getStaleIcao24s(hoursStale = 6) {
    const cutoff = Date.now() - hoursStale * 3600 * 1000;
    const stale = [];
    for (const [icao24, points] of this._store) {
      if (points.length === 0) {
        stale.push(icao24);
        continue;
      }
      const lastObserved = new Date(points[points.length - 1].observedAt).getTime();
      if (lastObserved < cutoff) {
        stale.push(icao24);
      }
    }
    return stale;
  }

  /**
   * Get the latest point for an aircraft
   * @param {string} icao24
   * @returns {null|{lat: number, lon: number, altitude: number, speed: number, heading: number, observedAt: string}}
   */
  getLatest(icao24) {
    const points = this._store.get(icao24);
    if (!points || points.length === 0) return null;
    return points[points.length - 1];
  }

  /**
   * Get the trail count (number of points) for an aircraft
   * @param {string} icao24
   * @returns {number}
   */
  getTrailLength(icao24) {
    const points = this._store.get(icao24);
    return points ? points.length : 0;
  }

  /**
   * Remove expired data (older than 24h)
   */
  cleanExpired() {
    const cutoff = Date.now() - MAX_AGE_MS;
    let removed = 0;
    for (const [icao24, points] of this._store) {
      const filtered = points.filter(p => new Date(p.observedAt).getTime() >= cutoff);
      if (filtered.length === 0) {
        this._store.delete(icao24);
        removed++;
      } else if (filtered.length < points.length) {
        this._store.set(icao24, filtered);
        removed += points.length - filtered.length;
      }
    }
    if (removed > 0) {
      this._dirty = true;
      console.log(`[aircraftStore] Cleaned ${removed} expired points`);
      this._persist();
    }
  }

  /**
   * Persist store to file
   */
  _persist() {
    try {
      if (!existsSync(DATA_DIR)) {
        mkdirSync(DATA_DIR, { recursive: true });
      }
      const obj = {};
      for (const [key, points] of this._store) {
        obj[key] = points;
      }
      writeFileSync(STORE_PATH, JSON.stringify(obj, null, 2), 'utf-8');
      this._dirty = false;
    } catch (err) {
      console.warn('[aircraftStore] Failed to persist:', err.message);
    }
  }

  /**
   * Load store from file
   */
  _loadFromFile() {
    try {
      if (!existsSync(STORE_PATH)) return;
      const raw = readFileSync(STORE_PATH, 'utf-8');
      const obj = JSON.parse(raw);
      let count = 0;
      for (const [icao24, points] of Object.entries(obj)) {
        if (Array.isArray(points) && points.length > 0) {
          this._store.set(icao24, points);
          count += points.length;
        }
      }
      console.log(`[aircraftStore] Loaded ${this._store.size} aircraft, ${count} points from ${STORE_PATH}`);
    } catch (err) {
      console.warn('[aircraftStore] Failed to load from file:', err.message);
    }
  }

  _startCleanTimer() {
    this._cleanTimer = setInterval(() => {
      this.cleanExpired();
    }, CLEAN_INTERVAL_MS);
    // Unref so it doesn't keep the process alive
    if (this._cleanTimer && this._cleanTimer.unref) {
      this._cleanTimer.unref();
    }
  }

  destroy() {
    if (this._cleanTimer) {
      clearInterval(this._cleanTimer);
      this._cleanTimer = null;
    }
    this._persist();
  }
}

// Singleton
let instance = null;
export function getAircraftStore() {
  if (!instance) {
    instance = new AircraftStore();
  }
  return instance;
}

// For backwards compatibility / direct use
export default AircraftStore;

// hubCsvLoader.mjs — Load trade hubs from CSV
// Fields: id,type,code,name,country,lat,lon,bboxRadiusKm,products,industries,description
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const CSV_PATH = join(__dirname, '..', '..', 'data', 'static', 'trade-hubs.csv');

const DEFAULT_BBOX = { airport: 250, port: 80 };

let cachedHubs = null;

export function loadHubs(forceReload = false) {
  if (cachedHubs && !forceReload) return cachedHubs;

  if (!existsSync(CSV_PATH)) {
    console.warn('[hubCsvLoader] CSV not found at', CSV_PATH);
    cachedHubs = [];
    return cachedHubs;
  }

  const raw = readFileSync(CSV_PATH, 'utf-8').replace(/^\uFEFF/, '');
  const lines = raw.trim().split('\n');
  if (lines.length < 2) { cachedHubs = []; return cachedHubs; }

  const headers = lines[0].split(',').map(h => h.trim());
  const hubs = [];

  for (let i = 1; i < lines.length; i++) {
    const vals = parseCSVLine(lines[i]);
    if (vals.length < 8) continue;

    const row = {};
    headers.forEach((h, idx) => { row[h] = vals[idx] || ''; });

    const lat = parseFloat(row.lat);
    const lon = parseFloat(row.lon);
    if (isNaN(lat) || isNaN(lon)) continue;

    const radius = row.bboxRadiusKm
      ? parseFloat(row.bboxRadiusKm)
      : DEFAULT_BBOX[row.type] || 80;

    hubs.push({
      id: row.id || '',
      type: row.type || 'airport',
      code: row.code || '',
      name: row.name || '',
      country: row.country || '',
      lat,
      lon,
      bboxRadiusKm: radius,
      metadata: {
        products: row.products || '',
        industries: row.industries || '',
        description: row.description || '',
      },
    });
  }

  cachedHubs = hubs;
  console.log(`[hubCsvLoader] Loaded ${hubs.length} hubs (${hubs.filter(h => h.type === 'airport').length} airports, ${hubs.filter(h => h.type === 'port').length} ports)`);
  return hubs;
}

/** Simple CSV line parser (handles quoted fields) */
function parseCSVLine(line) {
  const result = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export function getHubById(id) {
  const hubs = loadHubs();
  return hubs.find(h => h.id === id) || null;
}

export function getHubsByType(type) {
  const hubs = loadHubs();
  return hubs.filter(h => h.type === type);
}

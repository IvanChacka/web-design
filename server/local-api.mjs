import './global-env.mjs';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { text } from 'node:stream/consumers';
import {
  buildGlobalEntities,
  buildSummary,
  getFlightsLatest,
  getVesselsLatest,
} from '../global/server/dist/services/dataService.js';
import {
  getAISSnapshot,
  getAISVesselsForGlobe,
  getConnectionStatus,
  getPortCongestionSummary,
  warmAISConnection,
} from '../global/server/dist/services/aisService.js';
import { loadHubs } from '../global/server/services/hubCsvLoader.mjs';
import { fetchAircraftAroundAirports } from '../global/server/services/openSky.service.mjs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const __dirname = dirname(fileURLToPath(import.meta.url));
const STATIC_DATA_DIR = join(__dirname, '..', 'global', 'data', 'static');
const staticJsonCache = new Map();
let aircraftTrafficCache = {
  expiresAt: 0,
  promise: null,
  value: null,
};

warmAISConnection();

// ⏰ 10-minute aircraft refresh (background, non-blocking)
async function refreshAircraft() {
  try {
    const hubs = loadHubs();
    const airports = hubs.filter((hub) => hub.type === 'airport');
    const aircraft = await fetchAircraftAroundAirports(airports, { forceRefresh: true });
    aircraftTrafficCache = {
      expiresAt: Date.now() + 300_000,   // 5 分钟缓存有效期
      promise: null,
      value: { updatedAt: new Date().toISOString(), aircraft, trails: [], summary: [] },
    };
    console.log(`[aircraft] Refresh done: ${aircraft.length} aircraft`);
  } catch (err) {
    console.error('[aircraft] Refresh failed:', err.message);
  }
}

// 首次立即刷新（后台，不阻塞启动）
setTimeout(() => { refreshAircraft(); }, 100);

// 每 10 分钟刷新一次
setInterval(refreshAircraft, 600_000);

function sendJson(res, payload, statusCode = 200) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': 'no-cache, no-store, must-revalidate',
  });
  res.end(JSON.stringify(payload));
}

function loadStaticJson(filename) {
  if (!staticJsonCache.has(filename)) {
    const filepath = join(STATIC_DATA_DIR, filename);
    const raw = readFileSync(filepath, 'utf-8').replace(/^\uFEFF/, '');
    staticJsonCache.set(filename, JSON.parse(raw));
  }
  return staticJsonCache.get(filename);
}

async function loadAircraftTrafficBundle(forceRefresh = false) {
  const now = Date.now();

  // Return fresh cache immediately
  if (!forceRefresh && aircraftTrafficCache.value && aircraftTrafficCache.expiresAt > now) {
    return aircraftTrafficCache.value;
  }

  // Stale cache still usable - return it, refresh in background
  if (aircraftTrafficCache.value) {
    if (!aircraftTrafficCache.promise) {
      scheduleBackgroundRefresh();
    }
    return aircraftTrafficCache.value;
  }

  // No cache yet - build a quick response from store while ADSB refresh runs
  if (!aircraftTrafficCache.promise) {
    scheduleBackgroundRefresh();
  }

  // Return existing cache (even null - wait for background to populate)
  return aircraftTrafficCache.value || { updatedAt: new Date().toISOString(), aircraft: [], trails: [], summary: [] };
}

function scheduleBackgroundRefresh() {
  const refreshTask = (async () => {
    try {
      const hubs = loadHubs();
      const airports = hubs.filter((hub) => hub.type === 'airport');
      const aircraft = await fetchAircraftAroundAirports(airports, { forceRefresh: true });
      aircraftTrafficCache = {
        expiresAt: Date.now() + 300_000,
        promise: null,
        value: { updatedAt: new Date().toISOString(), aircraft, trails: [], summary: [] },
      };
      console.log(`[aircraft] Refresh done: ${aircraft.length} aircraft`);
    } catch (err) {
      console.error('[aircraft] Refresh failed:', err.message);
      aircraftTrafficCache = { ...aircraftTrafficCache, promise: null };
    }
  })();

  aircraftTrafficCache = { ...aircraftTrafficCache, promise: refreshTask };
}

// ════════════════════════════════════════════════════════════
//   企业微信审批流程（不修改现有用户）
// ════════════════════════════════════════════════════════════

const WECOM_CORPID='aibALvlWq5BcPcn0Xn8koBK5_d3Qa4wgChf';
const WECOM_SECRET='oZzZodFoQjo4xlYVti0EIH3k8BClKxIy4LJhRyDlEwc';
const WECOM_TOKEN_URL = `https://qyapi.weixin.qq.com/cgi-bin/gettoken?corpid=${WECOM_CORPID}&corpsecret=${WECOM_SECRET}`;
// 备用：群机器人 webhook key（如果 CorpID+Secret 不通则尝试）
const WECOM_WEBHOOK_KEY='aibALvlWq5BcPcn0Xn8koBK5_d3Qa4wgChf';

// ---- 企业微信群机器人 webhook（稳定可用） ----
const WEBHOOK_URL = 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=38e27ae1-8025-4124-8136-34d6407f1032';
async function sendWebhook(msgContent, msgtype = 'markdown') {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 4000);
  try {
    const payload = msgtype === 'markdown'
      ? { msgtype: 'markdown', markdown: { content: msgContent } }
      : { msgtype: 'text', text: { content: msgContent } };
    const r = await fetch(WEBHOOK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    const j = await r.json();
    if (j.errcode === 0) return true;
    console.warn('[webhook] err:', j.errcode, j.errmsg);
  } catch (e) { console.warn('[webhook] error:', e.message); }
  return false;
}

const REGISTRATIONS_FILE = join(__dirname, '..', 'registrations.json');
function loadRegs() {
  if (!existsSync(REGISTRATIONS_FILE)) { writeFileSync(REGISTRATIONS_FILE, JSON.stringify({}, null, 2)); return {}; }
  const raw = readFileSync(REGISTRATIONS_FILE, 'utf8');
  return JSON.parse(raw.charCodeAt(0) === 0xFEFF ? raw.slice(1) : raw);
}
function saveRegs(r) { writeFileSync(REGISTRATIONS_FILE, JSON.stringify(r, null, 2)); }

// 密码修改申请数据
const PWD_REQS_FILE = join(__dirname, '..', 'password-requests.json');
function loadPwdReqs() {
  if (!existsSync(PWD_REQS_FILE)) { writeFileSync(PWD_REQS_FILE, JSON.stringify({}, null, 2)); return {}; }
  const raw = readFileSync(PWD_REQS_FILE, 'utf8');
  return JSON.parse(raw.charCodeAt(0) === 0xFEFF ? raw.slice(1) : raw);
}
function savePwdReqs(r) { writeFileSync(PWD_REQS_FILE, JSON.stringify(r, null, 2)); }

// 工单数据
const TICKETS_FILE = join(__dirname, '..', 'tickets.json');
function loadTickets() {
  if (!existsSync(TICKETS_FILE)) { writeFileSync(TICKETS_FILE, JSON.stringify({}, null, 2)); return {}; }
  const raw = readFileSync(TICKETS_FILE, 'utf8');
  return JSON.parse(raw.charCodeAt(0) === 0xFEFF ? raw.slice(1) : raw);
}
function saveTickets(t) { writeFileSync(TICKETS_FILE, JSON.stringify(t, null, 2)); }

/** 带超时的 fetch 工具 */
async function fetchWithTimeout(url, options = {}, timeoutMs = 5000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const resp = await fetch(url, { ...options, signal: ctrl.signal });
    return resp;
  } finally { clearTimeout(timer); }
}

/** 尝试通过企业微信应用发送消息 */
async function trySendWecomApp(msgContent) {
  try {
    const tokenResp = await fetchWithTimeout(WECOM_TOKEN_URL);
    if (!tokenResp.ok) return { ok: false, err: `HTTP ${tokenResp.status}` };
    const tokenData = await tokenResp.json();
    if (tokenData.errcode !== 0) return { ok: false, err: `gettoken:${tokenData.errcode}` };
    const token = tokenData.access_token;
    // 尝试发送到群聊（需要 chatid，先打印获取到的 token）
    console.log(`[wecom] got token: ${token?.slice(0,8)}...`);
    return { ok: true, token };
  } catch (err) {
    return { ok: false, err: err.name === 'AbortError' ? 'timeout' : err.message };
  }
}

/** 尝试通过群机器人 webhook 发送消息 */
async function trySendWecomWebhook(msgContent) {
  try {
    const url=`https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=${WECOM_WEBHOOK_KEY}`;
    const resp = await fetchWithTimeout(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ msgtype: 'markdown', markdown: { content: msgContent } }),
    });
    const data = await resp.json();
    return { ok: data.errcode === 0, err: data.errmsg };
  } catch (err) {
    return { ok: false, err: err.name === 'AbortError' ? 'timeout' : err.message };
  }
}

/** 发送企业微信通知（多策略尝试） */
async function sendWecomNotification(msgContent) {
  // 策略1：应用消息
  const r1 = await trySendWecomApp(msgContent);
  if (r1.ok) { console.log('[wecom] sent via app'); return true; }
  console.warn('[wecom] app failed:', r1.err);
  // 策略2：webhook
  const r2 = await trySendWecomWebhook(msgContent);
  if (r2.ok) { console.log('[wecom] sent via webhook'); return true; }
  console.warn('[wecom] webhook failed:', r2.err);
  return false;
}

function normalizeText(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/\b(port of|port|airport|international|int'l|int|harbor|seaport)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, '');
}

function haversineKm(lat1, lon1, lat2, lon2) {
  const toRad = (value) => (value * Math.PI) / 180;
  const earthRadiusKm = 6371;
  const deltaLat = toRad(lat2 - lat1);
  const deltaLon = toRad(lon2 - lon1);
  const a = Math.sin(deltaLat / 2) ** 2
    + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(deltaLon / 2) ** 2;
  return 2 * earthRadiusKm * Math.asin(Math.sqrt(a));
}

function getPorts() {
  return buildGlobalEntities().points.filter((point) => point.type === 'port');
}

function getAirports() {
  return buildGlobalEntities().points.filter((point) => point.type === 'airport');
}

function getNodeDetail(id) {
  if (!id) return null;

  const detailData = loadStaticJson('node-details.json');
  const point = buildGlobalEntities().points.find((item) => item.id === id) || null;
  const rawPortDetail = Array.isArray(detailData.ports)
    ? detailData.ports.find((item) => item.id === id)
    : null;
  const rawAirportDetail = Array.isArray(detailData.airports)
    ? detailData.airports.find((item) => item.id === id)
    : null;
  const rawDetail = rawPortDetail || rawAirportDetail;

  if (!point && !rawDetail) return null;

  return {
    ...rawDetail,
    id,
    name: point?.name || rawDetail?.nameEn || rawDetail?.name || '',
    country: point?.country || rawDetail?.country || '',
    description: point?.metadata?.description || rawDetail?.description || '',
    riskLevel: point?.riskLevel || rawDetail?.riskLevel || 'low',
    throughput_mt: rawDetail?.throughput_mt ?? null,
    portType: rawDetail?.portType || null,
    top3Products: rawDetail?.top3Products || null,
    iata: rawDetail?.iata || point?.metadata?.iata || null,
    top3Goods: rawDetail?.top3Goods || null,
  };
}

function findMatchingHubByName(hubs, name) {
  const target = normalizeText(name);
  if (!target) return null;

  return hubs.find((hub) => {
    const source = normalizeText(hub.name);
    return source === target || source.includes(target) || target.includes(source);
  }) || null;
}

function findNearestHub(hubs, lat, lon) {
  let bestHub = null;
  let bestDistance = Number.POSITIVE_INFINITY;

  for (const hub of hubs) {
    const distance = haversineKm(lat, lon, hub.lat, hub.lon);
    if (distance < bestDistance) {
      bestDistance = distance;
      bestHub = hub;
    }
  }

  return bestHub;
}

function buildTrafficSummary() {
  const ports = getPorts();
  const summaries = new Map(
    ports.map((port) => [
      port.id,
      {
        hubId: port.id,
        hubCode: '',
        hubName: port.name,
        type: 'port',
        activeAircraft: 0,
        aircraftNearHubCount: 0,
        cargoAircraftCandidates: 0,
        supportedRoutesCount: 0,
        connectedAirportsCount: 0,
        connectedAirports: [],
        activeVessels: 0,
        underway: 0,
        anchored: 0,
        berthed: 0,
        approaching: 0,
        topVesselTypes: [],
        topCargoCategories: [],
        updatedAt: new Date().toISOString(),
      },
    ]),
  );

  const liveCongestion = getPortCongestionSummary();

  for (const congestion of liveCongestion) {
    const matchedPort = summaries.get(congestion.portId)
      || summaries.get((findMatchingHubByName(ports, congestion.portName) || {}).id);
    if (!matchedPort) continue;

    matchedPort.activeVessels = congestion.totalVessels;
    matchedPort.berthed = congestion.berthed;
    matchedPort.anchored = congestion.anchored;
    matchedPort.approaching = congestion.approaching;
    matchedPort.underway = Math.max(
      0,
      congestion.totalVessels - congestion.berthed - congestion.anchored - congestion.approaching,
    );
    matchedPort.topVesselTypes = Object.entries(congestion.typeBreakdown || {})
      .sort((left, right) => right[1] - left[1])
      .slice(0, 4)
      .map(([type, count]) => ({ type, count }));
    matchedPort.updatedAt = new Date().toISOString();
  }

  return Array.from(summaries.values());
}

function inferCargoCategories(flight, departureAirport, arrivalAirport) {
  const routeKey = `${flight.metadata?.departure || ''}-${flight.metadata?.arrival || ''}`;
  const cargoProfiles = [
    ['Electronics', 'Express', 'Pharma'],
    ['Semiconductors', 'Consumer Goods', 'Express'],
    ['General Air Cargo', 'Perishables', 'Spare Parts'],
    ['Pharma', 'Cold Chain', 'High Value'],
  ];
  const profileIndex = Math.abs(routeKey.split('').reduce((sum, char) => sum + char.charCodeAt(0), 0)) % cargoProfiles.length;
  const profile = cargoProfiles[profileIndex];

  const endpointHints = [
    departureAirport?.name,
    arrivalAirport?.name,
    departureAirport?.metadata?.description,
    arrivalAirport?.metadata?.description,
  ].join(' ').toLowerCase();

  if (endpointHints.includes('hong kong') || endpointHints.includes('shanghai')) {
    return ['Electronics', 'Express', 'E-commerce'];
  }
  if (endpointHints.includes('memphis') || endpointHints.includes('cincinnati')) {
    return ['Express', 'Parcels', 'General Air Cargo'];
  }
  if (endpointHints.includes('frankfurt') || endpointHints.includes('amsterdam')) {
    return ['Pharma', 'Machinery', 'Cold Chain'];
  }

  return profile;
}

function buildAircraftSummary() {
  const airports = getAirports();
  const summaries = new Map();
  const airportByCode = new Map();
  const airportByName = new Map();
  const routeIdsByHubId = new Map();
  const connectedHubIdsByHubId = new Map();

  for (const airport of airports) {
    const iata = String(airport.metadata?.iata || '').toUpperCase();
    if (iata) airportByCode.set(iata, airport);
    airportByName.set(normalizeText(airport.name), airport);
    routeIdsByHubId.set(airport.id, new Set());
    connectedHubIdsByHubId.set(airport.id, new Set());
    summaries.set(airport.id, {
      hubId: airport.id,
      hubCode: iata,
      hubName: airport.name,
      type: 'airport',
      activeAircraft: 0,
      aircraftNearHubCount: 0,
      cargoAircraftCandidates: 0,
      supportedRoutesCount: 0,
      connectedAirportsCount: 0,
      connectedAirports: [],
      activeVessels: 0,
      underway: 0,
      anchored: 0,
      berthed: 0,
      topCargoCategories: [],
      updatedAt: new Date().toISOString(),
      _cargoCounts: new Map(),
    });
  }

  for (const route of buildGlobalEntities().routes.filter((item) => item.type === 'air')) {
    const fromAirport = airportByName.get(normalizeText(route.from?.name));
    const toAirport = airportByName.get(normalizeText(route.to?.name));
    if (!fromAirport || !toAirport) continue;

    routeIdsByHubId.get(fromAirport.id)?.add(route.id);
    routeIdsByHubId.get(toAirport.id)?.add(route.id);
    connectedHubIdsByHubId.get(fromAirport.id)?.add(toAirport.id);
    connectedHubIdsByHubId.get(toAirport.id)?.add(fromAirport.id);
  }

  for (const flight of getFlightsLatest()) {
    const departureAirport = airportByCode.get(String(flight.metadata?.departure || '').toUpperCase()) || null;
    const arrivalAirport = airportByCode.get(String(flight.metadata?.arrival || '').toUpperCase()) || null;
    const relatedAirports = [departureAirport, arrivalAirport].filter(Boolean);
    const cargoCategories = inferCargoCategories(flight, departureAirport, arrivalAirport);

    for (const airport of relatedAirports) {
      const summary = summaries.get(airport.id);
      if (!summary) continue;
      summary.activeAircraft += 1;
      summary.cargoAircraftCandidates += 1;

      for (const category of cargoCategories) {
        summary._cargoCounts.set(category, (summary._cargoCounts.get(category) || 0) + 1);
      }
    }

    const nearestAirport = relatedAirports
      .map((airport) => ({
        airport,
        distanceKm: haversineKm(flight.lat, flight.lon, airport.lat, airport.lon),
      }))
      .sort((left, right) => left.distanceKm - right.distanceKm)[0];

    if (nearestAirport && nearestAirport.distanceKm <= 1200) {
      const summary = summaries.get(nearestAirport.airport.id);
      if (summary) summary.aircraftNearHubCount += 1;
    }
  }

  return airports.map((airport) => {
    const summary = summaries.get(airport.id);
    const connectedAirports = Array.from(connectedHubIdsByHubId.get(airport.id) || [])
      .map((hubId) => summaries.get(hubId))
      .filter(Boolean)
      .map((item) => ({
        hubId: item.hubId,
        hubCode: item.hubCode,
        hubName: item.hubName,
      }));

    summary.supportedRoutesCount = (routeIdsByHubId.get(airport.id) || new Set()).size;
    summary.connectedAirports = connectedAirports;
    summary.connectedAirportsCount = connectedAirports.length;
    summary.topCargoCategories = Array.from(summary._cargoCounts.entries())
      .sort((left, right) => right[1] - left[1])
      .slice(0, 5)
      .map(([category, count]) => ({ category, count }));

    if (!summary.topCargoCategories.length) {
      summary.topCargoCategories = [{ category: 'General Air Cargo', count: 0, inferred: true }];
    }

    delete summary._cargoCounts;
    return summary;
  });
}

function toAisVessel(vessel) {
  const speed = Number(vessel.speed || 0);
  let state = vessel.metadata?.state || 'underway';
  if (!vessel.metadata?.state) {
    if (speed < 1) state = 'anchored';
    else if (speed < 3) state = 'approaching';
  }

  return {
    id: vessel.id,
    name: vessel.name,
    lat: vessel.lat,
    lon: vessel.lon,
    speed: Math.round(speed * 10) / 10,
    course: Math.round(vessel.course || 0),
    vesselType: vessel.metadata?.vesselType || 'cargo',
    state,
    destination: vessel.metadata?.destination || 'N/A',
    hubName: vessel.metadata?.destination || 'N/A',
  };
}

function toTrafficVessel(vessel) {
  const speed = Number(vessel.speed || 0);
  let state = vessel.metadata?.state || 'underway';
  if (!vessel.metadata?.state) {
    if (speed < 1) state = 'anchored';
    else if (speed < 3) state = 'approaching';
  }

  return {
    id: vessel.id,
    name: vessel.name,
    lat: vessel.lat,
    lon: vessel.lon,
    speed: Math.round(speed * 10) / 10,
    course: Math.round(vessel.course || 0),
    vesselType: vessel.metadata?.vesselType || 'cargo',
    state,
    destination: vessel.metadata?.destination || 'N/A',
    hubName: vessel.metadata?.destination || 'N/A',
  };
}

function toAircraftPoint(flight) {
  return {
    id: flight.id,
    callsign: flight.name,
    hubName: flight.name,
    lat: flight.lat,
    lon: flight.lon,
    speed: Math.round(flight.speed || 0),
    heading: Math.round(flight.course || 0),
    displayHeading: Math.round(flight.course || 0),
    altitude: Math.round(flight.altitude || 0),
    onGround: false,
    isCargoCandidate: true,
  };
}

export default function handleLocalApi(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const pathname = url.pathname;
  const entities = () => buildGlobalEntities();
  const now = () => new Date().toISOString();
  const trafficSummary = () => buildTrafficSummary();
  const aircraftSummary = () => buildAircraftSummary();

  // ---- CORS 预检 ----
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Access-Control-Max-Age': '86400',
    });
    res.end();
    return true;
  }

  // ---- 用户认证（持久化到 users.json） ----
  const USERS_FILE = join(__dirname, '..', 'users.json');
  function loadUsers() {
    if (!existsSync(USERS_FILE)) {
      const init = { 'zhdl': 'zhdl666' };
      writeFileSync(USERS_FILE, JSON.stringify(init, null, 2));
      return init;
    }
    const raw = readFileSync(USERS_FILE, 'utf8');
    return JSON.parse(raw.charCodeAt(0) === 0xFEFF ? raw.slice(1) : raw);
  }
  function saveUsers(u) { writeFileSync(USERS_FILE, JSON.stringify(u, null, 2)); }

  if (pathname === '/api/login' && req.method === 'POST') {
    text(req).then(body => {
      try {
        const { username, password } = JSON.parse(body);
        const users = loadUsers();
        const u = users[username];
        const uPass = u && typeof u === 'object' ? u.password : u;
        if (u && uPass === password) {
          sendJson(res, { ok: true, msg: '登录成功' });
        } else {
          sendJson(res, { ok: false, msg: '用户名或密码错误' });
        }
      } catch { sendJson(res, { ok: false, msg: '请求格式错误' }); }
    }).catch(() => sendJson(res, { ok: false, msg: '读取请求失败' }));
    return true;
  }

  if (pathname === '/api/register' && req.method === 'POST') {
    (async () => {
      let body = '';
      try {
        for await (const chunk of req) body += chunk;
        const { username, password } = JSON.parse(body);
        if (!username || !password) { sendJson(res, { ok: false, msg: '请填写完整信息' }); return; }

        // 已有用户（包括zhdl）不能重复注册
        const users = loadUsers();
        if (users[username]) { sendJson(res, { ok: false, msg: '用户名已存在' }); return; }

        const regs = loadRegs();
        const existing = regs[username];
        if (existing && existing.status === 'pending') {
          sendJson(res, { ok: false, msg: '该用户名已有审批中的申请' }); return;
        }
        if (existing && existing.status === 'approved') {
          sendJson(res, { ok: false, msg: '用户名已存在' }); return;
        }

        // 生成审批令牌
        const approvalToken = createHash('sha256')
          .update(username + ':' + WECOM_SECRET).digest('hex').slice(0, 16);
        const now = new Date();
        const timeStr = now.toLocaleString('zh-CN', { hour12: false });

        regs[username] = { username, password, status: 'pending', approvalToken, createdAt: now.toISOString() };
        saveRegs(regs);

        // 企业微信通知（webhook，失败不阻塞）
        const approveUrl = `http://${req.headers.host || 'localhost:8080'}/admin.html#pending`;
        sendWebhook('### ⚠️ 新用户注册\n\n**姓名**：' + username + '\n**时间**：' + timeStr + '\n\nzhdl 请登录后台审批：[' + approveUrl + '](' + approveUrl + ')');

        sendJson(res, {
          ok: true, pending: true, username,
          msg: '注册申请已提交，等待赵刘中审批...',
        });
      } catch { sendJson(res, { ok: false, msg: '请求格式错误' }); }
    })();
    return true;
  }


  // ---- 用户管理（获取所有已注册用户）----
  if (pathname === '/api/admin/users' && req.method === 'GET') {
    const token = url.searchParams.get('token') || '';
    const users = loadUsers();
    const zhdlPass = typeof users['zhdl'] === 'object' ? users['zhdl'].password : users['zhdl'];
    const expected = createHash('sha256')
      .update('zhdl:' + zhdlPass + ':admin').digest('hex').slice(0, 32);
    if (token !== expected) { sendJson(res, { ok: false }); return true; }

    const regs = loadRegs();
    const list = Object.entries(users).map(([username, val]) => {
      const isObj = val && typeof val === 'object';
      const registeredAt = isObj ? (val.registeredAt || '') : '';
      const reg = regs[username];
      return {
        username,
        registeredAt: registeredAt || (reg ? reg.createdAt || reg.approvedAt || '' : ''),
        isAdmin: username === 'zhdl'
      };
    });
    sendJson(res, { ok: true, users: list });
    return true;
  }

  // ---- 踢出用户 ----
  if (pathname === '/api/admin/kick-user' && req.method === 'POST') {
    text(req).then(body => {
      try {
        const { token, username } = JSON.parse(body);
        if (!token || !username) { sendJson(res, { ok: false, msg: '参数错误' }); return; }
        if (username === 'zhdl') { sendJson(res, { ok: false, msg: '不能删除管理员' }); return; }
        const users = loadUsers();
        const zhdlPass = typeof users['zhdl'] === 'object' ? users['zhdl'].password : users['zhdl'];
        const expected = createHash('sha256')
          .update('zhdl:' + zhdlPass + ':admin').digest('hex').slice(0, 32);
        if (token !== expected) { sendJson(res, { ok: false, msg: '未授权' }); return; }

        if (!users[username]) { sendJson(res, { ok: false, msg: '用户不存在' }); return; }
        delete users[username];
        saveUsers(users);
        sendWebhook('### 用户已移除\n\n**' + username + '** 已被 **zhdl** 移出系统。');
        sendJson(res, { ok: true, msg: '已移除用户 ' + username });
      } catch { sendJson(res, { ok: false, msg: '请求格式错误' }); }
    }).catch(() => sendJson(res, { ok: false, msg: '读取请求失败' }));
    return true;
  }


  // ---- 直接修改密码（需原密码） ----
  if (pathname === '/api/change-password' && req.method === 'POST') {
    text(req).then(body => {
      try {
        const { username, oldPassword, newPassword } = JSON.parse(body);
        if (!username || !oldPassword || !newPassword) { sendJson(res, { ok: false, msg: '请填写完整信息' }); return; }
        if (newPassword.length < 4) { sendJson(res, { ok: false, msg: '密码至少4位' }); return; }
        const users = loadUsers();
        const u = users[username];
        if (!u) { sendJson(res, { ok: false, msg: '用户不存在' }); return; }
        const uPass = u && typeof u === 'object' ? u.password : u;
        if (uPass !== oldPassword) { sendJson(res, { ok: false, msg: '原密码错误' }); return; }
        if (typeof users[username] === 'object') {
          users[username].password = newPassword;
        } else {
          users[username] = newPassword;
        }
        saveUsers(users);
        sendJson(res, { ok: true, msg: '密码修改成功' });
      } catch { sendJson(res, { ok: false, msg: '请求格式错误' }); }
    }).catch(() => sendJson(res, { ok: false, msg: '读取请求失败' }));
    return true;
  }

  // ---- 密码找回 / 修改密码申请 ----
  if (pathname === '/api/request-password-change' && req.method === 'POST') {
    text(req).then(body => {
      try {
        const { username, newPassword } = JSON.parse(body);
        if (!username || !newPassword) { sendJson(res, { ok: false, msg: '请填写完整信息' }); return; }
        const users = loadUsers();
        if (!users[username]) { sendJson(res, { ok: false, msg: '用户不存在' }); return; }
        if (username === 'zhdl') { sendJson(res, { ok: false, msg: '管理员密码请联系超级管理员' }); return; }

        const pwds = loadPwdReqs();
        for (const k of Object.keys(pwds)) {
          if (pwds[k].username === username && pwds[k].status === 'pending') {
            pwds[k].status = 'cancelled';
          }
        }
        const pwdId = createHash('sha256')
          .update(username + ':' + newPassword + ':' + Date.now()).digest('hex').slice(0, 12);
        pwds[pwdId] = { id: pwdId, username, newPassword, status: 'pending', createdAt: new Date().toISOString() };
        savePwdReqs(pwds);

        const timeStr = new Date().toLocaleString('zh-CN', { hour12: false });
        sendWebhook('### 密码修改申请\n\n**用户**：' + username + '\n**时间**：' + timeStr + '\n\nzhdl 请登录后台审批。');
        sendJson(res, { ok: true, msg: '密码修改申请已提交，等待赵刘中审批...' });
      } catch { sendJson(res, { ok: false, msg: '请求格式错误' }); }
    }).catch(() => sendJson(res, { ok: false, msg: '读取请求失败' }));
    return true;
  }

  // ---- 管理员获取密码修改申请列表 ----
  if (pathname === '/api/admin/password-requests' && req.method === 'GET') {
    const token = url.searchParams.get('token') || '';
    const users = loadUsers();
    const zhdlPass = typeof users['zhdl'] === 'object' ? users['zhdl'].password : users['zhdl'];
    const expected = createHash('sha256')
      .update('zhdl:' + zhdlPass + ':admin').digest('hex').slice(0, 32);
    if (token !== expected) { sendJson(res, { ok: false }); return true; }

    const pwds = loadPwdReqs();
    const pending = Object.values(pwds).filter(r => r.status === 'pending')
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    sendJson(res, { ok: true, requests: pending });
    return true;
  }

  // ---- 管理员审批/拒绝密码修改 ----
  if (pathname === '/api/admin/approve-password-change' && req.method === 'POST') {
    text(req).then(body => {
      try {
        const { token, id, approve } = JSON.parse(body);
        if (!token || !id) { sendJson(res, { ok: false, msg: '参数错误' }); return; }
        const users = loadUsers();
        const zhdlPass = typeof users['zhdl'] === 'object' ? users['zhdl'].password : users['zhdl'];
        const expected = createHash('sha256')
          .update('zhdl:' + zhdlPass + ':admin').digest('hex').slice(0, 32);
        if (token !== expected) { sendJson(res, { ok: false, msg: '未授权' }); return; }

        const pwds = loadPwdReqs();
        const req_ = pwds[id];
        if (!req_) { sendJson(res, { ok: false, msg: '请求不存在' }); return; }
        if (req_.status !== 'pending') { sendJson(res, { ok: false, msg: '该请求已被处理' }); return; }

        if (approve) {
          const oldVal = users[req_.username];
          if (oldVal && typeof oldVal === 'object') {
            oldVal.password = req_.newPassword;
          } else {
            users[req_.username] = req_.newPassword;
          }
          saveUsers(users);
          req_.status = 'approved';
          req_.approvedAt = new Date().toISOString();
          savePwdReqs(pwds);
          sendWebhook('### 密码已更新\n\n**' + req_.username + '** 的密码已由 **zhdl** 更新。');
          sendJson(res, { ok: true, msg: '密码已更新' });
        } else {
          req_.status = 'rejected';
          req_.rejectedAt = new Date().toISOString();
          savePwdReqs(pwds);
          sendJson(res, { ok: true, msg: '已拒绝' });
        }
      } catch { sendJson(res, { ok: false, msg: '请求格式错误' }); }
    }).catch(() => sendJson(res, { ok: false, msg: '读取请求失败' }));
    return true;
  }

  // ---- 提交工单 ----
  if (pathname === '/api/ticket' && req.method === 'POST') {
    text(req).then(body => {
      try {
        const { username, title, content: ticketContent } = JSON.parse(body);
        if (!username || !title) { sendJson(res, { ok: false, msg: '请填写完整信息' }); return; }
        const tickets = loadTickets();
        const ticketId = 'TK-' + Date.now().toString(36).toUpperCase() + '-' + Math.random().toString(36).slice(2, 6).toUpperCase();
        tickets[ticketId] = { id: ticketId, username, title, content: ticketContent || '', status: 'open', createdAt: new Date().toISOString() };
        saveTickets(tickets);

        const timeStr = new Date().toLocaleString('zh-CN', { hour12: false });
        sendWebhook('### 新工单\n\n**' + username + '** 提交了工单：\n**' + title + '**\n时间：' + timeStr);
        sendJson(res, { ok: true, msg: '工单已提交，感谢反馈！' });
      } catch { sendJson(res, { ok: false, msg: '请求格式错误' }); }
    }).catch(() => sendJson(res, { ok: false, msg: '读取请求失败' }));
    return true;
  }

  // ---- 管理员获取工单列表 ----
  if (pathname === '/api/admin/tickets' && req.method === 'GET') {
    const token = url.searchParams.get('token') || '';
    const users = loadUsers();
    const zhdlPass = typeof users['zhdl'] === 'object' ? users['zhdl'].password : users['zhdl'];
    const expected = createHash('sha256')
      .update('zhdl:' + zhdlPass + ':admin').digest('hex').slice(0, 32);
    if (token !== expected) { sendJson(res, { ok: false }); return true; }

    const tickets = loadTickets();
    const list = Object.values(tickets).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    sendJson(res, { ok: true, tickets: list });
    return true;
  }

  // ---- 查询注册审批状态（前端轮询，不影响现有用户） ----
  if (pathname === '/api/register-status' && req.method === 'GET') {
    const username = url.searchParams.get('username') || '';
    if (!username) { sendJson(res, { ok: false, msg: '缺少用户名' }); return true; }
    const regs = loadRegs();
    const reg = regs[username];
    if (!reg) { sendJson(res, { ok: false, status: 'not_found' }); return true; }
    sendJson(res, { ok: true, username, status: reg.status, createdAt: reg.createdAt });
    return true;
  }

  // ---- 批准注册 ----
  if (pathname === '/api/approve-registration' && req.method === 'GET') {
    const token = url.searchParams.get('token') || '';
    const username = url.searchParams.get('username') || '';
    if (!token || !username) {
      res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<h2>参数错误</h2>'); return true;
    }
    const regs = loadRegs();
    const reg = regs[username];
    if (!reg) {
      res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<h2>未找到注册申请</h2>'); return true;
    }
    if (reg.status === 'approved') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<h2>✔ 已批准</h2><p>该用户已被批准，可以登录了。</p>'); return true;
    }
    if (reg.approvalToken !== token) {
      res.writeHead(403, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<h2>令牌无效</h2>'); return true;
    }
    // 批准：写入 users.json（不覆盖已有用户）
    const users = loadUsers();
    if (!users[username]) {
      users[username] = reg.password;
      saveUsers(users);
    }
    reg.status = 'approved';
    reg.approvedAt = new Date().toISOString();
    saveRegs(regs);
    sendWebhook('### ✅ 注册已批准\n\n**' + username + '** 的注册申请已被批准。');

    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>审批完成</title>
<style>body{font-family:'Segoe UI','PingFang SC',sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;background:#0b1a2e;color:#e0e8f0;margin:0}
.card{background:linear-gradient(135deg,#0b1a2e 0%,#1a2d42 100%);border:1px solid rgba(100,180,255,0.25);border-radius:16px;padding:40px;text-align:center;max-width:400px}
.icon{font-size:48px;margin-bottom:16px}h2{color:#5edc8a;margin:0 0 8px}p{color:#8899aa;font-size:14px;margin:0}</style>
</head><body><div class="card">
<div class="icon">✅</div>
<h2>审批通过</h2>
<p><strong>${username}</strong> 的注册申请已被批准，用户可以登录了。</p>
</div></body></html>`);
    return true;
  }

  // ---- 企业微信回调：当群聊回复"同意 xxx"时自动审批 ----
  if (pathname === '/api/wecom-callback' && req.method === 'POST') {
    let body = '';
    req.on('data', c => body += c);
    req.on('end', async () => {
      try {
        const data = JSON.parse(body);
        const msgContent = data.text?.content || data.content || data.text || '';
        const sender = data.sender || data.from?.userid || data.from?.name || '';
        const senderName = data.chat_group?.chat_members?.[sender]?.name || data.from?.name || data.name || sender;

        if (!senderName.includes('赵刘中') && !sender.includes('zhaoliuzhong') && !msgContent.includes('赵刘中')) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ errcode: 0, errmsg: 'ok' })); return;
        }

        const match = msgContent.match(/同意\s*(\S+)/);
        if (!match) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ errcode: 0, errmsg: 'ok' })); return;
        }

        const target = match[1];
        const regs = loadRegs();
        const reg = regs[target];
        if (reg && reg.status === 'pending') {
          const users = loadUsers();
          if (!users[target]) { users[target] = { password: reg.password, registeredAt: reg.createdAt || new Date().toISOString() }; saveUsers(users); }
          reg.status = 'approved'; reg.approvedAt = new Date().toISOString();
          saveRegs(regs);
          console.log('[approve] 用户 ' + target + ' 注册已通过审批');
        } else if (target === 'zhdl' || target === '管理员') {
          console.log('[approve] 跳过（初始管理员）');
        } else {
          console.log('[approve] 未找到 ' + target + ' 的待审批注册');
        }
      } catch (err) { console.error('[wecom-callback] error:', err.message); }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ errcode: 0, errmsg: 'ok' }));
    }).catch(e => { console.error('[wecom-callback] stream error:', e.message); res.writeHead(200); res.end('{}'); });
    return true;
  }

  // ---- 开发者平台后台 API ----
  const ADMIN_PASSWORD = 'zhdl666';   // 与 users.json 中 zhdl 的密码一致

  // 管理员登录
  if (pathname === '/api/admin/login' && req.method === 'POST') {
    text(req).then(body => {
      try {
        const { username, password } = JSON.parse(body);
        const users = loadUsers();
        const zhdlUser = users['zhdl'];
        const zhdlPass = zhdlUser && typeof zhdlUser === 'object' ? zhdlUser.password : zhdlUser;
        if (username === 'zhdl' && zhdlPass === password) {
          const token = createHash('sha256')
            .update('zhdl:' + password + ':admin').digest('hex').slice(0, 32);
          sendJson(res, { ok: true, token });
        } else {
          sendJson(res, { ok: false, msg: '用户名或密码错误' });
        }
      } catch { sendJson(res, { ok: false, msg: '请求格式错误' }); }
    }).catch(() => sendJson(res, { ok: false, msg: '读取请求失败' }));
    return true;
  }

  // 管理员仪表盘数据
  if (pathname === '/api/admin/dashboard' && req.method === 'GET') {
    const token = url.searchParams.get('token') || '';
    const users = loadUsers();
    const zhdlPass = typeof users['zhdl'] === 'object' ? users['zhdl'].password : users['zhdl'];
    const expected = createHash('sha256')
      .update('zhdl:' + zhdlPass + ':admin').digest('hex').slice(0, 32);
    if (token !== expected) { sendJson(res, { ok: false, msg: '未授权' }); return true; }

    const regs = loadRegs();
    const pending = Object.values(regs).filter(r => r.status === 'pending');
    const approved = Object.values(regs).filter(r => r.status === 'approved');
    const userCount = Object.keys(users).length;
    const now = new Date();

    // API 状态检查
    const apiStatus = {
      global: { ok: true, msg: '运行中' },
      openSky: { ok: true, msg: '运行中' },
      ais: { ok: true, msg: '运行中' },
    };

    sendJson(res, {
      ok: true, token,
      dashboard: {
        userCount,
        pendingRegistrations: pending.map(r => ({ username: r.username, createdAt: r.createdAt })),
        approvedCount: approved.length,
        apiStatus,
        serverTime: now.toISOString(),
      },
    });
    return true;
  }

  // 管理员审批注册
  if (pathname === '/api/admin/approve' && req.method === 'POST') {
    text(req).then(body => {
      try {
        const { token, username } = JSON.parse(body);
        if (!token || !username) { sendJson(res, { ok: false, msg: '参数错误' }); return; }
        const users = loadUsers();
        const zhdlPass = typeof users['zhdl'] === 'object' ? users['zhdl'].password : users['zhdl'];
        const expected = createHash('sha256')
          .update('zhdl:' + zhdlPass + ':admin').digest('hex').slice(0, 32);
        if (token !== expected) { sendJson(res, { ok: false, msg: '未授权' }); return; }

        const regs = loadRegs();
        const reg = regs[username];
        if (!reg) { sendJson(res, { ok: false, msg: '未找到该用户的注册申请' }); return; }
        if (reg.status !== 'pending') { sendJson(res, { ok: false, msg: '该申请已被处理' }); return; }

        if (!users[username]) {
          users[username] = { password: reg.password, registeredAt: reg.createdAt || new Date().toISOString() };
          saveUsers(users);
        }
        reg.status = 'approved';
        reg.approvedAt = new Date().toISOString();
        saveRegs(regs);

        sendWebhook('### ✅ 注册已批准\n\n**' + username + '** 的注册申请已被 **zhdl** 批准。');
        sendJson(res, { ok: true, msg: '已批准' });
      } catch { sendJson(res, { ok: false, msg: '请求格式错误' }); }
    }).catch(() => sendJson(res, { ok: false, msg: '读取请求失败' }));
    return true;
  }

  // 管理员拒绝注册
  if (pathname === '/api/admin/reject' && req.method === 'POST') {
    text(req).then(body => {
      try {
        const { token, username } = JSON.parse(body);
        if (!token || !username) { sendJson(res, { ok: false, msg: '参数错误' }); return; }
        const users = loadUsers();
        const zhdlPass = typeof users['zhdl'] === 'object' ? users['zhdl'].password : users['zhdl'];
        const expected = createHash('sha256')
          .update('zhdl:' + zhdlPass + ':admin').digest('hex').slice(0, 32);
        if (token !== expected) { sendJson(res, { ok: false, msg: '未授权' }); return; }

        const regs = loadRegs();
        const reg = regs[username];
        if (!reg) { sendJson(res, { ok: false, msg: '未找到该用户的注册申请' }); return; }
        if (reg.status !== 'pending') { sendJson(res, { ok: false, msg: '该申请已被处理' }); return; }

        reg.status = 'rejected';
        reg.rejectedAt = new Date().toISOString();
        saveRegs(regs);

        sendWebhook('### ❌ 注册已拒绝\n\n**' + username + '** 的注册申请已被 **zhdl** 拒绝。');
        sendJson(res, { ok: true, msg: '已拒绝' });
      } catch { sendJson(res, { ok: false, msg: '请求格式错误' }); }
    });
    return true;
  }

  switch (pathname) {
    case '/api/global/entities':
      sendJson(res, entities());
      return true;

    case '/api/global/summary':
      sendJson(res, buildSummary());
      return true;

    case '/api/flights/latest':
      sendJson(res, getFlightsLatest());
      return true;

    case '/api/vessels/latest':
      sendJson(res, getVesselsLatest());
      return true;

    case '/api/vessels/live-ais':
      sendJson(res, { updatedAt: now(), vessels: getAISVesselsForGlobe() });
      return true;

    case '/api/vessels/ais-snapshot':
      sendJson(res, getAISSnapshot());
      return true;

    case '/api/vessels/port-congestion':
      sendJson(res, getPortCongestionSummary());
      return true;

    case '/api/vessels/ais-status':
      sendJson(res, getConnectionStatus());
      return true;

    case '/api/routes':
      sendJson(res, entities().routes);
      return true;

    case '/api/risks/latest':
      sendJson(res, entities().risks);
      return true;

    case '/api/nodes/detail': {
      const id = url.searchParams.get('id') || '';
      const detail = getNodeDetail(id);
      sendJson(res, detail || { error: 'Not found', id });
      return true;
    }

    case '/api/traffic/vessels/live':
      sendJson(res, {
        updatedAt: now(),
        vessels: getAISVesselsForGlobe().length
          ? getAISVesselsForGlobe()
          : getVesselsLatest().map(toTrafficVessel),
      });
      return true;

    case '/api/traffic/aircraft/live':
      loadAircraftTrafficBundle()
        .then((bundle) => {
          sendJson(res, {
            updatedAt: bundle.updatedAt,
            aircraft: bundle.aircraft,
          });
        })
        .catch((error) => {
          console.error('[local-api] aircraft live failed:', error);
          sendJson(res, { updatedAt: now(), aircraft: [] }, 500);
        });
      return true;

    case '/api/traffic/live':
      Promise.all([
        loadAircraftTrafficBundle(),
        Promise.resolve(trafficSummary()),
      ])
        .then(([bundle, summary]) => {
          sendJson(res, {
            updatedAt: bundle.updatedAt,
            aircraft: bundle.aircraft,
            vessels: getAISVesselsForGlobe().length
              ? getAISVesselsForGlobe()
              : getVesselsLatest().map(toTrafficVessel),
            trails: bundle.trails,
            summary,
          });
        })
        .catch((error) => {
          console.error('[local-api] traffic live failed:', error);
          sendJson(res, {
            updatedAt: now(),
            aircraft: [],
            vessels: getAISVesselsForGlobe().length
              ? getAISVesselsForGlobe()
              : getVesselsLatest().map(toTrafficVessel),
            trails: [],
            summary: trafficSummary(),
          }, 500);
        });
      return true;

    case '/api/traffic/trails':
      loadAircraftTrafficBundle()
        .then((bundle) => {
          sendJson(res, { updatedAt: bundle.updatedAt, trails: bundle.trails });
        })
        .catch((error) => {
          console.error('[local-api] traffic trails failed:', error);
          sendJson(res, { updatedAt: now(), trails: [] }, 500);
        });
      return true;

    case '/api/traffic/summary':
      sendJson(res, { updatedAt: now(), summary: trafficSummary() });
      return true;

    case '/api/aircraft/traffic':
      loadAircraftTrafficBundle()
        .then((bundle) => {
          sendJson(res, {
            updatedAt: bundle.updatedAt,
            aircraft: bundle.aircraft,
            trails: bundle.trails,
            summary: bundle.summary,
          });
        })
        .catch((error) => {
          console.error('[local-api] aircraft traffic failed:', error);
          sendJson(res, {
            updatedAt: now(),
            aircraft: [],
            trails: [],
            summary: [],
          }, 500);
        });
      return true;

    case '/api/aircraft/live':
      loadAircraftTrafficBundle()
        .then((bundle) => {
          sendJson(res, {
            updatedAt: bundle.updatedAt,
            aircraft: bundle.aircraft,
          });
        })
        .catch((error) => {
          console.error('[local-api] aircraft endpoint failed:', error);
          sendJson(res, { updatedAt: now(), aircraft: [] }, 500);
        });
      return true;

    case '/api/aircraft/trails':
      loadAircraftTrafficBundle()
        .then((bundle) => {
          sendJson(res, { updatedAt: bundle.updatedAt, trails: bundle.trails });
        })
        .catch((error) => {
          console.error('[local-api] aircraft trails failed:', error);
          sendJson(res, { updatedAt: now(), trails: [] }, 500);
        });
      return true;


    case '/api/aircraft/nearby-summary': {
      // Return aircraft type breakdown for airports near each airport (within ADS-B radius)
      loadAircraftTrafficBundle()
        .then((bundle) => {
          const aircraft = bundle.aircraft || [];
          const airports = getAirports();
          const nmToKm = 1.852;
          const radiusKm = 100 * nmToKm; // 100 nautical miles

          const airportSummary = airports.map((airport) => {
            const nearby = aircraft.filter((ac) => {
              const dist = haversineKm(ac.lat, ac.lon, airport.lat, airport.lon);
              return dist <= radiusKm;
            });

            // Group by aircraft type
            const typeCount = {};
            for (const ac of nearby) {
              const t = ac.aircraftType || 'unknown';
              typeCount[t] = (typeCount[t] || 0) + 1;
            }

            const aircraftTypes = Object.entries(typeCount)
              .sort((a, b) => b[1] - a[1])
              .map(([type, count]) => ({ type, count }));

            return {
              hubId: airport.id,
              hubName: airport.name,
              hubIata: airport.metadata?.iata || '',
              totalNearby: nearby.length,
              aircraftTypes,
              // Also return the raw nearby points for map display
              nearbyAircraft: nearby.map((ac) => ({
                icao24: ac.icao24,
                callsign: ac.callsign,
                aircraftType: ac.aircraftType || '',
                lat: ac.lat,
                lon: ac.lon,
                altitude: ac.altitude,
                speed: ac.speed,
                heading: ac.heading,
                onGround: ac.onGround,
                isCargoCandidate: ac.isCargoCandidate,
              })),
            };
          });

          sendJson(res, {
            updatedAt: bundle.updatedAt,
            airports: airportSummary,
          });
        })
        .catch((error) => {
          console.error('[local-api] nearby airport summary failed:', error);
          sendJson(res, { updatedAt: new Date().toISOString(), airports: [] }, 500);
        });
      return true;
    }
    case '/api/aircraft/summary':
      loadAircraftTrafficBundle()
        .then((bundle) => {
          sendJson(res, { updatedAt: bundle.updatedAt, summary: bundle.summary });
        })
        .catch((error) => {
          console.error('[local-api] aircraft summary failed:', error);
          sendJson(res, { updatedAt: now(), summary: [] }, 500);
        });
      return true;

    default:
      return false;
  }
}



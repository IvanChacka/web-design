/**
 * Global Disaster Monitor ?Main Application
 * MapLibre GL JS ?Real GDACS API integration
 *
 * Data source: https://www.gdacs.org/gdacsapi/api/events/geteventlist/events4app
 * API reference: https://www.gdacs.org/gdacsapi/swagger/index.html
 *
 * Features:
 * - Real GDACS event data fetched live from the API
 * - Multiple tile source fallbacks (OpenFreeMap ?MapLibre demo ?OSM raster)
 * - Filter by event type and alert level
 * - Search by name, country, area, event type
 * - Click popup with details and links
 */

/* ============================================================
   Configuration
   ============================================================ */

var CONFIG = {
  /** Inline map style ?uses OSM raster tiles from tile.openstreetmap.de (works in CN) */
  mapStyle: {
    version: 8,
    name: 'OSM',
    sources: {
      osm: {
        type: 'raster',
        tiles: ['https://tile.openstreetmap.de/{z}/{x}/{y}.png'],
        tileSize: 256,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      },
    },
    layers: [
      { id: 'osm', type: 'raster', source: 'osm' },
    ],
  },

  /** Initial view */
  center: [20, 20],
  zoom: 1.6,
  pitch: 0,
  bearing: 0,

  /** GDACS API endpoint ?uses local proxy to avoid browser CORS restrictions */
  gdacsApiUrl: 'https://www.gdacs.org/gdacsapi/api/events/geteventlist/events4app',

  /** Fallback: mock GeoJSON if API is unreachable */
  mockDataUrl: './mock-gdacs.geojson',

  /** Map layer IDs */
  sourceId: 'gdacs-events',
  circleLayerId: 'gdacs-circles',
  glowLayerId: 'gdacs-glow',
  hoverPolygonSourceId: 'hover-polygon',
  hoverPolygonLayerId: 'hover-polygon-fill',

  /** Color map for alert levels */
  alertColors: {
    red: '#d93025',
    orange: '#f29900',
    green: '#188038',
  },

  /** GDACS event type codes ?our internal type ?label */
  eventTypes: {
    EQ: { type: 'earthquake',     label: 'EQ' },
    TC: { type: 'tropical_cyclone', label: 'TC' },
    FL: { type: 'flood',          label: 'FL' },
    VO: { type: 'volcano',        label: 'VO' },
    WF: { type: 'wildfire',       label: 'WF' },
    DR: { type: 'drought',        label: 'DR' },
  },

  /** Reverse: our internal type ?GDACS code */
  typeToCode: {
    earthquake: 'EQ',
    tropical_cyclone: 'TC',
    flood: 'FL',
    volcano: 'VO',
    wildfire: 'WF',
    drought: 'DR',
  },

  /** GDACS alert levels ?our internal level */
  alertLevelMap: {
    'Green':  'green',
    'Orange': 'orange',
    'Red':    'red',
  },

  /** GDACS alert level order for sorting */
  alertLevelOrder: { red: 2, orange: 1, green: 0 },
};

/* ============================================================
   State
   ============================================================ */

var state = {
  map: null,
  features: [],       // All normalized features
  activeTypes: {},    // eventType ?boolean
  activeLevels: {},   // alertLevel ?boolean
  searchQuery: '',
  mapInitResolved: false,
};

/* ============================================================
   DOM References
   ============================================================ */

var dom = {};

function initDom() {
  dom.mapContainer = document.getElementById('map-container');
  dom.mapError = document.getElementById('map-error');
  dom.searchInput = document.getElementById('search-input');
  dom.searchResults = document.getElementById('search-results');
  dom.sidebar = document.getElementById('sidebar');
  dom.sidebarToggle = document.getElementById('sidebar-toggle');
  dom.toastContainer = document.getElementById('toast-container');
  dom.statActive = document.getElementById('stat-active');
  dom.statRed = document.getElementById('stat-red');
  dom.statOrange = document.getElementById('stat-orange');
  dom.statGreen = document.getElementById('stat-green');
  dom.statUpdated = document.getElementById('stat-updated');
  dom.typeChips = document.querySelectorAll('.filter-chip[data-type]');
  dom.levelChips = document.querySelectorAll('.filter-chip[data-level]');
  dom.resetBtn = document.getElementById('reset-view');
  dom.btnZoomIn = document.getElementById('btn-zoom-in');
  dom.btnZoomOut = document.getElementById('btn-zoom-out');
  dom.btnLocate = document.getElementById('btn-locate');
  dom.btnResetBearing = document.getElementById('btn-reset-bearing');
  dom.retryBtn = document.getElementById('retry-btn');

  // Populate subtype stats area
}

/* ============================================================
   Toast System
   ============================================================ */

function showToast(message, type) {
  if (!dom.toastContainer) return;
  type = type || 'info';

  var toast = document.createElement('div');
  toast.className = 'toast ' + type;
  toast.textContent = message;
  dom.toastContainer.appendChild(toast);

  setTimeout(function () {
    toast.classList.add('out');
    toast.addEventListener('animationend', function () { toast.remove(); });
  }, 5000);

  toast.addEventListener('click', function () {
    toast.classList.add('out');
    toast.addEventListener('animationend', function () { toast.remove(); });
  });
}

/* ============================================================
   Date Formatting
   ============================================================ */

function formatDate(isoStr) {
  if (!isoStr) return '\u2014';
  try {
    var d = new Date(isoStr);
    return d.toUTCString().replace(' GMT', '');
  } catch (_) {
    return String(isoStr);
  }
}

function timeAgo(isoStr) {
  if (!isoStr) return 'Never';
  try {
    var diff = Date.now() - new Date(isoStr).getTime();
    var mins = Math.floor(diff / 60000);
    if (mins < 0) return 'Just now';
    if (mins < 1) return 'Just now';
    if (mins < 60) return mins + 'm ago';
    var hrs = Math.floor(mins / 60);
    if (hrs < 24) return hrs + 'h ago';
    var days = Math.floor(hrs / 24);
    return days + 'd ago';
  } catch (_) {
    return String(isoStr);
  }
}

/* ============================================================
   Map Initialization (with tile source fallback)
   ============================================================ */

function initMap() {
  return new Promise(function (resolve, reject) {
    try {
      var map = new maplibregl.Map({
        container: 'map-container',
        style: CONFIG.mapStyle,
        center: CONFIG.center,
        zoom: CONFIG.zoom,
        pitch: CONFIG.pitch,
        bearing: CONFIG.bearing,
        attributionControl: true,
      });

      var failTimer = setTimeout(function () {
        if (!state.mapInitResolved) {
          reject(new Error('Map initialization timed out'));
        }
      }, 20000);

      map.on('style.load', function () {
        clearTimeout(failTimer);
        state.mapInitResolved = true;
        state.map = map;
        resolve(map);
      });

      map.on('error', function (e) {
        // Individual tile errors are non-fatal
      });
    } catch (err) {
      reject(err);
    }
  });
}

function handleMapError(err) {
  if (dom.mapError) dom.mapError.classList.add('visible');
  showToast('Map tiles failed to load. Check your internet connection.', 'error');
}

/* ============================================================
   Data Loading: GDACS API ?normalized GeoJSON
   ============================================================ */

/**
 * Normalize a GDACS API feature into our internal format.
 *
 * GDACS properties ?our fields:
 *   name         ?title
 *   eventtype    ?eventType (EQ ?earthquake)
 *   alertlevel   ?alertLevel (Green ?green)
 *   country      ?areaName
 *   datemodified ?updatedAt
 *   htmldescription ?description
 *   affectedcountries[0].countryname ?country
 *   severitydata.severitytext ?severity text (appended)
 */
function normalizeGdacsFeature(feature) {
  var p = feature.properties || {};
  var et = CONFIG.eventTypes[p.eventtype] || { type: p.eventtype, label: p.eventtype };
  var alertLevel = CONFIG.alertLevelMap[p.alertlevel] || (p.alertlevel || '').toLowerCase() || 'green';

  // Get country name from affectedcountries array
  var country = '';
  if (p.affectedcountries && p.affectedcountries.length > 0) {
    country = p.affectedcountries[0].countryname || '';
  }
  if (!country) country = p.country || '';

  // Build description
  var desc = p.htmldescription || p.description || '';
  if (p.severitydata && p.severitydata.severitytext) {
    if (desc.indexOf(p.severitydata.severitytext) === -1) {
      desc = desc + ' ' + p.severitydata.severitytext;
    }
  }

  return {
    type: 'Feature',
    geometry: feature.geometry,
    properties: {
      id: String(p.eventid) + '-' + p.eventtype,
      title: p.name || (et.type + ' in ' + country),
      eventType: et.type,
      alertLevel: alertLevel,
      label: et.label,
      country: country,
      areaName: p.country || country,
      updatedAt: p.datemodified || p.fromdate || '',
      description: desc.trim(),
      icon: p.icon || '',
      reportUrl: p.url ? p.url.report : '',
      detailsUrl: p.url ? p.url.details : '',
      gdacsEventId: p.eventid,
      gdacsEventType: p.eventtype,
      severity: p.severitydata ? p.severitydata.severity : null,
      severityUnit: p.severitydata ? p.severitydata.severityunit : null,
      source: p.source || '',
      iso3: p.iso3 || '',
    },
  };
}

/**
 * Load disaster event data from GDACS API.
 * Falls back to mock GeoJSON if API is unreachable.
 *
 * @returns {Promise<{data: Object, source: string}>}
 */
async function loadGdacsData() {
  var source = '';

  // Try GDACS API first
  try {
    var resp = await fetch(CONFIG.gdacsApiUrl, { mode: 'cors' });
    if (resp.ok) {
      var json = await resp.json();
      if (json && json.type === 'FeatureCollection' && Array.isArray(json.features)) {
        source = 'gdacs';
        // Normalize
        json.features = json.features.map(normalizeGdacsFeature);
        return { data: json, source: source };
      }
    }
  } catch (err) {
    console.warn('GDACS API fetch failed:', err.message);
  }

  // Fallback: mock data
  showToast('GDACS API unavailable; using mock data.', 'info');
  try {
    var mockResp = await fetch(CONFIG.mockDataUrl);
    if (mockResp.ok) {
      var mockJson = await mockResp.json();
      if (mockJson && mockJson.type === 'FeatureCollection' && Array.isArray(mockJson.features)) {
        source = 'mock';
        // Add labels if missing
        mockJson.features.forEach(function (f) {
          var p = f.properties;
          if (p && !p.label) {
            p.label = CONFIG.eventTypes[CONFIG.typeToCode[p.eventType]]
              ? CONFIG.eventTypes[CONFIG.typeToCode[p.eventType]].label
              : '?';
          }
        });
        return { data: mockJson, source: source };
      }
    }
  } catch (err) {
    throw new Error('Failed to load fallback data: ' + err.message);
  }

  throw new Error('No data source available');
}

/* ============================================================
   Filter State Init
   ============================================================ */

function initFilterState(features) {
  var types = {};
  var levels = {};

  for (var i = 0; i < features.length; i++) {
    var props = features[i].properties || {};
    if (props.eventType) types[props.eventType] = true;
    if (props.alertLevel) levels[props.alertLevel] = true;
  }

  state.activeTypes = types;
  state.activeLevels = levels;
}

/* ============================================================
   Map Layers & Sources
   ============================================================ */

function addGdacsSourceAndLayers(data) {
  var map = state.map;
  if (!map) return;

  // Clean up
  if (map.getLayer(CONFIG.glowLayerId)) map.removeLayer(CONFIG.glowLayerId);
  if (map.getLayer(CONFIG.circleLayerId)) map.removeLayer(CONFIG.circleLayerId);
  if (map.getSource(CONFIG.sourceId)) map.removeSource(CONFIG.sourceId);

  map.addSource(CONFIG.sourceId, {
    type: "geojson",
    data: data,
    cluster: false
  });

  // Glow layer ?large blur circles simulating affected area (semi-transparent overlay)
  map.addLayer({
    id: CONFIG.glowLayerId,
    type: "circle",
    source: CONFIG.sourceId,
    paint: {
      "circle-color": [
        "match",
        ["get", "alertLevel"],
        "red", CONFIG.alertColors.red,
        "orange", CONFIG.alertColors.orange,
        "green", CONFIG.alertColors.green,
        "#999999",
      ],
      "circle-radius": [
        "interpolate", ["linear"], ["zoom"],
        0, 20,
        3, 35,
        6, 60,
        10, 100,
      ],
      "circle-opacity": 0.50,
      "circle-blur": 2.5,
    },
  });

    // Emoji marker layer -- event type icons matching legend (canvas-drawn, no external glyphs)
  createEmojiImages(map);

  map.addLayer({
    id: CONFIG.circleLayerId,
    type: "symbol",
    source: CONFIG.sourceId,
    layout: {
      "icon-image": [
        "match",
        ["get", "eventType"],
        "earthquake", "emoji-eq",
        "tropical_cyclone", "emoji-tc",
        "flood", "emoji-fl",
        "volcano", "emoji-vo",
        "wildfire", "emoji-wf",
        "drought", "emoji-dr",
        "emoji-eq",
      ],
      "icon-size": [
        "interpolate", ["linear"], ["zoom"],
        0, 0.5,
        3, 0.7,
        6, 1.0,
        10, 1.4,
      ],
      "icon-allow-overlap": true,
      "icon-ignore-placement": true,
    },
  });
}

/**
 * Render emoji characters as image data and register with map.
 * Avoids external glyph servers (blocked from CN).
 */
function createEmojiImages(map) {
  var emojis = [
    { id: "emoji-eq", char: "\uD83D\uDD34" },
    { id: "emoji-tc", char: "\uD83C\uDF00" },
    { id: "emoji-fl", char: "\uD83C\uDF0A" },
    { id: "emoji-vo", char: "\uD83C\uDF0B" },
    { id: "emoji-wf", char: "\uD83D\uDD25" },
    { id: "emoji-dr", char: "\u2600\uFE0F" },
  ];

  emojis.forEach(function(e) {
    if (map.hasImage(e.id)) return;
    var size = 28;
    var canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    var ctx = canvas.getContext("2d");
    ctx.font = "20px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(e.char, size / 2, size / 2 + 1);
    try {
      var imageData = ctx.getImageData(0, 0, size, size);
      map.addImage(e.id, imageData);
    } catch (err) {
      console.warn("Failed to add emoji image:", e.id, err);
    }
  });
}function addHoverPolygonLayer() {
  var map = state.map;
  if (!map) return;
  if (map.getSource(CONFIG.hoverPolygonSourceId)) return;

  var empty = { type: "FeatureCollection", features: [] };
  map.addSource(CONFIG.hoverPolygonSourceId, {
    type: "geojson",
    data: empty,
  });

  map.addLayer({
    id: CONFIG.hoverPolygonLayerId,
    type: "fill",
    source: CONFIG.hoverPolygonSourceId,
    paint: {
      "fill-color": ["get", "color"],
      "fill-opacity": 0.25,
      "fill-outline-color": ["get", "color"],
    },
  }, CONFIG.glowLayerId); // Below the glow circles
}
/* ============================================================
   Buffer Polygon Generator
   ============================================================ */

/**
 * Generate a circular polygon (as GeoJSON feature) around a center point.
 * The radius scales by event type and alert level to simulate affected area.
 * Uses N vertices to approximate a circle ?then slightly jittered for a
 * more organic look.
 */
function generateBufferPolygon(feature) {
  var props = feature.properties || {};
  var coords = feature.geometry.coordinates;
  var lng = coords[0];
  var lat = coords[1];
  var alertLevel = props.alertLevel || 'green';
  var eventType = props.eventType || '';

  // Base radii by event type (in km)
  var baseRadius = {
    earthquake: 80,
    tropical_cyclone: 250,
    flood: 100,
    volcano: 60,
    wildfire: 40,
    drought: 400,
  };

  // Scale by alert level
  var levelScale = { red: 1.4, orange: 1.0, green: 0.6 };
  var scale = levelScale[alertLevel] || 0.8;

  // If severitydata has a numeric value, use it (e.g., earthquake magnitude)
  var severity = props.severityData ? props.severityData.severity : null;
  var severityScale = 1.0;
  if (severity !== null && severity !== undefined) {
    // Earthquakes: magnitude-based scaling
    if (eventType === 'earthquake') {
      severityScale = Math.max(0.3, severity / 5.0);
    }
  }

  var radiusKm = (baseRadius[eventType] || 80) * scale * severityScale;
  var numPoints = 40;

  // Convert km to degrees
  var dLat = radiusKm / 111.0;
  var dLng = radiusKm / (111.0 * Math.cos(lat * Math.PI / 180));

  var ring = [];
  for (var i = 0; i <= numPoints; i++) {
    var angle = (i / numPoints) * 2 * Math.PI;
    // Add slight jitter to make it look more organic (0.9-1.1 random factor)
    var jitter = 0.92 + Math.random() * 0.16;
    var dx = Math.cos(angle) * dLng * jitter;
    var dy = Math.sin(angle) * dLat * jitter;
    ring.push([lng + dx, lat + dy]);
  }

  return {
    type: 'Feature',
    geometry: {
      type: 'Polygon',
      coordinates: [ring],
    },
    properties: {
      color: CONFIG.alertColors[alertLevel] || '#999999',
    },
  };
}

/* ============================================================
   Map Interactions
   ============================================================ */

function setupInteractions() {
  var map = state.map;
  if (!map) return;

  var currentHoverId = null;

  // Click on either the glow or crisp circle layer
  function clickHandler(e) {
    if (!e.features || e.features.length === 0) return;
    showPopup(e.features[0], e.lngLat);
  }
  map.on('click', CONFIG.glowLayerId, clickHandler);
  map.on('click', CONFIG.circleLayerId, clickHandler);

  map.on('mouseenter', CONFIG.glowLayerId, onEnter);
  map.on('mouseenter', CONFIG.circleLayerId, onEnter);
  map.on('mouseleave', CONFIG.glowLayerId, onLeave);
  map.on('mouseleave', CONFIG.circleLayerId, onLeave);

  function onEnter(e) {
    if (!e.features || e.features.length === 0) return;
    var f = e.features[0];
    var id = f.properties.id || f.properties.title || '';
    if (id === currentHoverId) return;
    currentHoverId = id;

    map.getCanvas().style.cursor = 'pointer';

    // Generate a proper area polygon for this event and show it on the map
    var polygon = generateBufferPolygon(f);
    var src = map.getSource(CONFIG.hoverPolygonSourceId);
    if (src) {
      src.setData({ type: 'FeatureCollection', features: [polygon] });
    }

    // Enlarge the glowing circle
    map.setPaintProperty(CONFIG.glowLayerId, 'circle-blur', 1.0);
    map.setPaintProperty(CONFIG.glowLayerId, 'circle-radius', [
      'interpolate', ['linear'], ['zoom'],
      0, 32,
      3, 55,
      6, 90,
      10, 150,
    ]);
    // Enlarge the emoji icon
    map.setLayoutProperty(CONFIG.circleLayerId, 'icon-size', [
      'interpolate', ['linear'], ['zoom'],
      0, 0.7,
      3, 1.0,
      6, 1.4,
      10, 2.0,
    ]);
  }

  function onLeave() {
    map.getCanvas().style.cursor = '';
    currentHoverId = null;

    // Clear the area polygon
    var src = map.getSource(CONFIG.hoverPolygonSourceId);
    if (src) {
      src.setData({ type: 'FeatureCollection', features: [] });
    }

    // Restore glowing circle
    map.setPaintProperty(CONFIG.glowLayerId, 'circle-blur', 2.5);
    map.setPaintProperty(CONFIG.glowLayerId, 'circle-radius', [
      'interpolate', ['linear'], ['zoom'],
      0, 20,
      3, 35,
      6, 60,
      10, 100,
    ]);
    // Restore emoji icon size
    map.setLayoutProperty(CONFIG.circleLayerId, 'icon-size', [
      'interpolate', ['linear'], ['zoom'],
      0, 0.5,
      3, 0.7,
      6, 1.0,
      10, 1.4,
    ]);
  }
}

/* ============================================================
   Popup
   ============================================================ */

function showPopup(feature, lngLat) {
  var p = feature.properties || {};
  var label = p.label || '??';
  var colorClass = p.alertLevel || 'green';
  var severityText = '';
  if (p.severity && p.severityUnit) {
    severityText = p.severity + ' ' + p.severityUnit;
  }

  var detailsUrl = p.detailsUrl || '';
  var reportUrl = p.reportUrl || '';

  var html =
    '<div class="popup-content">' +
      '<div class="popup-header">' +
        '<div class="popup-badge ' + colorClass + '">' + escapeHtml(label) + '</div>' +
        '<div class="popup-title">' + escapeHtml(p.title || 'Unknown Event') + '</div>' +
      '</div>' +
      '<div class="popup-meta">' +
        '<div class="popup-meta-row">\uD83C\uDFF7 <span>' + escapeHtml(p.eventType || '\u2014') +
          (severityText ? ' (' + escapeHtml(severityText) + ')' : '') + '</span></div>' +
        '<div class="popup-meta-row">\uD83C\uDFF4 <span>' + escapeHtml(p.country || '\u2014') +
          (p.areaName && p.areaName !== p.country ? ' \u00B7 ' + escapeHtml(p.areaName) : '') + '</span></div>' +
        '<div class="popup-meta-row">\uD83D\uDD53 <span>' + formatDate(p.updatedAt) + '</span></div>' +
        (p.source ? '<div class="popup-meta-row">\uD83D\uDCE1 <span>Source: ' + escapeHtml(p.source) + '</span></div>' : '') +
      '</div>' +
      '<div class="popup-description">' + escapeHtml(p.description || 'No description available.') + '</div>';

  // Add external links if available
  if (detailsUrl) {
    html += '<a href="' + escapeHtml(detailsUrl) + '" target="_blank" class="popup-details-btn" style="text-decoration:none;margin-right:6px;">Details \u2192</a>';
  }
  if (reportUrl) {
    html += '<a href="' + escapeHtml(reportUrl) + '" target="_blank" class="popup-details-btn" style="text-decoration:none;">GDACS Report \u2192</a>';
  }

  // AI analysis button
  html += '<button class="popup-details-btn ai-popup-btn" style="margin-top:8px;" onclick="openAiChatForEvent(window.__lastClickedFeature)">\u200b\u2753 AI \u707e\u5bb3\u5206\u6790</button>';

  html += '</div>';
  window.__lastClickedFeature = feature;

  new maplibregl.Popup({
    closeButton: true,
    closeOnClick: true,
    maxWidth: '360px',
    offset: 14,
  })
    .setLngLat(lngLat)
    .setHTML(html)
    .addTo(state.map);
}

/* ============================================================
   Filtering
   ============================================================ */

function getFilterExpression() {
  var conditions = [];

  var activeTypes = [];
  for (var t in state.activeTypes) {
    if (state.activeTypes[t]) activeTypes.push(t);
  }
  var activeLevels = [];
  for (var l in state.activeLevels) {
    if (state.activeLevels[l]) activeLevels.push(l);
  }

  if (activeTypes.length > 0 && activeTypes.length < Object.keys(state.activeTypes).length) {
    conditions.push(['match', ['get', 'eventType'], activeTypes, true, false]);
  }
  if (activeLevels.length > 0 && activeLevels.length < Object.keys(state.activeLevels).length) {
    conditions.push(['match', ['get', 'alertLevel'], activeLevels, true, false]);
  }

  if (conditions.length === 0) return null;
  return conditions.length === 1 ? conditions[0] : ['all'].concat(conditions);
}

function applyFilter() {
  var map = state.map;
  if (!map) return;

  var filter = getFilterExpression();
  if (map.getLayer(CONFIG.glowLayerId)) {
    map.setFilter(CONFIG.glowLayerId, filter);
  }
  if (map.getLayer(CONFIG.circleLayerId)) {
    map.setFilter(CONFIG.circleLayerId, filter);
  }

  updateStats();
}

function updateStats() {
  var allFeatures = state.features;
  var visible = allFeatures.filter(function (f) {
    var props = f.properties || {};
    var typeOk = state.activeTypes[props.eventType] !== false;
    var levelOk = state.activeLevels[props.alertLevel] !== false;
    return typeOk && levelOk;
  });

  var red = visible.filter(function (f) {
    return (f.properties || {}).alertLevel === 'red';
  }).length;
  var orange = visible.filter(function (f) {
    return (f.properties || {}).alertLevel === 'orange';
  }).length;
  var green = visible.filter(function (f) {
    return (f.properties || {}).alertLevel === 'green';
  }).length;

  if (dom.statActive) dom.statActive.textContent = visible.length;
  if (dom.statRed) dom.statRed.textContent = red;
  if (dom.statOrange) dom.statOrange.textContent = orange;
  if (dom.statGreen) dom.statGreen.textContent = green;

  // Latest update time
  var timestamps = [];
  for (var i = 0; i < allFeatures.length; i++) {
    var u = (allFeatures[i].properties || {}).updatedAt;
    if (u) timestamps.push(u);
  }
  timestamps.sort().reverse();
  if (dom.statUpdated) {
    dom.statUpdated.textContent = timestamps.length > 0
      ? timeAgo(timestamps[0]) : '\u2014';
  }
}

/* ============================================================
   Filter Chip Handling
   ============================================================ */

function setupFilterChips() {
  for (var i = 0; i < dom.typeChips.length; i++) {
    dom.typeChips[i].addEventListener('click', toggleTypeChip);
  }
  for (var j = 0; j < dom.levelChips.length; j++) {
    dom.levelChips[j].addEventListener('click', toggleLevelChip);
  }
}

function toggleTypeChip() {
  var eventType = this.dataset.type;
  state.activeTypes[eventType] = !state.activeTypes[eventType];
  this.classList.toggle('active', state.activeTypes[eventType]);
  applyFilter();
}

function toggleLevelChip() {
  var level = this.dataset.level;
  state.activeLevels[level] = !state.activeLevels[level];
  this.classList.toggle('active', state.activeLevels[level]);
  applyFilter();
}

function resetFilters() {
  for (var t in state.activeTypes) { state.activeTypes[t] = true; }
  for (var i = 0; i < dom.typeChips.length; i++) {
    dom.typeChips[i].classList.add('active');
  }

  for (var l in state.activeLevels) { state.activeLevels[l] = true; }
  for (var j = 0; j < dom.levelChips.length; j++) {
    dom.levelChips[j].classList.add('active');
  }

  applyFilter();
}

/* ============================================================
   Search
   ============================================================ */

function setupSearch() {
  if (!dom.searchInput || !dom.searchResults) return;

  dom.searchInput.addEventListener('input', function (e) {
    var query = e.target.value.trim().toLowerCase();
    state.searchQuery = query;

    if (!query) {
      dom.searchResults.classList.remove('visible');
      return;
    }

    var matches = state.features.filter(function (f) {
      var p = f.properties || {};
      var text = (p.title || '') + ' ' + (p.country || '') + ' ' +
                 (p.areaName || '') + ' ' + (p.eventType || '') + ' ' +
                 (p.source || '') + ' ' + (p.iso3 || '');
      return text.toLowerCase().indexOf(query) !== -1;
    });

    renderSearchResults(matches);
  });

  dom.searchInput.addEventListener('blur', function () {
    setTimeout(function () {
      if (dom.searchResults) dom.searchResults.classList.remove('visible');
    }, 200);
  });

  dom.searchInput.addEventListener('focus', function () {
    if (state.searchQuery) {
      var matches = state.features.filter(function (f) {
        var p = f.properties || {};
        var text = (p.title || '') + ' ' + (p.country || '') + ' ' +
                   (p.areaName || '') + ' ' + (p.eventType || '') + ' ' +
                   (p.source || '');
        return text.toLowerCase().indexOf(state.searchQuery) !== -1;
      });
      renderSearchResults(matches);
    }
  });
}

function renderSearchResults(matches) {
  if (!dom.searchResults) return;
  dom.searchResults.innerHTML = '';

  if (matches.length === 0) {
    dom.searchResults.innerHTML =
      '<div class="search-result-item" style="color:var(--color-text-muted)">No results found</div>';
    dom.searchResults.classList.add('visible');
    return;
  }

  var limited = matches.slice(0, 10);
  for (var i = 0; i < limited.length; i++) {
    (function (feat) {
      var p = feat.properties || {};
      var item = document.createElement('div');
      item.className = 'search-result-item' + (i === 0 ? ' active' : '');
      item.innerHTML =
        '<span class="result-label">' + escapeHtml(p.title || '') + '</span>' +
        '<span class="result-type">' + escapeHtml(p.eventType || '') + '</span>';
      item.addEventListener('click', function () {
        flyToFeature(feat);
        dom.searchResults.classList.remove('visible');
        dom.searchInput.blur();
      });
      dom.searchResults.appendChild(item);
    })(limited[i]);
  }

  dom.searchResults.classList.add('visible');
}

function flyToFeature(feature) {
  var map = state.map;
  if (!map) return;
  var coords = feature.geometry && feature.geometry.coordinates;
  if (!coords) return;

  map.flyTo({
    center: coords,
    zoom: Math.max(map.getZoom(), 5),
    duration: 1200,
  });

  setTimeout(function () {
    showPopup(feature, coords);
  }, 1300);
}

/* ============================================================
   Map Controls
   ============================================================ */

function setupMapControls() {
  if (dom.btnZoomIn) {
    dom.btnZoomIn.addEventListener('click', function () {
      if (state.map) state.map.zoomIn({ duration: 300 });
    });
  }

  if (dom.btnZoomOut) {
    dom.btnZoomOut.addEventListener('click', function () {
      if (state.map) state.map.zoomOut({ duration: 300 });
    });
  }

  if (dom.btnLocate) {
    dom.btnLocate.addEventListener('click', function () {
      if (!navigator.geolocation) {
        showToast('Geolocation not supported.', 'error');
        return;
      }
      navigator.geolocation.getCurrentPosition(
        function (pos) {
          if (state.map) {
            state.map.flyTo({
              center: [pos.coords.longitude, pos.coords.latitude],
              zoom: 10,
              duration: 1500,
            });
          }
          showToast('Location found', 'success');
        },
        function () {
          showToast('Could not find location. Check permissions.', 'error');
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
      );
    });
  }

  if (dom.btnResetBearing) {
    dom.btnResetBearing.addEventListener('click', function () {
      if (state.map) {
        state.map.flyTo({
          center: CONFIG.center,
          zoom: CONFIG.zoom,
          pitch: CONFIG.pitch,
          bearing: CONFIG.bearing,
          duration: 1000,
        });
      }
    });
  }
}

/* ============================================================
   Reset View
   ============================================================ */

function setupResetView() {
  if (!dom.resetBtn) return;

  dom.resetBtn.addEventListener('click', function () {
    if (dom.searchInput) {
      dom.searchInput.value = '';
      state.searchQuery = '';
    }
    if (dom.searchResults) dom.searchResults.classList.remove('visible');

    resetFilters();

    if (state.map) {
      state.map.flyTo({
        center: CONFIG.center,
        zoom: CONFIG.zoom,
        pitch: CONFIG.pitch,
        bearing: CONFIG.bearing,
        duration: 1000,
      });
    }

    showToast('View reset to default', 'info');
  });
}

/* ============================================================
   Mobile Panel
   ============================================================ */

function setupMobilePanel() {
  if (!dom.sidebarToggle || !dom.sidebar) return;
  dom.sidebarToggle.innerHTML = '\u2630';

  dom.sidebarToggle.addEventListener('click', function () {
    dom.sidebar.classList.toggle('open');
    dom.sidebarToggle.innerHTML = dom.sidebar.classList.contains('open')
      ? '\u2715'
      : '\u2630';
  });
}

/* ============================================================
   Retry Map
   ============================================================ */

function setupRetry() {
  if (dom.retryBtn) {
    dom.retryBtn.addEventListener('click', function () {
      if (dom.mapError) dom.mapError.classList.remove('visible');
      state.mapInitResolved = false;
      initialize();
    });
  }
}

/* ============================================================
   HTML Escape
   ============================================================ */

function escapeHtml(str) {
  if (typeof str !== 'string') return String(str || '');
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/* ============================================================
   Responsive Handler
   ============================================================ */

function handleResize() {
  if (!dom.sidebar) return;
  var isMobile = window.innerWidth <= 768;
  if (!isMobile) {
    dom.sidebar.classList.remove('open');
    if (dom.sidebarToggle) dom.sidebarToggle.innerHTML = '\u2630';
  }
}

/* ============================================================
   AI Disaster Chat
   ============================================================ */

var AI_CHAT = {
  apiKey: window.DEEPSEEK_API_KEY || '',
  baseUrl: 'https://api.deepseek.com/v1',
  model: 'deepseek-chat',
  currentEvent: null,
  messages: [],
  isOpen: false,
  isTyping: false,
};

var aiDom = {};

function initAiChat() {
  aiDom.toggle = document.getElementById('ai-chat-toggle');
  aiDom.panel = document.getElementById('ai-chat-panel');
  aiDom.close = document.getElementById('ai-chat-close');
  aiDom.messages = document.getElementById('ai-chat-messages');
  aiDom.input = document.getElementById('ai-chat-input');
  aiDom.send = document.getElementById('ai-chat-send');
  aiDom.suggestions = document.getElementById('ai-chat-suggestions');

  if (!aiDom.toggle) return;

  aiDom.toggle.addEventListener('click', toggleAiChat);
  aiDom.close.addEventListener('click', closeAiChat);
  aiDom.send.addEventListener('click', sendAiMessage);
  aiDom.input.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') sendAiMessage();
  });

  // Suggestion chips
  aiDom.suggestions.querySelectorAll('.ai-suggestion-chip').forEach(function (chip) {
    chip.addEventListener('click', function () {
      if (AI_CHAT.currentEvent) {
        askAiAboutCurrentEvent(this.dataset.q);
      } else {
        aiDom.input.value = this.dataset.q + ' 当前灾害';
        sendAiMessage();
      }
    });
  });
}

function toggleAiChat() {
  AI_CHAT.isOpen = !AI_CHAT.isOpen;
  aiDom.panel.classList.toggle('open', AI_CHAT.isOpen);
  aiDom.toggle.classList.toggle('active', AI_CHAT.isOpen);
  if (AI_CHAT.isOpen) {
    aiDom.input.focus();
    // If no current event, prompt to click one
    if (!AI_CHAT.currentEvent) {
      addSystemMessage('点击地图上的灾害事件，或在下方输入问题');
    }
  }
}

function closeAiChat() {
  AI_CHAT.isOpen = false;
  aiDom.panel.classList.remove('open');
  aiDom.toggle.classList.remove('active');
}

function openAiChatForEvent(feature) {
  AI_CHAT.currentEvent = feature;
  if (!AI_CHAT.isOpen) toggleAiChat();

  var p = feature.properties || {};
  var msg = '**当前灾害**: ' + (p.title || 'Unknown') +
    '\n**类型**: ' + (p.eventType || '?') +
    ' **级别**: ' + (p.alertLevel || '?') +
    (p.country ? '\n**地点**: ' + p.country : '') +
    (p.severity && p.severityUnit ? '\n**强度**: ' + p.severity + ' ' + p.severityUnit : '') +
    '\n\n你可以点击下方推荐问题，或直接输入你想了解的内容';

  addSystemMessage(msg);
  addSystemMessage('推荐问题已就绪，点击即可分析');
}

function addSystemMessage(text) {
  var div = document.createElement('div');
  div.className = 'ai-msg ai-msg-system';
  div.innerHTML = '<div class="ai-msg-content">' + escapeHtml(text.replace(/\n/g, '<br>')) + '</div>';
  aiDom.messages.appendChild(div);
  aiDom.messages.scrollTop = aiDom.messages.scrollHeight;
}

function addUserMessage(text) {
  var div = document.createElement('div');
  div.className = 'ai-msg ai-msg-user';
  div.innerHTML = '<div class="ai-msg-content">' + escapeHtml(text) + '</div>';
  aiDom.messages.appendChild(div);
  aiDom.messages.scrollTop = aiDom.messages.scrollHeight;
}

function addAssistantMessage(text) {
  var div = document.createElement('div');
  div.className = 'ai-msg ai-msg-assistant';
  div.innerHTML = '<div class="ai-msg-content">' + markedText(text) + '</div>';
  aiDom.messages.appendChild(div);
  aiDom.messages.scrollTop = aiDom.messages.scrollHeight;
  return div;
}

function addLoadingMessage() {
  var div = document.createElement('div');
  div.className = 'ai-msg ai-msg-loading';
  div.id = 'ai-msg-loading';
  div.innerHTML = '<div class="ai-msg-content">思考中...</div>';
  aiDom.messages.appendChild(div);
  aiDom.messages.scrollTop = aiDom.messages.scrollHeight;
}

function removeLoadingMessage() {
  var el = document.getElementById('ai-msg-loading');
  if (el) el.remove();
}

function markedText(text) {
  // Simple markdown-like formatting: bold, italic, line breaks
  return escapeHtml(text)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/\n/g, '<br>');
}

function buildSystemPrompt() {
  var p = AI_CHAT.currentEvent ? AI_CHAT.currentEvent.properties : null;
  var context = '';
  if (p) {
    context = '当前分析的灾害事件：\n' +
      '- 名称: ' + (p.title || '未知') + '\n' +
      '- 类型: ' + (p.eventType || '?') + '\n' +
      '- 警报级别: ' + (p.alertLevel || '?') + '\n' +
      '- 国家/地区: ' + (p.country || '?') + '\n' +
      (p.severity && p.severityUnit ? '- 强度: ' + p.severity + ' ' + p.severityUnit + '\n' : '') +
      (p.description ? '- 描述: ' + escapeHtml(p.description).substring(0, 500) + '\n' : '');
  }
  return '你是一个全球灾害分析助手，擅长评估自然灾害对全球经济、供应链、物流、大宗商品价格和金融市场的影响' +
    '请用中文回答，简洁专业，有数据支撑。\n\n' + context +
    '\n根据上述灾害信息，回答用户的问题。如果缺乏具体数据，说明假设条件';
}

function askAiAboutCurrentEvent(topic) {
  var p = AI_CHAT.currentEvent ? AI_CHAT.currentEvent.properties : null;
  if (!p) {
    addSystemMessage('请先点击地图上的灾害事件标记');
    return;
  }

  var questions = {
    '供应链影响': '这场' + (p.eventType || '') + '灾害对全球供应链会造成什么影响？特别是哪些行业和地区的供应链最脆弱',
    '经济损失评估': '评估这场' + (p.eventType || '') + '灾害可能造成的直接和间接经济损失，以及恢复预期时间',
    '大宗商品价格': '这场' + (p.eventType || '') + '灾害会对哪些大宗商品价格产生影响？短期和中期走势如何',
    '港口物流中断': '分析这场灾害对港口运营和航运物流的影响，包括可能的绕航和延误',
    '次生灾害风险': '这场' + (p.eventType || '') + '灾害之后可能引发哪些次生灾害？风险评估如何？',
    '应对建议': '针对这场' + (p.eventType || '') + '灾害，给企业和政府提供具体的应对建议',
  };

  var q = questions[topic];
  if (q) {
    addUserMessage(q);
    queryDeepSeek(q);
  }
}

function sendAiMessage() {
  var text = aiDom.input.value.trim();
  if (!text || AI_CHAT.isTyping) return;
  aiDom.input.value = '';

  addUserMessage(text);
  queryDeepSeek(text);
}

function queryDeepSeek(userMessage) {
  if (AI_CHAT.isTyping) return;
  if (!AI_CHAT.apiKey) {
    addSystemMessage('AI chat API key is not configured. Set window.DEEPSEEK_API_KEY locally before using chat.');
    return;
  }
  AI_CHAT.isTyping = true;
  aiDom.send.disabled = true;

  addLoadingMessage();

  // Build conversation
  var systemPrompt = buildSystemPrompt();
  var messages = [{ role: 'system', content: systemPrompt }];

  // Add prior conversation context (last 4 exchanges max)
  var history = aiDom.messages.querySelectorAll('.ai-msg:not(.ai-msg-system):not(.ai-msg-loading)');
  var historyArray = [];
  history.forEach(function (msg) {
    if (msg.classList.contains('ai-msg-user')) {
      historyArray.push({ role: 'user', content: msg.querySelector('.ai-msg-content').textContent });
    } else if (msg.classList.contains('ai-msg-assistant')) {
      historyArray.push({ role: 'assistant', content: msg.querySelector('.ai-msg-content').textContent });
    }
  });
  // Keep last 4 pairs max
  if (historyArray.length > 8) {
    historyArray = historyArray.slice(historyArray.length - 8);
  }
  messages = messages.concat(historyArray);
  messages.push({ role: 'user', content: userMessage });

  fetch(AI_CHAT.baseUrl + '/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': 'Bearer ' + AI_CHAT.apiKey,
    },
    body: JSON.stringify({
      model: AI_CHAT.model,
      messages: messages,
      max_tokens: 2000,
      temperature: 0.7,
      stream: false,
    }),
  })
    .then(function (resp) {
      if (!resp.ok) {
        return resp.text().then(function (t) { throw new Error('API error: ' + resp.status + ' ' + t); });
      }
      return resp.json();
    })
    .then(function (json) {
      removeLoadingMessage();
      var reply = json.choices && json.choices[0] && json.choices[0].message
        ? json.choices[0].message.content
        : '（无回复）';
      addAssistantMessage(reply);
    })
    .catch(function (err) {
      removeLoadingMessage();
      addSystemMessage('请求失败: ' + err.message + '。请检查API Key或网络连接');
    })
    .finally(function () {
      AI_CHAT.isTyping = false;
      aiDom.send.disabled = false;
    });
}

/* ============================================================
   Main Initialization
   ============================================================ */

async function initialize() {
  initDom();
  setupRetry();

  // Bootstrap map
  try {
    await initMap();
  } catch (err) {
    handleMapError(err);
    return;
  }

  // Load disaster data
  try {
    var result = await loadGdacsData();
    var data = result.data;
    var dataSource = result.source;

    state.features = data.features;
    initFilterState(data.features);
    addGdacsSourceAndLayers(data);
    addHoverPolygonLayer();
    setupInteractions();
    setupFilterChips();
    setupSearch();
    setupMapControls();
    setupResetView();
    setupMobilePanel();
    initAiChat();

    applyFilter();

    window.addEventListener('resize', handleResize);

    console.log(
      'Global Disaster Monitor initialized with ' + data.features.length +
      ' events (source: ' + dataSource + ').'
    );

    if (dataSource === 'gdacs') {
      showToast('Loaded ' + data.features.length + ' real GDACS events', 'success');
    }
  } catch (err) {
    console.error('Failed to load disaster data:', err);
    showToast('Failed to load disaster data: ' + err.message, 'error');
  }
}

/* ============================================================
   Kickoff
   ============================================================ */

// Wait for MapLibre to be available, then start
(function waitForMaplibregl() {
  if (typeof maplibregl !== 'undefined') {
    initialize();
    return;
  }
  var check = setInterval(function () {
    if (typeof maplibregl !== 'undefined') {
      clearInterval(check);
      initialize();
    }
  }, 200);
  setTimeout(function () {
    clearInterval(check);
    if (typeof maplibregl === 'undefined') {
      showToast('MapLibre GL JS failed to load. Check your internet connection.', 'error');
    }
  }, 20000);
})();

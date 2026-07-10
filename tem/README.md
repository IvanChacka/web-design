# Global Disaster Monitor

> A web-based global disaster map built with [MapLibre GL JS](https://maplibre.org/).  
> Fetches live data from the **GDACS API** (Global Disaster Alert and Coordination System).  
> Inspired by Google Maps UI and information architecture — no Google SDKs or proprietary tiles.

![MapLibre](https://img.shields.io/badge/MapLibre-v4-blueviolet)
![GDACS](https://img.shields.io/badge/data-GDACS-ff6600)

---

## Quick Start

```bash
# Option A — npx
npx serve gdacs-map

# Option B — Python
cd gdacs-map && python -m http.server 8080

# Option C — Node
npx http-server gdacs-map -p 8080
```

Then open **http://localhost:8080**.

> ⚠️ If tiles don't load, the app automatically tries fallback tile sources.

---

## Project Structure

```
gdacs-map/
├── index.html                 # Main HTML page
├── styles.css                 # All CSS (design tokens, layout, responsive)
├── app.js                     # Application logic (MapLibre, GDACS API, filtering, search)
├── mock-gdacs.geojson         # Fallback mock data (11 events)
└── README.md                  # This file
```

---

## Features

| Feature | Description |
|---------|-------------|
| **Map** | Full-screen MapLibre GL JS with auto-fallback tiles |
| **Data** | Real GDACS live data from EC/JRC |
| **Search** | Fuzzy search by name, country, region, event type, source |
| **Filter** | By 6 event types and 3 alert levels |
| **Stats** | Live counts by severity |
| **Popup** | Click disaster points for details + GDACS external links |
| **Hover** | Pointer cursor + point enlargement |
| **Locate Me** | Browser geolocation with fly-to |
| **Reset View** | One-click reset |
| **Responsive** | Desktop sidebar / mobile bottom drawer |
| **Resilient** | Tile source fallback + data source fallback |

---

## GDACS API

The app fetches data from the **GDACS (Global Disaster Alert and Coordination System)** API:

### Endpoint

```
https://www.gdacs.org/gdacsapi/api/events/geteventlist/events4app
```

Returns a **GeoJSON `FeatureCollection`** with all current events.

### Filtering (SEARCH endpoint)

```
https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH
  ?eventlist=EQ;TC;FL;VO;WF;DR
  &alertlevel=Red;Orange;Green
  &fromdate=2024-01-01
  &todate=2026-06-16
```

Parameters:
| Param | Description |
|-------|-------------|
| `eventlist` | Semicolon-separated: `EQ`, `TC`, `FL`, `VO`, `WF`, `DR` |
| `alertlevel` | Semicolon-separated: `Red`, `Orange`, `Green` |
| `fromdate` | Start date `YYYY-MM-DD` |
| `todate` | End date `YYYY-MM-DD` |

### Swagger UI

https://www.gdacs.org/gdacsapi/swagger/index.html

### Property Mapping

The app normalizes GDACS API properties to internal fields:

| GDACS Field | Internal Field | Description |
|-------------|---------------|-------------|
| `name` | `title` | Event display name |
| `eventtype` (EQ/TC/FL/VO/WF/DR) | `eventType` | Normalized to lowercase |
| `alertlevel` (Green/Orange/Red) | `alertLevel` | Normalized to lowercase |
| `country` | `areaName` | Event area |
| `affectedcountries[0].countryname` | `country` | Primary affected country |
| `datemodified` | `updatedAt` | Last update timestamp |
| `htmldescription` | `description` | Short description |
| `severitydata.severitytext` | appended to `description` | Severity text |
| `eventid` | `gdacsEventId` | GDACS event ID |
| `source` | `source` | Data source (NEIC, GWIS, etc.) |
| `url.details` | `detailsUrl` | GDACS detail API URL |
| `url.report` | `reportUrl` | GDACS report page URL |

### CORS

The GDACS API supports CORS (`Access-Control-Allow-Origin: *`), so direct browser fetches work.

---

## Configuration

In `app.js`, the `CONFIG` object controls:

- **Tile sources** — `styleUrls` array (tried in order with timeout fallback)
- **GDACS API URL** — `gdacsApiUrl`
- **Mock data fallback** — `mockDataUrl`
- **Initial view** — `center`, `zoom`, `pitch`, `bearing`
- **Alert colors** — `alertColors`
- **Event type mappings** — `eventTypes` (GDACS code → internal type + label)

To change the data source, modify `gdacsApiUrl` or `mockDataUrl` in the `CONFIG` object.

---

## Mock Data

If GDACS API is unreachable, the app falls back to `mock-gdacs.geojson` containing 11 events:

| # | Event | Type | Level | Location |
|---|-------|------|-------|----------|
| 1 | M7.2 Earthquake | Earthquake | Red | Japan |
| 2 | Super Typhoon | Cyclone | Red | Philippines |
| 3 | Mount Agung | Volcano | Orange | Indonesia |
| 4 | Severe Flooding | Flood | Red | India |
| 5 | Oak Wildfire | Wildfire | Red | California |
| 6 | M6.8 Earthquake | Earthquake | Orange | Chile |
| 7 | Katla Volcano | Volcano | Orange | Iceland |
| 8 | Horn of Africa Drought | Drought | Red | East Africa |
| 9 | Hurricane Maria | Cyclone | Red | Caribbean |
| 10 | Rhine Flooding | Flood | Orange | Germany |
| 11 | Monsoon Flooding | Flood | Green | South Korea |

---

## Technical Notes

- **No API keys required** — tiles from OpenFreeMap (with fallback to MapLibre demo tiles)
- **No backend** — pure client-side HTML/CSS/JS
- **No frameworks** — vanilla JS
- **Error resilience** — tile fallback, data fallback, error overlay
- **Mobile responsive** — ≤768px: bottom drawer sidebar
- **CORS handled** — GDACS API supports CORS natively

---

## Disclaimer

This is a client-side demo. Disaster events are real (live GDACS API) when available, 
or fall back to mock data when offline. Not for operational decision-making.

---

## License

MIT

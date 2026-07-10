import type { MovingObject, GlobalEntitiesResponse, SummaryResponse } from '../types/index.js';
export declare function buildGlobalEntities(): GlobalEntitiesResponse;
export declare function buildSummary(): SummaryResponse;
export declare function getFlightsLatest(): MovingObject[];
/**
 * Fetch real aircraft from ADSB.lol for top 20 airports.
 * Spawns a subprocess that uses hubCsvLoader + airRouteNetwork (imported via CJS require)
 * to load airport positions, then queries ADSB.lol directly.
 * Hard 70s timeout kills any stuck requests.
 */
export declare function loadFlightsLive(): Promise<MovingObject[]>;
export declare function refreshLiveAircraft(): Promise<void>;
export declare function getFlightsLive(): MovingObject[];
export declare function preloadLiveAircraft(): void;
export declare function getVesselsLatest(): MovingObject[];

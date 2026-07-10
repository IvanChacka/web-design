/**
 * AIS Ship Tracking Service
 *
 * Real-time AIS data from aisstream.io (WebSocket).
 * Maintains a persistent WebSocket connection and caches vessel positions.
 * Provides REST-friendly snapshots of vessel positions + port congestion.
 */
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
export declare function warmAISConnection(): void;
export declare function getAISSnapshot(): AISSnapshot;
export declare function getAISVesselsForGlobe(): Array<{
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
}>;
export declare function getPortCongestionSummary(): PortCongestion[];
export declare function getConnectionStatus(): object;

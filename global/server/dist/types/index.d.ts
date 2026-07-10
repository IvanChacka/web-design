export interface GeoPoint {
    lat: number;
    lon: number;
}
export interface EntityPoint {
    id: string;
    type: 'port' | 'airport';
    name: string;
    country: string;
    lat: number;
    lon: number;
    value: number;
    riskLevel: string;
    metadata: Record<string, unknown>;
}
export interface MovingObject {
    id: string;
    type: 'flight' | 'vessel';
    name: string;
    lat: number;
    lon: number;
    speed: number;
    course: number;
    altitude?: number;
    observedAt: string;
    metadata: Record<string, unknown>;
}
export interface Route {
    id: string;
    type: 'shipping' | 'air' | 'trade';
    from: {
        name: string;
        lat: number;
        lon: number;
    };
    to: {
        name: string;
        lat: number;
        lon: number;
    };
    value: number;
    metadata: Record<string, unknown>;
}
export interface RiskEvent {
    id: string;
    type: 'geopolitical' | 'weather' | 'cyber' | 'labor' | 'other';
    title: string;
    severity: number;
    lat: number;
    lon: number;
    description: string;
    metadata: Record<string, unknown>;
}
export interface GlobalEntitiesResponse {
    updatedAt: string;
    points: EntityPoint[];
    movingObjects: MovingObject[];
    routes: Route[];
    risks: RiskEvent[];
}
export interface SummaryResponse {
    updatedAt: string;
    activePorts: number;
    activeAirports: number;
    activeFlights: number;
    activeVessels: number;
    totalRouteVolume: number;
    avgDelayIndex: number;
    highRiskCount: number;
}

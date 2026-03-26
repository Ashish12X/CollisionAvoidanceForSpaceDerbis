export interface Satellite {
  satelliteId: string;
  satelliteName: string;
  name?: string; // For backwards compatibility
  orbitType: 'LEO' | 'MEO' | 'GEO' | 'HEO';
  velocity: number; // km/s
  altitude: number; // km
  inclination: number; // degrees
  position: {
    x: number;
    y: number;
    z: number;
  };
  country: string;
  status: 'active' | 'inactive' | 'decommissioned';
  mass?: number; // kg
  tle1?: string; // TLE Line 1 for satellite.js propagation
  tle2?: string; // TLE Line 2 for satellite.js propagation
}

export interface CollisionAlert {
  alertId: string;
  satelliteA: string;
  satelliteB: string;
  closestDistance: number; // km
  relativeVelocity: number; // km/s
  riskScore: number; // 0-100
  timestamp: Date | string;
  status: 'active' | 'resolved' | 'monitoring';
  predictedCollisionTime?: Date | string;
}

export interface ManeuverRecommendation {
  alertId: string;
  satelliteId: string;
  maneuverType: 'prograde' | 'retrograde' | 'radial' | 'normal';
  deltaV: number; // m/s (minimum velocity change required)
  deltaVtheta?: number; // m/s for prograde component
  deltaVradial?: number; // m/s for radial component
  duration: number; // seconds (duration of maneuver)
  timing: {
    optimalWindowStart: Date | string;
    optimalWindowEnd: Date | string;
    currentTimeToManeuver: number; // seconds until optimal window
  };
  resultingDistance: number; // km (closest distance after maneuver)
  fuelCost: number; // kg (estimated fuel consumption)
  effectiveness: number; // 0-100 (how well this maneuver avoids collision)
  alternativeManeuvers: ManeuverAlternative[];
}

export interface ManeuverAlternative {
  type: 'prograde' | 'retrograde' | 'radial' | 'normal';
  deltaV: number;
  effectiveness: number;
  description: string;
}

export interface DashboardStats {
  activeSatellites: number;
  debrisObjects: number;
  activeAlerts: number;
  systemStatus: 'operational' | 'warning' | 'critical';
}

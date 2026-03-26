/**
 * Orbit Calculation Service - Computes satellite positions from TLE data
 * Uses simplified orbital mechanics without external library dependencies
 */

import { ParsedTLE } from './tleService';

export interface SatellitePosition {
  satelliteId: string;
  satelliteName: string;
  position: {
    x: number;
    y: number;
    z: number;
  };
  velocity: {
    x: number;
    y: number;
    z: number;
  };
  altitude: number; // km
  latitude: number; // degrees
  longitude: number; // degrees
  timestamp: Date;
  meanAnomaly: number;
  trueAnomaly: number;
}

class OrbitCalculationService {
  // WGS84 Earth parameters
  private readonly EARTH_RADIUS = 6371; // km
  private readonly GM = 3.986005e14; // Earth's gravitational parameter (m³/s²)
  private readonly EARTH_RADIUS_M = 6371000; // meters

  /**
   * Calculate satellite position at a given time using TLE data
   * Uses simplified SGP4-like calculations
   */
  calculatePosition(tle: ParsedTLE, timestamp: Date): SatellitePosition | null {
    try {
      const timeSinceEpoch = this.getTimeSinceEpoch(tle.epoch, timestamp);

      // Calculate mean anomaly at given time
      const meanMotionRad = this.degreesToRadians(tle.meanMotion * 360 / 86400); // Convert rev/day to rad/s
      const meanAnomaly = this.degreesToRadians(tle.meanAnomaly) + meanMotionRad * timeSinceEpoch;

      // Solve Kepler's equation (simplified)
      const eccentricAnomaly = this.solveKeplersEquation(meanAnomaly, tle.eccentricity);
      const trueAnomaly = this.calculateTrueAnomaly(eccentricAnomaly, tle.eccentricity);

      // Calculate orbital radius
      const semiMajorAxis = this.calculateSemiMajorAxis(tle.meanMotion);
      const r = (semiMajorAxis * (1 - tle.eccentricity * tle.eccentricity)) / 
                (1 + tle.eccentricity * Math.cos(trueAnomaly));

      // Position in orbital plane
      const x_orb = r * Math.cos(trueAnomaly);
      const y_orb = r * Math.sin(trueAnomaly);

      // Convert orbital coordinates to TEME (True Equator Mean Equinox) frame
      const [x_teme, y_teme, z_teme] = this.orbitalToTeme(
        x_orb,
        y_orb,
        this.degreesToRadians(tle.inclination),
        this.degreesToRadians(tle.raOfAscNode),
        this.degreesToRadians(tle.argOfPericenter)
      );

      // Calculate altitude
      const distance = Math.sqrt(x_teme * x_teme + y_teme * y_teme + z_teme * z_teme);
      const altitude = distance - this.EARTH_RADIUS;

      // Calculate latitude and longitude (simplified)
      const latitude = this.radiansToDegrees(Math.asin(z_teme / distance));
      const longitude = this.radiansToDegrees(Math.atan2(y_teme, x_teme));

      // Calculate velocity (simplified)
      const velocityMagnitude = Math.sqrt(this.GM / (semiMajorAxis * 1000)) / 1000; // km/s
      const vx = velocityMagnitude * (-Math.sin(trueAnomaly)) / distance;
      const vy = velocityMagnitude * (tle.eccentricity + Math.cos(trueAnomaly)) / distance;
      const vz = 0; // Simplified: no Z velocity

      return {
        satelliteId: tle.satelliteId,
        satelliteName: tle.satelliteName,
        position: {
          x: x_teme,
          y: y_teme,
          z: z_teme,
        },
        velocity: {
          x: vx,
          y: vy,
          z: vz,
        },
        altitude: Math.max(altitude, 0),
        latitude: latitude,
        longitude: longitude,
        timestamp,
        meanAnomaly: this.radiansToDegrees(meanAnomaly),
        trueAnomaly: this.radiansToDegrees(trueAnomaly),
      };
    } catch (error) {
      console.warn(`[v0] Error calculating position for ${tle.satelliteName}:`, error);
      return null;
    }
  }

  /**
   * Calculate multiple satellite positions
   */
  calculatePositions(tles: ParsedTLE[], timestamp: Date): SatellitePosition[] {
    return tles
      .map((tle) => this.calculatePosition(tle, timestamp))
      .filter((pos): pos is SatellitePosition => pos !== null);
  }

  /**
   * Calculate semi-major axis from mean motion
   */
  private calculateSemiMajorAxis(meanMotion: number): number {
    // a³ = GM / (4π² * n²)
    // meanMotion is in revolutions per day
    const n = (meanMotion * 2 * Math.PI) / 86400; // rad/s
    const a = Math.pow(this.GM / (n * n), 1 / 3) / 1000; // Convert to km
    return a;
  }

  /**
   * Solve Kepler's equation: M = E - e*sin(E)
   * Using Newton-Raphson method
   */
  private solveKeplersEquation(meanAnomaly: number, eccentricity: number, maxIterations = 10): number {
    let E = meanAnomaly; // Initial guess
    let tolerance = 1e-10;

    for (let i = 0; i < maxIterations; i++) {
      const f = E - eccentricity * Math.sin(E) - meanAnomaly;
      const fPrime = 1 - eccentricity * Math.cos(E);
      const E_new = E - f / fPrime;

      if (Math.abs(E_new - E) < tolerance) {
        return E_new;
      }
      E = E_new;
    }

    return E;
  }

  /**
   * Calculate true anomaly from eccentric anomaly
   */
  private calculateTrueAnomaly(eccentricAnomaly: number, eccentricity: number): number {
    const numerator = Math.sqrt(1 + eccentricity) * Math.sin(eccentricAnomaly / 2);
    const denominator = Math.sqrt(1 - eccentricity) * Math.cos(eccentricAnomaly / 2);
    return 2 * Math.atan2(numerator, denominator);
  }

  /**
   * Transform orbital coordinates to TEME frame
   */
  private orbitalToTeme(
    x: number,
    y: number,
    inclination: number,
    raan: number,
    argOfPericenter: number
  ): [number, number, number] {
    const cosI = Math.cos(inclination);
    const sinI = Math.sin(inclination);
    const cosRaan = Math.cos(raan);
    const sinRaan = Math.sin(raan);
    const cosArg = Math.cos(argOfPericenter);
    const sinArg = Math.sin(argOfPericenter);

    const x_teme = (cosRaan * cosArg - sinRaan * sinArg * cosI) * x - (cosRaan * sinArg + sinRaan * cosArg * cosI) * y;
    const y_teme = (sinRaan * cosArg + cosRaan * sinArg * cosI) * x - (sinRaan * sinArg - cosRaan * cosArg * cosI) * y;
    const z_teme = sinI * sinArg * x + sinI * cosArg * y;

    return [x_teme, y_teme, z_teme];
  }

  /**
   * Get time elapsed since epoch in seconds
   */
  private getTimeSinceEpoch(epoch: Date, timestamp: Date): number {
    return (timestamp.getTime() - epoch.getTime()) / 1000;
  }

  /**
   * Utility: degrees to radians
   */
  private degreesToRadians(degrees: number): number {
    return (degrees * Math.PI) / 180;
  }

  /**
   * Utility: radians to degrees
   */
  private radiansToDegrees(radians: number): number {
    return (radians * 180) / Math.PI;
  }
}

// Singleton instance
export const orbitCalculationService = new OrbitCalculationService();

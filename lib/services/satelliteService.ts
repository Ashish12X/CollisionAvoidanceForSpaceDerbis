import { Satellite } from '../types';
import * as satellite from "satellite.js";

interface CelesTrakSatellite {
  OBJECT_NAME: string;
  OBJECT_ID: string;
  EPOCH: string;
  MEAN_MOTION: number;
  ECCENTRICITY: number;
  INCLINATION: number;
  RA_OF_ASC_NODE: number;
  ARG_OF_PERICENTER: number;
  MEAN_ANOMALY: number;
  NORAD_CAT_ID: number;
  TLE_LINE1: string;
  TLE_LINE2: string;
}

interface NormalizedSatellite {
  id: number;
  name: string;
  inclination: number;
  meanMotion: number;
  eccentricity: number;
}

/**
 * Fetch satellite data from CelesTrak
 * Returns real TLE data for accurate orbital propagation
 */
export async function fetchCelesTrakSatellites(page = 1) {
  try {
    const res = await fetch(
      `https://tle.ivanstanojevic.me/api/tle/?page=${page}`,
      { cache: "no-store" }
    );

    const data = await res.json();

    if (!data.member) {
      return [];
    }

    return data.member;

  } catch (err) {
    console.error("TLE API error:", err);
    return [];
  }
}

/**
 * Normalize CelesTrak data to our Satellite format with TLE information
 */
export function normalizeCelesTrakData(satellites: any[]) {
  return satellites.map((sat) => {
    try {
      const satrec = satellite.twoline2satrec(sat.line1, sat.line2);

      const now = new Date();

      const positionAndVelocity = satellite.propagate(satrec, now);

      if (!positionAndVelocity.position || !positionAndVelocity.velocity) {
        return null;
      }

      const gmst = satellite.gstime(now);

      const geo = satellite.eciToGeodetic(
        positionAndVelocity.position,
        gmst
      );

      const altitude = geo.height;

      const velocity = Math.sqrt(
        positionAndVelocity.velocity.x ** 2 +
        positionAndVelocity.velocity.y ** 2 +
        positionAndVelocity.velocity.z ** 2
      );

      return {
        satelliteId: String(sat.satelliteId),
        satelliteName: sat.name,
        orbitType:
          altitude < 2000
            ? "LEO"
            : altitude < 35786
            ? "MEO"
            : "GEO",
        velocity,
        altitude,
        inclination: satellite.radiansToDegrees(satrec.inclo),
        position: { x: 0, y: 0, z: 0 },
        country: extractCountry(sat.name),
        status: "active",
        mass: estimateMass(sat.name),
        tle1: sat.line1,
        tle2: sat.line2
      };

    } catch (err) {
      return null;
    }
  }).filter(Boolean);
}

/**
 * Extract country from satellite name
 */
function extractCountry(name: string): string {
  const countryMap: Record<string, string> = {
    NOAA: 'USA',
    GOES: 'USA',
    ISS: 'USA/Russia/ESA',
    HUBBLE: 'USA',
    GPS: 'USA',
    GLONASS: 'Russia',
    GALILEO: 'EU',
    BEIDOU: 'China',
    INSAT: 'India',
    IRIDIUM: 'USA',
    STARLINK: 'USA',
    ONEWEB: 'USA',
    MOLNIYA: 'Russia',
  };

  for (const [key, country] of Object.entries(countryMap)) {
    if (name.toUpperCase().includes(key)) {
      return country;
    }
  }
  return 'Unknown';
}

/**
 * Estimate satellite mass based on name patterns
 */
function estimateMass(name: string): number {
  const nameUpper = name.toUpperCase();

  if (nameUpper.includes('ISS')) return 420000;
  if (nameUpper.includes('HUBBLE')) return 11100;
  if (nameUpper.includes('TERRA') || nameUpper.includes('AQUA')) return 5000;
  if (nameUpper.includes('NOAA')) return 2500;
  if (nameUpper.includes('GOES')) return 5200;
  if (nameUpper.includes('GPS')) return 2000;
  if (nameUpper.includes('GLONASS')) return 1500;
  if (nameUpper.includes('GALILEO')) return 2100;
  if (nameUpper.includes('BEIDOU')) return 2250;
  if (nameUpper.includes('STARLINK')) return 260;
  if (nameUpper.includes('IRIDIUM')) return 560;
  if (nameUpper.includes('ONEWEB')) return 150;

  // Default estimates by type
  if (nameUpper.includes('DEBRIS') || nameUpper.includes('ROCKET')) return 500;

  return 1000; // Default mass
}

/**
 * Convert normalized satellite data to full Satellite objects with mock orbital mechanics
 */
export function convertToSatelliteObjects(normalized: any[]): Satellite[] {
  return normalized.map((sat) => ({
    satelliteId: sat.satelliteId,
    name: sat.satelliteName,
    orbitType: sat.orbitType,
    velocity: sat.velocity,
    altitude: sat.altitude,
    inclination: sat.inclination,
    position: { x: 0, y: 0, z: 0 },
    country: sat.country,
    status: sat.status,
    mass: sat.mass,
  }));
}

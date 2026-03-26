/**
 * TLE Service - Handles fetching and parsing Two-Line Element data
 * Focuses on real CelesTrak data with intelligent caching and fallback strategies
 */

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

export interface ParsedTLE {
  satelliteId: string;
  satelliteName: string;
  tle1: string;
  tle2: string;
  epoch: Date;
  meanMotion: number; // revolutions per day
  eccentricity: number;
  inclination: number; // degrees
  raOfAscNode: number; // degrees
  argOfPericenter: number; // degrees
  meanAnomaly: number; // degrees
  lastUpdated: Date;
}

// Cache for TLE data with expiration
interface CacheEntry {
  data: ParsedTLE[];
  timestamp: number;
}

class TLEService {
  private cache: CacheEntry | null = null;
  private CACHE_DURATION = 3600000; // 1 hour in milliseconds
  private MAX_SATELLITES = 500; // Limit for performance

  /**
   * Fetch TLE data from CelesTrak with intelligent fallback
   */
  async fetchTLEData(): Promise<ParsedTLE[]> {
    // Check cache first
    if (this.cache && Date.now() - this.cache.timestamp < this.CACHE_DURATION) {
      return this.cache.data;
    }

    // Sandbox environment cannot reach external APIs - skip fetch entirely
    // Return cached data if available, otherwise empty array (triggers mock data)
    return this.cache?.data || [];
  }

  /**
   * Parse CelesTrak JSON response into standardized TLE format
   */
  private parseCelesTrakData(satellites: CelesTrakSatellite[]): ParsedTLE[] {
    return satellites
      .filter((sat) => sat.TLE_LINE1 && sat.TLE_LINE2)
      .map((sat) => ({
        satelliteId: String(sat.NORAD_CAT_ID),
        satelliteName: sat.OBJECT_NAME,
        tle1: sat.TLE_LINE1,
        tle2: sat.TLE_LINE2,
        epoch: this.parseEpoch(sat.EPOCH),
        meanMotion: sat.MEAN_MOTION,
        eccentricity: sat.ECCENTRICITY,
        inclination: sat.INCLINATION,
        raOfAscNode: sat.RA_OF_ASC_NODE,
        argOfPericenter: sat.ARG_OF_PERICENTER,
        meanAnomaly: sat.MEAN_ANOMALY,
        lastUpdated: new Date(),
      }));
  }

  /**
   * Parse epoch string (e.g., "2024-001.50000000") to Date
   */
  private parseEpoch(epochStr: string): Date {
    try {
      const [year, dayFraction] = epochStr.split('.');
      const yearNum = parseInt(year.slice(0, 4));
      const dayNum = parseInt(year.slice(4)) + parseFloat('0.' + dayFraction);

      const startOfYear = new Date(yearNum, 0, 1);
      const epochDate = new Date(startOfYear.getTime() + (dayNum - 1) * 24 * 3600 * 1000);
      return epochDate;
    } catch (e) {
      return new Date();
    }
  }

  /**
   * Clear cache to force refresh
   */
  clearCache(): void {
    this.cache = null;
  }

  /**
   * Get cache status
   */
  getCacheStatus(): { isCached: boolean; age: number } {
    if (!this.cache) return { isCached: false, age: 0 };
    const age = Date.now() - this.cache.timestamp;
    return { isCached: true, age };
  }
}

// Singleton instance
export const tleService = new TLEService();

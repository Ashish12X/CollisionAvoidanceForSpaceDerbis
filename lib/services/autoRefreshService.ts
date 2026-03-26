/**
 * Auto Refresh Service - Manages periodic TLE updates and satellite position calculations
 * Handles background updates every 10 seconds with event system for UI integration
 */

import { tleService, ParsedTLE } from './tleService';
import { orbitCalculationService, SatellitePosition } from './orbitCalculationService';

export type RefreshListener = (positions: SatellitePosition[]) => void;

class AutoRefreshService {
  private refreshInterval: NodeJS.Timeout | null = null;
  private lastRefreshTime = 0;
  private refreshDuration = 60000; // 60 seconds (reduced from 10s to avoid repeated API timeouts)
  private listeners: Set<RefreshListener> = new Set();
  private isRunning = false;
  private currentTLEs: ParsedTLE[] = [];
  private currentPositions: SatellitePosition[] = [];

  /**
   * Start auto-refresh cycle
   */
  async start(): Promise<void> {
    if (this.isRunning) {
      console.warn('[v0] Auto refresh already running');
      return;
    }

    console.log('[v0] Starting auto refresh service...');
    this.isRunning = true;

    // Initial fetch
    await this.refresh();

    // Schedule periodic updates
    this.refreshInterval = setInterval(() => {
      this.refresh().catch((error) => {
        console.error('[v0] Auto refresh error:', error);
      });
    }, this.refreshDuration);
  }

  /**
   * Stop auto-refresh cycle
   */
  stop(): void {
    if (this.refreshInterval) {
      clearInterval(this.refreshInterval);
      this.refreshInterval = null;
    }
    this.isRunning = false;
    console.log('[v0] Auto refresh service stopped');
  }

  /**
   * Perform one refresh cycle
   */
  private async refresh(): Promise<void> {
    const now = Date.now();

    // Skip if refreshing too frequently
    if (now - this.lastRefreshTime < 1000) {
      return;
    }

    this.lastRefreshTime = now;

    try {
      // Fetch updated TLE data
      const tles = await tleService.fetchTLEData();

      if (tles.length === 0) {
        console.warn('[v0] No TLE data available');
        return;
      }

      this.currentTLEs = tles;

      // Calculate positions at current time
      const timestamp = new Date();
      const positions = orbitCalculationService.calculatePositions(tles, timestamp);

      this.currentPositions = positions;

      // Notify all listeners
      this.notifyListeners(positions);

      console.log(`[v0] Updated ${positions.length} satellite positions`);
    } catch (error) {
      console.error('[v0] Refresh cycle error:', error);
    }
  }

  /**
   * Subscribe to position updates
   */
  subscribe(listener: RefreshListener): () => void {
    this.listeners.add(listener);

    // Return unsubscribe function
    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * Notify all listeners of new positions
   */
  private notifyListeners(positions: SatellitePosition[]): void {
    this.listeners.forEach((listener) => {
      try {
        listener(positions);
      } catch (error) {
        console.error('[v0] Listener error:', error);
      }
    });
  }

  /**
   * Get current satellite positions
   */
  getPositions(): SatellitePosition[] {
    return this.currentPositions;
  }

  /**
   * Get current TLE data
   */
  getTLEs(): ParsedTLE[] {
    return this.currentTLEs;
  }

  /**
   * Force immediate refresh (useful for testing or manual updates)
   */
  async forceRefresh(): Promise<SatellitePosition[]> {
    await this.refresh();
    return this.currentPositions;
  }

  /**
   * Check if service is running
   */
  isActive(): boolean {
    return this.isRunning;
  }

  /**
   * Get service status
   */
  getStatus(): {
    isRunning: boolean;
    satelliteCount: number;
    lastRefreshTime: Date;
    nextRefreshTime: Date;
  } {
    const nextRefresh = new Date(this.lastRefreshTime + this.refreshDuration);
    return {
      isRunning: this.isRunning,
      satelliteCount: this.currentPositions.length,
      lastRefreshTime: new Date(this.lastRefreshTime),
      nextRefreshTime: nextRefresh,
    };
  }

  /**
   * Set refresh interval (in milliseconds)
   */
  setRefreshInterval(interval: number): void {
    if (interval < 5000) {
      console.warn('[v0] Minimum refresh interval is 5 seconds');
      return;
    }

    this.refreshDuration = interval;

    // Restart with new interval
    if (this.isRunning) {
      this.stop();
      this.start().catch((error) => {
        console.error('[v0] Error restarting auto refresh:', error);
      });
    }
  }
}

// Singleton instance
export const autoRefreshService = new AutoRefreshService();

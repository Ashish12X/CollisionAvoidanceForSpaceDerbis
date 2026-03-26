import { Satellite, CollisionAlert } from './types';

export function calculateOrbitalPosition(
  satellite: Satellite,
  time: number = Date.now()
): { x: number; y: number; z: number } {
  // Simplified orbital position calculation
  // Uses semi-major axis and inclination for basic orbits
  const radiusKm = 6371 + satellite.altitude;
  const orbitRadiusMultiplier = radiusKm / 6371;
  
  // Angular position based on time and orbital period
  const period = 2 * Math.PI * Math.sqrt((radiusKm ** 3) / 398600.4);
  const angle = (time / (period * 1000)) * 2 * Math.PI;
  
  // Include inclination
  const inclinationRad = (satellite.inclination * Math.PI) / 180;
  
  const x = orbitRadiusMultiplier * Math.cos(angle) * Math.cos(inclinationRad);
  const y = orbitRadiusMultiplier * Math.sin(angle);
  const z = orbitRadiusMultiplier * Math.cos(angle) * Math.sin(inclinationRad);
  
  return { x: x * 1000, y: y * 1000, z: z * 1000 };
}

export function calculateDistance(
  p1: { x: number; y: number; z: number },
  p2: { x: number; y: number; z: number }
): number {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const dz = p2.z - p1.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

export function calculateRiskScore(alert: CollisionAlert): number {
  // Risk score normalized 0-100
  return Math.min(100, Math.max(0, alert.riskScore));
}

export function getRiskLevel(riskScore: number): 'low' | 'medium' | 'high' | 'critical' {
  if (riskScore >= 75) return 'critical';
  if (riskScore >= 50) return 'high';
  if (riskScore >= 25) return 'medium';
  return 'low';
}

export function formatTimeToCollision(date: Date | string): string {
  const now = new Date();
  const collisionDate = typeof date === 'string' ? new Date(date) : date;
  
  if (!(collisionDate instanceof Date) || isNaN(collisionDate.getTime())) {
    return 'Unknown';
  }
  
  const diff = collisionDate.getTime() - now.getTime();
  
  if (diff < 0) return 'Past';
  
  const hours = Math.floor(diff / (1000 * 60 * 60));
  const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
  
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

export function getSystemStatus(alerts: CollisionAlert[]): 'operational' | 'warning' | 'critical' {
  const criticalAlerts = alerts.filter((a) => a.status === 'active' && a.riskScore >= 75);
  const warningAlerts = alerts.filter((a) => a.status === 'active' && a.riskScore >= 50);
  
  if (criticalAlerts.length > 0) return 'critical';
  if (warningAlerts.length > 0) return 'warning';
  return 'operational';
}

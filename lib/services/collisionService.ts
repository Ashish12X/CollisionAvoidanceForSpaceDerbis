import { Satellite, CollisionAlert } from '../types';

interface CloseApproach {
  satelliteA: string;
  satelliteB: string;
  distance: number; // km
  relativeVelocity: number; // km/s
}

/**
 * Detect close approaches between satellites
 * Returns satellites within specified thresholds
 */
export function detectCloseApproaches(
  satellites: Satellite[],
  distanceThresholdKm: number = 10
): CloseApproach[] {
  const closeApproaches: CloseApproach[] = [];

  for (let i = 0; i < satellites.length; i++) {
    for (let j = i + 1; j < satellites.length; j++) {
      const sat1 = satellites[i];
      const sat2 = satellites[j];

      // Calculate distance between satellites
      const dx = sat2.position.x - sat1.position.x;
      const dy = sat2.position.y - sat1.position.y;
      const dz = sat2.position.z - sat1.position.z;
      const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);

      // Calculate relative velocity
      const dvx = sat2.velocity - sat1.velocity;
      const relativeVelocity = Math.abs(dvx) + 0.5; // Simplified calculation

      if (distance < distanceThresholdKm) {
        closeApproaches.push({
          satelliteA: sat1.satelliteId,
          satelliteB: sat2.satelliteId,
          distance,
          relativeVelocity,
        });
      }
    }
  }

  return closeApproaches;
}

/**
 * Calculate risk score for a close approach
 * Inputs: distance, relative velocity, orbit intersection angle
 * Output: risk score 0-100
 */
export function calculateRiskScore(
  closestDistance: number,
  relativeVelocity: number,
  orbitIntersectionAngle?: number
): number {
  // Distance component: closer = higher risk (0-60 points)
  const distanceFactor = Math.max(0, 1 - closestDistance / 10);
  const distanceScore = distanceFactor * 60;

  // Velocity component: faster approach = higher risk (0-30 points)
  const velocityFactor = Math.min(1, relativeVelocity / 20);
  const velocityScore = velocityFactor * 30;

  // Orbit intersection angle: more aligned orbits = higher risk (0-10 points)
  let angleScore = 0;
  if (orbitIntersectionAngle !== undefined) {
    // Lower angles = more dangerous (0-30 degrees is most dangerous)
    const angleNormalized = Math.max(0, 1 - (orbitIntersectionAngle / 90));
    angleScore = angleNormalized * 10;
  }

  const totalScore = Math.round(distanceScore + velocityScore + angleScore);
  return Math.min(100, Math.max(0, totalScore));
}

/**
 * Generate collision alerts from close approaches
 */
export function generateCollisionAlerts(
  closeApproaches: CloseApproach[],
  satelliteMap: Map<string, Satellite>
): CollisionAlert[] {
  return closeApproaches.map((approach, index) => {
    const riskScore = calculateRiskScore(approach.distance, approach.relativeVelocity);

    // Determine status based on risk score
    let status: 'active' | 'monitoring' | 'resolved' = 'monitoring';
    if (riskScore > 70) {
      status = 'active';
    } else if (riskScore < 30) {
      status = 'resolved';
    }

    // Estimate collision time based on distance and relative velocity
    let predictedCollisionTime: Date | undefined;
    if (approach.relativeVelocity > 0) {
      const timeToCollisionHours = approach.distance / (approach.relativeVelocity * 3600);
      if (timeToCollisionHours < 48 && riskScore > 50) {
        predictedCollisionTime = new Date(
          Date.now() + timeToCollisionHours * 60 * 60 * 1000
        );
      }
    }

    return {
      alertId: `ALERT-${Date.now()}-${index}`,
      satelliteA: approach.satelliteA,
      satelliteB: approach.satelliteB,
      closestDistance: Math.round(approach.distance * 100) / 100,
      relativeVelocity: Math.round(approach.relativeVelocity * 100) / 100,
      riskScore,
      timestamp: new Date().toISOString(),
      status,
      predictedCollisionTime: predictedCollisionTime?.toISOString(),
    };
  });
}

/**
 * Categorize risk level based on score
 */
export function getRiskLevel(score: number): 'low' | 'medium' | 'high' | 'critical' {
  if (score < 30) return 'low';
  if (score < 50) return 'medium';
  if (score < 75) return 'high';
  return 'critical';
}

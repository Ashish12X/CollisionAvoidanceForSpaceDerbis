import { normalizeCelesTrakData, fetchCelesTrakSatellites } from '@/lib/services/satelliteService';
import { detectCloseApproaches, generateCollisionAlerts } from '@/lib/services/collisionService';
import { mockSatellites, mockCollisionAlerts } from '@/lib/mockData';

export async function GET() {
  try {
    // Fetch real satellite data with fallback
    let satellites;
    const celestrakData = await fetchCelesTrakSatellites();
    satellites = celestrakData.length > 0 
      ? normalizeCelesTrakData(celestrakData)
      : mockSatellites;

    // Detect close approaches (within 50 km)
    const closeApproaches = detectCloseApproaches(satellites, 50);

    // Create satellite map for quick lookup
    const satelliteMap = new Map(satellites.map((s) => [s.satelliteId, s]));

    // Generate collision alerts
    const collisionAlerts = generateCollisionAlerts(closeApproaches, satelliteMap);

    // If no real collisions detected, use some mock alerts to show system
    const alerts = collisionAlerts.length > 0 ? collisionAlerts : mockCollisionAlerts.slice(0, 3);

    return Response.json({
      collisions: alerts,
      timestamp: new Date().toISOString(),
      source: collisionAlerts.length > 0 ? 'computed' : 'mock',
      count: alerts.length,
      detectedApproaches: closeApproaches.length,
    });
  } catch (error) {
    console.error('Error computing collisions:', error);

    // Fallback to mock data
    return Response.json({
      collisions: mockCollisionAlerts,
      timestamp: new Date().toISOString(),
      source: 'mock',
      count: mockCollisionAlerts.length,
      warning: 'Using mock data due to error',
    });
  }
}

export async function POST(request: Request) {
  const { closestDistance, relativeVelocity, mass1 = 1000, mass2 = 1000 } = await request.json();

  // Risk calculation formula
  // Normalized distance factor (0-1)
  const maxDistance = 5000; // km
  const distanceFactor = Math.max(0, 1 - closestDistance / maxDistance);

  // Velocity factor
  const maxVelocity = 20; // km/s
  const velocityFactor = Math.min(1, relativeVelocity / maxVelocity);

  // Mass factor (larger objects are more dangerous)
  const massFactor = Math.log10(Math.max(mass1, mass2) + 1) / 5; // Logarithmic scale

  // Combined risk score (0-100)
  const riskScore = Math.min(100, Math.max(0, (distanceFactor * 0.4 + velocityFactor * 0.3 + massFactor * 0.3) * 100));

  return Response.json({
    riskScore: Math.round(riskScore * 10) / 10,
    factors: {
      distance: Math.round(distanceFactor * 100),
      velocity: Math.round(velocityFactor * 100),
      mass: Math.round(massFactor * 100),
    },
  });
}

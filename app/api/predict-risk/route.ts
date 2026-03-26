import { riskPredictionService, type RiskInput } from '@/lib/services/riskPredictionService';

/**
 * POST /api/predict-risk
 * Calculate collision risk score for satellite pair(s)
 * 
 * Request body:
 * {
 *   "predictions": [
 *     {
 *       "distance": 50,              // km
 *       "relativeVelocity": 5.2,     // km/s
 *       "inclinationDifference": 15, // degrees
 *       "satelliteSize": 2.5         // meters
 *     }
 *   ]
 * }
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();

    // Validate request format
    if (!body.predictions || !Array.isArray(body.predictions)) {
      return Response.json(
        { error: 'Invalid request format. Expected: { predictions: [...] }' },
        { status: 400 }
      );
    }

    // Validate predictions array is not empty
    if (body.predictions.length === 0) {
      return Response.json(
        { error: 'predictions array cannot be empty' },
        { status: 400 }
      );
    }

    // Limit to 100 predictions per request
    if (body.predictions.length > 100) {
      return Response.json(
        { error: 'Maximum 100 predictions per request' },
        { status: 400 }
      );
    }

    // Validate each prediction input
    const validated = body.predictions.map((pred: any, idx: number) => {
      // Validate required fields
      if (
        typeof pred.distance !== 'number' ||
        typeof pred.relativeVelocity !== 'number' ||
        typeof pred.inclinationDifference !== 'number' ||
        typeof pred.satelliteSize !== 'number'
      ) {
        throw new Error(
          `Prediction ${idx}: missing or invalid fields. Required: distance, relativeVelocity, inclinationDifference, satelliteSize (all numbers)`
        );
      }

      return {
        distance: pred.distance,
        relativeVelocity: pred.relativeVelocity,
        inclinationDifference: pred.inclinationDifference,
        satelliteSize: pred.satelliteSize,
      } as RiskInput;
    });

    // Perform predictions
    const results = riskPredictionService.predictMultiple(validated);

    return Response.json({
      success: true,
      predictions: results,
      timestamp: new Date().toISOString(),
      count: results.length,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    return Response.json(
      { error: `Prediction failed: ${message}` },
      { status: 500 }
    );
  }
}

/**
 * GET /api/predict-risk
 * Health check and model information endpoint
 */
export async function GET() {
  return Response.json({
    status: 'operational',
    service: 'Risk Prediction Service',
    version: '1.0',
    model: {
      type: 'regression',
      features: ['distance', 'relativeVelocity', 'inclinationDifference', 'satelliteSize'],
      outputRange: [0, 100],
      riskLevels: ['low', 'medium', 'high', 'critical'],
    },
    usage: {
      endpoint: 'POST /api/predict-risk',
      method: 'POST',
      contentType: 'application/json',
      example: {
        predictions: [
          {
            distance: 50,
            relativeVelocity: 5.2,
            inclinationDifference: 15,
            satelliteSize: 2.5,
          },
        ],
      },
    },
  });
}

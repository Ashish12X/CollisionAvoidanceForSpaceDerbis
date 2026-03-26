'use client';

import { useEffect, useState } from 'react';
import { AlertCircle, TrendingUp, Zap } from 'lucide-react';
import { CollisionAlert } from '@/lib/types';

interface RiskPredictionResult {
  riskScore: number;
  riskLevel: 'low' | 'medium' | 'high' | 'critical';
  factors: {
    distanceFactor: number;
    velocityFactor: number;
    inclinationFactor: number;
    sizeFactor: number;
  };
  recommendation: string;
}

interface RiskPredictionWidgetProps {
  alerts: CollisionAlert[];
}

export function RiskPredictionWidget({ alerts }: RiskPredictionWidgetProps) {
  const [predictions, setPredictions] = useState<RiskPredictionResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function predictRisks() {
      if (alerts.length === 0) {
        setPredictions([]);
        setLoading(false);
        return;
      }

      try {
        setLoading(true);
        setError(null);

        // Prepare prediction inputs from collision alerts
        const predictions = alerts.map((alert) => ({
          distance: Math.max(1, alert.closestDistance || 50),
          relativeVelocity: alert.relativeVelocity || 5,
          inclinationDifference: Math.abs(
            (alert.inclinationA || 0) - (alert.inclinationB || 0)
          ),
          satelliteSize: 2.5, // Average satellite size in meters
        }));

        // Call risk prediction API
        const response = await fetch('/api/predict-risk', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ predictions }),
        });

        if (!response.ok) {
          throw new Error(`API error: ${response.status}`);
        }

        const data = await response.json();
        setPredictions(data.predictions || []);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to predict risks');
        console.error('[v0] Risk prediction error:', err);
      } finally {
        setLoading(false);
      }
    }

    predictRisks();
  }, [alerts]);

  const getRiskColor = (level: string) => {
    switch (level) {
      case 'critical':
        return 'from-red-900 to-red-700 border-red-500';
      case 'high':
        return 'from-orange-900 to-orange-700 border-orange-500';
      case 'medium':
        return 'from-yellow-900 to-yellow-700 border-yellow-500';
      default:
        return 'from-blue-900 to-blue-700 border-blue-500';
    }
  };

  const getFactorBars = (factors: RiskPredictionResult['factors']) => [
    { name: 'Distance', value: factors.distanceFactor, color: 'bg-blue-500' },
    { name: 'Velocity', value: factors.velocityFactor, color: 'bg-cyan-500' },
    {
      name: 'Inclination',
      value: factors.inclinationFactor,
      color: 'bg-purple-500',
    },
    { name: 'Size', value: factors.sizeFactor, color: 'bg-green-500' },
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-lg font-semibold text-foreground flex items-center gap-2">
          <Zap className="w-5 h-5 text-yellow-400" />
          Risk Prediction Model
        </h3>
        {loading && <div className="animate-pulse text-xs text-muted-foreground">Analyzing...</div>}
      </div>

      {error && (
        <div className="bg-red-900/30 border border-red-500 rounded-lg p-4 flex gap-3">
          <AlertCircle className="w-5 h-5 text-red-400 flex-shrink-0" />
          <p className="text-sm text-red-200">{error}</p>
        </div>
      )}

      {predictions.length === 0 && !loading && (
        <div className="text-center py-8 text-muted-foreground text-sm">
          No collision alerts to analyze
        </div>
      )}

      <div className="grid gap-3">
        {predictions.map((pred, idx) => (
          <div
            key={idx}
            className={`bg-gradient-to-r ${getRiskColor(pred.riskLevel)} border rounded-lg p-4 transition-all hover:shadow-lg`}
          >
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <TrendingUp className="w-5 h-5" />
                <span className="font-semibold text-white capitalize">{pred.riskLevel}</span>
              </div>
              <span className="text-2xl font-bold text-white">{pred.riskScore.toFixed(1)}%</span>
            </div>

            {/* Factor breakdown */}
            <div className="space-y-2 mb-3">
              {getFactorBars(pred.factors).map((factor) => (
                <div key={factor.name} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-gray-300">{factor.name}</span>
                    <span className="text-gray-200 font-mono">{(factor.value * 100).toFixed(0)}%</span>
                  </div>
                  <div className="w-full bg-black/30 rounded-full h-2 overflow-hidden">
                    <div
                      className={`${factor.color} h-full transition-all`}
                      style={{ width: `${factor.value * 100}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>

            {/* Recommendation */}
            <div className="bg-black/20 rounded p-3 text-xs text-gray-200 leading-relaxed border-l-2 border-gray-400">
              {pred.recommendation}
            </div>
          </div>
        ))}
      </div>

      {/* Model Information */}
      <div className="bg-card/50 border border-border rounded-lg p-3 text-xs text-muted-foreground">
        <p className="font-semibold mb-1 text-foreground">Model Details:</p>
        <p>
          Multi-factor regression model analyzing distance decay, relative velocity, orbital
          inclination alignment, and collision cross-section to predict collision risk from 0–100.
        </p>
      </div>
    </div>
  );
}

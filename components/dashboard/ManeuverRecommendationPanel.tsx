'use client';

import { useEffect, useState } from 'react';
import { ManeuverRecommendation, CollisionAlert } from '@/lib/types';
import { Card } from '@/components/ui/card';
import { TrendingDown, Clock, Fuel, Target } from 'lucide-react';

interface ManeuverRecommendationPanelProps {
  alerts?: CollisionAlert[];
}

export function ManeuverRecommendationPanel({ alerts = [] }: ManeuverRecommendationPanelProps) {
  const [recommendations, setRecommendations] = useState<ManeuverRecommendation[]>([]);
  const [selectedRec, setSelectedRec] = useState<ManeuverRecommendation | null>(null);

  useEffect(() => {
    if (alerts.length === 0) return;

    const fetchRecommendations = async () => {
      try {
        const response = await fetch('/api/suggest-maneuver', { method: 'GET' });
        if (response.ok) {
          const data: ManeuverRecommendation[] = await response.json();
          setRecommendations(data);
          if (data.length > 0) setSelectedRec(data[0]);
        }
      } catch (error) {
        console.error('[v0] Failed to fetch maneuver recommendations:', error);
      }
    };

    fetchRecommendations();
  }, [alerts]);

  if (!selectedRec) {
    return (
      <Card className="p-6 border-l-4 border-blue-500">
        <div className="text-center text-gray-400">
          <Target className="w-8 h-8 mx-auto mb-2" />
          <p>No active maneuver recommendations</p>
        </div>
      </Card>
    );
  }

  const formatTime = (date: Date | string) => {
    const d = new Date(date);
    return d.toLocaleTimeString();
  };

  const getManeuverColor = (type: string) => {
    const colors: Record<string, string> = {
      prograde: 'bg-green-50 border-green-200',
      retrograde: 'bg-orange-50 border-orange-200',
      radial: 'bg-blue-50 border-blue-200',
      normal: 'bg-purple-50 border-purple-200',
    };
    return colors[type] || 'bg-gray-50';
  };

  return (
    <div className="space-y-4">
      <Card className={`p-4 border-2 ${getManeuverColor(selectedRec.maneuverType)}`}>
        <div className="flex items-start justify-between mb-3">
          <div>
            <h3 className="font-semibold text-gray-900 flex items-center gap-2">
              <Target className="w-5 h-5" />
              Maneuver Recommendation
            </h3>
            <p className="text-xs text-gray-500 mt-1">Alert: {selectedRec.alertId}</p>
          </div>
          <span className={`px-3 py-1 rounded-full text-sm font-medium ${
            selectedRec.effectiveness >= 80 ? 'bg-green-100 text-green-800' :
            selectedRec.effectiveness >= 60 ? 'bg-yellow-100 text-yellow-800' :
            'bg-orange-100 text-orange-800'
          }`}>
            {selectedRec.effectiveness.toFixed(0)}% Effective
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3 mb-4">
          <div className="bg-white p-3 rounded border border-gray-200">
            <p className="text-xs text-gray-500 uppercase tracking-wide">Type</p>
            <p className="text-sm font-semibold text-gray-900 capitalize">{selectedRec.maneuverType}</p>
          </div>

          <div className="bg-white p-3 rounded border border-gray-200">
            <div className="flex items-center gap-1">
              <TrendingDown className="w-3 h-3 text-blue-600" />
              <p className="text-xs text-gray-500 uppercase tracking-wide">Delta-V</p>
            </div>
            <p className="text-sm font-semibold text-gray-900">{selectedRec.deltaV.toFixed(1)} m/s</p>
          </div>

          <div className="bg-white p-3 rounded border border-gray-200">
            <div className="flex items-center gap-1">
              <Clock className="w-3 h-3 text-purple-600" />
              <p className="text-xs text-gray-500 uppercase tracking-wide">Duration</p>
            </div>
            <p className="text-sm font-semibold text-gray-900">{(selectedRec.duration / 60).toFixed(1)} min</p>
          </div>

          <div className="bg-white p-3 rounded border border-gray-200">
            <div className="flex items-center gap-1">
              <Fuel className="w-3 h-3 text-amber-600" />
              <p className="text-xs text-gray-500 uppercase tracking-wide">Fuel Cost</p>
            </div>
            <p className="text-sm font-semibold text-gray-900">{selectedRec.fuelCost.toFixed(2)} kg</p>
          </div>
        </div>

        <div className="bg-blue-50 border border-blue-200 rounded p-3 mb-4">
          <p className="text-xs font-semibold text-blue-900 mb-2">Optimal Maneuver Window</p>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div>
              <p className="text-gray-600">Start:</p>
              <p className="font-mono text-gray-900">{formatTime(selectedRec.timing.optimalWindowStart)}</p>
            </div>
            <div>
              <p className="text-gray-600">End:</p>
              <p className="font-mono text-gray-900">{formatTime(selectedRec.timing.optimalWindowEnd)}</p>
            </div>
            <div className="col-span-2 pt-2 border-t border-blue-200">
              <p className="text-gray-600">Time until window:</p>
              <p className="font-mono text-blue-900 font-semibold">{(selectedRec.timing.currentTimeToManeuver / 60).toFixed(1)} min</p>
            </div>
          </div>
        </div>

        <div className="bg-green-50 border border-green-200 rounded p-3">
          <p className="text-xs font-semibold text-green-900 mb-2">Predicted Result</p>
          <p className="text-sm text-gray-900">
            Closest distance after maneuver: <span className="font-semibold text-green-700">{selectedRec.resultingDistance.toFixed(1)} km</span>
          </p>
        </div>
      </Card>

      {selectedRec.alternativeManeuvers.length > 0 && (
        <Card className="p-4 bg-gray-50">
          <h4 className="text-sm font-semibold text-gray-900 mb-3">Alternative Options</h4>
          <div className="space-y-2">
            {selectedRec.alternativeManeuvers.map((alt, idx) => (
              <div key={idx} className="bg-white p-3 rounded border border-gray-200 text-sm">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="font-medium text-gray-900 capitalize">{alt.type}</p>
                    <p className="text-xs text-gray-600">{alt.description}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-gray-600">ΔV: {alt.deltaV.toFixed(1)} m/s</p>
                    <p className="text-xs font-semibold text-gray-900">{alt.effectiveness.toFixed(0)}% eff.</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}

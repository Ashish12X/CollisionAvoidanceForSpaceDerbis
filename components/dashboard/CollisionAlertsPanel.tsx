'use client';

import { AlertCircle, CheckCircle, Clock } from 'lucide-react';
import { CollisionAlert } from '@/lib/types';
import { formatTimeToCollision, getRiskLevel } from '@/lib/calculations';

interface CollisionAlertsPanelProps {
  alerts: CollisionAlert[];
}

export function CollisionAlertsPanel({ alerts }: CollisionAlertsPanelProps) {
  const getRiskColor = (level: string) => {
    switch (level) {
      case 'critical':
        return 'bg-red-400/20 border-red-400 text-red-200';
      case 'high':
        return 'bg-orange-400/20 border-orange-400 text-orange-200';
      case 'medium':
        return 'bg-yellow-400/20 border-yellow-400 text-yellow-200';
      default:
        return 'bg-blue-400/20 border-blue-400 text-blue-200';
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'active':
        return <AlertCircle className="w-5 h-5 animate-pulse" />;
      case 'resolved':
        return <CheckCircle className="w-5 h-5" />;
      default:
        return <Clock className="w-5 h-5" />;
    }
  };

  return (
    <div className="bg-card border border-border rounded-lg p-6 backdrop-blur-xl bg-opacity-50">
      <h2 className="text-xl font-bold text-foreground mb-4">Collision Alerts</h2>

      <div className="space-y-3 max-h-96 overflow-y-auto">
        {alerts.length === 0 ? (
          <p className="text-muted-foreground text-center py-8">No active alerts</p>
        ) : (
          alerts.map((alert) => {
            const riskLevel = getRiskLevel(alert.riskScore);
            return (
              <div
                key={alert.alertId}
                className={`border border-l-4 rounded-lg p-4 transition-all ${getRiskColor(riskLevel)}`}
              >
                <div className="flex items-start justify-between mb-2">
                  <div className="flex items-center gap-2">
                    {getStatusIcon(alert.status)}
                    <span className="font-semibold capitalize">{alert.status}</span>
                  </div>
                  <span className="text-lg font-bold">{alert.riskScore}%</span>
                </div>

                <p className="text-sm font-medium mb-1">
                  {alert.satelliteA} ↔ {alert.satelliteB}
                </p>

                <div className="grid grid-cols-2 gap-2 text-xs mt-2">
                  <div>
                    <span className="text-muted-foreground">Distance:</span>
                    <span className="ml-1 font-mono">{alert.closestDistance} km</span>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Velocity:</span>
                    <span className="ml-1 font-mono">{alert.relativeVelocity.toFixed(2)} km/s</span>
                  </div>
                </div>

                {alert.predictedCollisionTime && (
                  <div className="mt-2 text-xs">
                    <span className="text-muted-foreground">Collision in: </span>
                    <span className="font-mono font-bold">{formatTimeToCollision(new Date(alert.predictedCollisionTime as any))}</span>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

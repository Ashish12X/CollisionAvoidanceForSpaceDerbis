'use client';

import { useEffect, useState } from 'react';
import { TopNav } from '@/components/dashboard/TopNav';
import { StatCards } from '@/components/dashboard/StatCards';
import { SatelliteTable } from '@/components/dashboard/SatelliteTable';
import { CollisionAlertsPanel } from '@/components/dashboard/CollisionAlertsPanel';
import { RiskAnalyticsCharts } from '@/components/dashboard/RiskAnalyticsCharts';
import { RiskPredictionWidget } from '@/components/dashboard/RiskPredictionWidget';
import { Earth3D } from '@/components/3d/Earth3D';
import { Satellite, CollisionAlert, DashboardStats } from '@/lib/types';
import { getSystemStatus } from '@/lib/calculations';

export default function Dashboard() {
  const [satellites, setSatellites] = useState<Satellite[]>([]);
  const [collisionAlerts, setCollisionAlerts] = useState<CollisionAlert[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function fetchData() {
      try {
        const [satRes, collisionRes] = await Promise.all([
          fetch('/api/satellites'),
          fetch('/api/collisions'),
        ]);

        const satData = await satRes.json();
        const collisionData = await collisionRes.json();

        setSatellites(satData.satellites || []);
        setCollisionAlerts(collisionData.collisions || []);
      } catch (error) {
        console.error('Failed to fetch data:', error);
      } finally {
        setLoading(false);
      }
    }

    fetchData();

    // Poll for updates every 5 seconds
    const interval = setInterval(fetchData, 5000);
    return () => clearInterval(interval);
  }, []);

  const stats: DashboardStats = {
    activeSatellites: satellites.filter((s) => s.status === 'active').length,
    debrisObjects: satellites.filter((s) => s.status !== 'active').length,
    activeAlerts: collisionAlerts.filter((a) => a.status === 'active').length,
    systemStatus: getSystemStatus(collisionAlerts),
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center">
          <div className="inline-block animate-spin mb-4">
            <div className="w-12 h-12 border-4 border-primary/30 border-t-primary rounded-full" />
          </div>
          <p className="text-muted-foreground">Initializing OrbitalGuard...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <TopNav />

      <main className="max-w-7xl mx-auto px-4 py-8 space-y-8">
        {/* Stats Overview */}
        <StatCards stats={stats} />

        {/* 3D Visualization */}
        <div className="bg-card border border-border rounded-lg overflow-hidden backdrop-blur-xl bg-opacity-50">
          <div className="h-96">
            <Earth3D satellites={satellites} collisionAlerts={collisionAlerts} />
          </div>
        </div>

        {/* Main Content Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Satellite Table */}
          <div className="lg:col-span-2">
            <SatelliteTable satellites={satellites} />
          </div>

          {/* Right Sidebar */}
          <div className="space-y-8">
            <CollisionAlertsPanel alerts={collisionAlerts} />
            <RiskPredictionWidget alerts={collisionAlerts} />
          </div>
        </div>

        {/* Analytics Charts */}
        <RiskAnalyticsCharts satellites={satellites} alerts={collisionAlerts} />
      </main>
    </div>
  );
}

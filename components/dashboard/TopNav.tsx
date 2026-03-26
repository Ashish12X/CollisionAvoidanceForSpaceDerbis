'use client';

import { Orbit, Menu } from 'lucide-react';

export function TopNav() {
  return (
    <div className="border-b border-border bg-card/50 backdrop-blur-xl">
      <div className="flex items-center justify-between px-6 py-4">
        <div className="flex items-center gap-3">
          <div className="bg-primary p-2 rounded-lg">
            <Orbit className="w-6 h-6 text-primary-foreground" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-foreground">OrbitalGuard</h1>
            <p className="text-xs text-muted-foreground">Satellite Collision Detection System</p>
          </div>
        </div>

        <div className="flex items-center gap-4">
          <div className="px-4 py-2 bg-primary/20 border border-primary rounded-lg">
            <span className="text-sm font-medium text-primary">Live Monitoring</span>
          </div>
          <button className="p-2 hover:bg-primary/10 rounded-lg transition">
            <Menu className="w-6 h-6 text-foreground" />
          </button>
        </div>
      </div>
    </div>
  );
}

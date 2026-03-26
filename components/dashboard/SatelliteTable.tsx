'use client';

import { useState, useMemo } from 'react';
import { Search } from 'lucide-react';
import { Satellite } from '@/lib/types';
import { Input } from '@/components/ui/input';

interface SatelliteTableProps {
  satellites: Satellite[];
}

export function SatelliteTable({ satellites }: SatelliteTableProps) {
  const [searchTerm, setSearchTerm] = useState('');

  const filteredSatellites = useMemo(() => {
    return satellites.filter(
      (sat) =>
        (sat.name?.toLowerCase() ?? '').includes(searchTerm.toLowerCase()) ||
        (sat.satelliteId?.toLowerCase() ?? '').includes(searchTerm.toLowerCase()) ||
        (sat.country?.toLowerCase() ?? '').includes(searchTerm.toLowerCase())
    );
  }, [satellites, searchTerm]);

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'active':
        return 'text-green-400';
      case 'inactive':
        return 'text-yellow-400';
      case 'decommissioned':
        return 'text-red-400';
      default:
        return 'text-gray-400';
    }
  };

  return (
    <div className="bg-card border border-border rounded-lg p-6 backdrop-blur-xl bg-opacity-50">
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-xl font-bold text-foreground">Satellite Tracking</h2>
        <div className="relative w-64">
          <Search className="absolute left-3 top-3 w-4 h-4 text-muted-foreground" />
          <Input
            type="text"
            placeholder="Search satellites..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-10 bg-input border-border text-foreground placeholder:text-muted-foreground"
          />
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border">
              <th className="text-left py-3 px-4 text-muted-foreground font-semibold">Name</th>
              <th className="text-left py-3 px-4 text-muted-foreground font-semibold">Type</th>
              <th className="text-left py-3 px-4 text-muted-foreground font-semibold">Altitude</th>
              <th className="text-left py-3 px-4 text-muted-foreground font-semibold">Velocity</th>
              <th className="text-left py-3 px-4 text-muted-foreground font-semibold">Country</th>
              <th className="text-left py-3 px-4 text-muted-foreground font-semibold">Status</th>
            </tr>
          </thead>
          <tbody>
            {filteredSatellites.slice(0, 10).map((sat) => (
              <tr key={sat.satelliteId} className="border-b border-border/30 hover:bg-primary/5 transition">
                <td className="py-3 px-4 text-foreground">{sat.name}</td>
                <td className="py-3 px-4 text-muted-foreground">{sat.orbitType}</td>
                <td className="py-3 px-4 text-muted-foreground">{sat.altitude} km</td>
                <td className="py-3 px-4 text-muted-foreground">{sat.velocity.toFixed(2)} km/s</td>
                <td className="py-3 px-4 text-muted-foreground">{sat.country}</td>
                <td className={`py-3 px-4 font-medium capitalize ${getStatusColor(sat.status)}`}>{sat.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground mt-4">
        Showing {filteredSatellites.length} of {satellites.length} satellites
      </p>
    </div>
  );
}

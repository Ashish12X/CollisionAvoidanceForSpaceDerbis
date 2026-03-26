'use client';

import dynamic from 'next/dynamic';
import { Satellite, CollisionAlert } from '@/lib/types';

const Earth3DClient = dynamic(() => import('./Earth3DClient'), {
  ssr: false,
  loading: () => <div className="w-full h-full bg-slate-900" />,
});

export function Earth3D({ satellites, collisionAlerts }: { satellites: Satellite[]; collisionAlerts?: CollisionAlert[] }) {
  return <Earth3DClient satellites={satellites} collisionAlerts={collisionAlerts} />;
}

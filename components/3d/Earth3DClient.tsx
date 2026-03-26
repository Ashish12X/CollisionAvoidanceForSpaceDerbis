'use client';

import { useEffect, useRef, useCallback, useState } from 'react';
import * as THREE from 'three';
import * as satellite from 'satellite.js';

// ─── Types ────────────────────────────────────────────────────────────────────

interface SatelliteRecord {
  name: string;
  noradId: string;
  altitude: number;
  velocity: number;
  inclination: number;
  meanMotion: number;
  phaseOffset: number;
  satrec: satellite.SatRec | null; // satellite.js record for accurate propagation
  tle1?: string;
  tle2?: string;
}

interface CollisionPoint {
  position: THREE.Vector3;
  satellite1: string;
  satellite2: string;
  timeOffset: number; // minutes from simulation start
  distance: number;
}

interface HoverInfo {
  name: string;
  noradId: string;
  x: number;
  y: number;
  isHighRisk?: boolean;
  altitude?: number;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const EARTH_RADIUS_SCENE = 2;
const EARTH_RADIUS_KM = 6371;
const SATELLITE_SCALE = 0.018;
const MAX_SATELLITES = 500; // Limit for performance
const ORBIT_POINT_COUNT = 90;
const SATELLITES_API_URL = '/api/satellites'; // Use our backend API

// ─── Helpers ──────────────────────────────────────────────────────────────────

// Calculate satellite position using satellite.js for accurate TLE propagation
// Falls back to simplified Kepler equations if satrec is not available
function propagateSatellite(
  sat: SatelliteRecord,
  date: Date
): THREE.Vector3 | null {
  try {
    const scale = EARTH_RADIUS_SCENE / EARTH_RADIUS_KM;
    
    // Use satellite.js if we have a valid satrec
    if (sat.satrec) {
      const posVel = satellite.propagate(sat.satrec, date);
      if (posVel && typeof posVel.position === 'object' && posVel.position !== false) {
        const posEci = posVel.position as satellite.EciVec3<number>;
        // Convert ECI km to scene units
        return new THREE.Vector3(
          posEci.x * scale,   // ECI X → Three.js X
          posEci.z * scale,   // ECI Z → Three.js Y (up)
          -posEci.y * scale   // ECI Y → Three.js -Z
        );
      }
    }
    
    // Fallback: Simplified Kepler equations
    const { altitude, inclination, meanMotion, phaseOffset } = sat;
    const orbitalRadius = EARTH_RADIUS_KM + altitude;
    const periodMs = (86400000 / meanMotion);
    const epoch = new Date(2024, 0, 1).getTime();
    const elapsed = date.getTime() - epoch;
    const phaseInOrbit = ((elapsed / periodMs) % 1) * 2 * Math.PI + phaseOffset;
    const incl = (inclination * Math.PI) / 180;
    const raan = (elapsed / 86400000) * 2 * Math.PI;
    
    const x = orbitalRadius * (Math.cos(raan) * Math.cos(phaseInOrbit) - Math.sin(raan) * Math.sin(phaseInOrbit) * Math.cos(incl));
    const y = orbitalRadius * (Math.sin(raan) * Math.cos(phaseInOrbit) + Math.cos(raan) * Math.sin(phaseInOrbit) * Math.cos(incl));
    const z = orbitalRadius * Math.sin(phaseInOrbit) * Math.sin(incl);
    
    return new THREE.Vector3(
      x * scale,
      z * scale,
      -y * scale
    );
  } catch {
    return null;
  }
}

// Detect collision points between satellites at a future time
function detectCollisions(
  satellites: SatelliteRecord[],
  baseTime: Date,
  timeOffsetMinutes: number,
  thresholdKm: number = 50 // Distance threshold in km for collision detection
): CollisionPoint[] {
  const collisions: CollisionPoint[] = [];
  const futureTime = new Date(baseTime.getTime() + timeOffsetMinutes * 60 * 1000);
  
  // Sample at multiple time points to find close approaches
  const sampleCount = Math.min(satellites.length, 500); // Limit for performance
  const positions: (THREE.Vector3 | null)[] = [];
  
  for (let i = 0; i < sampleCount; i++) {
    positions.push(propagateSatellite(satellites[i], futureTime));
  }
  
  // Check pairs for close approaches
  for (let i = 0; i < sampleCount; i++) {
    const pos1 = positions[i];
    if (!pos1) continue;
    
    for (let j = i + 1; j < sampleCount; j++) {
      const pos2 = positions[j];
      if (!pos2) continue;
      
      const distance = pos1.distanceTo(pos2) * (EARTH_RADIUS_KM / EARTH_RADIUS_SCENE);
      
      if (distance < thresholdKm) {
        const midpoint = new THREE.Vector3().addVectors(pos1, pos2).multiplyScalar(0.5);
        collisions.push({
          position: midpoint,
          satellite1: satellites[i].name,
          satellite2: satellites[j].name,
          timeOffset: timeOffsetMinutes,
          distance: distance,
        });
      }
    }
  }
  
  return collisions;
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function Earth3DClient({satellites,collisionAlerts}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const statusRef = useRef<HTMLDivElement>(null);
  const hoverInfoRef = useRef<HoverInfo | null>(null);
  
  // Time simulation state
  const [simulationMinutes, setSimulationMinutes] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [collisionPoints, setCollisionPoints] = useState<CollisionPoint[]>([]);
  const [showAllOrbits, setShowAllOrbits] = useState(true);
  const [orbitDensity, setOrbitDensity] = useState(100); // Number of orbits to show
  const [satelliteCount, setSatelliteCount] = useState(0);
  const [tleCount, setTleCount] = useState(0);
  const [highRiskCount, setHighRiskCount] = useState(0);
  const [satelliteColor, setSatelliteColor] = useState('#00ffcc');
  const baseTimeRef = useRef<Date>(new Date());
  const collisionMeshesRef = useRef<THREE.Mesh[]>([]);
  const orbitLinesRef = useRef<THREE.Line[]>([]);
  const collisionSatelliteIndicesRef = useRef<Set<number>>(new Set());

  const stateRef = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    earth: THREE.Mesh;
    instancedMesh: THREE.InstancedMesh;
    satellites: SatelliteRecord[];
    animId: number;
    isDragging: boolean;
    prevMouse: { x: number; y: number };
    spherical: { theta: number; phi: number; radius: number };
    raycaster: THREE.Raycaster;
    mouse: THREE.Vector2;
    dummy: THREE.Object3D;
    orbitLineMap: Map<number, THREE.Line>;
    selectedIdx: number;
    simulationMinutes: number;
    persistentOrbitLines: THREE.Line[];
  } | null>(null);

  const setStatus = useCallback((msg: string, hide = false) => {
    if (statusRef.current) {
      statusRef.current.textContent = msg;
      statusRef.current.style.display = hide ? 'none' : 'block';
    }
  }, []);

  const buildOrbitLine = useCallback(
    (sat: SatelliteRecord, scene: THREE.Scene, timeOffsetMs: number = 0, color: number = 0x00ffcc, opacity: number = 0.4): THREE.Line => {
      const points: THREE.Vector3[] = [];
      const now = new Date(Date.now() + timeOffsetMs);
      const periodMs = 86400000 / (sat.meanMotion || 15.5); // Use satellite's mean motion
      
      for (let i = 0; i <= ORBIT_POINT_COUNT; i++) {
        const t = new Date(now.getTime() + (i / ORBIT_POINT_COUNT) * periodMs);
        const v = propagateSatellite(sat, t);
        if (v) points.push(v);
      }
      
      const geo = new THREE.BufferGeometry().setFromPoints(points);
      const mat = new THREE.LineBasicMaterial({
        color,
        transparent: true,
        opacity,
      });
      const line = new THREE.Line(geo, mat);
      scene.add(line);
      return line;
    },
    []
  );

  // Build multiple orbit lines for visualization
  const buildPersistentOrbits = useCallback(
    (satellites: SatelliteRecord[], scene: THREE.Scene, count: number, timeOffsetMs: number, collisionIndices: Set<number>): THREE.Line[] => {
      const lines: THREE.Line[] = [];
      const step = Math.max(1, Math.floor(satellites.length / count));
      
      for (let i = 0; i < satellites.length && lines.length < count; i += step) {
        const sat = satellites[i];
        const isCollisionSat = collisionIndices.has(i);
        const color = isCollisionSat ? 0xff4444 : 0x00ffcc;
        const opacity = isCollisionSat ? 0.7 : 0.15;
        
        const line = buildOrbitLine(sat, scene, timeOffsetMs, color, opacity);
        lines.push(line);
      }
      
      // Also add orbits for collision satellites that might have been skipped
      collisionIndices.forEach((idx) => {
        if (idx < satellites.length) {
          const sat = satellites[idx];
          const line = buildOrbitLine(sat, scene, timeOffsetMs, 0xff4444, 0.7);
          lines.push(line);
        }
      });
      
      return lines;
    },
    [buildOrbitLine]
  );

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    // ── Scene ─────────────────────────────────────────────────────────
    const scene = new THREE.Scene();

    // ── Camera ────────────────────────────────────────────────────────
    const spherical = { theta: 0, phi: Math.PI / 2.5, radius: 6 };
    const camera = new THREE.PerspectiveCamera(
      45,
      container.clientWidth / container.clientHeight,
      0.01,
      1000
    );

    // ── Renderer ──────────────────────────────────────────────────────
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(
      container.clientWidth || window.innerWidth,
      container.clientHeight || 600
    );
    renderer.setClearColor(0x000000, 1);
    container.appendChild(renderer.domElement);

    window.addEventListener("resize", () => {
      renderer.setSize(container.clientWidth, container.clientHeight);
      camera.aspect = container.clientWidth / container.clientHeight;
      camera.updateProjectionMatrix();
    });

    // ── Starfield ─────────────────────────────────────────────────────
    const starGeo = new THREE.BufferGeometry();
    const starCount = 6000;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount * 3; i++) starPos[i] = (Math.random() - 0.5) * 600;
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    scene.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.4 })));

    // ── Earth ─────────────────────────────────────────────────────────
    const earthGeo = new THREE.SphereGeometry(EARTH_RADIUS_SCENE, 64, 64);
    const earthMat = new THREE.MeshPhongMaterial({
      color: 0x0d2a4a,
      emissive: 0x001122,
      shininess: 80,
      specular: 0x224466,
    });
    const earth = new THREE.Mesh(earthGeo, earthMat);
    scene.add(earth);

    // Atmosphere
    const atmGeo = new THREE.SphereGeometry(EARTH_RADIUS_SCENE * 1.025, 64, 64);
    scene.add(new THREE.Mesh(atmGeo, new THREE.MeshPhongMaterial({
      color: 0x0066ff, transparent: true, opacity: 0.07,
    })));

    // ── Lighting ──────────────────────────────────────────────────────
    scene.add(new THREE.AmbientLight(0x334455, 1.2));
    const sun = new THREE.DirectionalLight(0xfff5e0, 2.5);
    sun.position.set(10, 5, 8);
    scene.add(sun);
    const fill = new THREE.DirectionalLight(0x112244, 0.4);
    fill.position.set(-8, -3, -6);
    scene.add(fill);

    // ── InstancedMesh ─────────────────────────────────────────────────
    const satGeo = new THREE.SphereGeometry(SATELLITE_SCALE, 5, 5);
    // Parse satellite color from hex string
    const satColorValue = parseInt(satelliteColor.replace('#', ''), 16);
    const satMat = new THREE.MeshBasicMaterial({ color: satColorValue, vertexColors: true });
    const instancedMesh = new THREE.InstancedMesh(satGeo, satMat, MAX_SATELLITES);
    instancedMesh.count = 0;
    instancedMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    
    // Initialize instance colors
    const instanceColors = new Float32Array(MAX_SATELLITES * 3);
    const r = ((satColorValue >> 16) & 255) / 255;
    const g = ((satColorValue >> 8) & 255) / 255;
    const b = (satColorValue & 255) / 255;
    for (let i = 0; i < MAX_SATELLITES; i++) {
      instanceColors[i * 3] = r;
      instanceColors[i * 3 + 1] = g;
      instanceColors[i * 3 + 2] = b;
    }
    instancedMesh.instanceColor = new THREE.InstancedBufferAttribute(instanceColors, 3);
    scene.add(instancedMesh);

    const dummy = new THREE.Object3D();
    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2(-9999, -9999);
    const orbitLineMap = new Map<number, THREE.Line>();

    stateRef.current = {
      renderer, scene, camera, earth, instancedMesh,
      satellites: [], animId: 0,
      isDragging: false, prevMouse: { x: 0, y: 0 },
      spherical, raycaster, mouse, dummy, orbitLineMap,
      selectedIdx: -1,
      simulationMinutes: 0,
      persistentOrbitLines: [],
    };

    const updateCamera = () => {
      const { theta, phi, radius } = spherical;
      camera.position.set(
        radius * Math.sin(phi) * Math.cos(theta),
        radius * Math.cos(phi),
        radius * Math.sin(phi) * Math.sin(theta)
      );
      camera.lookAt(0, 0, 0);
    };
    updateCamera();

    // ── Animation loop (optimized for 500+ satellites) ────────────────
    let frameCount = 0;
    const colorUpdateInterval = 10; // Update colors every N frames for performance
    
    const animate = () => {
      const state = stateRef.current;
      if (!state) return;
      state.animId = requestAnimationFrame(animate);
      frameCount++;

      earth.rotation.y += 0.0008;

      const satCount = state.satellites.length;
      if (satCount > 0) {
        // Calculate simulation time offset
        const timeOffsetMs = state.simulationMinutes * 60 * 1000;
        const simTime = new Date(baseTimeRef.current.getTime() + timeOffsetMs);
        
        // Batch update satellite positions using optimized loop
        const collisionSet = collisionSatelliteIndicesRef.current;
        const shouldUpdateColors = frameCount % colorUpdateInterval === 0;
        
        for (let i = 0; i < satCount; i++) {
          const sat = state.satellites[i];
          const pos = propagateSatellite(sat, simTime);
          
          if (pos) {
            dummy.position.copy(pos);
            dummy.updateMatrix();
            instancedMesh.setMatrixAt(i, dummy.matrix);
          }
          
          // Update instance colors less frequently for performance
          if (shouldUpdateColors && instancedMesh.instanceColor) {
            const isCollision = collisionSet.has(i);
            if (isCollision) {
              instancedMesh.instanceColor.setXYZ(i, 1, 0.3, 0.3); // Red for high risk
            } else {
              instancedMesh.instanceColor.setXYZ(i, 0, 1, 0.8); // Cyan for normal
            }
          }
        }
        
        instancedMesh.instanceMatrix.needsUpdate = true;
        if (shouldUpdateColors && instancedMesh.instanceColor) {
          instancedMesh.instanceColor.needsUpdate = true;
        }

        // Hover detection (throttled for performance)
        if (frameCount % 3 === 0) {
          raycaster.setFromCamera(mouse, camera);
          const hits = raycaster.intersectObject(instancedMesh);
          if (hits.length > 0 && hits[0].instanceId !== undefined) {
            const idx = hits[0].instanceId;
            const sat = state.satellites[idx];
            const sp = hits[0].point.clone().project(camera);
            const isHighRisk = collisionSet.has(idx);
            hoverInfoRef.current = {
              name: sat.name,
              noradId: sat.noradId,
              x: ((sp.x + 1) / 2) * container.clientWidth,
              y: ((-sp.y + 1) / 2) * container.clientHeight,
              isHighRisk,
              altitude: sat.altitude,
            };
            container.style.cursor = 'pointer';
            if (state.selectedIdx !== idx) {
              if (state.selectedIdx >= 0 && orbitLineMap.has(state.selectedIdx)) {
                const old = orbitLineMap.get(state.selectedIdx)!;
                scene.remove(old);
                old.geometry.dispose();
                (old.material as THREE.Material).dispose();
                orbitLineMap.delete(state.selectedIdx);
              }
              const orbitColor = isHighRisk ? 0xff4444 : 0x00ffcc;
              orbitLineMap.set(idx, buildOrbitLine(sat, scene, timeOffsetMs, orbitColor, 0.6));
              state.selectedIdx = idx;
            }
          } else {
            hoverInfoRef.current = null;
            container.style.cursor = 'grab';
            if (state.selectedIdx >= 0 && orbitLineMap.has(state.selectedIdx)) {
              const old = orbitLineMap.get(state.selectedIdx)!;
              scene.remove(old);
              old.geometry.dispose();
              (old.material as THREE.Material).dispose();
              orbitLineMap.delete(state.selectedIdx);
              state.selectedIdx = -1;
            }
          }
        }
      }

      // Sync tooltip
      const tooltip = tooltipRef.current;
      if (tooltip) {
        const info = hoverInfoRef.current;
        if (info) {
          tooltip.style.display = 'block';
          tooltip.style.left = `${info.x + 14}px`;
          tooltip.style.top = `${info.y - 14}px`;
          const riskBadge = info.isHighRisk ? '<span style="color:#ff4444;font-weight:bold">[HIGH RISK]</span><br/>' : '';
          tooltip.innerHTML = `${riskBadge}<strong>${info.name}</strong><br/>NORAD: ${info.noradId}<br/>Alt: ${Math.round(info.altitude)}km`;
        } else {
          tooltip.style.display = 'none';
        }
      }

      renderer.render(scene, camera);
    };
    animate();

    // ── Fetch satellite data ───────────────────────────────────────────
    setStatus('Fetching satellite data…');
    baseTimeRef.current = new Date();
    
    // Helper to generate synthetic satellites as fallback
    const generateSyntheticSatellites = (count: number): SatelliteRecord[] => {
      const records: SatelliteRecord[] = [];
      const constellations = ['STARLINK', 'ONEWEB', 'IRIDIUM', 'GPS', 'GLONASS', 'COSMOS', 'DEBRIS'];
      
      for (let i = 0; i < count; i++) {
        const constellation = constellations[Math.floor(Math.random() * constellations.length)];
        const altitude = 400 + Math.random() * 35000; // LEO to GEO
        const inclination = Math.random() * 98;
        const meanMotion = altitude < 2000 ? 14 + Math.random() * 2 : 1 + Math.random() * 5;
        
        records.push({
          name: `${constellation}-${1000 + i}`,
          noradId: String(40000 + i),
          altitude,
          velocity: Math.sqrt(398600 / (EARTH_RADIUS_KM + altitude)),
          inclination,
          meanMotion,
          phaseOffset: Math.random() * 2 * Math.PI,
          satrec: null,
        });
      }
      return records;
    };

    // Fetch from our backend API (which fetches from CelesTrak)
    fetch(SATELLITES_API_URL)
      .then(async (r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then((response: { satellites: Array<{ satelliteId: string; satelliteName?: string; name?: string; altitude: number; velocity: number; inclination: number; tle1?: string; tle2?: string }>; source: string; count: number }) => {
        const { satellites: apiSatellites, source } = response;
        
        if (!Array.isArray(apiSatellites) || apiSatellites.length === 0) {
          throw new Error('Empty or invalid data');
        }
        
        const records: SatelliteRecord[] = [];
        const limit = Math.min(apiSatellites.length, MAX_SATELLITES);
        let validCount = 0;
        
        for (let i = 0; i < limit; i++) {
          const item = apiSatellites[i];
          // Handle both 'satelliteName' (CelesTrak) and 'name' (mock) formats
          const satName = item.satelliteName || item.name;
          if (!item || !satName) continue;
          
          // Parse TLE data with satellite.js if available
          let satrec: satellite.SatRec | null = null;
          let altitude = item.altitude || (400 + Math.random() * 1500);
          
          if (item.tle1 && item.tle2) {
            try {
              satrec = satellite.twoline2satrec(item.tle1, item.tle2);
              if (satrec && satrec.error === 0) {
                // Calculate altitude from mean motion using Kepler's third law
                const n = satrec.no * 60;
                const mu = 398600.4418;
                const semiMajorAxis = Math.pow(mu / (n * n), 1/3) * Math.pow(60 * 24 / (2 * Math.PI), 2/3);
                altitude = Math.max(semiMajorAxis - EARTH_RADIUS_KM, 160);
                validCount++;
              } else {
                satrec = null;
              }
            } catch {
              satrec = null;
            }
          }
          
          const inclination = item.inclination ?? (Math.random() * 90);
          const meanMotion = 14 + Math.random() * 2; // Default for LEO
          const phaseOffset = Math.random() * 2 * Math.PI;
          
          records.push({
            name: satName.trim(),
            noradId: item.satelliteId,
            altitude,
            velocity: item.velocity || 7.5,
            inclination,
            meanMotion,
            phaseOffset,
            satrec,
            tle1: item.tle1,
            tle2: item.tle2,
          });
        }
        
        if (records.length === 0) {
          throw new Error('No valid satellites parsed');
        }
        
        if (stateRef.current) {
          stateRef.current.satellites = records;
          instancedMesh.count = records.length;
        }
        setSatelliteCount(records.length);
        setTleCount(validCount);
        const sourceLabel = source === 'celestrak' ? 'CelesTrak' : 'mock';
        setStatus(`Loaded ${records.length} satellites from ${sourceLabel} (${validCount} with TLE)`, false);
        setTimeout(() => setStatus('', true), 3000);
      })
      .catch((err) => {
        console.warn('Satellite API fetch failed, using synthetic data:', err.message);
        
        // Fallback to synthetic satellites for visualization
        const syntheticRecords = generateSyntheticSatellites(500);
        if (stateRef.current) {
          stateRef.current.satellites = syntheticRecords;
          instancedMesh.count = syntheticRecords.length;
        }
        setSatelliteCount(syntheticRecords.length);
        setTleCount(0);
        setStatus(`Using ${syntheticRecords.length} simulated satellites`, false);
        setTimeout(() => setStatus('', true), 3000);
      });

    // ── Input handlers ─────────────────────────────────────────────────
    let pinchStart = 0;

    const onMouseMove = (e: MouseEvent) => {
      const state = stateRef.current;
      if (!state) return;
      const rect = container.getBoundingClientRect();
      mouse.set(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );
      if (!state.isDragging) return;
      const dx = e.clientX - state.prevMouse.x;
      const dy = e.clientY - state.prevMouse.y;
      spherical.theta -= dx * 0.005;
      spherical.phi = Math.max(0.1, Math.min(Math.PI - 0.1, spherical.phi + dy * 0.005));
      state.prevMouse = { x: e.clientX, y: e.clientY };
      updateCamera();
    };
    const onMouseDown = (e: MouseEvent) => {
      const state = stateRef.current;
      if (!state) return;
      state.isDragging = true;
      state.prevMouse = { x: e.clientX, y: e.clientY };
      container.style.cursor = 'grabbing';
    };
    const onMouseUp = () => {
      const state = stateRef.current;
      if (state) { state.isDragging = false; container.style.cursor = 'grab'; }
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      spherical.radius = Math.max(2.3, Math.min(20, spherical.radius + e.deltaY * 0.01));
      updateCamera();
    };
    const onTouchStart = (e: TouchEvent) => {
      const state = stateRef.current;
      if (!state) return;
      if (e.touches.length === 1) {
        state.isDragging = true;
        state.prevMouse = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      } else if (e.touches.length === 2) {
        pinchStart = Math.hypot(
          e.touches[0].clientX - e.touches[1].clientX,
          e.touches[0].clientY - e.touches[1].clientY
        );
      }
    };
    const onTouchMove = (e: TouchEvent) => {
      const state = stateRef.current;
      if (!state) return;
      if (e.touches.length === 1 && state.isDragging) {
        const dx = e.touches[0].clientX - state.prevMouse.x;
        const dy = e.touches[0].clientY - state.prevMouse.y;
        spherical.theta -= dx * 0.005;
        spherical.phi = Math.max(0.1, Math.min(Math.PI - 0.1, spherical.phi + dy * 0.005));
        state.prevMouse = { x: e.touches[0].clientX, y: e.touches[0].clientY };
        updateCamera();
      } else if (e.touches.length === 2) {
        const dist = Math.hypot(
          e.touches[0].clientX - e.touches[1].clientX,
          e.touches[0].clientY - e.touches[1].clientY
        );
        spherical.radius = Math.max(2.3, Math.min(20, spherical.radius - (dist - pinchStart) * 0.01));
        pinchStart = dist;
        updateCamera();
      }
    };
    const onTouchEnd = () => {
      const state = stateRef.current;
      if (state) state.isDragging = false;
    };
    const onResize = () => {
      camera.aspect = container.clientWidth / container.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
    };

    container.addEventListener('mousemove', onMouseMove);
    container.addEventListener('mousedown', onMouseDown);
    container.addEventListener('mouseup', onMouseUp);
    container.addEventListener('mouseleave', onMouseUp);
    container.addEventListener('wheel', onWheel, { passive: false });
    container.addEventListener('touchstart', onTouchStart, { passive: true });
    container.addEventListener('touchmove', onTouchMove, { passive: true });
    container.addEventListener('touchend', onTouchEnd);
    window.addEventListener('resize', onResize);

    // ── Cleanup ───────────────────────────────────────────────────────
    return () => {
      const state = stateRef.current;
      if (state) {
        cancelAnimationFrame(state.animId);
        state.orbitLineMap.forEach((l) => {
          l.geometry.dispose();
          (l.material as THREE.Material).dispose();
        });
        // Clean up persistent orbit lines
        state.persistentOrbitLines.forEach((l) => {
          l.geometry.dispose();
          (l.material as THREE.Material).dispose();
        });
        satGeo.dispose();
        satMat.dispose();
        earthGeo.dispose();
        earthMat.dispose();
        starGeo.dispose();
        atmGeo.dispose();
        renderer.dispose();
        stateRef.current = null;
      }
      if (container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
      container.removeEventListener('mousemove', onMouseMove);
      container.removeEventListener('mousedown', onMouseDown);
      container.removeEventListener('mouseup', onMouseUp);
      container.removeEventListener('mouseleave', onMouseUp);
      container.removeEventListener('wheel', onWheel);
      container.removeEventListener('touchstart', onTouchStart);
      container.removeEventListener('touchmove', onTouchMove);
      container.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('resize', onResize);
    };
  }, [buildOrbitLine, setStatus]);

  // Update simulation time in the animation loop
  useEffect(() => {
    if (stateRef.current) {
      stateRef.current.simulationMinutes = simulationMinutes;
    }
  }, [simulationMinutes]);

  // Update persistent orbit lines when showAllOrbits changes or collision satellites change
  useEffect(() => {
    const state = stateRef.current;
    if (!state || state.satellites.length === 0) return;

    // Clear existing persistent orbit lines
    state.persistentOrbitLines.forEach((line) => {
      state.scene.remove(line);
      line.geometry.dispose();
      (line.material as THREE.Material).dispose();
    });
    state.persistentOrbitLines = [];
    orbitLinesRef.current = [];

    if (showAllOrbits) {
      const timeOffsetMs = simulationMinutes * 60 * 1000;
      const lines = buildPersistentOrbits(
        state.satellites,
        state.scene,
        orbitDensity,
        timeOffsetMs,
        collisionSatelliteIndicesRef.current
      );
      state.persistentOrbitLines = lines;
      orbitLinesRef.current = lines;
    }
  }, [showAllOrbits, orbitDensity, buildPersistentOrbits, simulationMinutes]);

  // Detect collisions when simulation time changes significantly
  useEffect(() => {
    const state = stateRef.current;
    if (!state || state.satellites.length === 0) return;

    // Detect collisions at the current simulation time
    const collisions = detectCollisions(
      state.satellites,
      baseTimeRef.current,
      simulationMinutes,
      100 // 100km threshold for better visualization
    );
    setCollisionPoints(collisions);

    // Track collision satellite indices for highlighting
    const newCollisionIndices = new Set<number>();
    collisions.forEach((collision) => {
      // Find indices of satellites involved in collisions
      state.satellites.forEach((sat, idx) => {
        if (sat.name === collision.satellite1 || sat.name === collision.satellite2) {
          newCollisionIndices.add(idx);
        }
      });
    });
    collisionSatelliteIndicesRef.current = newCollisionIndices;
    setHighRiskCount(newCollisionIndices.size);

    // Update collision meshes in the scene
    const scene = state.scene;
    
    // Remove old collision markers
    collisionMeshesRef.current.forEach((mesh) => {
      scene.remove(mesh);
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    });
    collisionMeshesRef.current = [];

    // Add new collision markers
    collisions.forEach((collision) => {
      const geometry = new THREE.SphereGeometry(0.04, 16, 16);
      const material = new THREE.MeshBasicMaterial({
        color: collision.distance < 50 ? 0xff0000 : 0xffaa00,
        transparent: true,
        opacity: 0.8,
      });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.copy(collision.position);
      scene.add(mesh);
      collisionMeshesRef.current.push(mesh);

      // Add pulsing ring around collision point
      const ringGeometry = new THREE.RingGeometry(0.05, 0.08, 32);
      const ringMaterial = new THREE.MeshBasicMaterial({
        color: collision.distance < 50 ? 0xff0000 : 0xffaa00,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.5,
      });
      const ring = new THREE.Mesh(ringGeometry, ringMaterial);
      ring.position.copy(collision.position);
      ring.lookAt(0, 0, 0);
      scene.add(ring);
      collisionMeshesRef.current.push(ring);
    });
  }, [simulationMinutes]);

  // Auto-play simulation
  useEffect(() => {
    if (!isPlaying) return;
    
    const interval = setInterval(() => {
      setSimulationMinutes((prev) => {
        const next = prev + 5; // Advance 5 minutes per tick
        if (next >= 1440) { // 24 hours
          setIsPlaying(false);
          return 1440;
        }
        return next;
      });
    }, 100); // Update every 100ms

    return () => clearInterval(interval);
  }, [isPlaying]);

  return (
    <div style={{ position: 'relative', width: '100%', height: '600px', background: '#000' }}>
      <div ref={containerRef} style={{ width: '100%', height: '100%', minHeight: '600px', cursor: 'grab' }} />

      {/* Status overlay */}
      <div
        ref={statusRef}
        style={{
          position: 'absolute',
          top: '50%',
          left: '50%',
          transform: 'translate(-50%, -50%)',
          color: '#7fffd4',
          fontFamily: 'monospace',
          fontSize: '14px',
          pointerEvents: 'none',
          background: 'rgba(0,0,0,0.65)',
          padding: '8px 18px',
          borderRadius: '6px',
          whiteSpace: 'nowrap',
        }}
      >
        Initializing…
      </div>

      {/* Hover tooltip */}
      <div
        ref={tooltipRef}
        style={{
          display: 'none',
          position: 'absolute',
          pointerEvents: 'none',
          background: 'rgba(0,20,40,0.92)',
          border: '1px solid #00ffcc',
          color: '#00ffcc',
          fontFamily: 'monospace',
          fontSize: '12px',
          lineHeight: '1.6',
          padding: '6px 10px',
          borderRadius: '4px',
          whiteSpace: 'nowrap',
          zIndex: 10,
        }}
      />

      {/* HUD */}
      <div
        style={{
          position: 'absolute',
          bottom: 16,
          left: 16,
          color: 'rgba(0,255,200,0.5)',
          fontFamily: 'monospace',
          fontSize: '11px',
          lineHeight: '1.8',
          pointerEvents: 'none',
          userSelect: 'none',
        }}
      >
        <div style={{ marginBottom: '4px', color: 'rgba(0,255,200,0.7)' }}>
          SATELLITES: {satelliteCount.toLocaleString()} ({tleCount.toLocaleString()} TLE) | HIGH RISK: {highRiskCount}
        </div>
        ORBITALGUARD AI · drag to rotate · scroll to zoom · hover satellite for info
      </div>

      {/* Orbit Visualization Controls */}
      <div
        style={{
          position: 'absolute',
          top: 16,
          right: 16,
          background: 'rgba(0,20,40,0.92)',
          border: '1px solid rgba(0,255,200,0.3)',
          borderRadius: '8px',
          padding: '12px 16px',
          fontFamily: 'monospace',
          color: '#00ffcc',
          minWidth: '200px',
        }}
      >
        <div style={{ fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.5px', opacity: 0.7, marginBottom: '10px' }}>
          Orbit Visualization
        </div>
        
        <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', marginBottom: '10px' }}>
          <input
            type="checkbox"
            checked={showAllOrbits}
            onChange={(e) => setShowAllOrbits(e.target.checked)}
            style={{ accentColor: '#00ffcc' }}
          />
          <span style={{ fontSize: '12px' }}>Show Orbit Paths</span>
        </label>
        
        {showAllOrbits && (
          <div style={{ marginTop: '8px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
              <span style={{ fontSize: '10px', opacity: 0.6 }}>Orbit Density</span>
              <span style={{ fontSize: '10px', opacity: 0.8 }}>{orbitDensity}</span>
            </div>
            <input
              type="range"
              min="10"
              max="200"
              step="10"
              value={orbitDensity}
              onChange={(e) => setOrbitDensity(Number(e.target.value))}
              style={{
                width: '100%',
                height: '4px',
                appearance: 'none',
                background: 'rgba(0,255,200,0.2)',
                borderRadius: '2px',
                cursor: 'pointer',
                accentColor: '#00ffcc',
              }}
            />
          </div>
        )}
        
        {/* Legend */}
        <div style={{ marginTop: '12px', borderTop: '1px solid rgba(0,255,200,0.2)', paddingTop: '10px' }}>
          <div style={{ fontSize: '10px', opacity: 0.6, marginBottom: '6px' }}>LEGEND</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
            <div style={{ width: '20px', height: '2px', background: '#00ffcc', opacity: 0.5 }} />
            <span style={{ fontSize: '10px' }}>Normal Orbit</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
            <div style={{ width: '20px', height: '2px', background: '#ff4444' }} />
            <span style={{ fontSize: '10px', color: '#ff6666' }}>Collision Risk</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#ffaa00', boxShadow: '0 0 4px #ffaa00' }} />
            <span style={{ fontSize: '10px', color: '#ffaa00' }}>Close Approach</span>
          </div>
        </div>
      </div>

      {/* Time Simulation Controls */}
      <div
        style={{
          position: 'absolute',
          bottom: 16,
          right: 16,
          left: 200,
          background: 'rgba(0,20,40,0.92)',
          border: '1px solid rgba(0,255,200,0.3)',
          borderRadius: '8px',
          padding: '12px 16px',
          fontFamily: 'monospace',
          color: '#00ffcc',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px', marginBottom: '8px' }}>
          <span style={{ fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.5px', opacity: 0.7 }}>
            Time Simulation
          </span>
          <span style={{ fontSize: '13px', fontWeight: 'bold' }}>
            T+{Math.floor(simulationMinutes / 60).toString().padStart(2, '0')}:{(simulationMinutes % 60).toString().padStart(2, '0')}
          </span>
          <span style={{ fontSize: '11px', opacity: 0.6 }}>
            ({simulationMinutes === 0 ? 'NOW' : `+${(simulationMinutes / 60).toFixed(1)}h`})
          </span>
          <div style={{ marginLeft: 'auto', display: 'flex', gap: '8px' }}>
            <button
              onClick={() => setSimulationMinutes(0)}
              style={{
                background: 'rgba(0,255,200,0.1)',
                border: '1px solid rgba(0,255,200,0.3)',
                borderRadius: '4px',
                color: '#00ffcc',
                padding: '4px 8px',
                fontSize: '10px',
                cursor: 'pointer',
                fontFamily: 'monospace',
              }}
            >
              RESET
            </button>
            <button
              onClick={() => setIsPlaying(!isPlaying)}
              style={{
                background: isPlaying ? 'rgba(255,100,100,0.2)' : 'rgba(0,255,200,0.2)',
                border: `1px solid ${isPlaying ? 'rgba(255,100,100,0.5)' : 'rgba(0,255,200,0.5)'}`,
                borderRadius: '4px',
                color: isPlaying ? '#ff6666' : '#00ffcc',
                padding: '4px 8px',
                fontSize: '10px',
                cursor: 'pointer',
                fontFamily: 'monospace',
              }}
            >
              {isPlaying ? 'PAUSE' : 'PLAY'}
            </button>
          </div>
        </div>
        
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <span style={{ fontSize: '10px', opacity: 0.5 }}>0m</span>
          <input
            type="range"
            min="0"
            max="1440"
            step="5"
            value={simulationMinutes}
            onChange={(e) => setSimulationMinutes(Number(e.target.value))}
            style={{
              flex: 1,
              height: '4px',
              appearance: 'none',
              background: 'rgba(0,255,200,0.2)',
              borderRadius: '2px',
              cursor: 'pointer',
              accentColor: '#00ffcc',
            }}
          />
          <span style={{ fontSize: '10px', opacity: 0.5 }}>24h</span>
        </div>

        {/* Collision Warnings */}
        {collisionPoints.length > 0 && (
          <div style={{ marginTop: '10px', borderTop: '1px solid rgba(0,255,200,0.2)', paddingTop: '10px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
              <span
                style={{
                  width: '8px',
                  height: '8px',
                  borderRadius: '50%',
                  background: collisionPoints.some(c => c.distance < 50) ? '#ff0000' : '#ffaa00',
                  boxShadow: `0 0 8px ${collisionPoints.some(c => c.distance < 50) ? '#ff0000' : '#ffaa00'}`,
                  animation: 'pulse 1s infinite',
                }}
              />
              <span style={{ fontSize: '11px', color: collisionPoints.some(c => c.distance < 50) ? '#ff6666' : '#ffaa00' }}>
                {collisionPoints.length} POTENTIAL COLLISION{collisionPoints.length !== 1 ? 'S' : ''} DETECTED
              </span>
            </div>
            <div style={{ maxHeight: '60px', overflowY: 'auto', fontSize: '10px', opacity: 0.8 }}>
              {collisionPoints.slice(0, 3).map((cp, i) => (
                <div key={i} style={{ marginBottom: '2px' }}>
                  {cp.satellite1.substring(0, 15)} / {cp.satellite2.substring(0, 15)} — {cp.distance.toFixed(1)}km
                </div>
              ))}
              {collisionPoints.length > 3 && (
                <div style={{ opacity: 0.5 }}>...and {collisionPoints.length - 3} more</div>
              )}
            </div>
          </div>
        )}
      </div>

      <style>{`
        @keyframes pulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.5; }
        }
      `}</style>
    </div>
  );
}

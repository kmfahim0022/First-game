import * as THREE from 'three';
import { DISCOVERABLE_LOCATIONS, DiscoverableLocationSpec } from '../world/CityBlueprint';

export interface CityEventInfo {
  id: string;
  label: string;
  accentHex: number;
  neonBoost: number;
  droneSpeedBoost: number;
  waterShiftHex: number;
}

const CITY_EVENTS: CityEventInfo[] = [
  {
    id: 'neon_grid_surge',
    label: 'NEXORA Power Surge — Citywide Neon Overdrive',
    accentHex: 0x06b6d4,
    neonBoost: 1.55,
    droneSpeedBoost: 1.15,
    waterShiftHex: 0x0ea5e9,
  },
  {
    id: 'skyway_drone_convoy',
    label: 'Skyway Autonomous Drone Convoy Active',
    accentHex: 0xf59e0b,
    neonBoost: 1.2,
    droneSpeedBoost: 1.9,
    waterShiftHex: 0x1f8a9c,
  },
  {
    id: 'harbor_aurora_show',
    label: 'BioDome Waterfront Hologram Resonance',
    accentHex: 0xa855f7,
    neonBoost: 1.38,
    droneSpeedBoost: 1.35,
    waterShiftHex: 0x7c3aed,
  },
];

export class CityDiscoverySystem {
  public discoveredIds = new Set<string>();
  public activeEvent: CityEventInfo | null = null;
  private eventCycleTimer = 28; // First dynamic event fires ~28s into exploration
  private eventActiveTimer = 0;
  private eventIndex = 0;

  private markerGroup: THREE.Group;
  private markers: Map<string, { group: THREE.Group; mat: THREE.MeshStandardMaterial }> = new Map();

  constructor(scene: THREE.Scene) {
    this.markerGroup = new THREE.Group();
    this.markerGroup.name = 'NexoraDiscoveryBeacons';
    scene.add(this.markerGroup);

    const ringGeom = new THREE.TorusGeometry(1.15, 0.08, 8, 24);
    ringGeom.rotateX(Math.PI / 2);
    const spireGeom = new THREE.OctahedronGeometry(0.45, 0);

    for (const loc of DISCOVERABLE_LOCATIONS) {
      const mat = new THREE.MeshStandardMaterial({
        color: 0x22d3ee,
        emissive: 0x06b6d4,
        emissiveIntensity: 1.1,
        metalness: 0.7,
        roughness: 0.2,
      });
      const g = new THREE.Group();
      g.position.set(loc.x, loc.y + 1.4, loc.z);

      const diamond = new THREE.Mesh(spireGeom, mat);
      diamond.position.y = 0.7;
      g.add(diamond);

      const halo = new THREE.Mesh(ringGeom, mat);
      halo.position.y = -0.9;
      g.add(halo);

      this.markerGroup.add(g);
      this.markers.set(loc.id, { group: g, mat });
    }
  }

  public loadDiscovered(ids?: string[]): void {
    this.discoveredIds.clear();
    if (ids) {
      for (const id of ids) {
        this.discoveredIds.add(id);
      }
    }
    this.syncMarkerVisuals();
  }

  private syncMarkerVisuals(): void {
    for (const [id, entry] of this.markers) {
      const found = this.discoveredIds.has(id);
      entry.mat.color.setHex(found ? 0x10b981 : 0x22d3ee);
      entry.mat.emissive.setHex(found ? 0x059669 : 0x06b6d4);
      entry.mat.emissiveIntensity = found ? 0.35 : 1.1;
      entry.group.scale.setScalar(found ? 0.65 : 1.0);
    }
  }

  public update(
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    onDiscover: (loc: DiscoverableLocationSpec) => void,
    onEventChange: (evt: CityEventInfo | null) => void
  ): void {
    // 1. Check location discoveries (using 3D distance for elevated/rooftop/underground accuracy)
    for (const loc of DISCOVERABLE_LOCATIONS) {
      const entry = this.markers.get(loc.id);
      if (entry) {
        entry.group.rotation.y = elapsed * (this.discoveredIds.has(loc.id) ? 0.6 : 1.8);
        entry.group.position.y = loc.y + 1.4 + Math.sin(elapsed * 2.4 + loc.x * 0.1) * 0.2;
      }

      if (this.discoveredIds.has(loc.id)) continue;

      const dx = playerPos.x - loc.x;
      const dy = Math.abs(playerPos.y - loc.y);
      const dz = playerPos.z - loc.z;
      const horizDist = Math.hypot(dx, dz);

      if (horizDist <= loc.radius && dy <= 14) {
        this.discoveredIds.add(loc.id);
        this.syncMarkerVisuals();
        onDiscover(loc);
      }
    }

    // 2. Dynamic Environmental City Events
    if (this.activeEvent) {
      this.eventActiveTimer -= dt;
      if (this.eventActiveTimer <= 0) {
        this.activeEvent = null;
        this.eventCycleTimer = 42;
        onEventChange(null);
      }
    } else {
      this.eventCycleTimer -= dt;
      if (this.eventCycleTimer <= 0) {
        const nextEvt = CITY_EVENTS[this.eventIndex % CITY_EVENTS.length];
        this.eventIndex++;
        this.activeEvent = nextEvt;
        this.eventActiveTimer = 22;
        onEventChange(nextEvt);
      }
    }
  }
}

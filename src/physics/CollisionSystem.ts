import * as THREE from 'three';
import { PhysicsWorld } from './PhysicsWorld';
import { TerrainSampler } from '../core/types';

export interface TriggerZone {
  id: string;
  position: THREE.Vector3;
  radius: number;
  onEnter?: () => void;
  wasInside: boolean;
}

const _dir = new THREE.Vector3();
const _origin = new THREE.Vector3();

export class CollisionSystem {
  private physics: PhysicsWorld;
  private terrain: TerrainSampler;
  private triggerZones: TriggerZone[] = [];

  constructor(physics: PhysicsWorld, terrain: TerrainSampler) {
    this.physics = physics;
    this.terrain = terrain;
  }

  public registerTriggerZone(zone: Omit<TriggerZone, 'wasInside'>): void {
    this.triggerZones.push({ ...zone, wasInside: false });
  }

  public clearTriggerZones(): void {
    this.triggerZones = [];
  }

  public updateTriggers(playerPos: THREE.Vector3): void {
    for (const zone of this.triggerZones) {
      const dist = playerPos.distanceTo(zone.position);
      const inside = dist <= zone.radius;
      if (inside && !zone.wasInside) {
        zone.onEnter?.();
      }
      zone.wasInside = inside;
    }
  }

  /**
   * Computes safe camera distance preventing clipping into terrain or buildings.
   */
  public resolveCameraObstruction(
    target: THREE.Vector3,
    desiredPos: THREE.Vector3,
    excludeColliderHandle?: number
  ): THREE.Vector3 {
    _dir.subVectors(desiredPos, target);
    const desiredDist = _dir.length();
    if (desiredDist < 0.05) return desiredPos.clone();
    _dir.divideScalar(desiredDist);

    _origin.copy(target);
    const hit = this.physics.castRay(_origin, _dir, desiredDist, excludeColliderHandle);
    let safeDist = desiredDist;
    if (hit && hit.distance < desiredDist) {
      safeDist = Math.max(0.65, hit.distance - 0.35);
    }

    const out = _origin.clone().addScaledVector(_dir, safeDist);
    const groundY = this.terrain.getHeightAt(out.x, out.z) + 0.45;
    if (out.y < groundY) {
      out.y = groundY;
    }
    return out;
  }
}

import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import {
  GravityPreset,
  ParallaxTargetInfo,
  RealityMechanic,
  RealityPlane,
} from '../core/types';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import { createBeveledBox } from '../modeling/GeometryBuilder';

export interface SpatialFoldNode {
  id: string;
  label: string;
  anchorPos: THREE.Vector3;
  folded: boolean;
  progress: number; // 0 = unfolded, 1 = folded
  segments: Array<{
    mesh: THREE.Mesh;
    body: RAPIER.RigidBody;
    unfoldedPos: THREE.Vector3;
    unfoldedRot: THREE.Euler;
    foldedPos: THREE.Vector3;
    foldedRot: THREE.Euler;
  }>;
  beacon: THREE.Mesh;
}

export interface DualRealityNode {
  id: string;
  label: string;
  anchorPos: THREE.Vector3;
  requiredPlane: RealityPlane;
  transferredToA: boolean;
  meshes: THREE.Mesh[];
  ghostMeshes: THREE.Mesh[];
  colliders: RAPIER.Collider[];
}

export interface CompressionNode {
  id: string;
  label: string;
  anchorPos: THREE.Vector3;
  expanded: boolean;
  progress: number; // 0 = miniature, 1 = monumental
  minScale: THREE.Vector3;
  maxScale: THREE.Vector3;
  baseCenter: THREE.Vector3;
  mesh: THREE.Group;
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
  halfExtents: THREE.Vector3;
}

export interface CausalityNode {
  id: string;
  label: string;
  anchorPos: THREE.Vector3;
  rewound: boolean;
  progress: number; // 0 = broken/down state, 1 = restored/rewound state
  brokenPos: THREE.Vector3;
  brokenRot: THREE.Euler;
  restoredPos: THREE.Vector3;
  restoredRot: THREE.Euler;
  mesh: THREE.Group;
  body: RAPIER.RigidBody;
  trailParticles: THREE.Line;
}

const _qA = new THREE.Quaternion();
const _qB = new THREE.Quaternion();
const _qOut = new THREE.Quaternion();
const _vPos = new THREE.Vector3();
const _vUp = new THREE.Vector3();
const _camDir = new THREE.Vector3();
const _camOrigin = new THREE.Vector3();

const GRAVITY_VECTORS: Record<GravityPreset, THREE.Vector3> = {
  down: new THREE.Vector3(0, -1, 0),
  north: new THREE.Vector3(0, 0, -1),
  south: new THREE.Vector3(0, 0, 1),
  east: new THREE.Vector3(1, 0, 0),
  west: new THREE.Vector3(-1, 0, 0),
  up: new THREE.Vector3(0, 1, 0),
};

export class RealityEngine {
  public activeMechanic: RealityMechanic = 'spatial_fold';
  public realityPlane: RealityPlane = 'A';
  public gravityPreset: GravityPreset = 'down';
  public gravityDir = new THREE.Vector3(0, -1, 0);
  public upDir = new THREE.Vector3(0, 1, 0);

  public distortionAmount = 0;
  public spatialFoldCount = 0;
  public compressionCount = 0;
  public causalityRewinds = 0;
  public currentTarget: ParallaxTargetInfo | null = null;

  public spatialFolds: SpatialFoldNode[] = [];
  public dualObjects: DualRealityNode[] = [];
  public compressionNodes: CompressionNode[] = [];
  public causalityNodes: CausalityNode[] = [];

  private realityWaveMesh: THREE.Mesh;
  private realityWaveMat: THREE.MeshBasicMaterial;
  private waveAge = 99;
  private gravityChevronGroup: THREE.Group;
  private gravityWallColliders: number[] = [];
  private physics: PhysicsWorld;
  private scene: THREE.Scene;

  constructor(scene: THREE.Scene, physics: PhysicsWorld) {
    this.scene = scene;
    this.physics = physics;

    // Expanding Spatial Ripple Sphere for Reality Transitions
    this.realityWaveMat = new THREE.MeshBasicMaterial({
      color: 0x06b6d4,
      transparent: true,
      opacity: 0,
      wireframe: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.realityWaveMesh = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 2), this.realityWaveMat);
    this.realityWaveMesh.visible = false;
    scene.add(this.realityWaveMesh);

    // Floating Gravity Orientation Arrow Indicator
    this.gravityChevronGroup = new THREE.Group();
    const arrowMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.72,
      wireframe: true,
    });
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.7, 6), arrowMat);
    cone.rotation.x = Math.PI;
    this.gravityChevronGroup.add(cone);
    this.gravityChevronGroup.visible = false;
    scene.add(this.gravityChevronGroup);
  }

  public registerGravitySurfaceCollider(handle: number): void {
    this.gravityWallColliders.push(handle);
  }

  public addSpatialFold(node: SpatialFoldNode): void {
    this.spatialFolds.push(node);
  }

  public addDualObject(node: DualRealityNode): void {
    this.dualObjects.push(node);
    this.applyDualState(node);
  }

  public addCompressionNode(node: CompressionNode): void {
    this.compressionNodes.push(node);
  }

  public addCausalityNode(node: CausalityNode): void {
    this.causalityNodes.push(node);
  }

  public setMechanic(m: RealityMechanic): void {
    this.activeMechanic = m;
  }

  public cycleMechanic(): RealityMechanic {
    const order: RealityMechanic[] = [
      'spatial_fold',
      'gravity',
      'duplication',
      'compression',
      'causality',
    ];
    const idx = order.indexOf(this.activeMechanic);
    this.activeMechanic = order[(idx + 1) % order.length];
    return this.activeMechanic;
  }

  public setGravityPreset(preset: GravityPreset, triggerFx = true, origin?: THREE.Vector3): void {
    this.gravityPreset = preset;
    this.gravityDir.copy(GRAVITY_VECTORS[preset]).normalize();
    this.upDir.copy(this.gravityDir).negate();
    this.physics.setGravity(this.gravityDir.x * 18.5, this.gravityDir.y * 18.5, this.gravityDir.z * 18.5);
    if (triggerFx) {
      this.triggerWave(origin ?? new THREE.Vector3(0, 4, 0), 0xf59e0b);
    }
  }

  public setCustomGravityDir(dir: THREE.Vector3, origin?: THREE.Vector3): void {
    // Snap to closest clean cardinal axis for crisp architectural wall/ceiling walking
    const ax = Math.abs(dir.x);
    const ay = Math.abs(dir.y);
    const az = Math.abs(dir.z);
    let preset: GravityPreset = 'down';
    if (ay >= ax && ay >= az) {
      preset = dir.y > 0 ? 'up' : 'down';
    } else if (ax >= az) {
      preset = dir.x > 0 ? 'east' : 'west';
    } else {
      preset = dir.z > 0 ? 'south' : 'north';
    }
    this.setGravityPreset(preset, true, origin);
  }

  public setRealityPlane(plane: RealityPlane, origin?: THREE.Vector3): void {
    if (this.realityPlane === plane) return;
    this.realityPlane = plane;
    for (const d of this.dualObjects) {
      this.applyDualState(d);
    }
    this.triggerWave(origin ?? new THREE.Vector3(0, 4, 0), plane === 'B' ? 0xa855f7 : 0x06b6d4);
  }

  private applyDualState(node: DualRealityNode): void {
    const active = node.transferredToA || this.realityPlane === node.requiredPlane;
    for (const m of node.meshes) m.visible = active;
    for (const gm of node.ghostMeshes) gm.visible = !active;
    for (const col of node.colliders) {
      col.setSensor(!active);
    }
  }

  public triggerWave(origin: THREE.Vector3, colorHex: number): void {
    this.distortionAmount = 1.0;
    this.waveAge = 0;
    this.realityWaveMesh.position.copy(origin);
    this.realityWaveMesh.scale.setScalar(0.5);
    this.realityWaveMesh.visible = true;
    this.realityWaveMat.color.setHex(colorHex);
    this.realityWaveMat.opacity = 0.72;
  }

  public evaluateTarget(playerPos: THREE.Vector3, camera: THREE.Camera): ParallaxTargetInfo | null {
    camera.getWorldPosition(_camOrigin);
    camera.getWorldDirection(_camDir);

    if (this.activeMechanic === 'spatial_fold') {
      let best: SpatialFoldNode | null = null;
      let bestScore = Infinity;
      for (const f of this.spatialFolds) {
        const dist = f.anchorPos.distanceTo(playerPos);
        if (dist < 26) {
          if (dist < bestScore) {
            bestScore = dist;
            best = f;
          }
        }
      }
      if (best) {
        this.currentTarget = {
          id: best.id,
          label: best.label,
          mechanic: 'spatial_fold',
          hint: best.folded ? 'Unfold Space (R)' : 'Fold Space Together (R)',
          active: best.folded,
        };
        return this.currentTarget;
      }
    }

    if (this.activeMechanic === 'gravity') {
      const hit = this.physics.castRay(_camOrigin, _camDir, 42);
      if (hit) {
        const isWall = Math.abs(hit.normal.y) < 0.45;
        const isCeiling = hit.normal.y < -0.5;
        this.currentTarget = {
          id: 'gravity_aim',
          label: isWall ? 'Architectural Wall Surface' : isCeiling ? 'Overhead Ceiling' : 'Gravity Vector',
          mechanic: 'gravity',
          hint: isWall
            ? 'Reassign Gravity to Wall (R)'
            : isCeiling
            ? 'Invert Gravity to Ceiling (R)'
            : 'Cycle / Reset Gravity (R)',
          active: this.gravityPreset !== 'down',
        };
        return this.currentTarget;
      }
      this.currentTarget = {
        id: 'gravity_cycle',
        label: `Gravity: ${this.gravityPreset.toUpperCase()}`,
        mechanic: 'gravity',
        hint: 'Rotate Gravity / G Reset',
        active: this.gravityPreset !== 'down',
      };
      return this.currentTarget;
    }

    if (this.activeMechanic === 'duplication') {
      let nearDual: DualRealityNode | null = null;
      let bestDist = 28;
      for (const d of this.dualObjects) {
        const dist = d.anchorPos.distanceTo(playerPos);
        if (dist < bestDist) {
          bestDist = dist;
          nearDual = d;
        }
      }
      this.currentTarget = {
        id: nearDual?.id ?? 'reality_shift',
        label: nearDual ? `${nearDual.label} [Reality ${this.realityPlane}]` : `Reality Plane ${this.realityPlane}`,
        mechanic: 'duplication',
        hint:
          this.realityPlane === 'A'
            ? 'Shift to Reality B (R)'
            : nearDual && !nearDual.transferredToA
            ? 'Phase-Shift / Lock to Reality A (R)'
            : 'Return to Reality A (R)',
        active: this.realityPlane === 'B',
      };
      return this.currentTarget;
    }

    if (this.activeMechanic === 'compression') {
      let best: CompressionNode | null = null;
      let bestDist = 24;
      for (const c of this.compressionNodes) {
        const d = c.anchorPos.distanceTo(playerPos);
        if (d < bestDist) {
          bestDist = d;
          best = c;
        }
      }
      if (best) {
        this.currentTarget = {
          id: best.id,
          label: best.label,
          mechanic: 'compression',
          hint: best.expanded ? 'Compress Structure (R)' : 'Decompress Monumental Scale (R)',
          active: best.expanded,
        };
        return this.currentTarget;
      }
    }

    if (this.activeMechanic === 'causality') {
      let best: CausalityNode | null = null;
      let bestDist = 24;
      for (const c of this.causalityNodes) {
        const d = c.anchorPos.distanceTo(playerPos);
        if (d < bestDist) {
          bestDist = d;
          best = c;
        }
      }
      if (best) {
        this.currentTarget = {
          id: best.id,
          label: best.label,
          mechanic: 'causality',
          hint: best.rewound ? 'Release Causality (R)' : 'Rewind Object History (R)',
          active: best.rewound,
        };
        return this.currentTarget;
      }
    }

    this.currentTarget = null;
    return null;
  }

  public activate(
    playerPos: THREE.Vector3,
    camera: THREE.Camera
  ): { message: string; triggered: boolean; actionId?: string } {
    camera.getWorldPosition(_camOrigin);
    camera.getWorldDirection(_camDir);

    if (this.activeMechanic === 'spatial_fold') {
      let best: SpatialFoldNode | null = null;
      let bestDist = 28;
      for (const f of this.spatialFolds) {
        const d = f.anchorPos.distanceTo(playerPos);
        if (d < bestDist) {
          bestDist = d;
          best = f;
        }
      }
      if (best) {
        best.folded = !best.folded;
        if (best.folded) this.spatialFoldCount++;
        this.triggerWave(best.anchorPos, 0x06b6d4);
        return {
          triggered: true,
          actionId: best.id,
          message: best.folded
            ? `Spatial Fold Active: ${best.label} connected!`
            : `Space Unfolded: ${best.label}`,
        };
      }
      return {
        triggered: false,
        message: 'Move closer to a glowing Cyan Spatial Fold seam to fold geometry.',
      };
    }

    if (this.activeMechanic === 'gravity') {
      const hit = this.physics.castRay(_camOrigin, _camDir, 44);
      if (hit && Math.abs(hit.normal.y) < 0.72) {
        // Pull gravity directly INTO the wall normal aimed at!
        const targetG = hit.normal.clone().negate();
        this.setCustomGravityDir(targetG, hit.point);
        return {
          triggered: true,
          actionId: `gravity_${this.gravityPreset}`,
          message: `Gravity Reassigned -> ${this.gravityPreset.toUpperCase()} Wall`,
        };
      }
      // Otherwise cycle Down -> North Wall -> Ceiling Up -> Down
      const cycle: GravityPreset[] = ['down', 'north', 'east', 'up', 'west'];
      const next = cycle[(cycle.indexOf(this.gravityPreset) + 1) % cycle.length];
      this.setGravityPreset(next, true, playerPos);
      return {
        triggered: true,
        actionId: `gravity_${next}`,
        message: `Gravity Vector Shifted -> ${next.toUpperCase()}`,
      };
    }

    if (this.activeMechanic === 'duplication') {
      const nextPlane: RealityPlane = this.realityPlane === 'A' ? 'B' : 'A';
      // If standing in Reality B near an un-transferred dual object, or shifting planes
      this.setRealityPlane(nextPlane, playerPos);
      return {
        triggered: true,
        actionId: `reality_${nextPlane}`,
        message:
          nextPlane === 'B'
            ? 'Reality B Synchronized — Ghosted structures are now solid!'
            : 'Reality A Restored — Primary city state active.',
      };
    }

    if (this.activeMechanic === 'compression') {
      let best: CompressionNode | null = null;
      let bestDist = 26;
      for (const c of this.compressionNodes) {
        const d = c.anchorPos.distanceTo(playerPos);
        if (d < bestDist) {
          bestDist = d;
          best = c;
        }
      }
      if (best) {
        best.expanded = !best.expanded;
        this.compressionCount++;
        this.triggerWave(best.anchorPos, 0x10b981);
        return {
          triggered: true,
          actionId: best.id,
          message: best.expanded
            ? `Decompressed ${best.label} to Monumental Scale!`
            : `Compressed ${best.label} to Miniature Scale.`,
        };
      }
      return {
        triggered: false,
        message: 'Approach an Emerald Compression Block to shrink or expand it.',
      };
    }

    if (this.activeMechanic === 'causality') {
      let best: CausalityNode | null = null;
      let bestDist = 26;
      for (const c of this.causalityNodes) {
        const d = c.anchorPos.distanceTo(playerPos);
        if (d < bestDist) {
          bestDist = d;
          best = c;
        }
      }
      if (best) {
        best.rewound = !best.rewound;
        if (best.rewound) this.causalityRewinds++;
        this.triggerWave(best.anchorPos, 0xf43f5e);
        return {
          triggered: true,
          actionId: best.id,
          message: best.rewound
            ? `Causality Rewound: ${best.label} restored to past state!`
            : `Causality Released: ${best.label} returned to present.`,
        };
      }
      return {
        triggered: false,
        message: 'Target a Rose-Red Broken Lift or Gate to rewind its Causality.',
      };
    }

    return { triggered: false, message: '' };
  }

  public update(dt: number, elapsed: number, playerPos: THREE.Vector3): void {
    this.distortionAmount = THREE.MathUtils.damp(this.distortionAmount, 0, 3.8, dt);

    // Update expanding spatial distortion wave sphere
    if (this.realityWaveMesh.visible) {
      this.waveAge += dt;
      const radius = 0.8 + this.waveAge * 68;
      this.realityWaveMesh.scale.setScalar(radius);
      this.realityWaveMat.opacity = Math.max(0, 0.55 - this.waveAge * 0.72);
      if (this.realityWaveMat.opacity <= 0.01) {
        this.realityWaveMesh.visible = false;
      }
    }

    // Gravity direction visual indicator near player when gravity is non-standard
    if (this.gravityPreset !== 'down') {
      this.gravityChevronGroup.visible = true;
      _vPos.copy(playerPos).addScaledVector(this.upDir, 2.35);
      this.gravityChevronGroup.position.copy(_vPos);
      _qOut.setFromUnitVectors(_vUp.set(0, -1, 0), this.gravityDir);
      this.gravityChevronGroup.quaternion.copy(_qOut);
      this.gravityChevronGroup.rotateY(elapsed * 2.2);
    } else {
      this.gravityChevronGroup.visible = false;
    }

    // 1. Animate Spatial Folds (interpolating deck segments & kinematic Rapier bodies)
    for (const f of this.spatialFolds) {
      const target = f.folded ? 1 : 0;
      f.progress = THREE.MathUtils.damp(f.progress, target, 4.2, dt);
      f.beacon.rotation.y = elapsed * 2.1;
      f.beacon.position.y = f.anchorPos.y + Math.sin(elapsed * 2.8) * 0.16;

      for (const seg of f.segments) {
        _vPos.lerpVectors(seg.unfoldedPos, seg.foldedPos, f.progress);
        _qA.setFromEuler(seg.unfoldedRot);
        _qB.setFromEuler(seg.foldedRot);
        _qOut.copy(_qA).slerp(_qB, f.progress);

        seg.mesh.position.copy(_vPos);
        seg.mesh.quaternion.copy(_qOut);
        seg.body.setNextKinematicTranslation({ x: _vPos.x, y: _vPos.y, z: _vPos.z });
        seg.body.setNextKinematicRotation({ x: _qOut.x, y: _qOut.y, z: _qOut.z, w: _qOut.w });
      }
    }

    // 2. Animate Dimensional Compression Cubes
    for (const c of this.compressionNodes) {
      const target = c.expanded ? 1 : 0;
      c.progress = THREE.MathUtils.damp(c.progress, target, 5.2, dt);
      const sx = THREE.MathUtils.lerp(c.minScale.x, c.maxScale.x, c.progress);
      const sy = THREE.MathUtils.lerp(c.minScale.y, c.maxScale.y, c.progress);
      const sz = THREE.MathUtils.lerp(c.minScale.z, c.maxScale.z, c.progress);
      c.mesh.scale.set(sx, sy, sz);
      // Keep bottom grounded on baseCenter.y
      const wy = c.baseCenter.y + c.halfExtents.y * sy;
      c.mesh.position.set(c.baseCenter.x, wy, c.baseCenter.z);
      c.body.setNextKinematicTranslation({ x: c.baseCenter.x, y: wy, z: c.baseCenter.z });
      c.collider.setHalfExtents({
        x: c.halfExtents.x * sx,
        y: c.halfExtents.y * sy,
        z: c.halfExtents.z * sz,
      });
    }

    // 3. Animate Causality History Objects
    for (const ca of this.causalityNodes) {
      const target = ca.rewound ? 1 : 0;
      ca.progress = THREE.MathUtils.damp(ca.progress, target, 2.4, dt);
      _vPos.lerpVectors(ca.brokenPos, ca.restoredPos, ca.progress);
      _qA.setFromEuler(ca.brokenRot);
      _qB.setFromEuler(ca.restoredRot);
      _qOut.copy(_qA).slerp(_qB, ca.progress);

      ca.mesh.position.copy(_vPos);
      ca.mesh.quaternion.copy(_qOut);
      ca.body.setNextKinematicTranslation({ x: _vPos.x, y: _vPos.y, z: _vPos.z });
      ca.body.setNextKinematicRotation({ x: _qOut.x, y: _qOut.y, z: _qOut.z, w: _qOut.w });
      ca.trailParticles.visible = ca.progress > 0.02 && ca.progress < 0.98;
    }

    void this.scene;
    void this.gravityWallColliders;
  }
}

export function createCubeCompressionHelper(
  scene: THREE.Scene,
  physics: PhysicsWorld,
  id: string,
  label: string,
  baseX: number,
  baseY: number,
  baseZ: number,
  halfX: number,
  halfY: number,
  halfZ: number,
  minScale: THREE.Vector3,
  maxScale: THREE.Vector3,
  initiallyExpanded = false
): CompressionNode {
  const group = new THREE.Group();
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.3,
    metalness: 0.85,
  });
  const coreMat = new THREE.MeshStandardMaterial({
    color: 0x10b981,
    emissive: 0x059669,
    emissiveIntensity: 0.65,
    roughness: 0.25,
    metalness: 0.45,
  });

  const block = new THREE.Mesh(
    createBeveledBox(halfX * 2, halfY * 2, halfZ * 2, 0.08, 1),
    frameMat
  );
  block.castShadow = true;
  block.receiveShadow = true;
  group.add(block);

  const glowStrip = new THREE.Mesh(
    new THREE.BoxGeometry(halfX * 2.04, halfY * 0.28, halfZ * 2.04),
    coreMat
  );
  group.add(glowStrip);

  const startScale = initiallyExpanded ? maxScale : minScale;
  group.scale.copy(startScale);
  const startY = baseY + halfY * startScale.y;
  group.position.set(baseX, startY, baseZ);
  scene.add(group);

  const { body, collider } = physics.addKinematicBox(
    baseX,
    startY,
    baseZ,
    halfX * startScale.x,
    halfY * startScale.y,
    halfZ * startScale.z,
    0,
    0.95
  );

  return {
    id,
    label,
    anchorPos: new THREE.Vector3(baseX, baseY + 1.2, baseZ),
    expanded: initiallyExpanded,
    progress: initiallyExpanded ? 1 : 0,
    minScale,
    maxScale,
    baseCenter: new THREE.Vector3(baseX, baseY, baseZ),
    mesh: group,
    body,
    collider,
    halfExtents: new THREE.Vector3(halfX, halfY, halfZ),
  };
}

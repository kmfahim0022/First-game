import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';

export interface RaycastHitResult {
  distance: number;
  point: THREE.Vector3;
  normal: THREE.Vector3;
  colliderHandle: number;
}

export class PhysicsWorld {
  public world!: RAPIER.World;
  public rapier = RAPIER;
  private accumulator = 0;
  public readonly fixedTimeStep = 1 / 60;
  private initialized = false;

  public async init(): Promise<void> {
    if (this.initialized) return;
    await RAPIER.init();
    this.world = new RAPIER.World({ x: 0, y: -18.5, z: 0 });
    this.initialized = true;
  }

  public step(dt: number): number {
    if (!this.initialized) return 0;
    const clamped = Math.min(dt, 0.05);
    this.accumulator += clamped;
    let steps = 0;
    while (this.accumulator >= this.fixedTimeStep && steps < 4) {
      this.world.timestep = this.fixedTimeStep;
      this.world.step();
      this.accumulator -= this.fixedTimeStep;
      steps++;
    }
    return steps;
  }

  public addStaticBox(
    x: number,
    y: number,
    z: number,
    hx: number,
    hy: number,
    hz: number,
    rotY = 0,
    friction = 0.8
  ): RAPIER.Collider {
    const bodyDesc = RAPIER.RigidBodyDesc.fixed().setTranslation(x, y, z);
    if (rotY !== 0) {
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY);
      bodyDesc.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w });
    }
    const body = this.world.createRigidBody(bodyDesc);
    const colDesc = RAPIER.ColliderDesc.cuboid(hx, hy, hz)
      .setFriction(friction)
      .setRestitution(0.05);
    return this.world.createCollider(colDesc, body);
  }

  public addTerrainHeightfield(
    nrows: number,
    ncols: number,
    heights: Float32Array,
    scaleX: number,
    scaleZ: number
  ): RAPIER.Collider {
    const bodyDesc = RAPIER.RigidBodyDesc.fixed().setTranslation(0, 0, 0);
    const body = this.world.createRigidBody(bodyDesc);
    const colDesc = RAPIER.ColliderDesc.heightfield(
      nrows - 1,
      ncols - 1,
      heights,
      { x: scaleX, y: 1.0, z: scaleZ }
    )
      .setFriction(0.9)
      .setRestitution(0.02);
    return this.world.createCollider(colDesc, body);
  }

  public setGravity(x: number, y: number, z: number): void {
    if (!this.initialized || !this.world) return;
    this.world.gravity = { x, y, z };
  }

  public addKinematicBox(
    x: number,
    y: number,
    z: number,
    hx: number,
    hy: number,
    hz: number,
    rotY = 0,
    friction = 0.85
  ): { body: RAPIER.RigidBody; collider: RAPIER.Collider } {
    const bodyDesc = RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, y, z);
    if (rotY !== 0) {
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY);
      bodyDesc.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w });
    }
    const body = this.world.createRigidBody(bodyDesc);
    const colDesc = RAPIER.ColliderDesc.cuboid(hx, hy, hz)
      .setFriction(friction)
      .setRestitution(0.02);
    const collider = this.world.createCollider(colDesc, body);
    return { body, collider };
  }

  public addDynamicBox(
    x: number,
    y: number,
    z: number,
    hx: number,
    hy: number,
    hz: number,
    mass = 40,
    restitution = 0.2
  ): { body: RAPIER.RigidBody; collider: RAPIER.Collider } {
    const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(x, y, z)
      .setLinearDamping(0.25)
      .setAngularDamping(0.45);
    const body = this.world.createRigidBody(bodyDesc);
    const colDesc = RAPIER.ColliderDesc.cuboid(hx, hy, hz)
      .setDensity(mass / (8 * hx * hy * hz))
      .setFriction(0.7)
      .setRestitution(restitution);
    const collider = this.world.createCollider(colDesc, body);
    return { body, collider };
  }

  public castRay(
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    maxDistance: number,
    excludeColliderHandle?: number
  ): RaycastHitResult | null {
    if (!this.initialized) return null;
    const ray = new RAPIER.Ray(
      { x: origin.x, y: origin.y, z: origin.z },
      { x: direction.x, y: direction.y, z: direction.z }
    );
    const hit = this.world.castRayAndGetNormal(
      ray,
      maxDistance,
      true,
      undefined,
      undefined,
      undefined,
      undefined,
      (col) => col.handle !== excludeColliderHandle
    );
    if (!hit) return null;

    const pt = ray.pointAt(hit.timeOfImpact);
    return {
      distance: hit.timeOfImpact,
      point: new THREE.Vector3(pt.x, pt.y, pt.z),
      normal: new THREE.Vector3(hit.normal.x, hit.normal.y, hit.normal.z),
      colliderHandle: hit.collider.handle,
    };
  }

  public dispose(): void {
    if (this.initialized && this.world) {
      this.world.free();
      this.initialized = false;
    }
  }
}

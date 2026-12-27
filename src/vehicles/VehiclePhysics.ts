import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import { TerrainSampler } from '../core/types';

export interface VehicleTelemetry {
  speedMs: number;
  speedKmh: number;
  gear: string;
  rpmRatio: number;
  steerAngle: number;
  wheelRotation: number;
  bodyPitch: number;
  bodyRoll: number;
  wheelCompressions: [number, number, number, number];
  isBraking: boolean;
  isGrounded: boolean;
}

const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _vel = new THREE.Vector3();
const _rayOrigin = new THREE.Vector3();
const _down = new THREE.Vector3(0, -1, 0);

const WHEEL_OFFSETS: Array<[number, number, number]> = [
  [-0.92, 0.45, 1.34],
  [0.92, 0.45, 1.34],
  [-0.92, 0.45, -1.32],
  [0.92, 0.45, -1.32],
];

export class VehiclePhysics {
  public readonly body: RAPIER.RigidBody;
  public readonly collider: RAPIER.Collider;
  private physics: PhysicsWorld;
  private terrain: TerrainSampler;

  public steerAngle = 0;
  public wheelRotation = 0;
  public bodyPitch = 0;
  public bodyRoll = 0;
  public wheelCompressions: [number, number, number, number] = [0, 0, 0, 0];
  public speedMs = 0;
  public gear = 'N';
  public rpmRatio = 0.15;
  public isBraking = false;
  public isGrounded = true;

  private readonly restLength = 0.58;
  private readonly wheelRadius = 0.35;
  private readonly springStiffness = 58000;
  private readonly springDamper = 5600;
  private prevCompression: [number, number, number, number] = [0, 0, 0, 0];

  constructor(physics: PhysicsWorld, terrain: TerrainSampler, startPos: THREE.Vector3, startYaw = 0) {
    this.physics = physics;
    this.terrain = terrain;

    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), startYaw);
    const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(startPos.x, startPos.y, startPos.z)
      .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
      .setLinearDamping(0.28)
      .setAngularDamping(2.2)
      .setCanSleep(false);

    this.body = physics.world.createRigidBody(bodyDesc);
    const colDesc = RAPIER.ColliderDesc.cuboid(0.92, 0.42, 2.08)
      .setTranslation(0, 0.68, 0)
      .setDensity(160) // ~1400kg total mass
      .setFriction(0.15)
      .setRestitution(0.08);
    this.collider = physics.world.createCollider(colDesc, this.body);
  }

  public getPosition(out = new THREE.Vector3()): THREE.Vector3 {
    const t = this.body.translation();
    return out.set(t.x, t.y, t.z);
  }

  public getQuaternion(out = new THREE.Quaternion()): THREE.Quaternion {
    const r = this.body.rotation();
    return out.set(r.x, r.y, r.z, r.w);
  }

  public teleport(pos: THREE.Vector3, yaw: number): void {
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    this.body.setTranslation({ x: pos.x, y: pos.y, z: pos.z }, true);
    this.body.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
  }

  public step(dt: number, throttle: number, brake: number, steerInput: number, handbrake: boolean): void {
    this.getPosition(_pos);
    this.getQuaternion(_quat);

    _forward.set(0, 0, 1).applyQuaternion(_quat).normalize();
    _right.set(1, 0, 0).applyQuaternion(_quat).normalize();
    _up.set(0, 1, 0).applyQuaternion(_quat).normalize();

    const lv = this.body.linvel();
    _vel.set(lv.x, lv.y, lv.z);
    const forwardSpeed = _vel.dot(_forward);
    const lateralSpeed = _vel.dot(_right);
    this.speedMs = forwardSpeed;

    // Smooth steering reduction at high speeds for stability
    const maxSteer = THREE.MathUtils.lerp(0.56, 0.24, Math.min(1, Math.abs(forwardSpeed) / 30));
    this.steerAngle = THREE.MathUtils.damp(this.steerAngle, steerInput * maxSteer, 9, dt);

    // 4-wheel raycast suspension + terrain fallback
    let groundedWheels = 0;
    const totalLength = this.restLength + this.wheelRadius;

    for (let i = 0; i < 4; i++) {
      const [ox, oy, oz] = WHEEL_OFFSETS[i];
      _rayOrigin.set(ox, oy, oz).applyQuaternion(_quat).add(_pos);

      const hit = this.physics.castRay(_rayOrigin, _down, totalLength, this.collider.handle);
      let dist = totalLength;
      if (hit) {
        dist = hit.distance;
      } else {
        const groundY = this.terrain.getHeightAt(_rayOrigin.x, _rayOrigin.z);
        const analyticalDist = _rayOrigin.y - groundY;
        if (analyticalDist < totalLength) {
          dist = Math.max(0.05, analyticalDist);
        }
      }

      if (dist < totalLength) {
        groundedWheels++;
        const compression = THREE.MathUtils.clamp((totalLength - dist) / this.restLength, 0, 1);
        const compVel = (compression - this.prevCompression[i]) / Math.max(0.005, dt);
        this.prevCompression[i] = compression;
        this.wheelCompressions[i] = compression;

        const springForce = Math.max(0, compression * this.springStiffness + compVel * this.springDamper);
        this.body.addForceAtPoint(
          { x: _up.x * springForce * dt * 60 * 0.016, y: _up.y * springForce * dt * 60 * 0.016, z: _up.z * springForce * dt * 60 * 0.016 },
          { x: _rayOrigin.x, y: _rayOrigin.y, z: _rayOrigin.z },
          true
        );
      } else {
        this.prevCompression[i] = 0;
        this.wheelCompressions[i] = 0;
      }
    }

    this.isGrounded = groundedWheels >= 2;
    this.isBraking = brake > 0.1 || handbrake;

    // Auto keep-upright stabilization torque so car never stays flipped
    const upTilt = _up.y;
    if (upTilt < 0.75) {
      const rightCorrection = _up.clone().cross(new THREE.Vector3(0, 1, 0));
      this.body.applyTorqueImpulse(
        { x: rightCorrection.x * 260 * dt, y: 0, z: rightCorrection.z * 260 * dt },
        true
      );
    }

    if (this.isGrounded) {
      // Engine Drive & Braking
      const mass = this.body.mass();
      const maxForwardSpeed = 34; // ~122 km/h
      const maxReverseSpeed = 12;

      let driveAccel = 0;
      if (throttle > 0.05 && forwardSpeed < maxForwardSpeed) {
        driveAccel = throttle * 20.5;
      } else if (brake > 0.05) {
        if (forwardSpeed > 1.0) {
          driveAccel = -brake * 28.0; // Service brakes
        } else if (forwardSpeed > -maxReverseSpeed) {
          driveAccel = -brake * 12.5; // Reverse gear
        }
      }

      if (handbrake) {
        driveAccel -= Math.sign(forwardSpeed) * Math.min(Math.abs(forwardSpeed) * 8, 22);
      }

      // Rolling resistance
      if (Math.abs(throttle) < 0.05 && Math.abs(brake) < 0.05) {
        driveAccel -= forwardSpeed * 0.45;
      }

      // Lateral tire grip (drifts slightly during handbrake)
      const grip = handbrake ? 2.6 : 8.5;
      const lateralAccel = -lateralSpeed * grip;

      const fx = (_forward.x * driveAccel + _right.x * lateralAccel) * mass * dt;
      const fz = (_forward.z * driveAccel + _right.z * lateralAccel) * mass * dt;
      this.body.applyImpulse({ x: fx, y: 0, z: fz }, true);

      // Steering Yaw Torque
      const speedFactor = THREE.MathUtils.clamp(Math.abs(forwardSpeed) / 4.0, 0, 1);
      const directionSign = forwardSpeed >= -0.3 ? 1 : -1;
      const targetYawRate = this.steerAngle * 3.1 * speedFactor * directionSign;
      const av = this.body.angvel();
      const yawDiff = targetYawRate - av.y;
      this.body.applyTorqueImpulse({ x: 0, y: yawDiff * mass * 1.45 * dt * 10, z: 0 }, true);

      // Visual suspension pitch & roll
      const targetPitch = THREE.MathUtils.clamp(-driveAccel * 0.0032, -0.06, 0.06);
      const targetRoll = THREE.MathUtils.clamp(lateralSpeed * 0.012, -0.09, 0.09);
      this.bodyPitch = THREE.MathUtils.damp(this.bodyPitch, targetPitch, 8, dt);
      this.bodyRoll = THREE.MathUtils.damp(this.bodyRoll, targetRoll, 8, dt);
    }

    // Wheel rotation & gear computation
    this.wheelRotation += (forwardSpeed / this.wheelRadius) * dt;
    const kmh = Math.abs(forwardSpeed) * 3.6;
    if (forwardSpeed < -0.5) {
      this.gear = 'R';
      this.rpmRatio = THREE.MathUtils.clamp(kmh / 45, 0.25, 0.92);
    } else if (kmh < 1.2 && Math.abs(throttle) < 0.05) {
      this.gear = 'N';
      this.rpmRatio = 0.14;
    } else {
      const gearThresholds = [24, 48, 76, 102, 130];
      let g = 1;
      for (let i = 0; i < gearThresholds.length; i++) {
        if (kmh > gearThresholds[i]) g = i + 2;
      }
      g = Math.min(5, g);
      this.gear = String(g);
      const low = g === 1 ? 0 : gearThresholds[g - 2];
      const high = gearThresholds[g - 1];
      this.rpmRatio = THREE.MathUtils.clamp(0.28 + ((kmh - low) / Math.max(1, high - low)) * 0.68, 0.22, 0.96);
    }
  }

  public getTelemetry(): VehicleTelemetry {
    return {
      speedMs: this.speedMs,
      speedKmh: Math.round(Math.abs(this.speedMs) * 3.6),
      gear: this.gear,
      rpmRatio: this.rpmRatio,
      steerAngle: this.steerAngle,
      wheelRotation: this.wheelRotation,
      bodyPitch: this.bodyPitch,
      bodyRoll: this.bodyRoll,
      wheelCompressions: [...this.wheelCompressions] as [number, number, number, number],
      isBraking: this.isBraking,
      isGrounded: this.isGrounded,
    };
  }
}

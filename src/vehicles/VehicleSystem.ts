import * as THREE from 'three';
import { createRealisticCar, RealisticCarModel } from '../modeling/VehicleModeler';
import { VehiclePhysics, VehicleTelemetry } from './VehiclePhysics';
import { VehicleController } from './VehicleController';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import { InputState, TerrainSampler } from '../core/types';

const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');

export class VehicleSystem {
  public readonly model: RealisticCarModel;
  public readonly physics: VehiclePhysics;
  public readonly controller: VehicleController;
  public isOccupied = false;

  constructor(
    scene: THREE.Scene,
    physicsWorld: PhysicsWorld,
    terrain: TerrainSampler,
    startPos: THREE.Vector3,
    startYaw: number,
    isSoftwareGl: boolean
  ) {
    this.model = createRealisticCar({ paintColor: 0xd94826, isSoftwareGl });
    scene.add(this.model.root);

    this.physics = new VehiclePhysics(physicsWorld, terrain, startPos, startYaw);
    this.controller = new VehicleController();
  }

  public getPosition(out = new THREE.Vector3()): THREE.Vector3 {
    return this.physics.getPosition(out);
  }

  public getYaw(): number {
    this.physics.getQuaternion(_quat);
    _euler.setFromQuaternion(_quat, 'YXZ');
    return _euler.y;
  }

  public getCockpitCameraPose(posOut: THREE.Vector3, lookOut: THREE.Vector3): void {
    this.physics.getPosition(_pos);
    this.physics.getQuaternion(_quat);

    posOut.set(-0.36, 1.24, -0.14).applyQuaternion(_quat).add(_pos);
    lookOut.set(-0.36, 1.18, 12.0).applyQuaternion(_quat).add(_pos);
  }

  public getExitPosition(out = new THREE.Vector3()): THREE.Vector3 {
    this.physics.getPosition(_pos);
    this.physics.getQuaternion(_quat);
    return out.set(-1.75, 0.25, 0.0).applyQuaternion(_quat).add(_pos);
  }

  public update(dt: number, input: InputState, isNight: boolean): VehicleTelemetry {
    const cmd = this.isOccupied
      ? this.controller.computeCommands(input)
      : { throttle: 0, brake: 0.4, steer: 0, handbrake: true };

    this.physics.step(dt, cmd.throttle, cmd.brake, cmd.steer, cmd.handbrake);

    // Sync physics transform to Three.js vehicle mesh
    this.physics.getPosition(_pos);
    this.physics.getQuaternion(_quat);
    this.model.root.position.copy(_pos);
    this.model.root.quaternion.copy(_quat);

    const tel = this.physics.getTelemetry();

    // Suspension pitch/roll & steering wheel
    this.model.bodyTiltGroup.rotation.x = tel.bodyPitch;
    this.model.bodyTiltGroup.rotation.z = tel.bodyRoll;
    this.model.steeringWheel.rotation.z = -tel.steerAngle * 2.4;

    // Individual wheel spin, steer, and suspension travel
    for (let i = 0; i < this.model.wheels.length; i++) {
      const w = this.model.wheels[i];
      const comp = tel.wheelCompressions[i];
      w.steerPivot.position.y = w.restLocalPos.y + comp * 0.12;
      if (w.isFront) {
        w.steerPivot.rotation.y = tel.steerAngle;
      }
      w.spinGroup.rotation.x = tel.wheelRotation;
    }

    // Headlights & Taillights intensity
    const beamIntensity = isNight && this.isOccupied ? 6.5 : this.isOccupied ? 1.0 : 0;
    this.model.headlightSpotLeft.intensity = beamIntensity;
    this.model.headlightSpotRight.intensity = beamIntensity;

    const tailIntensity = tel.isBraking ? 3.2 : isNight ? 1.4 : 0.35;
    for (const tl of this.model.taillights) {
      (tl.material as THREE.MeshStandardMaterial).emissiveIntensity = tailIntensity;
    }

    return tel;
  }
}

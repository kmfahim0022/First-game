import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { createDetailedHuman, DetailedHumanResult, disposeDetailedHuman } from '../modeling/CharacterModeler';
import { CharacterRig } from './CharacterRig';
import { CharacterAnimation } from './CharacterAnimation';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import { CharacterCustomization, InputState, TerrainSampler } from '../core/types';
import { createContactShadowTexture } from '../modeling/ProceduralTexture';
import { DEFAULT_MALE_CHARACTER } from './CharacterPresets';

const WORLD_UP = new THREE.Vector3(0, 1, 0);
const _moveVec = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _upQuat = new THREE.Quaternion();
const _yawQuat = new THREE.Quaternion();
const _localDir = new THREE.Vector3();
const _lv = new THREE.Vector3();

function safeQuatFromUp(up: THREE.Vector3, out: THREE.Quaternion): THREE.Quaternion {
  const dot = WORLD_UP.dot(up);
  if (dot < -0.999) {
    return out.setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI);
  }
  return out.setFromUnitVectors(WORLD_UP, up);
}

export class CharacterController {
  public human: DetailedHumanResult;
  public rig: CharacterRig;
  public anim: CharacterAnimation;
  public customization: CharacterCustomization;
  public readonly body: RAPIER.RigidBody;
  public readonly collider: RAPIER.Collider;
  public readonly contactShadow: THREE.Mesh;

  public position = new THREE.Vector3(-18, 2.1, 8);
  public yaw = Math.PI;
  public currentUp = new THREE.Vector3(0, 1, 0);
  public stamina = 100;
  public health = 100;
  public isGrounded = true;
  public isSitting = false;
  public isVisible = true;
  public stepDistance = 0;

  private scene: THREE.Scene;
  private physics: PhysicsWorld;
  private terrain: TerrainSampler;
  private normalVel = 0;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private wasGrounded = true;
  private sitTargetPos = new THREE.Vector3();
  private sitTargetYaw = 0;

  constructor(
    scene: THREE.Scene,
    physics: PhysicsWorld,
    terrain: TerrainSampler,
    startPos: THREE.Vector3,
    initialCustomization: CharacterCustomization = DEFAULT_MALE_CHARACTER
  ) {
    this.scene = scene;
    this.physics = physics;
    this.terrain = terrain;
    this.position.copy(startPos);
    this.customization = { ...initialCustomization };

    this.human = createDetailedHuman(this.customization);
    this.human.root.position.copy(this.position);
    scene.add(this.human.root);

    this.rig = new CharacterRig(this.human);
    this.anim = new CharacterAnimation(this.human);

    const shadowMat = new THREE.MeshBasicMaterial({
      map: createContactShadowTexture(),
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    this.contactShadow = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.95), shadowMat);
    this.contactShadow.rotation.x = -Math.PI / 2;
    this.contactShadow.position.set(0, 0.03, 0);
    this.human.root.add(this.contactShadow);

    const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(startPos.x, startPos.y + 0.9, startPos.z)
      .lockRotations()
      .setLinearDamping(2.8)
      .setCanSleep(false);
    this.body = physics.world.createRigidBody(bodyDesc);
    const colDesc = RAPIER.ColliderDesc.ball(0.42)
      .setDensity(70)
      .setFriction(0.0)
      .setRestitution(0.0);
    this.collider = physics.world.createCollider(colDesc, this.body);
  }

  public applyCustomization(next: CharacterCustomization): void {
    this.customization = { ...next };
    const prevHuman = this.human;
    prevHuman.root.remove(this.contactShadow);
    this.scene.remove(prevHuman.root);
    disposeDetailedHuman(prevHuman);

    this.human = createDetailedHuman(this.customization);
    this.human.root.position.copy(this.position);
    _yawQuat.setFromAxisAngle(WORLD_UP, this.yaw);
    safeQuatFromUp(this.currentUp, _upQuat);
    this.human.root.quaternion.copy(_upQuat).multiply(_yawQuat);
    this.human.root.visible = this.isVisible;
    this.human.root.add(this.contactShadow);
    this.scene.add(this.human.root);

    this.rig = new CharacterRig(this.human);
    this.anim = new CharacterAnimation(this.human);
  }

  public setVisible(visible: boolean): void {
    this.isVisible = visible;
    this.human.root.visible = visible;
    this.collider.setSensor(!visible);
    if (!visible) {
      this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    }
  }

  public teleport(pos: THREE.Vector3, yaw?: number): void {
    const gy = Math.max(pos.y, this.terrain.getHeightAt(pos.x, pos.z) + 0.05);
    this.currentUp.set(0, 1, 0);
    this.position.set(pos.x, gy, pos.z);
    if (yaw !== undefined) this.yaw = yaw;
    this.body.setTranslation({ x: pos.x, y: gy + 0.52, z: pos.z }, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.normalVel = 0;
    this.isSitting = false;
    this.human.root.position.copy(this.position);
    this.human.root.quaternion.setFromAxisAngle(WORLD_UP, this.yaw);
  }

  public sitAt(pos: THREE.Vector3, rotY: number): void {
    this.isSitting = true;
    this.sitTargetPos.copy(pos);
    this.sitTargetYaw = rotY;
    this.currentUp.set(0, 1, 0);
    this.position.copy(pos);
    this.yaw = rotY;
    this.body.setTranslation({ x: pos.x, y: pos.y + 0.52, z: pos.z }, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
  }

  public standUp(): void {
    if (!this.isSitting) return;
    this.isSitting = false;
    this.anim.triggerOneShot('getup', 0.45);
  }

  public update(
    dt: number,
    elapsed: number,
    input: InputState,
    cameraYaw: number,
    targetUp: THREE.Vector3,
    isFirstPerson: boolean,
    onFootstep?: (sprint: boolean) => void,
    onLand?: () => void,
    onOutOfBoundsReset?: () => void
  ): void {
    if (!this.isVisible) return;

    // Smoothly align player orientation to active Gravity Up Vector
    const prevUp = this.currentUp.clone();
    this.currentUp.lerp(targetUp, 1 - Math.exp(-9 * dt)).normalize();
    if (this.currentUp.lengthSq() < 0.01) this.currentUp.set(0, 1, 0);
    safeQuatFromUp(this.currentUp, _upQuat);

    const hasMoveInput =
      input.forward ||
      input.backward ||
      input.left ||
      input.right ||
      Math.hypot(input.joystickX, input.joystickY) > 0.15;

    if (this.isSitting) {
      if (hasMoveInput || input.jumpJustPressed || input.sitJustPressed) {
        this.standUp();
      } else {
        this.position.copy(this.sitTargetPos);
        this.yaw = this.sitTargetYaw;
        this.human.root.position.copy(this.position);
        this.human.root.rotation.set(0, this.yaw, 0);
        this.anim.setLocomotionState(0, true, false, true, false);
        this.anim.update(dt);
        this.rig.updateProceduralDetails(dt, elapsed, isFirstPerson);
        return;
      }
    }

    // Sync from Rapier body (sphere center is at position + currentUp * 0.48)
    const t = this.body.translation();
    this.position.set(t.x, t.y, t.z).addScaledVector(this.currentUp, -0.48);

    // If gravity changed rapidly, keep body centered around feet cleanly
    if (prevUp.distanceToSquared(this.currentUp) > 0.0001) {
      this.body.setTranslation(
        {
          x: this.position.x + this.currentUp.x * 0.48,
          y: this.position.y + this.currentUp.y * 0.48,
          z: this.position.z + this.currentUp.z * 0.48,
        },
        true
      );
    }

    // Safety bounds if player flies off into open sky under wall/inverted gravity
    const bound = 590;
    if (
      Math.abs(this.position.x) > bound ||
      Math.abs(this.position.z) > bound ||
      this.position.y > 125 ||
      this.position.y < -12
    ) {
      if (this.currentUp.y < 0.8) {
        onOutOfBoundsReset?.();
      }
      this.position.x = THREE.MathUtils.clamp(this.position.x, -bound, bound);
      this.position.z = THREE.MathUtils.clamp(this.position.z, -bound, bound);
      this.position.y = Math.max(
        this.terrain.getHeightAt(this.position.x, this.position.z) + 0.1,
        Math.min(86, this.position.y)
      );
      this.body.setTranslation(
        {
          x: this.position.x + this.currentUp.x * 0.48,
          y: this.position.y + this.currentUp.y * 0.48,
          z: this.position.z + this.currentUp.z * 0.48,
        },
        true
      );
      this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    }

    // Ground/Surface detection along active gravity vector (-currentUp)
    _rayOrigin.copy(this.position).addScaledVector(this.currentUp, 0.55);
    _rayDir.copy(this.currentUp).negate();
    const hit = this.physics.castRay(_rayOrigin, _rayDir, 0.88, this.collider.handle);

    let distToFloor = 99;
    let floorPointY = this.terrain.getHeightAt(this.position.x, this.position.z);

    if (hit) {
      distToFloor = hit.distance - 0.55;
      floorPointY = hit.point.y;
    }

    // Analytical terrain fallback when standard downward gravity is active
    if (this.currentUp.y > 0.85) {
      const terrainDist = this.position.y - floorPointY;
      if (terrainDist < distToFloor) {
        distToFloor = terrainDist;
      }
    }

    const lvRaw = this.body.linvel();
    _lv.set(lvRaw.x, lvRaw.y, lvRaw.z);
    const currentNormalVel = _lv.dot(this.currentUp);

    this.isGrounded = distToFloor <= 0.22 && currentNormalVel <= 1.6;

    if (this.isGrounded) {
      this.coyoteTimer = 0.14;
      if (!this.wasGrounded && this.normalVel < -4.5) {
        this.anim.triggerOneShot('land', 0.32);
        onLand?.();
      }
      if (distToFloor < 0.03) {
        this.position.addScaledVector(this.currentUp, -distToFloor);
        this.body.setTranslation(
          {
            x: this.position.x + this.currentUp.x * 0.48,
            y: this.position.y + this.currentUp.y * 0.48,
            z: this.position.z + this.currentUp.z * 0.48,
          },
          true
        );
      }
      this.normalVel = Math.max(0, this.normalVel);
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }
    this.wasGrounded = this.isGrounded;

    // Jump buffering
    if (input.jumpJustPressed) {
      this.jumpBufferTimer = 0.15;
    } else {
      this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
    }

    let jumpedThisFrame = false;
    if (this.jumpBufferTimer > 0 && this.coyoteTimer > 0) {
      this.normalVel = 8.2;
      this.isGrounded = false;
      this.coyoteTimer = 0;
      this.jumpBufferTimer = 0;
      jumpedThisFrame = true;
    }

    // Movement basis inside the currentUp tangent plane, rotated by cameraYaw
    _forward.set(-Math.sin(cameraYaw), 0, -Math.cos(cameraYaw)).applyQuaternion(_upQuat).normalize();
    _right.set(Math.cos(cameraYaw), 0, -Math.sin(cameraYaw)).applyQuaternion(_upQuat).normalize();

    let moveZ = (input.forward ? 1 : 0) - (input.backward ? 1 : 0);
    let moveX = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    if (Math.hypot(input.joystickX, input.joystickY) > 0.08) {
      moveX += input.joystickX;
      moveZ += input.joystickY;
    }

    _moveVec.set(0, 0, 0);
    _moveVec.addScaledVector(_forward, moveZ);
    _moveVec.addScaledVector(_right, moveX);
    const inputMag = Math.min(1, _moveVec.length());
    if (inputMag > 0.01) {
      _moveVec.normalize();
    }

    const wantsSprint = input.sprint && inputMag > 0.2 && this.stamina > 3;
    if (wantsSprint) {
      this.stamina = Math.max(0, this.stamina - dt * 20);
    } else {
      this.stamina = Math.min(100, this.stamina + dt * 16);
    }

    const targetSpeed = inputMag === 0 ? 0 : wantsSprint ? 8.8 : inputMag < 0.6 ? 2.9 : 5.6;

    if (jumpedThisFrame) {
      // Keep jump normalVel
    } else if (!this.isGrounded) {
      this.normalVel = currentNormalVel;
    } else {
      this.normalVel = -1.35; // Gentle adhesion to wall/ceiling/floor surface
    }

    const vx = _moveVec.x * targetSpeed + this.currentUp.x * this.normalVel;
    const vy = _moveVec.y * targetSpeed + this.currentUp.y * this.normalVel;
    const vz = _moveVec.z * targetSpeed + this.currentUp.z * this.normalVel;
    this.body.setLinvel({ x: vx, y: vy, z: vz }, true);

    // Local yaw inside upQuat frame
    let isTurning = false;
    if (inputMag > 0.05) {
      _localDir.copy(_moveVec).applyQuaternion(_upQuat.clone().invert());
      const targetYaw = Math.atan2(_localDir.x, _localDir.z);
      let diff = targetYaw - this.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      isTurning = Math.abs(diff) > 0.45 && targetSpeed < 1.5;
      this.yaw += diff * (1 - Math.exp(-11 * dt));
    } else if (isFirstPerson) {
      this.yaw = cameraYaw + Math.PI;
    }

    const tangentSpeed = inputMag * targetSpeed;
    if (this.isGrounded && tangentSpeed > 0.5) {
      this.stepDistance += tangentSpeed * dt;
      const stride = wantsSprint ? 2.25 : 1.75;
      if (this.stepDistance >= stride) {
        this.stepDistance = 0;
        onFootstep?.(wantsSprint);
      }
    }

    // Apply composed world orientation = upQuat * yawQuat
    this.human.root.position.copy(this.position);
    _yawQuat.setFromAxisAngle(WORLD_UP, this.yaw);
    this.human.root.quaternion.copy(_upQuat).multiply(_yawQuat);

    // Grounded contact shadow height in local frame
    const shadowOffset = Math.max(0.02, -distToFloor + 0.03);
    this.contactShadow.position.set(0, shadowOffset, 0);
    const shadowFade = THREE.MathUtils.clamp(1 - Math.max(0, distToFloor) * 0.25, 0.08, 0.48);
    (this.contactShadow.material as THREE.MeshBasicMaterial).opacity = shadowFade;

    this.anim.setLocomotionState(tangentSpeed, this.isGrounded, wantsSprint, false, isTurning);
    this.anim.update(dt);

    let headYaw = cameraYaw + Math.PI - this.yaw;
    while (headYaw > Math.PI) headYaw -= Math.PI * 2;
    while (headYaw < -Math.PI) headYaw += Math.PI * 2;
    this.rig.setHeadLookTarget(headYaw * 0.5, 0, dt);
    this.rig.updateProceduralDetails(dt, elapsed, isFirstPerson);
  }
}

import * as THREE from 'three';
import { CameraMode, InputState } from '../core/types';
import { CollisionSystem } from '../physics/CollisionSystem';

const WORLD_UP = new THREE.Vector3(0, 1, 0);
const _desiredPos = new THREE.Vector3();
const _targetPos = new THREE.Vector3();
const _cockpitPos = new THREE.Vector3();
const _cockpitLook = new THREE.Vector3();
const _upQuat = new THREE.Quaternion();
const _localVec = new THREE.Vector3();
const _photoForward = new THREE.Vector3();
const _photoRight = new THREE.Vector3();
const _rollQuat = new THREE.Quaternion();

function safeQuatFromUp(up: THREE.Vector3, out: THREE.Quaternion): THREE.Quaternion {
  const dot = WORLD_UP.dot(up);
  if (dot < -0.999) {
    return out.setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI);
  }
  return out.setFromUnitVectors(WORLD_UP, up);
}

export class CameraController {
  public readonly camera: THREE.PerspectiveCamera;
  public mode: CameraMode = 'third_person';
  public yaw = 0;
  public pitch = 0.24;
  public zoomDistance = 5.4;
  public baseFov = 62;

  private currentPos = new THREE.Vector3(-18, 6, 18);
  private currentLook = new THREE.Vector3(-18, 3, 8);
  private smoothUp = new THREE.Vector3(0, 1, 0);
  private shakeIntensity = 0;
  private cinematicAngle = 0.4;
  private collision: CollisionSystem;

  // Free Photo Camera state
  private photoTarget = new THREE.Vector3();
  private photoYaw = 0;
  private photoPitch = 0.18;
  private photoDistance = 7.0;
  private savedFov = 62;
  private savedPos = new THREE.Vector3();
  private savedLook = new THREE.Vector3();

  constructor(collision: CollisionSystem, aspect: number) {
    this.collision = collision;
    this.camera = new THREE.PerspectiveCamera(this.baseFov, aspect, 0.12, 1150);
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLook);
  }

  public setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  public setBaseFov(fov: number): void {
    this.baseFov = fov;
  }

  public triggerShake(amount: number): void {
    this.shakeIntensity = Math.min(0.6, this.shakeIntensity + amount);
  }

  public cycleMode(inVehicle: boolean): CameraMode {
    if (inVehicle) {
      this.mode =
        this.mode === 'vehicle'
          ? 'first_person'
          : this.mode === 'first_person'
          ? 'cinematic'
          : 'vehicle';
    } else {
      this.mode =
        this.mode === 'third_person'
          ? 'first_person'
          : this.mode === 'first_person'
          ? 'cinematic'
          : 'third_person';
    }
    return this.mode;
  }

  public update(
    dt: number,
    input: InputState,
    sensitivity: number,
    invertY: boolean,
    isMenu: boolean,
    inVehicle: boolean,
    playerPos: THREE.Vector3,
    playerUp: THREE.Vector3,
    playerColliderHandle: number,
    vehiclePos: THREE.Vector3,
    vehicleYaw: number,
    vehicleSpeedMs: number,
    vehicleColliderHandle: number,
    getCockpitPose: (p: THREE.Vector3, l: THREE.Vector3) => void
  ): void {
    // Smoothly align camera horizon to player's gravity Up vector
    const targetUp = inVehicle || isMenu ? WORLD_UP : playerUp;
    this.smoothUp.lerp(targetUp, 1 - Math.exp(-8 * dt)).normalize();
    if (this.smoothUp.lengthSq() < 0.01) this.smoothUp.set(0, 1, 0);
    safeQuatFromUp(this.smoothUp, _upQuat);

    if (!isMenu) {
      this.yaw -= input.lookDeltaX * sensitivity * 0.0024;
      const ySign = invertY ? -1 : 1;
      this.pitch = THREE.MathUtils.clamp(
        this.pitch + input.lookDeltaY * sensitivity * 0.002 * ySign,
        -0.78,
        1.15
      );
      if (input.zoomDelta !== 0) {
        this.zoomDistance = THREE.MathUtils.clamp(
          this.zoomDistance + input.zoomDelta * 0.004,
          2.8,
          12.5
        );
      }
    }

    let targetFov = this.baseFov;

    if (isMenu || this.mode === 'cinematic') {
      this.cinematicAngle += dt * 0.14;
      const center = isMenu ? new THREE.Vector3(-4, 6.5, -10) : inVehicle ? vehiclePos : playerPos;
      const radius = isMenu ? 48 : 12;
      const height = isMenu ? 16 : 5.5;
      _desiredPos.set(
        center.x + Math.cos(this.cinematicAngle) * radius,
        center.y + height + Math.sin(this.cinematicAngle * 0.7) * 2.8,
        center.z + Math.sin(this.cinematicAngle) * radius
      );
      _targetPos.copy(center).setY(center.y + 1.5);
      this.currentPos.lerp(_desiredPos, 1 - Math.exp(-3.5 * dt));
      this.currentLook.lerp(_targetPos, 1 - Math.exp(-4.5 * dt));
    } else if (inVehicle) {
      if (this.mode === 'first_person') {
        getCockpitPose(_cockpitPos, _cockpitLook);
        this.currentPos.copy(_cockpitPos);
        this.currentLook.copy(_cockpitLook);
        targetFov = this.baseFov + 8;
      } else {
        const chaseDist = this.zoomDistance + 2.2;
        const speedRatio = Math.min(1, Math.abs(vehicleSpeedMs) / 32);
        targetFov = this.baseFov + speedRatio * 14;

        if (Math.abs(vehicleSpeedMs) > 2.5 && Math.abs(input.lookDeltaX) < 0.5) {
          const desiredYaw = vehicleYaw + Math.PI;
          let diff = desiredYaw - this.yaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          this.yaw += diff * (1 - Math.exp(-2.8 * dt));
        }

        _targetPos.set(vehiclePos.x, vehiclePos.y + 1.55, vehiclePos.z);
        const horiz = Math.cos(this.pitch) * chaseDist;
        _desiredPos.set(
          _targetPos.x + Math.sin(this.yaw) * horiz,
          _targetPos.y + Math.sin(this.pitch) * chaseDist + 1.15,
          _targetPos.z + Math.cos(this.yaw) * horiz
        );
        const safePos = this.collision.resolveCameraObstruction(
          _targetPos,
          _desiredPos,
          vehicleColliderHandle
        );
        this.currentPos.lerp(safePos, 1 - Math.exp(-10 * dt));
        this.currentLook.lerp(_targetPos, 1 - Math.exp(-14 * dt));
      }
    } else if (this.mode === 'first_person') {
      // Gravity-aligned First-Person eye view
      _targetPos.copy(playerPos).addScaledVector(this.smoothUp, 1.66);
      const lookDirX = -Math.sin(this.yaw) * Math.cos(this.pitch);
      const lookDirY = -Math.sin(this.pitch);
      const lookDirZ = -Math.cos(this.yaw) * Math.cos(this.pitch);
      _localVec.set(lookDirX, lookDirY, lookDirZ).applyQuaternion(_upQuat);

      this.currentPos.copy(_targetPos);
      this.currentLook.copy(_targetPos).addScaledVector(_localVec, 10);
    } else {
      // Gravity-aligned Third-Person over-shoulder/orbit camera
      _targetPos.copy(playerPos).addScaledVector(this.smoothUp, 1.48);
      const horiz = Math.cos(this.pitch) * this.zoomDistance;
      _localVec
        .set(
          Math.sin(this.yaw) * horiz,
          Math.sin(this.pitch) * this.zoomDistance + 0.35,
          Math.cos(this.yaw) * horiz
        )
        .applyQuaternion(_upQuat);
      _desiredPos.copy(_targetPos).add(_localVec);

      const safePos = this.collision.resolveCameraObstruction(
        _targetPos,
        _desiredPos,
        playerColliderHandle
      );
      this.currentPos.lerp(safePos, 1 - Math.exp(-13 * dt));
      this.currentLook.lerp(_targetPos, 1 - Math.exp(-16 * dt));
    }

    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 7, dt);
      this.camera.updateProjectionMatrix();
    }

    this.camera.position.copy(this.currentPos);
    if (this.shakeIntensity > 0.002) {
      this.camera.position.x += (Math.random() - 0.5) * this.shakeIntensity;
      this.camera.position.y += (Math.random() - 0.5) * this.shakeIntensity;
      this.shakeIntensity = THREE.MathUtils.damp(this.shakeIntensity, 0, 12, dt);
    }
    this.camera.up.copy(this.smoothUp);
    this.camera.lookAt(this.currentLook);
  }

  public enterPhotoMode(subjectPos: THREE.Vector3): number {
    this.savedFov = this.camera.fov;
    this.savedPos.copy(this.currentPos);
    this.savedLook.copy(this.currentLook);

    this.photoTarget.set(subjectPos.x, subjectPos.y + 1.35, subjectPos.z);
    const delta = this.camera.position.clone().sub(this.photoTarget);
    const dist = Math.max(2.0, delta.length());
    this.photoDistance = THREE.MathUtils.clamp(dist, 2.0, 48.0);
    this.photoYaw = Math.atan2(delta.x, delta.z);
    this.photoPitch = THREE.MathUtils.clamp(Math.asin(THREE.MathUtils.clamp(delta.y / dist, -0.95, 0.95)), -1.15, 1.35);

    return Number(this.photoTarget.distanceTo(this.camera.position).toFixed(1));
  }

  public resetPhotoCamera(subjectPos: THREE.Vector3): number {
    this.photoTarget.set(subjectPos.x, subjectPos.y + 1.35, subjectPos.z);
    this.photoYaw = this.yaw;
    this.photoPitch = 0.18;
    this.photoDistance = 6.8;
    return this.photoDistance;
  }

  public updatePhoto(
    dt: number,
    input: InputState,
    sensitivity: number,
    fov: number,
    rollDeg: number,
    elevateInput: number,
    subjectAnchor: THREE.Vector3
  ): void {
    this.photoYaw -= input.lookDeltaX * sensitivity * 0.0032;
    this.photoPitch = THREE.MathUtils.clamp(
      this.photoPitch + input.lookDeltaY * sensitivity * 0.0028,
      -1.28,
      1.38
    );

    if (input.zoomDelta !== 0) {
      this.photoDistance = THREE.MathUtils.clamp(
        this.photoDistance + input.zoomDelta * 0.006,
        1.4,
        65.0
      );
    }

    // Free fly/pan relative to current photo camera heading
    const speed = (input.sprint ? 24 : 10) * dt;
    const forwardMove = (input.forward ? 1 : 0) - (input.backward ? 1 : 0) + input.joystickY;
    const strafeMove = (input.right ? 1 : 0) - (input.left ? 1 : 0) + input.joystickX;

    if (Math.abs(forwardMove) > 0.01 || Math.abs(strafeMove) > 0.01 || Math.abs(elevateInput) > 0.01) {
      _photoForward.set(-Math.sin(this.photoYaw), 0, -Math.cos(this.photoYaw)).normalize();
      _photoRight.set(Math.cos(this.photoYaw), 0, -Math.sin(this.photoYaw)).normalize();
      this.photoTarget.addScaledVector(_photoForward, forwardMove * speed);
      this.photoTarget.addScaledVector(_photoRight, strafeMove * speed);
      this.photoTarget.y += elevateInput * speed;

      // Keep photo camera within a generous 95m bubble around the active subject so streamed city chunks stay loaded
      _localVec.copy(this.photoTarget).sub(subjectAnchor);
      if (_localVec.length() > 95) {
        _localVec.setLength(95);
        this.photoTarget.copy(subjectAnchor).add(_localVec);
      }
      this.photoTarget.x = THREE.MathUtils.clamp(this.photoTarget.x, -560, 560);
      this.photoTarget.z = THREE.MathUtils.clamp(this.photoTarget.z, -560, 560);
      this.photoTarget.y = THREE.MathUtils.clamp(this.photoTarget.y, 0.5, 160);
    }

    const horiz = Math.cos(this.photoPitch) * this.photoDistance;
    _desiredPos.set(
      this.photoTarget.x + Math.sin(this.photoYaw) * horiz,
      this.photoTarget.y + Math.sin(this.photoPitch) * this.photoDistance,
      this.photoTarget.z + Math.cos(this.photoYaw) * horiz
    );
    _desiredPos.y = Math.max(0.45, _desiredPos.y);

    if (Math.abs(this.camera.fov - fov) > 0.05) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }

    this.camera.position.copy(_desiredPos);
    _photoForward.copy(this.photoTarget).sub(_desiredPos).normalize();
    _rollQuat.setFromAxisAngle(_photoForward, THREE.MathUtils.degToRad(rollDeg));
    this.camera.up.copy(WORLD_UP).applyQuaternion(_rollQuat).normalize();
    this.camera.lookAt(this.photoTarget);
  }

  public exitPhotoMode(): void {
    this.camera.fov = this.savedFov || this.baseFov;
    this.camera.updateProjectionMatrix();
    this.camera.up.copy(this.smoothUp);
    this.currentPos.copy(this.savedPos);
    this.currentLook.copy(this.savedLook);
  }
}

import * as THREE from 'three';
import { DetailedHumanResult, HumanBones } from '../modeling/CharacterModeler';

export class CharacterRig {
  public readonly root: THREE.Group;
  public readonly bones: HumanBones;
  public readonly skeleton: THREE.Skeleton;
  private eyelids: THREE.Mesh[];
  private blinkTimer = 2.5;
  private blinkProgress = 0;
  private headLookYaw = 0;
  private headLookPitch = 0;

  constructor(human: DetailedHumanResult) {
    this.root = human.root;
    this.bones = human.bones;
    this.skeleton = human.skeleton;
    this.eyelids = human.eyelids;
  }

  public setHeadLookTarget(yaw: number, pitch: number, dt: number): void {
    const clampedYaw = THREE.MathUtils.clamp(yaw, -0.75, 0.75);
    const clampedPitch = THREE.MathUtils.clamp(pitch, -0.45, 0.45);
    this.headLookYaw = THREE.MathUtils.damp(this.headLookYaw, clampedYaw, 8, dt);
    this.headLookPitch = THREE.MathUtils.damp(this.headLookPitch, clampedPitch, 8, dt);
    this.bones.head.rotation.y += this.headLookYaw * 0.65;
    this.bones.head.rotation.x += this.headLookPitch * 0.65;
    this.bones.neck.rotation.y += this.headLookYaw * 0.35;
  }

  public updateProceduralDetails(dt: number, elapsed: number, hideHeadForFirstPerson = false): void {
    // Subtle breathing additive motion on chest
    const breath = Math.sin(elapsed * 2.1) * 0.014;
    this.bones.chest.rotation.x += breath;

    // Natural eye blinking
    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0) {
      this.blinkProgress += dt * 7.5;
      if (this.blinkProgress >= Math.PI) {
        this.blinkProgress = 0;
        this.blinkTimer = 2.2 + Math.random() * 3.5;
      }
    }
    const blinkAmount = Math.sin(this.blinkProgress);
    for (const lid of this.eyelids) {
      lid.rotation.x = -0.42 + blinkAmount * 0.72;
    }

    // Hide head mesh in first-person mode so camera never clips inside skull
    this.bones.head.visible = !hideHeadForFirstPerson;
  }
}

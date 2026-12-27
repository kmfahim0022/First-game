import * as THREE from 'three';
import { createBeveledBox } from '../modeling/GeometryBuilder';
import { RealityMechanic } from '../core/types';

const MECHANIC_COLORS: Record<RealityMechanic, number> = {
  spatial_fold: 0x06b6d4, // Cyan
  gravity: 0xf59e0b,      // Amber
  duplication: 0xa855f7,  // Violet
  compression: 0x10b981,  // Emerald
  causality: 0xf43f5e,    // Rose
};

export class ParallaxDeviceModel {
  public readonly root: THREE.Group;
  private outerRing: THREE.Mesh;
  private innerRing: THREE.Mesh;
  private coreCrystal: THREE.Mesh;
  private coreMat: THREE.MeshStandardMaterial;
  private emitterLight: THREE.PointLight;
  private pulse = 0;

  constructor() {
    this.root = new THREE.Group();
    this.root.name = 'ParallaxDevice';

    const chassisMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.28,
      metalness: 0.85,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.22,
      metalness: 0.92,
    });
    this.coreMat = new THREE.MeshStandardMaterial({
      color: 0x06b6d4,
      emissive: 0x06b6d4,
      emissiveIntensity: 1.6,
      roughness: 0.15,
      metalness: 0.3,
    });

    // Ergonomic Grip & Emitter Frame (multi-part procedural instrument)
    const grip = new THREE.Mesh(createBeveledBox(0.055, 0.14, 0.075, 0.012, 1), chassisMat);
    grip.position.set(0, -0.09, 0.03);
    grip.rotation.x = 0.22;
    this.root.add(grip);

    const barrel = new THREE.Mesh(createBeveledBox(0.075, 0.068, 0.24, 0.012, 1), chassisMat);
    barrel.position.set(0, 0, -0.06);
    this.root.add(barrel);

    const railTop = new THREE.Mesh(createBeveledBox(0.032, 0.016, 0.22, 0.004, 1), trimMat);
    railTop.position.set(0, 0.04, -0.06);
    this.root.add(railTop);

    // Dual Gyroscopic Reality Rings around floating emitter core
    const emitterGroup = new THREE.Group();
    emitterGroup.position.set(0, 0.015, -0.21);
    this.root.add(emitterGroup);

    this.outerRing = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.007, 8, 28), trimMat);
    emitterGroup.add(this.outerRing);

    this.innerRing = new THREE.Mesh(new THREE.TorusGeometry(0.044, 0.0055, 8, 24), this.coreMat);
    this.innerRing.rotation.y = Math.PI / 2;
    emitterGroup.add(this.innerRing);

    this.coreCrystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.024, 0), this.coreMat);
    emitterGroup.add(this.coreCrystal);

    // 3 Prong Stabilizer Fins
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + Math.PI / 6;
      const prong = new THREE.Mesh(createBeveledBox(0.012, 0.012, 0.08, 0.003, 1), chassisMat);
      prong.position.set(Math.cos(a) * 0.045, Math.sin(a) * 0.045, 0.03);
      emitterGroup.add(prong);
    }

    this.emitterLight = new THREE.PointLight(0x06b6d4, 0.65, 3.5);
    this.emitterLight.position.set(0, 0.015, -0.22);
    this.root.add(this.emitterLight);
  }

  public triggerPulse(): void {
    this.pulse = 1.0;
  }

  public update(
    dt: number,
    elapsed: number,
    mechanic: RealityMechanic,
    isFirstPerson: boolean,
    isInVehicle: boolean,
    camera: THREE.Camera
  ): void {
    const show = isFirstPerson && !isInVehicle;
    this.root.visible = show;
    if (!show) return;

    const hex = MECHANIC_COLORS[mechanic];
    this.coreMat.color.setHex(hex);
    this.coreMat.emissive.setHex(hex);
    this.emitterLight.color.setHex(hex);

    this.pulse = THREE.MathUtils.damp(this.pulse, 0, 5.5, dt);
    this.coreMat.emissiveIntensity = 1.3 + this.pulse * 2.8 + Math.sin(elapsed * 4.5) * 0.25;
    this.emitterLight.intensity = 0.5 + this.pulse * 1.6;

    // Spin gyroscopic rings
    const spinRate = 1.6 + this.pulse * 12.0;
    this.outerRing.rotation.z += dt * spinRate;
    this.outerRing.rotation.x = Math.sin(elapsed * 1.8) * 0.35;
    this.innerRing.rotation.y += dt * spinRate * 1.45;
    this.innerRing.rotation.z += dt * 0.9;
    this.coreCrystal.rotation.y -= dt * spinRate * 1.8;
    this.coreCrystal.scale.setScalar(1.0 + this.pulse * 0.45);

    // Mount smoothly in lower-right of first-person camera frame with subtle sway + recoil
    const bobX = Math.sin(elapsed * 2.1) * 0.004;
    const bobY = Math.cos(elapsed * 4.2) * 0.003;
    this.root.position.set(0.24 + bobX, -0.19 + bobY + this.pulse * 0.015, -0.34 + this.pulse * 0.045);
    this.root.rotation.set(0.05 + this.pulse * 0.14, -0.12, 0.04);
    if (this.root.parent !== camera) {
      camera.add(this.root);
    }
  }
}

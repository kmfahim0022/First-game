import * as THREE from 'three';
import { createBeveledBox, createLatheProfile } from './GeometryBuilder';

export interface DroneCompanionMeshResult {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  rotors: THREE.Group[];
  rotorDiscs: THREE.Mesh[];
  gimbalYaw: THREE.Group;
  gimbalPitch: THREE.Group;
  opticMat: THREE.MeshStandardMaterial;
  trimMat: THREE.MeshStandardMaterial;
  scanCone: THREE.Mesh;
  scanConeMat: THREE.ShaderMaterial;
  scanLaserLine: THREE.Line;
  scanReticle: THREE.Group;
  scanReticleMat: THREE.MeshBasicMaterial;
  droneLight: THREE.PointLight;
}

/**
 * Constructs a 100% procedural multi-part autonomous aerial drone ("AURA-7")
 * with shrouded quad-rotors, counter-rotating blades, dual-axis optical gimbal,
 * and volumetric Fresnel scanline beam VFX.
 */
export function createDroneCompanionModel(): DroneCompanionMeshResult {
  const root = new THREE.Group();
  root.name = 'Aura7DroneCompanion';

  // Pitch/Roll dynamic airframe sub-group
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  // Calibrated PBR materials with >= 0.25 roughness/metalness contrast
  const carbonMat = new THREE.MeshStandardMaterial({
    color: 0x161f2e,
    roughness: 0.52,
    metalness: 0.34,
  });

  const alloyMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    roughness: 0.22,
    metalness: 0.9,
  });

  const armorMat = new THREE.MeshStandardMaterial({
    color: 0x293548,
    roughness: 0.36,
    metalness: 0.65,
  });

  const opticGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x091624,
    roughness: 0.06,
    metalness: 0.1,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
  });

  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x22d3ee,
    emissive: 0x06b6d4,
    emissiveIntensity: 1.6,
    roughness: 0.2,
    metalness: 0.3,
  });

  const opticMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 2.2,
    roughness: 0.12,
    metalness: 0.2,
  });

  const rotorBlurMat = new THREE.MeshBasicMaterial({
    color: 0x7dd3fc,
    transparent: true,
    opacity: 0.14,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  // 1. Primary Silhouette: Sculpted Avionics Core Chassis + Upper Aero Canopy
  const coreChassis = new THREE.Mesh(createBeveledBox(0.34, 0.12, 0.44, 0.025, 2), carbonMat);
  coreChassis.castShadow = true;
  bodyGroup.add(coreChassis);

  const canopyGeom = createLatheProfile(
    [
      [0.0, 0.085],
      [0.08, 0.082],
      [0.14, 0.055],
      [0.175, 0.01],
      [0.16, 0.0],
    ],
    18
  );
  canopyGeom.scale(0.88, 1.0, 1.25);
  const topCanopy = new THREE.Mesh(canopyGeom, armorMat);
  topCanopy.position.set(0, 0.045, 0.01);
  topCanopy.castShadow = true;
  bodyGroup.add(topCanopy);

  // Dorsal spine & telemetry fin
  const dorsalSpine = new THREE.Mesh(createBeveledBox(0.08, 0.042, 0.3, 0.01, 1), alloyMat);
  dorsalSpine.position.set(0, 0.11, -0.03);
  bodyGroup.add(dorsalSpine);

  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.008, 0.13, 8), alloyMat);
  antenna.position.set(-0.04, 0.17, -0.14);
  antenna.rotation.x = -0.2;
  bodyGroup.add(antenna);

  const antennaTip = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 8), trimMat);
  antennaTip.position.set(-0.04, 0.232, -0.155);
  bodyGroup.add(antennaTip);

  // Forward Sensor Visor Bar & Lateral Neon Intake Strips
  const frontVisor = new THREE.Mesh(createBeveledBox(0.2, 0.042, 0.05, 0.008, 1), opticGlassMat);
  frontVisor.position.set(0, 0.025, 0.21);
  bodyGroup.add(frontVisor);

  for (const side of [-1, 1]) {
    const strip = new THREE.Mesh(createBeveledBox(0.018, 0.022, 0.28, 0.004, 1), trimMat);
    strip.position.set(side * 0.172, 0.005, 0);
    bodyGroup.add(strip);

    // Rear dual plasma exhaust pods
    const thrusterPod = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 0.08, 12), alloyMat);
    thrusterPod.rotation.x = Math.PI / 2;
    thrusterPod.position.set(side * 0.085, 0.01, -0.22);
    bodyGroup.add(thrusterPod);

    const thrusterGlow = new THREE.Mesh(new THREE.CircleGeometry(0.025, 12), trimMat);
    thrusterGlow.rotation.y = Math.PI;
    thrusterGlow.position.set(side * 0.085, 0.01, -0.262);
    bodyGroup.add(thrusterGlow);
  }

  // 2. Quad-Rotor Outrigger Arms, Shrouded Ducts & Counter-Rotating Blades
  const rotors: THREE.Group[] = [];
  const rotorDiscs: THREE.Mesh[] = [];
  const armOffsets: Array<[number, number]> = [
    [-0.29, 0.27],
    [0.29, 0.27],
    [-0.29, -0.27],
    [0.29, -0.27],
  ];

  const bladeGeom = createBeveledBox(0.22, 0.006, 0.026, 0.002, 1);
  const shroudGeom = new THREE.TorusGeometry(0.145, 0.014, 10, 24);
  shroudGeom.rotateX(Math.PI / 2);

  for (let i = 0; i < armOffsets.length; i++) {
    const [ax, az] = armOffsets[i];
    const angle = Math.atan2(ax, az);
    const armLen = Math.hypot(ax, az) - 0.06;

    const arm = new THREE.Mesh(createBeveledBox(0.042, 0.026, armLen, 0.006, 1), armorMat);
    arm.position.set(ax * 0.5, 0.025, az * 0.5);
    arm.rotation.y = angle;
    arm.castShadow = true;
    bodyGroup.add(arm);

    const nacelle = new THREE.Group();
    nacelle.position.set(ax, 0.035, az);
    bodyGroup.add(nacelle);

    const shroud = new THREE.Mesh(shroudGeom, carbonMat);
    shroud.castShadow = true;
    nacelle.add(shroud);

    const shroudAccent = new THREE.Mesh(new THREE.TorusGeometry(0.148, 0.004, 6, 24), trimMat);
    shroudAccent.rotation.x = Math.PI / 2;
    shroudAccent.position.y = 0.011;
    nacelle.add(shroudAccent);

    const motorHub = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.048, 12), alloyMat);
    nacelle.add(motorHub);

    const rotorGroup = new THREE.Group();
    rotorGroup.position.y = 0.022;
    nacelle.add(rotorGroup);

    const bladeA = new THREE.Mesh(bladeGeom, alloyMat);
    bladeA.rotation.x = 0.14;
    rotorGroup.add(bladeA);

    const bladeB = new THREE.Mesh(bladeGeom, alloyMat);
    bladeB.rotation.y = Math.PI / 2;
    bladeB.rotation.x = -0.14;
    rotorGroup.add(bladeB);

    const disc = new THREE.Mesh(new THREE.RingGeometry(0.025, 0.132, 20), rotorBlurMat);
    disc.rotation.x = -Math.PI / 2;
    disc.position.y = 0.021;
    nacelle.add(disc);

    rotors.push(rotorGroup);
    rotorDiscs.push(disc);
  }

  // 3. Underslung Dual-Axis Optical Gimbal & Precision Scanner Lens
  const gimbalYaw = new THREE.Group();
  gimbalYaw.position.set(0, -0.078, 0.09);
  bodyGroup.add(gimbalYaw);

  const gimbalCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.048, 0.03, 14), alloyMat);
  gimbalYaw.add(gimbalCollar);

  const gimbalPitch = new THREE.Group();
  gimbalPitch.position.set(0, -0.042, 0);
  gimbalYaw.add(gimbalPitch);

  const opticHousing = new THREE.Mesh(new THREE.SphereGeometry(0.062, 16, 14), armorMat);
  gimbalPitch.add(opticHousing);

  const opticLensRing = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.006, 8, 20), opticMat);
  opticLensRing.position.set(0, 0, 0.054);
  gimbalPitch.add(opticLensRing);

  const opticEye = new THREE.Mesh(new THREE.CircleGeometry(0.031, 16), opticMat);
  opticEye.position.set(0, 0, 0.056);
  gimbalPitch.add(opticEye);

  // 4. Volumetric Holographic Scan Cone (originates at gimbal lens along +Z, rotated dynamically)
  const scanConeMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(0x06b6d4) },
      uIntensity: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uIntensity;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vec3 n = normalize(vNormalView);
        vec3 v = normalize(vViewPos);
        float edgeFade = pow(abs(dot(n, v)), 0.75);
        float axialFade = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.2, vUv.y);
        float scanWave = 0.6 + 0.4 * sin(vUv.y * 34.0 - uTime * 11.0);
        float alpha = edgeFade * axialFade * scanWave * uIntensity * 0.48;
        gl_FragColor = vec4(uColor * (1.2 + scanWave * 0.4), alpha);
      }
    `,
  });

  // Cone built along +Z (apex at z=0, wide base at z=1 so lookAt aligns easily)
  const coneGeom = new THREE.CylinderGeometry(0.03, 0.85, 1.0, 20, 1, true);
  coneGeom.translate(0, -0.5, 0);
  coneGeom.rotateX(-Math.PI / 2);
  const scanCone = new THREE.Mesh(coneGeom, scanConeMat);
  scanCone.visible = false;
  root.add(scanCone);

  // Precision core laser line
  const laserGeom = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0, 1),
  ]);
  const laserMat = new THREE.LineBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.85,
  });
  const scanLaserLine = new THREE.Line(laserGeom, laserMat);
  scanLaserLine.visible = false;
  root.add(scanLaserLine);

  // 5. Holographic Target Reticle Group (placed in world scene at scanned POI)
  const scanReticle = new THREE.Group();
  scanReticle.name = 'DroneScanReticle';
  scanReticle.visible = false;

  const scanReticleMat = new THREE.MeshBasicMaterial({
    color: 0x22d3ee,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  const outerReticle = new THREE.Mesh(new THREE.RingGeometry(1.1, 1.28, 28), scanReticleMat);
  outerReticle.rotation.x = -Math.PI / 2;
  scanReticle.add(outerReticle);

  const innerReticle = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.68, 6), scanReticleMat);
  innerReticle.rotation.x = -Math.PI / 2;
  scanReticle.add(innerReticle);

  const scanPulseBand = new THREE.Mesh(
    new THREE.CylinderGeometry(0.95, 0.95, 0.25, 24, 1, true),
    scanReticleMat
  );
  scanPulseBand.position.y = 0.8;
  scanReticle.add(scanPulseBand);

  const droneLight = new THREE.PointLight(0x22d3ee, 0.8, 7.5);
  droneLight.position.set(0, -0.1, 0.14);
  root.add(droneLight);

  return {
    root,
    bodyGroup,
    rotors,
    rotorDiscs,
    gimbalYaw,
    gimbalPitch,
    opticMat,
    trimMat,
    scanCone,
    scanConeMat,
    scanLaserLine,
    scanReticle,
    scanReticleMat,
    droneLight,
  };
}

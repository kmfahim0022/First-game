import * as THREE from 'three';
import { createBeveledBox, createLatheProfile } from './GeometryBuilder';
import { createBrushedMetalTexture, createContactShadowTexture, createDashboardTexture } from './ProceduralTexture';

export interface VehicleWheelAssembly {
  steerPivot: THREE.Group;
  spinGroup: THREE.Group;
  caliper: THREE.Mesh;
  restLocalPos: THREE.Vector3;
  isFront: boolean;
}

export interface RealisticCarModel {
  root: THREE.Group;
  bodyTiltGroup: THREE.Group;
  wheels: VehicleWheelAssembly[];
  steeringWheel: THREE.Group;
  headlights: THREE.Mesh[];
  taillights: THREE.Mesh[];
  headlightSpotLeft: THREE.SpotLight;
  headlightSpotRight: THREE.SpotLight;
  bodyMaterial: THREE.MeshPhysicalMaterial;
  contactShadow: THREE.Mesh;
}

export interface CarOptions {
  paintColor?: number;
  isSoftwareGl?: boolean;
}

function createWheelAssembly(
  isFront: boolean,
  side: -1 | 1,
  tireMat: THREE.Material,
  rimMat: THREE.Material,
  brakeMat: THREE.Material,
  caliperMat: THREE.Material
): VehicleWheelAssembly {
  const steerPivot = new THREE.Group();
  const spinGroup = new THREE.Group();
  steerPivot.add(spinGroup);

  // Sculpted tire profile via LatheGeometry (outer radius 0.35m, width 0.24m)
  const tireProfile: Array<[number, number]> = [
    [0.21, -0.11],
    [0.31, -0.12],
    [0.35, -0.09],
    [0.355, 0.0],
    [0.35, 0.09],
    [0.31, 0.12],
    [0.21, 0.11],
  ];
  const tireGeom = createLatheProfile(tireProfile, 26);
  tireGeom.rotateZ(Math.PI / 2);
  const tire = new THREE.Mesh(tireGeom, tireMat);
  tire.castShadow = true;
  spinGroup.add(tire);

  // Metallic wheel barrel + hub
  const barrelGeom = new THREE.CylinderGeometry(0.215, 0.215, 0.2, 22, 1, true);
  barrelGeom.rotateZ(Math.PI / 2);
  const barrel = new THREE.Mesh(barrelGeom, rimMat);
  spinGroup.add(barrel);

  const hubGeom = new THREE.CylinderGeometry(0.058, 0.068, 0.21, 14);
  hubGeom.rotateZ(Math.PI / 2);
  const hub = new THREE.Mesh(hubGeom, rimMat);
  spinGroup.add(hub);

  // 5-Spoke Alloy Rim
  const spokeGeom = createBeveledBox(0.032, 0.18, 0.024, 0.004, 1);
  for (let i = 0; i < 5; i++) {
    const spoke = new THREE.Mesh(spokeGeom, rimMat);
    const angle = (i / 5) * Math.PI * 2;
    spoke.position.set(side * 0.092, Math.cos(angle) * 0.11, Math.sin(angle) * 0.11);
    spoke.rotation.x = angle;
    spinGroup.add(spoke);
  }

  // Brake Rotor (rotates with wheel) & Caliper (stays fixed on steerPivot)
  const rotorGeom = new THREE.CylinderGeometry(0.165, 0.165, 0.024, 20);
  rotorGeom.rotateZ(Math.PI / 2);
  const rotor = new THREE.Mesh(rotorGeom, brakeMat);
  rotor.position.x = side * 0.04;
  spinGroup.add(rotor);

  const caliperGeom = createBeveledBox(0.045, 0.09, 0.065, 0.006, 1);
  const caliper = new THREE.Mesh(caliperGeom, caliperMat);
  caliper.position.set(side * 0.04, 0.08, isFront ? -0.105 : 0.105);
  steerPivot.add(caliper);

  return {
    steerPivot,
    spinGroup,
    caliper,
    restLocalPos: new THREE.Vector3(),
    isFront,
  };
}

/**
 * Procedurally constructs a realistic sports-utility coupe with full exterior & interior.
 */
export function createRealisticCar(options: CarOptions = {}): RealisticCarModel {
  const isSoftwareGl = options.isSoftwareGl ?? false;
  const paintColor = options.paintColor ?? 0xd94826;

  const root = new THREE.Group();
  root.name = 'ProceduralVehicle';

  const bodyTiltGroup = new THREE.Group();
  bodyTiltGroup.position.set(0, 0.35, 0);
  root.add(bodyTiltGroup);

  // Materials
  const brushedMetalTex = createBrushedMetalTexture();
  const bodyMaterial = new THREE.MeshPhysicalMaterial({
    color: paintColor,
    metalness: 0.72,
    roughness: 0.24,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
  });

  const carbonTrimMat = new THREE.MeshStandardMaterial({
    color: 0x161922,
    roughness: 0.62,
    metalness: 0.22,
  });

  const interiorLeatherMat = new THREE.MeshStandardMaterial({
    color: 0x1e222b,
    roughness: 0.76,
    metalness: 0.05,
  });

  const chromeMat = new THREE.MeshPhysicalMaterial({
    color: 0xe2e8f0,
    map: brushedMetalTex,
    metalness: 0.94,
    roughness: 0.16,
    anisotropy: 0.75,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x93c5fd,
    metalness: 0.05,
    roughness: 0.05,
    transmission: isSoftwareGl ? 0 : 0.82,
    transparent: true,
    opacity: isSoftwareGl ? 0.38 : 0.95,
    ior: 1.5,
    thickness: 0.12,
    clearcoat: 1.0,
    depthWrite: false,
  });

  const tireMat = new THREE.MeshStandardMaterial({ color: 0x17191d, roughness: 0.88, metalness: 0.04 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, map: brushedMetalTex, metalness: 0.9, roughness: 0.22 });
  const brakeMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.85, roughness: 0.38 });
  const caliperMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, metalness: 0.4, roughness: 0.3 });

  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xfff4d4,
    emissiveIntensity: 1.8,
    roughness: 0.1,
  });

  const taillightMat = new THREE.MeshStandardMaterial({
    color: 0x7f1d1d,
    emissive: 0xef4444,
    emissiveIntensity: 1.4,
    roughness: 0.2,
  });

  // 1. Lower Chassis Tub & Floorpan
  const floorPan = new THREE.Mesh(createBeveledBox(1.82, 0.14, 4.18, 0.03, 2), carbonTrimMat);
  floorPan.position.set(0, 0.14, 0);
  floorPan.castShadow = true;
  floorPan.receiveShadow = true;
  bodyTiltGroup.add(floorPan);

  // Side Skirts
  for (const side of [-1, 1]) {
    const skirt = new THREE.Mesh(createBeveledBox(0.14, 0.15, 2.35, 0.025, 2), carbonTrimMat);
    skirt.position.set(side * 0.93, 0.16, 0);
    skirt.castShadow = true;
    bodyTiltGroup.add(skirt);
  }

  // 2. Sculpted Body Panels (Front Hood, Fenders, Doors, Rear Quarter, Trunk)
  // Front Hood (sloped downward toward nose +Z)
  const hood = new THREE.Mesh(createBeveledBox(1.78, 0.18, 1.38, 0.05, 3), bodyMaterial);
  hood.position.set(0, 0.56, 1.35);
  hood.rotation.x = 0.085;
  hood.castShadow = true;
  hood.receiveShadow = true;
  bodyTiltGroup.add(hood);

  // Hood Power Dome / Intake Vent
  const vent = new THREE.Mesh(createBeveledBox(0.68, 0.05, 0.45, 0.015, 2), carbonTrimMat);
  vent.position.set(0, 0.65, 1.15);
  vent.rotation.x = 0.085;
  bodyTiltGroup.add(vent);

  // Left & Right Sculpted Doors & Quarter Panels
  for (const side of [-1, 1]) {
    const door = new THREE.Mesh(createBeveledBox(0.14, 0.54, 1.65, 0.035, 2), bodyMaterial);
    door.position.set(side * 0.9, 0.45, 0.02);
    door.castShadow = true;
    door.receiveShadow = true;
    bodyTiltGroup.add(door);

    // Door Handle
    const handle = new THREE.Mesh(createBeveledBox(0.04, 0.032, 0.16, 0.008, 1), chromeMat);
    handle.position.set(side * 0.98, 0.56, -0.18);
    bodyTiltGroup.add(handle);

    // Side Mirror (arm + sculpted housing)
    const mirrorArm = new THREE.Mesh(createBeveledBox(0.12, 0.035, 0.045, 0.008, 1), carbonTrimMat);
    mirrorArm.position.set(side * 0.96, 0.74, 0.55);
    bodyTiltGroup.add(mirrorArm);

    const mirrorCap = new THREE.Mesh(createBeveledBox(0.16, 0.09, 0.09, 0.025, 2), bodyMaterial);
    mirrorCap.position.set(side * 1.05, 0.76, 0.52);
    bodyTiltGroup.add(mirrorCap);

    // Wheel Arch Flares (Front & Rear)
    for (const zPos of [1.34, -1.32]) {
      const archGeom = new THREE.TorusGeometry(0.42, 0.065, 8, 16, Math.PI);
      archGeom.rotateY(Math.PI / 2);
      const arch = new THREE.Mesh(archGeom, bodyMaterial);
      arch.position.set(side * 0.92, 0.18, zPos);
      arch.castShadow = true;
      bodyTiltGroup.add(arch);
    }

    // Front & Rear Corner Fenders
    const frontFender = new THREE.Mesh(createBeveledBox(0.24, 0.44, 0.65, 0.04, 2), bodyMaterial);
    frontFender.position.set(side * 0.84, 0.42, 1.72);
    frontFender.castShadow = true;
    bodyTiltGroup.add(frontFender);

    const rearQuarter = new THREE.Mesh(createBeveledBox(0.24, 0.52, 0.76, 0.04, 2), bodyMaterial);
    rearQuarter.position.set(side * 0.84, 0.48, -1.66);
    rearQuarter.castShadow = true;
    bodyTiltGroup.add(rearQuarter);
  }

  // Rear Deck / Trunk + Spoiler Lip
  const trunk = new THREE.Mesh(createBeveledBox(1.76, 0.24, 0.92, 0.045, 2), bodyMaterial);
  trunk.position.set(0, 0.62, -1.64);
  trunk.rotation.x = -0.05;
  trunk.castShadow = true;
  bodyTiltGroup.add(trunk);

  const spoiler = new THREE.Mesh(createBeveledBox(1.66, 0.045, 0.18, 0.012, 2), carbonTrimMat);
  spoiler.position.set(0, 0.77, -2.02);
  spoiler.rotation.x = 0.15;
  bodyTiltGroup.add(spoiler);

  // 3. Cabin Pillars, Roof & Transmissive Glass
  const roof = new THREE.Mesh(createBeveledBox(1.44, 0.075, 1.52, 0.03, 2), bodyMaterial);
  roof.position.set(0, 1.16, -0.22);
  roof.castShadow = true;
  bodyTiltGroup.add(roof);

  // A-Pillars & C-Pillars
  for (const side of [-1, 1]) {
    const aPillar = new THREE.Mesh(createBeveledBox(0.07, 0.56, 0.08, 0.015, 1), carbonTrimMat);
    aPillar.position.set(side * 0.73, 0.92, 0.66);
    aPillar.rotation.x = -0.62;
    aPillar.rotation.z = side * 0.15;
    bodyTiltGroup.add(aPillar);

    const bPillar = new THREE.Mesh(createBeveledBox(0.06, 0.46, 0.09, 0.01, 1), carbonTrimMat);
    bPillar.position.set(side * 0.78, 0.92, -0.18);
    bPillar.rotation.z = side * 0.14;
    bodyTiltGroup.add(bPillar);

    const cPillar = new THREE.Mesh(createBeveledBox(0.08, 0.56, 0.12, 0.015, 1), bodyMaterial);
    cPillar.position.set(side * 0.74, 0.92, -1.04);
    cPillar.rotation.x = 0.68;
    cPillar.rotation.z = side * 0.15;
    bodyTiltGroup.add(cPillar);

    // Side Windows
    const sideGlass = new THREE.Mesh(new THREE.PlaneGeometry(1.42, 0.42), glassMat);
    sideGlass.position.set(side * 0.78, 0.92, -0.22);
    sideGlass.rotation.y = side * Math.PI * 0.5;
    sideGlass.rotation.x = side * 0.14;
    sideGlass.renderOrder = 4;
    bodyTiltGroup.add(sideGlass);
  }

  // Windshield & Rear Window
  const windshield = new THREE.Mesh(new THREE.PlaneGeometry(1.44, 0.68), glassMat);
  windshield.position.set(0, 0.92, 0.66);
  windshield.rotation.x = -0.94;
  windshield.renderOrder = 4;
  bodyTiltGroup.add(windshield);

  const rearGlass = new THREE.Mesh(new THREE.PlaneGeometry(1.38, 0.62), glassMat);
  rearGlass.position.set(0, 0.92, -1.06);
  rearGlass.rotation.x = -Math.PI + 0.98;
  rearGlass.renderOrder = 4;
  bodyTiltGroup.add(rearGlass);

  // 4. Bumpers, Grille, Exhausts, Headlights & Taillights
  const frontBumper = new THREE.Mesh(createBeveledBox(1.86, 0.28, 0.24, 0.04, 2), carbonTrimMat);
  frontBumper.position.set(0, 0.28, 2.08);
  frontBumper.castShadow = true;
  bodyTiltGroup.add(frontBumper);

  const grille = new THREE.Mesh(createBeveledBox(0.95, 0.18, 0.08, 0.015, 1), chromeMat);
  grille.position.set(0, 0.36, 2.12);
  bodyTiltGroup.add(grille);

  const rearBumper = new THREE.Mesh(createBeveledBox(1.86, 0.30, 0.24, 0.04, 2), carbonTrimMat);
  rearBumper.position.set(0, 0.29, -2.08);
  rearBumper.castShadow = true;
  bodyTiltGroup.add(rearBumper);

  // Exhaust tips
  for (const side of [-1, 1]) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.16, 12), chromeMat);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(side * 0.56, 0.18, -2.18);
    bodyTiltGroup.add(pipe);
  }

  // Headlights + Taillights + Spotlights
  const headlights: THREE.Mesh[] = [];
  const taillights: THREE.Mesh[] = [];
  for (const side of [-1, 1]) {
    const hl = new THREE.Mesh(createBeveledBox(0.28, 0.09, 0.08, 0.02, 1), headlightMat);
    hl.position.set(side * 0.66, 0.48, 2.08);
    hl.rotation.y = side * -0.18;
    bodyTiltGroup.add(hl);
    headlights.push(hl);

    const tl = new THREE.Mesh(createBeveledBox(0.34, 0.08, 0.08, 0.015, 1), taillightMat);
    tl.position.set(side * 0.64, 0.58, -2.09);
    bodyTiltGroup.add(tl);
    taillights.push(tl);
  }

  const headlightSpotLeft = new THREE.SpotLight(0xfff5d6, 0, 26, Math.PI / 5, 0.55, 1.5);
  headlightSpotLeft.position.set(-0.65, 0.5, 2.15);
  headlightSpotLeft.target.position.set(-0.5, 0.0, 12);
  bodyTiltGroup.add(headlightSpotLeft);
  bodyTiltGroup.add(headlightSpotLeft.target);

  const headlightSpotRight = new THREE.SpotLight(0xfff5d6, 0, 26, Math.PI / 5, 0.55, 1.5);
  headlightSpotRight.position.set(0.65, 0.5, 2.15);
  headlightSpotRight.target.position.set(0.5, 0.0, 12);
  bodyTiltGroup.add(headlightSpotRight);
  bodyTiltGroup.add(headlightSpotRight.target);

  // 5. Full Car Interior (Dashboard, Steering Wheel, Seats, Console, Shifter, Pedals, Mirror)
  const dash = new THREE.Mesh(createBeveledBox(1.52, 0.24, 0.46, 0.03, 2), interiorLeatherMat);
  dash.position.set(0, 0.64, 0.54);
  bodyTiltGroup.add(dash);

  const gaugeMat = new THREE.MeshStandardMaterial({
    map: createDashboardTexture(),
    emissive: 0x38bdf8,
    emissiveMap: createDashboardTexture(),
    emissiveIntensity: 0.7,
    roughness: 0.25,
  });
  const gaugePanel = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.14), gaugeMat);
  gaugePanel.position.set(-0.36, 0.70, 0.30);
  gaugePanel.rotation.y = Math.PI;
  bodyTiltGroup.add(gaugePanel);

  // Steering Wheel (left-hand drive at x = -0.36)
  const steeringWheel = new THREE.Group();
  steeringWheel.position.set(-0.36, 0.68, 0.24);
  steeringWheel.rotation.x = -0.36;
  const swRim = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.022, 10, 24), interiorLeatherMat);
  steeringWheel.add(swRim);
  const swHub = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.04, 12), chromeMat);
  swHub.rotation.x = Math.PI / 2;
  steeringWheel.add(swHub);
  for (const ang of [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3]) {
    const sp = new THREE.Mesh(createBeveledBox(0.024, 0.13, 0.018, 0.004, 1), chromeMat);
    sp.position.set(Math.sin(ang) * 0.075, Math.cos(ang) * 0.075, 0);
    sp.rotation.z = -ang;
    steeringWheel.add(sp);
  }
  bodyTiltGroup.add(steeringWheel);

  // Center Console + Gear Shifter
  const consoleBox = new THREE.Mesh(createBeveledBox(0.24, 0.22, 1.35, 0.02, 2), interiorLeatherMat);
  consoleBox.position.set(0, 0.32, -0.05);
  bodyTiltGroup.add(consoleBox);

  const shifterStem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.14, 8), chromeMat);
  shifterStem.position.set(0, 0.49, 0.14);
  shifterStem.rotation.x = 0.15;
  bodyTiltGroup.add(shifterStem);

  const shifterKnob = new THREE.Mesh(new THREE.SphereGeometry(0.028, 10, 10), bodyMaterial);
  shifterKnob.position.set(0, 0.56, 0.16);
  bodyTiltGroup.add(shifterKnob);

  // Pedals
  for (const px of [-0.46, -0.34, -0.24]) {
    const pedal = new THREE.Mesh(createBeveledBox(0.055, 0.09, 0.018, 0.004, 1), chromeMat);
    pedal.position.set(px, 0.28, 0.56);
    pedal.rotation.x = 0.45;
    bodyTiltGroup.add(pedal);
  }

  // Rearview Mirror
  const rvm = new THREE.Mesh(createBeveledBox(0.20, 0.055, 0.03, 0.008, 1), carbonTrimMat);
  rvm.position.set(0, 1.04, 0.38);
  bodyTiltGroup.add(rvm);

  // 2 Bucket Seats
  for (const sx of [-0.38, 0.38]) {
    const seatBase = new THREE.Mesh(createBeveledBox(0.46, 0.11, 0.48, 0.03, 2), interiorLeatherMat);
    seatBase.position.set(sx, 0.30, -0.24);
    bodyTiltGroup.add(seatBase);

    const seatBack = new THREE.Mesh(createBeveledBox(0.44, 0.58, 0.11, 0.03, 2), interiorLeatherMat);
    seatBack.position.set(sx, 0.60, -0.46);
    seatBack.rotation.x = -0.18;
    bodyTiltGroup.add(seatBack);

    const headrest = new THREE.Mesh(createBeveledBox(0.22, 0.16, 0.09, 0.025, 2), interiorLeatherMat);
    headrest.position.set(sx, 0.94, -0.52);
    bodyTiltGroup.add(headrest);
  }

  // 6. Four Wheel Assemblies
  const wheelCoords: Array<{ x: number; z: number; isFront: boolean; side: -1 | 1 }> = [
    { x: -0.92, z: 1.34, isFront: true, side: -1 },
    { x: 0.92, z: 1.34, isFront: true, side: 1 },
    { x: -0.92, z: -1.32, isFront: false, side: -1 },
    { x: 0.92, z: -1.32, isFront: false, side: 1 },
  ];

  const wheels: VehicleWheelAssembly[] = [];
  for (const wc of wheelCoords) {
    const w = createWheelAssembly(wc.isFront, wc.side, tireMat, rimMat, brakeMat, caliperMat);
    w.restLocalPos.set(wc.x, 0.35, wc.z);
    w.steerPivot.position.copy(w.restLocalPos);
    root.add(w.steerPivot);
    wheels.push(w);
  }

  // 7. Grounded Contact Shadow
  const shadowMat = new THREE.MeshBasicMaterial({
    map: createContactShadowTexture(),
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  const contactShadow = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 5.1), shadowMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.set(0, 0.025, 0);
  root.add(contactShadow);

  return {
    root,
    bodyTiltGroup,
    wheels,
    steeringWheel,
    headlights,
    taillights,
    headlightSpotLeft,
    headlightSpotRight,
    bodyMaterial,
    contactShadow,
  };
}

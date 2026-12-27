import * as THREE from 'three';
import {
  AccessoryId,
  CharacterGender,
  HairStyleId,
  PantsStyleId,
  ShoeStyleId,
  SkinFinish,
  TopStyleId,
} from '../core/types';
import {
  createBeveledBox,
  createTubeFromPoints,
  deformGeometry,
  mergeStaticGeometries,
} from './GeometryBuilder';
import { createFabricTextureSet, createSkinTexture } from './ProceduralTexture';

export interface HumanAppearance {
  gender?: CharacterGender;
  hairStyle?: HairStyleId;
  hairColor?: number;
  eyeColor?: number;
  skinColor?: number;
  skinFinish?: SkinFinish;
  topStyle?: TopStyleId;
  shirtColor?: number;
  jacketColor?: number;
  pantsStyle?: PantsStyleId;
  pantsColor?: number;
  shoeStyle?: ShoeStyleId;
  shoeColor?: number;
  accessory?: AccessoryId;
  hasJacket?: boolean;
  heightScale?: number;
}

export interface HumanBones {
  hips: THREE.Bone;
  spine: THREE.Bone;
  chest: THREE.Bone;
  neck: THREE.Bone;
  head: THREE.Bone;
  leftShoulder: THREE.Bone;
  leftArm: THREE.Bone;
  leftForeArm: THREE.Bone;
  leftHand: THREE.Bone;
  rightShoulder: THREE.Bone;
  rightArm: THREE.Bone;
  rightForeArm: THREE.Bone;
  rightHand: THREE.Bone;
  leftUpLeg: THREE.Bone;
  leftLeg: THREE.Bone;
  leftFoot: THREE.Bone;
  rightUpLeg: THREE.Bone;
  rightLeg: THREE.Bone;
  rightFoot: THREE.Bone;
}

export interface DetailedHumanResult {
  root: THREE.Group;
  skinnedMesh: THREE.SkinnedMesh;
  skeleton: THREE.Skeleton;
  bones: HumanBones;
  eyelids: THREE.Mesh[];
  headGroup: THREE.Group;
}

interface SkinnedPartSpec {
  geom: THREE.BufferGeometry;
  materialIndex: number;
  weightFn: (x: number, y: number, z: number) => Array<[number, number]>;
}

function createLoftedLimbGeometry(
  rings: Array<{ y: number; rx: number; rz: number; offsetX?: number; offsetZ?: number }>,
  radialSegs = 14
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r < rings.length; r++) {
    const ring = rings[r];
    const v = r / (rings.length - 1);
    const ox = ring.offsetX ?? 0;
    const oz = ring.offsetZ ?? 0;
    for (let s = 0; s <= radialSegs; s++) {
      const u = s / radialSegs;
      const theta = u * Math.PI * 2;
      const x = ox + Math.cos(theta) * ring.rx;
      const z = oz + Math.sin(theta) * ring.rz;
      positions.push(x, ring.y, z);
      uvs.push(u, v);
    }
  }

  const stride = radialSegs + 1;
  for (let r = 0; r < rings.length - 1; r++) {
    for (let s = 0; s < radialSegs; s++) {
      const a = r * stride + s;
      const b = a + 1;
      const c = (r + 1) * stride + s;
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

function createHairStyleGroup(
  style: HairStyleId,
  hairMat: THREE.Material
): THREE.Group {
  const hairGroup = new THREE.Group();
  hairGroup.name = `Hair_${style}`;

  if (style === 'buzz_taper') {
    const cap = new THREE.SphereGeometry(0.109, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.56);
    deformGeometry(cap, (x, y, z) => [x * 1.01, y * 1.15 + 0.114, z * 1.07 - 0.008]);
    const mesh = new THREE.Mesh(cap, hairMat);
    mesh.castShadow = true;
    hairGroup.add(mesh);
    return hairGroup;
  }

  // Base crown shared across styled hairdos
  const capGeom = new THREE.SphereGeometry(0.113, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.63);
  deformGeometry(capGeom, (x, y, z) => [x * 1.03, y * 1.16 + 0.116, z * 1.1 - 0.012]);
  const capMesh = new THREE.Mesh(capGeom, hairMat);
  capMesh.castShadow = true;
  hairGroup.add(capMesh);

  if (style === 'short_crop') {
    const frontCrop = new THREE.Mesh(createBeveledBox(0.138, 0.036, 0.052, 0.012, 2), hairMat);
    frontCrop.position.set(0, 0.194, 0.068);
    frontCrop.rotation.x = 0.28;
    hairGroup.add(frontCrop);
  } else if (style === 'swept_tech') {
    const sweep = new THREE.Mesh(createBeveledBox(0.145, 0.048, 0.072, 0.015, 2), hairMat);
    sweep.position.set(0.012, 0.198, 0.062);
    sweep.rotation.set(0.24, -0.14, -0.16);
    sweep.castShadow = true;
    hairGroup.add(sweep);

    const crest = new THREE.Mesh(createBeveledBox(0.09, 0.038, 0.14, 0.014, 2), hairMat);
    crest.position.set(-0.008, 0.222, 0.005);
    crest.rotation.z = 0.12;
    hairGroup.add(crest);
  } else if (style === 'cyber_bob') {
    const bangs = new THREE.Mesh(createBeveledBox(0.15, 0.042, 0.054, 0.012, 2), hairMat);
    bangs.position.set(0, 0.192, 0.068);
    bangs.rotation.x = 0.22;
    hairGroup.add(bangs);

    for (const side of [-1, 1]) {
      const sideLock = new THREE.Mesh(createBeveledBox(0.036, 0.145, 0.115, 0.012, 2), hairMat);
      sideLock.position.set(side * 0.104, 0.112, -0.006);
      sideLock.rotation.z = side * -0.08;
      sideLock.castShadow = true;
      hairGroup.add(sideLock);
    }
    const backBob = new THREE.Mesh(createBeveledBox(0.175, 0.14, 0.055, 0.014, 2), hairMat);
    backBob.position.set(0, 0.11, -0.088);
    backBob.castShadow = true;
    hairGroup.add(backBob);
  } else if (style === 'shoulder_wave') {
    for (const side of [-1, 1]) {
      const waveCurve = createTubeFromPoints(
        [
          new THREE.Vector3(side * 0.075, 0.195, 0.03),
          new THREE.Vector3(side * 0.118, 0.13, 0.015),
          new THREE.Vector3(side * 0.122, 0.04, -0.01),
          new THREE.Vector3(side * 0.112, -0.045, -0.015),
        ],
        0.026,
        14,
        7,
        false
      );
      const lock = new THREE.Mesh(waveCurve, hairMat);
      lock.castShadow = true;
      hairGroup.add(lock);
    }
    for (let i = -2; i <= 2; i++) {
      const backStrand = createTubeFromPoints(
        [
          new THREE.Vector3(i * 0.034, 0.19, -0.06),
          new THREE.Vector3(i * 0.04, 0.09, -0.108),
          new THREE.Vector3(i * 0.044, -0.04, -0.095),
        ],
        0.028,
        12,
        7,
        false
      );
      const strandMesh = new THREE.Mesh(backStrand, hairMat);
      strandMesh.castShadow = true;
      hairGroup.add(strandMesh);
    }
  } else if (style === 'high_ponytail') {
    const tieMat = new THREE.MeshStandardMaterial({ color: 0x06b6d4, roughness: 0.3, metalness: 0.5 });
    const tie = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.008, 8, 14), tieMat);
    tie.position.set(0, 0.168, -0.108);
    tie.rotation.x = Math.PI * 0.32;
    hairGroup.add(tie);

    const tailGeom = createTubeFromPoints(
      [
        new THREE.Vector3(0, 0.168, -0.11),
        new THREE.Vector3(0, 0.155, -0.175),
        new THREE.Vector3(0, 0.055, -0.195),
        new THREE.Vector3(0, -0.045, -0.175),
      ],
      0.032,
      14,
      8,
      false
    );
    deformGeometry(tailGeom, (x, y, z) => {
      const taper = THREE.MathUtils.clamp((y + 0.06) / 0.24, 0.45, 1.05);
      return [x * taper, y, z];
    });
    const tail = new THREE.Mesh(tailGeom, hairMat);
    tail.castShadow = true;
    hairGroup.add(tail);

    const frontPart = new THREE.Mesh(createBeveledBox(0.132, 0.034, 0.045, 0.01, 2), hairMat);
    frontPart.position.set(0, 0.192, 0.065);
    frontPart.rotation.x = 0.25;
    hairGroup.add(frontPart);
  }

  return hairGroup;
}

/**
 * Builds the articulated head group with gender-aware cranium/jaw sculpting,
 * eyes, blinking eyelids, eyebrows, nose, ears, lips, hairstyle, and head accessories.
 */
export function createRealisticHead(
  skinMat: THREE.Material,
  hairColor: number,
  options: {
    gender?: CharacterGender;
    hairStyle?: HairStyleId;
    eyeColor?: number;
    accessory?: AccessoryId;
  } = {}
): { headGroup: THREE.Group; eyelids: THREE.Mesh[] } {
  const gender = options.gender ?? 'male';
  const isFemale = gender === 'female';
  const hairStyle = options.hairStyle ?? (isFemale ? 'high_ponytail' : 'swept_tech');
  const eyeColor = options.eyeColor ?? 0x3b6e8c;
  const accessory = options.accessory ?? 'none';

  const headGroup = new THREE.Group();
  headGroup.name = 'HeadGeometryGroup';

  // Gender-sculpted cranium, jaw, chin, cheekbones & brow
  const craniumGeom = new THREE.SphereGeometry(0.105, 22, 18);
  deformGeometry(craniumGeom, (x, y, z) => {
    let sx = x * (isFemale ? 0.94 : 1.0);
    let sy = y * (isFemale ? 1.15 : 1.18);
    let sz = z * (isFemale ? 1.05 : 1.08);
    if (y < 0) {
      const t = Math.min(1, -y / 0.105);
      sx *= 1.0 - t * (isFemale ? 0.44 : 0.34);
      if (z > 0) {
        sz += t * (isFemale ? 0.014 : 0.019);
      }
      sy -= t * 0.012;
    }
    if (!isFemale && y > 0.01 && y < 0.05 && z > 0.06) {
      sz += 0.009;
    }
    if (y > -0.02 && y < 0.02 && z > 0.03 && Math.abs(x) > 0.032) {
      sx *= isFemale ? 1.08 : 1.05;
      sz += isFemale ? 0.008 : 0.005;
    }
    return [sx, sy + 0.11, sz];
  });
  const craniumMesh = new THREE.Mesh(craniumGeom, skinMat);
  craniumMesh.castShadow = true;
  headGroup.add(craniumMesh);

  // Sculpted Nose
  const noseGeom = new THREE.ConeGeometry(isFemale ? 0.015 : 0.018, 0.046, 8);
  noseGeom.rotateX(Math.PI * 0.42);
  deformGeometry(noseGeom, (x, y, z) => [x * (isFemale ? 0.78 : 0.88), y, z * 0.9]);
  const nose = new THREE.Mesh(noseGeom, skinMat);
  nose.position.set(0, 0.105, 0.104);
  headGroup.add(nose);

  // Ears
  const earGeom = new THREE.TorusGeometry(0.016, 0.0065, 6, 12);
  earGeom.scale(0.65, 1.25, 0.7);
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(earGeom, skinMat);
    ear.position.set(side * (isFemale ? 0.097 : 0.102), 0.108, -0.006);
    ear.rotation.y = side * Math.PI * 0.44;
    headGroup.add(ear);
  }

  // Eyes & Eyelids
  const scleraMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.2, metalness: 0.05 });
  const irisMat = new THREE.MeshStandardMaterial({ color: eyeColor, roughness: 0.15, metalness: 0.1 });
  const pupilMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.1 });
  const hairMat = new THREE.MeshStandardMaterial({ color: hairColor, roughness: 0.74, metalness: 0.06 });
  const lipMat = new THREE.MeshStandardMaterial({
    color: isFemale ? 0xc06b6b : 0xb46d64,
    roughness: isFemale ? 0.42 : 0.54,
  });

  const eyeGeom = new THREE.SphereGeometry(0.014, 12, 10);
  const irisGeom = new THREE.SphereGeometry(0.008, 10, 8);
  const pupilGeom = new THREE.SphereGeometry(0.0045, 8, 8);
  const eyelidGeom = new THREE.SphereGeometry(0.0155, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.52);
  const eyelids: THREE.Mesh[] = [];

  for (const side of [-1, 1]) {
    const ex = side * (isFemale ? 0.034 : 0.036);
    const ey = 0.122;
    const ez = 0.086;

    const sclera = new THREE.Mesh(eyeGeom, scleraMat);
    sclera.position.set(ex, ey, ez);
    headGroup.add(sclera);

    const iris = new THREE.Mesh(irisGeom, irisMat);
    iris.position.set(ex, ey, ez + 0.009);
    headGroup.add(iris);

    const pupil = new THREE.Mesh(pupilGeom, pupilMat);
    pupil.position.set(ex, ey, ez + 0.012);
    headGroup.add(pupil);

    const eyelid = new THREE.Mesh(eyelidGeom, skinMat);
    eyelid.position.set(ex, ey, ez);
    eyelid.rotation.x = -0.35;
    headGroup.add(eyelid);
    eyelids.push(eyelid);

    const browGeom = createBeveledBox(isFemale ? 0.032 : 0.035, isFemale ? 0.006 : 0.0085, 0.012, 0.0025, 1);
    const brow = new THREE.Mesh(browGeom, hairMat);
    brow.position.set(ex, ey + (isFemale ? 0.023 : 0.021), ez + 0.011);
    brow.rotation.z = side * (isFemale ? -0.13 : -0.07);
    headGroup.add(brow);
  }

  // Mouth / Lips
  const upperLip = new THREE.Mesh(
    createBeveledBox(isFemale ? 0.033 : 0.036, isFemale ? 0.0085 : 0.0075, 0.014, 0.003, 1),
    lipMat
  );
  upperLip.position.set(0, 0.068, 0.093);
  headGroup.add(upperLip);

  const lowerLip = new THREE.Mesh(
    createBeveledBox(isFemale ? 0.031 : 0.033, isFemale ? 0.009 : 0.0075, 0.013, 0.003, 1),
    lipMat
  );
  lowerLip.position.set(0, 0.061, 0.09);
  headGroup.add(lowerLip);

  // Hairstyle
  headGroup.add(createHairStyleGroup(hairStyle, hairMat));

  // Head-mounted Accessories
  if (accessory === 'visor_glasses') {
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.25, metalness: 0.85 });
    const lensMat = new THREE.MeshPhysicalMaterial({
      color: 0x06b6d4,
      emissive: 0x0891b2,
      emissiveIntensity: 0.35,
      transparent: true,
      opacity: 0.72,
      roughness: 0.08,
      metalness: 0.2,
      clearcoat: 1.0,
    });
    const visorShield = new THREE.Mesh(createBeveledBox(0.142, 0.034, 0.016, 0.004, 1), lensMat);
    visorShield.position.set(0, 0.123, 0.106);
    headGroup.add(visorShield);

    const bridge = new THREE.Mesh(createBeveledBox(0.15, 0.008, 0.018, 0.002, 1), frameMat);
    bridge.position.set(0, 0.138, 0.104);
    headGroup.add(bridge);

    for (const side of [-1, 1]) {
      const temple = new THREE.Mesh(createBeveledBox(0.008, 0.01, 0.11, 0.002, 1), frameMat);
      temple.position.set(side * 0.076, 0.134, 0.052);
      headGroup.add(temple);
    }
  } else if (accessory === 'tech_headphones') {
    const bandMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.32, metalness: 0.75 });
    const glowMat = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x06b6d4,
      emissiveIntensity: 1.2,
      roughness: 0.2,
    });
    const arch = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.011, 8, 22, Math.PI), bandMat);
    arch.position.set(0, 0.125, -0.005);
    headGroup.add(arch);

    for (const side of [-1, 1]) {
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.024, 14), bandMat);
      cup.rotation.z = Math.PI / 2;
      cup.position.set(side * 0.112, 0.11, -0.006);
      headGroup.add(cup);

      const cupRing = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.004, 6, 16), glowMat);
      cupRing.rotation.y = Math.PI / 2;
      cupRing.position.set(side * 0.125, 0.11, -0.006);
      headGroup.add(cupRing);
    }
  } else if (accessory === 'comm_earpiece') {
    const metalMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.25, metalness: 0.85 });
    const ledMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 1.5,
    });
    const unit = new THREE.Mesh(createBeveledBox(0.014, 0.032, 0.022, 0.003, 1), metalMat);
    unit.position.set(0.105, 0.106, -0.004);
    headGroup.add(unit);

    const micBoom = new THREE.Mesh(createBeveledBox(0.006, 0.006, 0.068, 0.002, 1), metalMat);
    micBoom.position.set(0.092, 0.088, 0.035);
    micBoom.rotation.y = -0.35;
    headGroup.add(micBoom);

    const led = new THREE.Mesh(new THREE.SphereGeometry(0.005, 8, 8), ledMat);
    led.position.set(0.112, 0.112, -0.004);
    headGroup.add(led);
  }

  return { headGroup, eyelids };
}

export function createDetailedHands(side: -1 | 1, skinMat: THREE.Material): THREE.Group {
  const handGroup = new THREE.Group();
  handGroup.name = side < 0 ? 'LeftHandDetail' : 'RightHandDetail';

  const palmGeom = createBeveledBox(0.03, 0.076, 0.065, 0.009, 2);
  const palm = new THREE.Mesh(palmGeom, skinMat);
  palm.position.set(0, -0.038, 0);
  palm.castShadow = true;
  handGroup.add(palm);

  const fingerSpecs = [
    { z: 0.023, len: 0.056, r: 0.0068 },
    { z: 0.007, len: 0.062, r: 0.007 },
    { z: -0.008, len: 0.056, r: 0.0066 },
    { z: -0.022, len: 0.044, r: 0.006 },
  ];

  for (const f of fingerSpecs) {
    const prox = new THREE.Mesh(new THREE.CapsuleGeometry(f.r, f.len * 0.45, 4, 6), skinMat);
    prox.position.set(side * -0.003, -0.086, f.z);
    prox.rotation.z = side * 0.14;
    handGroup.add(prox);

    const dist = new THREE.Mesh(new THREE.CapsuleGeometry(f.r * 0.85, f.len * 0.36, 4, 6), skinMat);
    dist.position.set(side * -0.008, -0.114, f.z);
    dist.rotation.z = side * 0.28;
    handGroup.add(dist);
  }

  const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.008, 0.036, 4, 6), skinMat);
  thumb.position.set(side * -0.01, -0.051, 0.041);
  thumb.rotation.x = 0.55;
  thumb.rotation.z = side * 0.25;
  handGroup.add(thumb);

  return handGroup;
}

function createDetailedShoe(shoeColor: number, shoeStyle: ShoeStyleId): THREE.Group {
  const shoe = new THREE.Group();
  const soleMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.85, metalness: 0.08 });
  const upperMat = new THREE.MeshStandardMaterial({ color: shoeColor, roughness: 0.52, metalness: 0.12 });
  const accentMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.45 });

  const isBoot = shoeStyle === 'urban_boots';
  const isSneaker = shoeStyle === 'aero_sneakers';

  const sole = new THREE.Mesh(
    createBeveledBox(0.092, isBoot ? 0.032 : 0.024, 0.23, 0.008, 2),
    isSneaker ? accentMat : soleMat
  );
  sole.position.set(0, -0.056, 0.048);
  sole.castShadow = true;
  shoe.add(sole);

  const upper = new THREE.Mesh(
    createBeveledBox(0.084, isBoot ? 0.095 : 0.058, 0.205, 0.016, 2),
    upperMat
  );
  upper.position.set(0, isBoot ? -0.005 : -0.024, 0.04);
  upper.castShadow = true;
  shoe.add(upper);

  if (isSneaker) {
    const heelClip = new THREE.Mesh(createBeveledBox(0.088, 0.02, 0.055, 0.005, 1), accentMat);
    heelClip.position.set(0, -0.032, -0.038);
    shoe.add(heelClip);
  } else if (isBoot) {
    const collar = new THREE.Mesh(createBeveledBox(0.09, 0.024, 0.105, 0.006, 1), soleMat);
    collar.position.set(0, 0.046, 0.005);
    shoe.add(collar);
  } else {
    const tongueTrim = new THREE.Mesh(createBeveledBox(0.068, 0.012, 0.05, 0.004, 1), accentMat);
    tongueTrim.position.set(0, -0.004, 0.058);
    shoe.add(tongueTrim);
  }

  return shoe;
}

export function createHumanBody(appearance: HumanAppearance): {
  torsoGeom: THREE.BufferGeometry;
  underShirtGeom: THREE.BufferGeometry | null;
  neckGeom: THREE.BufferGeometry;
  leftUpperArmGeom: THREE.BufferGeometry;
  leftForeArmGeom: THREE.BufferGeometry;
  rightUpperArmGeom: THREE.BufferGeometry;
  rightForeArmGeom: THREE.BufferGeometry;
  leftLegGeom: THREE.BufferGeometry;
  rightLegGeom: THREE.BufferGeometry;
} {
  const isFemale = appearance.gender === 'female';
  const topStyle: TopStyleId = appearance.topStyle ?? (appearance.hasJacket === false ? 'fitted_tee' : 'tech_jacket');
  const pantsStyle: PantsStyleId = appearance.pantsStyle ?? 'cargo_slim';

  // Anatomically distinct Male vs Female torso profiles
  const torsoGeom = createLoftedLimbGeometry(
    isFemale
      ? [
          { y: 0.86, rx: 0.148, rz: 0.11 },
          { y: 0.96, rx: 0.162, rz: 0.118 },
          { y: 1.09, rx: 0.116, rz: 0.088 },
          { y: 1.24, rx: 0.15, rz: 0.124, offsetZ: 0.015 },
          { y: 1.38, rx: 0.168, rz: 0.108, offsetZ: 0.005 },
          { y: 1.46, rx: 0.115, rz: 0.084 },
        ]
      : [
          { y: 0.86, rx: 0.142, rz: 0.104 },
          { y: 0.96, rx: 0.148, rz: 0.108 },
          { y: 1.09, rx: 0.136, rz: 0.096 },
          { y: 1.24, rx: 0.17, rz: 0.116, offsetZ: 0.008 },
          { y: 1.38, rx: 0.204, rz: 0.124, offsetZ: 0.005 },
          { y: 1.46, rx: 0.136, rz: 0.095 },
        ],
    18
  );

  // Subtle jacket/vest/hoodie outer thickness vs fitted tee
  if (topStyle !== 'fitted_tee') {
    const bulk = topStyle === 'hoodie' ? 1.065 : topStyle === 'tactical_vest' ? 1.055 : 1.045;
    deformGeometry(torsoGeom, (x, y, z) => {
      if (y > 0.98 && y < 1.44) {
        return [x * bulk, y, z * bulk];
      }
      return [x, y, z];
    });
  }

  // Under-shirt collar / chest V-inset for jackets & vests
  let underShirtGeom: THREE.BufferGeometry | null = null;
  if (topStyle === 'tech_jacket' || topStyle === 'tactical_vest') {
    underShirtGeom = createLoftedLimbGeometry(
      [
        { y: 1.02, rx: 0.068, rz: (isFemale ? 0.128 : 0.122), offsetZ: 0.01 },
        { y: 1.26, rx: 0.072, rz: (isFemale ? 0.134 : 0.126), offsetZ: 0.014 },
        { y: 1.44, rx: 0.068, rz: 0.102, offsetZ: 0.008 },
      ],
      12
    );
  } else if (topStyle === 'hoodie') {
    // Sculpted hoodie collar hood around upper neck/back
    underShirtGeom = createLoftedLimbGeometry(
      [
        { y: 1.41, rx: 0.138, rz: 0.112, offsetZ: -0.012 },
        { y: 1.49, rx: 0.118, rz: 0.108, offsetZ: -0.024 },
      ],
      14
    );
  }

  const neckGeom = createLoftedLimbGeometry(
    [
      { y: 1.45, rx: isFemale ? 0.047 : 0.056, rz: isFemale ? 0.046 : 0.054 },
      { y: 1.52, rx: isFemale ? 0.042 : 0.049, rz: isFemale ? 0.041 : 0.048 },
      { y: 1.58, rx: isFemale ? 0.041 : 0.048, rz: isFemale ? 0.041 : 0.048 },
    ],
    12
  );

  const shoulderX = isFemale ? 0.18 : 0.205;
  const armR = isFemale ? 0.84 : 1.0;

  const makeUpperArm = (side: -1 | 1) =>
    createLoftedLimbGeometry(
      [
        { y: 1.41, rx: 0.056 * armR, rz: 0.056 * armR, offsetX: side * shoulderX },
        { y: 1.26, rx: 0.049 * armR, rz: 0.049 * armR, offsetX: side * (shoulderX + 0.015) },
        { y: 1.15, rx: 0.043 * armR, rz: 0.043 * armR, offsetX: side * (shoulderX + 0.02) },
      ],
      12
    );

  const makeForeArm = (side: -1 | 1) => {
    const bareSkin = topStyle === 'fitted_tee';
    const sleeveBulk = bareSkin ? 0.86 : 1.0;
    return createLoftedLimbGeometry(
      [
        { y: 1.16, rx: 0.042 * armR * sleeveBulk, rz: 0.042 * armR * sleeveBulk, offsetX: side * (shoulderX + 0.02) },
        { y: 1.0, rx: 0.036 * armR * sleeveBulk, rz: 0.036 * armR * sleeveBulk, offsetX: side * (shoulderX + 0.024) },
        { y: 0.87, rx: 0.028 * armR * sleeveBulk, rz: 0.024 * armR * sleeveBulk, offsetX: side * (shoulderX + 0.026) },
      ],
      12
    );
  };

  const hipX = isFemale ? 0.098 : 0.095;
  const ankleMul = pantsStyle === 'athletic_jogger' ? 0.78 : pantsStyle === 'cargo_slim' ? 1.08 : 0.96;
  const thighMul = pantsStyle === 'cargo_slim' ? 1.06 : 1.0;

  const makeLegGeom = (side: -1 | 1) =>
    createLoftedLimbGeometry(
      [
        { y: 0.92, rx: (isFemale ? 0.092 : 0.088) * thighMul, rz: 0.092 * thighMul, offsetX: side * hipX },
        { y: 0.72, rx: 0.076 * thighMul, rz: 0.082 * thighMul, offsetX: side * (hipX + 0.002) },
        { y: 0.51, rx: 0.058, rz: 0.06, offsetX: side * (hipX + 0.002) },
        { y: 0.31, rx: 0.054 * ankleMul, rz: 0.058 * ankleMul, offsetX: side * (hipX + 0.002), offsetZ: -0.005 },
        { y: 0.09, rx: 0.038 * ankleMul, rz: 0.04 * ankleMul, offsetX: side * (hipX + 0.002) },
      ],
      14
    );

  return {
    torsoGeom,
    underShirtGeom,
    neckGeom,
    leftUpperArmGeom: makeUpperArm(-1),
    leftForeArmGeom: makeForeArm(-1),
    rightUpperArmGeom: makeUpperArm(1),
    rightForeArmGeom: makeForeArm(1),
    leftLegGeom: makeLegGeom(-1),
    rightLegGeom: makeLegGeom(1),
  };
}

export function createProceduralClothing(appearance: HumanAppearance) {
  const skinRough =
    appearance.skinFinish === 'matte' ? 0.72 : appearance.skinFinish === 'warm_satin' ? 0.48 : 0.6;

  const skinMat = new THREE.MeshStandardMaterial({
    map: createSkinTexture(appearance.skinColor ?? 0xd9a282),
    roughness: skinRough,
    metalness: 0.02,
  });

  const topStyle: TopStyleId = appearance.topStyle ?? (appearance.hasJacket === false ? 'fitted_tee' : 'tech_jacket');
  const outerHex =
    topStyle === 'fitted_tee'
      ? (appearance.shirtColor ?? appearance.jacketColor ?? 0x243b55)
      : (appearance.jacketColor ?? appearance.shirtColor ?? 0x243b55);
  const jacketTex = createFabricTextureSet(outerHex);
  const jacketMat = new THREE.MeshStandardMaterial({
    map: jacketTex.map,
    normalMap: jacketTex.normalMap,
    roughnessMap: jacketTex.roughnessMap,
    roughness: topStyle === 'tech_jacket' ? 0.64 : 0.78,
    metalness: topStyle === 'tech_jacket' ? 0.14 : 0.05,
  });

  const shirtTex = createFabricTextureSet(appearance.shirtColor ?? 0xe2e8f0);
  const shirtMat = new THREE.MeshStandardMaterial({
    map: shirtTex.map,
    normalMap: shirtTex.normalMap,
    roughnessMap: shirtTex.roughnessMap,
    roughness: 0.82,
    metalness: 0.03,
  });

  const pantsTex = createFabricTextureSet(appearance.pantsColor ?? 0x1f2937);
  const pantsMat = new THREE.MeshStandardMaterial({
    map: pantsTex.map,
    normalMap: pantsTex.normalMap,
    roughnessMap: pantsTex.roughnessMap,
    roughness: appearance.pantsStyle === 'denim_straight' ? 0.88 : 0.82,
    metalness: 0.04,
  });

  return { skinMat, jacketMat, shirtMat, pantsMat };
}

/**
 * Disposes all GPU geometries, materials, and procedural textures under a human root group.
 */
export function disposeDetailedHuman(human: DetailedHumanResult): void {
  const seenGeoms = new Set<THREE.BufferGeometry>();
  const seenMats = new Set<THREE.Material>();
  human.root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry && !seenGeoms.has(mesh.geometry)) {
      seenGeoms.add(mesh.geometry);
      mesh.geometry.dispose();
    }
    const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    for (const m of mats) {
      if (!seenMats.has(m)) {
        seenMats.add(m);
        const std = m as THREE.MeshStandardMaterial;
        std.map?.dispose();
        std.normalMap?.dispose();
        std.roughnessMap?.dispose();
        m.dispose();
      }
    }
  });
}

/**
 * Generates a full SkinnedMesh procedural human (Male or Female) with 19-bone skeleton,
 * detailed face/hair, customized clothing, hands, shoes, and accessories.
 */
export function createDetailedHuman(appearance: HumanAppearance = {}): DetailedHumanResult {
  const root = new THREE.Group();
  root.name = 'ProceduralHuman';

  const isFemale = appearance.gender === 'female';
  const topStyle: TopStyleId = appearance.topStyle ?? (appearance.hasJacket === false ? 'fitted_tee' : 'tech_jacket');
  const shoeStyle: ShoeStyleId = appearance.shoeStyle ?? 'aero_sneakers';
  const accessory: AccessoryId = appearance.accessory ?? 'none';

  // 1. Build Unified 19-Bone Skeleton (compatible across Male & Female rigs)
  const hips = new THREE.Bone();
  hips.name = 'Hips';
  hips.position.set(0, 0.94, 0);

  const spine = new THREE.Bone();
  spine.name = 'Spine';
  spine.position.set(0, 0.16, 0);
  hips.add(spine);

  const chest = new THREE.Bone();
  chest.name = 'Chest';
  chest.position.set(0, 0.22, 0);
  spine.add(chest);

  const neck = new THREE.Bone();
  neck.name = 'Neck';
  neck.position.set(0, 0.16, 0);
  chest.add(neck);

  const head = new THREE.Bone();
  head.name = 'Head';
  head.position.set(0, 0.10, 0);
  neck.add(head);

  const shoulderSpan = isFemale ? 0.08 : 0.09;
  const armSpan = isFemale ? 0.10 : 0.115;

  const createArmChain = (side: -1 | 1, prefix: 'Left' | 'Right') => {
    const shoulder = new THREE.Bone();
    shoulder.name = `${prefix}Shoulder`;
    shoulder.position.set(side * shoulderSpan, 0.10, 0);
    chest.add(shoulder);

    const arm = new THREE.Bone();
    arm.name = `${prefix}Arm`;
    arm.position.set(side * armSpan, -0.01, 0);
    shoulder.add(arm);

    const foreArm = new THREE.Bone();
    foreArm.name = `${prefix}ForeArm`;
    foreArm.position.set(side * 0.02, -0.28, 0);
    arm.add(foreArm);

    const hand = new THREE.Bone();
    hand.name = `${prefix}Hand`;
    hand.position.set(side * 0.007, -0.26, 0);
    foreArm.add(hand);

    return { shoulder, arm, foreArm, hand };
  };

  const leftArmChain = createArmChain(-1, 'Left');
  const rightArmChain = createArmChain(1, 'Right');

  const legX = isFemale ? 0.10 : 0.098;
  const createLegChain = (side: -1 | 1, prefix: 'Left' | 'Right') => {
    const upLeg = new THREE.Bone();
    upLeg.name = `${prefix}UpLeg`;
    upLeg.position.set(side * legX, -0.02, 0);
    hips.add(upLeg);

    const leg = new THREE.Bone();
    leg.name = `${prefix}Leg`;
    leg.position.set(0, -0.41, 0);
    upLeg.add(leg);

    const foot = new THREE.Bone();
    foot.name = `${prefix}Foot`;
    foot.position.set(0, -0.43, 0);
    leg.add(foot);

    return { upLeg, leg, foot };
  };

  const leftLegChain = createLegChain(-1, 'Left');
  const rightLegChain = createLegChain(1, 'Right');

  const boneList: THREE.Bone[] = [
    hips, // 0
    spine, // 1
    chest, // 2
    neck, // 3
    head, // 4
    leftArmChain.shoulder, // 5
    leftArmChain.arm, // 6
    leftArmChain.foreArm, // 7
    leftArmChain.hand, // 8
    rightArmChain.shoulder, // 9
    rightArmChain.arm, // 10
    rightArmChain.foreArm, // 11
    rightArmChain.hand, // 12
    leftLegChain.upLeg, // 13
    leftLegChain.leg, // 14
    leftLegChain.foot, // 15
    rightLegChain.upLeg, // 16
    rightLegChain.leg, // 17
    rightLegChain.foot, // 18
  ];

  const bones: HumanBones = {
    hips,
    spine,
    chest,
    neck,
    head,
    leftShoulder: leftArmChain.shoulder,
    leftArm: leftArmChain.arm,
    leftForeArm: leftArmChain.foreArm,
    leftHand: leftArmChain.hand,
    rightShoulder: rightArmChain.shoulder,
    rightArm: rightArmChain.arm,
    rightForeArm: rightArmChain.foreArm,
    rightHand: rightArmChain.hand,
    leftUpLeg: leftLegChain.upLeg,
    leftLeg: leftLegChain.leg,
    leftFoot: leftLegChain.foot,
    rightUpLeg: rightLegChain.upLeg,
    rightLeg: rightLegChain.leg,
    rightFoot: rightLegChain.foot,
  };

  // 2. Materials & Body Geometry
  const { skinMat, jacketMat, shirtMat, pantsMat } = createProceduralClothing(appearance);
  const bodyGeoms = createHumanBody(appearance);

  const armUpperMatIdx = topStyle === 'tactical_vest' ? 3 : 1; // Vest has inner shirt sleeves
  const foreArmMatIdx = topStyle === 'fitted_tee' ? 0 : topStyle === 'tactical_vest' ? 3 : 1;

  const weightLeftArm = (_x: number, y: number): Array<[number, number]> => {
    if (y > 1.32) return [[2, 0.25], [6, 0.75]];
    if (y > 1.15) {
      const t = (1.32 - y) / 0.17;
      return [[6, 1 - t * 0.45], [7, t * 0.45]];
    }
    if (y > 0.94) {
      const t = (1.15 - y) / 0.21;
      return [[6, 0.4 * (1 - t)], [7, 0.6 + 0.4 * t]];
    }
    return [[7, 0.4], [8, 0.6]];
  };

  const weightRightArm = (_x: number, y: number): Array<[number, number]> => {
    if (y > 1.32) return [[2, 0.25], [10, 0.75]];
    if (y > 1.15) {
      const t = (1.32 - y) / 0.17;
      return [[10, 1 - t * 0.45], [11, t * 0.45]];
    }
    if (y > 0.94) {
      const t = (1.15 - y) / 0.21;
      return [[10, 0.4 * (1 - t)], [11, 0.6 + 0.4 * t]];
    }
    return [[11, 0.4], [12, 0.6]];
  };

  const torsoWeight = (_x: number, y: number): Array<[number, number]> => {
    if (y < 1.04) return [[0, 1]];
    if (y < 1.24) {
      const t = (y - 1.04) / 0.2;
      return [[0, 1 - t], [1, t]];
    }
    const t = Math.min(1, (y - 1.24) / 0.2);
    return [[1, 1 - t], [2, t]];
  };

  const partSpecs: SkinnedPartSpec[] = [
    { geom: bodyGeoms.torsoGeom, materialIndex: 1, weightFn: torsoWeight },
    ...(bodyGeoms.underShirtGeom
      ? [
          {
            geom: bodyGeoms.underShirtGeom,
            materialIndex: topStyle === 'hoodie' ? 1 : 3,
            weightFn: torsoWeight,
          },
        ]
      : []),
    {
      geom: bodyGeoms.neckGeom,
      materialIndex: 0,
      weightFn: (_x, y) => (y < 1.5 ? [[2, 0.4], [3, 0.6]] : [[3, 0.7], [4, 0.3]]),
    },
    { geom: bodyGeoms.leftUpperArmGeom, materialIndex: armUpperMatIdx, weightFn: weightLeftArm },
    { geom: bodyGeoms.leftForeArmGeom, materialIndex: foreArmMatIdx, weightFn: weightLeftArm },
    { geom: bodyGeoms.rightUpperArmGeom, materialIndex: armUpperMatIdx, weightFn: weightRightArm },
    { geom: bodyGeoms.rightForeArmGeom, materialIndex: foreArmMatIdx, weightFn: weightRightArm },
    {
      geom: bodyGeoms.leftLegGeom,
      materialIndex: 2,
      weightFn: (_x, y) => {
        if (y > 0.85) return [[0, 0.35], [13, 0.65]];
        if (y > 0.56) return [[13, 1]];
        if (y > 0.44) {
          const t = (0.56 - y) / 0.12;
          return [[13, 1 - t], [14, t]];
        }
        if (y > 0.16) return [[14, 1]];
        return [[14, 0.5], [15, 0.5]];
      },
    },
    {
      geom: bodyGeoms.rightLegGeom,
      materialIndex: 2,
      weightFn: (_x, y) => {
        if (y > 0.85) return [[0, 0.35], [16, 0.65]];
        if (y > 0.56) return [[16, 1]];
        if (y > 0.44) {
          const t = (0.56 - y) / 0.12;
          return [[16, 1 - t], [17, t]];
        }
        if (y > 0.16) return [[17, 1]];
        return [[17, 0.5], [18, 0.5]];
      },
    },
  ];

  const nonIndexedGeoms: THREE.BufferGeometry[] = [];
  const allSkinIndices: number[] = [];
  const allSkinWeights: number[] = [];
  const groupRanges: Array<{ start: number; count: number; materialIndex: number }> = [];
  let vertexCursor = 0;

  for (const part of partSpecs) {
    const g = part.geom.index ? part.geom.toNonIndexed() : part.geom.clone();
    part.geom.dispose();
    const pos = g.attributes.position;
    const count = pos.count;

    for (let i = 0; i < count; i++) {
      const weights = part.weightFn(pos.getX(i), pos.getY(i), pos.getZ(i));
      const idx = [0, 0, 0, 0];
      const w = [0, 0, 0, 0];
      let sum = 0;
      for (let k = 0; k < Math.min(4, weights.length); k++) {
        idx[k] = weights[k][0];
        w[k] = weights[k][1];
        sum += w[k];
      }
      const inv = sum > 0 ? 1 / sum : 1;
      allSkinIndices.push(idx[0], idx[1], idx[2], idx[3]);
      allSkinWeights.push(w[0] * inv, w[1] * inv, w[2] * inv, w[3] * inv);
    }

    groupRanges.push({ start: vertexCursor, count, materialIndex: part.materialIndex });
    vertexCursor += count;
    nonIndexedGeoms.push(g);
  }

  const mergedBodyGeom = mergeStaticGeometries(nonIndexedGeoms);
  for (const g of nonIndexedGeoms) g.dispose();

  mergedBodyGeom.clearGroups();
  for (const gr of groupRanges) {
    mergedBodyGeom.addGroup(gr.start, gr.count, gr.materialIndex);
  }
  mergedBodyGeom.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(allSkinIndices, 4));
  mergedBodyGeom.setAttribute('skinWeight', new THREE.Float32BufferAttribute(allSkinWeights, 4));

  const skinnedMesh = new THREE.SkinnedMesh(mergedBodyGeom, [skinMat, jacketMat, pantsMat, shirtMat]);
  skinnedMesh.castShadow = true;
  skinnedMesh.receiveShadow = true;
  skinnedMesh.frustumCulled = false;

  root.add(hips);
  root.add(skinnedMesh);

  const skeleton = new THREE.Skeleton(boneList);
  skinnedMesh.bind(skeleton);

  // 3. Detailed Head, Hair, Hands, Shoes & Torso Accessories attached cleanly to Skeleton Bones
  const { headGroup, eyelids } = createRealisticHead(skinMat, appearance.hairColor ?? 0x261c17, {
    gender: appearance.gender,
    hairStyle: appearance.hairStyle,
    eyeColor: appearance.eyeColor,
    accessory,
  });
  head.add(headGroup);

  leftArmChain.hand.add(createDetailedHands(-1, skinMat));
  rightArmChain.hand.add(createDetailedHands(1, skinMat));

  const shoeColor = appearance.shoeColor ?? 0x2b2f38;
  leftLegChain.foot.add(createDetailedShoe(shoeColor, shoeStyle));
  rightLegChain.foot.add(createDetailedShoe(shoeColor, shoeStyle));

  if (accessory === 'messenger_pack') {
    const packMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55, metalness: 0.25 });
    const strapMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.7 });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0x06b6d4,
      emissive: 0x0891b2,
      emissiveIntensity: 0.85,
    });
    const bagPod = new THREE.Mesh(createBeveledBox(0.22, 0.28, 0.11, 0.025, 2), packMat);
    bagPod.position.set(0, -0.02, -0.165);
    bagPod.rotation.z = -0.15;
    bagPod.castShadow = true;
    chest.add(bagPod);

    const bagStripe = new THREE.Mesh(createBeveledBox(0.16, 0.018, 0.015, 0.004, 1), trimMat);
    bagStripe.position.set(0, 0.02, -0.22);
    bagStripe.rotation.z = -0.15;
    chest.add(bagStripe);

    const strap = new THREE.Mesh(createBeveledBox(0.042, 0.36, 0.24, 0.006, 1), strapMat);
    strap.position.set(0.01, 0.0, 0.0);
    strap.rotation.z = 0.58;
    chest.add(strap);
  }

  const finalScale = appearance.heightScale ?? (isFemale ? 0.95 : 1.0);
  root.scale.setScalar(finalScale);

  return { root, skinnedMesh, skeleton, bones, eyelids, headGroup };
}

import * as THREE from 'three';
import { createBeveledBox, deformGeometry, mergeStaticGeometries } from './GeometryBuilder';
import { createFabricTextureSet, createSkinTexture } from './ProceduralTexture';

export interface HumanAppearance {
  skinColor?: number;
  shirtColor?: number;
  pantsColor?: number;
  hairColor?: number;
  shoeColor?: number;
  jacketColor?: number;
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

/**
 * Creates a smooth anatomical ring-lofted BufferGeometry between height rings.
 */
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

/**
 * Builds the articulated head group with forehead, cheeks, jaw, chin, nose, ears, eyes, eyelids, eyebrows, mouth, and hair.
 */
export function createRealisticHead(
  skinMat: THREE.Material,
  hairColor: number
): { headGroup: THREE.Group; eyelids: THREE.Mesh[] } {
  const headGroup = new THREE.Group();
  headGroup.name = 'HeadGeometryGroup';

  // Sculpted cranium + jaw + chin + cheekbones via subdivided sphere deformation
  const craniumGeom = new THREE.SphereGeometry(0.105, 22, 18);
  deformGeometry(craniumGeom, (x, y, z) => {
    let sx = x;
    let sy = y * 1.18;
    let sz = z * 1.08;
    // Narrow lower jaw & taper toward chin
    if (y < 0) {
      const t = Math.min(1, -y / 0.105);
      sx *= 1.0 - t * 0.36;
      if (z > 0) {
        sz += t * 0.018; // Subtle chin projection
      }
      sy -= t * 0.012;
    }
    // Forehead slight flattening & brow ridge
    if (y > 0.01 && y < 0.05 && z > 0.06) {
      sz += 0.008;
    }
    // Cheekbones
    if (y > -0.02 && y < 0.02 && z > 0.03 && Math.abs(x) > 0.035) {
      sx *= 1.06;
      sz += 0.006;
    }
    return [sx, sy + 0.11, sz];
  });
  const craniumMesh = new THREE.Mesh(craniumGeom, skinMat);
  craniumMesh.castShadow = true;
  headGroup.add(craniumMesh);

  // Sculpted Nose (bridge + tip + nostrils)
  const noseGeom = new THREE.ConeGeometry(0.018, 0.048, 8);
  noseGeom.rotateX(Math.PI * 0.42);
  deformGeometry(noseGeom, (x, y, z) => [x * 0.85, y, z * 0.9]);
  const nose = new THREE.Mesh(noseGeom, skinMat);
  nose.position.set(0, 0.105, 0.106);
  headGroup.add(nose);

  // Ears (left & right sculpted helices)
  const earGeom = new THREE.TorusGeometry(0.017, 0.007, 6, 12);
  earGeom.scale(0.65, 1.25, 0.7);
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(earGeom, skinMat);
    ear.position.set(side * 0.102, 0.108, -0.006);
    ear.rotation.y = side * Math.PI * 0.44;
    headGroup.add(ear);
  }

  // Eyes (sclera + iris + pupil) and animated eyelids
  const scleraMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.2, metalness: 0.05 });
  const irisMat = new THREE.MeshStandardMaterial({ color: 0x3b6e8c, roughness: 0.15, metalness: 0.1 });
  const pupilMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.1 });
  const hairMat = new THREE.MeshStandardMaterial({ color: hairColor, roughness: 0.76, metalness: 0.05 });
  const lipMat = new THREE.MeshStandardMaterial({ color: 0xb66e65, roughness: 0.52 });

  const eyeGeom = new THREE.SphereGeometry(0.014, 12, 10);
  const irisGeom = new THREE.SphereGeometry(0.008, 10, 8);
  const pupilGeom = new THREE.SphereGeometry(0.0045, 8, 8);
  const eyelidGeom = new THREE.SphereGeometry(0.0155, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.52);
  const eyelids: THREE.Mesh[] = [];

  for (const side of [-1, 1]) {
    const ex = side * 0.036;
    const ey = 0.122;
    const ez = 0.088;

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

    // Eyebrow ridge
    const browGeom = createBeveledBox(0.034, 0.008, 0.012, 0.003, 1);
    const brow = new THREE.Mesh(browGeom, hairMat);
    brow.position.set(ex, ey + 0.022, ez + 0.011);
    brow.rotation.z = side * -0.09;
    headGroup.add(brow);
  }

  // Mouth / Lips
  const upperLipGeom = createBeveledBox(0.036, 0.008, 0.014, 0.003, 1);
  const upperLip = new THREE.Mesh(upperLipGeom, lipMat);
  upperLip.position.set(0, 0.068, 0.095);
  headGroup.add(upperLip);

  const lowerLipGeom = createBeveledBox(0.032, 0.008, 0.013, 0.003, 1);
  const lowerLip = new THREE.Mesh(lowerLipGeom, lipMat);
  lowerLip.position.set(0, 0.061, 0.092);
  headGroup.add(lowerLip);

  // Layered Hair Crown + Sideburns + Back Hair
  const hairCapGeom = new THREE.SphereGeometry(0.112, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.62);
  deformGeometry(hairCapGeom, (x, y, z) => [
    x * 1.03,
    y * 1.15 + 0.116,
    z * 1.1 - 0.012,
  ]);
  const hairCap = new THREE.Mesh(hairCapGeom, hairMat);
  hairCap.castShadow = true;
  headGroup.add(hairCap);

  const frontLockGeom = createBeveledBox(0.14, 0.042, 0.055, 0.012, 2);
  const frontLock = new THREE.Mesh(frontLockGeom, hairMat);
  frontLock.position.set(0, 0.195, 0.068);
  frontLock.rotation.x = 0.28;
  headGroup.add(frontLock);

  return { headGroup, eyelids };
}

/**
 * Builds an articulated procedural hand with sculpted palm and 5 individual fingers.
 */
export function createDetailedHands(side: -1 | 1, skinMat: THREE.Material): THREE.Group {
  const handGroup = new THREE.Group();
  handGroup.name = side < 0 ? 'LeftHandDetail' : 'RightHandDetail';

  const palmGeom = createBeveledBox(0.032, 0.078, 0.068, 0.01, 2);
  const palm = new THREE.Mesh(palmGeom, skinMat);
  palm.position.set(0, -0.038, 0);
  palm.castShadow = true;
  handGroup.add(palm);

  // 4 Fingers (index, middle, ring, pinky)
  const fingerSpecs = [
    { z: 0.024, len: 0.058, r: 0.0072 },
    { z: 0.008, len: 0.064, r: 0.0074 },
    { z: -0.008, len: 0.058, r: 0.007 },
    { z: -0.023, len: 0.046, r: 0.0062 },
  ];

  for (const f of fingerSpecs) {
    const proxGeom = new THREE.CapsuleGeometry(f.r, f.len * 0.45, 4, 6);
    const prox = new THREE.Mesh(proxGeom, skinMat);
    prox.position.set(side * -0.003, -0.088, f.z);
    prox.rotation.z = side * 0.14;
    handGroup.add(prox);

    const distGeom = new THREE.CapsuleGeometry(f.r * 0.85, f.len * 0.36, 4, 6);
    const dist = new THREE.Mesh(distGeom, skinMat);
    dist.position.set(side * -0.008, -0.116, f.z);
    dist.rotation.z = side * 0.28;
    handGroup.add(dist);
  }

  // Thumb
  const thumbGeom = new THREE.CapsuleGeometry(0.0085, 0.038, 4, 6);
  const thumb = new THREE.Mesh(thumbGeom, skinMat);
  thumb.position.set(side * -0.01, -0.052, 0.042);
  thumb.rotation.x = 0.55;
  thumb.rotation.z = side * 0.25;
  handGroup.add(thumb);

  return handGroup;
}

/**
 * Builds detailed shoes with sculpted sole, upper leather, and heel collar.
 */
function createDetailedShoe(shoeColor: number): THREE.Group {
  const shoe = new THREE.Group();
  const soleMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85, metalness: 0.05 });
  const upperMat = new THREE.MeshStandardMaterial({ color: shoeColor, roughness: 0.55, metalness: 0.1 });
  const accentMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.6 });

  const sole = new THREE.Mesh(createBeveledBox(0.092, 0.026, 0.23, 0.008, 2), soleMat);
  sole.position.set(0, -0.056, 0.048);
  sole.castShadow = true;
  shoe.add(sole);

  const upper = new THREE.Mesh(createBeveledBox(0.084, 0.058, 0.205, 0.018, 2), upperMat);
  upper.position.set(0, -0.024, 0.04);
  upper.castShadow = true;
  shoe.add(upper);

  const trim = new THREE.Mesh(createBeveledBox(0.088, 0.012, 0.06, 0.004, 1), accentMat);
  trim.position.set(0, -0.006, 0.052);
  shoe.add(trim);

  return shoe;
}

export function createHumanBody(appearance: HumanAppearance): {
  torsoGeom: THREE.BufferGeometry;
  neckGeom: THREE.BufferGeometry;
  leftArmGeom: THREE.BufferGeometry;
  rightArmGeom: THREE.BufferGeometry;
  leftLegGeom: THREE.BufferGeometry;
  rightLegGeom: THREE.BufferGeometry;
} {
  // Torso (Pelvis -> Waist -> Ribcage -> Shoulders)
  const torsoGeom = createLoftedLimbGeometry(
    [
      { y: 0.86, rx: 0.145, rz: 0.105 }, // Hips base
      { y: 0.96, rx: 0.155, rz: 0.11 },  // Pelvis
      { y: 1.09, rx: 0.138, rz: 0.096 }, // Waist
      { y: 1.24, rx: 0.165, rz: 0.115, offsetZ: 0.008 }, // Ribcage
      { y: 1.38, rx: 0.195, rz: 0.122, offsetZ: 0.005 }, // Chest / Deltoid shelf
      { y: 1.46, rx: 0.135, rz: 0.095 }, // Collar
    ],
    18
  );

  const neckGeom = createLoftedLimbGeometry(
    [
      { y: 1.45, rx: 0.056, rz: 0.054 },
      { y: 1.52, rx: 0.049, rz: 0.048 },
      { y: 1.58, rx: 0.048, rz: 0.048 },
    ],
    12
  );

  const makeArmGeom = (side: -1 | 1) =>
    createLoftedLimbGeometry(
      [
        { y: 1.41, rx: 0.056, rz: 0.056, offsetX: side * 0.205 }, // Shoulder
        { y: 1.26, rx: 0.048, rz: 0.048, offsetX: side * 0.22 },  // Bicep
        { y: 1.13, rx: 0.041, rz: 0.041, offsetX: side * 0.225 }, // Elbow
        { y: 0.99, rx: 0.036, rz: 0.036, offsetX: side * 0.23 },  // Forearm
        { y: 0.87, rx: 0.028, rz: 0.024, offsetX: side * 0.232 }, // Wrist
      ],
      12
    );

  const makeLegGeom = (side: -1 | 1) =>
    createLoftedLimbGeometry(
      [
        { y: 0.92, rx: 0.088, rz: 0.092, offsetX: side * 0.095 }, // Hip socket
        { y: 0.72, rx: 0.076, rz: 0.082, offsetX: side * 0.098 }, // Thigh
        { y: 0.51, rx: 0.058, rz: 0.06, offsetX: side * 0.098 },  // Knee
        { y: 0.31, rx: 0.054, rz: 0.058, offsetX: side * 0.098, offsetZ: -0.005 }, // Calf
        { y: 0.09, rx: 0.038, rz: 0.04, offsetX: side * 0.098 },  // Ankle
      ],
      14
    );

  // Subtle jacket flair when hasJacket is true
  if (appearance.hasJacket !== false) {
    deformGeometry(torsoGeom, (x, y, z) => {
      if (y > 1.0 && y < 1.44) {
        return [x * 1.04, y, z * 1.05];
      }
      return [x, y, z];
    });
  }

  return {
    torsoGeom,
    neckGeom,
    leftArmGeom: makeArmGeom(-1),
    rightArmGeom: makeArmGeom(1),
    leftLegGeom: makeLegGeom(-1),
    rightLegGeom: makeLegGeom(1),
  };
}

export function createProceduralClothing(appearance: HumanAppearance) {
  const skinMat = new THREE.MeshStandardMaterial({
    map: createSkinTexture(appearance.skinColor ?? 0xd9a282),
    roughness: 0.62,
    metalness: 0.02,
  });

  const jacketTex = createFabricTextureSet(appearance.jacketColor ?? appearance.shirtColor ?? 0x243b55);
  const jacketMat = new THREE.MeshStandardMaterial({
    map: jacketTex.map,
    normalMap: jacketTex.normalMap,
    roughnessMap: jacketTex.roughnessMap,
    roughness: 0.78,
    metalness: 0.06,
  });

  const pantsTex = createFabricTextureSet(appearance.pantsColor ?? 0x1f2937);
  const pantsMat = new THREE.MeshStandardMaterial({
    map: pantsTex.map,
    normalMap: pantsTex.normalMap,
    roughnessMap: pantsTex.roughnessMap,
    roughness: 0.85,
    metalness: 0.04,
  });

  return { skinMat, jacketMat, pantsMat };
}

/**
 * Generates a full SkinnedMesh procedural human with bone hierarchy, skin weights,
 * sculpted head/face, articulated fingers, and shoes.
 */
export function createDetailedHuman(appearance: HumanAppearance = {}): DetailedHumanResult {
  const root = new THREE.Group();
  root.name = 'ProceduralHuman';

  // 1. Build Bone Hierarchy (in bind pose world Y = 0 at ground)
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

  const createArmChain = (side: -1 | 1, prefix: 'Left' | 'Right') => {
    const shoulder = new THREE.Bone();
    shoulder.name = `${prefix}Shoulder`;
    shoulder.position.set(side * 0.09, 0.10, 0);
    chest.add(shoulder);

    const arm = new THREE.Bone();
    arm.name = `${prefix}Arm`;
    arm.position.set(side * 0.115, -0.01, 0);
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

  const createLegChain = (side: -1 | 1, prefix: 'Left' | 'Right') => {
    const upLeg = new THREE.Bone();
    upLeg.name = `${prefix}UpLeg`;
    upLeg.position.set(side * 0.098, -0.02, 0);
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
    hips,                // 0
    spine,               // 1
    chest,               // 2
    neck,                // 3
    head,                // 4
    leftArmChain.shoulder, // 5
    leftArmChain.arm,      // 6
    leftArmChain.foreArm,  // 7
    leftArmChain.hand,     // 8
    rightArmChain.shoulder,// 9
    rightArmChain.arm,     // 10
    rightArmChain.foreArm, // 11
    rightArmChain.hand,    // 12
    leftLegChain.upLeg,    // 13
    leftLegChain.leg,      // 14
    leftLegChain.foot,     // 15
    rightLegChain.upLeg,   // 16
    rightLegChain.leg,     // 17
    rightLegChain.foot,    // 18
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

  // 2. Materials & Geometry Parts
  const { skinMat, jacketMat, pantsMat } = createProceduralClothing(appearance);
  const bodyGeoms = createHumanBody(appearance);

  const partSpecs: SkinnedPartSpec[] = [
    {
      geom: bodyGeoms.torsoGeom,
      materialIndex: 1, // Jacket / Shirt
      weightFn: (_x, y) => {
        if (y < 1.04) return [[0, 1]];
        if (y < 1.24) {
          const t = (y - 1.04) / 0.20;
          return [[0, 1 - t], [1, t]];
        }
        const t = Math.min(1, (y - 1.24) / 0.20);
        return [[1, 1 - t], [2, t]];
      },
    },
    {
      geom: bodyGeoms.neckGeom,
      materialIndex: 0, // Skin
      weightFn: (_x, y) => (y < 1.5 ? [[2, 0.4], [3, 0.6]] : [[3, 0.7], [4, 0.3]]),
    },
    {
      geom: bodyGeoms.leftArmGeom,
      materialIndex: 1,
      weightFn: (_x, y) => {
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
      },
    },
    {
      geom: bodyGeoms.rightArmGeom,
      materialIndex: 1,
      weightFn: (_x, y) => {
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
      },
    },
    {
      geom: bodyGeoms.leftLegGeom,
      materialIndex: 2, // Pants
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

  // Combine parts into a single SkinnedMesh BufferGeometry with material groups & skin weights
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

  const skinnedMesh = new THREE.SkinnedMesh(mergedBodyGeom, [skinMat, jacketMat, pantsMat]);
  skinnedMesh.castShadow = true;
  skinnedMesh.receiveShadow = true;
  skinnedMesh.frustumCulled = false;

  root.add(hips);
  root.add(skinnedMesh);

  const skeleton = new THREE.Skeleton(boneList);
  skinnedMesh.bind(skeleton);

  // 3. Attach Detailed Head, Articulated Hands, and Shoes directly to respective Bones
  const { headGroup, eyelids } = createRealisticHead(skinMat, appearance.hairColor ?? 0x261c17);
  head.add(headGroup);

  const leftHandDetail = createDetailedHands(-1, skinMat);
  leftArmChain.hand.add(leftHandDetail);

  const rightHandDetail = createDetailedHands(1, skinMat);
  rightArmChain.hand.add(rightHandDetail);

  const shoeColor = appearance.shoeColor ?? 0x2b2f38;
  leftLegChain.foot.add(createDetailedShoe(shoeColor));
  rightLegChain.foot.add(createDetailedShoe(shoeColor));

  if (appearance.heightScale) {
    root.scale.setScalar(appearance.heightScale);
  }

  return { root, skinnedMesh, skeleton, bones, eyelids, headGroup };
}

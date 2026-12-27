import * as THREE from 'three';
import { createBeveledBox, createTubeFromPoints, mergeStaticGeometries } from './GeometryBuilder';
import {
  createAsphaltTextureSet,
  createBarkTextureSet,
  createConcreteTextureSet,
  createRng,
  createWoodTextureSet,
} from './ProceduralTexture';
import { TerrainSampler } from '../core/types';
import { PhysicsWorld } from '../physics/PhysicsWorld';

import {
  buildMetropolitanInfrastructure,
  TrafficSignalGroup,
} from '../world/MetropolitanRoadBuilder';

export interface EnvironmentBuildResult {
  group: THREE.Group;
  roadMaterial: THREE.MeshStandardMaterial;
  streetLampMaterials: THREE.MeshStandardMaterial[];
  streetLampLights: THREE.PointLight[];
  benchPositions: Array<{ pos: THREE.Vector3; rotY: number }>;
  foliageUniforms: Array<{ uTime: { value: number }; uWindStrength: { value: number } }>;
  waterMaterial: THREE.ShaderMaterial;
  waterMesh: THREE.Mesh;
}

export function createRoadSystem(
  terrain: TerrainSampler,
  physics: PhysicsWorld
): {
  group: THREE.Group;
  roadMaterial: THREE.MeshStandardMaterial;
  signals: TrafficSignalGroup;
  tunnelLights: THREE.MeshStandardMaterial[];
} {
  const group = new THREE.Group();
  group.name = 'RoadSystem';

  const asphaltTex = createAsphaltTextureSet(6, 18);
  const roadMaterial = new THREE.MeshStandardMaterial({
    map: asphaltTex.map,
    normalMap: asphaltTex.normalMap,
    roughnessMap: asphaltTex.roughnessMap,
    roughness: 0.78,
    metalness: 0.06,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const sidewalkTex = createConcreteTextureSet(0xcbd5e1, 4, 16);
  const sidewalkMat = new THREE.MeshStandardMaterial({
    map: sidewalkTex.map,
    normalMap: sidewalkTex.normalMap,
    roughness: 0.85,
  });

  const markingMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    roughness: 0.55,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  const whiteMarkMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    roughness: 0.55,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  const roadY = 2.04;

  const addRoadStrip = (x: number, z: number, width: number, length: number, rotY = 0, hasSidewalk = true) => {
    const roadMesh = new THREE.Mesh(new THREE.PlaneGeometry(width, length), roadMaterial);
    roadMesh.rotation.x = -Math.PI / 2;
    roadMesh.rotation.z = rotY;
    roadMesh.position.set(x, roadY, z);
    roadMesh.receiveShadow = true;
    group.add(roadMesh);

    // Center dashed yellow line
    const dashCount = Math.floor(length / 5.5);
    const dashGeoms: THREE.BufferGeometry[] = [];
    for (let i = 0; i < dashCount; i++) {
      const dz = -length * 0.5 + 2.75 + i * 5.5;
      const dg = new THREE.PlaneGeometry(0.18, 2.5);
      dg.rotateX(-Math.PI / 2);
      dg.translate(0, 0.015, dz);
      dashGeoms.push(dg);
    }
    if (dashGeoms.length > 0) {
      const merged = mergeStaticGeometries(dashGeoms);
      for (const g of dashGeoms) g.dispose();
      const dashMesh = new THREE.Mesh(merged, markingMat);
      dashMesh.position.set(x, roadY, z);
      dashMesh.rotation.y = rotY;
      group.add(dashMesh);
    }

    if (hasSidewalk) {
      const swGeoms: THREE.BufferGeometry[] = [];
      for (const side of [-1, 1]) {
        const sw = createBeveledBox(1.8, 0.16, length, 0.02, 1);
        sw.translate(side * (width * 0.5 + 0.9), 0.07, 0);
        swGeoms.push(sw);
      }
      const mergedSw = mergeStaticGeometries(swGeoms);
      for (const g of swGeoms) g.dispose();
      const swMesh = new THREE.Mesh(mergedSw, sidewalkMat);
      swMesh.position.set(x, roadY, z);
      swMesh.rotation.y = rotY;
      swMesh.receiveShadow = true;
      group.add(swMesh);
    }
  };

  // West Town Highway (x = -74..18, z = 0)
  addRoadStrip(-28, 0, 10.5, 92, Math.PI / 2, true);
  // East Outpost Highway (x = 50..94, z = 0)
  addRoadStrip(72, 0, 10.5, 44, Math.PI / 2, true);
  // Main N-S Avenue (x = -18, z = -66..66)
  addRoadStrip(-18, 0, 9.6, 132, 0, true);
  // West Avenue (x = -56, z = -50..50)
  addRoadStrip(-56, 0, 8.2, 100, 0, true);
  // Cross streets (z = -46 and z = 46)
  addRoadStrip(-22, -46, 8.2, 76, Math.PI / 2, true);
  addRoadStrip(-22, 46, 8.2, 76, Math.PI / 2, true);
  // Outpost N-S Loop (x = 76, z = -36..36)
  addRoadStrip(76, 0, 8.2, 72, 0, false);

  // Crosswalks at main intersection (-18, 0)
  const cwGeoms: THREE.BufferGeometry[] = [];
  for (let i = -3; i <= 3; i++) {
    const stripe = new THREE.PlaneGeometry(0.45, 2.6);
    stripe.rotateX(-Math.PI / 2);
    stripe.translate(-18 + i * 1.1, roadY + 0.02, 5.8);
    cwGeoms.push(stripe);
    const stripe2 = stripe.clone();
    stripe2.translate(0, 0, -11.6);
    cwGeoms.push(stripe2);
  }
  const mergedCw = mergeStaticGeometries(cwGeoms);
  for (const g of cwGeoms) g.dispose();
  group.add(new THREE.Mesh(mergedCw, whiteMarkMat));

  // Arched Steel & Concrete Bridge approaches spanning the canal (x = 18..50, center x=28.5..39.5 is Dual-Reality Anomaly!)
  const bridgeGroup = new THREE.Group();
  bridgeGroup.position.set(34, roadY, 0);

  for (const sideX of [-10.75, 10.75]) {
    const approachDeck = new THREE.Mesh(createBeveledBox(11.0, 0.55, 11.4, 0.05, 1), sidewalkMat);
    approachDeck.position.set(sideX, -0.22, 0);
    approachDeck.castShadow = true;
    approachDeck.receiveShadow = true;
    bridgeGroup.add(approachDeck);

    const approachRoad = new THREE.Mesh(new THREE.PlaneGeometry(11.0, 9.8), roadMaterial);
    approachRoad.rotation.x = -Math.PI / 2;
    approachRoad.position.set(sideX, 0.08, 0);
    approachRoad.receiveShadow = true;
    bridgeGroup.add(approachRoad);
  }

  const steelMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.85, roughness: 0.3 });
  for (const sz of [-5.2, 5.2]) {
    const archCurvePts = [
      new THREE.Vector3(-15.5, -0.2, sz),
      new THREE.Vector3(-7.5, 3.8, sz),
      new THREE.Vector3(0, 5.0, sz),
      new THREE.Vector3(7.5, 3.8, sz),
      new THREE.Vector3(15.5, -0.2, sz),
    ];
    const archTube = new THREE.Mesh(createTubeFromPoints(archCurvePts, 0.22, 24, 8, false), steelMat);
    archTube.castShadow = true;
    bridgeGroup.add(archTube);

    // Bridge side guardrails
    const rail = new THREE.Mesh(createBeveledBox(32.2, 0.9, 0.22, 0.02, 1), steelMat);
    rail.position.set(0, 0.52, sz);
    rail.castShadow = true;
    bridgeGroup.add(rail);
  }
  group.add(bridgeGroup);

  // Rapier collision decks for the west/east bridge approaches & rails (center gap handled by RealityEngine)
  physics.addStaticBox(23.25, roadY - 0.22, 0, 5.6, 0.28, 5.7, 0, 0.9);
  physics.addStaticBox(44.75, roadY - 0.22, 0, 5.6, 0.28, 5.7, 0, 0.9);
  physics.addStaticBox(34, roadY + 0.65, -5.3, 16.2, 0.65, 0.2, 0, 0.4);
  physics.addStaticBox(34, roadY + 0.65, 5.3, 16.2, 0.65, 0.2, 0, 0.4);

  // Build massive metropolitan highways, bridges, roundabouts, elevated skyway, underground tunnel & traffic signals
  const metro = buildMetropolitanInfrastructure(
    roadMaterial,
    sidewalkMat,
    markingMat,
    whiteMarkMat,
    physics
  );
  group.add(metro.group);

  void terrain;
  return { group, roadMaterial, signals: metro.signals, tunnelLights: metro.tunnelLights };
}

export function createProceduralTree(
  seed: number,
  windUniforms: { uTime: { value: number }; uWindStrength: { value: number } },
  variant = 0
): THREE.Group {
  const rng = createRng(seed);
  const tree = new THREE.Group();

  const barkTex = createBarkTextureSet();
  const barkMat = new THREE.MeshStandardMaterial({
    map: barkTex.map,
    normalMap: barkTex.normalMap,
    roughness: 0.9,
  });

  const leafColors = [0x3b7a3d, 0x4b8b3b, 0x2f6938, 0x5d8d3b];
  const leafMat = new THREE.MeshStandardMaterial({
    color: leafColors[variant % leafColors.length],
    roughness: 0.78,
    metalness: 0.02,
  });

  leafMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = windUniforms.uTime;
    shader.uniforms.uWindStrength = windUniforms.uWindStrength;
    shader.vertexShader =
      'uniform float uTime;\nuniform float uWindStrength;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         float sway = sin(uTime * 1.9 + position.x * 2.1 + position.z * 1.7) * uWindStrength * 0.14;
         transformed.x += sway * max(0.0, position.y * 0.25);
         transformed.z += cos(uTime * 1.5 + position.y) * uWindStrength * 0.08;`
      );
  };

  const trunkH = 3.2 + rng() * 1.8;
  const trunkPts = [
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3((rng() - 0.5) * 0.35, trunkH * 0.45, (rng() - 0.5) * 0.35),
    new THREE.Vector3((rng() - 0.5) * 0.5, trunkH, (rng() - 0.5) * 0.5),
  ];
  const trunkGeoms: THREE.BufferGeometry[] = [
    createTubeFromPoints(trunkPts, 0.28 + rng() * 0.1, 10, 7, false),
  ];

  const leafGeoms: THREE.BufferGeometry[] = [];
  const top = trunkPts[2];

  // Branches + Leaf clusters
  const branchCount = 4 + Math.floor(rng() * 3);
  for (let i = 0; i < branchCount; i++) {
    const angle = (i / branchCount) * Math.PI * 2 + rng() * 0.4;
    const len = 1.4 + rng() * 1.1;
    const tip = new THREE.Vector3(
      top.x + Math.cos(angle) * len,
      top.y + 0.8 + rng() * 1.2,
      top.z + Math.sin(angle) * len
    );
    const branch = createTubeFromPoints([top.clone().setY(top.y - 0.3), tip], 0.11, 6, 6, false);
    trunkGeoms.push(branch);

    const cluster = new THREE.IcosahedronGeometry(1.15 + rng() * 0.5, 1);
    cluster.scale(1.15, 0.82, 1.15);
    cluster.translate(tip.x, tip.y + 0.35, tip.z);
    leafGeoms.push(cluster);
  }

  // Crown canopy
  const crown = new THREE.IcosahedronGeometry(1.55 + rng() * 0.4, 1);
  crown.scale(1.1, 0.9, 1.1);
  crown.translate(top.x, top.y + 1.25, top.z);
  leafGeoms.push(crown);

  const mergedTrunk = mergeStaticGeometries(trunkGeoms);
  trunkGeoms.forEach((g) => g.dispose());
  const trunkMesh = new THREE.Mesh(mergedTrunk, barkMat);
  trunkMesh.castShadow = true;
  trunkMesh.receiveShadow = true;
  tree.add(trunkMesh);

  const mergedLeaves = mergeStaticGeometries(leafGeoms);
  leafGeoms.forEach((g) => g.dispose());
  const leafMesh = new THREE.Mesh(mergedLeaves, leafMat);
  leafMesh.castShadow = true;
  leafMesh.receiveShadow = true;
  tree.add(leafMesh);

  return tree;
}

export function createVegetation(
  terrain: TerrainSampler,
  windUniforms: { uTime: { value: number }; uWindStrength: { value: number } },
  grassCount = 2200,
  rockCount = 90
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'VegetationAndRocks';
  const rng = createRng(9421);

  // Instanced Grass Blades with GLSL wind sway
  const bladeGeom = new THREE.ConeGeometry(0.08, 0.55, 3);
  bladeGeom.translate(0, 0.27, 0);
  const grassMat = new THREE.MeshStandardMaterial({
    color: 0x6ba347,
    roughness: 0.86,
    metalness: 0.02,
  });
  grassMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = windUniforms.uTime;
    shader.uniforms.uWindStrength = windUniforms.uWindStrength;
    shader.vertexShader =
      'uniform float uTime;\nuniform float uWindStrength;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vec4 worldInst = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
         float gWave = sin(uTime * 2.6 + worldInst.x * 0.4 + worldInst.z * 0.3) * uWindStrength * 0.24;
         transformed.x += gWave * smoothstep(0.0, 0.5, position.y);`
      );
  };

  const grassInst = new THREE.InstancedMesh(bladeGeom, grassMat, grassCount);
  const dummy = new THREE.Object3D();
  const c = new THREE.Color();
  let placed = 0;
  let attempts = 0;

  while (placed < grassCount && attempts < grassCount * 6) {
    attempts++;
    const x = (rng() - 0.5) * 960;
    const z = (rng() - 0.5) * 960;
    if (terrain.isOnRoad(x, z)) continue;
    // Keep grass primarily out of dense CBD asphalt plazas (allow in parks & outskirts)
    const inPark = x > -95 && x < 185 && z > 85 && z < 295;
    if (!inPark && Math.abs(x) < 350 && Math.abs(z) < 340) continue;
    const y = terrain.getHeightAt(x, z);
    if (y < terrain.getWaterLevel() + 0.45 || y > 18.0) continue;

    dummy.position.set(x, y - 0.04, z);
    dummy.rotation.set((rng() - 0.5) * 0.2, rng() * Math.PI * 2, (rng() - 0.5) * 0.2);
    const s = 0.75 + rng() * 0.85;
    dummy.scale.set(s, s * (0.8 + rng() * 0.6), s);
    dummy.updateMatrix();
    grassInst.setMatrixAt(placed, dummy.matrix);

    c.setHSL(0.24 + (rng() - 0.5) * 0.05, 0.45 + rng() * 0.15, 0.36 + rng() * 0.15);
    grassInst.setColorAt(placed, c);
    placed++;
  }
  grassInst.count = placed;
  grassInst.instanceMatrix.needsUpdate = true;
  if (grassInst.instanceColor) grassInst.instanceColor.needsUpdate = true;
  grassInst.computeBoundingSphere();
  group.add(grassInst);

  // Instanced Sculpted Rocks
  const rockGeom = new THREE.DodecahedronGeometry(0.95, 1);
  const posAttr = rockGeom.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vy = posAttr.getY(i);
    const vz = posAttr.getZ(i);
    const n = 0.82 + 0.32 * Math.sin(vx * 3.1 + vy * 2.4 + vz * 1.9);
    posAttr.setXYZ(i, vx * n, vy * n * 0.72, vz * n);
  }
  rockGeom.computeVertexNormals();
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x717680, roughness: 0.9, metalness: 0.05 });
  const rockInst = new THREE.InstancedMesh(rockGeom, rockMat, rockCount);
  rockInst.castShadow = true;
  rockInst.receiveShadow = true;

  let rPlaced = 0;
  for (let i = 0; i < rockCount * 5 && rPlaced < rockCount; i++) {
    const x = (rng() - 0.5) * 1020;
    const z = (rng() - 0.5) * 1020;
    if (terrain.isOnRoad(x, z)) continue;
    if (Math.abs(x) < 360 && Math.abs(z) < 350 && !(x > -95 && x < 185 && z > 85 && z < 295)) continue;
    const y = terrain.getHeightAt(x, z);
    if (y < terrain.getWaterLevel() - 0.2) continue;

    dummy.position.set(x, y + 0.1, z);
    dummy.rotation.set(rng() * 0.4, rng() * Math.PI * 2, rng() * 0.4);
    dummy.scale.set(0.6 + rng() * 1.5, 0.5 + rng() * 1.0, 0.6 + rng() * 1.5);
    dummy.updateMatrix();
    rockInst.setMatrixAt(rPlaced, dummy.matrix);
    c.setScalar(0.75 + rng() * 0.35);
    rockInst.setColorAt(rPlaced, c);
    rPlaced++;
  }
  rockInst.count = rPlaced;
  rockInst.instanceMatrix.needsUpdate = true;
  if (rockInst.instanceColor) rockInst.instanceColor.needsUpdate = true;
  rockInst.computeBoundingSphere();
  group.add(rockInst);

  return group;
}

export function createStreetFurniture(
  terrain: TerrainSampler,
  physics: PhysicsWorld
): {
  group: THREE.Group;
  lampMaterials: THREE.MeshStandardMaterial[];
  lampLights: THREE.PointLight[];
  benchPositions: Array<{ pos: THREE.Vector3; rotY: number }>;
} {
  const group = new THREE.Group();
  group.name = 'StreetFurniture';
  const lampMaterials: THREE.MeshStandardMaterial[] = [];
  const lampLights: THREE.PointLight[] = [];
  const benchPositions: Array<{ pos: THREE.Vector3; rotY: number }> = [];

  const metalMat = new THREE.MeshStandardMaterial({ color: 0x262f3d, metalness: 0.85, roughness: 0.35 });
  const woodTex = createWoodTextureSet(0x875a38, 1, 1);
  const woodMat = new THREE.MeshStandardMaterial({ map: woodTex.map, roughness: 0.72 });

  // 1. Streetlights along main avenues
  const lampCoords: Array<[number, number, number]> = [
    [-12.2, -32, -Math.PI / 2],
    [-12.2, -10, -Math.PI / 2],
    [-12.2, 12, -Math.PI / 2],
    [-12.2, 34, -Math.PI / 2],
    [-23.8, -22, Math.PI / 2],
    [-23.8, 22, Math.PI / 2],
    [-40, 6.2, Math.PI],
    [4, -6.2, 0],
    [68, 6.2, Math.PI],
    [68, -6.2, 0],
  ];

  const lampBulbMat = new THREE.MeshStandardMaterial({
    color: 0xfff7ed,
    emissive: 0xffcf7d,
    emissiveIntensity: 0.25,
    roughness: 0.2,
  });
  lampMaterials.push(lampBulbMat);

  for (let i = 0; i < lampCoords.length; i++) {
    const [lx, lz, rotY] = lampCoords[i];
    const ly = terrain.getHeightAt(lx, lz);
    const poleGroup = new THREE.Group();
    poleGroup.position.set(lx, ly, lz);
    poleGroup.rotation.y = rotY;

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.13, 5.2, 8), metalMat);
    pole.position.y = 2.6;
    pole.castShadow = true;
    poleGroup.add(pole);

    const arm = new THREE.Mesh(createBeveledBox(0.1, 0.1, 1.35, 0.01, 1), metalMat);
    arm.position.set(0, 5.15, 0.6);
    poleGroup.add(arm);

    const lantern = new THREE.Mesh(createBeveledBox(0.32, 0.12, 0.48, 0.02, 1), lampBulbMat);
    lantern.position.set(0, 5.05, 1.15);
    poleGroup.add(lantern);

    if (i % 2 === 0) {
      const pt = new THREE.PointLight(0xffcf82, 0, 18, 1.8);
      pt.position.set(0, 4.85, 1.15);
      poleGroup.add(pt);
      lampLights.push(pt);
    }

    group.add(poleGroup);
    physics.addStaticBox(lx, ly + 2.5, lz, 0.16, 2.5, 0.16, 0, 0.6);
  }

  // 2. Interactive Wooden Park Benches
  const benchSpecs: Array<[number, number, number]> = [
    [-11.5, -16, -Math.PI / 2],
    [-11.5, 18, -Math.PI / 2],
    [16.0, 9.0, Math.PI],
    [68.0, -9.0, 0],
  ];
  for (const [bx, bz, rotY] of benchSpecs) {
    const by = terrain.getHeightAt(bx, bz);
    const bench = new THREE.Group();
    bench.position.set(bx, by, bz);
    bench.rotation.y = rotY;

    const seat = new THREE.Mesh(createBeveledBox(1.85, 0.09, 0.56, 0.015, 1), woodMat);
    seat.position.set(0, 0.48, 0);
    seat.castShadow = true;
    bench.add(seat);

    const back = new THREE.Mesh(createBeveledBox(1.85, 0.45, 0.08, 0.015, 1), woodMat);
    back.position.set(0, 0.78, -0.24);
    back.rotation.x = -0.15;
    back.castShadow = true;
    bench.add(back);

    for (const sx of [-0.75, 0.75]) {
      const leg = new THREE.Mesh(createBeveledBox(0.08, 0.46, 0.52, 0.01, 1), metalMat);
      leg.position.set(sx, 0.23, 0);
      bench.add(leg);
    }
    group.add(bench);
    benchPositions.push({ pos: new THREE.Vector3(bx, by, bz), rotY });
  }

  // 3. Electricity Poles & Catenary Power Lines along the East Highway
  const polePositions: THREE.Vector3[] = [];
  for (const px of [-66, -42, -8, 14, 52, 82]) {
    const pz = -9.5;
    const py = terrain.getHeightAt(px, pz);
    const ep = new THREE.Group();
    ep.position.set(px, py, pz);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 7.6, 8), woodMat);
    mast.position.y = 3.8;
    mast.castShadow = true;
    ep.add(mast);

    const crossArm = new THREE.Mesh(createBeveledBox(0.14, 0.14, 1.9, 0.01, 1), woodMat);
    crossArm.position.y = 7.1;
    ep.add(crossArm);
    group.add(ep);
    polePositions.push(new THREE.Vector3(px, py + 7.1, pz));
  }

  const wireMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.6 });
  for (let i = 0; i < polePositions.length - 1; i++) {
    const a = polePositions[i];
    const b = polePositions[i + 1];
    for (const oz of [-0.75, 0.75]) {
      const mid = a.clone().lerp(b, 0.5);
      mid.y -= 1.1;
      const curve = createTubeFromPoints(
        [new THREE.Vector3(a.x, a.y, a.z + oz), new THREE.Vector3(mid.x, mid.y, mid.z + oz), new THREE.Vector3(b.x, b.y, b.z + oz)],
        0.024,
        12,
        4,
        false
      );
      group.add(new THREE.Mesh(curve, wireMat));
    }
  }

  // 4. Traffic Signs & Fences
  const signCoords: Array<[number, number, number, number]> = [
    [-12.5, -5.8, Math.PI, 0xdc2626],
    [-23.5, 5.8, 0, 0xf59e0b],
    [17.5, -5.8, Math.PI / 2, 0x0284c7],
  ];
  for (const [sx, sz, rotY, col] of signCoords) {
    const sy = terrain.getHeightAt(sx, sz);
    const sg = new THREE.Group();
    sg.position.set(sx, sy, sz);
    sg.rotation.y = rotY;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.5, 6), metalMat);
    post.position.y = 1.25;
    sg.add(post);
    const plate = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.42, 0.05, 8),
      new THREE.MeshStandardMaterial({ color: col, roughness: 0.4 })
    );
    plate.rotation.x = Math.PI / 2;
    plate.position.y = 2.35;
    sg.add(plate);
    group.add(sg);
  }

  return { group, lampMaterials, lampLights, benchPositions };
}

export function createWaterSurface(waterLevel: number): {
  waterMesh: THREE.Mesh;
  waterMaterial: THREE.ShaderMaterial;
} {
  const geom = new THREE.PlaneGeometry(1380, 1380, 128, 128);
  geom.rotateX(-Math.PI / 2);

  const waterMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.5, 0.7, 0.4).normalize() },
      uSkyColor: { value: new THREE.Color(0x6fb4e6) },
      uDeepColor: { value: new THREE.Color(0x0b3a53) },
      uShallowColor: { value: new THREE.Color(0x1f8a9c) },
      uFogColor: { value: new THREE.Color(0x9bc4e2) },
      uFogDensity: { value: 0.0045 },
    },
    vertexShader: `
      uniform float uTime;
      varying vec3 vWorldPos;
      varying vec3 vNormal;

      void main() {
        vec3 pos = position;
        float w1 = sin(pos.x * 0.22 + uTime * 1.4) * 0.08;
        float w2 = cos(pos.z * 0.19 - uTime * 1.1) * 0.07;
        float w3 = sin((pos.x + pos.z) * 0.42 + uTime * 2.2) * 0.035;
        pos.y += w1 + w2 + w3;

        float dx = 0.22 * 0.08 * cos(pos.x * 0.22 + uTime * 1.4) + 0.42 * 0.035 * cos((pos.x + pos.z) * 0.42 + uTime * 2.2);
        float dz = -0.19 * 0.07 * sin(pos.z * 0.19 - uTime * 1.1) + 0.42 * 0.035 * cos((pos.x + pos.z) * 0.42 + uTime * 2.2);
        vec3 n = normalize(vec3(-dx, 1.0, -dz));

        vec4 world = modelMatrix * vec4(pos, 1.0);
        vWorldPos = world.xyz;
        vNormal = normalize(mat3(modelMatrix) * n);
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uSkyColor;
      uniform vec3 uDeepColor;
      uniform vec3 uShallowColor;
      uniform vec3 uFogColor;
      uniform float uFogDensity;

      varying vec3 vWorldPos;
      varying vec3 vNormal;

      void main() {
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        vec3 normal = normalize(vNormal);

        // Micro ripples
        float ripple = sin(vWorldPos.x * 2.5 + uTime * 3.0) * cos(vWorldPos.z * 2.3 - uTime * 2.6) * 0.08;
        normal = normalize(normal + vec3(ripple, 0.0, ripple * 0.8));

        float fresnel = pow(1.0 - max(0.0, dot(viewDir, normal)), 3.2);
        float depthMix = smoothstep(10.0, 95.0, length(vWorldPos.xz - vec2(34.0, 0.0)));
        vec3 waterBase = mix(uShallowColor, uDeepColor, depthMix);
        vec3 col = mix(waterBase, uSkyColor, clamp(fresnel * 0.85, 0.0, 0.92));

        // Sun specular glint
        vec3 halfVec = normalize(uSunDir + viewDir);
        float spec = pow(max(0.0, dot(normal, halfVec)), 96.0);
        col += vec3(1.0, 0.94, 0.8) * spec * 0.95;

        // Exponential distance fog
        float dist = length(cameraPosition - vWorldPos);
        float fogFactor = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
        col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

        gl_FragColor = vec4(col, 0.84);
      }
    `,
    transparent: true,
    depthWrite: false,
  });

  const waterMesh = new THREE.Mesh(geom, waterMaterial);
  waterMesh.position.y = waterLevel;
  waterMesh.renderOrder = 2;
  return { waterMesh, waterMaterial };
}

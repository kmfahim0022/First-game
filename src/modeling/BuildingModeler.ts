import * as THREE from 'three';
import { createBeveledBox, mergeStaticGeometries } from './GeometryBuilder';
import { createBrickTextureSet, createConcreteTextureSet, createWoodTextureSet } from './ProceduralTexture';
import { PhysicsWorld } from '../physics/PhysicsWorld';

export type BuildingArchetype = 'townhouse' | 'commercial_shop' | 'civic_tower' | 'harbor_warehouse';

export interface BuildingSpec {
  x: number;
  y: number;
  z: number;
  rotY: number;
  width: number;
  depth: number;
  floors: number;
  archetype: BuildingArchetype;
  wallColor: number;
  accentColor: number;
  signText?: string;
}

export interface BuildingInstance {
  group: THREE.Group;
  windowMaterials: THREE.MeshStandardMaterial[];
}

function createShopSignTexture(text: string, bgHex: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const bg = new THREE.Color(bgHex);
  ctx.fillStyle = `#${bg.getHexString()}`;
  ctx.fillRect(0, 0, 256, 64);
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 3;
  ctx.strokeRect(4, 4, 248, 56);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 24px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 33);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createDetailedBuilding(
  spec: BuildingSpec,
  physics?: PhysicsWorld
): BuildingInstance {
  const group = new THREE.Group();
  group.position.set(spec.x, spec.y, spec.z);
  group.rotation.y = spec.rotY;

  const floorH = 3.2;
  const totalH = spec.floors * floorH;
  const w = spec.width;
  const d = spec.depth;

  const wallGeoms: THREE.BufferGeometry[] = [];
  const trimGeoms: THREE.BufferGeometry[] = [];
  const glassGeoms: THREE.BufferGeometry[] = [];
  const roofGeoms: THREE.BufferGeometry[] = [];
  const metalGeoms: THREE.BufferGeometry[] = [];

  const pushTranslated = (list: THREE.BufferGeometry[], g: THREE.BufferGeometry, x: number, y: number, z: number, ry = 0, rx = 0) => {
    if (rx !== 0) g.rotateX(rx);
    if (ry !== 0) g.rotateY(ry);
    g.translate(x, y, z);
    list.push(g);
  };

  // Plinth / Foundation
  pushTranslated(trimGeoms, createBeveledBox(w + 0.45, 0.45, d + 0.45, 0.04, 1), 0, 0.22, 0);

  // Main Structural Mass
  pushTranslated(wallGeoms, new THREE.BoxGeometry(w, totalH, d), 0, totalH * 0.5 + 0.2, 0);

  // Corner Architectural Pillars
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      pushTranslated(
        trimGeoms,
        createBeveledBox(0.42, totalH + 0.25, 0.42, 0.04, 1),
        sx * (w * 0.5 - 0.08),
        totalH * 0.5 + 0.2,
        sz * (d * 0.5 - 0.08)
      );
    }
  }

  // Floor Cornices & Stringcourses
  for (let f = 1; f <= spec.floors; f++) {
    pushTranslated(
      trimGeoms,
      createBeveledBox(w + 0.3, 0.22, d + 0.3, 0.03, 1),
      0,
      f * floorH + 0.2,
      0
    );
  }

  // Windows on all 4 facades with recessed frames & mullions
  const frontCols = Math.max(2, Math.floor(w / 2.6));
  const sideCols = Math.max(2, Math.floor(d / 2.8));

  for (let f = 0; f < spec.floors; f++) {
    const wy = 0.2 + f * floorH + floorH * 0.55;

    // Front (+Z) & Back (-Z) facades
    for (const fz of [-1, 1]) {
      for (let c = 0; c < frontCols; c++) {
        if (f === 0 && fz === 1 && c === Math.floor(frontCols / 2)) continue; // Leave space for entrance door
        const wx = ((c + 0.5) / frontCols - 0.5) * (w - 1.4);
        const zPos = fz * (d * 0.5 + 0.04);

        pushTranslated(trimGeoms, new THREE.BoxGeometry(1.32, 1.56, 0.14), wx, wy, zPos);
        pushTranslated(glassGeoms, new THREE.BoxGeometry(1.08, 1.32, 0.18), wx, wy, zPos);
        pushTranslated(metalGeoms, new THREE.BoxGeometry(0.06, 1.34, 0.2), wx, wy, zPos);

        // Balcony on upper floors for townhouses / towers
        if (f >= 1 && fz === 1 && spec.archetype !== 'harbor_warehouse' && c % 2 === 0) {
          pushTranslated(trimGeoms, createBeveledBox(1.7, 0.16, 0.85, 0.02, 1), wx, wy - 0.82, zPos + 0.42);
          pushTranslated(metalGeoms, new THREE.BoxGeometry(1.7, 0.06, 0.06), wx, wy - 0.05, zPos + 0.82);
          pushTranslated(metalGeoms, new THREE.BoxGeometry(0.05, 0.78, 0.05), wx - 0.8, wy - 0.44, zPos + 0.82);
          pushTranslated(metalGeoms, new THREE.BoxGeometry(0.05, 0.78, 0.05), wx + 0.8, wy - 0.44, zPos + 0.82);
        }
      }
    }

    // Left (-X) & Right (+X) facades
    for (const fx of [-1, 1]) {
      for (let c = 0; c < sideCols; c++) {
        const wz = ((c + 0.5) / sideCols - 0.5) * (d - 1.4);
        const xPos = fx * (w * 0.5 + 0.04);
        pushTranslated(trimGeoms, new THREE.BoxGeometry(0.14, 1.56, 1.32), xPos, wy, wz);
        pushTranslated(glassGeoms, new THREE.BoxGeometry(0.18, 1.32, 1.08), xPos, wy, wz);
      }
    }
  }

  // Entrance Door, Steps & Awning on Front (+Z)
  const doorZ = d * 0.5 + 0.06;
  pushTranslated(trimGeoms, createBeveledBox(2.2, 0.25, 1.1, 0.02, 1), 0, 0.32, doorZ + 0.4);
  pushTranslated(metalGeoms, createBeveledBox(1.55, 2.35, 0.16, 0.02, 1), 0, 1.42, doorZ);
  pushTranslated(glassGeoms, new THREE.BoxGeometry(1.1, 1.8, 0.2), 0, 1.55, doorZ);

  if (spec.archetype === 'commercial_shop') {
    // Awning overhang
    pushTranslated(roofGeoms, createBeveledBox(w * 0.75, 0.16, 1.35, 0.02, 1), 0, 3.05, d * 0.5 + 0.68, 0, 0.24);
  }

  // Roof Archetype Details
  const roofY = totalH + 0.32;
  if (spec.archetype === 'townhouse') {
    // Gabled pitched roof
    const gable = new THREE.ConeGeometry(Math.max(w, d) * 0.76, 2.4, 4);
    gable.rotateY(Math.PI / 4);
    gable.scale(w / Math.max(w, d), 1, d / Math.max(w, d));
    pushTranslated(roofGeoms, gable, 0, roofY + 1.1, 0);
    // Chimney
    pushTranslated(trimGeoms, new THREE.BoxGeometry(0.7, 1.8, 0.7), w * 0.28, roofY + 1.3, -d * 0.2);
  } else {
    // Parapet wall + Rooftop HVAC & Antenna
    pushTranslated(trimGeoms, new THREE.BoxGeometry(w + 0.35, 0.48, d + 0.35), 0, roofY + 0.18, 0);
    pushTranslated(roofGeoms, new THREE.BoxGeometry(w - 0.3, 0.12, d - 0.3), 0, roofY + 0.05, 0);
    pushTranslated(metalGeoms, createBeveledBox(1.5, 0.9, 1.2, 0.03, 1), -w * 0.2, roofY + 0.65, 0);
    pushTranslated(metalGeoms, new THREE.CylinderGeometry(0.04, 0.08, 2.8, 8), w * 0.24, roofY + 1.5, -d * 0.2);
  }

  // Build Materials & Merge per Material
  const wallTex =
    spec.archetype === 'townhouse'
      ? createBrickTextureSet(spec.wallColor, 2, spec.floors)
      : createConcreteTextureSet(spec.wallColor, 2, spec.floors);

  const wallMat = new THREE.MeshStandardMaterial({
    map: wallTex.map,
    normalMap: wallTex.normalMap,
    roughnessMap: wallTex.roughnessMap,
    roughness: 0.82,
    metalness: 0.04,
  });

  const trimTex = createConcreteTextureSet(0xd6d9df, 2, 1);
  const trimMat = new THREE.MeshStandardMaterial({
    map: trimTex.map,
    normalMap: trimTex.normalMap,
    roughness: 0.74,
    metalness: 0.08,
  });

  const roofTex = createWoodTextureSet(spec.accentColor, 2, 2);
  const roofMat = new THREE.MeshStandardMaterial({
    map: roofTex.map,
    normalMap: roofTex.normalMap,
    roughness: 0.68,
    metalness: 0.15,
  });

  const metalMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.32,
    metalness: 0.84,
  });

  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x6ba4c8,
    emissive: 0xffd28a,
    emissiveIntensity: 0.08,
    roughness: 0.12,
    metalness: 0.55,
  });

  const addMergedPart = (geoms: THREE.BufferGeometry[], mat: THREE.Material, castShadow = true) => {
    if (geoms.length === 0) return;
    const merged = mergeStaticGeometries(geoms);
    for (const g of geoms) g.dispose();
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    group.add(mesh);
  };

  addMergedPart(wallGeoms, wallMat, true);
  addMergedPart(trimGeoms, trimMat, true);
  addMergedPart(roofGeoms, roofMat, true);
  addMergedPart(metalGeoms, metalMat, true);
  addMergedPart(glassGeoms, glassMat, false);

  if (spec.signText) {
    const signMat = new THREE.MeshStandardMaterial({
      map: createShopSignTexture(spec.signText, spec.accentColor),
      emissive: 0xffffff,
      emissiveMap: createShopSignTexture(spec.signText, spec.accentColor),
      emissiveIntensity: 0.35,
      roughness: 0.35,
    });
    const signMesh = new THREE.Mesh(new THREE.BoxGeometry(Math.min(w * 0.65, 4.2), 0.9, 0.18), signMat);
    signMesh.position.set(0, 3.65, d * 0.5 + 0.16);
    group.add(signMesh);
  }

  // Register solid static collider in Rapier physics
  if (physics) {
    physics.addStaticBox(
      spec.x,
      spec.y + totalH * 0.5 + 0.2,
      spec.z,
      w * 0.5,
      totalH * 0.5 + 0.2,
      d * 0.5,
      spec.rotY,
      0.85
    );
  }

  return { group, windowMaterials: [glassMat] };
}

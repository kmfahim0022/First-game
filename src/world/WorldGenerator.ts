import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { TerrainSystem } from './TerrainSystem';
import { BuildingSpec, createDetailedBuilding } from '../modeling/BuildingModeler';
import {
  createProceduralTree,
  createRoadSystem,
  createStreetFurniture,
  createVegetation,
  createWaterSurface,
} from '../modeling/EnvironmentModeler';
import { createRng } from '../modeling/ProceduralTexture';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import { createBeveledBox as makeBeveledBox } from '../modeling/GeometryBuilder';
import { buildParallaxAnomalies } from '../parallax/ImpossibleCityBuilder';
import { RealityEngine } from '../parallax/RealityEngine';

export interface DynamicCrate {
  mesh: THREE.Mesh;
  body: RAPIER.RigidBody;
}

export interface WorldBuildResult {
  terrain: TerrainSystem;
  roadMaterial: THREE.MeshStandardMaterial;
  waterMesh: THREE.Mesh;
  waterMaterial: THREE.ShaderMaterial;
  lampMaterials: THREE.MeshStandardMaterial[];
  lampLights: THREE.PointLight[];
  windowMaterials: THREE.MeshStandardMaterial[];
  benchPositions: Array<{ pos: THREE.Vector3; rotY: number }>;
  windUniforms: { uTime: { value: number }; uWindStrength: { value: number } };
  dynamicCrates: DynamicCrate[];
}

export function generateWorld(
  scene: THREE.Scene,
  physics: PhysicsWorld,
  reality: RealityEngine
): WorldBuildResult {
  const terrain = new TerrainSystem();
  scene.add(terrain.buildMeshes());
  terrain.registerPhysics(physics);

  const windUniforms = {
    uTime: { value: 0 },
    uWindStrength: { value: 0.7 },
  };

  // Roads & Bridge
  const { group: roadGroup, roadMaterial } = createRoadSystem(terrain, physics);
  scene.add(roadGroup);

  // Water Surface
  const { waterMesh, waterMaterial } = createWaterSurface(terrain.getWaterLevel());
  scene.add(waterMesh);

  // Buildings with Architectural Variation (north-east block (-2, -34) is reserved for THE IMPOSSIBLE BUILDING!)
  const buildingSpecs: BuildingSpec[] = [
    // Town Center Plaza & Shops
    { x: -34, y: 2.0, z: -16, rotY: 0, width: 12, depth: 10, floors: 2, archetype: 'commercial_shop', wallColor: 0xc2b8a3, accentColor: 0x1e40af, signText: 'PARALLAX LAB' },
    { x: -34, y: 2.0, z: 16, rotY: Math.PI, width: 11, depth: 9.5, floors: 3, archetype: 'civic_tower', wallColor: 0x9ca3af, accentColor: 0x0f766e, signText: 'CIVIC HUB' },
    { x: -2, y: 2.0, z: -16, rotY: 0, width: 13, depth: 10, floors: 2, archetype: 'commercial_shop', wallColor: 0xb88b68, accentColor: 0xb45309, signText: 'GARAGE' },
    { x: -2, y: 2.0, z: 16, rotY: Math.PI, width: 10.5, depth: 10.5, floors: 4, archetype: 'civic_tower', wallColor: 0x8d99ae, accentColor: 0x334155 },

    // North & South Residential Apartments
    { x: -36, y: 2.0, z: -32, rotY: Math.PI / 2, width: 9, depth: 8.5, floors: 3, archetype: 'civic_tower', wallColor: 0x8f4c3a, accentColor: 0x4b5563 },
    { x: -36, y: 2.0, z: 32, rotY: Math.PI / 2, width: 9.5, depth: 8.5, floors: 2, archetype: 'townhouse', wallColor: 0x9a6b4c, accentColor: 0x3f4c3b },
    { x: -2, y: 2.0, z: 32, rotY: -Math.PI / 2, width: 9.5, depth: 8.5, floors: 2, archetype: 'townhouse', wallColor: 0xa6896b, accentColor: 0x5d4037 },

    // West District Apartments & Mall
    { x: -42, y: 2.0, z: -60, rotY: 0, width: 10, depth: 8.5, floors: 2, archetype: 'townhouse', wallColor: 0x8a5a44, accentColor: 0x374151 },
    { x: -42, y: 2.0, z: 60, rotY: Math.PI, width: 12, depth: 9.0, floors: 3, archetype: 'commercial_shop', wallColor: 0xb08968, accentColor: 0x0f766e, signText: 'METRO MALL' },

    // East Harbor & Outpost Warehouse across the Bridge
    { x: 64, y: 2.0, z: -18, rotY: Math.PI / 2, width: 14, depth: 11, floors: 2, archetype: 'harbor_warehouse', wallColor: 0x64748b, accentColor: 0xc2410c, signText: 'DOCKS' },
    { x: 88, y: 2.0, z: 16, rotY: -Math.PI / 2, width: 12, depth: 10, floors: 2, archetype: 'commercial_shop', wallColor: 0x94a3b8, accentColor: 0x0369a1, signText: 'OUTPOST' },
  ];

  const windowMaterials: THREE.MeshStandardMaterial[] = [];
  for (const spec of buildingSpecs) {
    const b = createDetailedBuilding(spec, physics);
    scene.add(b.group);
    windowMaterials.push(...b.windowMaterials);
  }

  // Construct THE IMPOSSIBLE BUILDING (30F) & City-wide PARALLAX Reality Anomalies
  const anomalies = buildParallaxAnomalies(scene, physics, reality);
  windowMaterials.push(...anomalies.windowMaterials);

  // Procedural Trees scattered across hills and parks
  const rng = createRng(7712);
  let treesPlaced = 0;
  for (let i = 0; i < 240 && treesPlaced < 72; i++) {
    const tx = (rng() - 0.5) * 235;
    const tz = (rng() - 0.5) * 235;
    if (terrain.isOnRoad(tx, tz)) continue;
    // Keep clear of town center & buildings
    if (Math.abs(tx + 22) < 42 && Math.abs(tz) < 55) continue;
    if (Math.abs(tx - 76) < 22 && Math.abs(tz) < 34) continue;
    const canalDist = Math.abs(tx - (34 + Math.sin(tz * 0.025) * 4.5));
    if (canalDist < 15) continue;

    const ty = terrain.getHeightAt(tx, tz);
    if (ty < terrain.getWaterLevel() + 0.8 || ty > 15) continue;

    const tree = createProceduralTree(1000 + i * 17, windUniforms, treesPlaced);
    tree.position.set(tx, ty - 0.1, tz);
    const scale = 0.85 + rng() * 0.45;
    tree.scale.setScalar(scale);
    scene.add(tree);
    physics.addStaticBox(tx, ty + 1.8, tz, 0.32 * scale, 1.8, 0.32 * scale, 0, 0.7);
    treesPlaced++;
  }

  // Instanced Grass & Rocks
  scene.add(createVegetation(terrain, windUniforms, 2200, 90));

  // Street Furniture
  const furniture = createStreetFurniture(terrain, physics);
  scene.add(furniture.group);

  // Physical Dynamic Cargo Crates (can be pushed by player or rammed by vehicle!)
  const dynamicCrates: DynamicCrate[] = [];
  const crateMat = new THREE.MeshStandardMaterial({ color: 0xb47b44, roughness: 0.78, metalness: 0.08 });
  const crateCoords: Array<[number, number]> = [
    [-25, -8],
    [-25, -6.8],
    [-23.8, -7.4],
    [56, -8],
    [57.2, -8],
    [56.6, -6.8],
  ];
  for (const [cx, cz] of crateCoords) {
    const cy = terrain.getHeightAt(cx, cz) + 0.55;
    const mesh = new THREE.Mesh(makeBeveledBox(0.9, 0.9, 0.9, 0.04, 1), crateMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.position.set(cx, cy, cz);
    scene.add(mesh);

    const { body } = physics.addDynamicBox(cx, cy, cz, 0.45, 0.45, 0.45, 35, 0.25);
    dynamicCrates.push({ mesh, body });
  }

  return {
    terrain,
    roadMaterial,
    waterMesh,
    waterMaterial,
    lampMaterials: furniture.lampMaterials,
    lampLights: furniture.lampLights,
    windowMaterials,
    benchPositions: furniture.benchPositions,
    windUniforms,
    dynamicCrates,
  };
}

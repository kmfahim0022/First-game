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
import { CityChunkStreamer } from './CityChunkStreamer';
import { LivingCitySystem } from './LivingCitySystem';

export interface DynamicCrate {
  mesh: THREE.Mesh;
  body: RAPIER.RigidBody;
}

export interface WorldBuildResult {
  terrain: TerrainSystem;
  cityStreamer: CityChunkStreamer;
  livingCity: LivingCitySystem;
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

  // Multi-Level Metropolitan Roads, Bridges, Elevated Skyway, Tunnel & Traffic Signals
  const { group: roadGroup, roadMaterial, signals, tunnelLights } = createRoadSystem(terrain, physics);
  scene.add(roadGroup);

  // Expanded Water Surface covering Canal, Harbor Lake & Bay
  const { waterMesh, waterMaterial } = createWaterSurface(terrain.getWaterLevel());
  scene.add(waterMesh);

  // Handcrafted Nexora Central Plaza Buildings (all positions & physics colliders preserved 100%)
  const buildingSpecs: BuildingSpec[] = [
    { x: -34, y: 2.0, z: -16, rotY: 0, width: 12, depth: 10, floors: 2, archetype: 'commercial_shop', wallColor: 0x1e293b, accentColor: 0x0284c7, signText: 'SYNAPSE LAB' },
    { x: -34, y: 2.0, z: 16, rotY: Math.PI, width: 11, depth: 9.5, floors: 3, archetype: 'civic_tower', wallColor: 0x263248, accentColor: 0x06b6d4, signText: 'NEXORA HUB' },
    { x: -2, y: 2.0, z: -16, rotY: 0, width: 13, depth: 10, floors: 2, archetype: 'commercial_shop', wallColor: 0x1e293b, accentColor: 0xd97706, signText: 'CYBER GARAGE' },
    { x: -2, y: 2.0, z: 16, rotY: Math.PI, width: 10.5, depth: 10.5, floors: 4, archetype: 'civic_tower', wallColor: 0x334155, accentColor: 0x7c3aed },

    { x: -36, y: 2.0, z: -32, rotY: Math.PI / 2, width: 9, depth: 8.5, floors: 3, archetype: 'civic_tower', wallColor: 0x1e293b, accentColor: 0x0ea5e9 },
    { x: -36, y: 2.0, z: 32, rotY: Math.PI / 2, width: 9.5, depth: 8.5, floors: 2, archetype: 'townhouse', wallColor: 0x334155, accentColor: 0x0f766e },
    { x: -2, y: 2.0, z: 32, rotY: -Math.PI / 2, width: 9.5, depth: 8.5, floors: 2, archetype: 'townhouse', wallColor: 0x273043, accentColor: 0x0284c7 },

    { x: -42, y: 2.0, z: -60, rotY: 0, width: 10, depth: 8.5, floors: 2, archetype: 'townhouse', wallColor: 0x1e293b, accentColor: 0x334155 },
    { x: -42, y: 2.0, z: 60, rotY: Math.PI, width: 12, depth: 9.0, floors: 3, archetype: 'commercial_shop', wallColor: 0x1e293b, accentColor: 0x06b6d4, signText: 'HELIOS MALL' },

    { x: 64, y: 2.0, z: -18, rotY: Math.PI / 2, width: 14, depth: 11, floors: 2, archetype: 'harbor_warehouse', wallColor: 0x1e293b, accentColor: 0xd97706, signText: 'ORBITAL DOCKS' },
    { x: 88, y: 2.0, z: 16, rotY: -Math.PI / 2, width: 12, depth: 10, floors: 2, archetype: 'commercial_shop', wallColor: 0x334155, accentColor: 0x0284c7, signText: 'SECTOR OUTPOST' },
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

  // Streaming Massive Metropolitan Districts (10x10 Chunks = 1280m NEXORA CITY!)
  const cityStreamer = new CityChunkStreamer(scene, terrain, physics, reality, windUniforms);
  windowMaterials.push(...cityStreamer.matLib.windowMaterials);

  // Living City Simulation: Working Traffic Signals, Multi-Type AI Vehicles, Monorail, Sky-Drones & Crowds
  const livingCity = new LivingCitySystem(scene, terrain, signals);

  // Core Perimeter Trees
  const rng = createRng(7712);
  let treesPlaced = 0;
  for (let i = 0; i < 180 && treesPlaced < 44; i++) {
    const tx = (rng() - 0.5) * 260;
    const tz = (rng() - 0.5) * 260;
    if (terrain.isOnRoad(tx, tz)) continue;
    if (Math.abs(tx + 22) < 44 && Math.abs(tz) < 58) continue;
    if (Math.abs(tx - 76) < 24 && Math.abs(tz) < 36) continue;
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

  // Instanced Grass & Rocks across Parks & Countryside
  scene.add(createVegetation(terrain, windUniforms, 3600, 180));

  // Street Furniture
  const furniture = createStreetFurniture(terrain, physics);
  scene.add(furniture.group);

  // Physical Dynamic Cargo Crates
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
    cityStreamer,
    livingCity,
    roadMaterial,
    waterMesh,
    waterMaterial,
    lampMaterials: [
      ...furniture.lampMaterials,
      ...cityStreamer.matLib.lampMaterials,
      ...tunnelLights,
    ],
    lampLights: furniture.lampLights,
    windowMaterials,
    benchPositions: furniture.benchPositions,
    windUniforms,
    dynamicCrates,
  };
}

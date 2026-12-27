import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import {
  CHUNK_GRID,
  CHUNK_SIZE,
  DistrictType,
  ROAD_Y,
  ROUNDABOUTS,
  TUNNEL_SPEC,
  WORLD_HALF,
  getCanalCenterX,
  getDistrictAt,
  isInHarborLake,
  isOnCityRoad,
} from './CityBlueprint';
import { TerrainSystem } from './TerrainSystem';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import { RealityEngine } from '../parallax/RealityEngine';
import {
  MetroBuildingArchetype,
  MetroBuildingSpec,
  MetroMaterialLibrary,
  buildMetroBuilding,
} from '../modeling/MetroArchitecture';
import { createRng } from '../modeling/ProceduralTexture';
import { createProceduralTree } from '../modeling/EnvironmentModeler';
import { createBeveledBox } from '../modeling/GeometryBuilder';

interface CityChunk {
  key: string;
  cx: number;
  cz: number;
  district: DistrictType;
  built: boolean;
  group: THREE.Group;
  lods: THREE.LOD[];
  colliders: RAPIER.Collider[];
}

const SHOP_NAMES = ['HELIOS GALLERIA', 'SYNAPSE TECH', 'NEXORA MART', 'CYBER CAFE', 'QUANTUM PLAZA', 'AETHER LABS'];
const CIVIC_NAMES = ['NEXORA UNIV.', 'CYBER MED CTR', 'QUANTUM ARCHIVE', 'BIOMED HALL'];

export class CityChunkStreamer {
  public readonly rootGroup = new THREE.Group();
  public readonly matLib = new MetroMaterialLibrary();
  private chunks: CityChunk[] = [];
  private terrain: TerrainSystem;
  private physics: PhysicsWorld;
  private reality: RealityEngine;
  private windUniforms: { uTime: { value: number }; uWindStrength: { value: number } };
  private detailRadius = 460;

  constructor(
    scene: THREE.Scene,
    terrain: TerrainSystem,
    physics: PhysicsWorld,
    reality: RealityEngine,
    windUniforms: { uTime: { value: number }; uWindStrength: { value: number } }
  ) {
    this.rootGroup.name = 'StreamingCityDistricts';
    this.terrain = terrain;
    this.physics = physics;
    this.reality = reality;
    this.windUniforms = windUniforms;
    scene.add(this.rootGroup);

    const start = -WORLD_HALF + CHUNK_SIZE * 0.5;
    for (let ix = 0; ix < CHUNK_GRID; ix++) {
      for (let iz = 0; iz < CHUNK_GRID; iz++) {
        const cx = start + ix * CHUNK_SIZE;
        const cz = start + iz * CHUNK_SIZE;
        const district = getDistrictAt(cx, cz);
        const group = new THREE.Group();
        group.name = `Chunk_${ix}_${iz}_${district}`;
        this.rootGroup.add(group);

        const chunk: CityChunk = {
          key: `${ix}_${iz}`,
          cx,
          cz,
          district,
          built: false,
          group,
          lods: [],
          colliders: [],
        };
        this.chunks.push(chunk);

        // Immediately materialize the inner downtown + core perimeter chunks around spawn
        if (Math.hypot(cx, cz) < 250) {
          this.buildChunk(chunk, ix * 100 + iz + 1);
        }
      }
    }
  }

  public setDetailRadius(radius: number): void {
    this.detailRadius = Math.max(260, Math.min(620, radius));
  }

  private isPlotBlocked(x: number, z: number, halfSpan: number): boolean {
    // 1. Preserve original PARALLAX core plaza bounds cleanly (already hand-crafted in WorldGenerator)
    if (x > -80 && x < 100 && z > -72 && z < 72) return true;
    // 2. Keep clear of canal & harbor lake
    if (Math.abs(x - getCanalCenterX(z)) < 17 + halfSpan) return true;
    if (isInHarborLake(x, z)) return true;
    // 3. Keep clear of tunnel ramp corridor
    if (Math.abs(x - TUNNEL_SPEC.x) < 12 + halfSpan && z > TUNNEL_SPEC.zStart - 10 && z < TUNNEL_SPEC.zEnd + 10) {
      return true;
    }
    // 4. Keep clear of roundabouts & elevated skyway corridors (x=±215, z=±215) & ramps
    for (const rb of ROUNDABOUTS) {
      if (Math.hypot(x - rb.x, z - rb.z) < rb.outerR + halfSpan + 3) return true;
    }
    if (Math.abs(Math.abs(x) - 215) < 9.5 + halfSpan && Math.abs(z) < 228) return true;
    if (Math.abs(Math.abs(z) - 215) < 9.5 + halfSpan && Math.abs(x) < 228) return true;
    if (Math.abs(Math.abs(x) - 204) < 8 + halfSpan && z > -205 && z < -120) return true;

    // 5. Check road clearance around lot center and corners
    const pts = [
      [x, z],
      [x - halfSpan, z - halfSpan],
      [x + halfSpan, z - halfSpan],
      [x - halfSpan, z + halfSpan],
      [x + halfSpan, z + halfSpan],
    ];
    for (const [px, pz] of pts) {
      if (isOnCityRoad(px, pz)) return true;
    }
    return false;
  }

  private buildChunk(chunk: CityChunk, seed: number): void {
    if (chunk.built) return;
    chunk.built = true;
    const rng = createRng(seed * 937 + 17);

    // Special BioDome Waterfront Promenade & Holo-Pavilion in South-Central Park Lake
    if (Math.abs(chunk.cx - 64) < 70 && Math.abs(chunk.cz - 192) < 70) {
      this.buildParkLakeLandmarks(chunk);
    }

    // Generate buildings in a deterministic block sub-grid inside each 128m chunk
    const cellStep = chunk.district === 'countryside' ? 48 : chunk.district === 'suburban' ? 32 : 34;
    const startOff = -CHUNK_SIZE * 0.5 + cellStep * 0.55;

    for (let ox = startOff; ox < CHUNK_SIZE * 0.48; ox += cellStep) {
      for (let oz = startOff; oz < CHUNK_SIZE * 0.48; oz += cellStep) {
        const bx = chunk.cx + ox + (rng() - 0.5) * 4;
        const bz = chunk.cz + oz + (rng() - 0.5) * 4;
        const dType = getDistrictAt(bx, bz);

        if (dType === 'core_plaza') continue;

        if (dType === 'park_lake') {
          if (!this.isPlotBlocked(bx, bz, 3.0) && rng() < 0.72) {
            const ty = this.terrain.getHeightAt(bx, bz);
            if (ty > this.terrain.waterLevel + 0.6) {
              const tree = createProceduralTree(Math.floor(rng() * 99999), this.windUniforms, Math.floor(rng() * 4));
              tree.position.set(bx, ty - 0.08, bz);
              tree.scale.setScalar(0.95 + rng() * 0.55);
              chunk.group.add(tree);
            }
          }
          continue;
        }

        if (dType === 'countryside') {
          if (!this.isPlotBlocked(bx, bz, 3.5)) {
            const ty = this.terrain.getHeightAt(bx, bz);
            if (ty > this.terrain.waterLevel + 0.8 && ty < 22 && rng() < 0.55) {
              const tree = createProceduralTree(Math.floor(rng() * 99999), this.windUniforms, Math.floor(rng() * 4));
              tree.position.set(bx, ty - 0.1, bz);
              tree.scale.setScalar(1.0 + rng() * 0.65);
              chunk.group.add(tree);
            } else if (ty > 2 && ty < 14 && rng() < 0.18) {
              const built = buildMetroBuilding(
                {
                  x: bx,
                  y: ty,
                  z: bz,
                  rotY: Math.floor(rng() * 4) * (Math.PI / 2),
                  width: 11,
                  depth: 9,
                  floors: 1,
                  archetype: 'suburban_house',
                  wallColorHex: 0x334155,
                  accentColorHex: 0x0f172a,
                  neonColorHex: 0x22d3ee,
                },
                this.matLib,
                this.physics,
                this.reality,
                seed
              );
              chunk.group.add(built.lod);
              chunk.lods.push(built.lod);
              chunk.colliders.push(...built.colliders);
            }
          }
          continue;
        }

        const spec = this.makeDistrictBuildingSpec(bx, bz, dType, rng, seed + Math.floor(ox + oz));
        if (!spec) continue;
        const halfR = Math.max(spec.width, spec.depth) * 0.55 + 1.5;
        if (this.isPlotBlocked(bx, bz, halfR)) continue;

        const gy = this.terrain.getHeightAt(bx, bz);
        if (gy < this.terrain.waterLevel + 0.6) continue;
        spec.y = gy;

        const built = buildMetroBuilding(spec, this.matLib, this.physics, this.reality, seed + Math.floor(Math.abs(bx + bz)));
        chunk.group.add(built.lod);
        chunk.lods.push(built.lod);
        chunk.colliders.push(...built.colliders);

        if (dType === 'industrial_port' && rng() < 0.45 && !this.isPlotBlocked(bx + 12, bz, 3.5)) {
          this.addContainerStack(chunk, bx + 11.5, gy, bz, rng);
        }
      }
    }

    for (let t = 0; t < 4; t++) {
      const tx = chunk.cx + (rng() - 0.5) * (CHUNK_SIZE - 16);
      const tz = chunk.cz + (rng() - 0.5) * (CHUNK_SIZE - 16);
      if (this.isPlotBlocked(tx, tz, 2.2)) continue;
      const ty = this.terrain.getHeightAt(tx, tz);
      if (ty < this.terrain.waterLevel + 0.8 || ty > 20) continue;
      if (chunk.district === 'downtown_cbd' || chunk.district === 'industrial_port') continue;
      const tree = createProceduralTree(Math.floor(rng() * 99999), this.windUniforms, t);
      tree.position.set(tx, ty - 0.08, tz);
      tree.scale.setScalar(0.85 + rng() * 0.45);
      chunk.group.add(tree);
    }
  }

  private makeDistrictBuildingSpec(
    x: number,
    z: number,
    district: DistrictType,
    rng: () => number,
    seed: number
  ): MetroBuildingSpec | null {
    const rotY = Math.floor(rng() * 4) * (Math.PI / 2);
    const neonPalette = [0x22d3ee, 0xa855f7, 0xf59e0b, 0x10b981, 0x38bdf8];
    const neonColorHex = neonPalette[Math.abs(seed) % neonPalette.length];

    if (district === 'downtown_cbd') {
      const isArcology = rng() < 0.56;
      return {
        x,
        y: ROAD_Y,
        z,
        rotY,
        width: 15 + rng() * 6,
        depth: 14 + rng() * 6,
        floors: 14 + Math.floor(rng() * 18), // 14–31 floor futuristic towers!
        archetype: isArcology ? 'futuristic_arcology' : 'skyscraper_glass',
        wallColorHex: [0x0f172a, 0x1e293b, 0x1e2436, 0x263248][Math.abs(seed) % 4],
        accentColorHex: [0x0284c7, 0x7c3aed, 0x0ea5e9, 0xd97706][Math.abs(seed) % 4],
        neonColorHex,
        hasBillboard: rng() < 0.42,
        hasHelipad: isArcology && Math.abs(seed) % 3 === 0,
      };
    }

    if (district === 'office_tech') {
      return {
        x,
        y: ROAD_Y,
        z,
        rotY,
        width: 14 + rng() * 5,
        depth: 13 + rng() * 5,
        floors: 6 + Math.floor(rng() * 8),
        archetype: rng() < 0.42 ? 'futuristic_arcology' : 'office_tower',
        wallColorHex: [0x1e293b, 0x334155, 0x0f172a][Math.abs(seed) % 3],
        accentColorHex: [0x06b6d4, 0x3b82f6, 0x10b981][Math.abs(seed) % 3],
        neonColorHex: 0x22d3ee,
        hasBillboard: rng() < 0.3,
        hasHelipad: Math.abs(seed) % 5 === 0,
      };
    }

    if (district === 'commercial_mall') {
      const sign = SHOP_NAMES[Math.abs(seed) % SHOP_NAMES.length];
      return {
        x,
        y: ROAD_Y,
        z,
        rotY,
        width: 17 + rng() * 5,
        depth: 13 + rng() * 4,
        floors: 2 + Math.floor(rng() * 4),
        archetype: 'shopping_mall',
        wallColorHex: [0x1e293b, 0x27272a, 0x334155][Math.abs(seed) % 3],
        accentColorHex: [0x0284c7, 0xd97706, 0x7c3aed, 0x059669][Math.abs(seed) % 4],
        neonColorHex,
        signText: sign,
        hasBillboard: rng() < 0.56,
      };
    }

    if (district === 'university_hospital') {
      const isHospital = Math.abs(seed) % 3 === 0;
      const sign = isHospital ? 'NEXORA MED CTR' : CIVIC_NAMES[Math.abs(seed) % CIVIC_NAMES.length];
      return {
        x,
        y: ROAD_Y,
        z,
        rotY,
        width: 18 + rng() * 4,
        depth: 14 + rng() * 4,
        floors: 3 + Math.floor(rng() * 4),
        archetype: 'civic_campus',
        wallColorHex: isHospital ? 0x334155 : 0x1e293b,
        accentColorHex: isHospital ? 0xe11d48 : 0x0284c7,
        neonColorHex: isHospital ? 0xf43f5e : 0x38bdf8,
        signText: sign,
        isHospital,
      };
    }

    if (district === 'residential_apts') {
      return {
        x,
        y: ROAD_Y,
        z,
        rotY,
        width: 12 + rng() * 4,
        depth: 11 + rng() * 4,
        floors: 6 + Math.floor(rng() * 7),
        archetype: rng() < 0.25 ? 'futuristic_arcology' : 'apartment_complex',
        wallColorHex: [0x1e293b, 0x334155, 0x273043, 0x1f2937][Math.abs(seed) % 4],
        accentColorHex: [0x0ea5e9, 0x6366f1, 0x10b981][Math.abs(seed) % 3],
        neonColorHex: [0x38bdf8, 0x10b981, 0xc084fc][Math.abs(seed) % 3],
      };
    }

    if (district === 'industrial_port') {
      const arch: MetroBuildingArchetype = rng() < 0.78 ? 'industrial_warehouse' : 'office_tower';
      return {
        x,
        y: ROAD_Y,
        z,
        rotY,
        width: 16 + rng() * 6,
        depth: 12 + rng() * 5,
        floors: arch === 'industrial_warehouse' ? 2 : 4,
        archetype: arch,
        wallColorHex: [0x1e293b, 0x27272a, 0x334155][Math.abs(seed) % 3],
        accentColorHex: [0xd97706, 0x0284c7, 0x0f766e][Math.abs(seed) % 3],
        neonColorHex: 0xf59e0b,
      };
    }

    if (district === 'suburban') {
      return {
        x,
        y: ROAD_Y,
        z,
        rotY,
        width: 9 + rng() * 3,
        depth: 8 + rng() * 2.5,
        floors: rng() < 0.65 ? 2 : 1,
        archetype: 'suburban_house',
        wallColorHex: [0x334155, 0x475569, 0x1e293b, 0x3f3f46][Math.abs(seed) % 4],
        accentColorHex: [0x0f172a, 0x1e3a8a, 0x064e3b][Math.abs(seed) % 3],
        neonColorHex: 0x22d3ee,
      };
    }

    return null;
  }

  private addContainerStack(chunk: CityChunk, x: number, y: number, z: number, rng: () => number): void {
    const colors = [0x0284c7, 0xd97706, 0x0f766e, 0x6366f1];
    const h = 2.6;
    const tiers = rng() < 0.5 ? 2 : 1;
    for (let t = 0; t < tiers; t++) {
      const mat = this.matLib.getAccent(colors[Math.floor(rng() * colors.length)]);
      const m = new THREE.Mesh(createBeveledBox(2.5, h, 6.2, 0.04, 1), mat);
      m.position.set(x, y + h * 0.5 + t * h, z);
      m.castShadow = true;
      m.receiveShadow = true;
      chunk.group.add(m);
    }
    const col = this.physics.addStaticBox(x, y + tiers * h * 0.5, z, 1.25, tiers * h * 0.5, 3.1, 0, 0.8);
    chunk.colliders.push(col);
  }

  private buildParkLakeLandmarks(chunk: CityChunk): void {
    // Futuristic BioDome Illuminated Waterfront Pier extending into Harbor Lake at (44, 0.65, 190)
    const pierMat = this.matLib.getConcrete(0x1e293b);
    const pier = new THREE.Mesh(createBeveledBox(22, 0.35, 4.4, 0.03, 1), pierMat);
    pier.position.set(44, 0.65, 190);
    pier.receiveShadow = true;
    pier.castShadow = true;
    chunk.group.add(pier);
    chunk.colliders.push(this.physics.addStaticBox(44, 0.65, 190, 11, 0.18, 2.2, 0, 0.9));

    const neonRailMat = this.matLib.getNeon(0x22d3ee);
    for (const sz of [-2.1, 2.1]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(21.6, 0.09, 0.1), neonRailMat);
      strip.position.set(44, 0.88, 190 + sz);
      chunk.group.add(strip);
    }

    // Futuristic BioDome Pavilion beside Lake at (20, 2.0, 185)
    const gy = this.terrain.getHeightAt(20, 185);
    const gazebo = new THREE.Group();
    gazebo.position.set(20, gy, 185);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 4.7, 0.45, 12), this.matLib.darkSteel);
    base.position.y = 0.22;
    gazebo.add(base);
    const ringGlow = new THREE.Mesh(new THREE.TorusGeometry(4.5, 0.09, 8, 24), this.matLib.getNeon(0x10b981));
    ringGlow.rotation.x = Math.PI / 2;
    ringGlow.position.y = 0.48;
    gazebo.add(ringGlow);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 3.6, 8), this.matLib.brightAluminum);
      post.position.set(Math.cos(a) * 3.5, 2.0, Math.sin(a) * 3.5);
      gazebo.add(post);
    }
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(4.4, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5),
      this.matLib.glassCurtain
    );
    dome.position.y = 3.7;
    gazebo.add(dome);
    chunk.group.add(gazebo);
  }

  public update(dt: number, elapsed: number, camera: THREE.Camera, focusPos: THREE.Vector3): void {
    this.matLib.updateBillboards(dt, elapsed);

    // 1. Background Stream up to 1 nearby unbuilt chunk per frame
    let bestUnbuilt: CityChunk | null = null;
    let bestDist = this.detailRadius;
    for (let i = 0; i < this.chunks.length; i++) {
      const c = this.chunks[i];
      if (!c.built) {
        const d = Math.hypot(c.cx - focusPos.x, c.cz - focusPos.z);
        if (d < bestDist) {
          bestDist = d;
          bestUnbuilt = c;
        }
      }
    }
    if (bestUnbuilt) {
      this.buildChunk(bestUnbuilt, Math.abs(Math.round(bestUnbuilt.cx + bestUnbuilt.cz * 3)));
    }

    // 2. Visibility Culling, Collider Pooling Toggle & Distance LOD per Chunk
    const visRadius = this.detailRadius + 140;
    for (const c of this.chunks) {
      if (!c.built) continue;
      const d = Math.hypot(c.cx - focusPos.x, c.cz - focusPos.z);
      const visible = d <= visRadius;
      c.group.visible = visible;

      // Enable colliders only within physics range (~260m) to save Rapier broadphase cost on mobile!
      const physActive = d <= 265;
      for (const col of c.colliders) {
        if (col.isEnabled() !== physActive) {
          col.setEnabled(physActive);
        }
      }

      if (visible) {
        for (const lod of c.lods) {
          lod.update(camera);
        }
      }
    }
  }
}

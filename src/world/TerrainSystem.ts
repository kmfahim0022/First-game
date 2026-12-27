import * as THREE from 'three';
import { TerrainSampler } from '../core/types';
import { createGrassTerrainTextureSet, fbm2D } from '../modeling/ProceduralTexture';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import {
  CHUNK_GRID,
  CHUNK_SIZE,
  ROAD_Y,
  WATER_LEVEL,
  WORLD_HALF,
  WORLD_SIZE,
  getCanalCenterX,
  getTunnelDepth,
  isOnCityRoad,
} from './CityBlueprint';

interface TerrainChunkEntry {
  ix: number;
  iz: number;
  cx: number;
  cz: number;
  lod: THREE.LOD | null;
  active: boolean;
}

export class TerrainSystem implements TerrainSampler {
  public readonly worldSize = WORLD_SIZE;
  public readonly halfSize = WORLD_HALF;
  public readonly chunkCount = CHUNK_GRID;
  public readonly chunkSize = CHUNK_SIZE;
  public readonly waterLevel = WATER_LEVEL;
  public readonly group = new THREE.Group();

  private chunks: TerrainChunkEntry[] = [];
  private material: THREE.MeshStandardMaterial;
  private buildQueue: TerrainChunkEntry[] = [];

  constructor() {
    this.group.name = 'TerrainChunks';
    const grassTex = createGrassTerrainTextureSet(28, 28);
    this.material = new THREE.MeshStandardMaterial({
      map: grassTex.map,
      normalMap: grassTex.normalMap,
      roughnessMap: grassTex.roughnessMap,
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.02,
    });
  }

  public getWaterLevel(): number {
    return this.waterLevel;
  }

  public isOnRoad(x: number, z: number): boolean {
    return isOnCityRoad(x, z);
  }

  public getHeightAt(x: number, z: number): number {
    // 1. Winding Canal Channel along x ~ 34
    const canalCenterX = getCanalCenterX(z);
    const distToCanal = Math.abs(x - canalCenterX);
    let canalCarve = 0;
    if (distToCanal < 15.5) {
      const t = 1 - THREE.MathUtils.smoothstep(distToCanal, 6.5, 15.5);
      canalCarve = t * 5.2;
    }

    // 2. Grand Central Harbor Lake Basin (East of canal, z = 105..275)
    let lakeCarve = 0;
    if (z > 98 && z < 285 && x > 24 && x < 185) {
      const lx = (x - 105) / 72;
      const lz = (z - 190) / 82;
      const r2 = lx * lx + lz * lz;
      if (r2 < 1.15) {
        const lt = 1 - THREE.MathUtils.smoothstep(Math.sqrt(r2), 0.72, 1.07);
        lakeCarve = lt * 4.6;
      }
    }

    // 3. Metropolitan Basin Plateau (flat urban elevation y = 2.0 covering [-425, 425])
    const dxUrban = Math.max(0, Math.abs(x) - 385);
    const dzUrban = Math.max(0, Math.abs(z) - 385);
    const urbanDist = Math.hypot(dxUrban, dzUrban);
    const urbanBlend = 1 - THREE.MathUtils.smoothstep(urbanDist, 0, 75);

    // Cardinal Countryside Highways stay smoothly leveled to y = 2.0
    const onCardinalHwy =
      (Math.abs(z) < 11.5 && Math.abs(x) < 605) ||
      (Math.abs(x + 18) < 11.5 && Math.abs(z) < 605);
    const highwayBlend = onCardinalHwy
      ? 1 - THREE.MathUtils.smoothstep(Math.min(Math.abs(z), Math.abs(x + 18)), 6.5, 11.5)
      : 0;

    // Rolling Countryside Foothills & Outer Mountain Perimeter
    const hillNoise = fbm2D((x + 800) * 0.0055, (z + 800) * 0.0055, 4, 2026);
    const detailNoise = fbm2D((x + 300) * 0.028, (z + 300) * 0.028, 2, 3031);
    let naturalH = (hillNoise - 0.34) * 32 + (detailNoise - 0.5) * 2.2 + 2.0;

    const radialDist = Math.hypot(x, z);
    const ridgeMask = THREE.MathUtils.smoothstep(radialDist, 470, 625);
    naturalH += ridgeMask * (22 + hillNoise * 26);

    // South-East Coastal Bay Depression
    if (x > 390 && z > 220) {
      const bayT = THREE.MathUtils.smoothstep(Math.hypot(x - 390, z - 220), 0, 140);
      naturalH = THREE.MathUtils.lerp(naturalH, -3.4, bayT * 0.9);
    }

    const flatWeight = Math.max(urbanBlend, highwayBlend * 0.94);
    let h = THREE.MathUtils.lerp(naturalH, 2.0, flatWeight);

    // Preserve tunnel underpass cutout along x = -150, z = 105..225
    const tunnelDip = getTunnelDepth(x, z);
    if (tunnelDip > 0.01) {
      h = Math.min(h, ROAD_Y - tunnelDip);
    }

    // Carve Canal & Harbor Lake unless on a highway bridge corridor
    const onCanalBridge =
      Math.abs(z) < 9.5 ||
      Math.abs(z + 150) < 9.5 ||
      Math.abs(z + 265) < 9.5 ||
      Math.abs(z - 310) < 9.5;
    if (!onCanalBridge) {
      h -= Math.max(canalCarve, lakeCarve);
    } else if (canalCarve > 0) {
      h -= canalCarve; // Bridge deck spans over water channel; terrain floor stays underwater
    }

    return h;
  }

  public getNormalAt(x: number, z: number, out = new THREE.Vector3()): THREE.Vector3 {
    const eps = 0.6;
    const hL = this.getHeightAt(x - eps, z);
    const hR = this.getHeightAt(x + eps, z);
    const hD = this.getHeightAt(x, z - eps);
    const hU = this.getHeightAt(x, z + eps);
    return out.set(hL - hR, 2 * eps, hD - hU).normalize();
  }

  private buildChunkGeometry(cx: number, cz: number, segs: number): THREE.BufferGeometry {
    const geom = new THREE.PlaneGeometry(this.chunkSize, this.chunkSize, segs, segs);
    geom.rotateX(-Math.PI / 2);

    const pos = geom.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const cGrass = new THREE.Color(0x528041);
    const cPark = new THREE.Color(0x4a8c4a);
    const cDry = new THREE.Color(0x7a894a);
    const cRock = new THREE.Color(0x697079);
    const cSand = new THREE.Color(0xc4b586);
    const cUrban = new THREE.Color(0x6b747d);
    const cTemp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const wx = cx + pos.getX(i);
      const wz = cz + pos.getZ(i);
      const wy = this.getHeightAt(wx, wz);
      pos.setY(i, wy);

      const hDx = this.getHeightAt(wx + 1.0, wz) - wy;
      const hDz = this.getHeightAt(wx, wz + 1.0) - wy;
      const slope = Math.hypot(hDx, hDz);

      if (wy < this.waterLevel + 0.8) {
        cTemp.copy(cSand);
      } else if (slope > 0.52 || wy > 16.5) {
        cTemp.copy(cRock).lerp(cDry, THREE.MathUtils.clamp(1 - (slope - 0.52), 0, 0.35));
      } else if (Math.abs(wx) < 350 && Math.abs(wz) < 350 && !(wx > -100 && wx < 185 && wz > 85 && wz < 295)) {
        // Subtle urban turf / earth under city blocks
        const patch = fbm2D(wx * 0.04, wz * 0.04, 2, 505);
        cTemp.copy(cUrban).lerp(cGrass, 0.35 + patch * 0.35);
      } else if (wx > -110 && wx < 185 && wz > 85 && wz < 295) {
        const patch = fbm2D(wx * 0.04, wz * 0.04, 2, 606);
        cTemp.copy(cPark).lerp(cGrass, patch * 0.4);
      } else {
        const patch = fbm2D(wx * 0.02, wz * 0.02, 2, 505);
        cTemp.copy(cGrass).lerp(cDry, patch * 0.55);
      }

      colors[i * 3] = cTemp.r;
      colors[i * 3 + 1] = cTemp.g;
      colors[i * 3 + 2] = cTemp.b;
    }

    geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geom.computeVertexNormals();
    geom.computeBoundingBox();
    geom.computeBoundingSphere();
    return geom;
  }

  private materializeChunk(entry: TerrainChunkEntry): void {
    if (entry.lod) return;
    const lod = new THREE.LOD();
    lod.position.set(entry.cx, 0, entry.cz);

    const highGeom = this.buildChunkGeometry(entry.cx, entry.cz, 24);
    const highMesh = new THREE.Mesh(highGeom, this.material);
    highMesh.receiveShadow = true;
    lod.addLevel(highMesh, 0);

    const medGeom = this.buildChunkGeometry(entry.cx, entry.cz, 8);
    const medMesh = new THREE.Mesh(medGeom, this.material);
    medMesh.receiveShadow = true;
    lod.addLevel(medMesh, 190);

    entry.lod = lod;
    entry.active = true;
    this.group.add(lod);
  }

  public buildMeshes(): THREE.Group {
    const start = -this.halfSize + this.chunkSize * 0.5;
    for (let ix = 0; ix < this.chunkCount; ix++) {
      for (let iz = 0; iz < this.chunkCount; iz++) {
        const cx = start + ix * this.chunkSize;
        const cz = start + iz * this.chunkSize;
        const entry: TerrainChunkEntry = {
          ix,
          iz,
          cx,
          cz,
          lod: null,
          active: false,
        };
        this.chunks.push(entry);

        // Immediately build the central 5x5 core (~640m x 640m) around spawn; stream outer ring dynamically
        if (Math.hypot(cx, cz) < 340) {
          this.materializeChunk(entry);
        } else {
          this.buildQueue.push(entry);
        }
      }
    }
    return this.group;
  }

  public registerPhysics(physics: PhysicsWorld): void {
    // 224x224 heightfield covering 1,280m world (~5.7m spacing — fast, compact, continuous collision)
    const grid = 224;
    const heights = new Float32Array(grid * grid);
    const step = this.worldSize / (grid - 1);

    for (let col = 0; col < grid; col++) {
      for (let row = 0; row < grid; row++) {
        const x = -this.halfSize + col * step;
        const z = -this.halfSize + row * step;
        heights[col * grid + row] = this.getHeightAt(x, z);
      }
    }
    physics.addTerrainHeightfield(grid, grid, heights, this.worldSize, this.worldSize);
  }

  public updateLOD(camera: THREE.Camera, focusPos?: THREE.Vector3): void {
    // Stream 1 background outer terrain chunk per frame until all outer countryside ridges are built
    if (this.buildQueue.length > 0) {
      if (focusPos) {
        this.buildQueue.sort(
          (a, b) =>
            Math.hypot(a.cx - focusPos.x, a.cz - focusPos.z) -
            Math.hypot(b.cx - focusPos.x, b.cz - focusPos.z)
        );
      }
      const next = this.buildQueue.shift();
      if (next) this.materializeChunk(next);
    }

    for (const c of this.chunks) {
      if (!c.lod) continue;
      if (focusPos) {
        const d = Math.hypot(c.cx - focusPos.x, c.cz - focusPos.z);
        c.lod.visible = d < 680;
      }
      if (c.lod.visible) {
        c.lod.update(camera);
      }
    }
  }
}

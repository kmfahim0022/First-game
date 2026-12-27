import * as THREE from 'three';
import { TerrainSampler } from '../core/types';
import { createGrassTerrainTextureSet, fbm2D } from '../modeling/ProceduralTexture';
import { PhysicsWorld } from '../physics/PhysicsWorld';

export class TerrainSystem implements TerrainSampler {
  public readonly worldSize = 320;
  public readonly halfSize = 160;
  public readonly chunkCount = 5;
  public readonly chunkSize = 64;
  public readonly waterLevel = -0.55;
  public readonly group = new THREE.Group();

  private lodChunks: THREE.LOD[] = [];
  private material: THREE.MeshStandardMaterial;

  constructor() {
    this.group.name = 'TerrainChunks';
    const grassTex = createGrassTerrainTextureSet(8, 8);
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
    // Main E-W highway at z = 0 (from x = -72 to x = 92)
    if (Math.abs(z) < 6.0 && x > -74 && x < 94) return true;
    // Main N-S avenue at x = -18 (from z = -66 to z = 66)
    if (Math.abs(x + 18) < 5.5 && Math.abs(z) < 68) return true;
    // West avenue at x = -56
    if (Math.abs(x + 56) < 4.5 && Math.abs(z) < 52) return true;
    // North & South cross streets at z = ±46
    if ((Math.abs(z - 46) < 4.5 || Math.abs(z + 46) < 4.5) && x > -62 && x < 18) return true;
    // East outpost loop at x = 76
    if (Math.abs(x - 76) < 4.8 && Math.abs(z) < 38) return true;
    return false;
  }

  public getHeightAt(x: number, z: number): number {
    // Canal river channel centered along x = 34 (curving gently with z)
    const canalCenterX = 34 + Math.sin(z * 0.025) * 4.5;
    const distToCanal = Math.abs(x - canalCenterX);
    let canalCarve = 0;
    if (distToCanal < 15) {
      const t = 1 - THREE.MathUtils.smoothstep(distToCanal, 6.5, 15);
      canalCarve = t * 5.2;
    }

    // Town plateau (x in [-72, 20], z in [-66, 66]) smoothly flattened to y = 2.0
    const dxTown = Math.max(0, Math.abs(x + 26) - 42);
    const dzTown = Math.max(0, Math.abs(z) - 60);
    const townDist = Math.hypot(dxTown, dzTown);
    const townBlend = 1 - THREE.MathUtils.smoothstep(townDist, 0, 20);

    // East harbor/outpost flat pad around (76, 0)
    const dxOut = Math.max(0, Math.abs(x - 76) - 18);
    const dzOut = Math.max(0, Math.abs(z) - 34);
    const outBlend = 1 - THREE.MathUtils.smoothstep(Math.hypot(dxOut, dzOut), 0, 14);

    // Road corridor leveling
    const onHighway = Math.abs(z) < 9.5 && x > -76 && x < 96;
    const highwayBlend = onHighway ? 1 - THREE.MathUtils.smoothstep(Math.abs(z), 5.5, 9.5) : 0;

    // Natural hills outside flattened zones
    const hillNoise = fbm2D((x + 400) * 0.011, (z + 400) * 0.011, 4, 2026);
    const detailNoise = fbm2D((x + 200) * 0.045, (z + 200) * 0.045, 2, 3031);
    let naturalH = (hillNoise - 0.36) * 24 + (detailNoise - 0.5) * 1.8 + 2.0;

    // Scenic outer ridge ring beyond playable radius 118m
    const radialDist = Math.hypot(x, z);
    const ridgeMask = THREE.MathUtils.smoothstep(radialDist, 112, 158);
    naturalH += ridgeMask * (14 + hillNoise * 16);

    // South-East bay depression
    if (x > 96 && z > 42) {
      const bayT = THREE.MathUtils.smoothstep(Math.hypot(x - 96, z - 42), 0, 34);
      naturalH = THREE.MathUtils.lerp(naturalH, -2.6, bayT * 0.85);
    }

    const flatWeight = Math.max(townBlend, outBlend * 0.92, highwayBlend * 0.9);
    let h = THREE.MathUtils.lerp(naturalH, 2.0, flatWeight);
    h -= canalCarve;
    return h;
  }

  public getNormalAt(x: number, z: number, out = new THREE.Vector3()): THREE.Vector3 {
    const eps = 0.5;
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
    const cGrass = new THREE.Color(0x558443);
    const cDry = new THREE.Color(0x7c8b4a);
    const cRock = new THREE.Color(0x6e737b);
    const cSand = new THREE.Color(0xc2b280);
    const cTemp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const wx = cx + pos.getX(i);
      const wz = cz + pos.getZ(i);
      const wy = this.getHeightAt(wx, wz);
      pos.setY(i, wy);

      // Compute slope & elevation coloring
      const hDx = this.getHeightAt(wx + 0.8, wz) - wy;
      const hDz = this.getHeightAt(wx, wz + 0.8) - wy;
      const slope = Math.hypot(hDx, hDz) / 0.8;

      if (wy < this.waterLevel + 0.85) {
        cTemp.copy(cSand);
      } else if (slope > 0.55 || wy > 14.5) {
        cTemp.copy(cRock).lerp(cDry, THREE.MathUtils.clamp(1 - (slope - 0.55), 0, 0.4));
      } else {
        const patch = fbm2D(wx * 0.03, wz * 0.03, 2, 505);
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

  public buildMeshes(): THREE.Group {
    const start = -this.halfSize + this.chunkSize * 0.5;
    for (let ix = 0; ix < this.chunkCount; ix++) {
      for (let iz = 0; iz < this.chunkCount; iz++) {
        const cx = start + ix * this.chunkSize;
        const cz = start + iz * this.chunkSize;

        const lod = new THREE.LOD();
        lod.position.set(cx, 0, cz);

        const highGeom = this.buildChunkGeometry(cx, cz, 28);
        const highMesh = new THREE.Mesh(highGeom, this.material);
        highMesh.receiveShadow = true;
        lod.addLevel(highMesh, 0);

        const medGeom = this.buildChunkGeometry(cx, cz, 12);
        const medMesh = new THREE.Mesh(medGeom, this.material);
        medMesh.receiveShadow = true;
        lod.addLevel(medMesh, 105);

        this.lodChunks.push(lod);
        this.group.add(lod);
      }
    }
    return this.group;
  }

  public registerPhysics(physics: PhysicsWorld): void {
    // Rapier heightfield expects column-major array of (nrows * ncols)
    const grid = 96;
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

  public updateLOD(camera: THREE.Camera): void {
    for (const lod of this.lodChunks) {
      lod.update(camera);
    }
  }
}

import * as THREE from 'three';
import { TerrainSampler, WeatherType } from '../core/types';
import { createRng } from '../modeling/ProceduralTexture';

interface SplashParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  age: number;
  maxAge: number;
  maxScale: number;
}

const _dummy = new THREE.Object3D();
const _boltColor = new THREE.Color(0xdbeafe);

function createSoftMistTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(215, 228, 245, 0.32)');
  grad.addColorStop(0.55, 'rgba(195, 212, 232, 0.12)');
  grad.addColorStop(1, 'rgba(195, 212, 232, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class WeatherSystem {
  public currentWeather: WeatherType = 'clear';
  public windStrength = 0.8;
  public puddleCoverage = 0.0;
  public lightningFlash = 0.0;
  public lightningPos = new THREE.Vector3(40, 20, -40);

  // 1. Velocity-elongated Rain Streaks (LineSegments)
  private rainLines: THREE.LineSegments;
  private rainLinePositions: Float32Array;
  private rainDropSeeds: Float32Array;
  private readonly maxDrops = 2200;
  private activeDrops = 0;

  // 2. Ground Splash Ripples (InstancedMesh pool)
  private splashMesh: THREE.InstancedMesh;
  private splashes: SplashParticle[] = [];
  private readonly maxSplashes = 140;
  private splashCursor = 0;
  private splashSpawnTimer = 0;

  // 3. Drifting Storm Mist Particles
  private mistPoints: THREE.Points;
  private mistPositions: Float32Array;
  private readonly maxMist = 90;

  // 4. Dynamic Reflective Puddles (Custom GLSL Shader)
  private puddleMesh: THREE.Mesh;
  private puddleMaterial: THREE.ShaderMaterial;

  // 5. 3D Procedural Jagged Lightning Bolt
  private lightningBolt: THREE.LineSegments;
  private lightningBoltMat: THREE.LineBasicMaterial;
  private lightningCooldown = 2.0;
  private lightningFlickerPhase = 0;
  private lightningDuration = 0;

  private terrain: TerrainSampler;

  constructor(scene: THREE.Scene, terrain: TerrainSampler) {
    this.terrain = terrain;

    // --- Rain Streaks ---
    const rainGeom = new THREE.BufferGeometry();
    this.rainLinePositions = new Float32Array(this.maxDrops * 6); // 2 vertices per streak
    this.rainDropSeeds = new Float32Array(this.maxDrops * 3); // x, y, z local offsets
    for (let i = 0; i < this.maxDrops; i++) {
      const lx = (Math.random() - 0.5) * 48;
      const ly = Math.random() * 26;
      const lz = (Math.random() - 0.5) * 48;
      this.rainDropSeeds[i * 3] = lx;
      this.rainDropSeeds[i * 3 + 1] = ly;
      this.rainDropSeeds[i * 3 + 2] = lz;
      this.rainLinePositions[i * 6] = lx;
      this.rainLinePositions[i * 6 + 1] = ly;
      this.rainLinePositions[i * 6 + 2] = lz;
      this.rainLinePositions[i * 6 + 3] = lx;
      this.rainLinePositions[i * 6 + 4] = ly + 0.65;
      this.rainLinePositions[i * 6 + 5] = lz;
    }
    rainGeom.setAttribute('position', new THREE.BufferAttribute(this.rainLinePositions, 3));
    const rainMat = new THREE.LineBasicMaterial({
      color: 0xd0e7ff,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    this.rainLines = new THREE.LineSegments(rainGeom, rainMat);
    this.rainLines.frustumCulled = false;
    this.rainLines.visible = false;
    scene.add(this.rainLines);

    // --- Ground Splash Ripples ---
    const ringGeom = new THREE.RingGeometry(0.12, 0.2, 12);
    ringGeom.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.splashMesh = new THREE.InstancedMesh(ringGeom, ringMat, this.maxSplashes);
    this.splashMesh.frustumCulled = false;
    this.splashMesh.visible = false;
    for (let i = 0; i < this.maxSplashes; i++) {
      this.splashes.push({ active: false, x: 0, y: -100, z: 0, age: 0, maxAge: 0.35, maxScale: 1 });
      _dummy.position.set(0, -100, 0);
      _dummy.scale.setScalar(0.001);
      _dummy.updateMatrix();
      this.splashMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.splashMesh.instanceMatrix.needsUpdate = true;
    scene.add(this.splashMesh);

    // --- Storm Mist Particles ---
    const mistGeom = new THREE.BufferGeometry();
    this.mistPositions = new Float32Array(this.maxMist * 3);
    for (let i = 0; i < this.maxMist; i++) {
      this.mistPositions[i * 3] = (Math.random() - 0.5) * 58;
      this.mistPositions[i * 3 + 1] = 1.2 + Math.random() * 5.5;
      this.mistPositions[i * 3 + 2] = (Math.random() - 0.5) * 58;
    }
    mistGeom.setAttribute('position', new THREE.BufferAttribute(this.mistPositions, 3));
    const mistMat = new THREE.PointsMaterial({
      map: createSoftMistTexture(),
      size: 11,
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.mistPoints = new THREE.Points(mistGeom, mistMat);
    this.mistPoints.frustumCulled = false;
    this.mistPoints.visible = false;
    scene.add(this.mistPoints);

    // --- Dynamic Road & Plaza Puddles (Custom GLSL Shader) ---
    const puddleGeom = new THREE.PlaneGeometry(176, 148, 1, 1);
    puddleGeom.rotateX(-Math.PI / 2);
    this.puddleMaterial = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
      uniforms: {
        uTime: { value: 0 },
        uCoverage: { value: 0 },
        uRainIntensity: { value: 0 },
        uSkyColor: { value: new THREE.Color(0x6fb4e6) },
        uSunDir: { value: new THREE.Vector3(0.4, 0.7, 0.4).normalize() },
        uLightningFlash: { value: 0 },
        uFogColor: { value: new THREE.Color(0x9ecbe8) },
        uFogDensity: { value: 0.004 },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uCoverage;
        uniform float uRainIntensity;
        uniform vec3 uSkyColor;
        uniform vec3 uSunDir;
        uniform float uLightningFlash;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        varying vec3 vWorldPos;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }

        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
            mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        float fbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          for (int i = 0; i < 3; i++) {
            v += a * noise(p);
            p *= 2.07;
            a *= 0.5;
          }
          return v;
        }

        // Procedural raindrop ring ripples across puddle grid cells
        float rainRipples(vec2 uv, float t) {
          float total = 0.0;
          for (int layer = 0; layer < 2; layer++) {
            float scale = layer == 0 ? 1.8 : 3.1;
            vec2 gv = uv * scale;
            vec2 id = floor(gv);
            vec2 local = fract(gv) - 0.5;
            float seed = hash(id + float(layer) * 19.3);
            float cycle = fract(t * (1.1 + seed * 0.5) + seed * 7.0);
            vec2 center = (vec2(hash(id + 3.1), hash(id + 7.7)) - 0.5) * 0.55;
            float d = length(local - center);
            float ring = smoothstep(0.06, 0.0, abs(d - cycle * 0.42));
            total += ring * (1.0 - cycle);
          }
          return total;
        }

        void main() {
          if (uCoverage < 0.02) discard;

          // Restrict puddles to paved roads & town plaza
          vec2 p = vWorldPos.xz;
          bool onEW = abs(p.y) < 4.9 && p.x > -72.0 && p.x < 92.0 && (p.x < 17.5 || p.x > 50.5);
          bool onNS = abs(p.x + 18.0) < 4.5 && abs(p.y) < 64.0;
          bool onWest = abs(p.x + 56.0) < 3.8 && abs(p.y) < 48.0;
          bool onCross = (abs(p.y - 46.0) < 3.8 || abs(p.y + 46.0) < 3.8) && p.x > -60.0 && p.x < 16.0;
          bool onOutpost = abs(p.x - 76.0) < 3.8 && abs(p.y) < 34.0;
          if (!onEW && !onNS && !onWest && !onCross && !onOutpost) discard;

          float n = fbm(p * 0.14);
          float threshold = mix(0.86, 0.46, uCoverage);
          float mask = smoothstep(threshold, threshold + 0.08, n);
          if (mask < 0.01) discard;

          // Normal perturbation from concentric rain ripples
          float r0 = rainRipples(p, uTime) * uRainIntensity;
          float rx = rainRipples(p + vec2(0.04, 0.0), uTime) * uRainIntensity;
          float rz = rainRipples(p + vec2(0.0, 0.04), uTime) * uRainIntensity;
          vec3 normal = normalize(vec3((r0 - rx) * 4.5, 1.0, (r0 - rz) * 4.5));

          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          float fresnel = pow(1.0 - max(0.0, dot(viewDir, normal)), 3.0);

          vec3 darkWet = vec3(0.05, 0.07, 0.10);
          vec3 reflectSky = uSkyColor * (0.85 + uLightningFlash * 1.4);
          vec3 col = mix(darkWet, reflectSky, clamp(0.28 + fresnel * 0.72, 0.0, 0.96));

          // Specular highlights from sun/moon + ripple rings + lightning
          vec3 halfVec = normalize(uSunDir + viewDir);
          float spec = pow(max(0.0, dot(normal, halfVec)), 72.0);
          col += vec3(0.95, 0.97, 1.0) * (spec * 0.8 + r0 * 0.35 + uLightningFlash * 0.45);

          float dist = length(cameraPosition - vWorldPos);
          float fogFactor = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
          col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

          gl_FragColor = vec4(col, mask * 0.82 * uCoverage);
        }
      `,
    });
    this.puddleMesh = new THREE.Mesh(puddleGeom, this.puddleMaterial);
    this.puddleMesh.position.set(10, 2.065, 0);
    this.puddleMesh.renderOrder = 1;
    scene.add(this.puddleMesh);

    // --- 3D Procedural Lightning Bolt ---
    const boltGeom = new THREE.BufferGeometry();
    boltGeom.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(64 * 6), 3));
    this.lightningBoltMat = new THREE.LineBasicMaterial({
      color: _boltColor,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.lightningBolt = new THREE.LineSegments(boltGeom, this.lightningBoltMat);
    this.lightningBolt.frustumCulled = false;
    this.lightningBolt.visible = false;
    scene.add(this.lightningBolt);
  }

  public setWeather(weather: WeatherType): void {
    if (this.currentWeather !== weather && weather === 'heavy_rain') {
      // Trigger an exciting storm strike shortly after entering Heavy Rain
      this.lightningCooldown = 1.1;
    }
    this.currentWeather = weather;
  }

  private generateLightningBolt(center: THREE.Vector3): void {
    const rng = createRng(Math.floor(performance.now()) & 0xffffff);
    const angle = rng() * Math.PI * 2;
    const dist = 42 + rng() * 52;
    const gx = center.x + Math.cos(angle) * dist;
    const gz = center.z + Math.sin(angle) * dist;
    const groundY = this.terrain.getHeightAt(gx, gz);
    const topY = groundY + 72;

    this.lightningPos.set(gx, groundY + 18, gz);

    const verts: number[] = [];
    const mainSegments = 16;
    let cx = gx + (rng() - 0.5) * 14;
    let cy = topY;
    let cz = gz + (rng() - 0.5) * 14;

    for (let i = 1; i <= mainSegments; i++) {
      const t = i / mainSegments;
      const nx = THREE.MathUtils.lerp(cx, gx, t * 0.45) + (rng() - 0.5) * 4.5 * (1 - t * 0.6);
      const ny = THREE.MathUtils.lerp(topY, groundY, t);
      const nz = THREE.MathUtils.lerp(cz, gz, t * 0.45) + (rng() - 0.5) * 4.5 * (1 - t * 0.6);
      verts.push(cx, cy, cz, nx, ny, nz);

      // Forked sub-branch
      if (i > 3 && i < 12 && rng() > 0.55) {
        let bx = nx;
        let by = ny;
        let bz = nz;
        const dirX = (rng() - 0.5) * 7;
        const dirZ = (rng() - 0.5) * 7;
        for (let b = 0; b < 4; b++) {
          const bnx = bx + dirX * 0.35 + (rng() - 0.5) * 2.2;
          const bny = by - 4.2;
          const bnz = bz + dirZ * 0.35 + (rng() - 0.5) * 2.2;
          verts.push(bx, by, bz, bnx, bny, bnz);
          bx = bnx;
          by = bny;
          bz = bnz;
        }
      }

      cx = nx;
      cy = ny;
      cz = nz;
    }

    const posAttr = this.lightningBolt.geometry.attributes.position as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;
    const count = Math.min(arr.length, verts.length);
    for (let i = 0; i < count; i++) {
      arr[i] = verts[i];
    }
    posAttr.needsUpdate = true;
    this.lightningBolt.geometry.setDrawRange(0, Math.floor(count / 3));
    this.lightningBolt.visible = true;
  }

  private spawnSplash(focusPos: THREE.Vector3): void {
    const s = this.splashes[this.splashCursor];
    this.splashCursor = (this.splashCursor + 1) % this.maxSplashes;

    const sx = focusPos.x + (Math.random() - 0.5) * 28;
    const sz = focusPos.z + (Math.random() - 0.5) * 28;
    const sy = Math.max(this.terrain.getHeightAt(sx, sz), this.terrain.isOnRoad(sx, sz) ? 2.04 : -99) + 0.04;
    if (sy < this.terrain.getWaterLevel()) return;

    s.active = true;
    s.x = sx;
    s.y = sy;
    s.z = sz;
    s.age = 0;
    s.maxAge = 0.28 + Math.random() * 0.18;
    s.maxScale = 0.7 + Math.random() * 0.85;
  }

  public update(
    dt: number,
    focusPos: THREE.Vector3,
    roadMaterial: THREE.MeshStandardMaterial,
    windUniforms: { uTime: { value: number }; uWindStrength: { value: number } },
    elapsed: number,
    skyColor: THREE.Color,
    sunDir: THREE.Vector3,
    fogColor: THREE.Color,
    fogDensity: number,
    onLightningStrike?: (boltPos: THREE.Vector3, distRatio: number) => void
  ): void {
    windUniforms.uTime.value = elapsed;

    const targetWind =
      this.currentWeather === 'heavy_rain'
        ? 2.45
        : this.currentWeather === 'rain'
        ? 1.5
        : this.currentWeather === 'cloudy'
        ? 1.05
        : 0.65;
    this.windStrength = THREE.MathUtils.damp(this.windStrength, targetWind, 2, dt);
    windUniforms.uWindStrength.value = this.windStrength;

    const isStorm = this.currentWeather === 'heavy_rain';
    const isRaining = this.currentWeather === 'rain' || isStorm;

    // Wet asphalt & dynamic puddle accumulation/evaporation
    const targetPuddle = isStorm ? 1.0 : this.currentWeather === 'rain' ? 0.68 : 0.0;
    const puddleRate = isRaining ? 0.35 : 0.14;
    this.puddleCoverage = THREE.MathUtils.damp(this.puddleCoverage, targetPuddle, puddleRate, dt);

    const targetRoughness = isStorm ? 0.14 : isRaining ? 0.24 : 0.78 - this.puddleCoverage * 0.35;
    const targetMetalness = isStorm ? 0.42 : isRaining ? 0.28 : 0.06;
    roadMaterial.roughness = THREE.MathUtils.damp(roadMaterial.roughness, targetRoughness, 1.8, dt);
    roadMaterial.metalness = THREE.MathUtils.damp(roadMaterial.metalness, targetMetalness, 1.8, dt);

    // Update Lightning Flashes during Heavy Rainstorms
    if (isStorm) {
      if (this.lightningDuration > 0) {
        this.lightningDuration -= dt;
        this.lightningFlickerPhase += dt * 42;
        // Double/triple natural return stroke pulse
        const pulse = Math.max(0, Math.sin(this.lightningFlickerPhase) * 0.65 + 0.45);
        this.lightningFlash = pulse * THREE.MathUtils.clamp(this.lightningDuration * 3.0, 0, 1);
        this.lightningBoltMat.opacity = THREE.MathUtils.clamp(this.lightningFlash * 1.15, 0, 1);
        if (this.lightningDuration <= 0) {
          this.lightningFlash = 0;
          this.lightningBolt.visible = false;
        }
      } else {
        this.lightningFlash = 0;
        this.lightningCooldown -= dt;
        if (this.lightningCooldown <= 0) {
          this.lightningCooldown = 5.5 + Math.random() * 8.0;
          this.lightningDuration = 0.42;
          this.lightningFlickerPhase = 0;
          this.generateLightningBolt(focusPos);
          const dist = focusPos.distanceTo(this.lightningPos);
          onLightningStrike?.(this.lightningPos, THREE.MathUtils.clamp(1 - dist / 110, 0.2, 1.0));
        }
      }
    } else {
      this.lightningFlash = THREE.MathUtils.damp(this.lightningFlash, 0, 12, dt);
      this.lightningBolt.visible = false;
    }

    // Update Dynamic Puddle Shader Uniforms
    this.puddleMesh.visible = this.puddleCoverage > 0.02;
    if (this.puddleMesh.visible) {
      this.puddleMaterial.uniforms.uTime.value = elapsed;
      this.puddleMaterial.uniforms.uCoverage.value = this.puddleCoverage;
      this.puddleMaterial.uniforms.uRainIntensity.value = isStorm ? 1.0 : isRaining ? 0.55 : 0.0;
      this.puddleMaterial.uniforms.uSkyColor.value.copy(skyColor);
      this.puddleMaterial.uniforms.uSunDir.value.copy(sunDir);
      this.puddleMaterial.uniforms.uLightningFlash.value = this.lightningFlash;
      this.puddleMaterial.uniforms.uFogColor.value.copy(fogColor);
      this.puddleMaterial.uniforms.uFogDensity.value = fogDensity;
    }

    // Update Angled Rain Streaks
    this.activeDrops = isStorm ? this.maxDrops : this.currentWeather === 'rain' ? 900 : 0;
    this.rainLines.visible = this.activeDrops > 0;
    if (this.activeDrops > 0) {
      this.rainLines.geometry.setDrawRange(0, this.activeDrops * 2);
      this.rainLines.position.set(focusPos.x, focusPos.y, focusPos.z);

      const fallSpeed = isStorm ? 34 : 23;
      const windDrift = this.windStrength * 3.4;
      const streakLen = isStorm ? 1.15 : 0.72;
      const tiltX = (windDrift / fallSpeed) * streakLen;

      for (let i = 0; i < this.activeDrops; i++) {
        let lx = this.rainDropSeeds[i * 3] + windDrift * dt;
        let ly = this.rainDropSeeds[i * 3 + 1] - fallSpeed * dt;
        let lz = this.rainDropSeeds[i * 3 + 2] + windDrift * 0.25 * dt;

        if (ly < -2) {
          ly = 22 + Math.random() * 4;
          lx = (Math.random() - 0.5) * 48;
          lz = (Math.random() - 0.5) * 48;
        }
        this.rainDropSeeds[i * 3] = lx;
        this.rainDropSeeds[i * 3 + 1] = ly;
        this.rainDropSeeds[i * 3 + 2] = lz;

        const base = i * 6;
        this.rainLinePositions[base] = lx;
        this.rainLinePositions[base + 1] = ly;
        this.rainLinePositions[base + 2] = lz;
        this.rainLinePositions[base + 3] = lx - tiltX;
        this.rainLinePositions[base + 4] = ly + streakLen;
        this.rainLinePositions[base + 5] = lz - tiltX * 0.25;
      }
      this.rainLines.geometry.attributes.position.needsUpdate = true;
    }

    // Update Ground Splash Ripples
    this.splashMesh.visible = isRaining;
    if (isRaining) {
      this.splashSpawnTimer += dt * (isStorm ? 95 : 40);
      while (this.splashSpawnTimer >= 1) {
        this.splashSpawnTimer -= 1;
        this.spawnSplash(focusPos);
      }

      for (let i = 0; i < this.maxSplashes; i++) {
        const s = this.splashes[i];
        if (!s.active) continue;
        s.age += dt;
        if (s.age >= s.maxAge) {
          s.active = false;
          _dummy.position.set(0, -100, 0);
          _dummy.scale.setScalar(0.001);
        } else {
          const p = s.age / s.maxAge;
          const ringScale = (0.35 + p * 1.4) * s.maxScale * (1 - p * 0.35);
          _dummy.position.set(s.x, s.y, s.z);
          _dummy.scale.set(ringScale, 1, ringScale);
        }
        _dummy.updateMatrix();
        this.splashMesh.setMatrixAt(i, _dummy.matrix);
      }
      this.splashMesh.instanceMatrix.needsUpdate = true;
    }

    // Update Drifting Storm Mist
    const showMist = isRaining || this.currentWeather === 'fog';
    this.mistPoints.visible = showMist;
    if (showMist) {
      this.mistPoints.position.set(focusPos.x, focusPos.y, focusPos.z);
      const drift = this.windStrength * 2.2;
      for (let i = 0; i < this.maxMist; i++) {
        let mx = this.mistPositions[i * 3] + drift * dt;
        const my = this.mistPositions[i * 3 + 1];
        let mz = this.mistPositions[i * 3 + 2] + drift * 0.25 * dt;
        if (mx > 29) mx = -29;
        if (mz > 29) mz = -29;
        this.mistPositions[i * 3] = mx;
        this.mistPositions[i * 3 + 2] = mz;
        void my;
      }
      this.mistPoints.geometry.attributes.position.needsUpdate = true;
      (this.mistPoints.material as THREE.PointsMaterial).opacity =
        this.currentWeather === 'fog' ? 0.45 : isStorm ? 0.34 : 0.2;
    }
  }
}

import * as THREE from 'three';
import { WeatherType } from '../core/types';

export class EnvironmentSystem {
  public readonly sunLight: THREE.DirectionalLight;
  public readonly hemiLight: THREE.HemisphereLight;
  public readonly rimLight: THREE.DirectionalLight;
  public readonly lightningLight: THREE.DirectionalLight;
  public readonly skyMesh: THREE.Mesh;
  public readonly skyMaterial: THREE.ShaderMaterial;
  public readonly fog: THREE.FogExp2;

  public timeOfDay = 10.5; // Hours 0..24
  public autoCycle = false;
  public isNight = false;

  public readonly sunDir = new THREE.Vector3();
  public readonly currentSkyHoriz = new THREE.Color(0x9ecbe8);
  private readonly daySkyTop = new THREE.Color(0x2e6eb5);
  private readonly daySkyHoriz = new THREE.Color(0x9ecbe8);
  private readonly sunsetSkyTop = new THREE.Color(0x28275c);
  private readonly sunsetSkyHoriz = new THREE.Color(0xf27d52);
  private readonly nightSkyTop = new THREE.Color(0x040712);
  private readonly nightSkyHoriz = new THREE.Color(0x0d1b36);

  private readonly _baseShallowColor = new THREE.Color(0x1f8a9c);
  private readonly _targetShallowColor = new THREE.Color(0x1f8a9c);

  private readonly _skyTop = new THREE.Color();
  private readonly _skyHoriz = new THREE.Color();

  constructor(scene: THREE.Scene, isSoftwareGl: boolean) {
    // 1. 3-Point Warm/Cool Outdoor Rig
    this.hemiLight = new THREE.HemisphereLight(0x8ec5f5, 0x3f4739, 0.72);
    scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff1d6, 2.2);
    this.sunLight.castShadow = !isSoftwareGl;
    this.sunLight.shadow.mapSize.set(isSoftwareGl ? 512 : 2048, isSoftwareGl ? 512 : 2048);
    const d = 62;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.near = 1;
    this.sunLight.shadow.camera.far = 220;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.03;
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);

    this.rimLight = new THREE.DirectionalLight(0x8ab4f8, 0.38);
    this.rimLight.position.set(-40, 28, -50);
    scene.add(this.rimLight);

    this.lightningLight = new THREE.DirectionalLight(0xdbeafe, 0);
    this.lightningLight.position.set(25, 65, -25);
    scene.add(this.lightningLight);

    // 2. Horizon-matched Exponential Fog
    this.fog = new THREE.FogExp2(0x9ecbe8, 0.0022);
    scene.fog = this.fog;

    // 3. Procedural GLSL Sky Dome with Moving Clouds, Stars & Storm Lightning Glow
    const skyGeom = new THREE.SphereGeometry(920, 32, 20);
    this.skyMaterial = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTopColor: { value: new THREE.Color(0x2e6eb5) },
        uHorizonColor: { value: new THREE.Color(0x9ecbe8) },
        uSunDir: { value: new THREE.Vector3(0.4, 0.8, 0.3) },
        uTime: { value: 0 },
        uCloudCover: { value: 0.38 },
        uNightAmount: { value: 0.0 },
        uLightningFlash: { value: 0.0 },
      },
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uTopColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunDir;
        uniform float uTime;
        uniform float uCloudCover;
        uniform float uNightAmount;
        uniform float uLightningFlash;
        varying vec3 vWorldDir;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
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
          for (int i = 0; i < 4; i++) {
            v += a * noise(p);
            p *= 2.05;
            a *= 0.5;
          }
          return v;
        }

        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = clamp(dir.y, 0.0, 1.0);
          vec3 sky = mix(uHorizonColor, uTopColor, pow(h, 0.55));

          // Sun disc & glow
          float sunAmt = max(0.0, dot(dir, normalize(uSunDir)));
          float sunGlow = pow(sunAmt, 14.0) * 0.45 + smoothstep(0.997, 0.9994, sunAmt) * 2.0;
          sky += vec3(1.0, 0.88, 0.68) * sunGlow * (1.0 - uNightAmount * 0.85);

          // Procedural moving clouds above horizon
          if (dir.y > 0.02) {
            vec2 cloudUv = dir.xz / (dir.y + 0.18) * 1.4 + vec2(uTime * 0.015, uTime * 0.008);
            float n = fbm(cloudUv);
            float cloudMask = smoothstep(0.56 - uCloudCover * 0.3, 0.85, n) * smoothstep(0.02, 0.25, dir.y);
            vec3 cloudCol = mix(vec3(0.96, 0.97, 1.0), vec3(0.18, 0.22, 0.32), uNightAmount);
            cloudCol += vec3(0.75, 0.86, 1.0) * uLightningFlash * (0.4 + n * 0.8);
            sky = mix(sky, cloudCol, cloudMask * 0.76);
          }

          // Sky atmospheric flash
          sky += vec3(0.62, 0.76, 1.0) * uLightningFlash * 0.35;

          // Twinkling stars at night
          if (uNightAmount > 0.15 && dir.y > 0.05) {
            vec2 starUv = floor(dir.xz / (dir.y + 0.5) * 160.0);
            float starVal = hash(starUv);
            if (starVal > 0.994) {
              float twinkle = 0.6 + 0.4 * sin(uTime * 3.0 + starVal * 90.0);
              sky += vec3(0.9, 0.94, 1.0) * uNightAmount * twinkle * 0.85;
            }
          }

          gl_FragColor = vec4(sky, 1.0);
        }
      `,
    });

    this.skyMesh = new THREE.Mesh(skyGeom, this.skyMaterial);
    scene.add(this.skyMesh);
  }

  public update(
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    weather: WeatherType,
    lightningFlash: number,
    lightningPos: THREE.Vector3,
    waterMaterial: THREE.ShaderMaterial,
    lampMaterials: THREE.MeshStandardMaterial[],
    lampLights: THREE.PointLight[],
    windowMaterials: THREE.MeshStandardMaterial[],
    neonBoost = 1.0,
    waterShiftHex?: number,
    neonMaterials?: THREE.MeshStandardMaterial[]
  ): void {
    if (this.autoCycle) {
      this.timeOfDay = (this.timeOfDay + dt * 0.25) % 24;
    }

    // Sun Elevation Angle: 6:00 sunrise, 12:00 zenith, 18:00 sunset
    const sunAngle = ((this.timeOfDay - 6) / 24) * Math.PI * 2;
    const sunY = Math.sin(sunAngle);
    const sunX = Math.cos(sunAngle) * 0.78;
    const sunZ = 0.42;
    this.sunDir.set(sunX, sunY, sunZ).normalize();

    this.isNight = sunY < 0.06;
    const dayFactor = THREE.MathUtils.smoothstep(sunY, -0.15, 0.28);
    const sunsetFactor = 1 - Math.abs(THREE.MathUtils.clamp(sunY / 0.25, -1, 1));

    // Weather attenuation
    const isOvercast = weather === 'cloudy' || weather === 'rain' || weather === 'heavy_rain';
    const rainDim = weather === 'heavy_rain' ? 0.42 : weather === 'rain' ? 0.65 : weather === 'cloudy' ? 0.78 : 1.0;

    // Sky Colors
    this._skyTop.copy(this.nightSkyTop).lerp(this.daySkyTop, dayFactor);
    this._skyTop.lerp(this.sunsetSkyTop, sunsetFactor * 0.55);

    this._skyHoriz.copy(this.nightSkyHoriz).lerp(this.daySkyHoriz, dayFactor);
    this._skyHoriz.lerp(this.sunsetSkyHoriz, sunsetFactor * 0.72);

    if (isOvercast) {
      const stormGrey = new THREE.Color(this.isNight ? 0x0b101b : weather === 'heavy_rain' ? 0x424d5c : 0x5c6978);
      this._skyTop.lerp(stormGrey, 0.62);
      this._skyHoriz.lerp(stormGrey, 0.68);
    }

    this.currentSkyHoriz.copy(this._skyHoriz);

    this.skyMaterial.uniforms.uTopColor.value.copy(this._skyTop);
    this.skyMaterial.uniforms.uHorizonColor.value.copy(this._skyHoriz);
    this.skyMaterial.uniforms.uSunDir.value.copy(this.sunDir);
    this.skyMaterial.uniforms.uTime.value = elapsed;
    this.skyMaterial.uniforms.uNightAmount.value = 1 - dayFactor;
    this.skyMaterial.uniforms.uLightningFlash.value = lightningFlash;
    this.skyMaterial.uniforms.uCloudCover.value =
      weather === 'clear' ? 0.28 : weather === 'cloudy' ? 0.75 : weather === 'fog' ? 0.55 : 0.96;

    // Fog matches horizon seamlessly & flashes briefly on lightning
    this.fog.color.copy(this._skyHoriz).lerp(new THREE.Color(0xcbdcf5), lightningFlash * 0.45);
    const targetDensity =
      weather === 'fog'
        ? 0.016
        : weather === 'heavy_rain'
        ? 0.0085
        : weather === 'rain'
        ? 0.0052
        : weather === 'cloudy'
        ? 0.0032
        : 0.0018;
    this.fog.density = THREE.MathUtils.damp(this.fog.density, targetDensity, 2.5, dt);

    // Sun, Hemi & Lightning lighting
    const lightDir = sunY > 0 ? this.sunDir : this.sunDir.clone().negate().setY(Math.max(0.25, -sunY));
    this.sunLight.position.copy(playerPos).addScaledVector(lightDir, 90);
    this.sunLight.target.position.copy(playerPos);
    this.sunLight.intensity = (0.32 + dayFactor * 2.1) * rainDim;
    this.sunLight.color.setHex(0xfff1d6).lerp(new THREE.Color(0xff9b54), sunsetFactor * 0.65);
    if (this.isNight) {
      this.sunLight.color.setHex(0x7fa2d8); // Moonlight
    }

    this.hemiLight.intensity = (0.28 + dayFactor * 0.52) * rainDim + lightningFlash * 0.95;
    this.hemiLight.color.copy(this._skyHoriz);

    this.lightningLight.position.copy(lightningPos).setY(65);
    this.lightningLight.intensity = lightningFlash * 4.5;

    // Keep skydome centered on camera/player
    this.skyMesh.position.copy(playerPos);

    // Sync water uniforms & dynamic waterfront hologram tint
    waterMaterial.uniforms.uTime.value = elapsed;
    waterMaterial.uniforms.uSunDir.value.copy(this.sunDir);
    waterMaterial.uniforms.uSkyColor.value.copy(this._skyHoriz);
    waterMaterial.uniforms.uFogColor.value.copy(this.fog.color);
    waterMaterial.uniforms.uFogDensity.value = this.fog.density;
    if (waterMaterial.uniforms.uShallowColor) {
      if (waterShiftHex !== undefined) {
        this._targetShallowColor.setHex(waterShiftHex);
      } else {
        this._targetShallowColor.copy(this._baseShallowColor);
      }
      waterMaterial.uniforms.uShallowColor.value.lerp(this._targetShallowColor, Math.min(1, dt * 2.5));
    }

    // Streetlamps, Neon Grids & Building Windows at Dusk/Night/Heavy Storm
    const nightGlow = Math.max(1 - dayFactor, weather === 'heavy_rain' ? 0.55 : 0);
    for (const lm of lampMaterials) {
      lm.emissiveIntensity = (0.18 + nightGlow * 2.6) * neonBoost;
    }
    for (const pt of lampLights) {
      pt.intensity = nightGlow * 7.5 * neonBoost;
    }
    for (const wm of windowMaterials) {
      wm.emissiveIntensity = (0.06 + nightGlow * 0.9) * Math.min(1.35, neonBoost);
    }
    if (neonMaterials) {
      for (const nm of neonMaterials) {
        nm.emissiveIntensity = (0.45 + nightGlow * 1.45) * neonBoost;
      }
    }
  }
}

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export type TestScenePreset = 'all' | 'hyperbolic_portal_arch' | 'folded_monolith_pillar' | 'procedural_road_deck';

export interface TestSceneTelemetry {
  preset: TestScenePreset;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  vertexCount: number;
  isSoftwareGl: boolean;
  webglVersion: string;
  proceduralCompliant: boolean;
}

export const VALIDATED_REALITY_VERTEX_SHADER = `
uniform float uTime;
uniform float uFoldStrength;
varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vNormalView;

void main() {
  vUv = uv;
  vec3 displaced = position;
  float wave = sin(position.y * 2.2 - uTime * 2.4) * uFoldStrength;
  displaced.x += wave * 0.22;
  displaced.z += cos(position.x * 2.0 + uTime * 1.8) * uFoldStrength * 0.16;
  vec4 worldPosition = modelMatrix * vec4(displaced, 1.0);
  vWorldPos = worldPosition.xyz;
  vNormalView = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * viewMatrix * worldPosition;
}
`.trim();

export const VALIDATED_REALITY_FRAGMENT_SHADER = `
uniform float uTime;
uniform vec3 uPrimaryColor;
uniform vec3 uAccentColor;
varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vNormalView;

void main() {
  vec2 grid = abs(fract(vUv * 12.0 - 0.5) - 0.5) / 0.06;
  float line = 1.0 - min(min(grid.x, grid.y), 1.0);
  float pulse = 0.5 + 0.5 * sin(vWorldPos.y * 1.8 - uTime * 3.0);
  float fresnel = pow(1.0 - abs(vNormalView.z), 2.0);
  vec3 col = mix(uPrimaryColor, uAccentColor, clamp(line * 0.72 + fresnel * 0.65 + pulse * 0.2, 0.0, 1.0));
  gl_FragColor = vec4(col, 0.96);
}
`.trim();

export const VALIDATED_FLOOR_VERTEX_SHADER = `
varying vec2 vUv;
varying vec3 vWorldPos;

void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`.trim();

export const VALIDATED_FLOOR_FRAGMENT_SHADER = `
uniform float uTime;
uniform vec3 uBaseColor;
varying vec2 vUv;
varying vec3 vWorldPos;

void main() {
  vec2 grid = abs(fract(vWorldPos.xz * 0.5 - 0.5) - 0.5) / 0.035;
  float line = 1.0 - min(min(grid.x, grid.y), 1.0);
  vec2 cell = fract(vWorldPos.xz * 0.45) - 0.5;
  float d = length(cell);
  float ring = sin((d - fract(uTime * 0.65)) * 22.0) * exp(-d * 5.0);
  float radialFade = exp(-length(vWorldPos.xz) * 0.045);
  vec3 col = uBaseColor + vec3(0.05, 0.42, 0.52) * line * 0.55 + vec3(0.14, 0.28, 0.36) * max(ring, 0.0) * 0.22;
  gl_FragColor = vec4(col * (0.35 + 0.65 * radialFade), 1.0);
}
`.trim();

function createHyperbolicPortalGeometry(): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const R = 3.1;
  const r = 0.36;
  const radSeg = 18;
  const tubSeg = 72;
  const twist = 1.5;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= tubSeg; i++) {
    const u = i / tubSeg;
    const theta = u * Math.PI * 1.35 - Math.PI * 0.175;
    const cx = Math.cos(theta) * R;
    const cy = Math.sin(theta) * R + R * 0.42;
    const cz = Math.sin(u * Math.PI * 2.0) * 0.45;
    const nxAxis = Math.cos(theta);
    const nyAxis = Math.sin(theta);

    for (let j = 0; j <= radSeg; j++) {
      const v = j / radSeg;
      const phi = v * Math.PI * 2 + u * twist * Math.PI * 2;
      const localR = r * (1.0 + 0.18 * Math.cos(phi * 4.0));
      const ca = Math.cos(phi);
      const sa = Math.sin(phi);
      positions.push(cx + localR * ca * nxAxis, cy + localR * ca * nyAxis, cz + localR * sa);
      normals.push(ca * nxAxis, ca * nyAxis, sa);
      uvs.push(u * 4.0, v);
    }
  }

  const row = radSeg + 1;
  for (let i = 0; i < tubSeg; i++) {
    for (let j = 0; j < radSeg; j++) {
      const a = i * row + j;
      const b = (i + 1) * row + j;
      const c = (i + 1) * row + (j + 1);
      const d = i * row + (j + 1);
      indices.push(a, b, d, b, c, d);
    }
  }

  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  geo.computeBoundingBox();
  return geo;
}

function createFoldedMonolithGeometry(height = 6.2): THREE.BufferGeometry {
  const width = 1.35;
  const segY = 32;
  const twistAngle = 0.95;
  const taper = 0.35;
  const sides = 8;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iy = 0; iy <= segY; iy++) {
    const t = iy / segY;
    const y = t * height;
    const scale = 1.0 - t * taper + Math.sin(t * Math.PI * 3.0) * 0.06;
    const rot = t * twistAngle;
    for (let is = 0; is <= sides; is++) {
      const a = (is / sides) * Math.PI * 2 + rot;
      const chamfer = is % 2 === 0 ? 1.0 : 0.86;
      const rad = width * 0.5 * scale * chamfer;
      positions.push(Math.cos(a) * rad, y, Math.sin(a) * rad);
      uvs.push(is / sides, t * 3.0);
    }
  }

  const row = sides + 1;
  for (let iy = 0; iy < segY; iy++) {
    for (let is = 0; is < sides; is++) {
      const a = iy * row + is;
      const b = (iy + 1) * row + is;
      const c = (iy + 1) * row + (is + 1);
      const d = iy * row + (is + 1);
      indices.push(a, b, d, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  geo.computeBoundingBox();
  return geo;
}

function createProceduralRoadDeckGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-3.2, 0);
  shape.lineTo(3.2, 0);
  shape.lineTo(3.6, 0.55);
  shape.lineTo(3.2, 1.05);
  shape.lineTo(2.75, 1.05);
  shape.lineTo(2.6, 0.5);
  shape.lineTo(-2.6, 0.5);
  shape.lineTo(-2.75, 1.05);
  shape.lineTo(-3.2, 1.05);
  shape.lineTo(-3.6, 0.55);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 10,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.06,
    bevelSegments: 2,
    steps: 8,
  });
  geo.center();
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  return geo;
}

export class ProceduralTestScene {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private pmremGenerator: THREE.PMREMGenerator;
  private envRenderTarget: THREE.WebGLRenderTarget;
  private assemblyGroup = new THREE.Group();
  private boundsGroup = new THREE.Group();
  private shaderUniforms = {
    uTime: { value: 0 },
    uFoldStrength: { value: 0.35 },
    uPrimaryColor: { value: new THREE.Color('#0f172a') },
    uAccentColor: { value: new THREE.Color('#06b6d4') },
  };
  private floorUniforms = {
    uTime: { value: 0 },
    uBaseColor: { value: new THREE.Color('#08101c') },
  };
  private standardMaterials: THREE.MeshStandardMaterial[] = [];
  private shaderMaterials: THREE.ShaderMaterial[] = [];
  private currentPreset: TestScenePreset = 'all';
  private wireframe = false;
  private showBounds = false;
  private autoRotate = true;
  private isSoftwareGl = false;
  private webglVersion = 'WebGL';
  private animId: number | null = null;
  private clock = new THREE.Clock();
  private onTelemetry?: (t: TestSceneTelemetry) => void;
  private lastTelemetryAt = 0;

  constructor(container: HTMLElement, onTelemetry?: (t: TestSceneTelemetry) => void) {
    this.container = container;
    this.onTelemetry = onTelemetry;

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    const gl = this.renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '') : '';
    this.isSoftwareGl = /SwiftShader|llvmpipe|Software/i.test(rendererStr);
    this.webglVersion = gl instanceof WebGL2RenderingContext ? 'WebGL 2' : 'WebGL 1';

    if (!this.isSoftwareGl) {
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }

    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#060b14');
    this.scene.fog = new THREE.FogExp2('#060b14', 0.022);

    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.envRenderTarget = this.pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRenderTarget.texture;

    this.camera = new THREE.PerspectiveCamera(50, width / height, 0.1, 160);
    this.camera.position.set(8.5, 5.8, 10.5);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.target.set(0, 2.2, 0);
    this.controls.autoRotate = this.autoRotate;
    this.controls.autoRotateSpeed = 0.85;

    this.setupLighting();
    this.setupFloor();
    this.scene.add(this.assemblyGroup);
    this.scene.add(this.boundsGroup);
    this.boundsGroup.visible = this.showBounds;

    this.buildPreset('all');

    window.addEventListener('resize', this.handleResize);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
    this.animate();
  }

  private setupLighting(): void {
    const hemi = new THREE.HemisphereLight('#7dd3fc', '#0f172a', 0.65);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight('#fef3c7', 1.85);
    key.position.set(8, 14, 10);
    if (!this.isSoftwareGl) {
      key.castShadow = true;
      key.shadow.mapSize.set(1024, 1024);
      key.shadow.camera.near = 1;
      key.shadow.camera.far = 40;
      key.shadow.camera.left = -12;
      key.shadow.camera.right = 12;
      key.shadow.camera.top = 12;
      key.shadow.camera.bottom = -12;
    }
    this.scene.add(key);

    const rim = new THREE.DirectionalLight('#22d3ee', 0.95);
    rim.position.set(-10, 6, -8);
    this.scene.add(rim);
  }

  private setupFloor(): void {
    const floorGeo = new THREE.PlaneGeometry(64, 64, 1, 1);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.ShaderMaterial({
      uniforms: this.floorUniforms,
      vertexShader: VALIDATED_FLOOR_VERTEX_SHADER,
      fragmentShader: VALIDATED_FLOOR_FRAGMENT_SHADER,
    });
    this.shaderMaterials.push(floorMat);
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.receiveShadow = !this.isSoftwareGl;
    this.scene.add(floor);
  }

  public buildPreset(preset: TestScenePreset): void {
    this.currentPreset = preset;
    this.clearAssembly();

    const portalMat = new THREE.ShaderMaterial({
      uniforms: this.shaderUniforms,
      vertexShader: VALIDATED_REALITY_VERTEX_SHADER,
      fragmentShader: VALIDATED_REALITY_FRAGMENT_SHADER,
      transparent: true,
      wireframe: this.wireframe,
    });
    this.shaderMaterials.push(portalMat);

    const titaniumMat = new THREE.MeshStandardMaterial({
      color: '#1e293b',
      metalness: 0.72,
      roughness: 0.28,
      wireframe: this.wireframe,
    });
    const amberTrimMat = new THREE.MeshStandardMaterial({
      color: '#f59e0b',
      metalness: 0.5,
      roughness: 0.32,
      emissive: '#78350f',
      emissiveIntensity: 0.35,
      wireframe: this.wireframe,
    });
    this.standardMaterials.push(titaniumMat, amberTrimMat);

    const addWithBounds = (mesh: THREE.Mesh) => {
      mesh.castShadow = !this.isSoftwareGl;
      mesh.receiveShadow = !this.isSoftwareGl;
      this.assemblyGroup.add(mesh);
      const helper = new THREE.BoxHelper(mesh, '#22d3ee');
      this.boundsGroup.add(helper);
    };

    if (preset === 'all' || preset === 'hyperbolic_portal_arch') {
      const arch = new THREE.Mesh(createHyperbolicPortalGeometry(), portalMat);
      arch.name = 'HyperbolicPortalArch';
      addWithBounds(arch);
    }

    if (preset === 'all' || preset === 'folded_monolith_pillar') {
      const left = new THREE.Mesh(createFoldedMonolithGeometry(5.6), titaniumMat);
      left.position.set(preset === 'all' ? -4.5 : -1.5, 0, 0);
      left.name = 'FoldedMonolithLeft';
      addWithBounds(left);

      const right = new THREE.Mesh(createFoldedMonolithGeometry(5.6), amberTrimMat);
      right.position.set(preset === 'all' ? 4.5 : 1.5, 0, 0);
      right.name = 'FoldedMonolithRight';
      addWithBounds(right);
    }

    if (preset === 'all' || preset === 'procedural_road_deck') {
      const deck = new THREE.Mesh(createProceduralRoadDeckGeometry(), titaniumMat);
      deck.position.set(0, 0.58, preset === 'all' ? -4.8 : 0);
      deck.name = 'ProceduralRoadDeck';
      addWithBounds(deck);
    }

    this.emitTelemetry();
  }

  private clearAssembly(): void {
    for (const child of this.assemblyGroup.children) {
      if (child instanceof THREE.Mesh) child.geometry.dispose();
    }
    this.assemblyGroup.clear();
    for (const child of this.boundsGroup.children) {
      if (child instanceof THREE.BoxHelper) child.dispose();
    }
    this.boundsGroup.clear();
  }

  public setFoldStrength(value: number): void {
    this.shaderUniforms.uFoldStrength.value = value;
  }

  public setWireframe(enabled: boolean): void {
    this.wireframe = enabled;
    for (const m of this.standardMaterials) m.wireframe = enabled;
    for (const m of this.shaderMaterials) {
      if (m !== this.shaderMaterials[0]) m.wireframe = enabled;
    }
  }

  public setShowBounds(enabled: boolean): void {
    this.showBounds = enabled;
    this.boundsGroup.visible = enabled;
  }

  public setAutoRotate(enabled: boolean): void {
    this.autoRotate = enabled;
    this.controls.autoRotate = enabled;
  }

  private emitTelemetry(): void {
    if (!this.onTelemetry) return;
    let vertexCount = 0;
    this.assemblyGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        const pos = obj.geometry.getAttribute('position');
        if (pos) vertexCount += pos.count;
      }
    });
    this.onTelemetry({
      preset: this.currentPreset,
      drawCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      geometries: this.renderer.info.memory.geometries,
      textures: this.renderer.info.memory.textures,
      vertexCount,
      isSoftwareGl: this.isSoftwareGl,
      webglVersion: this.webglVersion,
      proceduralCompliant: true,
    });
  }

  private animate = (): void => {
    this.animId = requestAnimationFrame(this.animate);
    const t = this.clock.getElapsedTime();
    this.shaderUniforms.uTime.value = t;
    this.floorUniforms.uTime.value = t;
    this.controls.update();
    this.renderer.render(this.scene, this.camera);

    if (t - this.lastTelemetryAt > 0.4) {
      this.lastTelemetryAt = t;
      this.emitTelemetry();
    }
  };

  private handleResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
  };

  public dispose(): void {
    if (this.animId !== null) cancelAnimationFrame(this.animId);
    window.removeEventListener('resize', this.handleResize);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.clearAssembly();
    for (const m of this.standardMaterials) m.dispose();
    for (const m of this.shaderMaterials) m.dispose();
    this.controls.dispose();
    this.envRenderTarget.dispose();
    this.pmremGenerator.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}

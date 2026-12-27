import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { GraphicsSettings } from './types';
import { setMaxTextureAnisotropy } from '../modeling/ProceduralTexture';

const RealityDistortionShader = {
  uniforms: {
    tDiffuse: { value: null },
    uDistortion: { value: 0.0 },
    uRealityB: { value: 0.0 },
    uTime: { value: 0.0 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uDistortion;
    uniform float uRealityB;
    uniform float uTime;
    varying vec2 vUv;

    void main() {
      vec2 dir = vUv - 0.5;
      float dist = length(dir);
      float ripple = sin(dist * 26.0 - uTime * 14.0) * uDistortion * 0.012;
      vec2 uv = vUv + normalize(dir + 0.0001) * ripple;

      float chroma = (0.0012 * uRealityB) + (uDistortion * 0.014 * dist);
      float r = texture2D(tDiffuse, uv - dir * chroma).r;
      float g = texture2D(tDiffuse, uv).g;
      float b = texture2D(tDiffuse, uv + dir * chroma).b;

      vec3 col = vec3(r, g, b);
      // Subtle cool/violet edge grade in Reality B
      if (uRealityB > 0.01) {
        float edge = smoothstep(0.3, 0.8, dist);
        col = mix(col, col * vec3(0.92, 0.96, 1.12), edge * uRealityB * 0.45);
      }
      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

export function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class Renderer {
  public readonly renderer: THREE.WebGLRenderer;
  public readonly isSoftwareGl: boolean;
  private composer: EffectComposer | null = null;
  private renderPass: RenderPass | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private realityPass: ShaderPass | null = null;
  private usePostProcessing = false;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private width = 1280;
  private height = 720;

  constructor(container: HTMLElement, scene: THREE.Scene, camera: THREE.Camera) {
    this.isSoftwareGl = detectSoftwareWebGL();
    this.width = Math.max(1, container.clientWidth || window.innerWidth);
    this.height = Math.max(1, container.clientHeight || window.innerHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(this.width, this.height);

    container.appendChild(this.renderer.domElement);
    setMaxTextureAnisotropy(this.renderer.capabilities.getMaxAnisotropy());

    // Mandatory studio/sky IBL reflection environment
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = this.envRT.texture;
    pmrem.dispose();

    // Post-processing composer (GPU only)
    if (!this.isSoftwareGl) {
      this.composer = new EffectComposer(this.renderer);
      this.renderPass = new RenderPass(scene, camera);
      this.composer.addPass(this.renderPass);

      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(this.width, this.height),
        0.28,
        0.4,
        0.92
      );
      this.composer.addPass(this.bloomPass);

      this.realityPass = new ShaderPass(RealityDistortionShader);
      this.composer.addPass(this.realityPass);

      this.composer.setSize(this.width, this.height);
    }
  }

  public setRealityDistortion(amount: number, isRealityB: boolean, elapsed: number): void {
    if (!this.realityPass) return;
    this.realityPass.uniforms.uDistortion.value = amount;
    this.realityPass.uniforms.uRealityB.value = isRealityB ? 1.0 : 0.0;
    this.realityPass.uniforms.uTime.value = elapsed;
  }

  public applyGraphicsSettings(settings: GraphicsSettings): void {
    const presetScale =
      settings.quality === 'low'
        ? 0.68
        : settings.quality === 'medium'
        ? 0.85
        : settings.quality === 'high'
        ? 1.0
        : Math.min(window.devicePixelRatio, 1.75);

    const finalScale = this.isSoftwareGl ? 1 : presetScale * settings.resolutionScale;
    this.renderer.setPixelRatio(Math.max(0.5, Math.min(2, finalScale)));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && settings.shadows && settings.quality !== 'low';
    this.usePostProcessing =
      !this.isSoftwareGl &&
      settings.postProcessing &&
      (settings.quality === 'high' || settings.quality === 'ultra');

    if (this.composer) {
      this.composer.setPixelRatio(Math.max(0.5, Math.min(2, finalScale)));
      this.composer.setSize(this.width, this.height);
    }
  }

  public resize(width: number, height: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.renderer.setSize(this.width, this.height);
    if (this.composer) {
      this.composer.setSize(this.width, this.height);
    }
    if (this.bloomPass) {
      this.bloomPass.resolution.set(this.width, this.height);
    }
  }

  public precompile(scene: THREE.Scene, camera: THREE.Camera): void {
    if (!this.isSoftwareGl) {
      this.renderer.compile(scene, camera);
    }
  }

  public render(scene: THREE.Scene, camera: THREE.Camera): void {
    if (this.usePostProcessing && this.composer) {
      if (this.renderPass) this.renderPass.camera = camera;
      this.composer.render();
    } else {
      this.renderer.render(scene, camera);
    }
  }

  public afterSoftwareDraw(cb: () => void): number {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
    gl.flush();
    if (!sync) {
      return window.setTimeout(cb, 80);
    }
    let timer = 0;
    const poll = () => {
      const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        timer = window.setTimeout(poll, 5);
      } else {
        gl.deleteSync(sync);
        timer = window.setTimeout(cb, 80);
      }
    };
    timer = window.setTimeout(poll, 5);
    return timer;
  }

  public dispose(): void {
    this.envRT?.dispose();
    this.composer?.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement) {
      this.renderer.domElement.parentElement.removeChild(this.renderer.domElement);
    }
  }
}

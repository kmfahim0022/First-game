import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { GraphicsSettings, PhotoModeSettings } from './types';
import { PhotoFilterShader, getFilterIndex } from './PhotoFilterShader';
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
  private bokehPass: BokehPass | null = null;
  private photoFilterPass: ShaderPass | null = null;
  private usePostProcessing = false;
  private photoModeActive = false;
  private photoPostActive = false;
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

    // Post-processing composer (eager on GPU; lazy on software GL when Photo Mode activates)
    if (!this.isSoftwareGl) {
      this.initComposer(scene, camera);
    }
  }

  private initComposer(scene: THREE.Scene, camera: THREE.Camera): void {
    if (this.composer) return;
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

    this.bokehPass = new BokehPass(scene, camera, {
      focus: 8.5,
      aperture: 0.0005,
      maxblur: 0.016,
    });
    this.bokehPass.enabled = false;
    this.composer.addPass(this.bokehPass);

    this.photoFilterPass = new ShaderPass(PhotoFilterShader);
    this.photoFilterPass.enabled = false;
    this.composer.addPass(this.photoFilterPass);

    this.composer.setSize(this.width, this.height);
  }

  public setPhotoMode(
    active: boolean,
    scene: THREE.Scene,
    camera: THREE.Camera,
    settings?: PhotoModeSettings
  ): void {
    this.photoModeActive = active;
    if (active) {
      this.initComposer(scene, camera);
      if (settings) {
        this.updatePhotoSettings(settings, 0);
      }
    } else {
      this.photoPostActive = false;
      if (this.bokehPass) this.bokehPass.enabled = false;
      if (this.photoFilterPass) this.photoFilterPass.enabled = false;
    }
  }

  public updatePhotoSettings(settings: PhotoModeSettings, elapsed: number): void {
    if (!this.composer) return;
    const hasFilterAdjust =
      settings.filter !== 'none' ||
      Math.abs(settings.exposure) > 0.005 ||
      Math.abs(settings.contrast - 1.0) > 0.005 ||
      Math.abs(settings.saturation - 1.0) > 0.005 ||
      settings.vignette > 0.005 ||
      settings.grain > 0.005 ||
      settings.chromaticAberration > 0.005;

    this.photoPostActive = this.photoModeActive && (settings.dofEnabled || hasFilterAdjust);

    if (this.bokehPass) {
      this.bokehPass.enabled = this.photoModeActive && settings.dofEnabled;
      const mappedAperture = 0.00004 + Math.pow(THREE.MathUtils.clamp(settings.aperture, 0, 1), 1.8) * 0.0026;
      const bokehUniforms = this.bokehPass.uniforms as Record<string, THREE.IUniform>;
      if (bokehUniforms.focus) bokehUniforms.focus.value = settings.focusDistance;
      if (bokehUniforms.aperture) bokehUniforms.aperture.value = mappedAperture;
      if (bokehUniforms.maxblur) bokehUniforms.maxblur.value = settings.maxBlur;
    }

    if (this.photoFilterPass) {
      this.photoFilterPass.enabled = this.photoModeActive && hasFilterAdjust;
      const u = this.photoFilterPass.uniforms;
      u['uFilterType'].value = getFilterIndex(settings.filter);
      u['uFilterIntensity'].value = settings.filterIntensity;
      u['uExposure'].value = settings.exposure;
      u['uContrast'].value = settings.contrast;
      u['uSaturation'].value = settings.saturation;
      u['uVignette'].value = settings.vignette;
      u['uGrain'].value = settings.grain;
      u['uChromatic'].value = settings.chromaticAberration;
      u['uTime'].value = elapsed;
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
    const shouldCompose = (this.usePostProcessing || this.photoPostActive) && this.composer;
    if (shouldCompose && this.composer) {
      if (this.renderPass) this.renderPass.camera = camera;
      if (this.bokehPass) this.bokehPass.camera = camera;
      this.composer.render();
    } else {
      this.renderer.render(scene, camera);
    }
  }

  public captureScreenshot(
    scene: THREE.Scene,
    camera: THREE.Camera
  ): { dataUrl: string; width: number; height: number } {
    // Render synchronously immediately before readback so WebGL buffer is never cleared/blank
    this.render(scene, camera);
    const canvas = this.renderer.domElement;
    return {
      dataUrl: canvas.toDataURL('image/png'),
      width: canvas.width,
      height: canvas.height,
    };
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
    this.bokehPass?.dispose();
    this.composer?.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement) {
      this.renderer.domElement.parentElement.removeChild(this.renderer.domElement);
    }
  }
}

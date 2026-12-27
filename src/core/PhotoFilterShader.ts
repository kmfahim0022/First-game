import { PhotoFilterPreset, PhotoModeSettings } from './types';

export const DEFAULT_PHOTO_SETTINGS: PhotoModeSettings = {
  dofEnabled: true,
  focusDistance: 8.5,
  aperture: 0.42,
  maxBlur: 0.016,
  filter: 'none',
  filterIntensity: 0.85,
  exposure: 0,
  contrast: 1.0,
  saturation: 1.0,
  vignette: 0.22,
  grain: 0.04,
  chromaticAberration: 0.06,
  fov: 50,
  rollDeg: 0,
  showGrid: true,
  freezeTime: true,
};

export const PHOTO_FILTER_PRESETS: Array<{
  id: PhotoFilterPreset;
  index: number;
  label: string;
  summary: string;
  swatch: [string, string];
}> = [
  { id: 'none', index: 0, label: 'Natural', summary: 'Clean optical capture', swatch: ['#334155', '#94a3b8'] },
  { id: 'parallax_cyan', index: 1, label: 'Parallax Drift', summary: 'Cool cyan & amber rim', swatch: ['#0891b2', '#f59e0b'] },
  { id: 'cinema_teal_orange', index: 2, label: 'Cinema Grade', summary: 'Teal shadows, warm skin', swatch: ['#0f766e', '#ea580c'] },
  { id: 'noir_mono', index: 3, label: 'Silver Noir', summary: 'Crisp high-contrast B&W', swatch: ['#09090b', '#e4e4e7'] },
  { id: 'golden_analog', index: 4, label: 'Golden Film', summary: 'Warm nostalgic emulsion', swatch: ['#78350f', '#fbbf24'] },
  { id: 'cyber_neon', index: 5, label: 'Neon Rain', summary: 'Vivid magenta & cyan', swatch: ['#a21caf', '#06b6d4'] },
  { id: 'bleach_bypass', index: 6, label: 'Bleach Bypass', summary: 'Gritty architectural contrast', swatch: ['#1e293b', '#cbd5e1'] },
  { id: 'dream_bloom', index: 7, label: 'Soft Vapor', summary: 'Lifted pastel haze', swatch: ['#4c1d95', '#f9a8d4'] },
];

export function getFilterIndex(preset: PhotoFilterPreset): number {
  return PHOTO_FILTER_PRESETS.find((p) => p.id === preset)?.index ?? 0;
}

export const PhotoFilterShader = {
  uniforms: {
    tDiffuse: { value: null },
    uFilterType: { value: 0 },
    uFilterIntensity: { value: 0.85 },
    uExposure: { value: 0.0 },
    uContrast: { value: 1.0 },
    uSaturation: { value: 1.0 },
    uVignette: { value: 0.22 },
    uGrain: { value: 0.04 },
    uChromatic: { value: 0.06 },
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
    uniform float uFilterType;
    uniform float uFilterIntensity;
    uniform float uExposure;
    uniform float uContrast;
    uniform float uSaturation;
    uniform float uVignette;
    uniform float uGrain;
    uniform float uChromatic;
    uniform float uTime;
    varying vec2 vUv;

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    vec3 applyPreset(vec3 col, float fType) {
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      if (fType < 0.5) {
        return col;
      } else if (fType < 1.5) {
        // 1: Parallax Drift (cyan shadows + amber highlights)
        vec3 shadows = col * vec3(0.84, 1.06, 1.18);
        vec3 highs = col * vec3(1.10, 1.02, 0.90);
        return mix(shadows, highs, smoothstep(0.25, 0.85, luma));
      } else if (fType < 2.5) {
        // 2: Cinema Teal & Orange
        vec3 teal = vec3(0.06, 0.26, 0.30);
        vec3 orange = vec3(1.06, 0.78, 0.52);
        vec3 graded = mix(col + teal * (1.0 - luma) * 0.35, col * orange, smoothstep(0.3, 0.85, luma));
        return clamp((graded - 0.5) * 1.12 + 0.5, 0.0, 1.0);
      } else if (fType < 3.5) {
        // 3: Silver Noir (Monochrome)
        float mono = clamp((luma - 0.5) * 1.28 + 0.5, 0.0, 1.0);
        return vec3(mono) * vec3(0.98, 0.99, 1.02);
      } else if (fType < 4.5) {
        // 4: Golden Film
        vec3 warm = col * vec3(1.12, 1.01, 0.82) + vec3(0.03, 0.015, 0.0);
        return clamp(mix(warm, vec3(luma) * vec3(1.08, 0.98, 0.84), 0.14), 0.0, 1.0);
      } else if (fType < 5.5) {
        // 5: Neon Rain
        vec3 vivid = mix(vec3(luma), col, 1.38);
        vec3 split = mix(vivid * vec3(0.85, 1.05, 1.20), vivid * vec3(1.18, 0.88, 1.16), smoothstep(0.35, 0.9, luma));
        return clamp(split, 0.0, 1.0);
      } else if (fType < 6.5) {
        // 6: Bleach Bypass
        vec3 desat = mix(vec3(luma), col, 0.42);
        vec3 hard = clamp((desat - 0.5) * 1.32 + 0.5, 0.0, 1.0);
        return hard * vec3(0.96, 0.99, 1.02);
      } else {
        // 7: Soft Vapor
        vec3 lifted = col * 0.90 + vec3(0.07, 0.05, 0.09);
        return clamp(mix(lifted, lifted * vec3(1.06, 0.96, 1.08), 0.65), 0.0, 1.0);
      }
    }

    void main() {
      vec2 dir = vUv - 0.5;
      float dist = length(dir);

      // Subtle optical chromatic aberration
      float chroma = uChromatic * 0.0085 * dist;
      float r = texture2D(tDiffuse, vUv - dir * chroma).r;
      float g = texture2D(tDiffuse, vUv).g;
      float b = texture2D(tDiffuse, vUv + dir * chroma).b;
      vec3 col = vec3(r, g, b);

      // Exposure (EV)
      col *= exp2(uExposure);

      // Color filter preset blended by intensity
      vec3 filtered = applyPreset(col, uFilterType);
      col = mix(col, filtered, clamp(uFilterIntensity, 0.0, 1.0));

      // Contrast & Saturation
      col = (col - 0.5) * uContrast + 0.5;
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(luma), col, uSaturation);

      // Optical Vignette
      float vig = smoothstep(0.32, 0.95, dist);
      col *= 1.0 - vig * clamp(uVignette, 0.0, 0.95);

      // Fine Film Grain
      float n = hash12(vUv * 950.0 + fract(uTime * 17.3) * 120.0) - 0.5;
      col += n * uGrain * 0.25;

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `,
};

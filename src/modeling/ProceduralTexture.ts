import * as THREE from 'three';

/**
 * Deterministic seeded PRNG (Mulberry32) for consistent procedural generation.
 */
export function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2D(ix: number, iz: number, seed = 1337): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

export function valueNoise2D(x: number, z: number, seed = 1337): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = smoothstep(x - ix);
  const fz = smoothstep(z - iz);

  const a = hash2D(ix, iz, seed);
  const b = hash2D(ix + 1, iz, seed);
  const c = hash2D(ix, iz + 1, seed);
  const d = hash2D(ix + 1, iz + 1, seed);

  const ab = a + (b - a) * fx;
  const cd = c + (d - c) * fx;
  return ab + (cd - ab) * fz;
}

export function fbm2D(x: number, z: number, octaves = 4, seed = 1337): number {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    value += amp * valueNoise2D(x * freq, z * freq, seed + i * 97);
    norm += amp;
    amp *= 0.5;
    freq *= 2.02;
  }
  return value / norm;
}

export interface PBRTextureSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

let maxAnisotropy = 4;

export function setMaxTextureAnisotropy(aniso: number): void {
  maxAnisotropy = Math.max(1, Math.min(16, aniso));
}

function configureTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = maxAnisotropy;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a normal map from a grayscale height buffer using Sobel gradients.
 */
function buildNormalCanvasFromHeight(height: Float32Array, size: number, strength = 2.0): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);

  const sample = (x: number, y: number) => {
    const sx = ((x % size) + size) % size;
    const sy = ((y % size) + size) % size;
    return height[sy * size + sx];
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const hL = sample(x - 1, y);
      const hR = sample(x + 1, y);
      const hU = sample(x, y - 1);
      const hD = sample(x, y + 1);

      const dx = (hL - hR) * strength;
      const dy = (hU - hD) * strength;
      const dz = 1.0;
      const len = Math.hypot(dx, dy, dz);

      const idx = (y * size + x) * 4;
      img.data[idx] = Math.round(((dx / len) * 0.5 + 0.5) * 255);
      img.data[idx + 1] = Math.round(((dy / len) * 0.5 + 0.5) * 255);
      img.data[idx + 2] = Math.round(((dz / len) * 0.5 + 0.5) * 255);
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function buildRoughnessCanvas(rough: Float32Array, size: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  for (let i = 0; i < size * size; i++) {
    const v = Math.max(0, Math.min(255, Math.round(rough[i] * 255)));
    const idx = i * 4;
    img.data[idx] = v;
    img.data[idx + 1] = v;
    img.data[idx + 2] = v;
    img.data[idx + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

export function createAsphaltTextureSet(repeatX = 4, repeatY = 4): PBRTextureSet {
  const size = 256;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const height = new Float32Array(size * size);
  const rough = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n1 = fbm2D(x * 0.18, y * 0.18, 3, 101);
      const grain = hash2D(x, y, 202);
      const wear = fbm2D(x * 0.03, y * 0.03, 2, 303);

      const h = grain * 0.45 + n1 * 0.55;
      height[y * size + x] = h;
      rough[y * size + x] = 0.62 + grain * 0.22 - wear * 0.14;

      const base = 36 + n1 * 24 + (grain - 0.5) * 18 + wear * 10;
      const idx = (y * size + x) * 4;
      img.data[idx] = Math.round(base);
      img.data[idx + 1] = Math.round(base + 1);
      img.data[idx + 2] = Math.round(base + 4);
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  return {
    map: configureTexture(colorCanvas, true, repeatX, repeatY),
    normalMap: configureTexture(buildNormalCanvasFromHeight(height, size, 2.2), false, repeatX, repeatY),
    roughnessMap: configureTexture(buildRoughnessCanvas(rough, size), false, repeatX, repeatY),
  };
}

export function createConcreteTextureSet(tintHex = 0xb8bcc2, repeatX = 2, repeatY = 2): PBRTextureSet {
  const size = 256;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const height = new Float32Array(size * size);
  const rough = new Float32Array(size * size);
  const tint = new THREE.Color(tintHex);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = fbm2D(x * 0.07, y * 0.07, 4, 411);
      const speckle = hash2D(x, y, 412);
      const seamX = x % 128 < 2 ? 0.22 : 0;
      const seamY = y % 128 < 2 ? 0.22 : 0;
      const seam = Math.max(seamX, seamY);

      const h = n * 0.7 + speckle * 0.2 - seam * 0.5;
      height[y * size + x] = h;
      rough[y * size + x] = 0.74 + n * 0.16;

      const shade = 0.78 + n * 0.25 - speckle * 0.08 - seam * 0.28;
      const idx = (y * size + x) * 4;
      img.data[idx] = Math.round(Math.min(255, tint.r * 255 * shade));
      img.data[idx + 1] = Math.round(Math.min(255, tint.g * 255 * shade));
      img.data[idx + 2] = Math.round(Math.min(255, tint.b * 255 * shade));
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  return {
    map: configureTexture(colorCanvas, true, repeatX, repeatY),
    normalMap: configureTexture(buildNormalCanvasFromHeight(height, size, 1.8), false, repeatX, repeatY),
    roughnessMap: configureTexture(buildRoughnessCanvas(rough, size), false, repeatX, repeatY),
  };
}

export function createBrickTextureSet(baseHex = 0x8f4c3a, repeatX = 2, repeatY = 2): PBRTextureSet {
  const size = 256;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const height = new Float32Array(size * size);
  const rough = new Float32Array(size * size);
  const base = new THREE.Color(baseHex);

  const brickH = 16;
  const brickW = 32;

  for (let y = 0; y < size; y++) {
    const row = Math.floor(y / brickH);
    const offset = (row % 2) * (brickW / 2);
    const mortarY = y % brickH < 2;

    for (let x = 0; x < size; x++) {
      const bx = (x + offset) % size;
      const col = Math.floor(bx / brickW);
      const mortarX = bx % brickW < 2;
      const isMortar = mortarX || mortarY;

      const brickSeed = hash2D(col, row, 719);
      const grain = fbm2D(x * 0.16, y * 0.16, 2, 720);

      const idx = (y * size + x) * 4;
      if (isMortar) {
        height[y * size + x] = 0.2 + grain * 0.1;
        rough[y * size + x] = 0.92;
        const m = 165 + grain * 25;
        img.data[idx] = Math.round(m);
        img.data[idx + 1] = Math.round(m - 4);
        img.data[idx + 2] = Math.round(m - 10);
      } else {
        height[y * size + x] = 0.72 + grain * 0.25;
        rough[y * size + x] = 0.78 + brickSeed * 0.12;
        const tone = 0.75 + brickSeed * 0.35 + (grain - 0.5) * 0.22;
        img.data[idx] = Math.round(Math.min(255, base.r * 255 * tone));
        img.data[idx + 1] = Math.round(Math.min(255, base.g * 255 * tone));
        img.data[idx + 2] = Math.round(Math.min(255, base.b * 255 * tone));
      }
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  return {
    map: configureTexture(colorCanvas, true, repeatX, repeatY),
    normalMap: configureTexture(buildNormalCanvasFromHeight(height, size, 2.5), false, repeatX, repeatY),
    roughnessMap: configureTexture(buildRoughnessCanvas(rough, size), false, repeatX, repeatY),
  };
}

export function createWoodTextureSet(baseHex = 0x7c5334, repeatX = 1, repeatY = 1): PBRTextureSet {
  const size = 256;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const height = new Float32Array(size * size);
  const rough = new Float32Array(size * size);
  const base = new THREE.Color(baseHex);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = fbm2D(x * 0.04, y * 0.2, 3, 555);
      const ring = Math.sin((x * 0.16 + n * 4.5) * Math.PI) * 0.5 + 0.5;
      const plankSeam = x % 64 < 2 ? 0.35 : 0;

      height[y * size + x] = 0.5 + ring * 0.3 - plankSeam;
      rough[y * size + x] = 0.55 + ring * 0.22;

      const tone = 0.72 + ring * 0.34 - plankSeam * 0.5;
      const idx = (y * size + x) * 4;
      img.data[idx] = Math.round(Math.min(255, base.r * 255 * tone));
      img.data[idx + 1] = Math.round(Math.min(255, base.g * 255 * tone));
      img.data[idx + 2] = Math.round(Math.min(255, base.b * 255 * tone));
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  return {
    map: configureTexture(colorCanvas, true, repeatX, repeatY),
    normalMap: configureTexture(buildNormalCanvasFromHeight(height, size, 1.6), false, repeatX, repeatY),
    roughnessMap: configureTexture(buildRoughnessCanvas(rough, size), false, repeatX, repeatY),
  };
}

export function createGrassTerrainTextureSet(repeatX = 24, repeatY = 24): PBRTextureSet {
  const size = 256;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const height = new Float32Array(size * size);
  const rough = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const patch = fbm2D(x * 0.04, y * 0.04, 4, 888);
      const blade = fbm2D(x * 0.32, y * 0.32, 2, 889);
      const speck = hash2D(x, y, 890);

      height[y * size + x] = patch * 0.5 + blade * 0.4 + speck * 0.1;
      rough[y * size + x] = 0.82 + blade * 0.14;

      const r = 56 + patch * 32 + blade * 22;
      const g = 98 + patch * 44 + blade * 28;
      const b = 46 + patch * 18 + speck * 12;

      const idx = (y * size + x) * 4;
      img.data[idx] = Math.round(r);
      img.data[idx + 1] = Math.round(g);
      img.data[idx + 2] = Math.round(b);
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  return {
    map: configureTexture(colorCanvas, true, repeatX, repeatY),
    normalMap: configureTexture(buildNormalCanvasFromHeight(height, size, 1.9), false, repeatX, repeatY),
    roughnessMap: configureTexture(buildRoughnessCanvas(rough, size), false, repeatX, repeatY),
  };
}

export function createBarkTextureSet(): PBRTextureSet {
  const size = 128;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const height = new Float32Array(size * size);
  const rough = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const furrow = fbm2D(x * 0.25, y * 0.05, 3, 991);
      height[y * size + x] = furrow;
      rough[y * size + x] = 0.88;
      const tone = 0.45 + furrow * 0.55;
      const idx = (y * size + x) * 4;
      img.data[idx] = Math.round(92 * tone);
      img.data[idx + 1] = Math.round(68 * tone);
      img.data[idx + 2] = Math.round(50 * tone);
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  return {
    map: configureTexture(colorCanvas, true, 1, 2),
    normalMap: configureTexture(buildNormalCanvasFromHeight(height, size, 2.8), false, 1, 2),
    roughnessMap: configureTexture(buildRoughnessCanvas(rough, size), false, 1, 2),
  };
}

export function createFabricTextureSet(baseHex = 0x2f435a): PBRTextureSet {
  const size = 128;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const height = new Float32Array(size * size);
  const rough = new Float32Array(size * size);
  const base = new THREE.Color(baseHex);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const weave = ((x % 4 < 2 ? 1 : 0) ^ (y % 4 < 2 ? 1 : 0)) ? 0.14 : -0.06;
      const n = fbm2D(x * 0.1, y * 0.1, 2, 321);
      height[y * size + x] = 0.5 + weave + n * 0.2;
      rough[y * size + x] = 0.78 + weave * 0.3;

      const shade = 0.88 + weave + (n - 0.5) * 0.15;
      const idx = (y * size + x) * 4;
      img.data[idx] = Math.round(Math.min(255, base.r * 255 * shade));
      img.data[idx + 1] = Math.round(Math.min(255, base.g * 255 * shade));
      img.data[idx + 2] = Math.round(Math.min(255, base.b * 255 * shade));
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  return {
    map: configureTexture(colorCanvas, true, 3, 3),
    normalMap: configureTexture(buildNormalCanvasFromHeight(height, size, 1.2), false, 3, 3),
    roughnessMap: configureTexture(buildRoughnessCanvas(rough, size), false, 3, 3),
  };
}

export function createSkinTexture(baseHex = 0xd9a282): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const base = new THREE.Color(baseHex);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const pore = hash2D(x, y, 612) * 0.05;
      const blush = fbm2D(x * 0.06, y * 0.06, 2, 613) * 0.08;
      const idx = (y * size + x) * 4;
      img.data[idx] = Math.round(Math.min(255, base.r * 255 * (0.96 + blush - pore)));
      img.data[idx + 1] = Math.round(Math.min(255, base.g * 255 * (0.95 - pore * 0.8)));
      img.data[idx + 2] = Math.round(Math.min(255, base.b * 255 * (0.94 - pore * 0.8)));
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return configureTexture(canvas, true, 1, 1);
}

export function createBrushedMetalTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    const streak = hash2D(0, y, 777) * 28;
    for (let x = 0; x < size; x++) {
      const fine = hash2D(x, y, 778) * 10;
      const v = Math.round(180 + streak + fine);
      const idx = (y * size + x) * 4;
      img.data[idx] = v;
      img.data[idx + 1] = v;
      img.data[idx + 2] = v + 4;
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return configureTexture(canvas, true, 1, 1);
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(5, 8, 15, 0.72)');
  grad.addColorStop(0.55, 'rgba(5, 8, 15, 0.28)');
  grad.addColorStop(1, 'rgba(5, 8, 15, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createDashboardTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#090d16';
  ctx.fillRect(0, 0, 512, 192);

  // Two analog/digital dials
  const drawDial = (cx: number, cy: number, r: number, label: string, accent: string) => {
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(cx, cy, r, Math.PI * 0.75, Math.PI * 2.25);
    ctx.stroke();

    ctx.strokeStyle = accent;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, r - 8, Math.PI * 0.85, Math.PI * 1.9);
    ctx.stroke();

    for (let i = 0; i <= 10; i++) {
      const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
      ctx.strokeStyle = i >= 8 ? '#ef4444' : '#94a3b8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (r - 18), cy + Math.sin(a) * (r - 18));
      ctx.lineTo(cx + Math.cos(a) * (r - 6), cy + Math.sin(a) * (r - 6));
      ctx.stroke();
    }

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 14px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(label, cx, cy + 36);
  };

  drawDial(130, 98, 68, 'KM/H', '#06b6d4');
  drawDial(382, 98, 68, 'RPM', '#f59e0b');

  // Center telemetry strip
  ctx.fillStyle = '#111827';
  ctx.fillRect(218, 42, 76, 108);
  ctx.strokeStyle = '#334155';
  ctx.strokeRect(218, 42, 76, 108);
  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 16px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('NAV', 256, 78);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '11px monospace';
  ctx.fillText('VALE OS', 256, 104);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

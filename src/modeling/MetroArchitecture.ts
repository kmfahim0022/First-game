import * as THREE from 'three';
import { createBeveledBox, mergeStaticGeometries } from './GeometryBuilder';
import {
  createBrickTextureSet,
  createConcreteTextureSet,
  createWoodTextureSet,
} from './ProceduralTexture';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import { RealityEngine } from '../parallax/RealityEngine';
import RAPIER from '@dimforge/rapier3d-compat';

export type MetroBuildingArchetype =
  | 'futuristic_arcology'
  | 'skyscraper_glass'
  | 'office_tower'
  | 'shopping_mall'
  | 'civic_campus'
  | 'apartment_complex'
  | 'industrial_warehouse'
  | 'suburban_house';

export interface MetroBuildingSpec {
  x: number;
  y: number;
  z: number;
  rotY: number;
  width: number;
  depth: number;
  floors: number;
  archetype: MetroBuildingArchetype;
  wallColorHex: number;
  accentColorHex: number;
  neonColorHex?: number;
  signText?: string;
  hasBillboard?: boolean;
  isHospital?: boolean;
  hasHelipad?: boolean;
}

export interface AnimatedBillboard {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  texture: THREE.CanvasTexture;
  headline: string;
  subline: string;
  accent: string;
}

export class MetroMaterialLibrary {
  public readonly glassCurtain: THREE.MeshStandardMaterial;
  public readonly glassWarmWindow: THREE.MeshStandardMaterial;
  public readonly storefrontGlass: THREE.MeshStandardMaterial;
  public readonly interiorRoomMat: THREE.MeshStandardMaterial;
  public readonly darkSteel: THREE.MeshStandardMaterial;
  public readonly brightAluminum: THREE.MeshStandardMaterial;
  public readonly roofDark: THREE.MeshStandardMaterial;
  public readonly beaconRed: THREE.MeshStandardMaterial;
  public readonly solarBlue: THREE.MeshStandardMaterial;
  public readonly concreteCache = new Map<number, THREE.MeshStandardMaterial>();
  public readonly brickCache = new Map<number, THREE.MeshStandardMaterial>();
  public readonly accentCache = new Map<number, THREE.MeshStandardMaterial>();
  public readonly neonCache = new Map<number, THREE.MeshStandardMaterial>();
  public readonly windowMaterials: THREE.MeshStandardMaterial[] = [];
  public readonly lampMaterials: THREE.MeshStandardMaterial[] = [];
  public readonly neonMaterials: THREE.MeshStandardMaterial[] = [];
  public readonly billboards: AnimatedBillboard[] = [];
  private billboardTick = 0;

  constructor() {
    this.glassCurtain = new THREE.MeshStandardMaterial({
      color: 0x1e4e79,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.22,
      roughness: 0.08,
      metalness: 0.88,
    });
    this.glassWarmWindow = new THREE.MeshStandardMaterial({
      color: 0x3b6e8c,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.16,
      roughness: 0.12,
      metalness: 0.7,
    });
    this.storefrontGlass = new THREE.MeshStandardMaterial({
      color: 0xa5f3fc,
      emissive: 0x22d3ee,
      emissiveIntensity: 0.18,
      transparent: true,
      opacity: 0.36,
      roughness: 0.08,
      metalness: 0.4,
      depthWrite: false,
    });
    this.interiorRoomMat = new THREE.MeshStandardMaterial({
      color: 0x131d31,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.6,
      roughness: 0.68,
      metalness: 0.12,
    });
    this.windowMaterials.push(this.glassCurtain, this.glassWarmWindow);

    this.darkSteel = new THREE.MeshStandardMaterial({
      color: 0x111827,
      roughness: 0.28,
      metalness: 0.88,
    });
    this.brightAluminum = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.24,
      metalness: 0.88,
    });
    const roofTex = createWoodTextureSet(0x1e293b, 2, 2);
    this.roofDark = new THREE.MeshStandardMaterial({
      map: roofTex.map,
      roughness: 0.7,
      metalness: 0.22,
    });
    this.beaconRed = new THREE.MeshStandardMaterial({
      color: 0xf43f5e,
      emissive: 0xf43f5e,
      emissiveIntensity: 1.65,
      roughness: 0.2,
    });
    this.solarBlue = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      emissive: 0x0369a1,
      emissiveIntensity: 0.2,
      roughness: 0.2,
      metalness: 0.82,
    });
    this.lampMaterials.push(this.interiorRoomMat);
  }

  public getNeon(hex: number): THREE.MeshStandardMaterial {
    if (!this.neonCache.has(hex)) {
      const mat = new THREE.MeshStandardMaterial({
        color: hex,
        emissive: hex,
        emissiveIntensity: 1.35,
        roughness: 0.18,
        metalness: 0.2,
      });
      this.neonCache.set(hex, mat);
      this.neonMaterials.push(mat);
      this.lampMaterials.push(mat);
    }
    return this.neonCache.get(hex)!;
  }

  public getConcrete(hex: number): THREE.MeshStandardMaterial {
    if (!this.concreteCache.has(hex)) {
      const tex = createConcreteTextureSet(hex, 2, 4);
      this.concreteCache.set(
        hex,
        new THREE.MeshStandardMaterial({
          map: tex.map,
          normalMap: tex.normalMap,
          roughnessMap: tex.roughnessMap,
          roughness: 0.68,
          metalness: 0.2,
        })
      );
    }
    return this.concreteCache.get(hex)!;
  }

  public getBrick(hex: number): THREE.MeshStandardMaterial {
    if (!this.brickCache.has(hex)) {
      const tex = createBrickTextureSet(hex, 2, 3);
      this.brickCache.set(
        hex,
        new THREE.MeshStandardMaterial({
          map: tex.map,
          normalMap: tex.normalMap,
          roughnessMap: tex.roughnessMap,
          roughness: 0.78,
          metalness: 0.12,
        })
      );
    }
    return this.brickCache.get(hex)!;
  }

  public getAccent(hex: number): THREE.MeshStandardMaterial {
    if (!this.accentCache.has(hex)) {
      this.accentCache.set(
        hex,
        new THREE.MeshStandardMaterial({
          color: hex,
          roughness: 0.4,
          metalness: 0.35,
        })
      );
    }
    return this.accentCache.get(hex)!;
  }

  public createBillboardMaterial(headline: string, subline: string, accent: string): THREE.MeshStandardMaterial {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 192;
    const ctx = canvas.getContext('2d')!;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const entry: AnimatedBillboard = { canvas, ctx, texture, headline, subline, accent };
    this.drawBillboard(entry, 0);
    this.billboards.push(entry);
    return new THREE.MeshStandardMaterial({
      map: texture,
      emissive: 0xffffff,
      emissiveMap: texture,
      emissiveIntensity: 0.85,
      roughness: 0.25,
    });
  }

  private drawBillboard(b: AnimatedBillboard, time: number): void {
    const { ctx, canvas } = b;
    ctx.fillStyle = '#050914';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Subtle futuristic grid lines
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    for (let x = 0; x < canvas.width; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, canvas.height);
      ctx.stroke();
    }

    // Animated neon scan bar
    const barX = ((time * 110) % (canvas.width + 180)) - 90;
    const grad = ctx.createLinearGradient(barX - 50, 0, barX + 50, 0);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(0.5, b.accent);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 0.34;
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.globalAlpha = 1;

    ctx.strokeStyle = b.accent;
    ctx.lineWidth = 4;
    ctx.strokeRect(6, 6, canvas.width - 12, canvas.height - 12);

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 42px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(b.headline, 256, 86);

    ctx.fillStyle = b.accent;
    ctx.font = 'bold 22px monospace';
    const scrollOffset = Math.sin(time * 1.4) * 20;
    ctx.fillText(b.subline, 256 + scrollOffset, 138);
    b.texture.needsUpdate = true;
  }

  public updateBillboards(dt: number, elapsed: number): void {
    this.billboardTick += dt;
    if (this.billboardTick < 0.16) return;
    this.billboardTick = 0;
    for (const b of this.billboards) {
      this.drawBillboard(b, elapsed);
    }
  }
}

function createSignCanvasTex(text: string, bgHex: number, neonHex = 0x22d3ee): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const bg = new THREE.Color(bgHex);
  const nc = new THREE.Color(neonHex);
  ctx.fillStyle = `#${bg.getHexString()}`;
  ctx.fillRect(0, 0, 256, 64);
  ctx.strokeStyle = `#${nc.getHexString()}`;
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, 248, 56);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 21px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 33);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const BILLBOARD_MESSAGES: Array<[string, string, string]> = [
  ['NEXORA CITY', 'WEBCITY OPEN-WORLD METROPOLIS', '#22d3ee'],
  ['SKYWAY MONORAIL', 'ELEVATED MAGLEV LOOP · SECTOR 04', '#f59e0b'],
  ['AETHER SPIRES', 'QUANTUM TRANSIT & ARCOLOGIES', '#c084fc'],
  ['HELIOS PLAZA', 'NEON GALLERIA · SUB-LEVEL B1', '#10b981'],
  ['SYNAPSE LABS', 'GRAVITY & REALITY SHIFT GRID', '#38bdf8'],
];

export interface BuiltMetroBuilding {
  lod: THREE.LOD;
  colliders: RAPIER.Collider[];
}

export function buildMetroBuilding(
  spec: MetroBuildingSpec,
  mats: MetroMaterialLibrary,
  physics?: PhysicsWorld,
  reality?: RealityEngine,
  seed = 1
): BuiltMetroBuilding {
  const lod = new THREE.LOD();
  lod.position.set(spec.x, spec.y, spec.z);
  lod.rotation.y = spec.rotY;

  const highGroup = new THREE.Group();
  const colliders: RAPIER.Collider[] = [];

  const floorH =
    spec.archetype === 'futuristic_arcology' || spec.archetype === 'skyscraper_glass'
      ? 3.6
      : spec.archetype === 'industrial_warehouse'
      ? 4.4
      : 3.3;
  const totalH = spec.floors * floorH;
  const w = spec.width;
  const d = spec.depth;

  const wallGeoms: THREE.BufferGeometry[] = [];
  const trimGeoms: THREE.BufferGeometry[] = [];
  const glassGeoms: THREE.BufferGeometry[] = [];
  const metalGeoms: THREE.BufferGeometry[] = [];
  const accentGeoms: THREE.BufferGeometry[] = [];
  const neonGeoms: THREE.BufferGeometry[] = [];

  const push = (list: THREE.BufferGeometry[], g: THREE.BufferGeometry, x: number, y: number, z: number, ry = 0, rx = 0) => {
    if (rx !== 0) g.rotateX(rx);
    if (ry !== 0) g.rotateY(ry);
    g.translate(x, y, z);
    list.push(g);
  };

  // Ground Plinth
  push(trimGeoms, createBeveledBox(w + 0.7, 0.5, d + 0.7, 0.04, 1), 0, 0.25, 0);

  if (spec.archetype === 'futuristic_arcology') {
    // Sleek Sci-Fi Cantilevered Arcology Tower with Twin Buttress Fins, Halo Crown & Rooftop Landing Pad
    const p1H = totalH * 0.48;
    const p2H = totalH * 0.34;
    const p3H = totalH * 0.18;
    const uw = w * 0.74;
    const ud = d * 0.74;
    const cw = w * 0.5;
    const cd = d * 0.5;

    // Stepped Arcology Hulls
    push(wallGeoms, createBeveledBox(w, p1H, d, 0.14, 1), 0, p1H * 0.5 + 0.2, 0);
    push(wallGeoms, createBeveledBox(uw, p2H, ud, 0.12, 1), 0, p1H + p2H * 0.5 + 0.2, 0);
    push(wallGeoms, createBeveledBox(cw, p3H, cd, 0.1, 1), 0, p1H + p2H + p3H * 0.5 + 0.2, 0);

    // Panoramic Illuminated Curtain Bands
    for (let f = 1; f < spec.floors; f += 2) {
      const fy = 0.2 + f * floorH;
      const bw = fy < p1H ? w + 0.18 : fy < p1H + p2H ? uw + 0.18 : cw + 0.18;
      const bd = fy < p1H ? d + 0.18 : fy < p1H + p2H ? ud + 0.18 : cd + 0.18;
      push(glassGeoms, new THREE.BoxGeometry(bw, floorH * 1.15, bd), 0, fy, 0);
    }

    // Twin External Steel Exoskeleton Fins + Glowing Vertical Neon Spine Ribs
    for (const sx of [-1, 1]) {
      push(metalGeoms, createBeveledBox(0.7, totalH * 0.92, d * 0.26, 0.05, 1), sx * (w * 0.52), totalH * 0.46 + 0.2, 0);
      push(neonGeoms, new THREE.BoxGeometry(0.18, totalH * 0.88, 0.22), sx * (w * 0.55), totalH * 0.45 + 0.2, d * 0.12);
      push(neonGeoms, new THREE.BoxGeometry(0.18, totalH * 0.88, 0.22), sx * (w * 0.55), totalH * 0.45 + 0.2, -d * 0.12);
    }

    // Glowing Mid-Shaft Sky-Collar & Crown Halo
    push(neonGeoms, new THREE.BoxGeometry(uw + 0.65, 0.28, ud + 0.65), 0, p1H + 0.25, 0);
    const topY = totalH + 0.2;
    push(metalGeoms, createBeveledBox(cw + 1.2, 0.65, cd + 1.2, 0.06, 1), 0, topY + 0.3, 0);
    push(neonGeoms, new THREE.BoxGeometry(cw + 1.35, 0.2, cd + 1.35), 0, topY + 0.62, 0);

    // Rooftop VTOL Landing Deck or Twin Spires
    if (spec.hasHelipad) {
      push(metalGeoms, new THREE.CylinderGeometry(3.8, 4.1, 0.28, 20), 0, topY + 0.78, 0);
      const padRing = new THREE.TorusGeometry(3.2, 0.16, 8, 24);
      padRing.rotateX(Math.PI / 2);
      push(neonGeoms, padRing, 0, topY + 0.94, 0);
      push(neonGeoms, new THREE.BoxGeometry(0.35, 0.08, 2.2), -0.9, topY + 0.95, 0);
      push(neonGeoms, new THREE.BoxGeometry(0.35, 0.08, 2.2), 0.9, topY + 0.95, 0);
      push(neonGeoms, new THREE.BoxGeometry(1.8, 0.08, 0.35), 0, topY + 0.95, 0);
    } else {
      push(metalGeoms, new THREE.CylinderGeometry(0.08, 0.26, 11.0, 8), -cw * 0.22, topY + 5.6, 0);
      push(metalGeoms, new THREE.CylinderGeometry(0.08, 0.26, 8.5, 8), cw * 0.22, topY + 4.4, 0);
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.34, 8, 8), mats.beaconRed);
      beacon.position.set(-cw * 0.22, topY + 11.2, 0);
      highGroup.add(beacon);
    }

    if (spec.hasBillboard) {
      const msg = BILLBOARD_MESSAGES[seed % BILLBOARD_MESSAGES.length];
      const bbMat = mats.createBillboardMaterial(msg[0], msg[1], msg[2]);
      const bb = new THREE.Mesh(new THREE.BoxGeometry(Math.min(w * 0.78, 10.2), 3.6, 0.32), bbMat);
      bb.position.set(0, p1H + 2.2, ud * 0.5 + 0.42);
      highGroup.add(bb);
    }
  } else if (spec.archetype === 'skyscraper_glass') {
    // Sleek Stepped Tapered Skyscraper Silhouette + Glowing Neon Trim
    const lowerFloors = Math.max(4, Math.floor(spec.floors * 0.55));
    const upperFloors = Math.max(2, spec.floors - lowerFloors);
    const lowerH = lowerFloors * floorH;
    const upperH = upperFloors * floorH;
    const uw = w * 0.78;
    const ud = d * 0.78;

    push(wallGeoms, new THREE.BoxGeometry(w, lowerH, d), 0, lowerH * 0.5 + 0.2, 0);
    push(wallGeoms, new THREE.BoxGeometry(uw, upperH, ud), 0, lowerH + upperH * 0.5 + 0.2, 0);

    for (let f = 0; f < lowerFloors; f++) {
      const fy = 0.2 + f * floorH + floorH * 0.5;
      push(glassGeoms, new THREE.BoxGeometry(w + 0.16, floorH * 0.68, d + 0.16), 0, fy, 0);
      if (f % 2 === 0) {
        push(metalGeoms, new THREE.BoxGeometry(w + 0.28, 0.2, d + 0.28), 0, fy + floorH * 0.42, 0);
      }
    }
    for (let f = 0; f < upperFloors; f++) {
      const fy = 0.2 + lowerH + f * floorH + floorH * 0.5;
      push(glassGeoms, new THREE.BoxGeometry(uw + 0.16, floorH * 0.68, ud + 0.16), 0, fy, 0);
    }

    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        push(metalGeoms, new THREE.BoxGeometry(0.42, lowerH, 0.42), sx * w * 0.5, lowerH * 0.5 + 0.2, sz * d * 0.5);
        push(metalGeoms, new THREE.BoxGeometry(0.36, upperH, 0.36), sx * uw * 0.5, lowerH + upperH * 0.5 + 0.2, sz * ud * 0.5);
      }
    }

    const topY = lowerH + upperH + 0.2;
    push(trimGeoms, createBeveledBox(uw + 0.5, 0.85, ud + 0.5, 0.05, 1), 0, topY + 0.35, 0);
    push(neonGeoms, new THREE.BoxGeometry(uw + 0.6, 0.18, ud + 0.6), 0, topY + 0.8, 0);
    push(neonGeoms, new THREE.BoxGeometry(w + 0.34, 0.18, d + 0.34), 0, lowerH + 0.25, 0);
    push(metalGeoms, createBeveledBox(uw * 0.45, 2.2, ud * 0.45, 0.04, 1), 0, topY + 1.5, 0);
    push(metalGeoms, new THREE.CylinderGeometry(0.08, 0.22, 8.5, 8), 0, topY + 6.5, 0);

    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 8), mats.beaconRed);
    beacon.position.set(0, topY + 10.8, 0);
    highGroup.add(beacon);

    // Magnetic Strip on CBD Skyscrapers for Gravity Wall-Walking [2]
    if (seed % 3 === 0) {
      const strip = new THREE.Mesh(
        new THREE.BoxGeometry(0.48, totalH * 0.65, 0.3),
        mats.getNeon(0xf59e0b)
      );
      strip.position.set(0, totalH * 0.48, d * 0.5 + 0.22);
      highGroup.add(strip);
    }

    if (spec.hasBillboard) {
      const msg = BILLBOARD_MESSAGES[seed % BILLBOARD_MESSAGES.length];
      const bbMat = mats.createBillboardMaterial(msg[0], msg[1], msg[2]);
      const bb = new THREE.Mesh(new THREE.BoxGeometry(Math.min(w * 0.72, 9.5), 3.6, 0.32), bbMat);
      bb.position.set(0, lowerH + 2.2, d * 0.5 + 0.38);
      highGroup.add(bb);
    }
  } else if (spec.archetype === 'shopping_mall' || spec.archetype === 'civic_campus') {
    // Wide Futuristic Neon Galleria / BioMed & Cyber Univ. Hub with Illuminated Storefront
    push(wallGeoms, new THREE.BoxGeometry(w, totalH, d), 0, totalH * 0.5 + 0.2, 0);

    const bayW = w * 0.72;
    const bayH = 3.2;
    const interiorBack = new THREE.Mesh(new THREE.PlaneGeometry(bayW, bayH), mats.interiorRoomMat);
    interiorBack.position.set(0, 1.9, d * 0.5 - 0.8);
    highGroup.add(interiorBack);

    push(accentGeoms, createBeveledBox(bayW * 0.55, 0.9, 0.65, 0.02, 1), 0, 0.85, d * 0.5 - 0.25);
    const shopGlass = new THREE.Mesh(new THREE.PlaneGeometry(bayW, bayH), mats.storefrontGlass);
    shopGlass.position.set(0, 1.9, d * 0.5 + 0.08);
    shopGlass.renderOrder = 3;
    highGroup.add(shopGlass);

    const colCount = spec.archetype === 'civic_campus' ? 5 : 4;
    for (let c = 0; c < colCount; c++) {
      const cx = ((c + 0.5) / colCount - 0.5) * (w - 2.2);
      push(metalGeoms, new THREE.CylinderGeometry(0.24, 0.3, 3.7, 10), cx, 2.05, d * 0.5 + 1.2);
    }
    push(trimGeoms, createBeveledBox(w * 0.88, 0.42, 2.3, 0.04, 1), 0, 3.9, d * 0.5 + 0.9);
    push(neonGeoms, new THREE.BoxGeometry(w * 0.88, 0.14, 0.16), 0, 3.95, d * 0.5 + 2.08);

    const cols = Math.max(3, Math.floor(w / 3.2));
    for (let f = 1; f < spec.floors; f++) {
      const wy = 0.2 + f * floorH + floorH * 0.55;
      for (const fz of [-1, 1]) {
        for (let c = 0; c < cols; c++) {
          const wx = ((c + 0.5) / cols - 0.5) * (w - 2.2);
          push(glassGeoms, new THREE.BoxGeometry(1.9, 1.7, 0.18), wx, wy, fz * (d * 0.5 + 0.04));
        }
      }
    }

    const roofY = totalH + 0.2;
    push(trimGeoms, new THREE.BoxGeometry(w + 0.4, 0.55, d + 0.4), 0, roofY + 0.2, 0);
    push(neonGeoms, new THREE.BoxGeometry(w + 0.48, 0.16, d + 0.48), 0, roofY + 0.48, 0);

    if (spec.isHospital) {
      const heliPad = new THREE.Mesh(
        new THREE.CylinderGeometry(3.5, 3.5, 0.18, 20),
        mats.darkSteel
      );
      heliPad.position.set(0, roofY + 0.42, 0);
      highGroup.add(heliPad);
      const crossA = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.22, 0.7), mats.beaconRed);
      crossA.position.set(0, roofY + 0.44, 0);
      highGroup.add(crossA);
      const crossB = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.22, 3.2), mats.beaconRed);
      crossB.position.set(0, roofY + 0.44, 0);
      highGroup.add(crossB);
    } else if (spec.archetype === 'civic_campus') {
      push(metalGeoms, new THREE.CylinderGeometry(3.6, 4.2, 2.2, 16), 0, roofY + 1.3, 0);
      push(glassGeoms, new THREE.SphereGeometry(3.4, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), 0, roofY + 2.3, 0);
    } else {
      const sky = new THREE.Mesh(createBeveledBox(w * 0.62, 0.6, d * 0.52, 0.04, 1), mats.glassCurtain);
      sky.position.set(0, roofY + 0.55, 0);
      highGroup.add(sky);
    }

    if (spec.hasBillboard) {
      const msg = BILLBOARD_MESSAGES[(seed + 1) % BILLBOARD_MESSAGES.length];
      const bbMat = mats.createBillboardMaterial(msg[0], msg[1], msg[2]);
      const bb = new THREE.Mesh(new THREE.BoxGeometry(Math.min(w * 0.72, 8.6), 2.8, 0.28), bbMat);
      bb.position.set(0, roofY + 1.9, d * 0.5 + 0.15);
      highGroup.add(bb);
    }
  } else if (spec.archetype === 'industrial_warehouse') {
    // Futuristic Orbital Logistics Hangar + Energy Turbine & Hazard Strips
    push(wallGeoms, new THREE.BoxGeometry(w, totalH, d), 0, totalH * 0.5 + 0.2, 0);
    const ribCount = Math.max(3, Math.floor(w / 4.2));
    for (let i = 0; i < ribCount; i++) {
      const rx = ((i + 0.5) / ribCount - 0.5) * (w - 1.0);
      push(metalGeoms, new THREE.BoxGeometry(0.48, totalH + 0.3, d + 0.4), rx, totalH * 0.5 + 0.2, 0);
    }
    for (let b = -1; b <= 1; b += 2) {
      push(metalGeoms, new THREE.BoxGeometry(3.4, 3.3, 0.26), b * (w * 0.24), 1.85, d * 0.5 + 0.06);
      push(neonGeoms, new THREE.BoxGeometry(3.6, 0.14, 0.14), b * (w * 0.24), 3.65, d * 0.5 + 0.12);
    }
    const roof = new THREE.CylinderGeometry(w * 0.52, w * 0.52, d, 3);
    roof.rotateY(Math.PI / 6);
    roof.rotateX(Math.PI / 2);
    roof.scale(1.12, 0.28, 1);
    push(accentGeoms, roof, 0, totalH + 0.85, 0);
    push(metalGeoms, new THREE.CylinderGeometry(0.6, 0.85, 6.4, 12), w * 0.32, totalH + 3.0, -d * 0.25);
    push(neonGeoms, new THREE.CylinderGeometry(0.68, 0.68, 0.24, 12), w * 0.32, totalH + 5.8, -d * 0.25);
  } else if (spec.archetype === 'suburban_house') {
    // Sleek Neo-Suburbia Smart Home with Cantilevered Canopy & Solar Roof
    push(wallGeoms, createBeveledBox(w, totalH, d, 0.06, 1), 0, totalH * 0.5 + 0.2, 0);
    const roofSlab = createBeveledBox(w + 0.9, 0.34, d + 0.9, 0.04, 1);
    push(accentGeoms, roofSlab, 0, totalH + 0.42, 0);
    push(neonGeoms, new THREE.BoxGeometry(w * 0.72, 0.1, 0.12), 0, totalH + 0.45, d * 0.5 + 0.48);
    // Porch + Smart Garage
    push(trimGeoms, createBeveledBox(w * 0.44, 0.25, 1.8, 0.02, 1), -w * 0.2, 0.32, d * 0.5 + 0.85);
    push(metalGeoms, createBeveledBox(1.2, 2.2, 0.14, 0.02, 1), -w * 0.2, 1.4, d * 0.5 + 0.06);
    push(trimGeoms, createBeveledBox(3.1, 2.3, 0.18, 0.02, 1), w * 0.24, 1.4, d * 0.5 + 0.08);
    for (const fz of [-1, 1]) {
      push(glassGeoms, new THREE.BoxGeometry(1.7, 1.35, 0.18), -w * 0.22, 2.0, fz * (d * 0.5 + 0.04));
      if (spec.floors >= 2) {
        push(glassGeoms, new THREE.BoxGeometry(1.8, 1.35, 0.18), w * 0.22, totalH - 1.15, fz * (d * 0.5 + 0.04));
      }
    }
  } else {
    // office_tower or apartment_complex (Cyber Habitat / Tech Tower)
    push(wallGeoms, new THREE.BoxGeometry(w, totalH, d), 0, totalH * 0.5 + 0.2, 0);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        push(metalGeoms, createBeveledBox(0.45, totalH + 0.25, 0.45, 0.04, 1), sx * (w * 0.5 - 0.1), totalH * 0.5 + 0.2, sz * (d * 0.5 - 0.1));
      }
    }

    const frontCols = Math.max(2, Math.floor(w / 2.8));
    const sideCols = Math.max(2, Math.floor(d / 3.0));
    for (let f = 0; f < spec.floors; f++) {
      const wy = 0.2 + f * floorH + floorH * 0.54;
      push(trimGeoms, new THREE.BoxGeometry(w + 0.24, 0.18, d + 0.24), 0, (f + 1) * floorH + 0.2, 0);

      for (const fz of [-1, 1]) {
        for (let c = 0; c < frontCols; c++) {
          if (f === 0 && fz === 1 && c === Math.floor(frontCols / 2)) continue;
          const wx = ((c + 0.5) / frontCols - 0.5) * (w - 1.6);
          const zPos = fz * (d * 0.5 + 0.05);
          push(glassGeoms, new THREE.BoxGeometry(1.45, 1.5, 0.18), wx, wy, zPos);

          if (spec.archetype === 'apartment_complex' && f >= 1 && fz === 1 && c % 2 === 0) {
            push(trimGeoms, createBeveledBox(1.85, 0.16, 0.9, 0.02, 1), wx, wy - 0.85, zPos + 0.44);
            push(neonGeoms, new THREE.BoxGeometry(1.85, 0.08, 0.08), wx, wy - 0.12, zPos + 0.86);
          }
        }
      }
      for (const fx of [-1, 1]) {
        for (let c = 0; c < sideCols; c++) {
          const wz = ((c + 0.5) / sideCols - 0.5) * (d - 1.6);
          push(glassGeoms, new THREE.BoxGeometry(0.18, 1.5, 1.45), fx * (w * 0.5 + 0.05), wy, wz);
        }
      }
    }

    push(metalGeoms, createBeveledBox(2.0, 2.5, 0.2, 0.02, 1), 0, 1.45, d * 0.5 + 0.08);
    push(trimGeoms, new THREE.BoxGeometry(w + 0.3, 0.5, d + 0.3), 0, totalH + 0.4, 0);
    push(neonGeoms, new THREE.BoxGeometry(w + 0.36, 0.14, d + 0.36), 0, totalH + 0.68, 0);
    push(metalGeoms, createBeveledBox(2.2, 1.1, 1.6, 0.04, 1), -w * 0.18, totalH + 0.9, 0);
    const solar = new THREE.Mesh(new THREE.BoxGeometry(w * 0.42, 0.16, d * 0.48), mats.solarBlue);
    solar.position.set(w * 0.2, totalH + 0.68, 0);
    solar.rotation.x = 0.22;
    highGroup.add(solar);
  }

  // Building Signage
  const neonHex = spec.neonColorHex ?? [0x22d3ee, 0xa855f7, 0xf59e0b, 0x10b981][Math.abs(seed) % 4];
  if (spec.signText) {
    const signTex = createSignCanvasTex(spec.signText, 0x090f1d, neonHex);
    const signMat = new THREE.MeshStandardMaterial({
      map: signTex,
      emissive: 0xffffff,
      emissiveMap: signTex,
      emissiveIntensity: 0.72,
      roughness: 0.3,
    });
    const signMesh = new THREE.Mesh(new THREE.BoxGeometry(Math.min(w * 0.7, 5.6), 1.05, 0.22), signMat);
    signMesh.position.set(0, 4.2, d * 0.5 + 0.24);
    highGroup.add(signMesh);
  }

  const wallMat =
    spec.archetype === 'suburban_house' || spec.archetype === 'apartment_complex'
      ? mats.getBrick(spec.wallColorHex)
      : mats.getConcrete(spec.wallColorHex);
  const trimMat = mats.getConcrete(0x334155);
  const accentMat = mats.getAccent(spec.accentColorHex);
  const glassMat =
    spec.archetype === 'futuristic_arcology' || spec.archetype === 'skyscraper_glass' || spec.archetype === 'office_tower'
      ? mats.glassCurtain
      : mats.glassWarmWindow;

  const flush = (geoms: THREE.BufferGeometry[], mat: THREE.Material, castShadow = true) => {
    if (geoms.length === 0) return;
    const merged = mergeStaticGeometries(geoms);
    for (const g of geoms) g.dispose();
    const m = new THREE.Mesh(merged, mat);
    m.castShadow = castShadow;
    m.receiveShadow = true;
    m.frustumCulled = true;
    highGroup.add(m);
  };

  flush(wallGeoms, wallMat, true);
  flush(trimGeoms, trimMat, true);
  flush(metalGeoms, mats.darkSteel, true);
  flush(accentGeoms, accentMat, true);
  flush(glassGeoms, glassMat, false);
  flush(neonGeoms, mats.getNeon(neonHex), false);

  lod.addLevel(highGroup, 0);

  // LOD 1 Distant Silhouette (1 draw call, < 580m)
  const lowProxy = new THREE.Mesh(
    new THREE.BoxGeometry(w, totalH + 0.5, d),
    spec.archetype === 'futuristic_arcology' || spec.archetype === 'skyscraper_glass' ? mats.glassCurtain : wallMat
  );
  lowProxy.position.set(0, (totalH + 0.5) * 0.5, 0);
  lowProxy.frustumCulled = true;
  lod.addLevel(lowProxy, 240);

  if (physics) {
    const col = physics.addStaticBox(
      spec.x,
      spec.y + totalH * 0.5 + 0.2,
      spec.z,
      w * 0.5,
      totalH * 0.5 + 0.2,
      d * 0.5,
      spec.rotY,
      0.85
    );
    colliders.push(col);
    if (
      reality &&
      (spec.archetype === 'futuristic_arcology' ||
        spec.archetype === 'skyscraper_glass' ||
        spec.archetype === 'office_tower')
    ) {
      reality.registerGravitySurfaceCollider(col.handle);
    }
  }

  return { lod, colliders };
}

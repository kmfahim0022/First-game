import * as THREE from 'three';
import { TrafficSignalGroup } from './MetropolitanRoadBuilder';
import { TerrainSampler, RealityPlane } from '../core/types';
import { ROAD_Y } from './CityBlueprint';
import { createBeveledBox, mergeStaticGeometries } from '../modeling/GeometryBuilder';
import { createRng } from '../modeling/ProceduralTexture';

type VehicleType = 'sedan' | 'bus' | 'truck';

interface TrafficRoute {
  points: THREE.Vector3[];
  axisHints: Array<'ns' | 'ew' | 'elev'>;
}

interface TrafficAgent {
  type: VehicleType;
  typeIndex: number;
  routeIndex: number;
  segIndex: number;
  t: number;
  speed: number;
  maxSpeed: number;
  pos: THREE.Vector3;
  yaw: number;
  color: THREE.Color;
}

interface PedestrianAgent {
  x: number;
  z: number;
  dir: number; // +1 or -1
  axis: 'x' | 'z';
  minBound: number;
  maxBound: number;
  speed: number;
  phase: number;
  color: THREE.Color;
}

const _dummy = new THREE.Object3D();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _dir = new THREE.Vector3();

const SIGNAL_NODES: Array<[number, number]> = [
  [-18, 0],
  [-18, -265],
  [-150, -150],
  [195, 0],
  [195, -150],
  [-270, 0],
];

function buildVehicleTemplates(type: VehicleType): {
  bodyGeom: THREE.BufferGeometry;
  trimGeom: THREE.BufferGeometry;
} {
  const bodyParts: THREE.BufferGeometry[] = [];
  const trimParts: THREE.BufferGeometry[] = [];

  if (type === 'bus') {
    // City Transit Bus (2.5m x 2.8m x 8.6m)
    const hull = createBeveledBox(2.45, 2.1, 8.6, 0.12, 1);
    hull.translate(0, 1.48, 0);
    bodyParts.push(hull);

    const roofPod = createBeveledBox(1.8, 0.28, 5.4, 0.06, 1);
    roofPod.translate(0, 2.65, -0.4);
    trimParts.push(roofPod);

    const windowBand = new THREE.BoxGeometry(2.5, 0.85, 8.1);
    windowBand.translate(0, 1.85, 0);
    trimParts.push(windowBand);
  } else if (type === 'truck') {
    // Cargo Box Truck
    const cab = createBeveledBox(2.1, 1.65, 1.8, 0.1, 1);
    cab.translate(0, 1.25, 2.1);
    bodyParts.push(cab);

    const box = createBeveledBox(2.35, 2.15, 4.4, 0.06, 1);
    box.translate(0, 1.6, -1.15);
    bodyParts.push(box);

    const windshield = new THREE.BoxGeometry(1.9, 0.65, 1.85);
    windshield.translate(0, 1.55, 2.12);
    trimParts.push(windshield);
  } else {
    // Sleek Sedan / Coupe
    const chassis = createBeveledBox(1.86, 0.66, 4.35, 0.1, 1);
    chassis.translate(0, 0.64, 0);
    bodyParts.push(chassis);

    const cabin = createBeveledBox(1.56, 0.56, 2.1, 0.12, 1);
    cabin.translate(0, 1.2, -0.15);
    trimParts.push(cabin);
  }

  // Add 4 sculpted wheels to trimParts for all vehicles
  const wheelZ = type === 'bus' ? 2.6 : type === 'truck' ? 2.0 : 1.32;
  const wheelX = type === 'sedan' ? 0.88 : 1.1;
  for (const wx of [-wheelX, wheelX]) {
    for (const wz of [-wheelZ, wheelZ]) {
      const w = new THREE.CylinderGeometry(0.36, 0.36, 0.24, 12);
      w.rotateZ(Math.PI / 2);
      w.translate(wx, 0.36, wz);
      trimParts.push(w);
    }
  }

  const bodyGeom = mergeStaticGeometries(bodyParts);
  const trimGeom = mergeStaticGeometries(trimParts);
  bodyParts.forEach((g) => g.dispose());
  trimParts.forEach((g) => g.dispose());
  return { bodyGeom, trimGeom };
}

export class LivingCitySystem {
  private group = new THREE.Group();
  private signals: TrafficSignalGroup;
  private signalTimer = 0;
  private currentPhase: 'ns_green' | 'ns_amber' | 'ew_green' | 'ew_amber' = 'ns_green';

  private routes: TrafficRoute[] = [];
  private agents: TrafficAgent[] = [];
  private meshSets: Record<
    VehicleType,
    { bodyInst: THREE.InstancedMesh; trimInst: THREE.InstancedMesh; count: number }
  >;

  private pedestrians: PedestrianAgent[] = [];
  private pedBodyInst: THREE.InstancedMesh;
  private pedHeadInst: THREE.InstancedMesh;

  private monorailTrain: THREE.Group;
  private droneInst: THREE.InstancedMesh;
  private droneSpecs: Array<{ cx: number; cz: number; radius: number; y: number; speed: number; phase: number }> = [];
  private droneSpeedMultiplier = 1.0;

  private terrain: TerrainSampler;

  constructor(
    scene: THREE.Scene,
    terrain: TerrainSampler,
    signals: TrafficSignalGroup
  ) {
    this.group.name = 'LivingCityTrafficAndCrowds';
    this.terrain = terrain;
    this.signals = signals;
    scene.add(this.group);

    // 1. Define Multi-District Traffic Routes (right-hand lane offsets)
    const yG = ROAD_Y + 0.04;
    const yEl = 9.84;
    this.routes = [
      {
        points: [
          new THREE.Vector3(-15, yG, 55),
          new THREE.Vector3(-15, yG, -340),
          new THREE.Vector3(-21, yG, -340),
          new THREE.Vector3(-21, yG, 55),
        ],
        axisHints: ['ns', 'ew', 'ns', 'ew'],
      },
      {
        points: [
          new THREE.Vector3(-290, yG, -147),
          new THREE.Vector3(310, yG, -147),
          new THREE.Vector3(310, yG, -262),
          new THREE.Vector3(-290, yG, -262),
        ],
        axisHints: ['ew', 'ns', 'ew', 'ns'],
      },
      {
        points: [
          new THREE.Vector3(-268, yG, -3),
          new THREE.Vector3(-56, yG, -3),
          new THREE.Vector3(-56, yG, -147),
          new THREE.Vector3(-268, yG, -147),
        ],
        axisHints: ['ew', 'ns', 'ew', 'ns'],
      },
      {
        points: [
          new THREE.Vector3(192, yG, -260),
          new THREE.Vector3(192, yG, 280),
          new THREE.Vector3(312, yG, 280),
          new THREE.Vector3(312, yG, -260),
        ],
        axisHints: ['ns', 'ew', 'ns', 'ew'],
      },
      {
        points: [
          new THREE.Vector3(-340, yG, 313),
          new THREE.Vector3(310, yG, 313),
          new THREE.Vector3(310, yG, 388),
          new THREE.Vector3(-340, yG, 388),
        ],
        axisHints: ['ew', 'ns', 'ew', 'ns'],
      },
      {
        points: [
          new THREE.Vector3(-212, yEl, 212),
          new THREE.Vector3(-212, yEl, -212),
          new THREE.Vector3(212, yEl, -212),
          new THREE.Vector3(212, yEl, 212),
        ],
        axisHints: ['elev', 'elev', 'elev', 'elev'],
      },
    ];

    // 2. Create InstancedMesh Pools for Cyber Sedan (22), Transit Shuttle (6), Mag-Hauler (8)
    const sedanTpl = buildVehicleTemplates('sedan');
    const busTpl = buildVehicleTemplates('bus');
    const truckTpl = buildVehicleTemplates('truck');

    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.24, metalness: 0.72 });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      emissive: 0x06b6d4,
      emissiveIntensity: 0.22,
      roughness: 0.2,
      metalness: 0.65,
    });

    const makeSet = (tpl: { bodyGeom: THREE.BufferGeometry; trimGeom: THREE.BufferGeometry }, max: number) => {
      const bodyInst = new THREE.InstancedMesh(tpl.bodyGeom, bodyMat, max);
      const trimInst = new THREE.InstancedMesh(tpl.trimGeom, trimMat, max);
      bodyInst.castShadow = false;
      bodyInst.receiveShadow = true;
      bodyInst.frustumCulled = false;
      trimInst.frustumCulled = false;
      this.group.add(bodyInst);
      this.group.add(trimInst);
      return { bodyInst, trimInst, count: 0 };
    };

    this.meshSets = {
      sedan: makeSet(sedanTpl, 22),
      bus: makeSet(busTpl, 6),
      truck: makeSet(truckTpl, 8),
    };

    const rng = createRng(4041);
    const sedanColors = [0x0ea5e9, 0x1e293b, 0xe2e8f0, 0x7c3aed, 0xf59e0b, 0x10b981, 0x38bdf8];
    const busColors = [0x0284c7, 0x10b981, 0xf59e0b];
    const truckColors = [0x475569, 0xd97706, 0x334155];

    const addVehicle = (type: VehicleType, routeIdx: number, segIdx: number, t: number) => {
      const set = this.meshSets[type];
      const idx = set.count++;
      const colHex =
        type === 'bus'
          ? busColors[idx % busColors.length]
          : type === 'truck'
          ? truckColors[idx % truckColors.length]
          : sedanColors[idx % sedanColors.length];
      const color = new THREE.Color(colHex);
      set.bodyInst.setColorAt(idx, color);

      this.agents.push({
        type,
        typeIndex: idx,
        routeIndex: routeIdx,
        segIndex: segIdx,
        t,
        speed: 9.0,
        maxSpeed: type === 'bus' ? 10.5 : type === 'truck' ? 11.0 : routeIdx === 5 ? 21.0 : 14.5 + rng() * 3.5,
        pos: new THREE.Vector3(),
        yaw: 0,
        color,
      });
    };

    for (let i = 0; i < 22; i++) {
      const r = i % 6;
      addVehicle('sedan', r, i % 4, rng());
    }
    for (let i = 0; i < 6; i++) {
      addVehicle('bus', i % 3, (i * 2) % 4, (i * 0.27) % 1);
    }
    for (let i = 0; i < 8; i++) {
      addVehicle('truck', i < 5 ? 3 : 1, i % 4, (i * 0.31) % 1);
    }
    (['sedan', 'bus', 'truck'] as VehicleType[]).forEach((t) => {
      const s = this.meshSets[t];
      s.bodyInst.count = s.count;
      s.trimInst.count = s.count;
      if (s.bodyInst.instanceColor) s.bodyInst.instanceColor.needsUpdate = true;
    });

    // 3. Instanced City Pedestrian Crowds (60 walkers across sidewalks & BioDome Park)
    const pedCount = 60;
    const pedBodyGeom = new THREE.CapsuleGeometry(0.22, 0.92, 4, 8);
    pedBodyGeom.translate(0, 0.72, 0);
    const pedHeadGeom = new THREE.SphereGeometry(0.17, 8, 8);
    pedHeadGeom.translate(0, 1.48, 0);

    const pedBodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72 });
    const pedHeadMat = new THREE.MeshStandardMaterial({ color: 0xd9a082, roughness: 0.68 });
    this.pedBodyInst = new THREE.InstancedMesh(pedBodyGeom, pedBodyMat, pedCount);
    this.pedHeadInst = new THREE.InstancedMesh(pedHeadGeom, pedHeadMat, pedCount);
    this.pedBodyInst.frustumCulled = false;
    this.pedHeadInst.frustumCulled = false;
    this.group.add(this.pedBodyInst);
    this.group.add(this.pedHeadInst);

    const jacketPalette = [0x0284c7, 0x0f766e, 0xd97706, 0x6366f1, 0xbe123c, 0x334155, 0x10b981];
    const sidewalkZones: Array<{ axis: 'x' | 'z'; fixed: number; min: number; max: number }> = [
      { axis: 'z', fixed: -12.0, min: -280, max: 45 },
      { axis: 'z', fixed: -24.0, min: -280, max: 45 },
      { axis: 'x', fixed: -144.0, min: -280, max: 60 },
      { axis: 'x', fixed: -156.0, min: -280, max: 60 },
      { axis: 'x', fixed: -264.0, min: -200, max: 180 },
      { axis: 'z', fixed: 8.5, min: 4, max: 26 },
      { axis: 'x', fixed: 192.0, min: -30, max: 26 },
    ];

    for (let i = 0; i < pedCount; i++) {
      const zSpec = sidewalkZones[i % sidewalkZones.length];
      const posAlong = zSpec.min + rng() * (zSpec.max - zSpec.min);
      const col = new THREE.Color(jacketPalette[i % jacketPalette.length]);
      this.pedBodyInst.setColorAt(i, col);
      this.pedestrians.push({
        x: zSpec.axis === 'z' ? zSpec.fixed + (rng() - 0.5) * 0.8 : posAlong,
        z: zSpec.axis === 'x' ? zSpec.fixed + (rng() - 0.5) * 0.8 : posAlong,
        dir: rng() < 0.5 ? 1 : -1,
        axis: zSpec.axis,
        minBound: zSpec.min,
        maxBound: zSpec.max,
        speed: 1.45 + rng() * 0.7,
        phase: rng() * Math.PI * 2,
        color: col,
      });
    }
    if (this.pedBodyInst.instanceColor) this.pedBodyInst.instanceColor.needsUpdate = true;

    // 4. Automated Elevated Maglev Monorail Shuttle (gliding along z = -96, y = 19.3m)
    this.monorailTrain = new THREE.Group();
    const trainBodyMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.72, roughness: 0.22 });
    const trainGlowMat = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x06b6d4,
      emissiveIntensity: 1.5,
    });
    for (const carOff of [-9.5, 0, 9.5]) {
      const car = new THREE.Mesh(createBeveledBox(8.6, 1.9, 2.2, 0.14, 1), trainBodyMat);
      car.position.x = carOff;
      this.monorailTrain.add(car);
      const winBand = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.58, 2.28), trainGlowMat);
      winBand.position.set(carOff, 0.22, 0);
      this.monorailTrain.add(winBand);
    }
    this.monorailTrain.position.set(0, 19.35, -96);
    this.group.add(this.monorailTrain);

    // 5. Autonomous Sky-Drones Orbiting NEXORA CITY (18 instanced VTOL drones)
    const droneGeom = createBeveledBox(1.8, 0.36, 1.1, 0.08, 1);
    const droneMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      emissive: 0x22d3ee,
      emissiveIntensity: 1.45,
      metalness: 0.8,
      roughness: 0.2,
    });
    const droneCount = 18;
    this.droneInst = new THREE.InstancedMesh(droneGeom, droneMat, droneCount);
    this.droneInst.frustumCulled = false;
    for (let i = 0; i < droneCount; i++) {
      this.droneSpecs.push({
        cx: (rng() - 0.5) * 260,
        cz: (rng() - 0.5) * 260,
        radius: 36 + rng() * 95,
        y: 26 + rng() * 34,
        speed: (rng() < 0.5 ? 1 : -1) * (0.16 + rng() * 0.22),
        phase: rng() * Math.PI * 2,
      });
    }
    this.group.add(this.droneInst);
  }

  public setDroneSpeedBoost(multiplier: number): void {
    this.droneSpeedMultiplier = multiplier;
  }

  private updateSignals(dt: number): void {
    this.signalTimer += dt;
    const cycle = this.signalTimer % 26;
    const prev = this.currentPhase;
    if (cycle < 10.5) this.currentPhase = 'ns_green';
    else if (cycle < 13.0) this.currentPhase = 'ns_amber';
    else if (cycle < 23.5) this.currentPhase = 'ew_green';
    else this.currentPhase = 'ew_amber';

    if (this.currentPhase === prev) return;
    const s = this.signals;
    s.nsRed.emissiveIntensity = this.currentPhase === 'ew_green' || this.currentPhase === 'ew_amber' ? 1.8 : 0;
    s.nsAmber.emissiveIntensity = this.currentPhase === 'ns_amber' ? 1.8 : 0;
    s.nsGreen.emissiveIntensity = this.currentPhase === 'ns_green' ? 1.8 : 0;
    s.ewRed.emissiveIntensity = this.currentPhase === 'ns_green' || this.currentPhase === 'ns_amber' ? 1.8 : 0;
    s.ewAmber.emissiveIntensity = this.currentPhase === 'ew_amber' ? 1.8 : 0;
    s.ewGreen.emissiveIntensity = this.currentPhase === 'ew_green' ? 1.8 : 0;
  }

  public update(
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    vehiclePos: THREE.Vector3,
    realityPlane: RealityPlane,
    gravityNonStandard: boolean
  ): void {
    this.updateSignals(dt);

    // 1. Update Vehicles
    for (const a of this.agents) {
      const route = this.routes[a.routeIndex];
      const p0 = route.points[a.segIndex];
      const p1 = route.points[(a.segIndex + 1) % route.points.length];
      const axis = route.axisHints[a.segIndex];

      _a.copy(p0);
      _b.copy(p1);
      const segLen = _a.distanceTo(_b);
      _dir.subVectors(_b, _a).normalize();
      a.pos.lerpVectors(_a, _b, a.t);
      a.yaw = Math.atan2(_dir.x, _dir.z);

      let targetSpeed = a.maxSpeed;

      if (axis !== 'elev') {
        for (const [sx, sz] of SIGNAL_NODES) {
          const toSigX = sx - a.pos.x;
          const toSigZ = sz - a.pos.z;
          const forwardDot = toSigX * _dir.x + toSigZ * _dir.z;
          const latDist = Math.abs(toSigX * -_dir.z + toSigZ * _dir.x);
          if (forwardDot > 5 && forwardDot < 15 && latDist < 6.5) {
            const mustStop =
              (axis === 'ns' && this.currentPhase !== 'ns_green') ||
              (axis === 'ew' && this.currentPhase !== 'ew_green');
            if (mustStop) {
              targetSpeed = 0;
              break;
            }
          }
        }
      } else if (realityPlane === 'A') {
        if (a.pos.z < -200 && a.pos.x > 102 && a.pos.x < 126 && _dir.x > 0.5) {
          targetSpeed = 0;
        }
      }

      const dp = a.pos.distanceTo(playerPos);
      const dv = a.pos.distanceTo(vehiclePos);
      if (dp < 8.5 || dv < 9.5) {
        targetSpeed = 0;
      }

      a.speed = THREE.MathUtils.damp(a.speed, targetSpeed, targetSpeed === 0 ? 7.5 : 3.2, dt);
      a.t += (a.speed * dt) / Math.max(1, segLen);
      if (a.t >= 1) {
        a.t -= 1;
        a.segIndex = (a.segIndex + 1) % route.points.length;
      }

      _dummy.position.copy(a.pos);
      _dummy.rotation.set(0, a.yaw, 0);
      _dummy.scale.setScalar(1);
      _dummy.updateMatrix();

      const set = this.meshSets[a.type];
      set.bodyInst.setMatrixAt(a.typeIndex, _dummy.matrix);
      set.trimInst.setMatrixAt(a.typeIndex, _dummy.matrix);
    }

    (['sedan', 'bus', 'truck'] as VehicleType[]).forEach((t) => {
      const s = this.meshSets[t];
      s.bodyInst.instanceMatrix.needsUpdate = true;
      s.trimInst.instanceMatrix.needsUpdate = true;
    });

    // 2. Update Instanced Pedestrians
    for (let i = 0; i < this.pedestrians.length; i++) {
      const p = this.pedestrians[i];
      if (!gravityNonStandard) {
        if (p.axis === 'z') {
          p.z += p.dir * p.speed * dt;
          if (p.z > p.maxBound) { p.z = p.maxBound; p.dir = -1; }
          if (p.z < p.minBound) { p.z = p.minBound; p.dir = 1; }
        } else {
          p.x += p.dir * p.speed * dt;
          if (p.x > p.maxBound) { p.x = p.maxBound; p.dir = -1; }
          if (p.x < p.minBound) { p.x = p.minBound; p.dir = 1; }
        }
      }

      const py = this.terrain.getHeightAt(p.x, p.z);
      const bob = gravityNonStandard
        ? 0.4 + Math.sin(elapsed * 3.0 + p.phase) * 0.14
        : Math.abs(Math.sin(elapsed * 6.5 + p.phase)) * 0.06;

      _dummy.position.set(p.x, py + bob, p.z);
      const rotY = p.axis === 'z' ? (p.dir > 0 ? 0 : Math.PI) : p.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      _dummy.rotation.set(gravityNonStandard ? 0.2 : 0, rotY, 0);
      _dummy.scale.setScalar(1);
      _dummy.updateMatrix();
      this.pedBodyInst.setMatrixAt(i, _dummy.matrix);
      this.pedHeadInst.setMatrixAt(i, _dummy.matrix);
    }
    this.pedBodyInst.instanceMatrix.needsUpdate = true;
    this.pedHeadInst.instanceMatrix.needsUpdate = true;

    // 3. Update Automated Elevated Monorail Shuttle (smooth back-and-forth across NEXORA spine)
    this.monorailTrain.position.x = Math.sin(elapsed * 0.11) * 310;

    // 4. Update Autonomous Sky-Drones
    for (let i = 0; i < this.droneSpecs.length; i++) {
      const ds = this.droneSpecs[i];
      const ang = ds.phase + elapsed * ds.speed * this.droneSpeedMultiplier;
      const dx = ds.cx + Math.cos(ang) * ds.radius;
      const dz = ds.cz + Math.sin(ang) * ds.radius;
      const dy = ds.y + Math.sin(elapsed * 2.1 + ds.phase) * 1.4;
      _dummy.position.set(dx, dy, dz);
      _dummy.rotation.set(0, -ang + (ds.speed > 0 ? 0 : Math.PI), 0);
      _dummy.scale.setScalar(1);
      _dummy.updateMatrix();
      this.droneInst.setMatrixAt(i, _dummy.matrix);
    }
    this.droneInst.instanceMatrix.needsUpdate = true;
  }
}

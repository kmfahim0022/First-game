import * as THREE from 'three';
import { createDroneCompanionModel, DroneCompanionMeshResult } from '../modeling/DroneCompanionModel';
import { DroneScanInfo, DroneState, TerrainSampler } from '../core/types';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import { DISCOVERABLE_LOCATIONS } from '../world/CityBlueprint';
import { RealityEngine } from '../parallax/RealityEngine';
import { MissionSystem } from './MissionSystem';
import { NPCSystem } from './NPCSystem';

export interface DronePoiCandidate {
  id: string;
  name: string;
  category: 'landmark' | 'anomaly' | 'collectible' | 'npc' | 'mission';
  position: THREE.Vector3;
  hint: string;
  rewardCredits: number;
}

const _escortDesired = new THREE.Vector3();
const _desiredPos = new THREE.Vector3();
const _prevPos = new THREE.Vector3();
const _toTarget = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _gimbalWorld = new THREE.Vector3();
const _localDir = new THREE.Vector3();
const _scanMid = new THREE.Vector3();

const SCAN_DURATION = 2.0;
const AUTO_SCAN_RADIUS = 32;
const MANUAL_SCAN_RADIUS = 95;
const MAX_TETHER_RADIUS = 44;

export class DroneCompanionSystem {
  private readonly model: DroneCompanionMeshResult;
  private readonly terrain: TerrainSampler;
  private readonly physics: PhysicsWorld;

  public readonly position = new THREE.Vector3();
  private readonly velocity = new THREE.Vector3();
  private droneYaw = 0;

  private state: DroneState = 'escort';
  private activeTarget: DronePoiCandidate | null = null;
  private scanProgress = 0;
  private completeHoldTimer = 0;
  private autoScanCooldown = 2.5;
  private obstacleAvoidTimer = 0;
  private avoidLateral = new THREE.Vector3();

  private readonly scannedIds = new Set<string>();
  private readonly poiCooldowns = new Map<string, number>();

  private lastHudState: DroneScanInfo = {
    state: 'escort',
    targetName: null,
    targetCategory: null,
    targetDistance: null,
    scanHint: null,
    progress: 0,
    scannedCount: 0,
  };

  constructor(scene: THREE.Scene, terrain: TerrainSampler, physics: PhysicsWorld, initialPos: THREE.Vector3) {
    this.terrain = terrain;
    this.physics = physics;
    this.model = createDroneCompanionModel();
    this.position.set(initialPos.x + 1.8, initialPos.y + 2.4, initialPos.z - 1.2);
    this.model.root.position.copy(this.position);
    scene.add(this.model.root);
    scene.add(this.model.scanReticle);
  }

  public reset(playerPos: THREE.Vector3): void {
    this.position.set(playerPos.x + 1.8, playerPos.y + 2.4, playerPos.z - 1.2);
    this.velocity.set(0, 0, 0);
    this.state = 'escort';
    this.activeTarget = null;
    this.scanProgress = 0;
    this.completeHoldTimer = 0;
    this.autoScanCooldown = 2.0;
    this.scannedIds.clear();
    this.poiCooldowns.clear();
    this.model.scanCone.visible = false;
    this.model.scanLaserLine.visible = false;
    this.model.scanReticle.visible = false;
  }

  private collectCandidates(
    focusPos: THREE.Vector3,
    reality: RealityEngine,
    missionSystem: MissionSystem,
    npcSystem: NPCSystem
  ): DronePoiCandidate[] {
    const list: DronePoiCandidate[] = [];

    // 1. NEXORA CITY Discoverable Landmarks
    for (const loc of DISCOVERABLE_LOCATIONS) {
      list.push({
        id: `poi_${loc.id}`,
        name: loc.name,
        category: 'landmark',
        position: new THREE.Vector3(loc.x, loc.y + 1.5, loc.z),
        hint: 'Sector Landmark Beacon',
        rewardCredits: 35,
      });
    }

    // 2. PARALLAX Reality Anomalies
    for (const sf of reality.spatialFolds) {
      list.push({
        id: `poi_fold_${sf.id}`,
        name: sf.label,
        category: 'anomaly',
        position: sf.anchorPos.clone().add(new THREE.Vector3(0, 1.4, 0)),
        hint: 'Spatial Fold [1] + [R]',
        rewardCredits: 30,
      });
    }
    for (const dr of reality.dualObjects) {
      list.push({
        id: `poi_dual_${dr.id}`,
        name: dr.label,
        category: 'anomaly',
        position: dr.anchorPos.clone().add(new THREE.Vector3(0, 1.4, 0)),
        hint: `Reality ${dr.requiredPlane} [3] + [R]`,
        rewardCredits: 30,
      });
    }
    for (const cn of reality.compressionNodes) {
      list.push({
        id: `poi_comp_${cn.id}`,
        name: cn.label,
        category: 'anomaly',
        position: cn.anchorPos.clone().add(new THREE.Vector3(0, 1.2, 0)),
        hint: 'Compression [4] + [R]',
        rewardCredits: 30,
      });
    }
    for (const ca of reality.causalityNodes) {
      list.push({
        id: `poi_caus_${ca.id}`,
        name: ca.label,
        category: 'anomaly',
        position: ca.anchorPos.clone().add(new THREE.Vector3(0, 1.4, 0)),
        hint: 'Causality Rewind [5] + [R]',
        rewardCredits: 30,
      });
    }

    // 3. Collectible Relays
    for (const col of missionSystem.collectibles) {
      if (col.collected) continue;
      list.push({
        id: `poi_col_${col.id}`,
        name: col.name,
        category: 'collectible',
        position: col.position.clone().add(new THREE.Vector3(0, 0.8, 0)),
        hint: `Relay Cache (+${col.creditsValue} CR)`,
        rewardCredits: 25,
      });
    }

    // 4. Key NPC Personnel
    for (const npc of npcSystem.npcs) {
      list.push({
        id: `poi_npc_${npc.id}`,
        name: npc.name,
        category: 'npc',
        position: npc.position.clone().add(new THREE.Vector3(0, 1.45, 0)),
        hint: `${npc.role} — Press [E] to Speak`,
        rewardCredits: 20,
      });
    }

    // 5. Active Mission Objective
    const activeMission = missionSystem.getActiveMission();
    if (activeMission) {
      const obj = activeMission.objectives[activeMission.currentObjectiveIndex];
      if (obj) {
        list.push({
          id: `poi_mission_${obj.id}`,
          name: activeMission.title,
          category: 'mission',
          position: new THREE.Vector3(obj.targetPosition.x, obj.targetPosition.y + 1.5, obj.targetPosition.z),
          hint: obj.description,
          rewardCredits: 25,
        });
      }
    }

    // Pre-filter distant outliers quickly
    return list.filter((c) => c.position.distanceTo(focusPos) <= MANUAL_SCAN_RADIUS + 10);
  }

  public triggerManualScan(
    elapsed: number,
    focusPos: THREE.Vector3,
    reality: RealityEngine,
    missionSystem: MissionSystem,
    npcSystem: NPCSystem
  ): { started: boolean; message: string } {
    const candidates = this.collectCandidates(focusPos, reality, missionSystem, npcSystem);

    let best: DronePoiCandidate | null = null;
    let bestScore = Infinity;

    for (const c of candidates) {
      const dist = c.position.distanceTo(focusPos);
      if (dist > MANUAL_SCAN_RADIUS) continue;
      // Strongly prefer unscanned POIs first
      const unscannedBonus = this.scannedIds.has(c.id) ? 65 : 0;
      const score = dist + unscannedBonus;
      if (score < bestScore) {
        bestScore = score;
        best = c;
      }
    }

    if (!best) {
      return {
        started: false,
        message: 'AURA-7 Pulse Sweep: No points of interest within 95m range.',
      };
    }

    this.activeTarget = best;
    this.state = 'approaching';
    this.scanProgress = 0;
    this.completeHoldTimer = 0;
    this.poiCooldowns.set(best.id, elapsed + 14);
    return {
      started: true,
      message: `AURA-7 Locking Target: ${best.name} (${Math.round(best.position.distanceTo(focusPos))}m)`,
    };
  }

  public getHudInfo(focusPos: THREE.Vector3): DroneScanInfo {
    const dist = this.activeTarget ? Math.round(this.activeTarget.position.distanceTo(focusPos)) : null;
    this.lastHudState = {
      state: this.state,
      targetName: this.activeTarget ? this.activeTarget.name : null,
      targetCategory: this.activeTarget ? this.activeTarget.category : null,
      targetDistance: dist,
      scanHint: this.activeTarget ? this.activeTarget.hint : null,
      progress: this.scanProgress,
      scannedCount: this.scannedIds.size,
    };
    return this.lastHudState;
  }

  public update(
    dt: number,
    elapsed: number,
    focusPos: THREE.Vector3,
    playerYaw: number,
    inVehicle: boolean,
    isFirstPerson: boolean,
    reality: RealityEngine,
    missionSystem: MissionSystem,
    npcSystem: NPCSystem,
    excludeColliderHandle: number | undefined,
    onScanStart: (poi: DronePoiCandidate) => void,
    onScanComplete: (poi: DronePoiCandidate, isFirstTime: boolean) => void
  ): void {
    // 1. Auto-acquire nearby unscanned POI when idling in escort
    if (this.state === 'escort') {
      this.autoScanCooldown -= dt;
      if (this.autoScanCooldown <= 0) {
        this.autoScanCooldown = 1.1;
        const candidates = this.collectCandidates(focusPos, reality, missionSystem, npcSystem);
        let nearest: DronePoiCandidate | null = null;
        let nearestDist = AUTO_SCAN_RADIUS;

        for (const c of candidates) {
          if (this.scannedIds.has(c.id)) continue;
          const cd = this.poiCooldowns.get(c.id) ?? 0;
          if (elapsed < cd) continue;
          const d = c.position.distanceTo(focusPos);
          if (d < nearestDist) {
            nearestDist = d;
            nearest = c;
          }
        }

        if (nearest) {
          this.activeTarget = nearest;
          this.state = 'approaching';
          this.scanProgress = 0;
          this.poiCooldowns.set(nearest.id, elapsed + 22);
          onScanStart(nearest);
        }
      }
    }

    // 2. Abort active scan if player moves far out of tether range
    if (
      (this.state === 'approaching' || this.state === 'scanning') &&
      this.activeTarget &&
      this.activeTarget.position.distanceTo(focusPos) > MAX_TETHER_RADIUS + (this.state === 'approaching' ? 56 : 12)
    ) {
      this.state = 'escort';
      this.activeTarget = null;
      this.scanProgress = 0;
    }

    // 3. Compute desired flight position
    const sideAngle = playerYaw + (isFirstPerson ? 0.85 : 2.25);
    const escortDist = inVehicle ? 3.4 : isFirstPerson ? 2.25 : 2.05;
    const escortHeight = inVehicle ? 2.55 : isFirstPerson ? 1.45 : 2.05;

    _escortDesired.set(
      focusPos.x + Math.sin(sideAngle) * escortDist + Math.sin(elapsed * 1.65) * 0.28,
      focusPos.y + escortHeight + Math.sin(elapsed * 2.35) * 0.14,
      focusPos.z + Math.cos(sideAngle) * escortDist + Math.cos(elapsed * 1.35) * 0.24
    );

    if ((this.state === 'approaching' || this.state === 'scanning') && this.activeTarget) {
      // Hover in a clean 5.2m vantage offset overlooking the POI
      _toTarget.subVectors(this.position, this.activeTarget.position);
      _toTarget.y = 0;
      const horizLen = _toTarget.length();
      if (horizLen > 0.01) {
        _toTarget.divideScalar(horizLen);
      } else {
        _toTarget.set(Math.sin(playerYaw), 0, Math.cos(playerYaw));
      }

      const orbitOffset = this.state === 'scanning' ? Math.sin(elapsed * 1.2) * 0.45 : 0;
      _desiredPos.set(
        this.activeTarget.position.x + _toTarget.x * 5.2 - _toTarget.z * orbitOffset,
        this.activeTarget.position.y + 3.1 + Math.sin(elapsed * 2.1) * 0.12,
        this.activeTarget.position.z + _toTarget.z * 5.2 + _toTarget.x * orbitOffset
      );

      // Keep drone tethered reasonably near player during long-range scans
      const distFromPlayer = _desiredPos.distanceTo(focusPos);
      if (distFromPlayer > MAX_TETHER_RADIUS) {
        _desiredPos.sub(focusPos).normalize().multiplyScalar(MAX_TETHER_RADIUS).add(focusPos);
      }
    } else {
      _desiredPos.copy(_escortDesired);
    }

    // 4. Obstacle & Terrain Avoidance
    const groundY = Math.max(
      this.terrain.getHeightAt(this.position.x, this.position.z),
      this.terrain.getHeightAt(_desiredPos.x, _desiredPos.z)
    );
    if (_desiredPos.y < groundY + 1.35) {
      _desiredPos.y = groundY + 1.35;
    }

    // Check forward flight path using Rapier raycast for building/wall avoidance
    this.obstacleAvoidTimer -= dt;
    if (this.obstacleAvoidTimer <= 0) {
      this.obstacleAvoidTimer = 0.08;
      _rayDir.subVectors(_desiredPos, this.position);
      const rayDist = _rayDir.length();
      if (rayDist > 0.4) {
        _rayDir.divideScalar(rayDist);
        const hit = this.physics.castRay(this.position, _rayDir, Math.min(3.2, rayDist), excludeColliderHandle);
        if (hit && hit.distance < 2.8) {
          // Climb + slide laterally along obstacle normal
          this.avoidLateral.set(hit.normal.x * 2.2, 2.6, hit.normal.z * 2.2);
        } else {
          this.avoidLateral.multiplyScalar(0.5);
        }
      }
    }
    _desiredPos.add(this.avoidLateral);

    // 5. Spring-Damped Flight Integration + Teleport Guard if player fast-travels
    if (this.position.distanceTo(focusPos) > 120) {
      this.position.copy(_escortDesired);
      this.velocity.set(0, 0, 0);
    }

    _prevPos.copy(this.position);
    const flightLambda = inVehicle ? 6.5 : 4.6;
    this.position.x = THREE.MathUtils.damp(this.position.x, _desiredPos.x, flightLambda, dt);
    this.position.y = THREE.MathUtils.damp(this.position.y, _desiredPos.y, flightLambda, dt);
    this.position.z = THREE.MathUtils.damp(this.position.z, _desiredPos.z, flightLambda, dt);

    const invDt = dt > 0.0001 ? 1 / dt : 60;
    this.velocity.set(
      (this.position.x - _prevPos.x) * invDt,
      (this.position.y - _prevPos.y) * invDt,
      (this.position.z - _prevPos.z) * invDt
    );

    if (this.position.y < groundY + 1.05) {
      this.position.y = groundY + 1.05;
    }

    // 6. State Progression & POI Scan Logic
    if (this.state === 'approaching' && this.activeTarget) {
      const dToPoi = this.position.distanceTo(this.activeTarget.position);
      if (dToPoi <= 12.5) {
        this.state = 'scanning';
        this.scanProgress = 0;
      }
    } else if (this.state === 'scanning' && this.activeTarget) {
      this.scanProgress = Math.min(1, this.scanProgress + dt / SCAN_DURATION);
      if (this.scanProgress >= 1) {
        const isFirst = !this.scannedIds.has(this.activeTarget.id);
        this.scannedIds.add(this.activeTarget.id);
        this.state = 'complete';
        this.completeHoldTimer = 2.6;
        onScanComplete(this.activeTarget, isFirst);
      }
    } else if (this.state === 'complete') {
      this.completeHoldTimer -= dt;
      if (this.completeHoldTimer <= 0) {
        this.state = 'escort';
        this.activeTarget = null;
        this.scanProgress = 0;
      }
    }

    // 7. Orientation, Pitch/Roll Banking & Rotor Spin
    this.model.root.position.copy(this.position);

    let targetYaw = playerYaw;
    if (this.activeTarget && (this.state === 'approaching' || this.state === 'scanning')) {
      targetYaw = Math.atan2(
        this.activeTarget.position.x - this.position.x,
        this.activeTarget.position.z - this.position.z
      );
    } else if (this.velocity.lengthSq() > 1.2) {
      targetYaw = Math.atan2(this.velocity.x, this.velocity.z);
    }

    let yawDiff = targetYaw - this.droneYaw;
    while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
    while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
    this.droneYaw += yawDiff * (1 - Math.exp(-6.5 * dt));
    this.model.root.rotation.y = this.droneYaw;

    // Aerodynamic banking & forward pitch proportional to local velocity
    const cosY = Math.cos(this.droneYaw);
    const sinY = Math.sin(this.droneYaw);
    const forwardSpeed = this.velocity.z * cosY + this.velocity.x * sinY;
    const rightSpeed = this.velocity.x * cosY - this.velocity.z * sinY;

    const targetPitch = THREE.MathUtils.clamp(forwardSpeed * 0.032, -0.34, 0.34);
    const targetRoll = THREE.MathUtils.clamp(-rightSpeed * 0.032, -0.34, 0.34);
    this.model.bodyGroup.rotation.x = THREE.MathUtils.damp(this.model.bodyGroup.rotation.x, targetPitch, 7, dt);
    this.model.bodyGroup.rotation.z = THREE.MathUtils.damp(this.model.bodyGroup.rotation.z, targetRoll, 7, dt);

    // Counter-rotating quad-rotors
    const speedMag = Math.min(20, this.velocity.length());
    const rotorSpin = (26 + speedMag * 1.4) * dt;
    for (let i = 0; i < this.model.rotors.length; i++) {
      const dir = i === 0 || i === 3 ? 1 : -1;
      this.model.rotors[i].rotation.y += rotorSpin * dir;
    }

    // 8. Gimbal Tracking, Optic Color & Volumetric Laser Scan VFX
    const isScanning = this.state === 'scanning' && this.activeTarget !== null;
    const isComplete = this.state === 'complete' && this.activeTarget !== null;
    const showBeam = (isScanning || isComplete) && this.activeTarget !== null;

    const accentHex = isComplete ? 0x10b981 : isScanning ? 0xf59e0b : this.state === 'approaching' ? 0x38bdf8 : 0x06b6d4;
    this.model.trimMat.color.setHex(accentHex);
    this.model.trimMat.emissive.setHex(accentHex);
    this.model.opticMat.color.setHex(accentHex);
    this.model.opticMat.emissive.setHex(accentHex);
    this.model.droneLight.color.setHex(accentHex);
    this.model.droneLight.intensity = isScanning ? 1.45 : isComplete ? 1.8 : 0.75;

    if (this.activeTarget) {
      this.model.gimbalYaw.getWorldPosition(_gimbalWorld);
      _localDir.copy(this.activeTarget.position);
      this.model.root.worldToLocal(_localDir);

      // Aim gimbal smoothly at POI
      const desiredGimbalYaw = Math.atan2(_localDir.x, _localDir.z);
      const horiz = Math.max(0.05, Math.hypot(_localDir.x, _localDir.z));
      const desiredGimbalPitch = -Math.atan2(_localDir.y + 0.08, horiz);
      this.model.gimbalYaw.rotation.y = THREE.MathUtils.damp(this.model.gimbalYaw.rotation.y, desiredGimbalYaw, 10, dt);
      this.model.gimbalPitch.rotation.x = THREE.MathUtils.damp(
        this.model.gimbalPitch.rotation.x,
        THREE.MathUtils.clamp(desiredGimbalPitch, -1.25, 0.45),
        10,
        dt
      );
    } else {
      this.model.gimbalYaw.rotation.y = THREE.MathUtils.damp(this.model.gimbalYaw.rotation.y, 0, 6, dt);
      this.model.gimbalPitch.rotation.x = THREE.MathUtils.damp(
        this.model.gimbalPitch.rotation.x,
        0.18 + Math.sin(elapsed * 1.4) * 0.08,
        6,
        dt
      );
    }

    this.model.scanCone.visible = showBeam;
    this.model.scanLaserLine.visible = showBeam;
    this.model.scanReticle.visible = showBeam;

    if (showBeam && this.activeTarget) {
      // Sweeping focus offset during scan so the volumetric beam visibly scans the structure
      const sweepOffset = isScanning ? Math.sin(elapsed * 6.5) * 0.85 : 0;
      _scanMid.set(
        this.activeTarget.position.x + sweepOffset,
        this.activeTarget.position.y + (isScanning ? Math.cos(elapsed * 4.5) * 0.45 : 0),
        this.activeTarget.position.z + (isScanning ? Math.cos(elapsed * 5.2) * 0.65 : 0)
      );

      // Position cone & laser origin at underslung gimbal optic
      this.model.scanCone.position.set(0, -0.12, 0.09);
      this.model.scanLaserLine.position.set(0, -0.12, 0.09);

      this.model.scanCone.getWorldPosition(_gimbalWorld);
      const beamDist = Math.max(0.5, _gimbalWorld.distanceTo(_scanMid));
      this.model.scanCone.lookAt(_scanMid);
      this.model.scanLaserLine.lookAt(_scanMid);

      const coneWidth = isComplete ? 0.55 : 0.95 + Math.sin(elapsed * 9) * 0.12;
      this.model.scanCone.scale.set(coneWidth, coneWidth, beamDist);
      this.model.scanLaserLine.scale.set(1, 1, beamDist);

      this.model.scanConeMat.uniforms.uTime.value = elapsed;
      this.model.scanConeMat.uniforms.uColor.value.setHex(accentHex);
      this.model.scanConeMat.uniforms.uIntensity.value = isComplete ? 0.45 : 1.0;

      // Holographic target reticle hovering over scanned POI
      this.model.scanReticle.position.copy(this.activeTarget.position);
      this.model.scanReticle.rotation.y = elapsed * (isComplete ? 1.0 : 3.2);
      const pulseScale = isComplete ? 1.15 : 0.85 + Math.sin(elapsed * 8) * 0.1;
      this.model.scanReticle.scale.setScalar(pulseScale);
      const bandMesh = this.model.scanReticle.children[2];
      if (bandMesh) {
        bandMesh.position.y = isScanning ? Math.sin(this.scanProgress * Math.PI) * 1.6 : 0.4;
      }
      this.model.scanReticleMat.color.setHex(accentHex);
      this.model.scanReticleMat.opacity = isComplete ? 0.65 : 0.88;
    }
  }
}

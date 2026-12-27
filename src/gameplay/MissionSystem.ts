import * as THREE from 'three';
import { InventoryItem, Mission, TerrainSampler } from '../core/types';

export interface CollectibleBeacon {
  id: string;
  name: string;
  category: 'courier' | 'tool' | 'collectible';
  mesh: THREE.Group;
  position: THREE.Vector3;
  collected: boolean;
  creditsValue: number;
}

export class MissionSystem {
  public missions: Mission[] = [];
  public currentMissionIndex = 0;
  public credits = 250;
  public inventory: InventoryItem[] = [
    {
      id: 'field_scanner',
      name: 'Field Telemetry Scanner',
      description: 'Tracks valley relay signals and mission beacons.',
      quantity: 1,
      category: 'tool',
    },
  ];
  public collectibles: CollectibleBeacon[] = [];

  private waypointMarker: THREE.Group;
  private markerRingMat: THREE.MeshBasicMaterial;
  private terrain: TerrainSampler;

  constructor(scene: THREE.Scene, terrain: TerrainSampler) {
    this.terrain = terrain;

    // 3D Objective Beacon Pillar + Rotating Ring
    this.waypointMarker = new THREE.Group();
    this.markerRingMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.4, 1.85, 28), this.markerRingMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.14;
    this.waypointMarker.add(ring);

    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.9, 14, 14, 1, true), beamMat);
    beam.position.y = 7;
    this.waypointMarker.add(beam);
    scene.add(this.waypointMarker);

    this.initMissions();
    this.spawnCollectibles(scene);
  }

  private initMissions(): void {
    const h = (x: number, z: number) => this.terrain.getHeightAt(x, z);
    this.missions = [
      {
        id: 'canal_fracture',
        title: '01 · Canal Reality Fracture',
        summary: 'Use Reality Duplication [3] to restore the broken Canal Bridge and reach East Sector.',
        rewardCredits: 450,
        currentObjectiveIndex: 0,
        completed: false,
        objectives: [
          {
            id: 'talk_mara',
            description: 'Speak with Director Mara Vance at Civic Hub (E)',
            targetPosition: { x: -28.5, y: h(-28.5, 10.2), z: 10.2 },
            radius: 3.4,
            type: 'talk',
            completed: false,
          },
          {
            id: 'shift_bridge_b',
            description: 'Approach Canal Bridge, select Reality Duplication [3] & press [R] for Reality B',
            targetPosition: { x: 24, y: 2.1, z: 0 },
            radius: 14.0,
            type: 'parallax',
            completed: false,
          },
          {
            id: 'deliver_outpost',
            description: 'Cross the restored Canal Bridge and meet Engineer Eli at Harbor Outpost (E)',
            targetPosition: { x: 80.5, y: h(80.5, 12.0), z: 12.0 },
            radius: 4.5,
            type: 'deliver',
            completed: false,
          },
        ],
      },
      {
        id: 'impossible_building',
        title: '02 · The Impossible Building (30F)',
        summary: 'Ascend all 30 floors of Apex Spire using Causality, Reality B, Gravity Wall-Walking & Spatial Folding.',
        rewardCredits: 800,
        currentObjectiveIndex: 0,
        completed: false,
        objectives: [
          {
            id: 'rewind_lift',
            description: 'At Apex Spire (-2, -34): Rewind Broken Cargo Lift with Causality [5] + [R]',
            targetPosition: { x: -6.2, y: 2.3, z: -28.8 },
            radius: 10.0,
            type: 'parallax',
            completed: false,
          },
          {
            id: 'reach_floor_20',
            description: 'Ride lift to 12F, shift to Reality B [3]+[R] for stairs & climb to 20F',
            targetPosition: { x: -2, y: 30.4, z: -30.0 },
            radius: 4.5,
            type: 'reach',
            completed: false,
          },
          {
            id: 'reach_floor_30',
            description: 'Use Gravity [2] on the 20F Amber Wall & Spatial Fold [1] at 28F to reach Floor 30!',
            targetPosition: { x: -11.2, y: 44.6, z: -30.8 },
            radius: 4.8,
            type: 'reach',
            completed: false,
          },
        ],
      },
      {
        id: 'metro_convergence',
        title: '03 · Spatial Convergence',
        summary: 'Fold the Plaza Street Viaduct and stabilize the Underground Metro Fault on West Avenue.',
        rewardCredits: 950,
        currentObjectiveIndex: 0,
        completed: false,
        objectives: [
          {
            id: 'fold_plaza',
            description: 'Fold Plaza Street Viaduct near Garage using Spatial Folding [1] + [R]',
            targetPosition: { x: -11, y: 2.2, z: -14 },
            radius: 10.0,
            type: 'parallax',
            completed: false,
          },
          {
            id: 'expand_comp',
            description: 'Decompress Plaza Monolith (-22, -18) using Compression [4] + [R]',
            targetPosition: { x: -22, y: 2.2, z: -18 },
            radius: 10.0,
            type: 'parallax',
            completed: false,
          },
          {
            id: 'reach_metro_deck',
            description: 'Rewind Metro Arch [5] or Shift Reality B [3] to reach Metro Roof Deck (-56, 24)',
            targetPosition: { x: -56, y: 6.3, z: 24 },
            radius: 4.2,
            type: 'reach',
            completed: false,
          },
        ],
      },
    ];
  }

  private spawnCollectibles(scene: THREE.Scene): void {
    const spots: Array<{ id: string; name: string; x: number; yOverride?: number; z: number; credits: number; cat: 'courier' | 'collectible' }> = [
      { id: 'relay_crate', name: 'Parallax Calibration Core', x: -27, z: -10.5, credits: 75, cat: 'courier' },
      { id: 'core_1', name: 'Canal Anomaly Shard', x: 34, yOverride: 2.9, z: 0, credits: 150, cat: 'collectible' },
      { id: 'core_2', name: 'Apex 30F Singularity Core', x: -11.2, yOverride: 45.4, z: -30.8, credits: 300, cat: 'collectible' },
      { id: 'core_3', name: 'North Ridge Quantum Cell', x: -4, z: -84, credits: 150, cat: 'collectible' },
      { id: 'core_4', name: 'Metro Fault Prism', x: -56, yOverride: 7.1, z: 24, credits: 180, cat: 'collectible' },
    ];

    const coreMat = new THREE.MeshStandardMaterial({
      color: 0x06b6d4,
      emissive: 0x0891b2,
      emissiveIntensity: 0.9,
      metalness: 0.65,
      roughness: 0.2,
    });

    for (const s of spots) {
      const y = s.yOverride ?? this.terrain.getHeightAt(s.x, s.z) + 0.75;
      const g = new THREE.Group();
      g.position.set(s.x, y, s.z);

      const oct = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), coreMat);
      oct.castShadow = true;
      g.add(oct);

      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.58, 0.045, 8, 20),
        new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.8, roughness: 0.25 })
      );
      ring.rotation.x = Math.PI / 2;
      g.add(ring);

      scene.add(g);
      this.collectibles.push({
        id: s.id,
        name: s.name,
        category: s.cat,
        mesh: g,
        position: new THREE.Vector3(s.x, y, s.z),
        collected: false,
        creditsValue: s.credits,
      });
    }
  }

  public getActiveMission(): Mission | null {
    if (this.currentMissionIndex >= this.missions.length) return null;
    return this.missions[this.currentMissionIndex];
  }

  public addInventoryItem(item: InventoryItem): void {
    const existing = this.inventory.find((i) => i.id === item.id);
    if (existing) {
      existing.quantity += item.quantity;
    } else {
      this.inventory.push({ ...item });
    }
  }

  public completeCurrentObjective(onAdvance?: (msg: string, isMissionComplete: boolean) => void): void {
    const m = this.getActiveMission();
    if (!m) return;
    const obj = m.objectives[m.currentObjectiveIndex];
    if (!obj || obj.completed) return;

    obj.completed = true;
    m.currentObjectiveIndex++;

    if (m.currentObjectiveIndex >= m.objectives.length) {
      m.completed = true;
      this.credits += m.rewardCredits;
      this.currentMissionIndex++;
      onAdvance?.(`Mission Complete: ${m.title} (+${m.rewardCredits} CR)`, true);
    } else {
      onAdvance?.(`Objective Complete: ${obj.description}`, false);
    }
  }

  public notifyNpcTalked(npcId: string, onAdvance?: (msg: string, isMissionComplete: boolean) => void): void {
    const m = this.getActiveMission();
    if (!m) return;
    const obj = m.objectives[m.currentObjectiveIndex];
    if (!obj) return;
    if ((obj.id === 'talk_mara' && npcId === 'mara') || (obj.id === 'deliver_outpost' && npcId === 'eli')) {
      this.completeCurrentObjective(onAdvance);
    }
  }

  public notifyParallaxAction(
    actionId: string,
    onAdvance?: (msg: string, isMissionComplete: boolean) => void
  ): void {
    const m = this.getActiveMission();
    if (!m) return;
    const obj = m.objectives[m.currentObjectiveIndex];
    if (!obj || obj.type !== 'parallax') return;
    if (
      (obj.id === 'shift_bridge_b' && actionId === 'reality_B') ||
      (obj.id === 'rewind_lift' && actionId === 'causality_spire_lift') ||
      (obj.id === 'fold_plaza' && actionId === 'fold_street_viaduct') ||
      (obj.id === 'expand_comp' && actionId === 'comp_plaza_stair')
    ) {
      this.completeCurrentObjective(onAdvance);
    }
  }

  public update(
    elapsed: number,
    playerPos: THREE.Vector3,
    onCollect?: (item: CollectibleBeacon) => void,
    onObjectiveAdvance?: (msg: string, isMissionComplete: boolean) => void
  ): void {
    // Animate collectibles & check pickup
    for (const c of this.collectibles) {
      if (c.collected) continue;
      c.mesh.rotation.y = elapsed * 1.8;
      c.mesh.position.y = c.position.y + Math.sin(elapsed * 2.6) * 0.14;

      if (c.position.distanceTo(playerPos) < 2.2) {
        c.collected = true;
        c.mesh.visible = false;
        this.credits += c.creditsValue;
        this.addInventoryItem({
          id: c.id,
          name: c.name,
          description: 'Recovered field hardware.',
          quantity: 1,
          category: c.category,
        });
        onCollect?.(c);

        const m = this.getActiveMission();
        const obj = m?.objectives[m.currentObjectiveIndex];
        if (obj && obj.id === 'pickup_relay' && c.id === 'relay_crate') {
          this.completeCurrentObjective(onObjectiveAdvance);
        }
      }
    }

    // Update active mission marker & proximity reach objectives
    const active = this.getActiveMission();
    if (active && active.currentObjectiveIndex < active.objectives.length) {
      const obj = active.objectives[active.currentObjectiveIndex];
      this.waypointMarker.visible = true;
      this.waypointMarker.position.set(obj.targetPosition.x, obj.targetPosition.y, obj.targetPosition.z);
      this.waypointMarker.rotation.y = elapsed * 0.9;

      if (obj.type === 'reach' || obj.type === 'drive') {
        const d = Math.hypot(
          playerPos.x - obj.targetPosition.x,
          playerPos.z - obj.targetPosition.z
        );
        if (d <= obj.radius) {
          this.completeCurrentObjective(onObjectiveAdvance);
        }
      }
    } else {
      this.waypointMarker.visible = false;
    }
  }

  public loadState(
    missionIdx: number,
    objIdx: number,
    credits: number,
    inventory: InventoryItem[]
  ): void {
    this.credits = credits;
    this.inventory = inventory.length > 0 ? inventory : this.inventory;
    this.currentMissionIndex = THREE.MathUtils.clamp(missionIdx, 0, this.missions.length);
    for (let i = 0; i < this.missions.length; i++) {
      const m = this.missions[i];
      if (i < this.currentMissionIndex) {
        m.completed = true;
        m.currentObjectiveIndex = m.objectives.length;
        m.objectives.forEach((o) => (o.completed = true));
      } else if (i === this.currentMissionIndex) {
        m.completed = false;
        m.currentObjectiveIndex = THREE.MathUtils.clamp(objIdx, 0, m.objectives.length - 1);
        m.objectives.forEach((o, idx) => (o.completed = idx < m.currentObjectiveIndex));
      } else {
        m.completed = false;
        m.currentObjectiveIndex = 0;
        m.objectives.forEach((o) => (o.completed = false));
      }
    }
  }
}

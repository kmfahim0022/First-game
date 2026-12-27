import * as THREE from 'three';
import { createDetailedHuman, DetailedHumanResult } from '../modeling/CharacterModeler';
import { CharacterRig } from '../characters/CharacterRig';
import { CharacterAnimation } from '../characters/CharacterAnimation';
import { TerrainSampler } from '../core/types';

export interface NPCActor {
  id: string;
  name: string;
  role: string;
  human: DetailedHumanResult;
  rig: CharacterRig;
  anim: CharacterAnimation;
  position: THREE.Vector3;
  yaw: number;
  waypoints: THREE.Vector3[];
  currentWaypoint: number;
  pauseTimer: number;
  isStationary: boolean;
  dialogueLines: string[];
}

const _toTarget = new THREE.Vector3();

export class NPCSystem {
  public readonly npcs: NPCActor[] = [];

  constructor(scene: THREE.Scene, terrain: TerrainSampler) {
    const specs: Array<{
      id: string;
      name: string;
      role: string;
      x: number;
      z: number;
      yaw: number;
      stationary: boolean;
      waypoints?: Array<[number, number]>;
      skin: number;
      jacket: number;
      pants: number;
      hair: number;
      lines: string[];
    }> = [
      {
        id: 'mara',
        name: 'Director Mara Vance',
        role: 'Parallax Anomaly Division',
        x: -28.5,
        z: 10.2,
        yaw: -Math.PI * 0.75,
        stationary: true,
        skin: 0xd9a082,
        jacket: 0x0f766e,
        pants: 0x1e293b,
        hair: 0x2d1b14,
        lines: [
          'The city physics grid just fractured. Take the Parallax Device — press [1-5] to pick a rule and [R] or Right-Click to shift reality across Nexora City.',
          'First, inspect the fractured Canal Bridge east of Main Street. Switch to Reality Duplication [3] and press [R] to phase in the intact Reality B span!',
          'You can also press [1] near Cyan Fold Seams to bend roads together, or [4] on Emerald Compression Blocks to scale them up.',
        ],
      },
      {
        id: 'eli',
        name: 'Engineer Eli Reyes',
        role: 'Canal & Bridge Anomaly Lead',
        x: 80.5,
        z: 12.0,
        yaw: -Math.PI * 0.5,
        stationary: true,
        skin: 0x8d5b42,
        jacket: 0xc2410c,
        pants: 0x334155,
        hair: 0x111827,
        lines: [
          'Clean reality shift across the canal! Without Reality B bridging that gap, nobody gets through.',
          'Now look north across Central Plaza: The Impossible Building just locked out Floor 30. Its atrium lift is broken, stairs are missing in Reality A, and the upper shaft requires wall-walking.',
          'Use Causality [5] on the lift, Reality B [3] for the stairs, Gravity [2] on the magnetic spire wall, and Spatial Fold [1] at the top!',
        ],
      },
      {
        id: 'soren',
        name: 'Soren Lind',
        role: 'Vehicle & Metro Specialist',
        x: -3.5,
        z: -9.8,
        yaw: 0,
        stationary: true,
        skin: 0xe2b49a,
        jacket: 0xb45309,
        pants: 0x1f2937,
        hair: 0x5c4033,
        lines: [
          'Press [F] or [E] to drive the coupe, and [V] anytime to switch between Third-Person, First-Person Parallax Device view, and Cockpit view.',
          'Press [T] anytime to trigger heavy rainstorms with lightning flashes and reflective road puddles across the city.',
        ],
      },
      {
        id: 'walker1',
        name: 'Nadia Chen',
        role: 'City Resident',
        x: -12.5,
        z: -24,
        yaw: 0,
        stationary: false,
        waypoints: [[-12.5, -20], [-12.5, 22], [-23.5, 22], [-23.5, -20]],
        skin: 0xdeb092,
        jacket: 0x4338ca,
        pants: 0x1e293b,
        hair: 0x171717,
        lines: [
          'Watch out when you change gravity with [2]! Every time the vector shifts, objects and pedestrians feel the pull.',
        ],
      },
      {
        id: 'walker2',
        name: 'Tomas Vega',
        role: 'Metro Surveyor',
        x: -44,
        z: 6.5,
        yaw: Math.PI / 2,
        stationary: false,
        waypoints: [[-50, 6.5], [-10, 6.5], [-10, -6.5], [-50, -6.5]],
        skin: 0xc28a6b,
        jacket: 0x3f6212,
        pants: 0x27272a,
        hair: 0x2b1d16,
        lines: [
          'The Underground Metro Fault on West Avenue is half-submerged in Reality A — try shifting to Reality B or rewinding its fallen arch with Causality [5].',
        ],
      },
    ];

    for (const s of specs) {
      const human = createDetailedHuman({
        skinColor: s.skin,
        jacketColor: s.jacket,
        pantsColor: s.pants,
        hairColor: s.hair,
        hasJacket: true,
      });
      const gy = terrain.getHeightAt(s.x, s.z);
      const pos = new THREE.Vector3(s.x, gy, s.z);
      human.root.position.copy(pos);
      human.root.rotation.y = s.yaw;
      scene.add(human.root);

      const rig = new CharacterRig(human);
      const anim = new CharacterAnimation(human);
      const waypoints = (s.waypoints ?? []).map(
        ([wx, wz]) => new THREE.Vector3(wx, terrain.getHeightAt(wx, wz), wz)
      );

      this.npcs.push({
        id: s.id,
        name: s.name,
        role: s.role,
        human,
        rig,
        anim,
        position: pos,
        yaw: s.yaw,
        waypoints,
        currentWaypoint: 0,
        pauseTimer: 0,
        isStationary: s.stationary,
        dialogueLines: s.lines,
      });
    }
  }

  public getNearestNPC(pos: THREE.Vector3, maxDist = 3.2): NPCActor | null {
    let best: NPCActor | null = null;
    let bestDist = maxDist;
    for (const npc of this.npcs) {
      const d = npc.position.distanceTo(pos);
      if (d < bestDist) {
        bestDist = d;
        best = npc;
      }
    }
    return best;
  }

  public update(
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    vehiclePos: THREE.Vector3,
    terrain: TerrainSampler,
    activeDialogueNpcName: string | null,
    gravityNonStandard = false
  ): void {
    for (const npc of this.npcs) {
      const distToPlayer = npc.position.distanceTo(playerPos);
      const isTalking = activeDialogueNpcName === npc.name;

      let speed = 0;

      if (npc.isStationary || isTalking || distToPlayer < 2.8) {
        if (distToPlayer < 7.0) {
          const targetYaw = Math.atan2(playerPos.x - npc.position.x, playerPos.z - npc.position.z);
          let diff = targetYaw - npc.yaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          npc.yaw += diff * (1 - Math.exp(-5 * dt));
        }
      } else if (npc.waypoints.length > 0 && !gravityNonStandard) {
        if (npc.pauseTimer > 0) {
          npc.pauseTimer -= dt;
        } else {
          const target = npc.waypoints[npc.currentWaypoint];
          _toTarget.subVectors(target, npc.position);
          _toTarget.y = 0;
          const dist = _toTarget.length();

          if (dist < 0.8) {
            npc.currentWaypoint = (npc.currentWaypoint + 1) % npc.waypoints.length;
            npc.pauseTimer = 1.5 + Math.random() * 2.0;
          } else {
            _toTarget.divideScalar(dist);

            const dVeh = npc.position.distanceTo(vehiclePos);
            if (dVeh < 4.0) {
              const away = npc.position.clone().sub(vehiclePos).setY(0).normalize();
              _toTarget.addScaledVector(away, 1.4).normalize();
            }

            speed = 2.15;
            npc.position.x += _toTarget.x * speed * dt;
            npc.position.z += _toTarget.z * speed * dt;
            npc.position.y = terrain.getHeightAt(npc.position.x, npc.position.z);

            const targetYaw = Math.atan2(_toTarget.x, _toTarget.z);
            let diff = targetYaw - npc.yaw;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            npc.yaw += diff * (1 - Math.exp(-7 * dt));
          }
        }
      }

      const hoverOffset = gravityNonStandard ? 0.35 + Math.sin(elapsed * 3.2 + npc.position.x) * 0.14 : 0;
      npc.human.root.position.set(npc.position.x, npc.position.y + hoverOffset, npc.position.z);
      npc.human.root.rotation.set(gravityNonStandard ? 0.18 : 0, npc.yaw, 0);
      npc.anim.setLocomotionState(speed, !gravityNonStandard, false, false, false);
      npc.anim.update(dt);
      npc.rig.updateProceduralDetails(dt, elapsed, false);
    }
  }
}

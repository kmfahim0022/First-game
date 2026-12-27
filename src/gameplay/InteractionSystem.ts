import * as THREE from 'three';
import { InteractPrompt } from '../core/types';
import { NPCActor, NPCSystem } from './NPCSystem';
import { VehicleSystem } from '../vehicles/VehicleSystem';
import { CharacterController } from '../characters/CharacterController';

export interface InteractionActionResult {
  type: 'enter_vehicle' | 'exit_vehicle' | 'talk_npc' | 'sit_bench' | 'none';
  npc?: NPCActor;
}

const _vehPos = new THREE.Vector3();

export class InteractionSystem {
  public currentPrompt: InteractPrompt | null = null;
  private nearestNpc: NPCActor | null = null;
  private nearestBench: { pos: THREE.Vector3; rotY: number } | null = null;
  private nearVehicle = false;

  public evaluate(
    player: CharacterController,
    vehicle: VehicleSystem,
    npcSystem: NPCSystem,
    benches: Array<{ pos: THREE.Vector3; rotY: number }>,
    inVehicle: boolean
  ): InteractPrompt | null {
    if (inVehicle) {
      this.currentPrompt = {
        label: 'Exit Vehicle',
        actionHint: 'F / E',
        distance: 0,
      };
      this.nearVehicle = true;
      this.nearestNpc = null;
      this.nearestBench = null;
      return this.currentPrompt;
    }

    if (player.isSitting) {
      this.currentPrompt = {
        label: 'Stand Up',
        actionHint: 'E / Move',
        distance: 0,
      };
      return this.currentPrompt;
    }

    vehicle.getPosition(_vehPos);
    const vehDist = player.position.distanceTo(_vehPos);
    this.nearVehicle = vehDist < 3.4;

    this.nearestNpc = npcSystem.getNearestNPC(player.position, 3.0);

    this.nearestBench = null;
    let bestBenchDist = 2.4;
    for (const b of benches) {
      const bd = player.position.distanceTo(b.pos);
      if (bd < bestBenchDist) {
        bestBenchDist = bd;
        this.nearestBench = b;
      }
    }

    if (this.nearestNpc && (!this.nearVehicle || this.nearestNpc.position.distanceTo(player.position) < vehDist)) {
      this.currentPrompt = {
        label: `Talk to ${this.nearestNpc.name}`,
        actionHint: 'E',
        distance: this.nearestNpc.position.distanceTo(player.position),
      };
    } else if (this.nearVehicle) {
      this.currentPrompt = {
        label: 'Enter Coupe',
        actionHint: 'F / E',
        distance: vehDist,
      };
    } else if (this.nearestBench) {
      this.currentPrompt = {
        label: 'Sit on Bench',
        actionHint: 'E',
        distance: bestBenchDist,
      };
    } else {
      this.currentPrompt = null;
    }

    return this.currentPrompt;
  }

  public executePrimary(inVehicle: boolean, player: CharacterController): InteractionActionResult {
    if (inVehicle) {
      return { type: 'exit_vehicle' };
    }
    if (player.isSitting) {
      player.standUp();
      return { type: 'none' };
    }
    if (this.nearestNpc && (!this.nearVehicle || this.nearestNpc.position.distanceTo(player.position) < 2.6)) {
      player.anim.triggerOneShot('interact', 0.55);
      return { type: 'talk_npc', npc: this.nearestNpc };
    }
    if (this.nearVehicle) {
      return { type: 'enter_vehicle' };
    }
    if (this.nearestBench) {
      player.sitAt(this.nearestBench.pos, this.nearestBench.rotY);
      return { type: 'sit_bench' };
    }
    return { type: 'none' };
  }
}

import * as THREE from 'three';
import { DetailedHumanResult } from '../modeling/CharacterModeler';

export type CharacterAnimState =
  | 'idle'
  | 'walk'
  | 'run'
  | 'sprint'
  | 'jump'
  | 'land'
  | 'turn'
  | 'sit'
  | 'getup'
  | 'enter_vehicle'
  | 'exit_vehicle'
  | 'interact';

const _q = new THREE.Quaternion();
const _e = new THREE.Euler();

function makeQuatTrack(boneName: string, times: number[], eulers: Array<[number, number, number]>): THREE.QuaternionKeyframeTrack {
  const values: number[] = [];
  for (const [rx, ry, rz] of eulers) {
    _e.set(rx, ry, rz, 'XYZ');
    _q.setFromEuler(_e);
    values.push(_q.x, _q.y, _q.z, _q.w);
  }
  return new THREE.QuaternionKeyframeTrack(`${boneName}.quaternion`, times, values);
}

function makePosTrack(boneName: string, times: number[], positions: Array<[number, number, number]>): THREE.VectorKeyframeTrack {
  const values: number[] = [];
  for (const [x, y, z] of positions) {
    values.push(x, y, z);
  }
  return new THREE.VectorKeyframeTrack(`${boneName}.position`, times, values);
}

function buildClips(): Record<CharacterAnimState, THREE.AnimationClip> {
  // 1. IDLE
  const idleClip = new THREE.AnimationClip('idle', 2.4, [
    makePosTrack('Hips', [0, 1.2, 2.4], [[0, 0.94, 0], [0, 0.932, 0], [0, 0.94, 0]]),
    makeQuatTrack('Spine', [0, 1.2, 2.4], [[0.02, 0, 0], [0.05, 0, 0], [0.02, 0, 0]]),
    makeQuatTrack('LeftArm', [0, 1.2, 2.4], [[0.05, 0, 0.14], [0.08, 0, 0.16], [0.05, 0, 0.14]]),
    makeQuatTrack('RightArm', [0, 1.2, 2.4], [[0.05, 0, -0.14], [0.08, 0, -0.16], [0.05, 0, -0.14]]),
    makeQuatTrack('LeftForeArm', [0, 2.4], [[-0.22, 0, 0], [-0.22, 0, 0]]),
    makeQuatTrack('RightForeArm', [0, 2.4], [[-0.22, 0, 0], [-0.22, 0, 0]]),
    makeQuatTrack('LeftUpLeg', [0, 2.4], [[0, 0, 0.02], [0, 0, 0.02]]),
    makeQuatTrack('RightUpLeg', [0, 2.4], [[0, 0, -0.02], [0, 0, -0.02]]),
    makeQuatTrack('LeftLeg', [0, 2.4], [[0.04, 0, 0], [0.04, 0, 0]]),
    makeQuatTrack('RightLeg', [0, 2.4], [[0.04, 0, 0], [0.04, 0, 0]]),
  ]);

  // 2. WALK
  const walkTimes = [0, 0.25, 0.5, 0.75, 1.0];
  const walkClip = new THREE.AnimationClip('walk', 1.0, [
    makePosTrack('Hips', walkTimes, [[0, 0.93, 0], [0, 0.96, 0], [0, 0.93, 0], [0, 0.96, 0], [0, 0.93, 0]]),
    makeQuatTrack('Hips', walkTimes, [[0.03, -0.06, 0], [0.02, 0, 0.03], [0.03, 0.06, 0], [0.02, 0, -0.03], [0.03, -0.06, 0]]),
    makeQuatTrack('Spine', walkTimes, [[0.04, 0.06, 0], [0.04, 0, 0], [0.04, -0.06, 0], [0.04, 0, 0], [0.04, 0.06, 0]]),
    makeQuatTrack('LeftUpLeg', walkTimes, [[-0.48, 0, 0], [0.05, 0, 0], [0.42, 0, 0], [-0.15, 0, 0], [-0.48, 0, 0]]),
    makeQuatTrack('LeftLeg', walkTimes, [[0.14, 0, 0], [0.06, 0, 0], [0.22, 0, 0], [0.68, 0, 0], [0.14, 0, 0]]),
    makeQuatTrack('RightUpLeg', walkTimes, [[0.42, 0, 0], [-0.15, 0, 0], [-0.48, 0, 0], [0.05, 0, 0], [0.42, 0, 0]]),
    makeQuatTrack('RightLeg', walkTimes, [[0.22, 0, 0], [0.68, 0, 0], [0.14, 0, 0], [0.06, 0, 0], [0.22, 0, 0]]),
    makeQuatTrack('LeftArm', walkTimes, [[0.35, 0, 0.12], [0.0, 0, 0.12], [-0.38, 0, 0.12], [0.0, 0, 0.12], [0.35, 0, 0.12]]),
    makeQuatTrack('RightArm', walkTimes, [[-0.38, 0, -0.12], [0.0, 0, -0.12], [0.35, 0, -0.12], [0.0, 0, -0.12], [-0.38, 0, -0.12]]),
    makeQuatTrack('LeftForeArm', walkTimes, [[-0.32, 0, 0], [-0.28, 0, 0], [-0.55, 0, 0], [-0.3, 0, 0], [-0.32, 0, 0]]),
    makeQuatTrack('RightForeArm', walkTimes, [[-0.55, 0, 0], [-0.3, 0, 0], [-0.32, 0, 0], [-0.28, 0, 0], [-0.55, 0, 0]]),
  ]);

  // 3. RUN & SPRINT
  const runTimes = [0, 0.175, 0.35, 0.525, 0.7];
  const runClip = new THREE.AnimationClip('run', 0.7, [
    makePosTrack('Hips', runTimes, [[0, 0.90, 0], [0, 0.98, 0], [0, 0.90, 0], [0, 0.98, 0], [0, 0.90, 0]]),
    makeQuatTrack('Spine', runTimes, [[0.18, 0.10, 0], [0.16, 0, 0], [0.18, -0.10, 0], [0.16, 0, 0], [0.18, 0.10, 0]]),
    makeQuatTrack('LeftUpLeg', runTimes, [[-0.85, 0, 0], [0.15, 0, 0], [0.72, 0, 0], [-0.35, 0, 0], [-0.85, 0, 0]]),
    makeQuatTrack('LeftLeg', runTimes, [[0.25, 0, 0], [0.12, 0, 0], [0.55, 0, 0], [1.18, 0, 0], [0.25, 0, 0]]),
    makeQuatTrack('RightUpLeg', runTimes, [[0.72, 0, 0], [-0.35, 0, 0], [-0.85, 0, 0], [0.15, 0, 0], [0.72, 0, 0]]),
    makeQuatTrack('RightLeg', runTimes, [[0.55, 0, 0], [1.18, 0, 0], [0.25, 0, 0], [0.12, 0, 0], [0.55, 0, 0]]),
    makeQuatTrack('LeftArm', runTimes, [[0.75, 0, 0.16], [0, 0, 0.16], [-0.82, 0, 0.16], [0, 0, 0.16], [0.75, 0, 0.16]]),
    makeQuatTrack('RightArm', runTimes, [[-0.82, 0, -0.16], [0, 0, -0.16], [0.75, 0, -0.16], [0, 0, -0.16], [-0.82, 0, -0.16]]),
    makeQuatTrack('LeftForeArm', runTimes, [[-1.15, 0, 0], [-1.05, 0, 0], [-1.3, 0, 0], [-1.05, 0, 0], [-1.15, 0, 0]]),
    makeQuatTrack('RightForeArm', runTimes, [[-1.3, 0, 0], [-1.05, 0, 0], [-1.15, 0, 0], [-1.05, 0, 0], [-1.3, 0, 0]]),
  ]);

  const sprintClip = runClip.clone();
  sprintClip.name = 'sprint';

  // 4. JUMP
  const jumpClip = new THREE.AnimationClip('jump', 0.6, [
    makePosTrack('Hips', [0, 0.3, 0.6], [[0, 0.96, 0], [0, 1.0, 0], [0, 0.96, 0]]),
    makeQuatTrack('LeftUpLeg', [0, 0.6], [[-0.55, 0, 0], [-0.45, 0, 0]]),
    makeQuatTrack('LeftLeg', [0, 0.6], [[0.95, 0, 0], [0.75, 0, 0]]),
    makeQuatTrack('RightUpLeg', [0, 0.6], [[-0.25, 0, 0], [-0.20, 0, 0]]),
    makeQuatTrack('RightLeg', [0, 0.6], [[0.55, 0, 0], [0.45, 0, 0]]),
    makeQuatTrack('LeftArm', [0, 0.6], [[-0.85, 0, 0.45], [-0.65, 0, 0.35]]),
    makeQuatTrack('RightArm', [0, 0.6], [[-0.85, 0, -0.45], [-0.65, 0, -0.35]]),
  ]);

  // 5. LAND
  const landClip = new THREE.AnimationClip('land', 0.35, [
    makePosTrack('Hips', [0, 0.15, 0.35], [[0, 0.80, 0], [0, 0.78, 0], [0, 0.94, 0]]),
    makeQuatTrack('Spine', [0, 0.15, 0.35], [[0.24, 0, 0], [0.28, 0, 0], [0.02, 0, 0]]),
    makeQuatTrack('LeftUpLeg', [0, 0.15, 0.35], [[-0.65, 0, 0], [-0.72, 0, 0], [0, 0, 0]]),
    makeQuatTrack('RightUpLeg', [0, 0.15, 0.35], [[-0.65, 0, 0], [-0.72, 0, 0], [0, 0, 0]]),
    makeQuatTrack('LeftLeg', [0, 0.15, 0.35], [[1.15, 0, 0], [1.22, 0, 0], [0.04, 0, 0]]),
    makeQuatTrack('RightLeg', [0, 0.15, 0.35], [[1.15, 0, 0], [1.22, 0, 0], [0.04, 0, 0]]),
  ]);

  // 6. TURN
  const turnClip = new THREE.AnimationClip('turn', 0.5, [
    makeQuatTrack('Spine', [0, 0.25, 0.5], [[0.05, -0.22, 0], [0.05, 0.22, 0], [0.05, 0, 0]]),
    makeQuatTrack('LeftArm', [0, 0.5], [[0.15, 0, 0.25], [0.15, 0, 0.25]]),
    makeQuatTrack('RightArm', [0, 0.5], [[-0.15, 0, -0.25], [-0.15, 0, -0.25]]),
  ]);

  // 7. SIT (Driving / Bench Pose)
  const sitClip = new THREE.AnimationClip('sit', 1.0, [
    makePosTrack('Hips', [0, 1.0], [[0, 0.54, 0], [0, 0.54, 0]]),
    makeQuatTrack('Spine', [0, 1.0], [[0.08, 0, 0], [0.08, 0, 0]]),
    makeQuatTrack('LeftUpLeg', [0, 1.0], [[-1.42, 0, 0.08], [-1.42, 0, 0.08]]),
    makeQuatTrack('RightUpLeg', [0, 1.0], [[-1.42, 0, -0.08], [-1.42, 0, -0.08]]),
    makeQuatTrack('LeftLeg', [0, 1.0], [[1.35, 0, 0], [1.35, 0, 0]]),
    makeQuatTrack('RightLeg', [0, 1.0], [[1.35, 0, 0], [1.35, 0, 0]]),
    makeQuatTrack('LeftArm', [0, 1.0], [[-0.85, 0.2, 0.14], [-0.85, 0.2, 0.14]]),
    makeQuatTrack('RightArm', [0, 1.0], [[-0.85, -0.2, -0.14], [-0.85, -0.2, -0.14]]),
    makeQuatTrack('LeftForeArm', [0, 1.0], [[-0.45, 0, 0], [-0.45, 0, 0]]),
    makeQuatTrack('RightForeArm', [0, 1.0], [[-0.45, 0, 0], [-0.45, 0, 0]]),
  ]);

  // 8. GETUP
  const getupClip = new THREE.AnimationClip('getup', 0.45, [
    makePosTrack('Hips', [0, 0.45], [[0, 0.56, 0], [0, 0.94, 0]]),
    makeQuatTrack('LeftUpLeg', [0, 0.45], [[-1.2, 0, 0], [0, 0, 0]]),
    makeQuatTrack('RightUpLeg', [0, 0.45], [[-1.2, 0, 0], [0, 0, 0]]),
    makeQuatTrack('LeftLeg', [0, 0.45], [[1.1, 0, 0], [0.04, 0, 0]]),
    makeQuatTrack('RightLeg', [0, 0.45], [[1.1, 0, 0], [0.04, 0, 0]]),
  ]);

  // 9. ENTER VEHICLE (Duck & Slide into Cabin)
  const enterVehicleClip = new THREE.AnimationClip('enter_vehicle', 0.55, [
    makePosTrack('Hips', [0, 0.28, 0.55], [[0, 0.92, 0], [0, 0.68, 0], [0, 0.54, 0]]),
    makeQuatTrack('Spine', [0, 0.28, 0.55], [[0.1, 0, 0], [0.35, -0.25, 0], [0.08, 0, 0]]),
    makeQuatTrack('LeftUpLeg', [0, 0.55], [[-0.45, 0, 0], [-1.38, 0, 0.08]]),
    makeQuatTrack('RightUpLeg', [0, 0.55], [[-0.25, 0, 0], [-1.38, 0, -0.08]]),
    makeQuatTrack('LeftLeg', [0, 0.55], [[0.65, 0, 0], [1.32, 0, 0]]),
    makeQuatTrack('RightLeg', [0, 0.55], [[0.45, 0, 0], [1.32, 0, 0]]),
  ]);

  // 10. EXIT VEHICLE (Step Out & Stand)
  const exitVehicleClip = new THREE.AnimationClip('exit_vehicle', 0.5, [
    makePosTrack('Hips', [0, 0.25, 0.5], [[0, 0.56, 0], [0, 0.78, 0], [0, 0.94, 0]]),
    makeQuatTrack('Spine', [0, 0.25, 0.5], [[0.24, 0.18, 0], [0.16, 0, 0], [0.02, 0, 0]]),
    makeQuatTrack('LeftUpLeg', [0, 0.5], [[-1.15, 0, 0], [0, 0, 0]]),
    makeQuatTrack('RightUpLeg', [0, 0.5], [[-0.85, 0, 0], [0, 0, 0]]),
    makeQuatTrack('LeftLeg', [0, 0.5], [[1.05, 0, 0], [0.04, 0, 0]]),
    makeQuatTrack('RightLeg', [0, 0.5], [[0.75, 0, 0], [0.04, 0, 0]]),
  ]);

  // 11. INTERACT (Reach / Pickup / Console Activation)
  const interactClip = new THREE.AnimationClip('interact', 0.7, [
    makeQuatTrack('Spine', [0, 0.35, 0.7], [[0.02, 0, 0], [0.22, -0.18, 0], [0.02, 0, 0]]),
    makeQuatTrack('RightArm', [0, 0.35, 0.7], [[0.05, 0, -0.15], [-1.15, 0.25, -0.22], [0.05, 0, -0.15]]),
    makeQuatTrack('RightForeArm', [0, 0.35, 0.7], [[-0.22, 0, 0], [-0.55, 0, 0], [-0.22, 0, 0]]),
  ]);

  return {
    idle: idleClip,
    walk: walkClip,
    run: runClip,
    sprint: sprintClip,
    jump: jumpClip,
    land: landClip,
    turn: turnClip,
    sit: sitClip,
    getup: getupClip,
    enter_vehicle: enterVehicleClip,
    exit_vehicle: exitVehicleClip,
    interact: interactClip,
  };
}

let sharedClips: Record<CharacterAnimState, THREE.AnimationClip> | null = null;

export class CharacterAnimation {
  public readonly mixer: THREE.AnimationMixer;
  public readonly actions: Record<CharacterAnimState, THREE.AnimationAction>;
  private currentState: CharacterAnimState = 'idle';
  private oneShotTimer = 0;

  constructor(human: DetailedHumanResult) {
    if (!sharedClips) {
      sharedClips = buildClips();
    }

    this.mixer = new THREE.AnimationMixer(human.root);
    this.actions = {} as Record<CharacterAnimState, THREE.AnimationAction>;

    (Object.keys(sharedClips) as CharacterAnimState[]).forEach((key) => {
      const action = this.mixer.clipAction(sharedClips![key]);
      if (
        key === 'jump' ||
        key === 'land' ||
        key === 'getup' ||
        key === 'enter_vehicle' ||
        key === 'exit_vehicle' ||
        key === 'interact'
      ) {
        action.loop = THREE.LoopOnce;
        action.clampWhenFinished = true;
      } else {
        action.loop = THREE.LoopRepeat;
      }
      action.setEffectiveWeight(key === 'idle' ? 1 : 0);
      action.play();
      this.actions[key] = action;
    });

    this.actions.sprint.timeScale = 1.38;
  }

  public triggerOneShot(
    state: 'land' | 'getup' | 'enter_vehicle' | 'exit_vehicle' | 'interact',
    duration = 0.5
  ): void {
    const action = this.actions[state];
    action.reset();
    action.play();
    this.transitionTo(state, 0.12);
    this.oneShotTimer = duration;
  }

  public setLocomotionState(speed: number, isGrounded: boolean, isSprinting: boolean, isSitting: boolean, isTurning: boolean): void {
    if (this.oneShotTimer > 0) return;

    if (isSitting) {
      this.transitionTo('sit', 0.22);
      return;
    }

    if (!isGrounded) {
      this.transitionTo('jump', 0.14);
      return;
    }

    if (speed < 0.25) {
      this.transitionTo(isTurning ? 'turn' : 'idle', 0.2);
    } else if (speed < 4.4) {
      this.actions.walk.timeScale = THREE.MathUtils.clamp(speed / 2.6, 0.6, 1.5);
      this.transitionTo('walk', 0.18);
    } else if (isSprinting || speed > 7.5) {
      this.actions.sprint.timeScale = THREE.MathUtils.clamp(speed / 7.2, 1.0, 1.65);
      this.transitionTo('sprint', 0.16);
    } else {
      this.actions.run.timeScale = THREE.MathUtils.clamp(speed / 5.5, 0.85, 1.35);
      this.transitionTo('run', 0.18);
    }
  }

  public transitionTo(nextState: CharacterAnimState, fadeTime = 0.2): void {
    if (this.currentState === nextState) return;
    const prevAction = this.actions[this.currentState];
    const nextAction = this.actions[nextState];

    nextAction.enabled = true;
    nextAction.reset();
    nextAction.setEffectiveWeight(1);
    nextAction.play();
    prevAction.crossFadeTo(nextAction, fadeTime, false);
    this.currentState = nextState;
  }

  public update(dt: number): void {
    if (this.oneShotTimer > 0) {
      this.oneShotTimer -= dt;
      if (this.oneShotTimer <= 0) {
        this.transitionTo('idle', 0.2);
      }
    }
    this.mixer.update(dt);
  }
}

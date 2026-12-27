import * as THREE from 'three';
import {
  DialogueState,
  GamePhase,
  GameSettings,
  HUDState,
  InputState,
  RealityMechanic,
  WeatherType,
} from './types';
import { SceneManager } from './SceneManager';
import { Renderer } from './Renderer';
import { GameLoop } from './GameLoop';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import { CollisionSystem } from '../physics/CollisionSystem';
import { generateWorld, WorldBuildResult } from '../world/WorldGenerator';
import { EnvironmentSystem } from '../world/EnvironmentSystem';
import { WeatherSystem } from '../world/WeatherSystem';
import { CharacterController } from '../characters/CharacterController';
import { VehicleSystem } from '../vehicles/VehicleSystem';
import { CameraController } from '../camera/CameraController';
import { NPCSystem } from '../gameplay/NPCSystem';
import { MissionSystem } from '../gameplay/MissionSystem';
import { InteractionSystem } from '../gameplay/InteractionSystem';
import { SaveSystem } from '../gameplay/SaveSystem';
import { AudioManager } from '../audio/AudioManager';
import { RealityEngine } from '../parallax/RealityEngine';
import { ParallaxDeviceModel } from '../parallax/ParallaxDeviceModel';

const _camForward = new THREE.Vector3();
const _vehPos = new THREE.Vector3();
const _exitPos = new THREE.Vector3();

const MECHANIC_LABELS: Record<RealityMechanic, string> = {
  spatial_fold: 'Spatial Folding',
  gravity: 'Gravity Reassignment',
  duplication: 'Reality Duplication',
  compression: 'Dimensional Compression',
  causality: 'Causality Editing',
};

const MECHANIC_PITCH: Record<RealityMechanic, number> = {
  spatial_fold: 220,
  gravity: 145,
  duplication: 280,
  compression: 195,
  causality: 310,
};

export class Game {
  private container: HTMLElement;
  private onHudUpdate: (hud: HUDState) => void;
  private onPhaseChange?: (phase: GamePhase) => void;

  private sceneManager!: SceneManager;
  private renderer!: Renderer;
  private loop!: GameLoop;
  private physics!: PhysicsWorld;
  private collision!: CollisionSystem;
  private reality!: RealityEngine;
  private parallaxDevice!: ParallaxDeviceModel;
  private worldData!: WorldBuildResult;
  private environment!: EnvironmentSystem;
  private weather!: WeatherSystem;
  private player!: CharacterController;
  private vehicle!: VehicleSystem;
  private cameraCtrl!: CameraController;
  private npcSystem!: NPCSystem;
  private missionSystem!: MissionSystem;
  private interaction!: InteractionSystem;
  private audio!: AudioManager;

  public phase: GamePhase = 'loading';
  public settings: GameSettings = {
    graphics: {
      quality: 'high',
      resolutionScale: 1.0,
      shadows: true,
      postProcessing: true,
      fov: 62,
    },
    audio: {
      masterVolume: 0.75,
      sfxVolume: 0.85,
      ambientVolume: 0.7,
      muted: false,
    },
    controls: {
      mouseSensitivity: 1.0,
      invertY: false,
      touchControls: false,
    },
    timeOfDay: 10.5,
    autoCycleTime: false,
    weather: 'clear',
  };

  private input: InputState = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    sprint: false,
    jumpJustPressed: false,
    interactJustPressed: false,
    cameraToggleJustPressed: false,
    handbrake: false,
    sitJustPressed: false,
    lookDeltaX: 0,
    lookDeltaY: 0,
    zoomDelta: 0,
    joystickX: 0,
    joystickY: 0,
  };

  private inVehicle = false;
  private dialogue: DialogueState | null = null;
  private activeDialogueNpcId: string | null = null;
  private notification: string | null = null;
  private notificationTimer = 0;
  private checkpointSavedAt: number | null = null;
  private hudSyncTimer = 0;
  private isPointerDown = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private disposed = false;

  constructor(
    container: HTMLElement,
    onHudUpdate: (hud: HUDState) => void,
    onPhaseChange?: (phase: GamePhase) => void
  ) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.onPhaseChange = onPhaseChange;

    const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    if (isTouch) {
      this.settings.controls.touchControls = true;
    }
  }

  public async init(): Promise<void> {
    this.sceneManager = new SceneManager();
    this.physics = new PhysicsWorld();
    await this.physics.init();

    if (this.disposed) return;

    this.reality = new RealityEngine(this.sceneManager.scene, this.physics);
    this.worldData = generateWorld(this.sceneManager.scene, this.physics, this.reality);
    this.collision = new CollisionSystem(this.physics, this.worldData.terrain);

    const aspect = Math.max(1, this.container.clientWidth) / Math.max(1, this.container.clientHeight);
    this.cameraCtrl = new CameraController(this.collision, aspect);
    this.parallaxDevice = new ParallaxDeviceModel();

    this.renderer = new Renderer(this.container, this.sceneManager.scene, this.cameraCtrl.camera);
    this.environment = new EnvironmentSystem(this.sceneManager.scene, this.renderer.isSoftwareGl);
    this.weather = new WeatherSystem(this.sceneManager.scene, this.worldData.terrain);

    // Spawn Player in Civic Plaza & Sports Coupe parked on Main Street
    const playerStart = new THREE.Vector3(-18, this.worldData.terrain.getHeightAt(-18, 12) + 0.1, 12);
    this.player = new CharacterController(
      this.sceneManager.scene,
      this.physics,
      this.worldData.terrain,
      playerStart
    );

    const carStart = new THREE.Vector3(-12, this.worldData.terrain.getHeightAt(-12, 0) + 0.35, 0);
    this.vehicle = new VehicleSystem(
      this.sceneManager.scene,
      this.physics,
      this.worldData.terrain,
      carStart,
      Math.PI / 2,
      this.renderer.isSoftwareGl
    );

    this.npcSystem = new NPCSystem(this.sceneManager.scene, this.worldData.terrain);
    this.missionSystem = new MissionSystem(this.sceneManager.scene, this.worldData.terrain);
    this.interaction = new InteractionSystem();
    this.audio = new AudioManager();

    this.applySettings(this.settings);
    this.bindEvents();
    this.renderer.precompile(this.sceneManager.scene, this.cameraCtrl.camera);

    this.loop = new GameLoop(this.renderer, (dt, elapsed) => this.tick(dt, elapsed));
    this.setPhase('menu');
    this.loop.start();
    this.emitHud();
  }

  public setPhase(phase: GamePhase): void {
    this.phase = phase;
    this.onPhaseChange?.(phase);
    if (phase === 'paused' || phase === 'menu') {
      this.clearHeldInputs();
      if (document.pointerLockElement) {
        document.exitPointerLock?.();
      }
    }
    this.emitHud();
  }

  public startNewGame(): void {
    this.audio.init();
    this.inVehicle = false;
    this.vehicle.isOccupied = false;
    this.reality.setGravityPreset('down', false);
    this.reality.setRealityPlane('A');
    this.reality.setMechanic('spatial_fold');

    this.player.setVisible(true);
    this.player.teleport(
      new THREE.Vector3(-18, this.worldData.terrain.getHeightAt(-18, 12) + 0.1, 12),
      Math.PI
    );
    this.vehicle.physics.teleport(
      new THREE.Vector3(-12, this.worldData.terrain.getHeightAt(-12, 0) + 0.35, 0),
      Math.PI / 2
    );
    this.cameraCtrl.mode = 'third_person';
    this.missionSystem.loadState(0, 0, 250, [
      {
        id: 'parallax_device',
        name: 'PARALLAX Reality Editor',
        description: 'Edits space folding, gravity vectors, dual realities, scale & causality.',
        quantity: 1,
        category: 'tool',
      },
    ]);
    this.dialogue = null;
    this.setPhase('playing');
    this.showNotification('PARALLAX Active — Select [1-5] & press [R] or Right-Click to edit reality.');
  }

  public continueSavedGame(): boolean {
    const save = SaveSystem.load();
    if (!save) {
      this.startNewGame();
      return false;
    }
    this.audio.init();
    this.inVehicle = save.inVehicle;
    this.vehicle.isOccupied = save.inVehicle;
    this.player.setVisible(!save.inVehicle);
    this.player.teleport(new THREE.Vector3(...save.playerPosition), save.playerYaw);
    this.vehicle.physics.teleport(new THREE.Vector3(...save.vehiclePosition), save.vehicleYaw);
    this.missionSystem.loadState(
      save.currentMissionIndex,
      save.currentObjectiveIndex,
      save.credits,
      save.inventory
    );
    this.settings.timeOfDay = save.timeOfDay;
    this.settings.weather = save.weather;
    this.environment.timeOfDay = save.timeOfDay;
    this.weather.setWeather(save.weather);
    this.reality.setRealityPlane(save.realityPlane ?? 'A');
    this.reality.setGravityPreset(save.gravityPreset ?? 'down', false);
    this.cameraCtrl.mode = save.inVehicle ? 'vehicle' : 'third_person';
    this.setPhase('playing');
    this.showNotification('Checkpoint Loaded');
    return true;
  }

  public saveCheckpoint(): void {
    const vPos = this.vehicle.getPosition();
    const ok = SaveSystem.save({
      version: 2,
      timestamp: Date.now(),
      playerPosition: [this.player.position.x, this.player.position.y, this.player.position.z],
      playerYaw: this.player.yaw,
      vehiclePosition: [vPos.x, vPos.y, vPos.z],
      vehicleYaw: this.vehicle.getYaw(),
      inVehicle: this.inVehicle,
      credits: this.missionSystem.credits,
      currentMissionIndex: this.missionSystem.currentMissionIndex,
      currentObjectiveIndex: this.missionSystem.getActiveMission()?.currentObjectiveIndex ?? 0,
      completedMissionIds: this.missionSystem.missions.filter((m) => m.completed).map((m) => m.id),
      inventory: this.missionSystem.inventory,
      timeOfDay: this.environment.timeOfDay,
      weather: this.weather.currentWeather,
      realityPlane: this.reality.realityPlane,
      gravityPreset: this.reality.gravityPreset,
    });
    if (ok) {
      this.checkpointSavedAt = Date.now();
      this.showNotification('Checkpoint Saved');
      this.emitHud();
    }
  }

  public applySettings(next: GameSettings): void {
    this.settings = {
      ...next,
      graphics: { ...next.graphics },
      audio: { ...next.audio },
      controls: { ...next.controls },
    };
    this.renderer.applyGraphicsSettings(this.settings.graphics);
    this.cameraCtrl.setBaseFov(this.settings.graphics.fov);
    this.audio.applySettings(this.settings.audio);
    this.environment.timeOfDay = this.settings.timeOfDay;
    this.environment.autoCycle = this.settings.autoCycleTime;
    this.weather.setWeather(this.settings.weather);
    this.emitHud();
  }

  public selectMechanic(m: RealityMechanic): void {
    this.audio.init();
    this.reality.setMechanic(m);
    this.audio.playTone3D(this.player.position, MECHANIC_PITCH[m] * 1.4, 0.12);
    this.showNotification(`Parallax Rule: ${MECHANIC_LABELS[m]} (Press R to Activate)`);
    this.emitHud();
  }

  public triggerRealityEdit(): void {
    this.audio.init();
    const focus = this.inVehicle ? this.vehicle.getPosition(_vehPos) : this.player.position;
    const res = this.reality.activate(focus, this.cameraCtrl.camera);
    this.parallaxDevice.triggerPulse();
    if (res.triggered) {
      this.audio.playRealityShift(MECHANIC_PITCH[this.reality.activeMechanic]);
      this.cameraCtrl.triggerShake(0.11);
      if (res.actionId) {
        this.missionSystem.notifyParallaxAction(res.actionId, (msg, isMajor) => {
          this.showNotification(msg);
          this.audio.playMissionChime(isMajor);
          this.saveCheckpoint();
        });
      }
    }
    if (res.message) {
      this.showNotification(res.message);
    }
    this.emitHud();
  }

  public resetGravity(): void {
    this.audio.init();
    this.reality.setGravityPreset('down', true, this.player.position);
    this.audio.playRealityShift(140);
    this.showNotification('Gravity Restored -> DOWN (Standard Earth)');
    this.emitHud();
  }

  public cycleWeather(): WeatherType {
    const order: WeatherType[] = ['clear', 'cloudy', 'rain', 'heavy_rain', 'fog'];
    const labels: Record<WeatherType, string> = {
      clear: 'Clear Skies',
      cloudy: 'Overcast Clouds',
      rain: 'Steady Rain & Wet Roads',
      heavy_rain: 'Heavy Rainstorm (Lightning & Puddles)',
      fog: 'Dense City Fog',
    };
    const idx = order.indexOf(this.weather.currentWeather);
    const next = order[(idx + 1) % order.length];
    this.settings.weather = next;
    this.weather.setWeather(next);
    this.showNotification(`Weather: ${labels[next]}`);
    this.emitHud();
    return next;
  }

  public setTouchJoystick(x: number, y: number): void {
    this.input.joystickX = x;
    this.input.joystickY = y;
  }

  public triggerTouchButton(
    btn:
      | 'jump'
      | 'interact'
      | 'camera'
      | 'parallax'
      | 'sprint_on'
      | 'sprint_off'
      | 'brake_on'
      | 'brake_off'
  ): void {
    this.audio.init();
    if (btn === 'jump') this.input.jumpJustPressed = true;
    if (btn === 'interact') this.input.interactJustPressed = true;
    if (btn === 'camera') this.input.cameraToggleJustPressed = true;
    if (btn === 'parallax') this.triggerRealityEdit();
    if (btn === 'sprint_on') this.input.sprint = true;
    if (btn === 'sprint_off') this.input.sprint = false;
    if (btn === 'brake_on') this.input.handbrake = true;
    if (btn === 'brake_off') this.input.handbrake = false;
  }

  public addTouchLookDelta(dx: number, dy: number): void {
    this.input.lookDeltaX += dx;
    this.input.lookDeltaY += dy;
  }

  public advanceDialogue(): void {
    if (!this.dialogue) return;
    if (this.dialogue.currentLine + 1 < this.dialogue.lines.length) {
      this.dialogue = { ...this.dialogue, currentLine: this.dialogue.currentLine + 1 };
    } else {
      const npcId = this.activeDialogueNpcId;
      this.dialogue = null;
      this.activeDialogueNpcId = null;
      if (npcId) {
        this.missionSystem.notifyNpcTalked(npcId, (msg, isMajor) => {
          this.showNotification(msg);
          this.audio.playMissionChime(isMajor);
          this.saveCheckpoint();
        });
      }
    }
    this.emitHud();
  }

  public closeDialogue(): void {
    this.dialogue = null;
    this.activeDialogueNpcId = null;
    this.emitHud();
  }

  private showNotification(msg: string): void {
    this.notification = msg;
    this.notificationTimer = 3.8;
  }

  private clearHeldInputs(): void {
    this.input.forward = false;
    this.input.backward = false;
    this.input.left = false;
    this.input.right = false;
    this.input.sprint = false;
    this.input.handbrake = false;
    this.input.joystickX = 0;
    this.input.joystickY = 0;
  }

  private handleInteract(): void {
    if (this.dialogue) {
      this.advanceDialogue();
      return;
    }

    const res = this.interaction.executePrimary(this.inVehicle, this.player);
    if (res.type === 'enter_vehicle') {
      this.inVehicle = true;
      this.vehicle.isOccupied = true;
      this.reality.setGravityPreset('down', false);
      this.player.setVisible(false);
      this.cameraCtrl.mode = 'vehicle';
      this.audio.playTone3D(this.vehicle.getPosition(), 260, 0.16);
      this.showNotification('Entered Coupe — Press V for Cockpit View');
    } else if (res.type === 'exit_vehicle') {
      this.inVehicle = false;
      this.vehicle.isOccupied = false;
      this.vehicle.getExitPosition(_exitPos);
      this.player.teleport(_exitPos, this.vehicle.getYaw());
      this.player.setVisible(true);
      this.cameraCtrl.mode = 'third_person';
      this.audio.playTone3D(this.player.position, 210, 0.14);
    } else if (res.type === 'talk_npc' && res.npc) {
      this.activeDialogueNpcId = res.npc.id;
      this.dialogue = {
        npcName: res.npc.name,
        npcRole: res.npc.role,
        lines: res.npc.dialogueLines,
        currentLine: 0,
      };
      this.audio.playTone3D(res.npc.position, 480, 0.18);
      this.emitHud();
    }
  }

  private tick(dt: number, elapsed: number): void {
    const isMenu = this.phase === 'menu' || this.phase === 'loading';
    const isPaused = this.phase === 'paused';

    if (!isPaused) {
      this.physics.step(dt);

      for (const crate of this.worldData.dynamicCrates) {
        const t = crate.body.translation();
        const r = crate.body.rotation();
        // Keep dynamic crates within playable city bounds during inverted gravity
        if (Math.abs(t.x) > 130 || Math.abs(t.z) > 130 || t.y > 72 || t.y < -4) {
          crate.body.setTranslation(
            {
              x: THREE.MathUtils.clamp(t.x, -120, 120),
              y: Math.max(2.6, Math.min(60, t.y)),
              z: THREE.MathUtils.clamp(t.z, -120, 120),
            },
            true
          );
          crate.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        }
        crate.mesh.position.set(t.x, t.y, t.z);
        crate.mesh.quaternion.set(r.x, r.y, r.z, r.w);
      }

      if (!isMenu) {
        if (this.input.cameraToggleJustPressed) {
          const nextCam = this.cameraCtrl.cycleMode(this.inVehicle);
          this.showNotification(
            nextCam === 'first_person'
              ? 'First-Person Mode — Parallax Device Ready'
              : `Camera: ${nextCam.replace('_', ' ').toUpperCase()}`
          );
        }

        if (this.input.interactJustPressed) {
          this.handleInteract();
        }

        if (!this.inVehicle && !this.dialogue) {
          this.player.update(
            dt,
            elapsed,
            this.input,
            this.cameraCtrl.yaw,
            this.reality.upDir,
            this.cameraCtrl.mode === 'first_person',
            (sprint) => this.audio.playFootstep(sprint),
            () => {
              this.audio.playFootstep(true);
              this.cameraCtrl.triggerShake(0.08);
            },
            () => {
              this.reality.setGravityPreset('down', false);
              this.showNotification('Gravity Auto-Stabilized');
            }
          );
        } else if (this.inVehicle) {
          this.vehicle.getPosition(_vehPos);
          this.player.position.copy(_vehPos);
        }
      }

      const vehTel = this.vehicle.update(
        dt,
        this.inVehicle && !isMenu
          ? this.input
          : {
              ...this.input,
              forward: false,
              backward: false,
              left: false,
              right: false,
              handbrake: true,
            },
        this.environment.isNight
      );

      const focusPos = this.inVehicle ? this.vehicle.getPosition(_vehPos) : this.player.position;

      this.reality.update(dt, elapsed, focusPos);
      if (!isMenu) {
        this.reality.evaluateTarget(focusPos, this.cameraCtrl.camera);
      }

      this.npcSystem.update(
        dt,
        elapsed,
        focusPos,
        this.vehicle.getPosition(_vehPos),
        this.worldData.terrain,
        this.dialogue?.npcName ?? null,
        this.reality.gravityPreset !== 'down'
      );

      this.weather.update(
        dt,
        focusPos,
        this.worldData.roadMaterial,
        this.worldData.windUniforms,
        elapsed,
        this.environment.currentSkyHoriz,
        this.environment.sunDir,
        this.environment.fog.color,
        this.environment.fog.density,
        (boltPos, intensity) => {
          this.audio.playThunder(boltPos, intensity);
          this.cameraCtrl.triggerShake(intensity * 0.12);
        }
      );

      this.environment.update(
        dt,
        elapsed,
        focusPos,
        this.weather.currentWeather,
        this.weather.lightningFlash,
        this.weather.lightningPos,
        this.worldData.waterMaterial,
        this.worldData.lampMaterials,
        this.worldData.lampLights,
        this.worldData.windowMaterials
      );

      this.worldData.terrain.updateLOD(this.cameraCtrl.camera);

      if (!isMenu) {
        this.missionSystem.update(
          elapsed,
          focusPos,
          (c) => {
            this.audio.playTone3D(c.position, 660, 0.25);
            this.showNotification(`Picked up ${c.name} (+${c.creditsValue} CR)`);
          },
          (msg, isMajor) => {
            this.showNotification(msg);
            this.audio.playMissionChime(isMajor);
            this.saveCheckpoint();
          }
        );

        this.interaction.evaluate(
          this.player,
          this.vehicle,
          this.npcSystem,
          this.worldData.benchPositions,
          this.inVehicle
        );
      }

      this.cameraCtrl.update(
        dt,
        this.input,
        this.settings.controls.mouseSensitivity,
        this.settings.controls.invertY,
        isMenu,
        this.inVehicle,
        this.player.position,
        this.player.currentUp,
        this.player.collider.handle,
        this.vehicle.getPosition(_vehPos),
        this.vehicle.getYaw(),
        vehTel.speedMs,
        this.vehicle.physics.collider.handle,
        (p, l) => this.vehicle.getCockpitCameraPose(p, l)
      );

      this.parallaxDevice.update(
        dt,
        elapsed,
        this.reality.activeMechanic,
        !isMenu && this.cameraCtrl.mode === 'first_person',
        this.inVehicle,
        this.cameraCtrl.camera
      );

      this.renderer.setRealityDistortion(
        this.reality.distortionAmount,
        this.reality.realityPlane === 'B',
        elapsed
      );

      this.cameraCtrl.camera.getWorldDirection(_camForward);
      this.audio.update(
        this.cameraCtrl.camera.position,
        _camForward,
        this.inVehicle,
        this.cameraCtrl.mode === 'first_person',
        vehTel.rpmRatio,
        this.weather.currentWeather,
        this.weather.windStrength
      );

      if (this.notificationTimer > 0) {
        this.notificationTimer -= dt;
        if (this.notificationTimer <= 0) {
          this.notification = null;
        }
      }
    }

    this.input.jumpJustPressed = false;
    this.input.interactJustPressed = false;
    this.input.cameraToggleJustPressed = false;
    this.input.sitJustPressed = false;
    this.input.lookDeltaX = 0;
    this.input.lookDeltaY = 0;
    this.input.zoomDelta = 0;

    this.renderer.render(this.sceneManager.scene, this.cameraCtrl.camera);

    this.hudSyncTimer += dt;
    if (this.hudSyncTimer >= 0.08) {
      this.hudSyncTimer = 0;
      this.emitHud();
    }
  }

  private emitHud(): void {
    const tel = this.vehicle.physics.getTelemetry();
    const activePos = this.inVehicle ? this.vehicle.getPosition(_vehPos) : this.player.position;
    const playerFloor = Math.max(1, Math.min(30, Math.round((activePos.y - 2.0) / 1.42) + 1));

    this.onHudUpdate({
      phase: this.phase,
      fps: this.loop ? this.loop.currentFps : 60,
      credits: this.missionSystem.credits,
      stamina: Math.round(this.player.stamina),
      health: Math.round(this.player.health),
      inVehicle: this.inVehicle,
      vehicleSpeedKmh: tel.speedKmh,
      vehicleGear: tel.gear,
      vehicleRpmRatio: tel.rpmRatio,
      cameraMode: this.cameraCtrl.mode,
      weather: this.weather.currentWeather,
      timeOfDay: this.environment.timeOfDay,
      activeMechanic: this.reality.activeMechanic,
      realityPlane: this.reality.realityPlane,
      gravityPreset: this.reality.gravityPreset,
      spatialFoldCount: this.reality.spatialFoldCount,
      compressionCount: this.reality.compressionCount,
      causalityRewinds: this.reality.causalityRewinds,
      parallaxTarget: this.phase === 'playing' ? this.reality.currentTarget : null,
      playerFloor,
      activeMission: this.missionSystem.getActiveMission(),
      completedMissionsCount: this.missionSystem.missions.filter((m) => m.completed).length,
      totalMissionsCount: this.missionSystem.missions.length,
      inventory: [...this.missionSystem.inventory],
      interactPrompt: this.phase === 'playing' ? this.interaction.currentPrompt : null,
      dialogue: this.dialogue,
      playerPos: { x: activePos.x, y: activePos.y, z: activePos.z },
      playerYaw: this.inVehicle ? this.vehicle.getYaw() : this.player.yaw,
      checkpointSavedAt: this.checkpointSavedAt,
      notification: this.notification,
    });
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (this.phase === 'menu') {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        this.startNewGame();
      }
      return;
    }

    if (e.code === 'Escape') {
      e.preventDefault();
      if (this.dialogue) {
        this.closeDialogue();
      } else if (this.phase === 'playing') {
        this.setPhase('paused');
      } else if (this.phase === 'paused') {
        this.setPhase('playing');
      }
      return;
    }

    if (this.phase !== 'playing') return;

    switch (e.code) {
      case 'KeyW':
      case 'ArrowUp':
        this.input.forward = true;
        break;
      case 'KeyS':
      case 'ArrowDown':
        this.input.backward = true;
        break;
      case 'KeyA':
      case 'ArrowLeft':
        this.input.left = true;
        break;
      case 'KeyD':
      case 'ArrowRight':
        this.input.right = true;
        break;
      case 'ShiftLeft':
      case 'ShiftRight':
        this.input.sprint = true;
        break;
      case 'Space':
        e.preventDefault();
        if (!e.repeat) this.input.jumpJustPressed = true;
        this.input.handbrake = true;
        break;
      case 'KeyE':
      case 'KeyF':
        if (!e.repeat) this.input.interactJustPressed = true;
        break;
      case 'KeyV':
        if (!e.repeat) this.input.cameraToggleJustPressed = true;
        break;
      case 'KeyT':
        if (!e.repeat) {
          this.audio.init();
          this.cycleWeather();
        }
        break;
      case 'Digit1':
        this.selectMechanic('spatial_fold');
        break;
      case 'Digit2':
        this.selectMechanic('gravity');
        break;
      case 'Digit3':
        this.selectMechanic('duplication');
        break;
      case 'Digit4':
        this.selectMechanic('compression');
        break;
      case 'Digit5':
        this.selectMechanic('causality');
        break;
      case 'KeyQ':
        if (!e.repeat) {
          this.selectMechanic(this.reality.cycleMechanic());
        }
        break;
      case 'KeyR':
        if (!e.repeat) this.triggerRealityEdit();
        break;
      case 'KeyG':
        if (!e.repeat) this.resetGravity();
        break;
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    switch (e.code) {
      case 'KeyW':
      case 'ArrowUp':
        this.input.forward = false;
        break;
      case 'KeyS':
      case 'ArrowDown':
        this.input.backward = false;
        break;
      case 'KeyA':
      case 'ArrowLeft':
        this.input.left = false;
        break;
      case 'KeyD':
      case 'ArrowRight':
        this.input.right = false;
        break;
      case 'ShiftLeft':
      case 'ShiftRight':
        this.input.sprint = false;
        break;
      case 'Space':
        this.input.handbrake = false;
        break;
    }
  };

  private onMouseDown = (e: MouseEvent): void => {
    if (this.phase !== 'playing' || this.dialogue) return;
    if (e.target !== this.renderer.renderer.domElement) return;
    this.audio.init();
    if (e.button === 2) {
      this.triggerRealityEdit();
      return;
    }
    this.isPointerDown = true;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
  };

  private onContextMenu = (e: MouseEvent): void => {
    if (e.target === this.renderer.renderer.domElement) {
      e.preventDefault();
    }
  };

  private onMouseMove = (e: MouseEvent): void => {
    if (this.phase !== 'playing') return;
    if (document.pointerLockElement === this.renderer.renderer.domElement) {
      this.input.lookDeltaX += e.movementX;
      this.input.lookDeltaY += e.movementY;
    } else if (this.isPointerDown) {
      this.input.lookDeltaX += e.clientX - this.lastPointerX;
      this.input.lookDeltaY += e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    }
  };

  private onMouseUp = (): void => {
    this.isPointerDown = false;
  };

  private onWheel = (e: WheelEvent): void => {
    if (this.phase !== 'playing') return;
    this.input.zoomDelta += e.deltaY;
  };

  private onResize = (): void => {
    const w = Math.max(1, this.container.clientWidth || window.innerWidth);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.cameraCtrl.setAspect(w / h);
    this.renderer.resize(w, h);
  };

  private onBlur = (): void => {
    this.clearHeldInputs();
    this.isPointerDown = false;
  };

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('wheel', this.onWheel, { passive: true });
    window.addEventListener('resize', this.onResize);
    window.addEventListener('blur', this.onBlur);
  }

  public dispose(): void {
    this.disposed = true;
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('wheel', this.onWheel);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('blur', this.onBlur);

    this.loop?.stop();
    this.audio?.dispose();
    this.physics?.dispose();
    this.sceneManager?.dispose();
    this.renderer?.dispose();
  }
}

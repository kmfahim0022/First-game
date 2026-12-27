import * as THREE from 'three';
import {
  CapturedPhoto,
  CharacterCustomization,
  DialogueState,
  GamePhase,
  GameSettings,
  HUDState,
  InputState,
  PhotoModeSettings,
  RealityMechanic,
  WeatherType,
} from './types';
import { DEFAULT_PHOTO_SETTINGS } from './PhotoFilterShader';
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
import { CityDiscoverySystem } from '../gameplay/CityDiscoverySystem';
import { DroneCompanionSystem } from '../gameplay/DroneCompanionSystem';
import { DEFAULT_MALE_CHARACTER } from '../characters/CharacterPresets';
import { DISCOVERABLE_LOCATIONS } from '../world/CityBlueprint';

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
  private cityDiscovery!: CityDiscoverySystem;
  private droneCompanion!: DroneCompanionSystem;
  private interaction!: InteractionSystem;
  private audio!: AudioManager;

  public characterProfile: CharacterCustomization = SaveSystem.loadCharacterProfile() ?? {
    ...DEFAULT_MALE_CHARACTER,
  };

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
  private enteringVehicleTimer = 0;
  private lastElapsed = 0;
  private dialogue: DialogueState | null = null;
  private activeDialogueNpcId: string | null = null;
  private notification: string | null = null;
  private notificationTimer = 0;
  private checkpointSavedAt: number | null = null;
  private hudSyncTimer = 0;
  private isPointerDown = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private pointerDownX = 0;
  private pointerDownY = 0;
  private disposed = false;
  private perfSampleTimer = 0;

  // Photo Mode state
  public photoSettings: PhotoModeSettings = { ...DEFAULT_PHOTO_SETTINGS };
  public capturedPhotos: CapturedPhoto[] = [];
  private photoElevateUp = false;
  private photoElevateDown = false;
  private onPhotoCaptureCallback?: (photos: CapturedPhoto[], settings: PhotoModeSettings) => void;
  private onPhotoSettingsCallback?: (settings: PhotoModeSettings) => void;
  private raycaster = new THREE.Raycaster();
  private rayNdc = new THREE.Vector2();

  constructor(
    container: HTMLElement,
    onHudUpdate: (hud: HUDState) => void,
    onPhaseChange?: (phase: GamePhase) => void,
    onPhotoUpdate?: {
      onSettings?: (s: PhotoModeSettings) => void;
      onPhotos?: (photos: CapturedPhoto[], s: PhotoModeSettings) => void;
    }
  ) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.onPhaseChange = onPhaseChange;
    this.onPhotoSettingsCallback = onPhotoUpdate?.onSettings;
    this.onPhotoCaptureCallback = onPhotoUpdate?.onPhotos;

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
      playerStart,
      this.characterProfile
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
    this.cityDiscovery = new CityDiscoverySystem(this.sceneManager.scene);
    this.droneCompanion = new DroneCompanionSystem(
      this.sceneManager.scene,
      this.worldData.terrain,
      this.physics,
      playerStart
    );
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
    if (phase === 'paused' || phase === 'menu' || phase === 'photo' || phase === 'character_select') {
      this.clearHeldInputs();
      if (document.pointerLockElement) {
        document.exitPointerLock?.();
      }
    }
    this.emitHud();
  }

  public setCharacterCustomization(next: CharacterCustomization, saveToStorage = true): void {
    this.characterProfile = { ...next };
    if (this.player) {
      this.player.applyCustomization(this.characterProfile);
    }
    if (saveToStorage) {
      SaveSystem.saveCharacterProfile(this.characterProfile);
    }
    this.emitHud();
  }

  public enterWorldFromCharacterSelect(next: CharacterCustomization): void {
    this.setCharacterCustomization(next, true);
    this.startNewGame();
  }

  public triggerDroneScan(): void {
    this.audio.init();
    if (!this.droneCompanion || this.phase !== 'playing' || this.dialogue) return;
    const focus = this.inVehicle ? this.vehicle.getPosition(_vehPos) : this.player.position;
    const res = this.droneCompanion.triggerManualScan(
      this.lastElapsed,
      focus,
      this.reality,
      this.missionSystem,
      this.npcSystem
    );
    this.audio.playTone3D(this.droneCompanion.position, res.started ? 760 : 420, 0.14);
    this.showNotification(res.message);
    this.emitHud();
  }

  public enterPhotoMode(): void {
    if (this.phase !== 'playing') return;
    this.dialogue = null;
    const focusAnchor = this.inVehicle ? this.vehicle.getPosition(_vehPos) : this.player.position;
    const initialDist = this.cameraCtrl.enterPhotoMode(focusAnchor);
    this.photoSettings = {
      ...this.photoSettings,
      focusDistance: THREE.MathUtils.clamp(initialDist, 1.5, 150),
    };
    this.renderer.setPhotoMode(true, this.sceneManager.scene, this.cameraCtrl.camera, this.photoSettings);
    this.setPhase('photo');
    this.onPhotoSettingsCallback?.({ ...this.photoSettings });
  }

  public exitPhotoMode(): void {
    if (this.phase !== 'photo') return;
    this.photoElevateUp = false;
    this.photoElevateDown = false;
    this.renderer.setPhotoMode(false, this.sceneManager.scene, this.cameraCtrl.camera);
    this.cameraCtrl.exitPhotoMode();
    this.setPhase('playing');
  }

  public updatePhotoSettings(next: PhotoModeSettings): void {
    this.photoSettings = { ...next };
    if (this.phase === 'photo') {
      this.renderer.updatePhotoSettings(this.photoSettings, performance.now() * 0.001);
    }
    this.onPhotoSettingsCallback?.({ ...this.photoSettings });
  }

  public resetPhotoCamera(): void {
    if (this.phase !== 'photo') return;
    const focusAnchor = this.inVehicle ? this.vehicle.getPosition(_vehPos) : this.player.position;
    const dist = this.cameraCtrl.resetPhotoCamera(focusAnchor);
    this.updatePhotoSettings({
      ...this.photoSettings,
      focusDistance: dist,
      fov: 50,
      rollDeg: 0,
    });
  }

  public autofocusSubject(): number {
    const focusAnchor = this.inVehicle ? this.vehicle.getPosition(_vehPos) : this.player.position;
    const target = focusAnchor.clone().add(new THREE.Vector3(0, 1.35, 0));
    const dist = THREE.MathUtils.clamp(
      Number(this.cameraCtrl.camera.position.distanceTo(target).toFixed(1)),
      1.5,
      150
    );
    this.updatePhotoSettings({ ...this.photoSettings, focusDistance: dist });
    return dist;
  }

  public autofocusAtScreenPoint(clientX: number, clientY: number): number | null {
    if (this.phase !== 'photo') return null;
    const rect = this.renderer.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    this.rayNdc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(this.rayNdc, this.cameraCtrl.camera);
    const hits = this.raycaster.intersectObjects(this.sceneManager.scene.children, true);
    const hit = hits.find((h) => h.distance >= 1.2 && h.distance <= 160);
    if (!hit) return null;
    const dist = Number(hit.distance.toFixed(1));
    this.updatePhotoSettings({ ...this.photoSettings, focusDistance: dist });
    return dist;
  }

  public capturePhoto(districtLabel: string): CapturedPhoto {
    this.audio.init();
    this.renderer.updatePhotoSettings(this.photoSettings, performance.now() * 0.001);
    const snap = this.renderer.captureScreenshot(this.sceneManager.scene, this.cameraCtrl.camera);
    this.audio.playTone3D(this.cameraCtrl.camera.position, 880, 0.09);

    const photo: CapturedPhoto = {
      id: `shot_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      dataUrl: snap.dataUrl,
      timestamp: Date.now(),
      filter: this.photoSettings.filter,
      district: districtLabel,
      width: snap.width,
      height: snap.height,
    };
    this.capturedPhotos = [photo, ...this.capturedPhotos].slice(0, 24);
    this.onPhotoCaptureCallback?.([...this.capturedPhotos], { ...this.photoSettings });
    return photo;
  }

  public deleteCapturedPhoto(id: string): void {
    this.capturedPhotos = this.capturedPhotos.filter((p) => p.id !== id);
    this.onPhotoCaptureCallback?.([...this.capturedPhotos], { ...this.photoSettings });
  }

  public startNewGame(): void {
    this.audio.init();
    this.inVehicle = false;
    this.enteringVehicleTimer = 0;
    this.vehicle.isOccupied = false;
    this.reality.setGravityPreset('down', false);
    this.reality.setRealityPlane('A');
    this.reality.setMechanic('spatial_fold');

    if (JSON.stringify(this.player.customization) !== JSON.stringify(this.characterProfile)) {
      this.player.applyCustomization(this.characterProfile);
    }

    const playerStart = new THREE.Vector3(-18, this.worldData.terrain.getHeightAt(-18, 12) + 0.1, 12);
    this.player.setVisible(true);
    this.player.teleport(playerStart, Math.PI);
    this.vehicle.physics.teleport(
      new THREE.Vector3(-12, this.worldData.terrain.getHeightAt(-12, 0) + 0.35, 0),
      Math.PI / 2
    );
    this.droneCompanion?.reset(playerStart);
    this.cameraCtrl.mode = 'third_person';
    this.cityDiscovery.loadDiscovered([]);
    this.missionSystem.loadState(0, 0, 250, [
      {
        id: 'parallax_device',
        name: 'Reality Field Shifter',
        description: 'Shifts space folding, gravity vectors, dual realities, scale & causality across Nexora City.',
        quantity: 1,
        category: 'tool',
      },
    ]);
    this.dialogue = null;
    this.setPhase('playing');
    this.showNotification('NEXORA Grid Active — [X] Drone Scan · [1-5] & [R] Shift Reality.');
  }

  public continueSavedGame(): boolean {
    const save = SaveSystem.load();
    if (!save) {
      this.startNewGame();
      return false;
    }
    this.audio.init();
    const savedProfile = save.character ?? SaveSystem.loadCharacterProfile();
    if (savedProfile && JSON.stringify(this.player.customization) !== JSON.stringify(savedProfile)) {
      this.setCharacterCustomization(savedProfile, true);
    }
    this.inVehicle = save.inVehicle;
    this.enteringVehicleTimer = 0;
    this.vehicle.isOccupied = save.inVehicle;
    this.player.setVisible(!save.inVehicle);
    this.player.teleport(new THREE.Vector3(...save.playerPosition), save.playerYaw);
    this.vehicle.physics.teleport(new THREE.Vector3(...save.vehiclePosition), save.vehicleYaw);
    this.droneCompanion?.reset(this.player.position);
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
    this.cityDiscovery.loadDiscovered(save.discoveredLocations ?? []);
    this.cameraCtrl.mode = save.inVehicle ? 'vehicle' : 'third_person';
    this.setPhase('playing');
    this.showNotification('Checkpoint Loaded');
    return true;
  }

  public saveCheckpoint(): void {
    const vPos = this.vehicle.getPosition();
    const ok = SaveSystem.save({
      version: 3,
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
      discoveredLocations: Array.from(this.cityDiscovery.discoveredIds),
      character: this.characterProfile,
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
    if (this.worldData?.cityStreamer) {
      const rMap = { low: 280, medium: 380, high: 460, ultra: 580 };
      this.worldData.cityStreamer.setDetailRadius(rMap[this.settings.graphics.quality]);
    }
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
      if (!this.inVehicle) {
        this.player.anim.triggerOneShot('interact', 0.45);
      }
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
      | 'drone_scan'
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
    if (btn === 'drone_scan') this.triggerDroneScan();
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
      this.player.anim.triggerOneShot('enter_vehicle', 0.36);
      this.enteringVehicleTimer = 0.32;
      this.cameraCtrl.mode = 'vehicle';
      this.audio.playTone3D(this.vehicle.getPosition(), 260, 0.16);
      this.showNotification('Entered Coupe — Press V for Cockpit View');
    } else if (res.type === 'exit_vehicle') {
      this.enteringVehicleTimer = 0;
      this.inVehicle = false;
      this.vehicle.isOccupied = false;
      this.vehicle.getExitPosition(_exitPos);
      this.player.teleport(_exitPos, this.vehicle.getYaw());
      this.player.setVisible(true);
      this.player.anim.triggerOneShot('exit_vehicle', 0.45);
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
    this.lastElapsed = elapsed;
    const isMenu =
      this.phase === 'menu' || this.phase === 'loading' || this.phase === 'character_select';
    const isPaused = this.phase === 'paused';
    const isPhoto = this.phase === 'photo';

    if (isPhoto) {
      const focusAnchor = this.inVehicle ? this.vehicle.getPosition(_vehPos) : this.player.position;
      if (!this.photoSettings.freezeTime) {
        this.weather.update(
          dt,
          focusAnchor,
          this.worldData.roadMaterial,
          this.worldData.windUniforms,
          elapsed,
          this.environment.currentSkyHoriz,
          this.environment.sunDir,
          this.environment.fog.color,
          this.environment.fog.density
        );
        this.environment.update(
          dt,
          elapsed,
          focusAnchor,
          this.weather.currentWeather,
          this.weather.lightningFlash,
          this.weather.lightningPos,
          this.worldData.waterMaterial,
          this.worldData.lampMaterials,
          this.worldData.lampLights,
          this.worldData.windowMaterials,
          this.cityDiscovery.activeEvent?.neonBoost ?? 1.0,
          this.cityDiscovery.activeEvent?.waterShiftHex,
          this.worldData.cityStreamer.matLib.neonMaterials
        );
        this.worldData.livingCity.update(
          dt,
          elapsed,
          focusAnchor,
          this.vehicle.getPosition(_vehPos),
          this.reality.realityPlane,
          this.reality.gravityPreset !== 'down'
        );
      }

      const elevate = (this.photoElevateUp ? 1 : 0) - (this.photoElevateDown ? 1 : 0);
      this.cameraCtrl.updatePhoto(
        dt,
        this.input,
        this.settings.controls.mouseSensitivity,
        this.photoSettings.fov,
        this.photoSettings.rollDeg,
        elevate,
        focusAnchor
      );
      this.worldData.terrain.updateLOD(this.cameraCtrl.camera, focusAnchor);
      this.worldData.cityStreamer.update(dt, elapsed, this.cameraCtrl.camera, focusAnchor);
      this.renderer.updatePhotoSettings(this.photoSettings, elapsed);

      this.input.jumpJustPressed = false;
      this.input.interactJustPressed = false;
      this.input.cameraToggleJustPressed = false;
      this.input.sitJustPressed = false;
      this.input.lookDeltaX = 0;
      this.input.lookDeltaY = 0;
      this.input.zoomDelta = 0;

      this.renderer.render(this.sceneManager.scene, this.cameraCtrl.camera);
      return;
    }

    if (!isPaused) {
      this.physics.step(dt);

      for (const crate of this.worldData.dynamicCrates) {
        const t = crate.body.translation();
        const r = crate.body.rotation();
        // Keep dynamic crates within expanded 1280m metropolis bounds
        if (Math.abs(t.x) > 580 || Math.abs(t.z) > 580 || t.y > 120 || t.y < -10) {
          crate.body.setTranslation(
            {
              x: THREE.MathUtils.clamp(t.x, -560, 560),
              y: Math.max(2.6, Math.min(100, t.y)),
              z: THREE.MathUtils.clamp(t.z, -560, 560),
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
          if (this.enteringVehicleTimer > 0) {
            this.enteringVehicleTimer -= dt;
            this.player.anim.update(dt);
            this.player.rig.updateProceduralDetails(dt, elapsed, false);
            if (this.enteringVehicleTimer <= 0) {
              this.player.setVisible(false);
            }
          } else {
            this.vehicle.getPosition(_vehPos);
            this.player.position.copy(_vehPos);
          }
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

      const activeCityEvt = this.cityDiscovery.activeEvent;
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
        this.worldData.windowMaterials,
        activeCityEvt?.neonBoost ?? 1.0,
        activeCityEvt?.waterShiftHex,
        this.worldData.cityStreamer.matLib.neonMaterials
      );

      this.worldData.terrain.updateLOD(this.cameraCtrl.camera, focusPos);
      this.worldData.cityStreamer.update(dt, elapsed, this.cameraCtrl.camera, focusPos);
      this.worldData.livingCity.update(
        dt,
        elapsed,
        focusPos,
        this.vehicle.getPosition(_vehPos),
        this.reality.realityPlane,
        this.reality.gravityPreset !== 'down'
      );

      // Mobile/GPU Adaptive Performance Guard
      if (!isMenu && !this.renderer.isSoftwareGl && this.loop) {
        this.perfSampleTimer += dt;
        if (this.perfSampleTimer >= 4.0) {
          this.perfSampleTimer = 0;
          if (this.loop.currentFps > 0 && this.loop.currentFps < 26 && this.settings.graphics.quality !== 'low') {
            this.settings.graphics.quality = this.settings.graphics.quality === 'ultra' ? 'high' : 'medium';
            this.settings.graphics.resolutionScale = Math.max(0.7, this.settings.graphics.resolutionScale - 0.12);
            this.applySettings(this.settings);
          }
        }
      }

      if (!isMenu) {
        this.cityDiscovery.update(
          dt,
          elapsed,
          focusPos,
          (loc) => {
            this.missionSystem.credits += loc.rewardCredits;
            this.audio.playMissionChime(false);
            this.showNotification(`Discovered: ${loc.name} (+${loc.rewardCredits} CR)`);
            this.saveCheckpoint();
          },
          (evt) => {
            this.worldData.livingCity.setDroneSpeedBoost(evt?.droneSpeedBoost ?? 1.0);
            this.showNotification(evt ? evt.label : 'Nexora City Grid Nominal');
          }
        );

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

        const activeYaw = this.inVehicle ? this.vehicle.getYaw() : this.player.yaw;
        this.droneCompanion.update(
          dt,
          elapsed,
          focusPos,
          activeYaw,
          this.inVehicle,
          this.cameraCtrl.mode === 'first_person',
          this.reality,
          this.missionSystem,
          this.npcSystem,
          this.inVehicle ? this.vehicle.physics.collider.handle : this.player.collider.handle,
          (poi) => {
            this.audio.playTone3D(this.droneCompanion.position, 640, 0.12);
            this.showNotification(`AURA-7 Scanning: ${poi.name}`);
          },
          (poi, isFirstTime) => {
            if (isFirstTime) {
              this.missionSystem.credits += poi.rewardCredits;
              this.audio.playTone3D(poi.position, 840, 0.2);
              this.showNotification(`Scan Complete: ${poi.name} (+${poi.rewardCredits} CR)`);
              this.saveCheckpoint();
            } else {
              this.audio.playTone3D(poi.position, 720, 0.14);
              this.showNotification(`Telemetry Updated: ${poi.name}`);
            }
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
      discoveredLocations: Array.from(this.cityDiscovery.discoveredIds),
      totalDiscoverableLocations: DISCOVERABLE_LOCATIONS.length,
      activeCityEvent: this.cityDiscovery.activeEvent?.label ?? null,
      droneScan: this.droneCompanion
        ? this.droneCompanion.getHudInfo(activePos)
        : {
            state: 'escort',
            targetName: null,
            targetCategory: null,
            targetDistance: null,
            scanHint: null,
            progress: 0,
            scannedCount: 0,
          },
    });
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (this.phase === 'menu') {
      return;
    }

    if (e.code === 'Escape') {
      e.preventDefault();
      if (this.phase === 'photo') {
        this.exitPhotoMode();
      } else if (this.dialogue) {
        this.closeDialogue();
      } else if (this.phase === 'playing') {
        this.setPhase('paused');
      } else if (this.phase === 'paused') {
        this.setPhase('playing');
      }
      return;
    }

    if (this.phase === 'photo') {
      switch (e.code) {
        case 'KeyP':
          if (!e.repeat) this.exitPhotoMode();
          return;
        case 'KeyW':
        case 'ArrowUp':
          this.input.forward = true;
          return;
        case 'KeyS':
        case 'ArrowDown':
          this.input.backward = true;
          return;
        case 'KeyA':
        case 'ArrowLeft':
          this.input.left = true;
          return;
        case 'KeyD':
        case 'ArrowRight':
          this.input.right = true;
          return;
        case 'KeyE':
          this.photoElevateUp = true;
          return;
        case 'KeyQ':
          this.photoElevateDown = true;
          return;
        case 'ShiftLeft':
        case 'ShiftRight':
          this.input.sprint = true;
          return;
      }
      return;
    }

    if (this.phase !== 'playing') return;

    switch (e.code) {
      case 'KeyP':
        if (!e.repeat && !this.dialogue) {
          this.enterPhotoMode();
        }
        break;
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
      case 'KeyX':
        if (!e.repeat && !this.dialogue) this.triggerDroneScan();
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
      case 'KeyE':
        this.photoElevateUp = false;
        break;
      case 'KeyQ':
        this.photoElevateDown = false;
        break;
      case 'Space':
        this.input.handbrake = false;
        break;
    }
  };

  private onMouseDown = (e: MouseEvent): void => {
    if ((this.phase !== 'playing' && this.phase !== 'photo') || this.dialogue) return;
    if (e.target !== this.renderer.renderer.domElement) return;
    this.audio.init();
    if (e.button === 2 && this.phase === 'playing') {
      this.triggerRealityEdit();
      return;
    }
    this.isPointerDown = true;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.pointerDownX = e.clientX;
    this.pointerDownY = e.clientY;
  };

  private onContextMenu = (e: MouseEvent): void => {
    if (e.target === this.renderer.renderer.domElement) {
      e.preventDefault();
    }
  };

  private onMouseMove = (e: MouseEvent): void => {
    if (this.phase !== 'playing' && this.phase !== 'photo') return;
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

  private onMouseUp = (e: MouseEvent): void => {
    if (this.isPointerDown && this.phase === 'photo' && e.target === this.renderer.renderer.domElement) {
      const moved = Math.hypot(e.clientX - this.pointerDownX, e.clientY - this.pointerDownY);
      if (moved < 5) {
        this.autofocusAtScreenPoint(e.clientX, e.clientY);
      }
    }
    this.isPointerDown = false;
  };

  private onWheel = (e: WheelEvent): void => {
    if (this.phase !== 'playing' && this.phase !== 'photo') return;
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
    this.photoElevateUp = false;
    this.photoElevateDown = false;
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

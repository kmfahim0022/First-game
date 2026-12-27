import * as THREE from 'three';

export type GraphicsQuality = 'low' | 'medium' | 'high' | 'ultra';
export type WeatherType = 'clear' | 'cloudy' | 'rain' | 'heavy_rain' | 'fog';
export type CameraMode = 'third_person' | 'first_person' | 'vehicle' | 'cinematic';
export type GamePhase = 'loading' | 'menu' | 'character_select' | 'playing' | 'paused' | 'photo';

export type CharacterGender = 'male' | 'female';
export type HairStyleId = 'short_crop' | 'swept_tech' | 'shoulder_wave' | 'high_ponytail' | 'buzz_taper' | 'cyber_bob';
export type TopStyleId = 'tech_jacket' | 'tactical_vest' | 'hoodie' | 'fitted_tee';
export type PantsStyleId = 'cargo_slim' | 'athletic_jogger' | 'denim_straight';
export type ShoeStyleId = 'aero_sneakers' | 'urban_boots' | 'low_trainers';
export type AccessoryId = 'none' | 'visor_glasses' | 'tech_headphones' | 'comm_earpiece' | 'messenger_pack';
export type SkinFinish = 'natural' | 'warm_satin' | 'matte';

export interface CharacterCustomization {
  gender: CharacterGender;
  hairStyle: HairStyleId;
  hairColor: number;
  eyeColor: number;
  skinColor: number;
  skinFinish: SkinFinish;
  topStyle: TopStyleId;
  shirtColor: number;
  jacketColor: number;
  pantsStyle: PantsStyleId;
  pantsColor: number;
  shoeStyle: ShoeStyleId;
  shoeColor: number;
  accessory: AccessoryId;
}

export type PhotoFilterPreset =
  | 'none'
  | 'parallax_cyan'
  | 'cinema_teal_orange'
  | 'noir_mono'
  | 'golden_analog'
  | 'cyber_neon'
  | 'bleach_bypass'
  | 'dream_bloom';

export interface PhotoModeSettings {
  dofEnabled: boolean;
  focusDistance: number;
  aperture: number; // 0..1 UI scale (0 = crisp f/16, 1 = ultra shallow f/1.4)
  maxBlur: number; // 0.004..0.032
  filter: PhotoFilterPreset;
  filterIntensity: number; // 0..1
  exposure: number; // -1..1 EV
  contrast: number; // 0.7..1.45
  saturation: number; // 0..1.75
  vignette: number; // 0..0.9
  grain: number; // 0..0.35
  chromaticAberration: number; // 0..1
  fov: number; // 20..95
  rollDeg: number; // -45..45
  showGrid: boolean;
  freezeTime: boolean;
}

export interface CapturedPhoto {
  id: string;
  dataUrl: string;
  timestamp: number;
  filter: PhotoFilterPreset;
  district: string;
  width: number;
  height: number;
}

export type RealityMechanic =
  | 'spatial_fold'
  | 'gravity'
  | 'duplication'
  | 'compression'
  | 'causality';

export type RealityPlane = 'A' | 'B';

export type GravityPreset = 'down' | 'north' | 'east' | 'west' | 'south' | 'up';

export interface GraphicsSettings {
  quality: GraphicsQuality;
  resolutionScale: number;
  shadows: boolean;
  postProcessing: boolean;
  fov: number;
}

export interface AudioSettings {
  masterVolume: number;
  sfxVolume: number;
  ambientVolume: number;
  muted: boolean;
}

export interface ControlSettings {
  mouseSensitivity: number;
  invertY: boolean;
  touchControls: boolean;
}

export interface GameSettings {
  graphics: GraphicsSettings;
  audio: AudioSettings;
  controls: ControlSettings;
  timeOfDay: number; // 0..24 hours
  autoCycleTime: boolean;
  weather: WeatherType;
}

export interface InventoryItem {
  id: string;
  name: string;
  description: string;
  quantity: number;
  category: 'courier' | 'tool' | 'collectible';
}

export interface MissionObjective {
  id: string;
  description: string;
  targetPosition: { x: number; y: number; z: number };
  radius: number;
  type: 'reach' | 'deliver' | 'talk' | 'collect' | 'drive' | 'parallax';
  completed: boolean;
}

export interface Mission {
  id: string;
  title: string;
  summary: string;
  rewardCredits: number;
  objectives: MissionObjective[];
  currentObjectiveIndex: number;
  completed: boolean;
}

export interface DialogueState {
  npcName: string;
  npcRole: string;
  lines: string[];
  currentLine: number;
}

export interface InteractPrompt {
  label: string;
  actionHint: string;
  distance: number;
}

export interface ParallaxTargetInfo {
  id: string;
  label: string;
  mechanic: RealityMechanic;
  hint: string;
  active: boolean;
}

export type DroneState = 'escort' | 'approaching' | 'scanning' | 'complete';

export interface DroneScanInfo {
  state: DroneState;
  targetName: string | null;
  targetCategory: 'landmark' | 'anomaly' | 'collectible' | 'npc' | 'mission' | null;
  targetDistance: number | null;
  scanHint: string | null;
  progress: number; // 0..1
  scannedCount: number;
}

export interface HUDState {
  phase: GamePhase;
  fps: number;
  credits: number;
  stamina: number;
  health: number;
  inVehicle: boolean;
  vehicleSpeedKmh: number;
  vehicleGear: string;
  vehicleRpmRatio: number;
  cameraMode: CameraMode;
  weather: WeatherType;
  timeOfDay: number;
  activeMechanic: RealityMechanic;
  realityPlane: RealityPlane;
  gravityPreset: GravityPreset;
  spatialFoldCount: number;
  compressionCount: number;
  causalityRewinds: number;
  parallaxTarget: ParallaxTargetInfo | null;
  playerFloor: number;
  activeMission: Mission | null;
  completedMissionsCount: number;
  totalMissionsCount: number;
  inventory: InventoryItem[];
  interactPrompt: InteractPrompt | null;
  dialogue: DialogueState | null;
  playerPos: { x: number; y: number; z: number };
  playerYaw: number;
  checkpointSavedAt: number | null;
  notification: string | null;
  discoveredLocations: string[];
  totalDiscoverableLocations: number;
  activeCityEvent: string | null;
  droneScan: DroneScanInfo;
}

export interface SaveGameData {
  version: number;
  timestamp: number;
  playerPosition: [number, number, number];
  playerYaw: number;
  vehiclePosition: [number, number, number];
  vehicleYaw: number;
  inVehicle: boolean;
  credits: number;
  currentMissionIndex: number;
  currentObjectiveIndex: number;
  completedMissionIds: string[];
  inventory: InventoryItem[];
  timeOfDay: number;
  weather: WeatherType;
  realityPlane?: RealityPlane;
  gravityPreset?: GravityPreset;
  discoveredLocations?: string[];
  character?: CharacterCustomization;
}

export interface InputState {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  sprint: boolean;
  jumpJustPressed: boolean;
  interactJustPressed: boolean;
  cameraToggleJustPressed: boolean;
  handbrake: boolean;
  sitJustPressed: boolean;
  lookDeltaX: number;
  lookDeltaY: number;
  zoomDelta: number;
  joystickX: number;
  joystickY: number;
}

export interface TerrainSampler {
  getHeightAt(x: number, z: number): number;
  getNormalAt(x: number, z: number, out?: THREE.Vector3): THREE.Vector3;
  isOnRoad(x: number, z: number): boolean;
  getWaterLevel(): number;
}

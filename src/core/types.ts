import * as THREE from 'three';

export type GraphicsQuality = 'low' | 'medium' | 'high' | 'ultra';
export type WeatherType = 'clear' | 'cloudy' | 'rain' | 'heavy_rain' | 'fog';
export type CameraMode = 'third_person' | 'first_person' | 'vehicle' | 'cinematic';
export type GamePhase = 'loading' | 'menu' | 'playing' | 'paused';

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

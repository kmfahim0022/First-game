import { useEffect, useRef, useState } from 'react';
import { Game } from './core/Game';
import {
  CapturedPhoto,
  CharacterCustomization,
  GamePhase,
  GameSettings,
  HUDState,
  PhotoModeSettings,
} from './core/types';
import { DEFAULT_PHOTO_SETTINGS } from './core/PhotoFilterShader';
import { DEFAULT_MALE_CHARACTER } from './characters/CharacterPresets';
import { SaveSystem } from './gameplay/SaveSystem';
import { MainMenu } from './ui/MainMenu';
import { CharacterSelectModal } from './ui/CharacterSelectModal';
import { HUD } from './ui/HUD';
import { ModalTab, SettingsModal } from './ui/Settings';
import { MCPLabOverlay } from './ui/MCPLabOverlay';
import { PhotoModePanel } from './ui/PhotoModePanel';
import { getDistrictAt, NEXORA_DISTRICT_NAMES } from './world/CityBlueprint';

const INITIAL_HUD: HUDState = {
  phase: 'loading',
  fps: 60,
  credits: 250,
  stamina: 100,
  health: 100,
  inVehicle: false,
  vehicleSpeedKmh: 0,
  vehicleGear: 'N',
  vehicleRpmRatio: 0,
  cameraMode: 'third_person',
  weather: 'clear',
  timeOfDay: 10.5,
  activeMission: null,
  completedMissionsCount: 0,
  totalMissionsCount: 3,
  inventory: [],
  interactPrompt: null,
  dialogue: null,
  playerPos: { x: -18, y: 2, z: 12 },
  playerYaw: 0,
  playerFloor: 1,
  checkpointSavedAt: null,
  notification: null,
  activeMechanic: 'spatial_fold',
  realityPlane: 'A',
  gravityPreset: 'down',
  spatialFoldCount: 0,
  compressionCount: 0,
  causalityRewinds: 0,
  parallaxTarget: null,
  discoveredLocations: [],
  totalDiscoverableLocations: 10,
  activeCityEvent: null,
  droneScan: {
    state: 'escort',
    targetName: null,
    targetCategory: null,
    targetDistance: null,
    scanHint: null,
    progress: 0,
    scannedCount: 0,
  },
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const gameRef = useRef<Game | null>(null);

  const [hud, setHud] = useState<HUDState>(INITIAL_HUD);
  const [phase, setPhase] = useState<GamePhase>('loading');
  const [settings, setSettings] = useState<GameSettings>({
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
  });
  const [modalOpen, setModalOpen] = useState(false);
  const [modalTab, setModalTab] = useState<ModalTab>('missions');
  const [hasSave, setHasSave] = useState<boolean>(() => SaveSystem.hasSave());
  const [characterProfile, setCharacterProfile] = useState<CharacterCustomization>(
    () => SaveSystem.loadCharacterProfile() ?? { ...DEFAULT_MALE_CHARACTER }
  );
  const [photoSettings, setPhotoSettings] = useState<PhotoModeSettings>({ ...DEFAULT_PHOTO_SETTINGS });
  const [capturedPhotos, setCapturedPhotos] = useState<CapturedPhoto[]>([]);
  const [labOpen, setLabOpen] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('lab') === 'mcp';
  });

  useEffect(() => {
    if (labOpen) return;
    const container = mountRef.current;
    if (!container) return;

    setPhase('loading');
    const game = new Game(
      container,
      (nextHud) => setHud(nextHud),
      (nextPhase) => {
        setPhase(nextPhase);
        if (nextPhase === 'paused') {
          setModalTab('missions');
          setModalOpen(true);
        } else if (nextPhase === 'playing' || nextPhase === 'photo') {
          setModalOpen(false);
        }
      },
      {
        onSettings: (nextPhotoSettings) => setPhotoSettings(nextPhotoSettings),
        onPhotos: (photos, nextPhotoSettings) => {
          setCapturedPhotos(photos);
          setPhotoSettings(nextPhotoSettings);
        },
      }
    );
    gameRef.current = game;
    setSettings({ ...game.settings });

    void game.init();

    return () => {
      game.dispose();
      gameRef.current = null;
    };
  }, [labOpen]);

  const handleUpdateSettings = (next: GameSettings) => {
    setSettings(next);
    gameRef.current?.applySettings(next);
  };

  const handleSaveCheckpoint = () => {
    gameRef.current?.saveCheckpoint();
    setHasSave(SaveSystem.hasSave());
  };

  const handleLoadCheckpoint = () => {
    gameRef.current?.continueSavedGame();
    setModalOpen(false);
  };

  const openPauseTab = (tab: ModalTab) => {
    setModalTab(tab);
    if (phase === 'playing') {
      gameRef.current?.setPhase('paused');
    }
    setModalOpen(true);
  };

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-slate-950">
      {/* Isolated WebGL Canvas Mount */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {/* Loading Screen */}
      {!labOpen && phase === 'loading' && (
        <div className="fixed inset-0 z-40 flex flex-col items-center justify-center bg-slate-950 text-slate-100 p-6">
          <div className="font-display font-bold text-3xl tracking-widest text-cyan-400 mb-3">
            WEBCITY
          </div>
          <div className="text-xs font-mono-tabular text-slate-400">
            NEXORA CITY · Loading open-world districts, elevated skyways &amp; reality shaders...
          </div>
        </div>
      )}

      {/* Main Title Screen */}
      {!labOpen && phase === 'menu' && !modalOpen && (
        <MainMenu
          hasSavedGame={hasSave}
          selectedGender={characterProfile.gender}
          onStartNew={() => {
            gameRef.current?.setPhase('character_select');
          }}
          onContinue={handleLoadCheckpoint}
          onOpenCharacterSelect={() => {
            gameRef.current?.setPhase('character_select');
          }}
          onOpenSettings={() => {
            setModalTab('graphics');
            setModalOpen(true);
          }}
          onOpenMcpLab={() => setLabOpen(true)}
        />
      )}

      {/* Interactive 3D Character Selection & Customization Studio */}
      {!labOpen && phase === 'character_select' && (
        <CharacterSelectModal
          initialProfile={characterProfile}
          onConfirmCharacter={(next) => {
            setCharacterProfile(next);
            gameRef.current?.setCharacterCustomization(next, true);
          }}
          onEnterWorld={(next) => {
            setCharacterProfile(next);
            gameRef.current?.enterWorldFromCharacterSelect(next);
          }}
          onBack={() => {
            gameRef.current?.setPhase('menu');
          }}
        />
      )}

      {labOpen && <MCPLabOverlay onExit={() => setLabOpen(false)} />}

      {/* Active Gameplay HUD */}
      {(phase === 'playing' || (phase === 'paused' && !modalOpen)) && (
        <HUD
          hud={hud}
          touchEnabled={settings.controls.touchControls}
          isMuted={settings.audio.muted}
          onPause={() => openPauseTab('missions')}
          onOpenInventory={() => openPauseTab('inventory')}
          onOpenMap={() => openPauseTab('missions')}
          onToggleMute={() =>
            handleUpdateSettings({
              ...settings,
              audio: { ...settings.audio, muted: !settings.audio.muted },
            })
          }
          onCycleWeather={() => {
            const next = gameRef.current?.cycleWeather();
            if (next) {
              setSettings((prev) => ({ ...prev, weather: next }));
            }
          }}
          onSelectMechanic={(m) => gameRef.current?.selectMechanic(m)}
          onTriggerReality={() => gameRef.current?.triggerRealityEdit()}
          onResetGravity={() => gameRef.current?.resetGravity()}
          onToggleCamera={() => gameRef.current?.triggerTouchButton('camera')}
          onOpenPhotoMode={() => gameRef.current?.enterPhotoMode()}
          onTriggerDroneScan={() => gameRef.current?.triggerDroneScan()}
          onAdvanceDialogue={() => gameRef.current?.advanceDialogue()}
          onCloseDialogue={() => gameRef.current?.closeDialogue()}
          onTouchJoystick={(x, y) => gameRef.current?.setTouchJoystick(x, y)}
          onTouchButton={(btn) => gameRef.current?.triggerTouchButton(btn)}
          onTouchLook={(dx, dy) => gameRef.current?.addTouchLookDelta(dx, dy)}
        />
      )}

      {/* Photo Mode Studio Overlay */}
      {!labOpen && phase === 'photo' && (
        <PhotoModePanel
          settings={photoSettings}
          photos={capturedPhotos}
          districtLabel={NEXORA_DISTRICT_NAMES[getDistrictAt(hud.playerPos.x, hud.playerPos.z)]}
          onChangeSettings={(next) => gameRef.current?.updatePhotoSettings(next)}
          onAutofocusSubject={() => gameRef.current?.autofocusSubject() ?? photoSettings.focusDistance}
          onAutofocusPoint={(cx, cy) => gameRef.current?.autofocusAtScreenPoint(cx, cy) ?? null}
          onTouchLook={(dx, dy) => gameRef.current?.addTouchLookDelta(dx, dy)}
          onResetCamera={() => gameRef.current?.resetPhotoCamera()}
          onCapture={() =>
            gameRef.current?.capturePhoto(NEXORA_DISTRICT_NAMES[getDistrictAt(hud.playerPos.x, hud.playerPos.z)])
          }
          onDeletePhoto={(id) => gameRef.current?.deleteCapturedPhoto(id)}
          onExit={() => gameRef.current?.exitPhotoMode()}
        />
      )}

      {/* Pause / Settings / Map / Inventory Modal */}
      {modalOpen && (
        <SettingsModal
          initialTab={modalTab}
          isPlaying={phase === 'playing' || phase === 'paused'}
          hud={hud}
          settings={settings}
          hasSavedGame={hasSave}
          onUpdateSettings={handleUpdateSettings}
          onSaveCheckpoint={handleSaveCheckpoint}
          onLoadCheckpoint={handleLoadCheckpoint}
          onReturnToMenu={() => {
            setModalOpen(false);
            gameRef.current?.setPhase('menu');
          }}
          onClose={() => {
            setModalOpen(false);
            if (phase === 'paused') {
              gameRef.current?.setPhase('playing');
            }
          }}
        />
      )}
    </div>
  );
}

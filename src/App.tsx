import { useEffect, useRef, useState } from 'react';
import { Game } from './core/Game';
import { GamePhase, GameSettings, HUDState } from './core/types';
import { SaveSystem } from './gameplay/SaveSystem';
import { MainMenu } from './ui/MainMenu';
import { HUD } from './ui/HUD';
import { ModalTab, SettingsModal } from './ui/Settings';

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

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const game = new Game(
      container,
      (nextHud) => setHud(nextHud),
      (nextPhase) => {
        setPhase(nextPhase);
        if (nextPhase === 'paused') {
          setModalTab('missions');
          setModalOpen(true);
        } else if (nextPhase === 'playing') {
          setModalOpen(false);
        }
      }
    );
    gameRef.current = game;
    setSettings({ ...game.settings });

    void game.init();

    return () => {
      game.dispose();
      gameRef.current = null;
    };
  }, []);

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
      {phase === 'loading' && (
        <div className="fixed inset-0 z-40 flex flex-col items-center justify-center bg-slate-950 text-slate-100 p-6">
          <div className="font-display font-bold text-3xl tracking-widest text-cyan-400 mb-3">
            PARALLAX
          </div>
          <div className="text-xs font-mono-tabular text-slate-400">
            Generating modern city, Impossible Building, physics grid &amp; reality shaders...
          </div>
        </div>
      )}

      {/* Main Title Screen */}
      {phase === 'menu' && !modalOpen && (
        <MainMenu
          hasSavedGame={hasSave}
          onStartNew={() => {
            gameRef.current?.startNewGame();
          }}
          onContinue={handleLoadCheckpoint}
          onOpenSettings={() => {
            setModalTab('graphics');
            setModalOpen(true);
          }}
        />
      )}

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
          onAdvanceDialogue={() => gameRef.current?.advanceDialogue()}
          onCloseDialogue={() => gameRef.current?.closeDialogue()}
          onTouchJoystick={(x, y) => gameRef.current?.setTouchJoystick(x, y)}
          onTouchButton={(btn) => gameRef.current?.triggerTouchButton(btn)}
          onTouchLook={(dx, dy) => gameRef.current?.addTouchLookDelta(dx, dy)}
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

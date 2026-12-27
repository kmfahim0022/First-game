import React, { useState } from 'react';
import { X, Save, RotateCcw, Home, CheckCircle2, Circle } from 'lucide-react';
import {
  GameSettings,
  GraphicsQuality,
  HUDState,
  WeatherType,
} from '../core/types';
import { DISCOVERABLE_LOCATIONS } from '../world/CityBlueprint';

export type ModalTab = 'missions' | 'inventory' | 'graphics' | 'world' | 'audio';

interface SettingsModalProps {
  initialTab: ModalTab;
  isPlaying: boolean;
  hud: HUDState;
  settings: GameSettings;
  hasSavedGame: boolean;
  onUpdateSettings: (next: GameSettings) => void;
  onSaveCheckpoint: () => void;
  onLoadCheckpoint: () => void;
  onReturnToMenu: () => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  initialTab,
  isPlaying,
  hud,
  settings,
  hasSavedGame,
  onUpdateSettings,
  onSaveCheckpoint,
  onLoadCheckpoint,
  onReturnToMenu,
  onClose,
}) => {
  const [tab, setTab] = useState<ModalTab>(initialTab);

  const setQuality = (quality: GraphicsQuality) => {
    onUpdateSettings({
      ...settings,
      graphics: {
        ...settings.graphics,
        quality,
        shadows: quality !== 'low',
        postProcessing: quality === 'high' || quality === 'ultra',
      },
    });
  };

  const setWeather = (weather: WeatherType) => {
    onUpdateSettings({ ...settings, weather });
  };

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-slate-950/78">
      <div className="w-full max-w-2xl max-h-[88vh] flex flex-col bg-slate-900 border border-white/15 rounded-xl overflow-hidden text-slate-100">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
          <div>
            <h2 className="font-display font-bold text-lg tracking-wide">
              {isPlaying ? 'Pause & Field Console' : 'Engine Settings'}
            </h2>
            <p className="text-xs text-slate-400">
              {isPlaying
                ? `Coordinates (${Math.round(hud.playerPos.x)}, ${Math.round(hud.playerPos.z)}) · ${hud.credits} CR`
                : 'Configure rendering, audio, and controls'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 flex items-center justify-center rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Strip */}
        <div className="flex items-center gap-1 px-5 py-2.5 border-b border-white/10 overflow-x-auto">
          {(
            [
              ['missions', 'Missions & Map'],
              ['inventory', 'Inventory'],
              ['graphics', 'Graphics'],
              ['world', 'Weather & Time'],
              ['audio', 'Audio & Controls'],
            ] as Array<[ModalTab, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                tab === id
                  ? 'bg-amber-500 text-slate-950 font-semibold'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-5 flex-1">
          {tab === 'missions' && (
            <div className="space-y-4">
              {hud.activeMission ? (
                <div className="bg-slate-950/70 border border-white/10 rounded-lg p-4">
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-display font-bold text-base text-amber-400">
                      {hud.activeMission.title}
                    </span>
                    <span className="text-xs font-mono-tabular text-cyan-400">
                      Reward: {hud.activeMission.rewardCredits} CR
                    </span>
                  </div>
                  <p className="text-xs text-slate-300 mb-3">{hud.activeMission.summary}</p>
                  <div className="space-y-2">
                    {hud.activeMission.objectives.map((o, idx) => (
                      <div key={o.id} className="flex items-center gap-2.5 text-sm">
                        {o.completed ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        ) : (
                          <Circle
                            className={`w-4 h-4 shrink-0 ${
                              idx === hud.activeMission!.currentObjectiveIndex
                                ? 'text-amber-400'
                                : 'text-slate-600'
                            }`}
                          />
                        )}
                        <span className={o.completed ? 'line-through text-slate-500' : 'text-slate-100'}>
                          {o.description}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="bg-slate-950/70 border border-emerald-500/30 rounded-lg p-4 text-sm text-emerald-300">
                  All NEXORA directives are completed. Keep exploring Nexora City, discovering landmarks, or ascending the 30-floor Apex Spire.
                </div>
              )}

              {/* Full Metropolis & Anomaly Sector Map */}
              <div className="bg-slate-950/70 border border-white/10 rounded-lg p-3">
                <div className="text-xs text-slate-400 mb-2 flex justify-between font-mono-tabular">
                  <span>WEBCITY · NEXORA CITY Map (1.28 km)</span>
                  <span>Sites {hud.discoveredLocations.length}/{hud.totalDiscoverableLocations} · FL {hud.playerFloor} · Plane {hud.realityPlane}</span>
                </div>
                <svg viewBox="-480 -440 960 880" className="w-full h-56 bg-slate-950 rounded border border-white/10">
                  {/* District Zones */}
                  <rect x="-135" y="-360" width="250" height="280" fill="#1e293b" fillOpacity="0.45" />
                  <text x="-10" y="-325" textAnchor="middle" fontSize="22" fill="#94a3b8">AETHER SPIRES</text>
                  <rect x="-360" y="-360" width="220" height="280" fill="#0f172a" fillOpacity="0.5" />
                  <text x="-250" y="-325" textAnchor="middle" fontSize="20" fill="#64748b">SYNAPSE TECH</text>
                  <rect x="-360" y="-74" width="275" height="160" fill="#312e81" fillOpacity="0.22" />
                  <text x="-222" y="-38" textAnchor="middle" fontSize="20" fill="#a5b4fc">HELIOS GALLERIA</text>
                  <rect x="-360" y="90" width="260" height="240" fill="#1e3a8a" fillOpacity="0.22" />
                  <text x="-230" y="290" textAnchor="middle" fontSize="20" fill="#93c5fd">UNIV &amp; METRO B1</text>
                  <rect x="-90" y="90" width="270" height="200" fill="#064e3b" fillOpacity="0.32" />
                  <rect x="115" y="-345" width="245" height="265" fill="#451a03" fillOpacity="0.22" />
                  <text x="235" y="-315" textAnchor="middle" fontSize="20" fill="#fcd34d">SKYLINE HABITATS</text>
                  <rect x="105" y="-74" width="300" height="350" fill="#3f3f46" fillOpacity="0.25" />
                  <text x="265" y="45" textAnchor="middle" fontSize="20" fill="#cbd5e1">ORBITAL PORT</text>

                  {/* Canal & Harbor Lake */}
                  <rect x="24" y="-440" width="22" height="880" fill="#0c4a6e" />
                  <ellipse cx="105" cy="190" rx="70" ry="80" fill="#0c4a6e" />
                  <text x="-35" y="205" textAnchor="middle" fontSize="20" fill="#6ee7b7">BIODOME LAKE</text>

                  {/* Major Highways & Arterials */}
                  <rect x="-460" y="-7" width="920" height="14" fill="#475569" />
                  <rect x="-380" y="-157" width="740" height="14" fill="#475569" />
                  <rect x="-380" y="-271" width="740" height="12" fill="#475569" />
                  <rect x="-380" y="144" width="400" height="12" fill="#475569" />
                  <rect x="-380" y="304" width="740" height="12" fill="#475569" />
                  <rect x="-25" y="-430" width="14" height="860" fill="#475569" />
                  <rect x="-157" y="-380" width="14" height="760" fill="#475569" />
                  <rect x="188" y="-350" width="14" height="700" fill="#475569" />

                  {/* Elevated Ring Expressway & Monorail Spine */}
                  <rect x="-215" y="-215" width="430" height="430" fill="none" stroke="#94a3b8" strokeWidth="6" strokeDasharray="12 6" />
                  <line x1="-340" y1="-96" x2="340" y2="-96" stroke="#06b6d4" strokeWidth="5" />

                  {/* Discoverable Landmark Pins */}
                  {DISCOVERABLE_LOCATIONS.map((loc) => {
                    const found = hud.discoveredLocations.includes(loc.id);
                    return (
                      <circle
                        key={loc.id}
                        cx={loc.x}
                        cy={loc.z}
                        r="11"
                        fill={found ? '#10b981' : '#0f172a'}
                        stroke={found ? '#6ee7b7' : '#22d3ee'}
                        strokeWidth="4"
                      />
                    );
                  })}

                  {/* Landmarks & Reality Anomalies */}
                  <rect x="-14" y="-46" width="24" height="24" fill="#6366f1" stroke="#a5b4fc" strokeWidth="3" />
                  <circle cx="34" cy="0" r="14" fill="none" stroke="#c084fc" strokeWidth="4" />
                  <circle cx="-56" cy="24" r="11" fill="none" stroke="#fb7185" strokeWidth="4" />
                  <circle cx="138" cy="-215" r="12" fill="none" stroke="#a855f7" strokeWidth="4" />
                  <circle cx="148" cy="58" r="12" fill="none" stroke="#f43f5e" strokeWidth="4" />
                  <circle cx="-90" cy="-195" r="12" fill="none" stroke="#06b6d4" strokeWidth="4" />

                  {/* Active Objective */}
                  {hud.activeMission &&
                    hud.activeMission.objectives[hud.activeMission.currentObjectiveIndex] && (
                      <circle
                        cx={
                          hud.activeMission.objectives[hud.activeMission.currentObjectiveIndex]
                            .targetPosition.x
                        }
                        cy={
                          hud.activeMission.objectives[hud.activeMission.currentObjectiveIndex]
                            .targetPosition.z
                        }
                        r="16"
                        fill="#f59e0b"
                        stroke="#0f172a"
                        strokeWidth="4"
                      />
                    )}
                  {/* Player */}
                  <circle
                    cx={hud.playerPos.x}
                    cy={hud.playerPos.z}
                    r="14"
                    fill="#38bdf8"
                    stroke="#fff"
                    strokeWidth="5"
                  />
                </svg>
              </div>
            </div>
          )}

          {tab === 'inventory' && (
            <div className="space-y-2.5">
              {hud.inventory.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between bg-slate-950/70 border border-white/10 rounded-lg px-4 py-3"
                >
                  <div>
                    <div className="text-sm font-semibold text-slate-100">{item.name}</div>
                    <div className="text-xs text-slate-400">{item.description}</div>
                  </div>
                  <div className="text-xs font-mono-tabular text-amber-400">x{item.quantity}</div>
                </div>
              ))}
            </div>
          )}

          {tab === 'graphics' && (
            <div className="space-y-4">
              <div>
                <div className="text-xs font-medium text-slate-300 mb-2">Quality Preset</div>
                <div className="grid grid-cols-4 gap-2">
                  {(['low', 'medium', 'high', 'ultra'] as GraphicsQuality[]).map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => setQuality(q)}
                      className={`py-2 rounded-lg text-xs font-semibold capitalize border transition-colors ${
                        settings.graphics.quality === q
                          ? 'bg-amber-500 text-slate-950 border-amber-400'
                          : 'bg-slate-950/60 text-slate-300 border-white/10 hover:bg-slate-800'
                      }`}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>

              <label className="block space-y-1.5">
                <div className="flex justify-between text-xs text-slate-300">
                  <span>Dynamic Resolution Scale</span>
                  <span className="font-mono-tabular">{Math.round(settings.graphics.resolutionScale * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={1.25}
                  step={0.05}
                  value={settings.graphics.resolutionScale}
                  onChange={(e) =>
                    onUpdateSettings({
                      ...settings,
                      graphics: { ...settings.graphics, resolutionScale: Number(e.target.value) },
                    })
                  }
                  className="w-full accent-amber-500"
                />
              </label>

              <label className="block space-y-1.5">
                <div className="flex justify-between text-xs text-slate-300">
                  <span>Field of View (FOV)</span>
                  <span className="font-mono-tabular">{settings.graphics.fov}°</span>
                </div>
                <input
                  type="range"
                  min={50}
                  max={90}
                  step={1}
                  value={settings.graphics.fov}
                  onChange={(e) =>
                    onUpdateSettings({
                      ...settings,
                      graphics: { ...settings.graphics, fov: Number(e.target.value) },
                    })
                  }
                  className="w-full accent-amber-500"
                />
              </label>

              <div className="flex items-center justify-between py-1">
                <span className="text-sm text-slate-200">Dynamic Shadows</span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSettings({
                      ...settings,
                      graphics: { ...settings.graphics, shadows: !settings.graphics.shadows },
                    })
                  }
                  className={`px-3.5 py-1.5 rounded-md text-xs font-semibold ${
                    settings.graphics.shadows ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {settings.graphics.shadows ? 'Enabled' : 'Disabled'}
                </button>
              </div>

              <div className="flex items-center justify-between py-1">
                <span className="text-sm text-slate-200">HDR Bloom Post-Processing</span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSettings({
                      ...settings,
                      graphics: {
                        ...settings.graphics,
                        postProcessing: !settings.graphics.postProcessing,
                      },
                    })
                  }
                  className={`px-3.5 py-1.5 rounded-md text-xs font-semibold ${
                    settings.graphics.postProcessing
                      ? 'bg-emerald-500 text-slate-950'
                      : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {settings.graphics.postProcessing ? 'Enabled' : 'Disabled'}
                </button>
              </div>
            </div>
          )}

          {tab === 'world' && (
            <div className="space-y-4">
              <div>
                <div className="text-xs font-medium text-slate-300 mb-2">Weather Preset</div>
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                  {(
                    [
                      ['clear', 'Clear'],
                      ['cloudy', 'Cloudy'],
                      ['rain', 'Rain'],
                      ['heavy_rain', 'Heavy Rain'],
                      ['fog', 'Dense Fog'],
                    ] as Array<[WeatherType, string]>
                  ).map(([w, label]) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => setWeather(w)}
                      className={`py-2 px-2 rounded-lg text-xs font-semibold border transition-colors ${
                        settings.weather === w
                          ? 'bg-cyan-500 text-slate-950 border-cyan-400'
                          : 'bg-slate-950/60 text-slate-300 border-white/10 hover:bg-slate-800'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <label className="block space-y-1.5">
                <div className="flex justify-between text-xs text-slate-300">
                  <span>Time of Day</span>
                  <span className="font-mono-tabular">{settings.timeOfDay.toFixed(1)}h</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={23.9}
                  step={0.1}
                  value={settings.timeOfDay}
                  onChange={(e) =>
                    onUpdateSettings({ ...settings, timeOfDay: Number(e.target.value) })
                  }
                  className="w-full accent-amber-500"
                />
              </label>

              <div className="flex items-center justify-between py-1">
                <span className="text-sm text-slate-200">Auto Day-Night Cycle</span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSettings({ ...settings, autoCycleTime: !settings.autoCycleTime })
                  }
                  className={`px-3.5 py-1.5 rounded-md text-xs font-semibold ${
                    settings.autoCycleTime ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {settings.autoCycleTime ? 'Running' : 'Manual'}
                </button>
              </div>
            </div>
          )}

          {tab === 'audio' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between py-1">
                <span className="text-sm text-slate-200">Mute All Audio</span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSettings({
                      ...settings,
                      audio: { ...settings.audio, muted: !settings.audio.muted },
                    })
                  }
                  className={`px-3.5 py-1.5 rounded-md text-xs font-semibold ${
                    settings.audio.muted ? 'bg-rose-500 text-white' : 'bg-emerald-500 text-slate-950'
                  }`}
                >
                  {settings.audio.muted ? 'Muted' : 'Active'}
                </button>
              </div>

              {(
                [
                  ['masterVolume', 'Master Volume'],
                  ['sfxVolume', 'SFX & Vehicle Engine'],
                  ['ambientVolume', 'Rain & Wind Ambience'],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="block space-y-1.5">
                  <div className="flex justify-between text-xs text-slate-300">
                    <span>{label}</span>
                    <span className="font-mono-tabular">{Math.round(settings.audio[key] * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={settings.audio[key]}
                    onChange={(e) =>
                      onUpdateSettings({
                        ...settings,
                        audio: { ...settings.audio, [key]: Number(e.target.value) },
                      })
                    }
                    className="w-full accent-amber-500"
                  />
                </label>
              ))}

              <label className="block space-y-1.5">
                <div className="flex justify-between text-xs text-slate-300">
                  <span>Camera Look Sensitivity</span>
                  <span className="font-mono-tabular">{settings.controls.mouseSensitivity.toFixed(1)}x</span>
                </div>
                <input
                  type="range"
                  min={0.3}
                  max={2.5}
                  step={0.1}
                  value={settings.controls.mouseSensitivity}
                  onChange={(e) =>
                    onUpdateSettings({
                      ...settings,
                      controls: { ...settings.controls, mouseSensitivity: Number(e.target.value) },
                    })
                  }
                  className="w-full accent-amber-500"
                />
              </label>

              <div className="flex items-center justify-between py-1">
                <span className="text-sm text-slate-200">On-Screen Touch Controls (Android/Mobile)</span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSettings({
                      ...settings,
                      controls: {
                        ...settings.controls,
                        touchControls: !settings.controls.touchControls,
                      },
                    })
                  }
                  className={`px-3.5 py-1.5 rounded-md text-xs font-semibold ${
                    settings.controls.touchControls
                      ? 'bg-amber-500 text-slate-950'
                      : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {settings.controls.touchControls ? 'Shown' : 'Hidden'}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 border-t border-white/10 bg-slate-950/60">
          <div className="flex flex-wrap items-center gap-2">
            {isPlaying && (
              <button
                type="button"
                onClick={onSaveCheckpoint}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-100"
              >
                <Save className="w-3.5 h-3.5 text-amber-400" />
                <span>Save Checkpoint</span>
              </button>
            )}
            {hasSavedGame && (
              <button
                type="button"
                onClick={onLoadCheckpoint}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-100"
              >
                <RotateCcw className="w-3.5 h-3.5 text-cyan-400" />
                <span>Load Save</span>
              </button>
            )}
            {isPlaying && (
              <button
                type="button"
                onClick={onReturnToMenu}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-300"
              >
                <Home className="w-3.5 h-3.5" />
                <span>Title Screen</span>
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold"
          >
            {isPlaying ? 'Resume Game' : 'Done'}
          </button>
        </div>
      </div>
    </div>
  );
};

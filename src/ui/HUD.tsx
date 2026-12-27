import React, { useRef, useState } from 'react';
import {
  Aperture,
  Camera,
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  Compass,
  Copy,
  FoldHorizontal,
  History,
  Maximize2,
  Menu,
  Orbit,
  Package,
  Radar,
  RotateCcw,
  Sun,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { HUDState, RealityMechanic, WeatherType } from '../core/types';
import { getDistrictAt, NEXORA_DISTRICT_NAMES } from '../world/CityBlueprint';

interface HUDProps {
  hud: HUDState;
  touchEnabled: boolean;
  isMuted: boolean;
  onPause: () => void;
  onOpenInventory: () => void;
  onOpenMap: () => void;
  onToggleMute: () => void;
  onCycleWeather: () => void;
  onSelectMechanic: (m: RealityMechanic) => void;
  onTriggerReality: () => void;
  onResetGravity: () => void;
  onToggleCamera: () => void;
  onOpenPhotoMode: () => void;
  onTriggerDroneScan: () => void;
  onAdvanceDialogue: () => void;
  onCloseDialogue: () => void;
  onTouchJoystick: (x: number, y: number) => void;
  onTouchButton: (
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
  ) => void;
  onTouchLook: (dx: number, dy: number) => void;
}

const WEATHER_SHORT: Record<WeatherType, string> = {
  clear: 'Clear',
  cloudy: 'Cloudy',
  rain: 'Rain',
  heavy_rain: 'Storm',
  fog: 'Fog',
};

const MECHANICS: Array<{
  id: RealityMechanic;
  keyNum: string;
  label: string;
  activeCls: string;
}> = [
  { id: 'spatial_fold', keyNum: '1', label: 'Fold Space', activeCls: 'bg-cyan-500 text-slate-950 border-cyan-300' },
  { id: 'gravity', keyNum: '2', label: 'Gravity', activeCls: 'bg-amber-500 text-slate-950 border-amber-300' },
  { id: 'duplication', keyNum: '3', label: 'Reality A/B', activeCls: 'bg-purple-500 text-white border-purple-300' },
  { id: 'compression', keyNum: '4', label: 'Compress', activeCls: 'bg-emerald-500 text-slate-950 border-emerald-300' },
  { id: 'causality', keyNum: '5', label: 'Causality', activeCls: 'bg-rose-500 text-white border-rose-300' },
];

function MechanicIcon({ id, className = 'w-4 h-4' }: { id: RealityMechanic; className?: string }) {
  if (id === 'spatial_fold') return <FoldHorizontal className={className} />;
  if (id === 'gravity') return <Orbit className={className} />;
  if (id === 'duplication') return <Copy className={className} />;
  if (id === 'compression') return <Maximize2 className={className} />;
  return <History className={className} />;
}

function WeatherIcon({ weather, className = 'w-3.5 h-3.5' }: { weather: WeatherType; className?: string }) {
  if (weather === 'heavy_rain') return <CloudLightning className={`${className} text-sky-300`} />;
  if (weather === 'rain') return <CloudRain className={`${className} text-cyan-400`} />;
  if (weather === 'cloudy') return <Cloud className={`${className} text-slate-300`} />;
  if (weather === 'fog') return <CloudFog className={`${className} text-slate-300`} />;
  return <Sun className={`${className} text-amber-400`} />;
}

function formatClock(hours: number): string {
  const h = Math.floor(hours) % 24;
  const m = Math.floor((hours - Math.floor(hours)) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export const HUD: React.FC<HUDProps> = ({
  hud,
  touchEnabled,
  isMuted,
  onPause,
  onOpenInventory,
  onOpenMap,
  onToggleMute,
  onCycleWeather,
  onSelectMechanic,
  onTriggerReality,
  onResetGravity,
  onToggleCamera,
  onOpenPhotoMode,
  onTriggerDroneScan,
  onAdvanceDialogue,
  onCloseDialogue,
  onTouchJoystick,
  onTouchButton,
  onTouchLook,
}) => {
  const [joyOffset, setJoyOffset] = useState({ x: 0, y: 0 });
  const joyTouchId = useRef<number | null>(null);
  const joyCenter = useRef({ x: 0, y: 0 });
  const lookTouchId = useRef<number | null>(null);
  const lookLast = useRef({ x: 0, y: 0 });

  const activeObj = hud.activeMission
    ? hud.activeMission.objectives[hud.activeMission.currentObjectiveIndex]
    : null;

  const mapScale = 0.22;
  const toMapX = (wx: number) => 56 + (wx - hud.playerPos.x) * mapScale;
  const toMapY = (wz: number) => 56 + (wz - hud.playerPos.z) * mapScale;
  const districtLabel = NEXORA_DISTRICT_NAMES[getDistrictAt(hud.playerPos.x, hud.playerPos.z)];

  const handleJoyStart = (e: React.TouchEvent<HTMLDivElement>) => {
    const t = e.changedTouches[0];
    if (!t) return;
    const rect = e.currentTarget.getBoundingClientRect();
    joyTouchId.current = t.identifier;
    joyCenter.current = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  };

  const handleJoyMove = (e: React.TouchEvent<HTMLDivElement>) => {
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === joyTouchId.current) {
        const dx = t.clientX - joyCenter.current.x;
        const dy = t.clientY - joyCenter.current.y;
        const maxR = 40;
        const dist = Math.hypot(dx, dy);
        const clamped = dist > maxR ? maxR / dist : 1;
        const nx = (dx * clamped) / maxR;
        const ny = (dy * clamped) / maxR;
        setJoyOffset({ x: nx * maxR, y: ny * maxR });
        onTouchJoystick(nx, -ny);
      }
    }
  };

  const handleJoyEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === joyTouchId.current) {
        joyTouchId.current = null;
        setJoyOffset({ x: 0, y: 0 });
        onTouchJoystick(0, 0);
      }
    }
  };

  const handleLookStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    const t = e.changedTouches[0];
    if (!t) return;
    lookTouchId.current = t.identifier;
    lookLast.current = { x: t.clientX, y: t.clientY };
  };

  const handleLookMove = (e: React.TouchEvent<HTMLDivElement>) => {
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === lookTouchId.current) {
        const dx = t.clientX - lookLast.current.x;
        const dy = t.clientY - lookLast.current.y;
        lookLast.current = { x: t.clientX, y: t.clientY };
        onTouchLook(dx * 1.4, dy * 1.4);
      }
    }
  };

  const handleLookEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === lookTouchId.current) {
        lookTouchId.current = null;
      }
    }
  };

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-3 md:p-5">
      {/* Subtle Precision Crosshair in First-Person */}
      {hud.cameraMode === 'first_person' && !hud.inVehicle && !hud.dialogue && (
        <div className="fixed inset-0 flex items-center justify-center pointer-events-none">
          <div className="w-5 h-5 flex items-center justify-center">
            <div className="w-1.5 h-1.5 rounded-full bg-cyan-300 border border-slate-950" />
          </div>
        </div>
      )}

      {/* Touch Camera Look Zone */}
      {touchEnabled && !hud.dialogue && (
        <div
          className="fixed top-16 right-0 bottom-36 left-1/3 pointer-events-auto"
          onTouchStart={handleLookStart}
          onTouchMove={handleLookMove}
          onTouchEnd={handleLookEnd}
          onTouchCancel={handleLookEnd}
        />
      )}

      {/* TOP PERIMETER BAR */}
      <div className="flex items-start justify-between gap-4">
        {/* Top-Left: Mission Tracker, Discoveries & Reality State */}
        <div className="max-w-xs bg-slate-950/90 border border-white/12 rounded-lg px-3.5 py-2.5">
          <div className="flex items-center flex-wrap gap-2 text-xs text-slate-300 font-mono-tabular mb-1">
            <span className="text-cyan-300 font-semibold">REALITY {hud.realityPlane}</span>
            <span>·</span>
            <span className="text-amber-300">G: {hud.gravityPreset.toUpperCase()}</span>
            <span>·</span>
            <span className="text-slate-200">{districtLabel}</span>
            {hud.playerFloor > 1 && (
              <>
                <span>·</span>
                <span className="text-emerald-300">FL {hud.playerFloor}/30</span>
              </>
            )}
          </div>
          {hud.activeMission && activeObj ? (
            <div>
              <div className="font-display font-semibold text-sm text-slate-100 leading-tight">
                {hud.activeMission.title}
              </div>
              <div className="text-xs text-cyan-300 mt-0.5 leading-snug">
                {activeObj.description}
              </div>
            </div>
          ) : (
            <div className="text-xs text-emerald-400 font-medium">
              Free Roam · Nexora City ({hud.credits} CR)
            </div>
          )}
          <div className="flex items-center justify-between gap-2 mt-1.5 pt-1.5 border-t border-white/10 text-[11px] font-mono-tabular text-slate-400">
            <span>Sites {hud.discoveredLocations.length}/{hud.totalDiscoverableLocations}</span>
            <span>{hud.credits} CR</span>
          </div>
          {hud.activeCityEvent && (
            <div className="mt-1 text-[11px] font-medium text-cyan-300 truncate">
              {hud.activeCityEvent}
            </div>
          )}

          {/* AURA-7 Drone Companion Telemetry */}
          <div className="mt-1.5 pt-1.5 border-t border-white/10 flex items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-[11px] font-mono-tabular">
                <Radar className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                <span className="text-cyan-300 font-semibold">AURA-7</span>
                <span className="text-slate-400 truncate">
                  {hud.droneScan.state === 'scanning'
                    ? `Scan ${Math.round(hud.droneScan.progress * 100)}%`
                    : hud.droneScan.state === 'approaching'
                      ? 'Approaching'
                      : hud.droneScan.state === 'complete'
                        ? 'Locked'
                        : `Escort · ${hud.droneScan.scannedCount} scanned`}
                </span>
              </div>
              {hud.droneScan.targetName && (
                <div className="text-[11px] text-amber-300 truncate">
                  {hud.droneScan.targetName}
                  {hud.droneScan.targetDistance !== null ? ` (${hud.droneScan.targetDistance}m)` : ''}
                </div>
              )}
              {hud.droneScan.state === 'scanning' && (
                <div className="mt-1 h-1 w-full bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-cyan-400 transition-transform origin-left"
                    style={{ transform: `scaleX(${Math.max(0.05, hud.droneScan.progress)})` }}
                  />
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={onTriggerDroneScan}
              title="Trigger AURA-7 POI Scan (X)"
              className="pointer-events-auto shrink-0 px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-cyan-400/40 text-[10px] font-mono-tabular font-bold text-cyan-300"
            >
              SCAN (X)
            </button>
          </div>
        </div>

        {/* Top-Right: Minimap & Quick Utility Actions */}
        <div className="flex items-start gap-2.5">
          <div className="hidden sm:flex flex-col items-end gap-1.5 bg-slate-950/88 border border-white/12 rounded-lg p-2">
            <div className="flex items-center gap-2 text-[11px] font-mono-tabular text-slate-300 px-1">
              <WeatherIcon weather={hud.weather} />
              <span>{WEATHER_SHORT[hud.weather]}</span>
              <span>·</span>
              <span>{formatClock(hud.timeOfDay)}</span>
              <span>·</span>
              <span>{hud.fps} FPS</span>
            </div>

            <svg
              width="112"
              height="112"
              viewBox="0 0 112 112"
              className="rounded border border-white/10 bg-slate-900 cursor-pointer pointer-events-auto"
              onClick={onOpenMap}
            >
              <defs>
                <clipPath id="miniClip">
                  <rect x="0" y="0" width="112" height="112" rx="4" />
                </clipPath>
              </defs>
              <g clipPath="url(#miniClip)">
                {/* Canal & Harbor Lake */}
                <rect x={toMapX(26)} y="0" width={16 * mapScale} height="112" fill="#0e4d64" />
                <ellipse cx={toMapX(105)} cy={toMapY(190)} rx={68 * mapScale} ry={78 * mapScale} fill="#0e4d64" />
                {/* Major City Arterials */}
                <rect x={toMapX(-450)} y={toMapY(-5)} width={900 * mapScale} height={11 * mapScale} fill="#334155" />
                <rect x={toMapX(-360)} y={toMapY(-155)} width={720 * mapScale} height={10 * mapScale} fill="#334155" />
                <rect x={toMapX(-360)} y={toMapY(-270)} width={720 * mapScale} height={9 * mapScale} fill="#334155" />
                <rect x={toMapX(-360)} y={toMapY(305)} width={720 * mapScale} height={9 * mapScale} fill="#334155" />
                <rect x={toMapX(-23)} y={toMapY(-450)} width={11 * mapScale} height={900 * mapScale} fill="#334155" />
                <rect x={toMapX(-155)} y={toMapY(-380)} width={10 * mapScale} height={760 * mapScale} fill="#334155" />
                <rect x={toMapX(190)} y={toMapY(-340)} width={10 * mapScale} height={680 * mapScale} fill="#334155" />
                {/* Elevated Skyway Ring & Monorail Spine */}
                <rect x={toMapX(-215)} y={toMapY(-215)} width={430 * mapScale} height={430 * mapScale} fill="none" stroke="#64748b" strokeWidth="1.5" />
                <rect x={toMapX(-340)} y={toMapY(-97)} width={680 * mapScale} height={2 * mapScale} fill="#06b6d4" opacity="0.85" />
                {/* Apex Spire Marker */}
                <rect x={toMapX(-7)} y={toMapY(-39)} width={Math.max(4, 10 * mapScale)} height={Math.max(4, 10 * mapScale)} fill="#a855f7" />
                {activeObj && (
                  <circle
                    cx={toMapX(activeObj.targetPosition.x)}
                    cy={toMapY(activeObj.targetPosition.z)}
                    r="4.5"
                    fill="#f59e0b"
                    stroke="#0f172a"
                    strokeWidth="1.5"
                  />
                )}
                <circle cx="56" cy="56" r="4" fill="#38bdf8" stroke="#ffffff" strokeWidth="1.5" />
              </g>
            </svg>
          </div>

          <div className="flex flex-col gap-1.5 pointer-events-auto">
            <button
              type="button"
              onClick={onPause}
              aria-label="Pause Menu"
              className="w-11 h-11 flex items-center justify-center rounded-lg bg-slate-950/90 border border-white/15 text-slate-100 hover:bg-slate-800 transition-colors"
            >
              <Menu className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={onToggleCamera}
              title="Switch Perspective (V): 3rd Person / 1st Person / Cinematic"
              aria-label="Switch Camera Perspective"
              className="w-11 h-11 flex items-center justify-center rounded-lg bg-slate-950/90 border border-white/15 text-slate-100 hover:bg-slate-800 transition-colors"
            >
              <Camera className="w-5 h-5 text-cyan-300" />
            </button>
            <button
              type="button"
              onClick={onOpenPhotoMode}
              title="Photo Mode (P): Depth of Field, Filters & Screenshot"
              aria-label="Open Photo Mode"
              className="w-11 h-11 flex items-center justify-center rounded-lg bg-slate-950/90 border border-white/15 text-slate-100 hover:bg-slate-800 transition-colors"
            >
              <Aperture className="w-5 h-5 text-amber-300" />
            </button>
            <button
              type="button"
              onClick={onOpenMap}
              aria-label="World Map"
              className="w-11 h-11 flex items-center justify-center rounded-lg bg-slate-950/90 border border-white/15 text-slate-100 hover:bg-slate-800 transition-colors"
            >
              <Compass className="w-5 h-5 text-amber-400" />
            </button>
            <button
              type="button"
              onClick={onOpenInventory}
              aria-label="Inventory"
              className="w-11 h-11 flex items-center justify-center rounded-lg bg-slate-950/90 border border-white/15 text-slate-100 hover:bg-slate-800 transition-colors"
            >
              <Package className="w-5 h-5 text-purple-300" />
            </button>
            <button
              type="button"
              onClick={onCycleWeather}
              title={`Cycle Weather (T) — Current: ${WEATHER_SHORT[hud.weather]}`}
              aria-label={`Cycle Weather (Current: ${WEATHER_SHORT[hud.weather]})`}
              className="w-11 h-11 flex items-center justify-center rounded-lg bg-slate-950/90 border border-white/15 text-slate-100 hover:bg-slate-800 transition-colors"
            >
              <WeatherIcon weather={hud.weather} className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={isMuted ? 'Unmute Audio' : 'Mute Audio'}
              className="w-11 h-11 flex items-center justify-center rounded-lg bg-slate-950/90 border border-white/15 text-slate-100 hover:bg-slate-800 transition-colors"
            >
              {isMuted ? <VolumeX className="w-5 h-5 text-rose-400" /> : <Volume2 className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </div>

      {/* CENTER-TOP NOTIFICATION TOAST */}
      {hud.notification && (
        <div className="self-center bg-slate-950/92 border border-cyan-400/45 text-cyan-200 px-4 py-2 rounded-lg text-xs md:text-sm font-medium tracking-wide">
          {hud.notification}
        </div>
      )}

      {/* DIALOGUE MODAL OVERLAY */}
      {hud.dialogue && (
        <div className="self-center w-full max-w-xl bg-slate-950/94 border border-white/15 rounded-xl p-5 pointer-events-auto mb-4">
          <div className="flex items-center justify-between mb-2">
            <div>
              <div className="font-display font-bold text-base text-cyan-300">
                {hud.dialogue.npcName}
              </div>
              <div className="text-xs text-slate-400">{hud.dialogue.npcRole}</div>
            </div>
            <span className="text-xs font-mono-tabular text-slate-400">
              {hud.dialogue.currentLine + 1}/{hud.dialogue.lines.length}
            </span>
          </div>
          <p className="text-sm md:text-base text-slate-100 leading-relaxed mb-4">
            {hud.dialogue.lines[hud.dialogue.currentLine]}
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onCloseDialogue}
              className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium"
            >
              Close
            </button>
            <button
              type="button"
              onClick={onAdvanceDialogue}
              className="px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold"
            >
              {hud.dialogue.currentLine + 1 < hud.dialogue.lines.length ? 'Next (E)' : 'Finish (E)'}
            </button>
          </div>
        </div>
      )}

      {/* BOTTOM CLUSTER: PARALLAX REALITY EDITOR DOCK + VEHICLE/INTERACT PROMPTS */}
      <div className="flex items-end justify-between gap-4">
        {touchEnabled ? (
          <div
            className="pointer-events-auto relative w-28 h-28 rounded-full bg-slate-950/65 border border-white/20 flex items-center justify-center touch-none shrink-0"
            onTouchStart={handleJoyStart}
            onTouchMove={handleJoyMove}
            onTouchEnd={handleJoyEnd}
            onTouchCancel={handleJoyEnd}
          >
            <div
              className="w-12 h-12 rounded-full bg-cyan-400/90 border border-white/40"
              style={{ transform: `translate(${joyOffset.x}px, ${joyOffset.y}px)` }}
            />
          </div>
        ) : (
          <div className="w-16 shrink-0" />
        )}

        {/* Bottom-Center Prompts + Reality Editor Dock */}
        <div className="flex flex-col items-center gap-2 mx-auto">
          {/* Active Parallax Target Scanner Prompt */}
          {hud.parallaxTarget && !hud.dialogue && !hud.inVehicle && (
            <button
              type="button"
              onClick={onTriggerReality}
              className="pointer-events-auto flex items-center gap-2 px-3.5 py-1.5 rounded-lg bg-slate-950/90 border border-cyan-400/50 text-slate-100 text-xs font-medium hover:bg-slate-900 whitespace-nowrap"
            >
              <Zap className="w-3.5 h-3.5 text-cyan-400" />
              <span className="text-slate-300">{hud.parallaxTarget.label}</span>
              <span className="text-cyan-300 font-semibold">{hud.parallaxTarget.hint}</span>
            </button>
          )}

          {/* Contextual Interact Prompt */}
          {hud.interactPrompt && !hud.dialogue && (
            <button
              type="button"
              onClick={() => onTouchButton('interact')}
              className="pointer-events-auto flex items-center gap-2.5 px-4 py-1.5 rounded-lg bg-slate-950/92 border border-amber-400/50 text-slate-100 text-xs md:text-sm font-medium hover:bg-slate-900"
            >
              <span className="px-1.5 py-0.5 rounded bg-amber-500 text-slate-950 font-mono-tabular font-bold text-xs">
                {hud.interactPrompt.actionHint}
              </span>
              <span>{hud.interactPrompt.label}</span>
            </button>
          )}

          {/* Vehicle Speedometer or Stamina */}
          {hud.inVehicle ? (
            <div className="bg-slate-950/90 border border-white/15 rounded-lg px-5 py-2 flex items-center gap-5">
              <div className="flex items-baseline gap-1.5">
                <span className="font-display font-bold text-2xl text-slate-100 font-mono-tabular">
                  {hud.vehicleSpeedKmh}
                </span>
                <span className="text-[11px] text-slate-400 font-mono-tabular">KM/H</span>
              </div>
              <div className="h-6 w-px bg-white/15" />
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-400">GEAR</span>
                <span className="font-display font-bold text-lg text-amber-400 font-mono-tabular w-4 text-center">
                  {hud.vehicleGear}
                </span>
              </div>
              <div className="w-24 h-2 bg-slate-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-cyan-400 transition-transform origin-left"
                  style={{ transform: `scaleX(${Math.max(0.05, hud.vehicleRpmRatio)})` }}
                />
              </div>
            </div>
          ) : (
            !hud.dialogue && (
              <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5 bg-slate-950/90 border border-white/15 rounded-xl p-1.5">
                {MECHANICS.map((m) => {
                  const active = hud.activeMechanic === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => onSelectMechanic(m.id)}
                      className={`flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? m.activeCls
                          : 'bg-slate-900/90 text-slate-300 border-white/10 hover:bg-slate-800'
                      }`}
                    >
                      <span className="font-mono-tabular opacity-80">{m.keyNum}</span>
                      <MechanicIcon id={m.id} className="w-3.5 h-3.5" />
                      <span className="hidden md:inline">{m.label}</span>
                    </button>
                  );
                })}

                <div className="w-px h-6 bg-white/15 mx-0.5 hidden sm:block" />

                <button
                  type="button"
                  onClick={onTriggerReality}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-100 hover:bg-white text-slate-950 text-xs font-bold whitespace-nowrap shrink-0"
                >
                  <Zap className="w-3.5 h-3.5" />
                  <span>Shift (R)</span>
                </button>

                {hud.gravityPreset !== 'down' && (
                  <button
                    type="button"
                    onClick={onResetGravity}
                    title="Reset Gravity to Earth Down (G)"
                    className="flex items-center gap-1 px-2.5 py-2 rounded-lg bg-amber-500/20 border border-amber-400/50 text-amber-300 hover:bg-amber-500/30 text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>G Reset</span>
                  </button>
                )}
              </div>
            )
          )}
        </div>

        {/* Mobile Right Action Buttons */}
        {touchEnabled ? (
          <div className="pointer-events-auto grid grid-cols-2 gap-2 shrink-0">
            <button
              type="button"
              onTouchStart={() => onTouchButton('drone_scan')}
              className="w-12 h-12 rounded-lg bg-slate-900/95 border border-cyan-400/50 text-cyan-300 flex items-center justify-center text-[11px] font-bold"
              aria-label="Drone Scan"
            >
              SCAN
            </button>
            <button
              type="button"
              onTouchStart={() => onTouchButton('parallax')}
              className="w-12 h-12 rounded-lg bg-cyan-500/95 text-slate-950 flex items-center justify-center text-[11px] font-bold"
              aria-label="Shift Reality"
            >
              SHIFT
            </button>
            <button
              type="button"
              onTouchStart={() => onTouchButton('interact')}
              className="w-12 h-12 rounded-lg bg-amber-500/95 text-slate-950 flex items-center justify-center text-xs font-bold"
            >
              USE
            </button>
            <button
              type="button"
              onTouchStart={() => onTouchButton(hud.inVehicle ? 'brake_on' : 'sprint_on')}
              onTouchEnd={() => onTouchButton(hud.inVehicle ? 'brake_off' : 'sprint_off')}
              onTouchCancel={() => onTouchButton(hud.inVehicle ? 'brake_off' : 'sprint_off')}
              className="w-12 h-12 rounded-lg bg-slate-950/85 border border-white/20 text-slate-100 flex items-center justify-center text-[11px] font-bold"
            >
              {hud.inVehicle ? 'BRK' : 'RUN'}
            </button>
            <button
              type="button"
              onTouchStart={() => onTouchButton('jump')}
              className="col-span-2 h-11 rounded-lg bg-purple-500/90 text-white flex items-center justify-center text-[11px] font-bold"
            >
              {hud.inVehicle ? 'HANDBRAKE' : 'JUMP'}
            </button>
          </div>
        ) : (
          <div className="w-16 shrink-0" />
        )}
      </div>
    </div>
  );
};

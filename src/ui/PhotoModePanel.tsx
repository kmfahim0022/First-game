import React, { useEffect, useRef, useState } from 'react';
import {
  Aperture,
  Camera,
  Crosshair,
  Download,
  Eye,
  EyeOff,
  Grid3x3,
  Image as ImageIcon,
  Pause,
  Play,
  RotateCcw,
  Sliders,
  Trash2,
  X,
} from 'lucide-react';
import { CapturedPhoto, PhotoModeSettings } from '../core/types';
import { DEFAULT_PHOTO_SETTINGS, PHOTO_FILTER_PRESETS } from '../core/PhotoFilterShader';

type StudioTab = 'lens' | 'filters' | 'gallery';

interface PhotoModePanelProps {
  settings: PhotoModeSettings;
  photos: CapturedPhoto[];
  districtLabel: string;
  onChangeSettings: (next: PhotoModeSettings) => void;
  onAutofocusSubject: () => number;
  onAutofocusPoint: (clientX: number, clientY: number) => number | null;
  onTouchLook: (dx: number, dy: number) => void;
  onResetCamera: () => void;
  onCapture: () => CapturedPhoto | undefined;
  onDeletePhoto: (id: string) => void;
  onExit: () => void;
}

function formatFStop(apertureNorm: number): string {
  // 0 -> f/16, 1 -> f/1.4
  const f = 16 - apertureNorm * 14.6;
  return `f/${f.toFixed(1)}`;
}

export const PhotoModePanel: React.FC<PhotoModePanelProps> = ({
  settings,
  photos,
  districtLabel,
  onChangeSettings,
  onAutofocusSubject,
  onAutofocusPoint,
  onTouchLook,
  onResetCamera,
  onCapture,
  onDeletePhoto,
  onExit,
}) => {
  const [tab, setTab] = useState<StudioTab>('lens');
  const [uiHidden, setUiHidden] = useState(false);
  const [shutterFlash, setShutterFlash] = useState(false);
  const [previewPhoto, setPreviewPhoto] = useState<CapturedPhoto | null>(null);
  const [focusRing, setFocusRing] = useState<{ x: number; y: number; dist: number } | null>(null);

  const touchStartRef = useRef<{ x: number; y: number; lastX: number; lastY: number; id: number } | null>(null);
  const focusTimerRef = useRef<number>(0);

  const showFocusReticle = (x: number, y: number, dist: number) => {
    window.clearTimeout(focusTimerRef.current);
    setFocusRing({ x, y, dist });
    focusTimerRef.current = window.setTimeout(() => setFocusRing(null), 1300);
  };

  const triggerShutter = () => {
    const photo = onCapture();
    if (photo) {
      setShutterFlash(true);
      window.setTimeout(() => setShutterFlash(false), 160);
    }
  };

  useEffect(() => {
    let downX = 0;
    let downY = 0;
    let downOnCanvas = false;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === 'KeyH') {
        e.preventDefault();
        setUiHidden((prev) => !prev);
      } else if ((e.code === 'Space' || e.code === 'Enter') && !e.repeat) {
        e.preventDefault();
        triggerShutter();
      }
    };
    const onMouseDown = (e: MouseEvent) => {
      downOnCanvas = e.target instanceof HTMLCanvasElement;
      downX = e.clientX;
      downY = e.clientY;
    };
    const onMouseUp = (e: MouseEvent) => {
      if (!downOnCanvas) return;
      downOnCanvas = false;
      if (Math.hypot(e.clientX - downX, e.clientY - downY) < 5) {
        const dist = onAutofocusPoint(e.clientX, e.clientY);
        if (dist !== null) {
          showFocusReticle(e.clientX, e.clientY, dist);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      window.clearTimeout(focusTimerRef.current);
    };
  });

  const downloadPhoto = (photo: CapturedPhoto) => {
    const link = document.createElement('a');
    link.href = photo.dataUrl;
    link.download = `parallax-${photo.filter}-${photo.timestamp}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleViewportTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    const t = e.changedTouches[0];
    if (!t) return;
    touchStartRef.current = {
      id: t.identifier,
      x: t.clientX,
      y: t.clientY,
      lastX: t.clientX,
      lastY: t.clientY,
    };
  };

  const handleViewportTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const active = touchStartRef.current;
    if (!active) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === active.id) {
        const dx = t.clientX - active.lastX;
        const dy = t.clientY - active.lastY;
        active.lastX = t.clientX;
        active.lastY = t.clientY;
        onTouchLook(dx * 1.3, dy * 1.3);
      }
    }
  };

  const handleViewportTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const active = touchStartRef.current;
    if (!active) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === active.id) {
        const distMoved = Math.hypot(t.clientX - active.x, t.clientY - active.y);
        if (distMoved < 8) {
          const focusDist = onAutofocusPoint(t.clientX, t.clientY);
          if (focusDist !== null) {
            showFocusReticle(t.clientX, t.clientY, focusDist);
          }
        }
        touchStartRef.current = null;
      }
    }
  };

  const activeFilterInfo = PHOTO_FILTER_PRESETS.find((f) => f.id === settings.filter) ?? PHOTO_FILTER_PRESETS[0];

  return (
    <div className="fixed inset-0 z-30 pointer-events-none select-none">
      {/* Touch drag / tap-to-focus layer behind UI chrome */}
      <div
        className="absolute inset-0 pointer-events-auto lg:pointer-events-none"
        onTouchStart={handleViewportTouchStart}
        onTouchMove={handleViewportTouchMove}
        onTouchEnd={handleViewportTouchEnd}
        onTouchCancel={() => {
          touchStartRef.current = null;
        }}
      />

      {/* Rule of Thirds Composition Grid (Excluded from captured WebGL canvas) */}
      {settings.showGrid && !uiHidden && (
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute left-1/3 top-0 bottom-0 w-px bg-white/15" />
          <div className="absolute left-2/3 top-0 bottom-0 w-px bg-white/15" />
          <div className="absolute top-1/3 left-0 right-0 h-px bg-white/15" />
          <div className="absolute top-2/3 left-0 right-0 h-px bg-white/15" />
          <div className="absolute inset-5 border border-white/10 rounded-sm" />
        </div>
      )}

      {/* Autofocus Reticle Indicator */}
      {focusRing && (
        <div
          className="fixed z-40 pointer-events-none -translate-x-1/2 -translate-y-1/2 flex flex-col items-center gap-1"
          style={{ left: focusRing.x, top: focusRing.y }}
        >
          <div className="w-10 h-10 rounded-full border-2 border-cyan-400 flex items-center justify-center">
            <div className="w-1.5 h-1.5 rounded-full bg-cyan-300" />
          </div>
          <span className="px-2 py-0.5 rounded bg-slate-950/90 border border-cyan-400/40 text-[11px] font-mono-tabular text-cyan-200">
            {focusRing.dist.toFixed(1)}m
          </span>
        </div>
      )}

      {/* Subtle Shutter Flash */}
      {shutterFlash && <div className="fixed inset-0 z-50 pointer-events-none bg-white/35" />}

      {/* Minimal Restore UI Button when Hidden */}
      {uiHidden ? (
        <div className="absolute top-4 right-4 pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={triggerShutter}
            className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs whitespace-nowrap shrink-0"
          >
            <Camera className="w-4 h-4" />
            <span>Capture</span>
          </button>
          <button
            type="button"
            onClick={() => setUiHidden(false)}
            className="flex items-center gap-1.5 px-3 py-2.5 rounded-lg bg-slate-950/90 border border-white/15 text-slate-100 text-xs font-medium hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <Eye className="w-4 h-4 text-cyan-400" />
            <span>Show UI (H)</span>
          </button>
        </div>
      ) : (
        <div className="h-full flex flex-col justify-between p-3 md:p-5">
          {/* TOP PHOTO STUDIO BAR */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="pointer-events-auto flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onExit}
                className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-950/90 border border-white/15 text-slate-100 text-xs font-semibold hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
              >
                <X className="w-4 h-4 text-rose-400" />
                <span>Exit Photo Mode (P)</span>
              </button>

              <div className="hidden md:flex items-center gap-2.5 px-3 py-2 rounded-lg bg-slate-950/85 border border-white/10 text-xs font-mono-tabular text-slate-300">
                <span>{districtLabel}</span>
                <span aria-hidden="true">·</span>
                <span>{settings.dofEnabled ? `${formatFStop(settings.aperture)} · ${settings.focusDistance.toFixed(1)}m` : 'DoF Off'}</span>
                <span aria-hidden="true">·</span>
                <span>{activeFilterInfo.label}</span>
              </div>
            </div>

            <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => onChangeSettings({ ...settings, showGrid: !settings.showGrid })}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium whitespace-nowrap shrink-0 ${
                  settings.showGrid
                    ? 'bg-slate-900/95 border-cyan-400/50 text-cyan-300'
                    : 'bg-slate-950/85 border-white/15 text-slate-300 hover:bg-slate-800'
                }`}
              >
                <Grid3x3 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Grid</span>
              </button>

              <button
                type="button"
                onClick={() => onChangeSettings({ ...settings, freezeTime: !settings.freezeTime })}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium whitespace-nowrap shrink-0 ${
                  settings.freezeTime
                    ? 'bg-slate-900/95 border-amber-400/50 text-amber-300'
                    : 'bg-slate-950/85 border-white/15 text-slate-300 hover:bg-slate-800'
                }`}
              >
                {settings.freezeTime ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                <span className="hidden sm:inline">{settings.freezeTime ? 'Frozen' : 'Live World'}</span>
              </button>

              <button
                type="button"
                onClick={() => setUiHidden(true)}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-950/85 border border-white/15 text-slate-300 hover:bg-slate-800 text-xs font-medium whitespace-nowrap shrink-0"
              >
                <EyeOff className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Hide UI</span>
              </button>

              <button
                type="button"
                onClick={onResetCamera}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-950/85 border border-white/15 text-slate-300 hover:bg-slate-800 text-xs font-medium whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Reset Cam</span>
              </button>

              <button
                type="button"
                onClick={triggerShutter}
                className="flex items-center gap-2 px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold whitespace-nowrap shrink-0"
              >
                <Camera className="w-4 h-4" />
                <span>Capture (Space)</span>
              </button>
            </div>
          </div>

          {/* BOTTOM/RIGHT STUDIO CONTROLS */}
          <div className="flex flex-col lg:flex-row items-stretch lg:items-end justify-between gap-3">
            <div className="hidden lg:block text-xs font-mono-tabular text-slate-300 bg-slate-950/85 border border-white/10 rounded-lg px-3 py-2">
              Drag to Orbit · Click Scene to Autofocus · WASD Fly · Q/E Down/Up · Scroll Zoom
            </div>

            <div className="pointer-events-auto w-full lg:w-[420px] bg-slate-950/92 border border-white/15 rounded-xl overflow-hidden ml-auto">
              {/* Studio Tabs */}
              <div className="flex items-center gap-1 p-1.5 border-b border-white/10 bg-slate-900/70">
                <button
                  type="button"
                  onClick={() => setTab('lens')}
                  className={`flex-1 flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg text-xs font-semibold whitespace-nowrap ${
                    tab === 'lens' ? 'bg-cyan-500 text-slate-950' : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  <Aperture className="w-3.5 h-3.5" />
                  <span>Lens &amp; DoF</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTab('filters')}
                  className={`flex-1 flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg text-xs font-semibold whitespace-nowrap ${
                    tab === 'filters' ? 'bg-cyan-500 text-slate-950' : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  <Sliders className="w-3.5 h-3.5" />
                  <span>Filters</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTab('gallery')}
                  className={`flex-1 flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg text-xs font-semibold whitespace-nowrap ${
                    tab === 'gallery' ? 'bg-cyan-500 text-slate-950' : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>Gallery ({photos.length})</span>
                </button>
              </div>

              <div className="p-3.5 max-h-[40vh] lg:max-h-[48vh] overflow-y-auto space-y-3">
                {tab === 'lens' && (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onChangeSettings({ ...settings, dofEnabled: !settings.dofEnabled })}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold border whitespace-nowrap ${
                          settings.dofEnabled
                            ? 'bg-cyan-500/15 border-cyan-400/60 text-cyan-200'
                            : 'bg-slate-900 border-white/15 text-slate-400'
                        }`}
                      >
                        Depth of Field: {settings.dofEnabled ? 'ON' : 'OFF'}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          const dist = onAutofocusSubject();
                          showFocusReticle(window.innerWidth / 2, window.innerHeight / 2, dist);
                        }}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/15 text-xs font-medium text-slate-100 whitespace-nowrap"
                      >
                        <Crosshair className="w-3.5 h-3.5 text-amber-400" />
                        <span>Focus Subject</span>
                      </button>
                    </div>

                    <SliderControl
                      label="Focus Distance"
                      valueDisplay={`${settings.focusDistance.toFixed(1)} m`}
                      min={1.5}
                      max={150}
                      step={0.5}
                      value={settings.focusDistance}
                      disabled={!settings.dofEnabled}
                      onChange={(focusDistance) => onChangeSettings({ ...settings, focusDistance })}
                    />

                    <SliderControl
                      label="Aperture (Blur)"
                      valueDisplay={formatFStop(settings.aperture)}
                      min={0}
                      max={1}
                      step={0.02}
                      value={settings.aperture}
                      disabled={!settings.dofEnabled}
                      onChange={(aperture) => onChangeSettings({ ...settings, aperture })}
                    />

                    <SliderControl
                      label="Max Bokeh Radius"
                      valueDisplay={`${(settings.maxBlur * 100).toFixed(1)}%`}
                      min={0.004}
                      max={0.032}
                      step={0.002}
                      value={settings.maxBlur}
                      disabled={!settings.dofEnabled}
                      onChange={(maxBlur) => onChangeSettings({ ...settings, maxBlur })}
                    />

                    <div className="h-px bg-white/10" />

                    <SliderControl
                      label="Focal Length (FOV)"
                      valueDisplay={`${Math.round(settings.fov)}°`}
                      min={20}
                      max={95}
                      step={1}
                      value={settings.fov}
                      onChange={(fov) => onChangeSettings({ ...settings, fov })}
                    />

                    <SliderControl
                      label="Camera Roll (Tilt)"
                      valueDisplay={`${settings.rollDeg > 0 ? '+' : ''}${Math.round(settings.rollDeg)}°`}
                      min={-45}
                      max={45}
                      step={1}
                      value={settings.rollDeg}
                      onChange={(rollDeg) => onChangeSettings({ ...settings, rollDeg })}
                    />
                  </>
                )}

                {tab === 'filters' && (
                  <>
                    <div className="grid grid-cols-2 gap-1.5">
                      {PHOTO_FILTER_PRESETS.map((preset) => {
                        const active = settings.filter === preset.id;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => onChangeSettings({ ...settings, filter: preset.id })}
                            className={`flex items-center gap-2.5 p-2 rounded-lg border text-left transition-colors ${
                              active
                                ? 'bg-slate-800 border-cyan-400 text-slate-100'
                                : 'bg-slate-900/70 border-white/10 text-slate-300 hover:bg-slate-800/70'
                            }`}
                          >
                            <span
                              className="w-5 h-5 rounded shrink-0 border border-white/20"
                              style={{
                                background: `linear-gradient(135deg, ${preset.swatch[0]} 0%, ${preset.swatch[1]} 100%)`,
                              }}
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-semibold truncate">{preset.label}</div>
                              <div className="text-[10px] text-slate-400 truncate">{preset.summary}</div>
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    <div className="h-px bg-white/10" />

                    <SliderControl
                      label="Filter Intensity"
                      valueDisplay={`${Math.round(settings.filterIntensity * 100)}%`}
                      min={0}
                      max={1}
                      step={0.02}
                      value={settings.filterIntensity}
                      onChange={(filterIntensity) => onChangeSettings({ ...settings, filterIntensity })}
                    />

                    <SliderControl
                      label="Exposure"
                      valueDisplay={`${settings.exposure >= 0 ? '+' : ''}${settings.exposure.toFixed(2)} EV`}
                      min={-1}
                      max={1}
                      step={0.05}
                      value={settings.exposure}
                      onChange={(exposure) => onChangeSettings({ ...settings, exposure })}
                    />

                    <SliderControl
                      label="Contrast"
                      valueDisplay={`${settings.contrast.toFixed(2)}x`}
                      min={0.7}
                      max={1.45}
                      step={0.02}
                      value={settings.contrast}
                      onChange={(contrast) => onChangeSettings({ ...settings, contrast })}
                    />

                    <SliderControl
                      label="Saturation"
                      valueDisplay={`${Math.round(settings.saturation * 100)}%`}
                      min={0}
                      max={1.75}
                      step={0.05}
                      value={settings.saturation}
                      onChange={(saturation) => onChangeSettings({ ...settings, saturation })}
                    />

                    <SliderControl
                      label="Vignette"
                      valueDisplay={`${Math.round(settings.vignette * 100)}%`}
                      min={0}
                      max={0.9}
                      step={0.02}
                      value={settings.vignette}
                      onChange={(vignette) => onChangeSettings({ ...settings, vignette })}
                    />

                    <SliderControl
                      label="Film Grain"
                      valueDisplay={`${Math.round((settings.grain / 0.35) * 100)}%`}
                      min={0}
                      max={0.35}
                      step={0.01}
                      value={settings.grain}
                      onChange={(grain) => onChangeSettings({ ...settings, grain })}
                    />

                    <SliderControl
                      label="Chromatic Aberration"
                      valueDisplay={`${Math.round(settings.chromaticAberration * 100)}%`}
                      min={0}
                      max={1}
                      step={0.02}
                      value={settings.chromaticAberration}
                      onChange={(chromaticAberration) => onChangeSettings({ ...settings, chromaticAberration })}
                    />

                    <div className="flex justify-end pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          onChangeSettings({
                            ...settings,
                            filter: DEFAULT_PHOTO_SETTINGS.filter,
                            filterIntensity: DEFAULT_PHOTO_SETTINGS.filterIntensity,
                            exposure: DEFAULT_PHOTO_SETTINGS.exposure,
                            contrast: DEFAULT_PHOTO_SETTINGS.contrast,
                            saturation: DEFAULT_PHOTO_SETTINGS.saturation,
                            vignette: DEFAULT_PHOTO_SETTINGS.vignette,
                            grain: DEFAULT_PHOTO_SETTINGS.grain,
                            chromaticAberration: DEFAULT_PHOTO_SETTINGS.chromaticAberration,
                          })
                        }
                        className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/10 text-xs text-slate-200"
                      >
                        Reset Color Grade
                      </button>
                    </div>
                  </>
                )}

                {tab === 'gallery' && (
                  <>
                    {photos.length === 0 ? (
                      <div className="py-6 text-center space-y-2">
                        <p className="text-xs text-slate-400">
                          No screenshots captured yet. Frame your shot and press Capture (Space).
                        </p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-2.5">
                        {photos.map((photo) => (
                          <div
                            key={photo.id}
                            className="rounded-lg border border-white/10 bg-slate-900 overflow-hidden"
                          >
                            <button
                              type="button"
                              onClick={() => setPreviewPhoto(photo)}
                              className="block w-full aspect-video bg-slate-950 overflow-hidden"
                            >
                              <img
                                src={photo.dataUrl}
                                alt={`PARALLAX capture in ${photo.district}`}
                                className="w-full h-full object-cover hover:scale-105 transition-transform"
                              />
                            </button>
                            <div className="p-2 flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <div className="text-[11px] font-medium text-slate-200 truncate">
                                  {photo.district}
                                </div>
                                <div className="text-[10px] font-mono-tabular text-slate-400 truncate">
                                  {photo.width}x{photo.height} · {photo.filter}
                                </div>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => downloadPhoto(photo)}
                                  title="Download PNG"
                                  className="p-1.5 rounded bg-slate-800 hover:bg-cyan-500 hover:text-slate-950 text-slate-200 transition-colors"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onDeletePhoto(photo.id)}
                                  title="Delete"
                                  className="p-1.5 rounded bg-slate-800 hover:bg-rose-500 text-slate-300 hover:text-white transition-colors"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Fullscreen Lightbox Preview */}
      {previewPhoto && (
        <div className="fixed inset-0 z-50 pointer-events-auto bg-slate-950/92 flex flex-col items-center justify-center p-4 md:p-8">
          <div className="w-full max-w-5xl flex items-center justify-between mb-3">
            <div className="text-xs font-mono-tabular text-slate-300">
              {previewPhoto.district} · {previewPhoto.width}x{previewPhoto.height} · {previewPhoto.filter}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => downloadPhoto(previewPhoto)}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold"
              >
                <Download className="w-4 h-4" />
                <span>Download PNG</span>
              </button>
              <button
                type="button"
                onClick={() => setPreviewPhoto(null)}
                className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
          <img
            src={previewPhoto.dataUrl}
            alt="PARALLAX full preview"
            className="max-w-5xl max-h-[82vh] w-auto h-auto rounded-lg border border-white/15 object-contain"
          />
        </div>
      )}
    </div>
  );
};

interface SliderControlProps {
  label: string;
  valueDisplay: string;
  min: number;
  max: number;
  step: number;
  value: number;
  disabled?: boolean;
  onChange: (v: number) => void;
}

const SliderControl: React.FC<SliderControlProps> = ({
  label,
  valueDisplay,
  min,
  max,
  step,
  value,
  disabled = false,
  onChange,
}) => (
  <label className={`block space-y-1 ${disabled ? 'opacity-45 pointer-events-none' : ''}`}>
    <div className="flex items-center justify-between text-xs">
      <span className="text-slate-300 font-medium">{label}</span>
      <span className="font-mono-tabular text-cyan-300">{valueDisplay}</span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(parseFloat(e.target.value))}
      className="w-full accent-cyan-400 cursor-pointer"
    />
  </label>
);

import * as THREE from 'three';
import { AudioSettings, WeatherType } from '../core/types';

export class AudioManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;

  private engineOsc: OscillatorNode | null = null;
  private engineSubOsc: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;

  private rainFilter: BiquadFilterNode | null = null;
  private rainGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;

  private noiseBuffer: AudioBuffer | null = null;
  private initialized = false;
  private settings: AudioSettings = {
    masterVolume: 0.75,
    sfxVolume: 0.85,
    ambientVolume: 0.7,
    muted: false,
  };

  public init(): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.sfxGain = this.ctx.createGain();
    this.ambientGain = this.ctx.createGain();

    this.sfxGain.connect(this.masterGain);
    this.ambientGain.connect(this.masterGain);
    this.masterGain.connect(this.ctx.destination);

    // Reusable 2-second procedural white/pink noise buffer
    const len = this.ctx.sampleRate * 2;
    this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    // Engine Synthesizer (Dual detuned oscillators -> lowpass)
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 52;

    this.engineSubOsc = this.ctx.createOscillator();
    this.engineSubOsc.type = 'triangle';
    this.engineSubOsc.frequency.value = 26;

    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 180;

    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;

    this.engineOsc.connect(this.engineFilter);
    this.engineSubOsc.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.sfxGain);
    this.engineOsc.start();
    this.engineSubOsc.start();

    // Continuous Rain Loop
    const rainSource = this.ctx.createBufferSource();
    rainSource.buffer = this.noiseBuffer;
    rainSource.loop = true;
    this.rainFilter = this.ctx.createBiquadFilter();
    this.rainFilter.type = 'bandpass';
    this.rainFilter.frequency.value = 1400;
    this.rainFilter.Q.value = 0.7;
    this.rainGain = this.ctx.createGain();
    this.rainGain.gain.value = 0;
    rainSource.connect(this.rainFilter);
    this.rainFilter.connect(this.rainGain);
    this.rainGain.connect(this.ambientGain);
    rainSource.start();

    // Continuous Wind Ambience Loop
    const windSource = this.ctx.createBufferSource();
    windSource.buffer = this.noiseBuffer;
    windSource.loop = true;
    this.windFilter = this.ctx.createBiquadFilter();
    this.windFilter.type = 'lowpass';
    this.windFilter.frequency.value = 340;
    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = 0.04;
    windSource.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.ambientGain);
    windSource.start();

    this.initialized = true;
    this.applySettings(this.settings);
  }

  public applySettings(settings: AudioSettings): void {
    this.settings = { ...settings };
    if (!this.ctx || !this.masterGain || !this.sfxGain || !this.ambientGain) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(settings.muted ? 0 : settings.masterVolume, now, 0.04);
    this.sfxGain.gain.setTargetAtTime(settings.sfxVolume, now, 0.04);
    this.ambientGain.gain.setTargetAtTime(settings.ambientVolume, now, 0.04);
  }

  public update(
    cameraPos: THREE.Vector3,
    cameraForward: THREE.Vector3,
    inVehicle: boolean,
    isInteriorView: boolean,
    rpmRatio: number,
    weather: WeatherType,
    windStrength: number
  ): void {
    if (!this.initialized || !this.ctx) return;

    // 3D Web Audio Listener Orientation
    const listener = this.ctx.listener;
    if (listener.positionX) {
      listener.positionX.value = cameraPos.x;
      listener.positionY.value = cameraPos.y;
      listener.positionZ.value = cameraPos.z;
      listener.forwardX.value = cameraForward.x;
      listener.forwardY.value = cameraForward.y;
      listener.forwardZ.value = cameraForward.z;
      listener.upX.value = 0;
      listener.upY.value = 1;
      listener.upZ.value = 0;
    }

    const now = this.ctx.currentTime;

    // Engine pitch & cabin muffling
    if (this.engineOsc && this.engineSubOsc && this.engineFilter && this.engineGain) {
      if (inVehicle) {
        const freq = 46 + rpmRatio * 115;
        this.engineOsc.frequency.setTargetAtTime(freq, now, 0.05);
        this.engineSubOsc.frequency.setTargetAtTime(freq * 0.5, now, 0.05);
        this.engineFilter.frequency.setTargetAtTime(isInteriorView ? 190 + rpmRatio * 240 : 320 + rpmRatio * 480, now, 0.06);
        this.engineGain.gain.setTargetAtTime(isInteriorView ? 0.08 : 0.13, now, 0.06);
      } else {
        this.engineGain.gain.setTargetAtTime(0, now, 0.08);
      }
    }

    // Rain & Wind attenuation inside car
    const cabinDamp = inVehicle && isInteriorView ? 0.35 : inVehicle ? 0.65 : 1.0;
    if (this.rainGain && this.rainFilter) {
      const targetRain = weather === 'heavy_rain' ? 0.22 : weather === 'rain' ? 0.11 : 0;
      this.rainGain.gain.setTargetAtTime(targetRain * cabinDamp, now, 0.2);
      this.rainFilter.frequency.setTargetAtTime(cabinDamp < 0.5 ? 650 : 1450, now, 0.2);
    }

    if (this.windGain && this.windFilter) {
      this.windGain.gain.setTargetAtTime(0.025 + windStrength * 0.025 * cabinDamp, now, 0.2);
      this.windFilter.frequency.setTargetAtTime(220 + windStrength * 140, now, 0.2);
    }
  }

  public playFootstep(sprint: boolean): void {
    if (!this.initialized || !this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = sprint ? 520 : 380;

    const gain = this.ctx.createGain();
    const vol = sprint ? 0.16 : 0.09;
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.1);
  }

  public playTone3D(pos: THREE.Vector3, freq = 520, duration = 0.22): void {
    if (!this.initialized || !this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.45, now + duration);

    const panner = this.ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = 2;
    panner.maxDistance = 60;
    panner.positionX.value = pos.x;
    panner.positionY.value = pos.y;
    panner.positionZ.value = pos.z;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(panner);
    panner.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + duration);
  }

  public playMissionChime(isMajor: boolean): void {
    if (!this.initialized || !this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const notes = isMajor ? [440, 554.37, 659.25, 880] : [523.25, 659.25];
    notes.forEach((n, idx) => {
      const osc = this.ctx!.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = n;
      const g = this.ctx!.createGain();
      const t = now + idx * 0.09;
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.14, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
      osc.connect(g);
      g.connect(this.sfxGain!);
      osc.start(t);
      osc.stop(t + 0.38);
    });
  }

  public playThunder(boltPos: THREE.Vector3, intensity = 0.8): void {
    if (!this.initialized || !this.ctx || !this.ambientGain || !this.noiseBuffer) return;
    const delay = (1 - intensity) * 0.45;
    const start = this.ctx.currentTime + delay;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const lowpass = this.ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.setValueAtTime(520, start);
    lowpass.frequency.exponentialRampToValueAtTime(75, start + 2.4);

    const panner = this.ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = 15;
    panner.maxDistance = 180;
    panner.positionX.value = boltPos.x;
    panner.positionY.value = boltPos.y;
    panner.positionZ.value = boltPos.z;

    const gain = this.ctx.createGain();
    const peak = 0.35 + intensity * 0.45;
    gain.gain.setValueAtTime(0.001, start);
    gain.gain.linearRampToValueAtTime(peak, start + 0.06);
    gain.gain.exponentialRampToValueAtTime(peak * 0.45, start + 0.55);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 2.6);

    src.connect(lowpass);
    lowpass.connect(panner);
    panner.connect(gain);
    gain.connect(this.ambientGain);
    src.start(start);
    src.stop(start + 2.7);
  }

  public playRealityShift(pitchHz = 180): void {
    if (!this.initialized || !this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(pitchHz, now);
    osc.frequency.exponentialRampToValueAtTime(pitchHz * 2.25, now + 0.14);
    osc.frequency.exponentialRampToValueAtTime(pitchHz * 0.65, now + 0.45);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(620, now);
    filter.Q.value = 3.5;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.18, now + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.48);

    osc.connect(filter);
    filter.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.5);
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
      this.initialized = false;
    }
  }
}

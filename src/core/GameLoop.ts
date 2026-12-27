import { Renderer } from './Renderer';

export class GameLoop {
  private running = false;
  private rafId = 0;
  private timeoutId = 0;
  private lastTime = 0;
  private elapsed = 0;
  private fpsAccum = 0;
  private fpsFrames = 0;
  public currentFps = 60;

  private renderer: Renderer;
  private onTick: (dt: number, elapsed: number) => void;

  constructor(renderer: Renderer, onTick: (dt: number, elapsed: number) => void) {
    this.renderer = renderer;
    this.onTick = onTick;
  }

  public start(): void {
    if (this.running) return;
    this.running = true;
    this.lastTime = performance.now();
    this.scheduleNext();
  }

  public stop(): void {
    this.running = false;
    cancelAnimationFrame(this.rafId);
    clearTimeout(this.timeoutId);
  }

  private scheduleNext(): void {
    if (!this.running) return;
    if (this.renderer.isSoftwareGl) {
      this.timeoutId = this.renderer.afterSoftwareDraw(() => this.step());
    } else {
      this.rafId = requestAnimationFrame(() => this.step());
    }
  }

  private step(): void {
    if (!this.running) return;
    const now = performance.now();
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
    this.elapsed += dt;

    this.fpsAccum += rawDt;
    this.fpsFrames++;
    if (this.fpsAccum >= 0.5) {
      this.currentFps = Math.round(this.fpsFrames / this.fpsAccum);
      this.fpsAccum = 0;
      this.fpsFrames = 0;
    }

    this.onTick(dt, this.elapsed);
    this.scheduleNext();
  }
}

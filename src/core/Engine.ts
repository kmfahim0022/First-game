import * as THREE from 'three';
import { SceneManager } from './SceneManager';
import { Renderer } from './Renderer';
import { GameLoop } from './GameLoop';

export class Engine {
  public readonly sceneManager: SceneManager;
  public readonly renderer: Renderer;
  public readonly loop: GameLoop;

  constructor(
    container: HTMLElement,
    camera: THREE.Camera,
    onTick: (dt: number, elapsed: number) => void
  ) {
    this.sceneManager = new SceneManager();
    this.renderer = new Renderer(container, this.sceneManager.scene, camera);
    this.loop = new GameLoop(this.renderer, onTick);
  }

  public dispose(): void {
    this.loop.stop();
    this.sceneManager.dispose();
    this.renderer.dispose();
  }
}

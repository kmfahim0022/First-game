import { SaveGameData } from '../core/types';

const SAVE_KEY = 'vale_horizon_save_v1';

export class SaveSystem {
  public static hasSave(): boolean {
    try {
      return localStorage.getItem(SAVE_KEY) !== null;
    } catch {
      return false;
    }
  }

  public static save(data: SaveGameData): boolean {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(data));
      return true;
    } catch {
      return false;
    }
  }

  public static load(): SaveGameData | null {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as SaveGameData;
      if (!parsed || typeof parsed.version !== 'number') return null;
      return parsed;
    } catch {
      return null;
    }
  }

  public static clear(): void {
    try {
      localStorage.removeItem(SAVE_KEY);
    } catch {
      // ignore
    }
  }
}

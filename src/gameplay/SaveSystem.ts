import { CharacterCustomization, SaveGameData } from '../core/types';

const SAVE_KEY = 'vale_horizon_save_v1';
const CHARACTER_KEY = 'webcity_character_profile_v1';

export class SaveSystem {
  public static hasSave(): boolean {
    try {
      return localStorage.getItem(SAVE_KEY) !== null;
    } catch {
      return false;
    }
  }

  public static hasCharacterProfile(): boolean {
    try {
      return localStorage.getItem(CHARACTER_KEY) !== null;
    } catch {
      return false;
    }
  }

  public static saveCharacterProfile(profile: CharacterCustomization): boolean {
    try {
      localStorage.setItem(CHARACTER_KEY, JSON.stringify(profile));
      return true;
    } catch {
      return false;
    }
  }

  public static loadCharacterProfile(): CharacterCustomization | null {
    try {
      const raw = localStorage.getItem(CHARACTER_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as CharacterCustomization;
      if (!parsed || (parsed.gender !== 'male' && parsed.gender !== 'female')) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  public static save(data: SaveGameData): boolean {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(data));
      if (data.character) {
        this.saveCharacterProfile(data.character);
      }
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

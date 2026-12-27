import {
  AccessoryId,
  CharacterCustomization,
  CharacterGender,
  HairStyleId,
  PantsStyleId,
  ShoeStyleId,
  SkinFinish,
  TopStyleId,
} from '../core/types';

export const DEFAULT_MALE_CHARACTER: CharacterCustomization = {
  gender: 'male',
  hairStyle: 'swept_tech',
  hairColor: 0x1c1714,
  eyeColor: 0x3b6e8c,
  skinColor: 0xd8a080,
  skinFinish: 'natural',
  topStyle: 'tech_jacket',
  shirtColor: 0xe2e8f0,
  jacketColor: 0x1e3a5f,
  pantsStyle: 'cargo_slim',
  pantsColor: 0x1e293b,
  shoeStyle: 'aero_sneakers',
  shoeColor: 0x262d3d,
  accessory: 'comm_earpiece',
};

export const DEFAULT_FEMALE_CHARACTER: CharacterCustomization = {
  gender: 'female',
  hairStyle: 'high_ponytail',
  hairColor: 0x2a1a14,
  eyeColor: 0x2e7d6b,
  skinColor: 0xdfb193,
  skinFinish: 'natural',
  topStyle: 'tech_jacket',
  shirtColor: 0xf1f5f9,
  jacketColor: 0x0f766e,
  pantsStyle: 'athletic_jogger',
  pantsColor: 0x1f2937,
  shoeStyle: 'aero_sneakers',
  shoeColor: 0x334155,
  accessory: 'visor_glasses',
};

export function getDefaultCharacter(gender: CharacterGender): CharacterCustomization {
  return gender === 'female' ? { ...DEFAULT_FEMALE_CHARACTER } : { ...DEFAULT_MALE_CHARACTER };
}

export const HAIR_STYLE_OPTIONS: Array<{ id: HairStyleId; label: string }> = [
  { id: 'swept_tech', label: 'Swept Tech' },
  { id: 'short_crop', label: 'Short Crop' },
  { id: 'high_ponytail', label: 'High Ponytail' },
  { id: 'shoulder_wave', label: 'Shoulder Wave' },
  { id: 'cyber_bob', label: 'Sculpted Bob' },
  { id: 'buzz_taper', label: 'Clean Taper' },
];

export const TOP_STYLE_OPTIONS: Array<{ id: TopStyleId; label: string }> = [
  { id: 'tech_jacket', label: 'Tech Jacket' },
  { id: 'tactical_vest', label: 'Utility Vest' },
  { id: 'hoodie', label: 'Urban Hoodie' },
  { id: 'fitted_tee', label: 'Crew Tee' },
];

export const PANTS_STYLE_OPTIONS: Array<{ id: PantsStyleId; label: string }> = [
  { id: 'cargo_slim', label: 'Cargo Utility' },
  { id: 'athletic_jogger', label: 'Track Jogger' },
  { id: 'denim_straight', label: 'Slim Denim' },
];

export const SHOE_STYLE_OPTIONS: Array<{ id: ShoeStyleId; label: string }> = [
  { id: 'aero_sneakers', label: 'Aero Sneakers' },
  { id: 'urban_boots', label: 'Urban Boots' },
  { id: 'low_trainers', label: 'Low Trainers' },
];

export const ACCESSORY_OPTIONS: Array<{ id: AccessoryId; label: string }> = [
  { id: 'none', label: 'None' },
  { id: 'visor_glasses', label: 'Optical Visor' },
  { id: 'tech_headphones', label: 'Studio Headset' },
  { id: 'comm_earpiece', label: 'Comm Link' },
  { id: 'messenger_pack', label: 'Sling Pack' },
];

export const SKIN_FINISH_OPTIONS: Array<{ id: SkinFinish; label: string }> = [
  { id: 'natural', label: 'Natural' },
  { id: 'warm_satin', label: 'Warm Satin' },
  { id: 'matte', label: 'Soft Matte' },
];

export const SKIN_TONES: Array<{ label: string; hex: number }> = [
  { label: 'Porcelain', hex: 0xf1cbb5 },
  { label: 'Warm Peach', hex: 0xdfb193 },
  { label: 'Golden Tan', hex: 0xc98f6b },
  { label: 'Olive Bronze', hex: 0xb17856 },
  { label: 'Rich Amber', hex: 0x89563c },
  { label: 'Deep Espresso', hex: 0x573626 },
];

export const HAIR_COLORS: Array<{ label: string; hex: number }> = [
  { label: 'Obsidian', hex: 0x181514 },
  { label: 'Chestnut', hex: 0x3b2318 },
  { label: 'Auburn', hex: 0x6d311f },
  { label: 'Sand Blonde', hex: 0xb89664 },
  { label: 'Silver Ash', hex: 0xc8d0dc },
  { label: 'Cyan Tint', hex: 0x0891b2 },
];

export const CLOTHING_COLORS: Array<{ label: string; hex: number }> = [
  { label: 'Slate Navy', hex: 0x1e3a5f },
  { label: 'Carbon Black', hex: 0x1e2430 },
  { label: 'Teal Cyan', hex: 0x0f766e },
  { label: 'Crimson', hex: 0x991b1b },
  { label: 'Amber Ochre', hex: 0xb45309 },
  { label: 'Cobalt', hex: 0x2563eb },
  { label: 'Olive Sage', hex: 0x3f6212 },
  { label: 'Chalk White', hex: 0xe2e8f0 },
];

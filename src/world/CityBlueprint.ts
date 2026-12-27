import * as THREE from 'three';

export type DistrictType =
  | 'core_plaza'
  | 'downtown_cbd'
  | 'office_tech'
  | 'commercial_mall'
  | 'residential_apts'
  | 'university_hospital'
  | 'industrial_port'
  | 'park_lake'
  | 'suburban'
  | 'countryside';

export const WORLD_SIZE = 1280;
export const WORLD_HALF = 640;
export const CHUNK_SIZE = 128;
export const CHUNK_GRID = 10; // 10 x 10 = 100 chunks covering [-640, 640]
export const ROAD_Y = 2.04;
export const WATER_LEVEL = -0.55;

export const ROUNDABOUTS: Array<{ x: number; z: number; outerR: number; innerR: number }> = [
  { x: -18, z: -150, outerR: 17.5, innerR: 7.2 },
  { x: -150, z: 0, outerR: 17.5, innerR: 7.2 },
];

export const CANAL_BRIDGES_Z = [0, -150, -265, 310];

// Underground vehicular tunnel & subterranean parking vault along x = -150, z = 110..230
export const TUNNEL_SPEC = {
  x: -150,
  halfWidth: 7.0,
  zStart: 105,
  zFlatStart: 132,
  zFlatEnd: 198,
  zEnd: 225,
  floorY: -3.2,
  roofY: 2.04,
};

export function getCanalCenterX(z: number): number {
  return 34 + Math.sin(z * 0.025) * 4.5 + Math.cos(z * 0.008) * 3.0;
}

export function isInHarborLake(x: number, z: number): boolean {
  // Large scenic lake basin East of canal in South-Central district
  if (z < 105 || z > 275) return false;
  const dx = (x - 105) / 72;
  const dz = (z - 190) / 82;
  return dx * dx + dz * dz < 1.0;
}

export function getTunnelDepth(x: number, z: number): number {
  const dx = Math.abs(x - TUNNEL_SPEC.x);
  if (dx > TUNNEL_SPEC.halfWidth + 2.5) return 0;
  if (z < TUNNEL_SPEC.zStart || z > TUNNEL_SPEC.zEnd) return 0;

  let zFactor = 0;
  if (z < TUNNEL_SPEC.zFlatStart) {
    zFactor = THREE.MathUtils.smoothstep(z, TUNNEL_SPEC.zStart, TUNNEL_SPEC.zFlatStart);
  } else if (z <= TUNNEL_SPEC.zFlatEnd) {
    zFactor = 1;
  } else {
    zFactor = 1 - THREE.MathUtils.smoothstep(z, TUNNEL_SPEC.zFlatEnd, TUNNEL_SPEC.zEnd);
  }

  const xFactor = 1 - THREE.MathUtils.smoothstep(dx, TUNNEL_SPEC.halfWidth - 0.5, TUNNEL_SPEC.halfWidth + 2.5);
  return zFactor * xFactor * (ROAD_Y - TUNNEL_SPEC.floorY);
}

export function getDistrictAt(x: number, z: number): DistrictType {
  // Preserve original PARALLAX Historic Plaza & 30F Spire core
  if (x >= -82 && x <= 102 && z >= -74 && z <= 74) {
    return 'core_plaza';
  }

  // Grand Central Lake & Lakeside Botanical Park (South-Central)
  if (x >= -95 && x <= 185 && z >= 85 && z <= 295) {
    return 'park_lake';
  }

  // Downtown Financial Business District & Skyscraper Towers (North-Central)
  if (x >= -135 && x <= 115 && z >= -360 && z < -74) {
    return 'downtown_cbd';
  }

  // Modern Office & Tech Campus (North-West)
  if (x >= -360 && x < -135 && z >= -360 && z < -74) {
    return 'office_tech';
  }

  // Commercial Malls & Neon Shopping District (West-Central)
  if (x >= -360 && x < -82 && z >= -74 && z <= 85) {
    return 'commercial_mall';
  }

  // University & General Hospital Civic Campus (South-West)
  if (x >= -360 && x < -95 && z > 85 && z <= 345) {
    return 'university_hospital';
  }

  // Residential High-Rise Apartments (North-East)
  if (x > 115 && x <= 360 && z >= -345 && z < -74) {
    return 'residential_apts';
  }

  // Industrial Warehouses, Cranes & Port Docks (East across Canal)
  if (x > 102 && x <= 410 && z >= -74 && z <= 310) {
    return 'industrial_port';
  }

  // Suburban Neighborhoods (Outer Ring around urban center)
  const r = Math.hypot(x, z);
  if (r < 485 && Math.abs(x) < 470 && Math.abs(z) < 470) {
    return 'suburban';
  }

  return 'countryside';
}

export function isOnCityRoad(x: number, z: number): boolean {
  // 1. Roundabout Exclusion & Rings
  for (const rb of ROUNDABOUTS) {
    const d = Math.hypot(x - rb.x, z - rb.z);
    if (d < rb.innerR) return false;
    if (d <= rb.outerR + 1.5) return true;
  }

  // 2. Main E-W Arterials
  if (Math.abs(z) < 6.4 && Math.abs(x) < 600) return true; // Primary E-W Highway
  if ((Math.abs(z - 46) < 5.0 || Math.abs(z + 46) < 5.0) && x > -340 && x < 24) return true;
  if (Math.abs(z + 150) < 6.2 && x > -380 && x < 360) return true; // Downtown CBD Blvd
  if (Math.abs(z + 265) < 5.6 && x > -380 && x < 360) return true; // North Tech/Skyline Blvd
  if (Math.abs(z - 150) < 5.4 && x > -380 && x < 18) return true; // University / Park Blvd (tunnel goes under!)
  if (Math.abs(z - 310) < 5.6 && x > -380 && x < 360) return true; // South Suburban Parkway

  // 3. Main N-S Avenues
  if (Math.abs(x + 18) < 6.0 && Math.abs(z) < 600) return true; // Central Spine (-18)
  if (Math.abs(x + 56) < 4.8 && Math.abs(z) < 340) return true; // West Core / Metro Ave
  if (Math.abs(x + 150) < 5.8 && Math.abs(z) < 400) return true; // Commercial / University Ave
  if (Math.abs(x + 270) < 5.2 && Math.abs(z) < 360) return true; // West Tech / Mall Ave
  if (Math.abs(x - 76) < 5.2 && (Math.abs(z) < 88 || (z > -340 && z < -46) || (z > 290 && z < 410))) return true;
  if (Math.abs(x - 195) < 5.6 && Math.abs(z) < 350) return true; // East Residential / Industrial Ave
  if (Math.abs(x - 315) < 5.0 && z > -280 && z < 320) return true; // East Logistics Perimeter

  // 4. Suburban Loop Streets
  if ((Math.abs(x + 410) < 4.5 || Math.abs(x - 410) < 4.5) && Math.abs(z) < 360) return true;
  if ((Math.abs(z + 390) < 4.5 || Math.abs(z - 390) < 4.5) && Math.abs(x) < 415) return true;

  return false;
}

export const NEXORA_DISTRICT_NAMES: Record<DistrictType, string> = {
  core_plaza: 'Nexora Central Core',
  downtown_cbd: 'Aether Financial Spires',
  office_tech: 'Synapse Tech Sector',
  commercial_mall: 'Helios Neon Galleria',
  residential_apts: 'Skyline Habitat Rings',
  university_hospital: 'BioMed & Cyber Univ.',
  industrial_port: 'Orbital Cargo Port',
  park_lake: 'BioDome Waterfront',
  suburban: 'Neo-Suburbia Ring',
  countryside: 'Outer Perimeter',
};

export interface DiscoverableLocationSpec {
  id: string;
  name: string;
  district: DistrictType;
  x: number;
  y: number;
  z: number;
  radius: number;
  rewardCredits: number;
}

export const DISCOVERABLE_LOCATIONS: DiscoverableLocationSpec[] = [
  { id: 'loc_core_plaza', name: 'Nexora Central Plaza', district: 'core_plaza', x: -18, y: 2.1, z: 0, radius: 18, rewardCredits: 75 },
  { id: 'loc_apex_spire', name: 'Apex Spire Rooftop Pad (30F)', district: 'core_plaza', x: -11.2, y: 44.6, z: -30.8, radius: 10, rewardCredits: 250 },
  { id: 'loc_aether_spires', name: 'Aether Financial Spires', district: 'downtown_cbd', x: -18, y: 2.1, z: -150, radius: 24, rewardCredits: 120 },
  { id: 'loc_helios_mall', name: 'Helios Neon Galleria', district: 'commercial_mall', x: -210, y: 2.1, z: 0, radius: 24, rewardCredits: 120 },
  { id: 'loc_underground_metro', name: 'Sub-Level Metro Terminal', district: 'university_hospital', x: -150, y: -3.2, z: 165, radius: 16, rewardCredits: 160 },
  { id: 'loc_synapse_tech', name: 'Synapse Research Campus', district: 'office_tech', x: -215, y: 2.1, z: -215, radius: 24, rewardCredits: 120 },
  { id: 'loc_skyway_overlook', name: 'Elevated Skyway Deck', district: 'downtown_cbd', x: -215, y: 9.8, z: -80, radius: 18, rewardCredits: 140 },
  { id: 'loc_biodome_pier', name: 'BioDome Waterfront Pier', district: 'park_lake', x: 44, y: 0.8, z: 190, radius: 18, rewardCredits: 120 },
  { id: 'loc_skyline_habitats', name: 'Skyline Habitat Arcologies', district: 'residential_apts', x: 195, y: 2.1, z: -150, radius: 24, rewardCredits: 120 },
  { id: 'loc_orbital_port', name: 'Orbital Cargo Port', district: 'industrial_port', x: 195, y: 2.1, z: 80, radius: 26, rewardCredits: 130 },
];


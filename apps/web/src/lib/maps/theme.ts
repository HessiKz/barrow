/**
 * Every colour the map draws with. Change the app palette here and the base
 * map, route, pins, courier, location dot and controls all follow.
 */
export const MAP_COLORS = {
  // Base map, design v2: airy sky-tinted ground, crisp road hierarchy, bold ink labels.
  land: '#F3F9FD',
  residential: '#EDF6FC',
  institution: '#EAF4FB',
  building: '#E3EEF6',
  buildingLine: '#C9DCE9',
  park: '#D5EFD9',
  water: '#A6DAF5',
  roadMinor: '#FFFFFF',
  roadMinorCasing: '#DCEBF5',
  roadMain: '#FFFFFF',
  roadMainCasing: '#B5DCF2',
  roadMotorway: '#CBE8F8',
  roadMotorwayCasing: '#8CCBEE',
  path: '#CBE2F0',
  rail: '#BFD8E8',
  boundary: '#B2CFE2',

  // Labels: bold ink on white halo for readability over flat sky fields.
  label: '#0B2B45',
  labelStrong: '#0B2B45',
  labelWater: '#0B3A5E',
  labelHalo: '#FFFFFF',
  poi: '#0B2B45',
  poiBadge: '#66BDEA',
  houseNumber: '#3E6E8E',

  // App tokens.
  ink: '#0B2B45',
  paper: '#FFFFFF',
  line: '#D3E3EE',
  sky: '#66BDEA',
  skyTint: '#EAF5FC',
  accent: '#66BDEA',
  accentDeep: '#0B3A5E',
  parcel: '#E8842B',
  route: '#0B2B45',
  routeCasing: '#FFFFFF',
  pinStart: '#0B2B45',
  pinEnd: '#0B2B45',
  userDot: '#0E6BA8',

  // Live traffic overlay (1 free, 2 slow, 3 heavy, 4 jam).
  trafficFree: '#3DBE8B',
  trafficSlow: '#F5A623',
  trafficHeavy: '#E5484D',
  trafficJam: '#8E1B2C',
} as const;

export const MAP_FONT = 'Estedad, Tahoma, sans-serif';

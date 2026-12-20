/** Look of each world. Colours are sRGB hex. Zones repeat after the last one. */
export interface Zone {
  name: string;
  haze: number; // fog and horizon
  skyMid: number;
  skyTop: number;
  sun: number;
  sunPower: number;
  hemiSky: number;
  hemiGround: number;
  hemiPower: number;
  snow: number; // tint of the snow itself
  rock: number;
  foliage: number;
  glow: number; // crystals, lanterns, gates
  aurora: number; // 0..1
  embers: number; // 0..1
}

export const ZONES: Zone[] = [
  { name: 'Blue Summit', haze: 0xd9dde4, skyMid: 0x5c97d6, skyTop: 0x123f86, sun: 0xffdba6, sunPower: 3.3, hemiSky: 0x86b2f5, hemiGround: 0xb9c8e6, hemiPower: 0.72, snow: 0xffffff, rock: 0x6f6a68, foliage: 0x17402f, glow: 0xffc21f, aurora: 0, embers: 0 },
  { name: 'Aurora Night', haze: 0x2b4570, skyMid: 0x1a3264, skyTop: 0x060c26, sun: 0xcfe0ff, sunPower: 2.5, hemiSky: 0x7f9fe0, hemiGround: 0x4f7f9a, hemiPower: 0.95, snow: 0xdbe7f8, rock: 0x3d4668, foliage: 0x12383f, glow: 0x3dffd0, aurora: 1, embers: 0 },
  { name: 'Ember Ridge', haze: 0x8a3a2c, skyMid: 0x6b2430, skyTop: 0x1c0c1c, sun: 0xff8f4a, sunPower: 3.1, hemiSky: 0xff9d80, hemiGround: 0x6a4550, hemiPower: 0.95, snow: 0xe9d5d3, rock: 0x3a2c30, foliage: 0x2b2426, glow: 0xff5a1a, aurora: 0, embers: 1 },
];

export const zoneOf = (index: number): Zone => ZONES[index % ZONES.length]!;

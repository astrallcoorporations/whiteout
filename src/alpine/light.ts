import * as THREE from 'three';
import type { Light } from './types';

export interface Mood {
  sun: THREE.Vector3;
  /** Where the sun is seen, when that is lower than where its light comes from: low enough to look at, with the run still lit. */
  disc?: THREE.Vector3;
  sunColor: THREE.Color;
  /** Straight up, a third of the way down, and along the horizon. */
  top: THREE.Color;
  mid: THREE.Color;
  low: THREE.Color;
  /** Haze lit from behind, around the sun. */
  glow: THREE.Color;
  /** Light from the whole sky on snow facing up, and light coming back off the snow. */
  ambient: THREE.Color;
  bounce: THREE.Color;
  /** Haze per metre, how fast it thins with height, and the valley mist: density, top (m), thickness. */
  haze: number;
  thin: number;
  mist: number;
  mistTop: number;
  mistDepth: number;
  cloud: number;
  stars: number;
  aurora: number;
  snowfall: number;
  exposure: number;
  /** 0 cool .. 1 warm grade. */
  warmth: number;
  /** Lit windows. */
  lamps: number;
}

const hex = (r: number, g: number, b: number) => new THREE.Color(r, g, b);
const dir = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).normalize();

export const MOODS: Record<Light, Mood> = {
  golden: {
    sun: dir(-0.3, 0.28, -1),
    disc: dir(-0.17, 0.165, -1),
    sunColor: hex(4.7, 3.45, 2.35),
    top: hex(0.34, 0.49, 0.9),
    mid: hex(0.84, 0.98, 1.4),
    low: hex(1.3, 1.12, 1.26),
    glow: hex(4.8, 2.6, 1.05),
    ambient: hex(0.50, 0.62, 1.06),
    bounce: hex(0.40, 0.43, 0.60),
    haze: 0.00021,
    thin: 0.0008,
    mist: 0.0008,
    mistTop: 660,
    mistDepth: 110,
    cloud: 0.34,
    stars: 0,
    aurora: 0,
    snowfall: 0,
    exposure: 0.29,
    warmth: 0.42,
    lamps: 1,
  },
  day: {
    sun: dir(-0.75, 0.82, -0.62),
    sunColor: hex(5.6, 5.1, 4.4),
    top: hex(0.09, 0.24, 0.66),
    mid: hex(0.26, 0.5, 0.95),
    low: hex(0.72, 0.86, 1.02),
    glow: hex(0.7, 0.62, 0.5),
    ambient: hex(0.42, 0.62, 1.05),
    bounce: hex(0.42, 0.46, 0.54),
    haze: 0.00007,
    thin: 0.0011,
    mist: 0.0003,
    mistTop: 620,
    mistDepth: 80,
    cloud: 0.42,
    stars: 0,
    aurora: 0,
    snowfall: 0,
    exposure: 0.5,
    warmth: 0.45,
    lamps: 0.15,
  },
  overcast: {
    sun: dir(-0.5, 0.75, -0.7),
    sunColor: hex(0.95, 0.98, 1.05),
    top: hex(0.42, 0.49, 0.6),
    mid: hex(0.55, 0.62, 0.73),
    low: hex(0.72, 0.78, 0.86),
    glow: hex(0.18, 0.17, 0.16),
    ambient: hex(0.72, 0.82, 1),
    bounce: hex(0.42, 0.46, 0.52),
    haze: 0.00024,
    thin: 0.0009,
    mist: 0.0014,
    mistTop: 760,
    mistDepth: 150,
    cloud: 1,
    stars: 0,
    aurora: 0,
    snowfall: 0.18,
    exposure: 0.78,
    warmth: 0.35,
    lamps: 0.6,
  },
  storm: {
    sun: dir(-0.5, 0.6, -0.8),
    sunColor: hex(0.42, 0.46, 0.54),
    top: hex(0.28, 0.34, 0.44),
    mid: hex(0.36, 0.42, 0.52),
    low: hex(0.44, 0.51, 0.6),
    glow: hex(0.08, 0.08, 0.08),
    ambient: hex(0.52, 0.62, 0.8),
    bounce: hex(0.28, 0.32, 0.38),
    haze: 0.0024,
    thin: 0.0004,
    mist: 0.002,
    mistTop: 900,
    mistDepth: 260,
    cloud: 1,
    stars: 0,
    aurora: 0,
    snowfall: 1,
    exposure: 1.05,
    warmth: 0.25,
    lamps: 1,
  },
  aurora: {
    sun: dir(0.55, 0.62, -0.7),
    sunColor: hex(0.36, 0.5, 0.82),
    top: hex(0.008, 0.018, 0.055),
    mid: hex(0.018, 0.045, 0.105),
    low: hex(0.05, 0.12, 0.19),
    glow: hex(0.05, 0.08, 0.13),
    ambient: hex(0.1, 0.24, 0.36),
    bounce: hex(0.05, 0.09, 0.14),
    haze: 0.00009,
    thin: 0.001,
    mist: 0.0008,
    mistTop: 640,
    mistDepth: 90,
    cloud: 0.16,
    stars: 1,
    aurora: 1,
    snowfall: 0,
    exposure: 1.5,
    warmth: 0.3,
    lamps: 1,
  },
};

type U<T> = { value: T };
const u = <T>(value: T): U<T> => ({ value });

/** One set of uniforms, handed to every material on the mountain, so everything stands in the same air. */
export function makeAir() {
  return {
    uSun: u(new THREE.Vector3(0, 1, 0)),
    uDisc: u(new THREE.Vector3(0, 1, 0)),
    uSunCol: u(new THREE.Color()),
    uTop: u(new THREE.Color()),
    uMid: u(new THREE.Color()),
    uLow: u(new THREE.Color()),
    uGlow: u(new THREE.Color()),
    uAmb: u(new THREE.Color()),
    uBounce: u(new THREE.Color()),
    uHaze: u(new THREE.Vector4()),
    uMist: u(new THREE.Vector3()),
    uTime: u(0),
  };
}
export type Air = ReturnType<typeof makeAir>;

export function setAir(air: Air, m: Mood) {
  air.uSun.value.copy(m.sun);
  air.uDisc.value.copy(m.disc ?? m.sun);
  air.uSunCol.value.copy(m.sunColor);
  air.uTop.value.copy(m.top);
  air.uMid.value.copy(m.mid);
  air.uLow.value.copy(m.low);
  air.uGlow.value.copy(m.glow);
  air.uAmb.value.copy(m.ambient);
  air.uBounce.value.copy(m.bounce);
  air.uHaze.value.set(m.haze, m.thin, 540, 0);
  air.uMist.value.set(m.mist, 1 / m.mistDepth, m.mistTop);
}

/** The sky behind everything, and the same sky as haze in front of everything. */
export const AIR_GLSL = /* glsl */ `
uniform vec3 uSun, uDisc, uSunCol, uTop, uMid, uLow, uGlow, uAmb, uBounce, uMist;
uniform vec4 uHaze;
uniform float uTime;
vec3 skyBase(vec3 d){
  float y = max(d.y, 0.0);
  vec3 c = mix(uLow, uMid, 1.0 - exp(-y * 7.0));
  c = mix(c, uTop, smoothstep(0.08, 0.85, y));
  float s = max(dot(d, uDisc), 0.0);
  float s4 = s * s * s * s;
  return c + uGlow * (s4 * s4 * 0.20 + pow(s, 24.0) * 0.38 + pow(s, 130.0) * 0.9) * exp(-y * 1.9);
}
float layer(float dens, float k, float h0, float dy, float d){
  float t = dy * k;
  float a = dens * exp(clamp(-h0 * k, -20.0, 4.0));
  return a * (abs(t * d) < 0.002 ? d : (1.0 - exp(clamp(-t * d, -60.0, 12.0))) / t);
}
vec3 air(vec3 c, vec3 wp){
  vec3 v = wp - cameraPosition;
  float d = length(v);
  vec3 r = v / d;
  float od = layer(uHaze.x, uHaze.y, cameraPosition.y - uHaze.z, r.y, d);
  float mist = layer(uMist.x, uMist.y, cameraPosition.y - uMist.z, r.y, d);
  vec3 ext = exp(-od * vec3(0.72, 1.0, 1.42) - mist);
  vec3 far = skyBase(normalize(vec3(r.x, max(r.y, 0.0) * 0.6 + 0.015, r.z)));
  // Shadowed air is bluer than lit air: near haze takes the colour overhead, far haze the horizon's.
  far = mix(mix(uMid, far, 0.55), far, smoothstep(500.0, 5000.0, d));
  return c * ext + far * (1.0 - ext);
}
`;

/** Light on snow and stone. */
export const LIT_GLSL = /* glsl */ `
vec3 ambientOn(vec3 n, float sky){
  vec3 side = normalize(vec3(uSun.x, 0.0, uSun.z));
  vec3 c = mix(uBounce, uAmb, n.y * 0.5 + 0.5);
  float s = dot(n, side);
  c *= 0.86 + 0.26 * s;
  c += uGlow * 0.11 * max(s, 0.0);
  return c * sky;
}
vec3 snowLight(vec3 n, vec3 v, float sun, float sky, float grain){
  float l = dot(n, uSun);
  // Light goes into snow and comes out beside where it went in, warmer: a soft edge between lit and unlit.
  float wrap = clamp((l + 0.18) / 1.18, 0.0, 1.0);
  // Low sun still floods a snowfield: every crystal passes light on to the next, so it never falls off like paint would.
  float lit = mix(max(l, 0.0), wrap * wrap, 0.3);
  vec3 c = uSunCol * lit * sun * mix(vec3(1.0, 0.86, 0.80), vec3(1.0), smoothstep(0.0, 0.35, l));
  float graze = 1.0 - max(dot(n, v), 0.0);
  float ahead = max(dot(-v, uSun), 0.0);
  float a2 = ahead * ahead;
  c += uSunCol * sun * graze * graze * graze * (a2 * a2 * 0.9 + 0.03) * smoothstep(-0.05, 0.2, l + 0.1);
  c += uSunCol * sun * grain;
  return c + ambientOn(n, sky);
}
`;

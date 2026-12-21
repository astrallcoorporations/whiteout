import * as THREE from 'three';
import { bendSpeed, bendsNear, deckAt, lineX, surfaceHeight } from './terrain';

const STEPS = 64;
const REACH = 190; // metres ahead
const WIDE = 1.15;

/** The best way down, painted on the snow: gold to follow, red where you have to slow. */
export class LineView {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;

  constructor() {
    const n = (STEPS + 1) * 2;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    geo.setAttribute('along', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    const index: number[] = [];
    for (let i = 0; i < STEPS; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    geo.setIndex(index);
    this.mesh = new THREE.Mesh(
      geo,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        uniforms: { show: { value: 0 }, time: { value: 0 } },
        vertexShader: `
          attribute vec3 along; // across -1..1, metres down the run, 0..1 too fast
          varying vec3 vAlong;
          varying float vFar;
          void main(){
            vAlong = along;
            vec4 p = modelViewMatrix * vec4(position, 1.0);
            vFar = -p.z;
            // Drawn a touch nearer than it is, so the snow never swallows it.
            p.xyz *= 0.985;
            gl_Position = projectionMatrix * p;
          }`,
        fragmentShader: `
          varying vec3 vAlong; varying float vFar;
          uniform float show, time;
          void main(){
            // Arrows running away down the hill.
            float v = fract((vAlong.y - abs(vAlong.x) * -1.6) / 6.0 - time * 1.6);
            float arrow = smoothstep(0.0, 0.06, v) * (1.0 - smoothstep(0.5, 0.56, v));
            float rim = smoothstep(0.82, 0.94, abs(vAlong.x));
            vec3 col = mix(vec3(1.0, 0.72, 0.06), vec3(1.0, 0.12, 0.05), vAlong.z);
            float fade = smoothstep(3.0, 9.0, vFar) * (1.0 - smoothstep(110.0, 180.0, vFar));
            gl_FragColor = vec4(col * 1.25, show * fade * max(arrow * 0.85, rim * 0.7 + 0.16));
            #include <tonemapping_fragment>
          }`,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 3;
  }

  update(distance: number, speed: number, time: number, show: number) {
    this.mesh.visible = show > 0.01;
    if (!this.mesh.visible) return;
    const { uniforms } = this.mesh.material;
    uniforms['show']!.value = show;
    uniforms['time']!.value = time;
    const pos = this.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const along = this.mesh.geometry.getAttribute('along') as THREE.BufferAttribute;
    // Whole metres, so the arrows stay still on the snow instead of swimming with you.
    const step = REACH / STEPS;
    const from = Math.floor((distance - 4) / step) * step;
    for (let i = 0; i <= STEPS; i++) {
      const s = Math.max(0, from + i * step);
      const x = lineX(s);
      const lean = (lineX(s + 1) - lineX(s - 1)) / 2;
      const len = Math.hypot(1, lean);
      const bend = bendsNear(s, 25);
      const hot = bend ? THREE.MathUtils.clamp((speed - bendSpeed(bend)) / 12, 0, 1) : 0;
      for (const side of [0, 1]) {
        const across = side ? 1 : -1;
        const px = x + (across * WIDE) / len;
        const pz = -s + (across * WIDE * lean) / len;
        pos.setXYZ(i * 2 + side, px, Math.max(surfaceHeight(px, pz), deckAt(px, -pz) ?? -Infinity) + 0.14, pz);
        along.setXYZ(i * 2 + side, across, s, hot);
      }
    }
    pos.needsUpdate = along.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

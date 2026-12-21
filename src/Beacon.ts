import * as THREE from 'three';
import { course, lineX, rimHeight } from './terrain';

const TALL = 420;
/** How far ahead the next one shows. */
const SEEN = 950;

/** Places worth steering for, in order: each choice of ways, each cliff, each surprise, and the line. */
const stops = (): number[] => {
  if (course.length === Infinity) return [];
  const marks = course.sections.filter((x) => x.type === 'routes' || x.type === 'leap' || x.type === 'bends').map((x) => x.s);
  return [...marks, ...course.peaks.map((s) => s - 45), course.length].sort((a, b) => a - b);
};

/** Steep's checkpoint: a tall white-hot shaft in an orange glow over the next place to be, a broken ring turning round its foot. */
export class Beacon {
  readonly group = new THREE.Group();
  private shaft: THREE.Mesh<THREE.CylinderGeometry, THREE.ShaderMaterial>;
  private halo: THREE.Mesh<THREE.CylinderGeometry, THREE.ShaderMaterial>;
  private pool: THREE.Mesh<THREE.CircleGeometry, THREE.ShaderMaterial>;
  private ring: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private at = -1;

  constructor() {
    const uniforms = { show: { value: 0 }, time: { value: 0 } };
    const vertex = `varying float up; varying vec3 n; varying vec3 v;
      void main(){ up = position.y / ${TALL.toFixed(1)}; n = normalize(normalMatrix * normal); vec4 p = modelViewMatrix * vec4(position, 1.0); v = normalize(-p.xyz); gl_Position = projectionMatrix * p; }`;
    const glow = (fragment: string) =>
      new THREE.ShaderMaterial({ uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false, vertexShader: vertex, fragmentShader: fragment });
    // The core: white in the middle, orange at its edges, rippling upwards.
    this.shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(1.7, 1.7, TALL, 20, 1, true).translate(0, TALL / 2, 0),
      glow(`varying float up; varying vec3 n; varying vec3 v; uniform float show, time;
        void main(){
          float face = abs(dot(n, v));
          float core = pow(face, 1.4);
          float a = core * pow(1.0 - up, 0.7) * (0.85 + 0.15 * sin(up * 70.0 - time * 6.0));
          vec3 c = mix(vec3(1.0, 0.42, 0.08), vec3(1.0, 0.93, 0.78), pow(face, 6.0));
          gl_FragColor = vec4(c * a * show, a * show);
        }`),
    );
    // A wide soft glow round it, so it reads from far up the mountain.
    this.halo = new THREE.Mesh(
      new THREE.CylinderGeometry(8, 8, TALL, 24, 1, true).translate(0, TALL / 2, 0),
      glow(`varying float up; varying vec3 n; varying vec3 v; uniform float show, time;
        void main(){
          float a = pow(abs(dot(n, v)), 4.0) * pow(1.0 - up, 1.6) * 0.32;
          gl_FragColor = vec4(vec3(1.0, 0.4, 0.1) * a * show, a * show);
        }`),
    );
    // Light pooled on the snow at its foot.
    this.pool = new THREE.Mesh(
      new THREE.CircleGeometry(14, 40).rotateX(-Math.PI / 2).translate(0, 0.4, 0),
      new THREE.ShaderMaterial({
        uniforms,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
        vertexShader: `varying vec2 p; void main(){ p = position.xz / 14.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `varying vec2 p; uniform float show, time;
          void main(){ float r = length(p); float a = pow(max(0.0, 1.0 - r), 2.2) * (0.5 + 0.1 * sin(time * 3.0)); gl_FragColor = vec4(vec3(1.0, 0.5, 0.15) * a * show, a * show); }`,
      }),
    );
    const dash = new THREE.BufferGeometry();
    const pos: number[] = [];
    for (let i = 0; i < 18; i++) {
      const [a, b] = [(i / 18) * Math.PI * 2, ((i + 0.55) / 18) * Math.PI * 2];
      const p = (t: number, r: number) => [Math.cos(t) * r, Math.sin(t) * r, 0];
      pos.push(...p(a, 5.4), ...p(a, 5.7), ...p(b, 5.4), ...p(b, 5.4), ...p(a, 5.7), ...p(b, 5.7));
    }
    dash.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    this.ring = new THREE.Mesh(dash, new THREE.MeshBasicMaterial({ color: 0xff8a2a, transparent: true, side: THREE.DoubleSide, depthWrite: false, fog: false }));
    this.group.add(this.halo, this.shaft, this.pool, this.ring);
    this.group.traverse((o) => {
      o.frustumCulled = false;
      o.renderOrder = 45;
    });
    this.group.visible = false;
  }

  update(distance: number, time: number, on: boolean) {
    const next = on ? stops().find((s) => s > distance + 6) : undefined;
    const gap = next === undefined ? Infinity : next - distance;
    this.group.visible = gap < SEEN;
    if (!this.group.visible || next === undefined) return;
    if (next !== this.at) {
      this.at = next;
      const x = lineX(next);
      this.group.position.set(x, rimHeight(x, -next), -next);
    }
    // Fades as you arrive, so it never blinds you.
    const show = THREE.MathUtils.smoothstep(gap, 12, 70) * (1 - THREE.MathUtils.smoothstep(gap, SEEN - 120, SEEN));
    this.shaft.material.uniforms['show']!.value = show * 0.9;
    this.shaft.material.uniforms['time']!.value = time;
    this.ring.material.opacity = show * 0.9;
    this.ring.rotation.z = time * 0.5;
    this.ring.position.y = 4.5;
  }

  dispose() {
    for (const m of [this.shaft, this.halo, this.pool, this.ring]) {
      m.geometry.dispose();
      m.material.dispose();
    }
  }
}

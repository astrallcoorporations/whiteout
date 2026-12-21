import * as THREE from 'three';
import { course, lineX, rimHeight } from './terrain';

const TALL = 260;

/** Places worth steering for, in order: each choice of ways, each cliff, each surprise, and the line. */
const stops = (): number[] => {
  if (course.length === Infinity) return [];
  const marks = course.sections.filter((x) => x.type === 'routes' || x.type === 'leap' || x.type === 'drop' || x.type === 'bends').map((x) => x.s);
  return [...marks, ...course.peaks.map((s) => s - 45), course.length].sort((a, b) => a - b);
};

/** A tall shaft of orange light over the next place to be, with a broken ring turning round its foot. */
export class Beacon {
  readonly group = new THREE.Group();
  private shaft: THREE.Mesh<THREE.CylinderGeometry, THREE.ShaderMaterial>;
  private ring: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private at = -1;

  constructor() {
    const uniforms = { show: { value: 0 }, time: { value: 0 } };
    this.shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(1.1, 1.1, TALL, 16, 1, true).translate(0, TALL / 2, 0),
      new THREE.ShaderMaterial({
        uniforms,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        vertexShader: `varying float up; varying vec3 n; varying vec3 v;
          void main(){ up = position.y / ${TALL.toFixed(1)}; n = normalize(normalMatrix * normal); vec4 p = modelViewMatrix * vec4(position, 1.0); v = normalize(-p.xyz); gl_Position = projectionMatrix * p; }`,
        fragmentShader: `varying float up; varying vec3 n; varying vec3 v; uniform float show, time;
          void main(){
            float core = pow(abs(dot(n, v)), 1.6);
            float a = core * pow(1.0 - up, 0.9) * (0.86 + 0.14 * sin(up * 60.0 - time * 5.0));
            gl_FragColor = vec4(vec3(1.0, 0.36, 0.06) * a * show, a * show);
          }`,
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
    this.group.add(this.shaft, this.ring);
    this.group.traverse((o) => {
      o.frustumCulled = false;
      o.renderOrder = 45;
    });
    this.group.visible = false;
  }

  update(distance: number, time: number, on: boolean) {
    const next = on ? stops().find((s) => s > distance + 6) : undefined;
    const gap = next === undefined ? Infinity : next - distance;
    this.group.visible = gap < 620;
    if (!this.group.visible || next === undefined) return;
    if (next !== this.at) {
      this.at = next;
      const x = lineX(next);
      this.group.position.set(x, rimHeight(x, -next), -next);
    }
    // Fades as you arrive, so it never blinds you.
    const show = THREE.MathUtils.smoothstep(gap, 12, 70);
    this.shaft.material.uniforms['show']!.value = show * 0.85;
    this.shaft.material.uniforms['time']!.value = time;
    this.ring.material.opacity = show * 0.9;
    this.ring.rotation.z = time * 0.5;
    this.ring.position.y = 4.5;
  }

  dispose() {
    for (const m of [this.shaft, this.ring]) {
      m.geometry.dispose();
      m.material.dispose();
    }
  }
}

import * as THREE from 'three';
import { along, type Alps } from './alps';
import { gatesOf } from './custom';
import { hash } from './field';
import { CHALLENGES, type AlpineMode, type ChallengeInfo, type Region, type StartOptions } from './types';

/** Where each region drops you in: z, metres off the main line, and the way you face. */
export const DROPS: Record<Region['id'], { z: number; off: number }> = {
  'the-summit': { z: 2190, off: 0 },
  'alpine-peaks': { z: 1860, off: 0 },
  backcountry: { z: 1340, off: 58 },
  'forest-run': { z: 420, off: -24 },
  'ski-resort': { z: -640, off: 44 },
};
export const LAKE_Z = -2420;

export interface Mark {
  at: THREE.Vector3;
  /** Half the width of the gap. */
  half: number;
  yaw: number;
  state: 'ahead' | 'done' | 'missed';
}

const headingAt = (z: number) => Math.atan2(-(along(z - 40) - along(z)), 40);

/** What there is to reach on this run, and whether you have. */
export class Course {
  marks: Mark[] = [];
  next = 0;
  info: ChallengeInfo | null = null;
  private poles: THREE.InstancedMesh;
  private blue: THREE.InstancedMesh;
  private flags: THREE.InstancedMesh;
  private arch: THREE.Mesh;

  constructor(private alps: Alps) {
    const p = alps.art.prop;
    const red = alps.material();
    const navy = alps.material();
    navy.uniforms['uTint']!.value = new THREE.Color(0.35, 0.6, 1.9);
    const make = (geo: THREE.BufferGeometry, mat: THREE.Material, n: number) => {
      const m = new THREE.InstancedMesh(geo, mat, n);
      m.frustumCulled = false;
      m.count = 0;
      m.renderOrder = -1045;
      alps.scene.add(m);
      return m;
    };
    this.poles = make(p['gate']!, red, 40);
    this.blue = make(p['gate']!, navy, 40);
    this.flags = make(p['banner']!, alps.material(0, 1), 160);
    this.arch = new THREE.Mesh(p['arch']!, red);
    this.arch.frustumCulled = false;
    this.arch.visible = false;
    alps.scene.add(this.arch);
  }

  /** Where to stand, facing down the hill. */
  start(o: Pick<StartOptions, 'region' | 'map'>) {
    if (o.map) return { ...o.map.start };
    const d = DROPS[o.region];
    return { x: along(d.z) + d.off, z: d.z, yaw: headingAt(d.z) };
  }

  set(o: StartOptions) {
    this.info = o.mode === 'challenge' ? (CHALLENGES.find((c) => c.id === o.challenge) ?? CHALLENGES[0]!) : null;
    this.marks = [];
    this.next = 0;
    const from = DROPS[o.region];
    const { field } = this.alps;
    const put = (x: number, z: number, half: number) => this.marks.push({ at: new THREE.Vector3(x, field.height(x, z), z), half, yaw: headingAt(z), state: 'ahead' });
    if (this.info?.kind === 'gates') {
      const n = this.info.id === 'needle' ? 10 : this.info.id === 'last-light' ? 16 : 8;
      const end = this.info.id === 'last-light' ? -2250 : from.z - n * (this.info.id === 'needle' ? 92 : 148);
      const swing = this.info.id === 'needle' ? 24 : 34;
      const gap = this.info.id === 'needle' ? 4.6 : 6.5;
      for (let i = 1; i <= n; i++) {
        const z = from.z + ((end - from.z) * i) / n;
        put(along(z) + from.off * (1 - i / n) + (i % 2 ? 1 : -1) * swing * (0.6 + 0.4 * (hash(i, n, 901) * 0.5 + 0.5)), z, gap);
      }
    } else if (o.map) {
      for (const g of gatesOf(o.map)) this.marks.push({ at: new THREE.Vector3(g.x, field.height(g.x, g.z), g.z), half: 6.5 * g.size, yaw: g.yaw, state: 'ahead' });
    } else if (o.mode === 'freeride') {
      const far = from.z - LAKE_Z;
      const n = Math.max(3, Math.round(far / 620));
      for (let i = 1; i <= n; i++) {
        const z = from.z - (far * i) / n;
        put(along(z) + (i === n ? 0 : hash(i, 5, 911) * 60), z, 13);
      }
    }
    this.show(o.mode, from.z, o.map?.pieces.filter((p) => p.kind === 'flag'));
  }

  /** Take everything off the hill. */
  strike() {
    for (const i of [this.poles, this.blue, this.flags, this.arch]) i.visible = false;
  }

  private show(mode: AlpineMode, z: number, extra: { x: number; z: number; yaw: number }[] = []) {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const one = new THREE.Vector3(1, 1, 1);
    const { field } = this.alps;
    this.poles.count = this.blue.count = this.flags.count = 0;
    const stand = (mesh: THREE.InstancedMesh, x: number, pz: number, yaw: number) => {
      if (mesh.count < mesh.instanceMatrix.count) mesh.setMatrixAt(mesh.count++, m.compose(new THREE.Vector3(x, field.height(x, pz) - 0.1, pz), q.setFromAxisAngle(up, yaw), one));
    };
    this.marks.forEach((k, i) => {
      const c = Math.cos(k.yaw);
      const s = Math.sin(k.yaw);
      for (const side of [-1, 1]) {
        const x = k.at.x + c * k.half * side;
        const pz = k.at.z - s * k.half * side;
        if (mode === 'freeride') stand(this.flags, x, pz, k.yaw + (side > 0 ? 0 : Math.PI));
        else stand(i % 2 ? this.blue : this.poles, x, pz, k.yaw);
      }
    });
    // Flags beside every jump, so you can see them coming.
    for (const f of extra) stand(this.flags, f.x, f.z, f.yaw);
    for (const k of field.kickers) {
      if (k.shape) continue;
      const c = Math.cos(k.yaw);
      const s = Math.sin(k.yaw);
      for (const side of [-1, 1]) stand(this.flags, k.x + c * k.width * 0.72 * side, k.z - s * k.width * 0.72 * side, k.yaw + (side > 0 ? 0 : Math.PI));
    }
    const az = z - 22;
    this.arch.position.set(along(az) + (this.marks.length || mode !== 'challenge' ? 0 : 0), 0, az);
    this.arch.position.y = field.height(this.arch.position.x, az) - 0.2;
    this.arch.rotation.y = headingAt(az);
    this.arch.visible = mode === 'challenge' && z > 1000;
    const last = this.marks[this.marks.length - 1];
    if (mode === 'custom' && last) {
      // The last gate is the finish, and stands under the arch.
      this.arch.position.set(last.at.x, last.at.y - 0.2, last.at.z);
      this.arch.rotation.y = last.yaw;
      this.arch.scale.set(Math.max(0.7, last.half / 6.5), 1, 1);
      this.arch.visible = true;
    } else this.arch.scale.setScalar(1);
    for (const i of [this.poles, this.blue, this.flags]) {
      i.instanceMatrix.needsUpdate = true;
      i.visible = i.count > 0;
    }
  }

  get target(): Mark | null {
    return this.marks[this.next] ?? null;
  }

  /** Has the line been crossed since the last look? */
  pass(was: THREE.Vector3, now: THREE.Vector3): 'done' | 'missed' | null {
    const k = this.target;
    if (!k) return null;
    const fx = -Math.sin(k.yaw);
    const fz = -Math.cos(k.yaw);
    const a = (was.x - k.at.x) * fx + (was.z - k.at.z) * fz;
    const b = (now.x - k.at.x) * fx + (now.z - k.at.z) * fz;
    // Long gone past it some other way, and never to come back up.
    const lost = a > 0 && now.y < k.at.y - 16 && Math.hypot(now.x - k.at.x, now.z - k.at.z) > k.half + 40;
    if ((a > 0 || b <= 0) && !lost) return null;
    const across = Math.abs((now.x - k.at.x) * Math.cos(k.yaw) - (now.z - k.at.z) * Math.sin(k.yaw));
    k.state = !lost && across < k.half + 0.6 ? 'done' : 'missed';
    this.next++;
    return k.state;
  }
}

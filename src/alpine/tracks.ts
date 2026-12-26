import * as THREE from 'three';

const SIZE = 2048;
/** Metres the map covers. It wraps round, always centred on the rider. */
export const TRACK_SPAN = 64;

/** Grooves pressed into the snow around the rider, kept as a small height map the ground reads. */
export class Tracks {
  readonly target: THREE.WebGLRenderTarget;
  readonly centre = new THREE.Vector3(0, 0, TRACK_SPAN);
  private scene = new THREE.Scene();
  private cam = new THREE.OrthographicCamera(0, 1, 1, 0, -1, 1);
  private geo = new THREE.BufferGeometry();
  private pos = new Float32Array(64 * 9 * 4 * 3);
  private edge = new Float32Array(64 * 9 * 4 * 2);
  private quads = 0;
  private wipe: THREE.Mesh;
  private wipes: [number, number, number, number][] = [];
  private fresh = true;

  constructor(private renderer: THREE.WebGLRenderer) {
    this.target = new THREE.WebGLRenderTarget(SIZE, SIZE, { format: THREE.RedFormat, type: THREE.UnsignedByteType, depthBuffer: false });
    this.target.texture.wrapS = this.target.texture.wrapT = THREE.RepeatWrapping;
    this.target.texture.minFilter = this.target.texture.magFilter = THREE.LinearFilter;
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('edge', new THREE.BufferAttribute(this.edge, 2).setUsage(THREE.DynamicDrawUsage));
    const idx: number[] = [];
    for (let i = 0; i < 64 * 9; i++) idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3);
    this.geo.setIndex(idx);
    const pen = new THREE.Mesh(
      this.geo,
      new THREE.ShaderMaterial({
        blending: THREE.CustomBlending,
        blendEquation: THREE.MaxEquation,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneFactor,
        depthTest: false,
        side: THREE.DoubleSide,
        vertexShader: 'attribute vec2 edge; varying vec2 vE; void main(){ vE = edge; gl_Position = projectionMatrix * vec4(position, 1.0); }',
        // A groove with a small raised lip on each side.
        fragmentShader: 'varying vec2 vE; void main(){ float a = abs(vE.x); float g = 1.0 - smoothstep(0.3, 1.0, a); gl_FragColor = vec4(g * vE.y, 0.0, 0.0, 1.0); }',
      }),
    );
    pen.frustumCulled = false;
    this.wipe = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0, depthTest: false }));
    this.wipe.frustumCulled = false;
    this.wipe.renderOrder = -1;
    this.scene.add(pen, this.wipe);
  }

  /** One pressed strip from a to b, `wide` metres across. */
  press(ax: number, az: number, bx: number, bz: number, wide: number, depth: number) {
    const dx = bx - ax;
    const dz = bz - az;
    const l = Math.hypot(dx, dz);
    if (l < 0.001 || l > 6 || this.quads > 62 * 9) return;
    const nx = (-dz / l) * wide * 0.5;
    const nz = (dx / l) * wide * 0.5;
    const ox = Math.floor(ax / TRACK_SPAN) * TRACK_SPAN;
    const oz = Math.floor(az / TRACK_SPAN) * TRACK_SPAN;
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const x = ax - ox + i * TRACK_SPAN;
        const z = az - oz + j * TRACK_SPAN;
        if (x < -8 || z < -8 || x > TRACK_SPAN + 8 || z > TRACK_SPAN + 8) continue;
        const o = this.quads++ * 12;
        const k = 1 / TRACK_SPAN;
        this.pos.set([(x + nx) * k, (z + nz) * k, 0, (x - nx) * k, (z - nz) * k, 0, (x + dx + nx) * k, (z + dz + nz) * k, 0, (x + dx - nx) * k, (z + dz - nz) * k, 0], o);
        this.edge.set([1, depth, -1, depth, 1, depth, -1, depth], (o / 12) * 8);
      }
  }

  /** Follow the rider, forgetting what is about to wrap round into view. */
  update(x: number, z: number) {
    const c = this.centre;
    const step = TRACK_SPAN / 64;
    const nx = Math.round(x / step) * step;
    const nz = Math.round(z / step) * step;
    const half = TRACK_SPAN / 2;
    if (this.fresh || Math.abs(nx - c.x) > half || Math.abs(nz - c.y) > half) this.wipes = [[0, 0, TRACK_SPAN, TRACK_SPAN]];
    else {
      if (nx !== c.x) this.wipes.push([nx > c.x ? c.x + half : nx - half, 0, Math.abs(nx - c.x), TRACK_SPAN]);
      if (nz !== c.y) this.wipes.push([0, nz > c.y ? c.y + half : nz - half, TRACK_SPAN, Math.abs(nz - c.y)]);
    }
    this.fresh = false;
    c.set(nx, nz, TRACK_SPAN);
    if (!this.quads && !this.wipes.length) return;
    const r = this.renderer;
    const before = r.getRenderTarget();
    const auto = r.autoClear;
    r.autoClear = false;
    r.setRenderTarget(this.target);
    const pen = this.scene.children[0]!;
    pen.visible = false;
    this.wipe.visible = true;
    for (const [wx, wz, w, h] of this.wipes) {
      const ax = ((wx % TRACK_SPAN) + TRACK_SPAN) % TRACK_SPAN;
      const az = ((wz % TRACK_SPAN) + TRACK_SPAN) % TRACK_SPAN;
      for (const sx of w < TRACK_SPAN ? [0, -1] : [0])
        for (const sz of h < TRACK_SPAN ? [0, -1] : [0]) {
          this.wipe.scale.set(w / TRACK_SPAN, h / TRACK_SPAN, 1);
          this.wipe.position.set((ax + w / 2) / TRACK_SPAN + sx, (az + h / 2) / TRACK_SPAN + sz, 0);
          r.render(this.scene, this.cam);
        }
    }
    this.wipes.length = 0;
    if (this.quads) {
      pen.visible = true;
      this.wipe.visible = false;
      this.geo.setDrawRange(0, this.quads * 6);
      this.geo.getAttribute('position').needsUpdate = true;
      this.geo.getAttribute('edge').needsUpdate = true;
      r.render(this.scene, this.cam);
      this.quads = 0;
    }
    r.setRenderTarget(before);
    r.autoClear = auto;
  }

  clear() {
    this.fresh = true;
  }

  dispose() {
    this.target.dispose();
    this.geo.dispose();
  }
}

import * as THREE from 'three';

const MAX = 8;
const LIFE = 40; // seconds a hole stays open

/** Holes punched through lake ice: dark water, a ring of broken plates, slush round the rim. They freeze over again in time. */
export class IceHoles {
  readonly group = new THREE.Group();
  private holes: { root: THREE.Group; age: number; mats: THREE.Material[] }[] = [];
  private water = new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2);
  private plate = new THREE.CylinderGeometry(1, 1, 0.1, 5);

  /** A hole `size` metres across at a point on the ice, its plates tipped along `yaw`. */
  punch(at: THREE.Vector3, size: number, yaw: number) {
    if (this.holes.length >= MAX) this.drop(0);
    const root = new THREE.Group();
    root.position.set(at.x, at.y + 0.03, at.z);
    root.rotation.y = yaw;
    const water = new THREE.MeshStandardMaterial({
      color: 0x06202f,
      roughness: 0.05,
      metalness: 0.2,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
    });
    const slush = new THREE.MeshStandardMaterial({
      color: 0xcfe8f2,
      roughness: 0.5,
      transparent: true,
      opacity: 0.9,
    });
    const ice = new THREE.MeshStandardMaterial({
      color: 0x9fd6ee,
      roughness: 0.12,
      transparent: true,
      opacity: 0.85,
    });
    const hole = new THREE.Mesh(this.water, water);
    hole.scale.set(size * 0.55, 1, size * 0.8);
    hole.renderOrder = 2;
    root.add(hole);
    const rim = new THREE.Mesh(this.water, slush);
    rim.scale.set(size * 0.78, 1, size * 1.05);
    rim.position.y = -0.01;
    root.add(rim);
    // Broken plates tipped up round the edge, the way a punched pane folds back.
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + Math.random() * 0.4;
      const r = size * (0.55 + Math.random() * 0.15);
      const p = new THREE.Mesh(this.plate, ice);
      p.scale.set(0.25 + Math.random() * 0.35, 1, 0.2 + Math.random() * 0.3);
      p.position.set(Math.cos(a) * r * 0.75, 0.05, Math.sin(a) * r);
      p.rotation.set((Math.random() - 0.5) * 0.9, a, (Math.random() - 0.5) * 0.9);
      root.add(p);
    }
    this.group.add(root);
    this.holes.push({ root, age: 0, mats: [water, slush, ice] });
  }

  update(dt: number) {
    for (let i = this.holes.length - 1; i >= 0; i--) {
      const h = this.holes[i]!;
      h.age += dt;
      if (h.age > LIFE) this.drop(i);
    }
  }

  /** A new run: every hole freezes back over. */
  clear() {
    while (this.holes.length) this.drop(0);
  }

  private drop(i: number) {
    const h = this.holes[i]!;
    this.group.remove(h.root);
    for (const m of h.mats) m.dispose();
    this.holes.splice(i, 1);
  }

  dispose() {
    this.clear();
    this.water.dispose();
    this.plate.dispose();
  }
}

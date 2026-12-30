import * as THREE from 'three';

const CONTROL = [
  [0, -260], [12, 0], [-20, 255], [-130, 470], [-335, 560], [-520, 440], [-505, 225],
  [-335, 95], [-300, -90], [-435, -255], [-435, -465], [-255, -590], [-70, -500],
];

/** Closed racing line with arc-length lookups and ordered checkpoints. */
export class Track {
  constructor() {
    this.curve = new THREE.CatmullRomCurve3(CONTROL.map(([x, z]) => new THREE.Vector3(x, 0, z)), true, 'centripetal');
    this.curve.arcLengthDivisions = 1200;
    this.length = this.curve.getLength();
    this.n = 720;
    const start = 190 / this.length;
    this.pts = [];
    this.dirs = [];
    for (let i = 0; i < this.n; i++) {
      const u = (start + i / this.n) % 1;
      this.pts.push(this.curve.getPointAt(u));
      this.dirs.push(this.curve.getTangentAt(u).setY(0).normalize());
    }
    // Signed curvature (+ = left), smoothed, for AI braking.
    this.curv = this.dirs.map((d, i) => {
      const e = this.dirs[(i + 6) % this.n];
      const cross = d.z * e.x - d.x * e.z;
      return cross / ((6 / this.n) * this.length);
    });
    this.gateHalf = 18;
    this.gateCount = 12;
    this.gates = [];
    for (let g = 0; g < this.gateCount; g++) {
      const s = g / this.gateCount;
      this.gates.push({ index: g, s, pos: this.pointAt(s), dir: this.dirAt(s) });
    }
  }

  idx(s) { return ((Math.floor(s * this.n) % this.n) + this.n) % this.n; }

  pointAt(s, out = new THREE.Vector3()) {
    const f = (((s % 1) + 1) % 1) * this.n;
    const i = Math.floor(f) % this.n;
    return out.lerpVectors(this.pts[i], this.pts[(i + 1) % this.n], f - Math.floor(f));
  }

  dirAt(s) { return this.dirs[this.idx(((s % 1) + 1) % 1)].clone(); }

  /** Nearest arc position, searched near a hint so it can't jump across the course. */
  locate(x, z, hint = null) {
    let best = 1e18;
    let bi = 0;
    const from = hint === null ? 0 : -14;
    const to = hint === null ? this.n : 26;
    const h = hint === null ? 0 : Math.round(hint * this.n);
    for (let k = from; k < to; k++) {
      const i = (((h + k) % this.n) + this.n) % this.n;
      const p = this.pts[i];
      const d = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d < best) { best = d; bi = i; }
    }
    const p = this.pts[bi];
    const d = this.dirs[bi];
    const lon = (x - p.x) * d.x + (z - p.z) * d.z;
    const lat = (x - p.x) * d.z - (z - p.z) * d.x; // + = left of the racing line
    return { s: (((bi / this.n + lon / this.length) % 1) + 1) % 1, lat, dist: Math.sqrt(best) };
  }

  gridSlot(i) {
    const back = 16 + Math.floor(i / 2) * 15 + (i % 2) * 6;
    const s = -back / this.length;
    const dir = this.dirAt(s);
    const pos = this.pointAt(s).add(new THREE.Vector3(dir.z, 0, -dir.x).multiplyScalar(i % 2 ? -6 : 6));
    return { pos, yaw: Math.atan2(dir.x, dir.z), s: ((s % 1) + 1) % 1 };
  }
}

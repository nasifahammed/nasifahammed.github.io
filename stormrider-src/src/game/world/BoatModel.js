import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { patchMaterial } from '../render/materials.js';
import { setWaterLayer } from '../render/globals.js';
import { DETAIL, bakeVertexAO, createHullMaps } from '../render/SurfaceMaps.js';

/*
 * Offshore V-hull, 10 m. +Z is the bow, +X is port, y = 0 is the waterline at
 * rest. The painted skin shares one livery atlas; every fitting is merged into
 * a single "kit" mesh with per-vertex PBR values. A boat is ~6 draw calls.
 */
const Z0 = -4.6;
const LEN = 10;
const lerp = THREE.MathUtils.lerp;
const clamp = THREE.MathUtils.clamp;
const sstep = THREE.MathUtils.smoothstep;

// Atlas regions in UV space: [u0, v0, u1, v1]
const UV = {
  port: [0, 0.75, 1, 1],
  star: [0, 0.5, 1, 0.75],
  deck: [0, 0.0, 1, 0.42],
  dark: [0.02, 0.44, 0.1, 0.48],
  accent: [0.14, 0.44, 0.22, 0.48],
  main: [0.26, 0.44, 0.34, 0.48],
  belly: [0.38, 0.44, 0.46, 0.48],
};

function section(t) {
  const u = Math.max(0, (t - 0.34) / 0.66);
  const xs = 1.36 * (1 - u ** 2.35) * (0.93 + 0.07 * sstep(t, 0, 0.35)) + 0.012;
  const ys = 0.70 + 0.34 * t * t - 0.05 * Math.sin(Math.PI * t);
  const xc = xs * (0.93 - 0.34 * u ** 1.4);
  const yc = 0.02 + 0.66 * u ** 2.5;
  const s = Math.max(0, (t - 0.52) / 0.48);
  const yk = -0.52 + 1.30 * s ** 2.7;
  return { xs, ys, xc, yc, yk, u };
}

/** Skin a grid of points; `smooth` normals within the panel, hard edges at its border. */
function skin(rows, uvOf, outward) {
  const h = rows.length;
  const w = rows[0].length;
  const pos = [];
  const uv = [];
  const idx = [];
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const p = rows[j][i];
      pos.push(p[0], p[1], p[2]);
      const q = uvOf(p, i / (w - 1), j / (h - 1));
      uv.push(q[0], q[1]);
    }
  }
  for (let j = 0; j < h - 1; j++) {
    for (let i = 0; i < w - 1; i++) {
      const a = j * w + i, b = a + 1, c = a + w, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // Orient by voting against an expected outward direction.
  const n = g.attributes.normal;
  let vote = 0;
  for (let k = 0; k < n.count; k++) {
    const o = outward(pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]);
    vote += n.getX(k) * o[0] + n.getY(k) * o[1] + n.getZ(k) * o[2];
  }
  if (vote < 0) {
    for (let k = 0; k < idx.length; k += 3) [idx[k + 1], idx[k + 2]] = [idx[k + 2], idx[k + 1]];
    g.setIndex(idx);
    g.computeVertexNormals();
  }
  return g;
}

const patchUV = (r) => (p, a, b) => [lerp(r[0], r[2], a * 0.8 + 0.1), lerp(r[1], r[3], b * 0.8 + 0.1)];
const sideUV = (sideX) => (p) => {
  const t = clamp((p[2] - Z0) / LEN, 0, 1);
  const { ys, yc } = section(t);
  const v = clamp((p[1] - yc) / Math.max(ys - yc, 0.05), 0, 1);
  const r = sideX > 0 ? UV.port : UV.star;
  // Port reads bow-left, starboard reads bow-right, so lettering is never mirrored.
  const u = sideX > 0 ? 1 - t : t;
  return [lerp(r[0] + 0.004, r[2] - 0.004, u), lerp(r[1] + 0.006, r[3] - 0.006, v)];
};
const deckUV = (p) => [
  lerp(0.004, 0.996, clamp((p[2] - Z0) / LEN, 0, 1)),
  lerp(UV.deck[1] + 0.005, UV.deck[3] - 0.005, clamp(p[0] / 2.8 + 0.5, 0, 1)),
];

// Cockpit opening: half-width as a function of z, elliptical at both ends.
const CK = { z0: -1.95, z1: 1.45, w: 0.98 };
function cockpitHalf(z) {
  if (z <= CK.z0 || z >= CK.z1) return 0;
  const a = clamp((z - CK.z0) / 0.55, 0, 1);
  const b = clamp((CK.z1 - z) / 1.5, 0, 1);
  return CK.w * Math.sqrt(1 - (1 - a) ** 2.4) * Math.sqrt(1 - (1 - b) ** 2);
}
function deckY(x, z) {
  const t = clamp((z - Z0) / LEN, 0, 1);
  const { xs, ys } = section(t);
  const k = clamp(Math.abs(x) / Math.max(xs, 0.05), 0, 1);
  const crown = 0.17 * (1 - k * k) * sstep(1 - t, 0, 0.3);
  // Sculpted spine and paired channels along the foredeck
  const fore = sstep(t, 0.55, 0.72) * (1 - sstep(t, 0.86, 1.0));
  const spine = 0.075 * Math.exp(-((x / 0.24) ** 4)) * fore;
  const chan = -0.045 * Math.exp(-(((Math.abs(x) - 0.46) / 0.13) ** 2)) * fore;
  return ys + 0.055 + crown + spine + chan;
}

function hullPaint(detail) {
  const NZ = detail ? 72 : 20;
  const parts = [];
  const ts = Array.from({ length: NZ + 1 }, (_, i) => 1 - (1 - i / NZ) ** 1.25);
  for (const sx of [1, -1]) {
    const col = (fn) => ts.map((t) => fn(section(t), Z0 + t * LEN, t));
    const pt = (x, y, z) => [x * sx, y, z];
    // Bottom: deadrise panels broken by two lifting strakes
    const strakes = detail ? [[0, 0.36], [0.36, 0.7], [0.7, 1]] : [[0, 1]];
    for (const [f0, f1] of strakes) {
      parts.push(skin(col((s, z) => {
        const lip = f0 > 0 ? 0.045 : 0;
        const row = [];
        for (let k = 0; k <= 3; k++) {
          const f = lerp(f0, f1, k / 3);
          const x = s.xc * f + (k === 0 ? 0 : 0) + lip * (1 - k / 3) * 0;
          row.push(pt(x, lerp(s.yk, s.yc, f ** 0.94) - (k === 3 && f1 < 1 ? 0.0 : 0), z));
        }
        return row;
      }), patchUV(UV.belly), (x) => [Math.sign(x) * 0.3, -1, 0]));
      if (f1 < 1) {
        // strake: a sharp wedge along the panel join
        parts.push(skin(col((s, z) => {
          const x = s.xc * f1, y = lerp(s.yk, s.yc, f1 ** 0.94), k = clamp(s.xc * 1.4, 0, 1);
          return [pt(x - 0.10 * k, y - 0.052 * k, z), pt(x + 0.015 * k, y - 0.055 * k, z)];
        }), patchUV(UV.dark), () => [0, -1, 0]));
        parts.push(skin(col((s, z) => {
          const x = s.xc * f1, y = lerp(s.yk, s.yc, f1 ** 0.94), k = clamp(s.xc * 1.4, 0, 1);
          return [pt(x + 0.015 * k, y - 0.055 * k, z), pt(x + 0.02 * k, y + 0.02 * k, z)];
        }), patchUV(UV.dark), (x) => [Math.sign(x), 0, 0]));
      }
    }
    // Chine flat
    parts.push(skin(col((s, z) => {
      const k = clamp(s.xs * 1.2, 0, 1) * 0.075;
      return [pt(s.xc, s.yc, z), pt(s.xc + k, s.yc - 0.018, z)];
    }), patchUV(UV.accent), () => [0, -1, 0]));
    // Topsides: lower panel flares out to a knuckle, shadow groove, upper panel tucks to the sheer
    const kn = 0.56;
    parts.push(skin(col((s, z, t) => {
      const x0 = s.xc + clamp(s.xs * 1.2, 0, 1) * 0.075;
      const row = [];
      for (let k = 0; k <= 5; k++) {
        const f = (k / 5) * kn;
        const flare = -0.07 * Math.sin((f / kn) * Math.PI) * sstep(t, 0.3, 0.8) * clamp(s.xs, 0, 1);
        row.push(pt(lerp(x0, s.xs + 0.02 * clamp(s.xs, 0, 1), f / kn) + flare, lerp(s.yc - 0.018, s.ys, f), z));
      }
      return row;
    }), sideUV(sx), (x) => [Math.sign(x), 0, 0]));
    const gv = 0.045;
    parts.push(skin(col((s, z) => {
      const k = clamp(s.xs, 0, 1);
      const y = lerp(s.yc - 0.018, s.ys, kn);
      return [pt(s.xs + 0.02 * k, y, z), pt(s.xs - 0.022 * k, y + 0.012, z), pt(s.xs - 0.022 * k, y + gv * 0.7, z), pt(s.xs + 0.012 * k, y + gv, z)];
    }), patchUV(UV.accent), (x) => [Math.sign(x), 0, 0]));
    parts.push(skin(col((s, z) => {
      const k = clamp(s.xs, 0, 1);
      const y0 = lerp(s.yc - 0.018, s.ys, kn) + gv;
      const row = [];
      for (let q = 0; q <= 4; q++) {
        const f = q / 4;
        row.push(pt(s.xs + (0.012 - 0.055 * f * f) * k, lerp(y0, s.ys, f), z));
      }
      return row;
    }), sideUV(sx), (x) => [Math.sign(x), 0, 0]));
    // Rolled gunwale onto deck, then deck to centreline or cockpit coaming
    const zs = [];
    const step = detail ? 0.075 : 0.4;
    for (let z = Z0; z < Z0 + LEN - 1e-3; z += step) zs.push(z);
    zs.push(Z0 + LEN);
    parts.push(skin(zs.map((z) => {
      const s = section((z - Z0) / LEN);
      const k = clamp(s.xs, 0, 1);
      const inner = Math.max(cockpitHalf(z), 0);
      const edge = Math.max(s.xs - 0.13 * k, 0);
      const row = [pt(s.xs - 0.043 * k, s.ys, z), pt(s.xs - 0.06 * k, s.ys + 0.035, z)];
      const M = detail ? 14 : 5;
      for (let q = 0; q <= M; q++) {
        const x = lerp(edge, Math.min(inner, edge), q / M);
        row.push(pt(x, deckY(x, z), z));
      }
      return row;
    }), deckUV, () => [0, 1, 0]));
  }
  // Transom, slightly raked
  {
    const s = section(0);
    const rows = [];
    for (let j = 0; j <= 6; j++) {
      const f = j / 6;
      const y = lerp(s.yk, s.ys, f);
      const half = y < s.yc ? s.xc * ((y - s.yk) / (s.yc - s.yk)) : lerp(s.xc + 0.075, s.xs - 0.03, (y - s.yc) / (s.ys - s.yc));
      rows.push(Array.from({ length: 9 }, (_, i) => [half * (i / 4 - 1), y, Z0]));
    }
    parts.push(skin(rows, patchUV(UV.dark), () => [0, 0, -1]));
    const top = [];
    for (let i = 0; i <= 12; i++) {
      const x = (s.xs - 0.05) * (i / 6 - 1);
      top.push([[x, s.ys, Z0], [x, deckY(x, Z0), Z0]]);
    }
    parts.push(skin(top, patchUV(UV.main), () => [0, 0, -1]));
  }
  // Engine cowl with twin humps flowing aft from the cockpit
  {
    const rows = [];
    const nj = detail ? 30 : 8;
    const ni = detail ? 28 : 10;
    for (let j = 0; j <= nj; j++) {
      const f = j / nj;
      const z = lerp(-1.78, -4.15, f);
      const lift = sstep(f, 0, 0.10) * (1 - 0.72 * sstep(f, 0.25, 1));
      const row = [];
      for (let i = 0; i <= ni; i++) {
        const x = (i / ni - 0.5) * 2 * lerp(0.98, 0.84, f);
        const e = 1 - Math.abs(i / ni - 0.5) ** 6 * 64;
        const humps = 0.34 * Math.exp(-(((Math.abs(x) - 0.46) / 0.27) ** 2)) + 0.17;
        row.push([x, deckY(x, z) + humps * lift * clamp(e, 0, 1) + 0.004, z]);
      }
      rows.push(row);
    }
    parts.push(skin(rows, deckUV, () => [0, 1, 0]));
  }
  // Rear wing: cambered aerofoil + end plates
  {
    const foil = [];
    const ns = detail ? 24 : 6;
    for (let i = 0; i <= ns; i++) {
      const x = (i / ns - 0.5) * 2 * 1.24;
      const sw = 0.10 * (x / 1.24) ** 2;
      const row = [];
      for (let k = 0; k <= 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        const cx = Math.cos(a);
        const th = 0.036 * Math.sin(a) * (0.55 + 0.45 * cx);
        row.push([x, 1.86 + sw * 0.4 + th - 0.11 * (0.5 - cx * 0.5) ** 2 * -1 - 0.03, -4.12 - sw + cx * 0.27]);
      }
      foil.push(row);
    }
    parts.push(skin(foil, patchUV(UV.main), (x, y) => [0, y - 1.85, 0]));
    for (const sx of [1, -1]) {
      const plate = new THREE.Shape();
      plate.moveTo(-0.36, -0.12); plate.lineTo(0.22, -0.16); plate.quadraticCurveTo(0.38, 0.0, 0.30, 0.10);
      plate.lineTo(-0.40, 0.20); plate.closePath();
      const g = new THREE.ExtrudeGeometry(plate, { depth: 0.03, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 1 });
      g.rotateY(-Math.PI / 2);
      g.translate(sx * 1.24 + 0.015, 1.89, -4.22);
      const n = g.attributes.position.count;
      const uv = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) { uv[i * 2] = 0.18; uv[i * 2 + 1] = 0.46; }
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      parts.push(mergeVertices(g));
    }
  }
  return mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)));
}

/** Collects fittings with per-vertex colour and (roughness, metalness, emission, detail map). */
export class Kit {
  constructor() { this.parts = []; }

  /** Merge, filling a uniform occlusion value for parts that are not baked. */
  buildOpen() { return solidAO(mergeVertices(this.build()), 1); }

  add(geo, color, [rough, metal, emit = 0], { p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1], mirror = false } = {}) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.applyMatrix4(new THREE.Matrix4().compose(
      new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(...s),
    ));
    const c = new THREE.Color(color);
    const n = g.attributes.position.count;
    const col = new Float32Array(n * 3);
    const pbr = new Float32Array(n * 4);
    const layer = rough === CARBON[0] && metal === CARBON[1] ? DETAIL.CARBON : metal > 0.5 ? DETAIL.BRUSHED : rough > 0.45 ? DETAIL.GRAIN : DETAIL.PAINT;
    for (let i = 0; i < n; i++) {
      col.set([c.r, c.g, c.b], i * 3);
      pbr.set([rough, metal, emit, layer], i * 4);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aPbr', new THREE.BufferAttribute(pbr, 4));
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color', 'aPbr'].includes(k)) g.deleteAttribute(k);
    g.morphAttributes = {};
    this.parts.push(g);
    if (mirror) this.add(geo, color, [rough, metal, emit], { p: [-p[0], p[1], p[2]], r: [r[0], -r[1], -r[2]], s });
    return this;
  }

  build() { return mergeGeometries(this.parts); }
}

export const CHROME = [0.12, 1];
const STEEL = [0.32, 0.95];
const RUBBER = [0.75, 0];
const LEATHER = [0.52, 0];
const CARBON = [0.28, 0.25];
export const box = (x, y, z, r = 0.03, seg = 3) => new RoundedBoxGeometry(x, y, z, seg, Math.min(r, x / 2.01, y / 2.01, z / 2.01));
export const cyl = (a, b, h, n = 20) => new THREE.CylinderGeometry(a, b, h, n);
export const tube = (pts, r, seg = 48, rad = 8, closed = false) =>
  new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), closed), seg, r, rad, closed);

function buildKit(accent) {
  const k = new Kit();
  // Bright rub rail along the sheer
  for (const sx of [1, -1]) {
    const rail = [];
    for (let i = 0; i <= 40; i++) { const t = i / 40; const s = section(t); rail.push([sx * (s.xs + 0.004), s.ys - 0.01, Z0 + t * LEN]); }
    k.add(tube(rail, 0.022, 90, 6), '#d9dde0', CHROME);
    // LED strip in the topside groove
    const led = [];
    for (let i = 0; i <= 24; i++) { const t = lerp(0.03, 0.56, i / 24); const s = section(t); led.push([sx * (s.xs - 0.006), lerp(s.yc - 0.018, s.ys, 0.56) + 0.02, Z0 + t * LEN]); }
    k.add(tube(led, 0.010, 50, 5), accent, [0.4, 0, 3.2]);
  }
  // Cockpit: padded coaming, tub, floor
  const rim = [];
  const wall = [];
  const nR = 72;
  for (let i = 0; i <= nR; i++) {
    const a = (i / nR) * Math.PI * 2;
    const c = 0.5 - 0.5 * Math.cos(a);
    const z = lerp(CK.z0 + 0.002, CK.z1 - 0.002, c);
    const x = cockpitHalf(z) * Math.sign(Math.sin(a) || 0);
    const y = deckY(x, z);
    if (i < nR) rim.push([x, y + 0.012, z]);
    wall.push([[x, y + 0.01, z], [x * 0.95, lerp(y, 0.12, 0.5), lerp(z, -0.3, 0.03)], [x * 0.90, 0.12, lerp(z, -0.3, 0.05)]]);
  }
  k.add(tube(rim, 0.048, 140, 8, true), '#15171a', LEATHER);
  k.add(skin(wall, () => [0, 0], (x, y, z) => [-x, 0, -z]), '#1b1e22', [0.62, 0]);
  k.add(box(1.82, 0.05, 3.2, 0.01, 1), '#23272b', [0.8, 0], { p: [0, 0.12, -0.35] });
  for (let i = 0; i < 9; i++) k.add(box(0.05, 0.02, 2.4, 0.005, 1), '#121416', RUBBER, { p: [(i - 4) * 0.17, 0.152, -0.5] });

  // Dash: hooded binnacle with lit gauges
  k.add(box(1.62, 0.26, 0.42, 0.1, 4), '#16181b', LEATHER, { p: [0, 0.80, 0.62], r: [0.25, 0, 0] });
  k.add(box(0.56, 0.16, 0.24, 0.07, 4), '#101214', CARBON, { p: [0.42, 0.94, 0.52], r: [0.4, 0, 0] });
  for (const [x, r] of [[0.30, 0.062], [0.54, 0.062], [0.42, 0.045], [-0.2, 0.05], [-0.36, 0.05], [-0.52, 0.05]]) {
    const y = x > 0.2 ? 0.935 : 0.86;
    const z = x > 0.2 ? 0.392 : 0.398;
    k.add(cyl(r, r, 0.02, 20), '#c9ced2', CHROME, { p: [x, y, z], r: [Math.PI / 2 - 0.3, 0, 0] });
    k.add(cyl(r * 0.84, r * 0.84, 0.024, 20), '#bfe4ff', [0.4, 0, 0.75], { p: [x, y, z - 0.002], r: [Math.PI / 2 - 0.3, 0, 0] });
    k.add(cyl(r * 0.6, r * 0.6, 0.027, 16), '#0a0c0e', [0.3, 0], { p: [x, y, z - 0.003], r: [Math.PI / 2 - 0.3, 0, 0] });
  }
  k.add(box(0.34, 0.2, 0.02, 0.01, 2), '#0d3040', [0.2, 0, 1.4], { p: [0, 0.9, 0.40], r: [0.3, 0, 0] });
  // Throttle quadrant
  k.add(box(0.16, 0.12, 0.3, 0.04), '#1b1e21', CARBON, { p: [0.0, 0.62, 0.1] });
  for (const x of [-0.035, 0.035]) {
    k.add(cyl(0.012, 0.012, 0.2, 8), '#cfd4d8', CHROME, { p: [x, 0.76, 0.16], r: [0.45, 0, 0] });
    k.add(new THREE.SphereGeometry(0.03, 12, 10), accent, [0.35, 0], { p: [x, 0.85, 0.205] });
  }

  // Bucket seats
  const seat = (x, z) => {
    const o = { p: [x, 0, z] };
    const at = (dx, dy, dz, r = [0, 0, 0]) => ({ p: [x + dx, dy, z + dz], r });
    k.add(box(0.56, 0.16, 0.56, 0.07, 4), '#191b1f', LEATHER, at(0, 0.38, 0));
    k.add(box(0.40, 0.05, 0.46, 0.025, 3), accent, LEATHER, at(0, 0.465, 0.01));
    k.add(box(0.60, 0.74, 0.14, 0.065, 4), '#191b1f', LEATHER, at(0, 0.78, -0.32, [-0.2, 0, 0]));
    k.add(box(0.36, 0.56, 0.05, 0.025, 3), accent, LEATHER, at(0, 0.79, -0.245, [-0.2, 0, 0]));
    for (const s of [1, -1]) {
      k.add(box(0.11, 0.66, 0.24, 0.05, 3), '#131519', LEATHER, at(s * 0.29, 0.76, -0.25, [-0.2, 0, 0]));
      k.add(box(0.10, 0.16, 0.54, 0.05, 3), '#131519', LEATHER, at(s * 0.28, 0.45, 0));
      k.add(tube([[x + s * 0.13, 1.05, z - 0.27], [x + s * 0.14, 0.85, z - 0.13], [x + s * 0.10, 0.55, z - 0.06]], 0.02, 10, 5), '#c2281c', [0.7, 0], {});
    }
    k.add(box(0.32, 0.20, 0.13, 0.06, 4), '#191b1f', LEATHER, at(0, 1.22, -0.42, [-0.12, 0, 0]));
    return o;
  };
  for (const [x, z] of [[0.42, -0.42], [-0.42, -0.42]]) seat(x, z);

  // Crew: helmets, suits, arms on the wheel and grab bar
  const crew = (x, suit, driver) => {
    const z = -0.42;
    k.add(new THREE.CapsuleGeometry(0.175, 0.34, 6, 16), suit, [0.8, 0], { p: [x, 0.82, z - 0.10], r: [-0.12, 0, 0], s: [1.08, 1, 0.78] });
    k.add(box(0.36, 0.30, 0.12, 0.05, 3), '#e2551c', [0.7, 0], { p: [x, 0.88, z + 0.03], r: [-0.12, 0, 0] });
    k.add(cyl(0.07, 0.08, 0.12, 12), '#1a1c1f', [0.8, 0], { p: [x, 1.13, z - 0.10] });
    k.add(new THREE.SphereGeometry(0.158, 28, 22), driver ? '#eef1f3' : '#22262b', [0.16, 0.05], { p: [x, 1.30, z - 0.08], s: [0.94, 1.02, 1.1] });
    k.add(new THREE.SphereGeometry(0.150, 24, 14, Math.PI * 0.16, Math.PI * 0.68, Math.PI * 0.34, Math.PI * 0.27), '#0b0f14', [0.05, 0.7], { p: [x, 1.30, z - 0.062], s: [0.99, 1.04, 1.16] });
    k.add(box(0.05, 0.02, 0.32, 0.01, 1), accent, [0.3, 0.1], { p: [x, 1.462, z - 0.085] });
    for (const s of [1, -1]) {
      const hx = driver ? x + s * 0.155 : x + s * 0.2;
      const hz = driver ? 0.24 : 0.36;
      const hy = driver ? 0.85 : 0.80;
      k.add(tube([[x + s * 0.21, 1.02, z - 0.10], [x + s * 0.30, 0.80, z + 0.12], [hx, hy, hz]], 0.058, 14, 10), suit, [0.8, 0]);
      k.add(new THREE.SphereGeometry(0.052, 12, 10), '#14161a', [0.6, 0], { p: [hx, hy, hz] });
      k.add(tube([[x + s * 0.11, 0.52, z + 0.05], [x + s * 0.12, 0.60, z + 0.45], [x + s * 0.12, 0.24, z + 0.78]], 0.078, 14, 10), suit, [0.8, 0]);
    }
  };
  crew(0.42, '#1d242b', true);
  crew(-0.42, '#1d242b', false);
  k.add(tube([[-0.68, 0.76, 0.40], [-0.66, 0.80, 0.33], [-0.18, 0.80, 0.33], [-0.16, 0.76, 0.40]], 0.016, 20, 8), '#cfd4d8', CHROME);

  // Windscreen frame
  const wr = screenRows(20);
  k.add(tube(wr[wr.length - 1], 0.017, 60, 7), '#cdd2d6', CHROME);
  k.add(tube(wr[0].map((p) => [p[0], p[1] + 0.004, p[2]]), 0.020, 60, 7), '#121417', RUBBER);
  for (const i of [7, 13]) k.add(tube(wr.map((row) => row[i]), 0.010, 8, 6), '#cdd2d6', CHROME);

  // Engine bay: intake stacks, scoops, vents, exhausts
  for (const sx of [1, -1]) {
    // forward-facing scoops on the humps
    k.add(box(0.44, 0.17, 0.10, 0.05, 3), '#08090a', [0.9, 0], { p: [sx * 0.46, 1.17, -1.86], r: [-0.25, 0, 0] });
    k.add(tube([[sx * 0.24, 1.08, -1.82], [sx * 0.25, 1.26, -1.88], [sx * 0.46, 1.30, -1.90], [sx * 0.67, 1.26, -1.88], [sx * 0.68, 1.08, -1.82]], 0.016, 24, 7), '#c8cdd1', CHROME);
    for (let i = 0; i < 6; i++) {
      k.add(box(0.36, 0.018, 0.06, 0.006, 1), '#0b0c0d', RUBBER, { p: [sx * 0.46, 1.262 - i * 0.027 - 0.004 * i * i * 0.4, -2.62 - i * 0.13], r: [0.5, 0, 0] });
    }
    // exhaust: polished pipes through the transom
    for (const o of [0, 0.17]) {
      const x = sx * (0.66 + o);
      k.add(cyl(0.066, 0.066, 0.42, 20), '#b9bec3', [0.22, 1], { p: [x, 0.36, -4.70], r: [Math.PI / 2, 0, 0] });
      k.add(new THREE.TorusGeometry(0.066, 0.012, 8, 20), '#dfe3e6', CHROME, { p: [x, 0.36, -4.91] });
      k.add(cyl(0.055, 0.055, 0.02, 16), '#ff6a1e', [0.9, 0, 1.6], { p: [x, 0.36, -4.80], r: [Math.PI / 2, 0, 0] });
    }
    // sterndrives
    const dx = sx * 0.42;
    k.add(box(0.30, 0.42, 0.34, 0.08, 4), '#202428', [0.35, 0.6], { p: [dx, 0.10, -4.78] });
    k.add(box(0.17, 0.72, 0.36, 0.07, 4), '#2a2f34', [0.35, 0.6], { p: [dx, -0.22, -5.00], r: [0.08, 0, 0] });
    k.add(box(0.34, 0.03, 0.56, 0.012, 2), '#2a2f34', STEEL, { p: [dx, -0.24, -5.08] });
    k.add(new THREE.CapsuleGeometry(0.095, 0.42, 6, 16), '#2a2f34', [0.35, 0.6], { p: [dx, -0.52, -5.02], r: [Math.PI / 2, 0, 0] });
    k.add(box(0.03, 0.26, 0.24, 0.01, 1), '#2a2f34', STEEL, { p: [dx, -0.72, -4.98], r: [0.3, 0, 0] });
    k.add(cyl(0.022, 0.022, 0.62, 10), '#d5dadd', CHROME, { p: [dx + sx * 0.14, 0.04, -4.88], r: [1.0, 0, 0] });
    // trim tabs
    k.add(box(0.46, 0.02, 0.46, 0.008, 1), '#aeb4b9', STEEL, { p: [sx * 0.96, -0.02, -4.80], r: [0.06, 0, 0] });
    // wing struts
    k.add(box(0.05, 0.92, 0.26, 0.022, 3), '#17191c', CARBON, { p: [sx * 0.78, 1.42, -4.02], r: [0.20, 0, sx * -0.06] });
    // cleats, bow rail, side vents
    for (const z of [3.7, -3.7]) {
      const s = section((z - Z0) / LEN);
      k.add(tube([[sx * (s.xs - 0.16), s.ys + 0.09, z - 0.12], [sx * (s.xs - 0.16), s.ys + 0.13, z], [sx * (s.xs - 0.16), s.ys + 0.09, z + 0.12]], 0.014, 12, 6), '#d9dde0', CHROME);
    }
    const st = (z) => { const s = section((z - Z0) / LEN); return [sx * (s.xs - 0.12), s.ys]; };
    const [x1, y1] = st(2.4), [x2, y2] = st(3.2), [x3, y3] = st(4.2);
    k.add(tube([[x1, y1 + 0.05, 2.25], [x1 * 0.995, y1 + 0.22, 2.4], [x2, y2 + 0.26, 3.2], [x3, y3 + 0.24, 4.2], [x3 * 0.98, y3 + 0.05, 4.36]], 0.013, 40, 7), '#d9dde0', CHROME);
    k.add(cyl(0.010, 0.010, 0.22, 7), '#d9dde0', CHROME, { p: [x2, y2 + 0.14, 3.2] });
    for (let i = 0; i < 4; i++) {
      const z = -2.0 - i * 0.2;
      const s = section((z - Z0) / LEN);
      k.add(box(0.05, 0.15, 0.10, 0.015, 2), '#08090a', RUBBER, { p: [sx * (s.xs - 0.014), 0.60, z], r: [-0.5, 0, 0] });
    }
    // navigation lights: red to port, green to starboard
    const nl = section((3.55 - Z0) / LEN);
    k.add(box(0.05, 0.05, 0.16, 0.02, 3), sx > 0 ? '#ff1408' : '#05ff4a', [0.2, 0, 7], { p: [sx * (nl.xs - 0.10), nl.ys + 0.075, 3.55], r: [0, sx * 0.35, 0] });
    k.add(box(0.30, 0.045, 0.02, 0.008, 2), '#ff1a10', [0.2, 0, 4.5], { p: [sx * 0.98, 0.62, -4.615] });
  }
  // Supercharger intakes rising between the humps
  for (let i = 0; i < 4; i++) {
    for (const x of [-0.085, 0.085]) {
      const z = -2.30 - i * 0.21;
      k.add(new THREE.LatheGeometry([[0.034, 0], [0.036, 0.13], [0.046, 0.17], [0.066, 0.19], [0.060, 0.196], [0.034, 0.16]].map((p) => new THREE.Vector2(...p)), 16), '#d7dbdf', CHROME, { p: [x, 1.12 - i * 0.015, z] });
      k.add(cyl(0.034, 0.034, 0.01, 12), '#060708', RUBBER, { p: [x, 1.235 - i * 0.015, z] });
    }
  }
  k.add(box(0.32, 0.14, 0.92, 0.04, 3), '#8d949a', [0.3, 0.95], { p: [0, 1.06, -2.62] });
  // Anchor light mast, antenna, stern light, fuel caps, deck hatch
  k.add(cyl(0.012, 0.02, 0.36, 8), '#d9dde0', CHROME, { p: [0, 2.05, -4.12] });
  k.add(new THREE.SphereGeometry(0.032, 12, 10), '#ffffff', [0.2, 0, 6], { p: [0, 2.24, -4.12] });
  k.add(cyl(0.004, 0.010, 1.3, 6), '#1a1c1e', RUBBER, { p: [0.95, 1.5, -2.2], r: [-0.35, 0, 0] });
  k.add(box(0.66, 0.02, 0.56, 0.01, 2), '#14171a', [0.12, 0.3], { p: [0, deckY(0, 2.6) + 0.004, 2.6], r: [0.012, 0, 0] });
  for (const x of [0.9, -0.9]) k.add(cyl(0.05, 0.05, 0.015, 16), '#cfd4d8', CHROME, { p: [x, deckY(x, -2.6) + 0.006, -2.6] });
  k.add(cyl(0.03, 0.03, 0.05, 12), '#d9dde0', CHROME, { p: [0, 0.86, 5.36], r: [1.2, 0, 0] });
  return k.build();
}

// Wrap-around windscreen: base follows the front of the cockpit, top leans aft.
function screenRows(nx) {
  const rows = [];
  for (let j = 0; j <= 6; j++) {
    const f = j / 6;
    const row = [];
    for (let i = 0; i <= nx; i++) {
      const a = (i / nx - 0.5) * 2;
      const s = Math.sign(a) * Math.abs(a) ** 0.92;
      const ang = s * 1.32;
      const bx = Math.sin(ang) * 1.10;
      const bz = 0.18 + Math.cos(ang) * 1.62;
      const drop = Math.abs(a) ** 3;
      const h = 0.44 * (1 - 0.72 * drop);
      const y = deckY(bx, bz) - 0.012;
      row.push([bx * (1 - 0.12 * f), y + h * f, bz - 0.70 * f * (1 - 0.45 * drop) + 0.06 * f * f]);
    }
    rows.push(row);
  }
  return rows;
}

function wheelGeometry(accent) {
  const k = new Kit();
  k.add(new THREE.TorusGeometry(0.165, 0.019, 12, 40), '#121417', LEATHER);
  k.add(cyl(0.045, 0.05, 0.05, 20), '#cfd4d8', CHROME, { r: [Math.PI / 2, 0, 0] });
  k.add(cyl(0.03, 0.03, 0.06, 16), accent, [0.3, 0.2], { r: [Math.PI / 2, 0, 0] });
  for (const a of [0, 2.2, -2.2]) k.add(box(0.032, 0.15, 0.012, 0.005, 2), '#c3c8cc', STEEL, { p: [Math.sin(a) * 0.09, -Math.cos(a) * 0.09, 0], r: [0, 0, a] });
  return k.build();
}

function propGeometry() {
  const k = new Kit();
  k.add(cyl(0.05, 0.07, 0.20, 16), '#c8a45a', [0.25, 1], { r: [Math.PI / 2, 0, 0] });
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const s = new THREE.Shape();
    s.moveTo(-0.03, 0.03); s.quadraticCurveTo(-0.13, 0.14, -0.05, 0.24); s.quadraticCurveTo(0.08, 0.25, 0.10, 0.12); s.quadraticCurveTo(0.08, 0.05, 0.03, 0.03);
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.010, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 1, curveSegments: 6 });
    g.rotateY(0.6);
    g.rotateZ(a);
    k.add(g, '#c8a45a', [0.22, 1]);
  }
  return k.build();
}

/** Paints the livery atlas: two topsides, deck and solid swatches. */
function liveryTexture({ main, second, accent, number, name }) {
  const W = 2048;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = W;
  const c = cv.getContext('2d');
  const y = (v) => (1 - v) * W;
  const rect = (r, col) => { c.fillStyle = col; c.fillRect(r[0] * W, y(r[3]), (r[2] - r[0]) * W, (r[3] - r[1]) * W); };
  c.fillStyle = main;
  c.fillRect(0, 0, W, W);
  rect([0, 0.43, 0.12, 0.5], '#111418');
  rect([0.12, 0.43, 0.24, 0.5], accent);
  rect([0.24, 0.43, 0.36, 0.5], main);
  rect([0.36, 0.43, 0.48, 0.5], second);
  const side = (r, bowRight) => {
    const top = y(r[3]);
    const H = (r[3] - r[1]) * W;
    c.save();
    c.beginPath(); c.rect(0, top, W, H); c.clip();
    c.translate(0, top);
    // Work in "bow to the right" space, mirroring only the graphics.
    c.save();
    if (!bowRight) { c.translate(W, 0); c.scale(-1, 1); }
    c.fillStyle = second;
    c.beginPath(); c.moveTo(0, H); c.lineTo(0, H * 0.18); c.lineTo(W * 0.30, H * 0.18); c.lineTo(W * 0.46, H * 0.62); c.lineTo(W, H * 0.88); c.lineTo(W, H); c.fill();
    c.fillStyle = accent;
    c.beginPath(); c.moveTo(0, H * 0.18); c.lineTo(W * 0.30, H * 0.18); c.lineTo(W * 0.46, H * 0.62); c.lineTo(W, H * 0.88); c.lineTo(W, H * 0.80); c.lineTo(W * 0.475, H * 0.50); c.lineTo(W * 0.315, H * 0.06); c.lineTo(0, H * 0.06); c.fill();
    c.globalAlpha = 0.9;
    for (let i = 0; i < 4; i++) {
      const x = W * (0.50 + i * 0.026);
      c.beginPath(); c.moveTo(x, 0); c.lineTo(x + W * 0.012, 0); c.lineTo(x + W * 0.012 + H * 0.40, H * 0.44); c.lineTo(x + H * 0.40, H * 0.44); c.fill();
    }
    c.globalAlpha = 1;
    c.restore();
    c.textBaseline = 'middle';
    c.fillStyle = '#f2f5f6';
    c.font = `italic 800 ${H * 0.36}px "Saira Variable", "Arial Narrow", sans-serif`;
    c.textAlign = 'center';
    c.fillText(name, bowRight ? W * 0.20 : W * 0.80, H * 0.60, W * 0.30);
    c.font = `italic 900 ${H * 0.52}px "Saira Variable", "Arial Narrow", sans-serif`;
    c.fillText(number, bowRight ? W * 0.70 : W * 0.30, H * 0.36);
    c.restore();
  };
  side(UV.port, false);
  side(UV.star, true);
  // Deck: x = stern to bow, y = across
  {
    const r = UV.deck;
    const top = y(r[3]);
    const H = (r[3] - r[1]) * W;
    c.save();
    c.beginPath(); c.rect(0, top, W, H); c.clip();
    c.translate(0, top + H / 2);
    c.fillStyle = main; c.fillRect(0, -H / 2, W, H);
    for (const s of [1, -1]) {
      c.save(); c.scale(1, s);
      c.fillStyle = second;
      c.beginPath(); c.moveTo(0, H * 0.27); c.lineTo(W * 0.62, H * 0.27); c.lineTo(W * 0.96, H * 0.03); c.lineTo(W, H * 0.03); c.lineTo(W, H * 0.5); c.lineTo(0, H * 0.5); c.fill();
      c.fillStyle = accent;
      c.beginPath(); c.moveTo(0, H * 0.255); c.lineTo(W * 0.615, H * 0.255); c.lineTo(W * 0.95, H * 0.015); c.lineTo(W * 0.985, H * 0.015); c.lineTo(W * 0.625, H * 0.285); c.lineTo(0, H * 0.285); c.fill();
      c.restore();
    }
    c.save();
    c.translate(W * 0.80, 0);
    c.rotate(Math.PI / 2);
    c.fillStyle = '#0e1114';
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = `900 ${H * 0.17}px "Saira Variable", "Arial Narrow", sans-serif`;
    c.fillText(number, 0, 0);
    c.restore();
    // Non-slip walkway texture
    c.fillStyle = 'rgba(0,0,0,.16)';
    for (let i = 0; i < 900; i++) c.fillRect(Math.random() * W * 0.3, (Math.random() - 0.5) * H * 0.9, 5, 2);
    c.restore();
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

const FLAME_FS = /* glsl */ `
varying vec2 vUv; uniform float uTime; uniform float uPower;
float h(vec2 p){ return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5); }
float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y); }
void main(){
  float t=vUv.y; float e=n(vec2(vUv.x*9.,t*5.-uTime*26.))*.6+n(vec2(vUv.x*19.,t*11.-uTime*44.))*.4;
  float core=pow(1.-t,2.2); float a=clamp(core*1.5-e*t*1.7,0.,1.)*uPower;
  float shock=.75+.5*pow(.5+.5*sin(t*34.),4.)*(1.-t);
  vec3 c=mix(vec3(.12,.34,1.),vec3(.75,.9,1.),core)*shock*3.2;
  c=mix(c,vec3(1.,.42,.12)*2.4,smoothstep(.35,.9,t)*.55);
  gl_FragColor=vec4(c*a,a);
}`;

// Fittings are modelled once; each livery only swaps the accent colour.
const ACCENT = new THREE.Color('#ff00fe');
function tinted(geo, accent) {
  const g = new THREE.BufferGeometry();
  for (const k of Object.keys(geo.attributes)) g.setAttribute(k, geo.attributes[k]);
  g.setIndex(geo.index);
  const c = geo.attributes.color.clone();
  const a = new THREE.Color(accent);
  for (let i = 0; i < c.count; i++) {
    if (Math.abs(c.getX(i) - ACCENT.r) + Math.abs(c.getY(i) - ACCENT.g) + Math.abs(c.getZ(i) - ACCENT.b) < 0.01) c.setXYZ(i, a.r, a.g, a.b);
  }
  g.setAttribute('color', c);
  return g;
}

function solidAO(geo, value) {
  geo.setAttribute('aAO', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count).fill(value), 1));
  return geo;
}

let shared = null;
function sharedParts() {
  if (shared) return shared;
  const flame = cyl(0.11, 0.045, 1, 20).translate(0, 0.5, 0).rotateX(-Math.PI / 2);
  flame.deleteAttribute('normal');
  const open = new THREE.CylinderGeometry(0.02, 0.062, 1, 20, 1, true).translate(0, 0.5, 0).rotateX(-Math.PI / 2);
  const paintHi = mergeVertices(hullPaint(true));
  const kit = mergeVertices(buildKit(ACCENT));
  bakeVertexAO([paintHi, kit]);
  shared = {
    paintHi,
    kit,
    wheel: solidAO(wheelGeometry(ACCENT), 0.8),
    maps: createHullMaps(UV),
    paintLo: solidAO(mergeVertices(hullPaint(false)), 1),
    glass: (() => { const g = skin(screenRows(36), () => [0, 0], (x, y, z) => [x, 0.4, z]); return g; })(),
    prop: solidAO(propGeometry(), 0.75),
    flame: open,
    glassMat: patchMaterial(new THREE.MeshPhysicalMaterial({
      color: '#0b1a22', roughness: 0.04, metalness: 0, transparent: true, opacity: 0.4,
      side: THREE.DoubleSide, depthWrite: false, clearcoat: 1, clearcoatRoughness: 0.03,
    }), { glass: true }),
    kitMat: patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide }), { kit: true, wet: true }),
  };
  return shared;
}

export const LIVERIES = [
  { main: '#e9edef', second: '#10161c', accent: '#ff5a1f', number: '07', name: 'STORMRIDER' },
  { main: '#0f2f57', second: '#0a121d', accent: '#e8c547', number: '21', name: 'HALCYON' },
  { main: '#8e1420', second: '#14090b', accent: '#e6e8ea', number: '44', name: 'REDLINE' },
  { main: '#1c2024', second: '#0c0e10', accent: '#7fd1c4', number: '13', name: 'NORTHWIND' },
  { main: '#d9a514', second: '#17130a', accent: '#1a1c1f', number: '88', name: 'GALE FORCE' },
  { main: '#2d5a4a', second: '#0b1512', accent: '#eceae2', number: '59', name: 'KELPIE' },
];

export function createBoatModel(livery) {
  const S = sharedParts();
  const root = new THREE.Group();
  const paint = patchMaterial(new THREE.MeshPhysicalMaterial({
    map: liveryTexture(livery), normalMap: S.maps.normal, normalScale: new THREE.Vector2(0.4, 0.4),
    roughnessMap: S.maps.orm, metalnessMap: S.maps.orm, aoMap: S.maps.orm, roughness: 1, metalness: 1,
    clearcoat: 1, clearcoatRoughness: 0.06, side: THREE.DoubleSide,
  }), { wet: true, paint: true });

  const lod = new THREE.LOD();
  const near = new THREE.Group();
  const hull = new THREE.Mesh(S.paintHi, paint);
  const kit = new THREE.Mesh(tinted(S.kit, livery.accent), S.kitMat);
  const glass = new THREE.Mesh(S.glass, S.glassMat);
  glass.renderOrder = 60;
  hull.castShadow = kit.castShadow = true;
  hull.receiveShadow = kit.receiveShadow = true;

  const wheel = new THREE.Group();
  const wheelMesh = new THREE.Mesh(tinted(S.wheel, livery.accent), S.kitMat);
  wheel.add(wheelMesh);
  wheel.position.set(0.42, 0.84, 0.27);
  wheel.rotation.x = 0.42;

  const props = [0.42, -0.42].map((x) => {
    const p = new THREE.Mesh(S.prop, S.kitMat);
    p.position.set(x, -0.52, -5.33);
    near.add(p);
    return p;
  });

  const flameMat = new THREE.ShaderMaterial({
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: FLAME_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide, toneMapped: false,
    uniforms: { uTime: { value: 0 }, uPower: { value: 0 } },
  });
  const flames = new THREE.Group();
  for (const x of [0.66, 0.83, -0.66, -0.83]) {
    const f = new THREE.Mesh(S.flame, flameMat);
    f.position.set(x, 0.36, -4.88);
    f.renderOrder = 80;
    flames.add(f);
  }
  flames.visible = false;
  near.add(hull, kit, glass, wheel, flames);

  const far = new THREE.Mesh(S.paintLo, paint);
  far.castShadow = false;
  lod.addLevel(near, 0);
  lod.addLevel(far, 210, 0.05);
  root.add(lod);
  root.rotation.order = 'YXZ';
  setWaterLayer(root);

  return {
    root, wheel, props, flames, flameMat, glass,
    dispose() {
      paint.map.dispose();
      paint.dispose();
      flameMat.dispose();
    },
  };
}

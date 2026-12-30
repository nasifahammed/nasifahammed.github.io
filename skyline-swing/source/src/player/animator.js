/**
 * Procedural animation.
 *
 * Every state (idle, run, jump, fall, swing, land, roll) is a function that
 * returns a pose: body angles plus targets for hands and feet. Poses are
 * blended as plain numbers and the limbs are then solved with two-bone IK, so
 * joints stay plausible during any mix, hands really reach the web, and feet
 * really stand on the kerb.
 *
 * Character space: origin at the soles, +Z forward, +X to the character's left.
 */
import * as THREE from 'three';
import { clamp, damp, lerp, smoothstep } from '../core/random.js';

const { sin, cos, PI, abs, max, min } = Math;
const KEYS = [
  'hx', 'hy', 'hz', 'hrx', 'hry', 'hrz', 'srx', 'sry', 'srz', 'crx', 'cry', 'crz', 'nrx', 'nry', 'nrz',
  'lhx', 'lhy', 'lhz', 'rhx', 'rhy', 'rhz', 'lex', 'ley', 'lez', 'rex', 'rey', 'rez', // hands from shoulders, elbow poles
  'lfx', 'lfy', 'lfz', 'lfp', 'rfx', 'rfy', 'rfz', 'rfp', 'lkx', 'rkx', 'flat', 'clav', // feet, foot pitch, knee splay
];
const I = Object.fromEntries(KEYS.map((k, i) => [k, i]));
const pose = (o) => { const p = new Float32Array(KEYS.length); for (const k in o) p[I[k]] = o[k]; return p; };

const HIP = 0.955, ANKLE = 0.095;
const BASE = {
  hy: HIP, lhx: 0.07, lhy: -0.49, lhz: 0.05, rhx: -0.07, rhy: -0.49, rhz: 0.05, lex: 0.35, ley: -0.1, lez: -1, rex: -0.35, rey: -0.1, rez: -1,
  lfx: 0.105, lfy: ANKLE, lfz: 0.02, rfx: -0.105, rfy: ANKLE, rfz: -0.02, lkx: 0.06, rkx: -0.06, flat: 1,
};

const POSES = {
  idle({ t }) {
    const b = sin(t * 1.7), s = sin(t * 0.55);
    return pose({ ...BASE, hx: s * 0.012, hy: HIP - 0.012 + b * 0.004, hrz: s * 0.02, srx: 0.02, crx: -0.02 + b * 0.018, cry: s * 0.03, nry: sin(t * 0.33) * 0.18, nrx: 0.02 - b * 0.01,
      lhx: 0.1, lhy: -0.475 + b * 0.006, lhz: 0.07, rhx: -0.1, rhy: -0.475 + b * 0.006, rhz: 0.07, lfx: 0.125, lfz: 0.05, rfx: -0.115, rfz: -0.05, clav: b * 0.03 });
  },
  run({ phase, speed }) {
    const k = smoothstep(1, 12, speed), reach = lerp(0.16, 0.5, k), lift = lerp(0.08, 0.42, k), st = lerp(0.6, 0.36, k);
    const foot = (f) => {
      f -= Math.floor(f);
      if (f < st) { const u = f / st; return [lerp(reach, -reach * 1.2, u), ANKLE + 0.13 * smoothstep(0.62, 1, u) * k, lerp(-0.25, 0.85, u * u) * k]; }
      const u = (f - st) / (1 - st), e = u * u * (3 - 2 * u); // heel kicks up behind, knee drives through
      return [lerp(-reach * 1.2, reach, e), ANKLE + 0.13 * k * (1 - u) + lift * sin(PI * u ** 0.75) * (1 - 0.25 * u), lerp(0.85, -0.25, e) * k + 0.5 * k * sin(PI * u) * (1 - u)];
    };
    const [lz, ly, lp] = foot(phase), [rz, ry, rp] = foot(phase + 0.5), a = sin((phase + 0.12) * 2 * PI), bob = cos(phase * 4 * PI);
    const arm = (s) => ({ x: 0.03 - 0.05 * s * k, y: lerp(-0.46, -0.3, k) + 0.13 * k * max(0, s), z: lerp(0.06, 0.1, k) + lerp(0.12, 0.3, k) * s });
    const L = arm(-a), R = arm(a);
    return pose({ ...BASE, hy: HIP - lerp(0.015, 0.075, k) + bob * lerp(0.008, 0.034, k), hrx: lerp(0.03, 0.2, k), hry: a * 0.16 * k, hrz: a * 0.035, srx: 0.06 * k, sry: -a * 0.1, crx: 0.08 * k, cry: -a * 0.24, nrx: -0.2 * k, nry: a * 0.12,
      lhx: L.x + 0.04, lhy: L.y, lhz: L.z, rhx: -R.x - 0.04, rhy: R.y, rhz: R.z, lex: 0.5, rex: -0.5, lez: -1, rez: -1, lfx: 0.075, lfy: ly, lfz: lz, lfp: lp, rfx: -0.075, rfy: ry, rfz: rz, rfp: rp });
  },
  jump({ t }) {
    const w = sin(t * 5) * 0.03;
    return pose({ ...BASE, hrx: 0.12, crx: -0.12, nrx: -0.15, lhx: 0.32, lhy: 0.06 + w, lhz: 0.24, rhx: -0.36, rhy: -0.12 - w, rhz: -0.14, ley: -0.6, rey: -0.3,
      lfx: 0.1, lfy: 0.55, lfz: 0.24, lfp: 0.5, rfx: -0.1, rfy: 0.22, rfz: -0.3, rfp: 0.9, flat: 0 });
  },
  fall({ t, vy }) {
    // Arms spread like a skydiver; the faster the fall, the wider and stiller.
    const k = smoothstep(6, 34, -vy), a = sin(t * 6.3) * lerp(0.09, 0.025, k), b = cos(t * 5.1) * lerp(0.09, 0.025, k);
    return pose({ ...BASE, hrx: 0.08 + 0.1 * k, srx: -0.08, crx: -0.2 - 0.16 * k, nrx: -0.12 - 0.25 * k, lhx: lerp(0.34, 0.43, k), lhy: lerp(0.0, 0.13, k) + a, lhz: lerp(0.18, -0.08, k) + b, rhx: -lerp(0.34, 0.43, k), rhy: lerp(-0.04, 0.12, k) + b, rhz: lerp(0.1, -0.1, k) - a, ley: -0.55, rey: -0.55, clav: 0.18,
      lfx: 0.17 + 0.05 * k, lfy: 0.36 + a * 0.5, lfz: lerp(0.08, -0.3, k) + b, lfp: 0.7, rfx: -0.19 - 0.05 * k, rfy: 0.27 + b * 0.5, rfz: lerp(-0.2, -0.38, k) - b, rfp: 0.8, lkx: 0.14, rkx: -0.14, flat: 0 });
  },
  swing({ legs, hand, tension, arc }) {
    // legs: where momentum throws the feet, from a spring in update(). arc: -1 falling .. 1 rising.
    const s = hand, tuck = smoothstep(0.1, 0.9, arc) * 0.24, free = -s;
    const f = (side, extra) => ({ x: side * 0.085 + legs.x, y: HIP - 0.8 + tuck + extra + legs.y, z: legs.z + tuck * 1.2 + extra * 0.5 });
    const L = f(1, s > 0 ? 0.02 : 0.13), R = f(-1, s > 0 ? 0.13 : 0.02);
    return pose({ ...BASE, hy: HIP, hrx: -0.05 + legs.z * -0.35, hry: s * 0.14, hrz: legs.x * 0.5, srx: 0.05 - arc * 0.1, crx: -0.1 - 0.06 * tension, cry: -s * 0.22, crz: s * 0.1, nrx: 0.1 + arc * 0.1, nry: s * 0.12, clav: 0.24,
      [s > 0 ? 'rhx' : 'lhx']: free * 0.3, [s > 0 ? 'rhy' : 'lhy']: -0.22 - arc * 0.1, [s > 0 ? 'rhz' : 'lhz']: -0.22 - 0.1 * arc, [s > 0 ? 'rey' : 'ley']: 0.1,
      lfx: L.x, lfy: L.y, lfz: L.z, lfp: 0.95, rfx: R.x, rfy: R.y, rfz: R.z, rfp: 0.95, flat: 0 });
  },
  land({ k }) { // k: 1 at impact, 0 recovered
    return pose({ ...BASE, hy: HIP - 0.42 * k, hz: -0.06 * k, hrx: 0.42 * k, srx: 0.18 * k, crx: 0.16 * k, nrx: -0.45 * k, hry: 0.12 * k, lhx: 0.16 + 0.12 * k, lhy: -0.47, lhz: 0.1 + 0.12 * k, rhx: -0.2 - 0.18 * k, rhy: -0.42 + 0.2 * k, rhz: -0.05 - 0.25 * k,
      lfx: 0.12 + 0.07 * k, lfz: 0.18 * k, rfx: -0.12 - 0.08 * k, rfz: -0.24 * k, rfy: ANKLE + 0.06 * k, rfp: 0.6 * k, lkx: 0.06 + 0.14 * k, rkx: -0.06 - 0.14 * k });
  },
  tuck() {
    return pose({ ...BASE, hrx: 0.3, srx: 0.42, crx: 0.42, nrx: 0.4, lhx: 0.02, lhy: -0.33, lhz: 0.34, rhx: -0.02, rhy: -0.33, rhz: 0.34, lex: 0.8, rex: -0.8, lfx: 0.09, lfy: 0.56, lfz: 0.3, lfp: 0.5, rfx: -0.09, rfy: 0.6, rfz: 0.26, rfp: 0.5, flat: 0 });
  },
};
const NAMES = Object.keys(POSES);

const v = () => new THREE.Vector3(), q = () => new THREE.Quaternion();
const _a = v(), _b = v(), _c = v(), _d = v(), _x = v(), _y = v(), _z = v(), _m = new THREE.Matrix4(), _n = new THREE.Matrix4(), _q1 = q(), _q2 = q(), _e = new THREE.Euler();

/** Rotation carrying the rest frame (dir r, pole p) onto (dir d, pole e). */
function align(out, r, p, d, e) {
  const frame = (m, dir, pole) => { _x.copy(dir).normalize(); _z.crossVectors(_x, pole); if (_z.lengthSq() < 1e-8) _z.set(1, 0, 0).cross(_x); _z.normalize(); _y.crossVectors(_z, _x); return m.makeBasis(_x, _y, _z); };
  frame(_m, d, e); frame(_n, r, p); _m.multiply(_n.transpose());
  return out.setFromRotationMatrix(_m);
}

/** Two-bone IK. Writes the middle joint and returns the reachable end point. */
export function twoBone(root, target, pole, l1, l2, mid, end) {
  _a.subVectors(target, root); let d = _a.length(); if (d < 1e-5) { _a.set(0, -1, 0); d = 1e-5; }
  _a.multiplyScalar(1 / d); d = clamp(d, abs(l1 - l2) + 0.02, (l1 + l2) * 0.9985);
  _b.copy(pole).addScaledVector(_a, -pole.dot(_a)); if (_b.lengthSq() < 1e-8) _b.set(_a.y, -_a.x, 0); _b.normalize();
  const c = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1), s = Math.sqrt(1 - c * c);
  mid.copy(root).addScaledVector(_a, c * l1).addScaledVector(_b, s * l1); end.copy(root).addScaledVector(_a, d);
  return _b;
}

export class Animator {
  constructor(bones) {
    this.bones = bones; this.rest = {}; this.world = {};
    // Rest rotations are all identity, so rest positions are just summed offsets.
    const walk = (b, o) => { const p = o.clone().add(b.position); this.rest[b.name] = p; this.world[b.name] = { p: p.clone(), q: q() }; for (const c of b.children) if (c.isBone) walk(c, p); };
    walk(bones.hips, v());
    this.len = {}; for (const [k, a, b] of [['arm', 'armL', 'foreL'], ['fore', 'foreL', 'handL'], ['leg', 'legL', 'shinL'], ['shin', 'shinL', 'footL']]) this.len[k] = this.rest[a].distanceTo(this.rest[b]);
    this.weights = Object.fromEntries(NAMES.map((n) => [n, n === 'idle' ? 1 : 0])); this.out = new Float32Array(KEYS.length);
    this.phase = 0; this.t = 0; this.hand = 1; this.reach = 0; this.legs = v(); this.legVel = v(); this.landing = 0; this.roll = 0; this.flipT = 0; this.footOff = [0, 0]; this.hipDrop = 0; this.pack = 0; this.packVel = 0;
    this.lastVel = v(); this.grip = v(); this.gripWorld = v();
  }

  event(e) {
    if (e.type === 'attach') { this.hand = -this.hand; this.reach = 0; this.flipT = 0; }
    if (e.type === 'land') { this.landing = clamp(e.impact / 24, 0.18, 1); if (e.impact > 25) { this.roll = 1e-4; } this.flipT = 0; }
    if (e.type === 'flip') this.flipT = 1e-4;
    if (e.type === 'teleport') { this.roll = this.flipT = this.landing = 0; }
  }

  /**
   * @param p player, @param root group holding the character, already oriented
   * @param floor (x, z) => height of the floor there, or null
   */
  update(dt, p, root, look, floor) {
    this.t += dt;
    const W = this.weights, speed = Math.hypot(p.vel.x, p.vel.z), climbing = p.wallRun || p.haul;
    this.phase = (this.phase + dt * (climbing ? 2.3 : max(0.6, speed) / lerp(1.25, 4.3, smoothstep(1, 13, speed)))) % 1;
    this.landing = max(0, this.landing - dt * lerp(4.2, 2.1, this.landing));
    if (this.roll) { this.roll += dt / 0.62; if (this.roll >= 1 || p.state !== 'ground') this.roll = 0; }
    if (this.flipT) { this.flipT += dt / 0.78; if (this.flipT >= 1) this.flipT = 0; }

    // Which pose does the simulation call for?
    const want = Object.fromEntries(NAMES.map((n) => [n, 0]));
    const curled = max(this.roll && sin(PI * min(1, this.roll * 1.15)), this.flipT && smoothstep(0, 0.25, this.flipT) * smoothstep(1, 0.72, this.flipT));
    if (climbing) want.run = 1;
    else if (p.state === 'ground') { const r = smoothstep(0.3, 2.2, speed), l = min(1, this.landing * 1.8) * (1 - 0.55 * r); want.run = r * (1 - l); want.idle = (1 - r) * (1 - l); want.land = l; }
    else if (p.state === 'swing') want.swing = 1;
    else { const f = smoothstep(4, -5, p.vel.y); want.fall = f; want.jump = 1 - f; }
    for (const n of NAMES) want[n] *= 1 - curled; want.tuck = curled;
    const rate = p.state === 'ground' ? 15 : 9; let sum = 0;
    for (const n of NAMES) { W[n] += (want[n] - W[n]) * damp(n === 'tuck' ? 22 : n === 'land' ? 26 : rate, dt); if (W[n] < 0.002 && want[n] === 0) W[n] = 0; sum += W[n]; }

    // Feet lag behind the body like the weight at the end of a chain.
    _q1.copy(root.quaternion).invert(); _c.set(p.vel.x, p.vel.y, p.vel.z);
    _d.subVectors(_c, this.lastVel).multiplyScalar(1 / max(dt, 1e-3)); this.lastVel.copy(_c); if (_d.length() > 90) _d.setLength(90);
    _d.applyQuaternion(_q1); _c.applyQuaternion(_q1);
    this.legVel.x += (-this.legs.x * 34 - _d.x * 0.09 - _c.x * 0.05) * dt; this.legVel.y += (-this.legs.y * 40 - _d.y * 0.015) * dt; this.legVel.z += (-this.legs.z * 34 - _d.z * 0.12 - _c.z * 0.24) * dt;
    this.legVel.multiplyScalar(Math.exp(-5.5 * dt)); this.legs.addScaledVector(this.legVel, dt); this.legs.x = clamp(this.legs.x, -0.35, 0.35); this.legs.y = clamp(this.legs.y, -0.02, 0.2); this.legs.z = clamp(this.legs.z, -0.5, 0.5);
    this.packVel += (-this.pack * 190 - _d.y * 0.045 - this.packVel * 13) * dt; this.pack = clamp(this.pack + this.packVel * dt, -0.12, 0.16);

    const ctx = { t: this.t, phase: this.phase, speed: climbing ? 9 : speed, vy: p.vel.y, legs: this.legs, hand: this.hand, tension: p.web.tension, arc: clamp(p.vel.y / max(8, p.speed), -1, 1), k: smoothstep(0, 1, this.landing) };
    const o = this.out.fill(0);
    for (const n of NAMES) if (W[n] > 0) { const k = W[n] / sum, z = POSES[n](ctx); for (let i = 0; i < o.length; i++) o[i] += z[i] * k; }

    this.solve(dt, p, root, look, floor);
  }

  solve(dt, p, root, look, floor) {
    const g = (k) => this.out[I[k]], w = this.world, R = this.rest, B = this.bones;
    // Stand on whatever is really under each foot.
    const planted = p.state === 'ground' && !this.roll ? g('flat') : 0; let drop = 0;
    ['l', 'r'].forEach((s, i) => {
      let off = 0;
      if (planted > 0.5 && floor) { _a.set(g(`${s}fx`), 0, g(`${s}fz`)).applyQuaternion(root.quaternion); const y = floor(p.pos.x + _a.x, p.pos.z + _a.z); if (y !== null) off = clamp(y - (p.pos.y - 0.95), -0.3, 0.34); }
      this.footOff[i] += (off - this.footOff[i]) * damp(18, dt); drop = min(drop, this.footOff[i]);
    });
    this.hipDrop += (drop - this.hipDrop) * damp(12, dt);

    const set = (n, parent, rx, ry, rz) => { const me = w[n], up = w[parent]; me.q.copy(up.q).multiply(_q2.setFromEuler(_e.set(rx, ry, rz, 'YXZ'))); me.p.subVectors(R[n], R[parent]).applyQuaternion(up.q).add(up.p); };
    w.hips.p.set(g('hx'), g('hy') + 0.025 + this.hipDrop, g('hz')); w.hips.q.setFromEuler(_e.set(g('hrx'), g('hry'), g('hrz'), 'YXZ'));
    set('spine', 'hips', g('srx'), g('sry'), g('srz')); set('chest', 'spine', g('crx'), g('cry'), g('crz'));
    set('neck', 'chest', g('nrx') * 0.4 + look.pitch * 0.35, g('nry') * 0.4 + look.yaw * 0.4, g('nrz')); set('head', 'neck', g('nrx') * 0.6 + look.pitch * 0.5, g('nry') * 0.6 + look.yaw * 0.5, 0); set('pack', 'chest', this.pack, 0, 0);

    // Where the web pulls, in character space.
    const hold = p.web.attached; this.reach += ((hold ? 1 : 0) - this.reach) * damp(hold ? 24 : 9, dt);
    if (hold) { const P = p.web.pivot; this.grip.set(P.x, P.y, P.z).sub(root.position).applyQuaternion(_q1.copy(root.quaternion).invert()); this.grip.y += 0.95; }

    for (const [S, s, sg] of [['L', 'l', 1], ['R', 'r', -1]]) {
      set(`clav${S}`, 'chest', 0, 0, sg * g('clav')); set(`arm${S}`, `clav${S}`, 0, 0, 0);
      const A = w[`arm${S}`], F = w[`fore${S}`], H = w[`hand${S}`];
      _c.set(g(`${s}hx`), g(`${s}hy`), g(`${s}hz`)).applyQuaternion(w.chest.q).add(A.p); // target
      _d.set(g(`${s}ex`), g(`${s}ey`), g(`${s}ez`)).applyQuaternion(w.chest.q); // elbow pole
      const mine = sg === this.hand ? 1 : 0.0;
      if (this.reach > 0.01 && mine) {
        _x.subVectors(this.grip, A.p).normalize();
        _y.copy(A.p).addScaledVector(_x, 0.5); _c.lerp(_y, this.reach); _d.lerp(_z.set(sg * 0.8, -0.2, -0.6), this.reach);
      }
      const e = v().copy(twoBone(A.p, _c, _d, this.len.arm, this.len.fore, F.p, H.p));
      align(A.q, _a.subVectors(R[`fore${S}`], R[`arm${S}`]), BACK, _b.subVectors(F.p, A.p), e); align(F.q, _a.subVectors(R[`hand${S}`], R[`fore${S}`]), BACK, _b.subVectors(H.p, F.p), e); H.q.copy(F.q);

      set(`leg${S}`, 'hips', 0, 0, 0);
      const L = w[`leg${S}`], K = w[`shin${S}`], T = w[`foot${S}`], i = S === 'L' ? 0 : 1, pitch = g(`${s}fp`), flat = g('flat');
      _c.set(g(`${s}fx`), g(`${s}fy`) + this.footOff[i], g(`${s}fz`)); _d.set(g(`${s}kx`) * 2, 0, 1).applyQuaternion(w.hips.q);
      const k = v().copy(twoBone(L.p, _c, _d, this.len.leg, this.len.shin, K.p, T.p));
      align(L.q, _a.subVectors(R[`shin${S}`], R[`leg${S}`]), AHEAD, _b.subVectors(K.p, L.p), k); align(K.q, _a.subVectors(R[`foot${S}`], R[`shin${S}`]), AHEAD, _b.subVectors(T.p, K.p), k);
      // On the ground feet are set by the floor, in the air by the shin.
      _q1.setFromEuler(_e.set(pitch, g('hry') * 0.5 + sg * 0.12, 0, 'YXZ')); T.q.copy(K.q).multiply(_q2.setFromEuler(_e.set(pitch * 0.7, 0, 0))).slerp(_q1, flat);
      const toe = w[`toe${S}`]; toe.q.copy(T.q).multiply(_q2.setFromEuler(_e.set(-max(0, pitch) * 0.75 * flat, 0, 0)));
    }
    for (const n in w) { const b = B[n]; if (!b) continue; const parent = b.parent?.isBone ? w[b.parent.name] : null; if (parent) b.quaternion.copy(parent.q).invert().multiply(w[n].q); else { b.quaternion.copy(w[n].q); b.position.copy(w[n].p); } }
    this.gripWorld.copy(w[this.hand > 0 ? 'handL' : 'handR'].p).addScaledVector(_a.subVectors(w[this.hand > 0 ? 'handL' : 'handR'].p, w[this.hand > 0 ? 'foreL' : 'foreR'].p).normalize(), 0.09);
    this.gripWorld.y -= 0.95; this.gripWorld.applyQuaternion(root.quaternion).add(root.position);
  }

  /** Whole-body rotation for rolls and somersaults, about the body centre. */
  get spin() { const e = (u) => u * u * (3 - 2 * u); return (this.roll ? e(min(1, this.roll * 1.1)) : this.flipT ? e(this.flipT) : 0) * PI * 2; }
  /** 0..1 position inside each footstep, for sound. */
  get stride() { return (this.phase * 2) % 1; }
}
const BACK = new THREE.Vector3(0, 0, -1), AHEAD = new THREE.Vector3(0, 0, 1);

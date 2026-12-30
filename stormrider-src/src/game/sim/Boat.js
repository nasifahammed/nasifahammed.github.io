import * as THREE from 'three';

const clamp = THREE.MathUtils.clamp;
const lerp = THREE.MathUtils.lerp;

export const TOP_SPEED = 46; // m/s, ~165 km/h
const GRAVITY = 15; // heavier than life: short, punchy hops instead of long floats
const DRAFT = 0.35;
const CG = -0.74; // centre of gravity sits aft, as in a real sterndrive hull
// Buoyancy probes: x, z, stiffness
const PROBES = [[0, 4.0, 4.1], [0.95, 1.6, 8.2], [-0.95, 1.6, 8.2], [1.05, -3.4, 10.9], [-1.05, -3.4, 10.9]]
const STIFF = PROBES.reduce((a, p) => a + p[2], 0);

/**
 * Arcade-leaning speedboat dynamics. Planar motion has separate forward drag
 * and sideways grip (so the hull drifts before it bites); heave, pitch and roll
 * come from spring-damper buoyancy probes riding the simulated sea.
 */
export class Boat {
  constructor() {
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.fwd = new THREE.Vector3(0, 0, 1);
    this.power = 1; // AI skill / rubber banding
    this.reset(this.pos, 0);
  }

  reset(pos, yaw) {
    this.pos.copy(pos);
    this.vel.set(0, 0, 0);
    this.yaw = yaw;
    this.pitch = this.roll = 0;
    this.yawRate = this.pitchRate = this.rollRate = 0;
    this.throttle = 0;
    this.steer = 0;
    this.boost = 1;
    this.boosting = false;
    this.boostFx = 0;
    this.contact = 1;
    this.air = 0;
    this.speed = 0;
    this.slip = 0;
    this.depth = PROBES.map(() => DRAFT);
    this.events = [];
    this.fresh = true;
  }

  /** input: throttle [-1,1], steer [-1,1] (+ = left), handbrake, boost */
  step(dt, input, sea) {
    const { vel, pos } = this;
    const sy = Math.sin(this.yaw);
    const cy = Math.cos(this.yaw);
    let vf = vel.x * sy + vel.z * cy;
    let vl = vel.x * cy - vel.z * sy;

    // Pedal and helm lag: nothing changes instantly.
    this.throttle += (input.throttle - this.throttle) * (1 - Math.exp(-dt * 3.4));
    const steerRate = Math.abs(input.steer) > Math.abs(this.steer) ? 3.6 : 5.2;
    this.steer += (input.steer - this.steer) * (1 - Math.exp(-dt * steerRate));

    const wantBoost = input.boost && this.boost > 0.02 && this.throttle > 0.3 && !(this.boostLock && this.boost < 0.25);
    this.boosting = !!wantBoost;
    if (this.boosting) {
      this.boost = Math.max(0, this.boost - dt * 0.24);
      this.boostLock = this.boost <= 0.02;
    } else {
      this.boost = Math.min(1, this.boost + dt * (0.055 + 0.05 * Math.min(Math.abs(this.slip) / 6, 1)));
      if (this.boost > 0.25) this.boostLock = false;
    }
    this.boostFx += ((this.boosting ? 1 : 0) - this.boostFx) * (1 - Math.exp(-dt * 7));

    const wet = this.contact;
    const bite = 0.18 + 0.82 * wet; // props lose bite in the air
    const sp = clamp(Math.abs(vf) / TOP_SPEED, 0, 1.5);

    // Drive and drag
    let a;
    if (this.throttle >= 0) a = this.throttle * 14.5 * this.power * (1 + 0.8 * this.boostFx);
    else a = this.throttle * (vf > 1 ? 20 : 7 * Math.max(0, 1 + vf / 9)); // reverse tops out near 30 km/h
    a *= bite;
    const cd = 14.5 / (TOP_SPEED * TOP_SPEED);
    a -= vf * Math.abs(vf) * cd * (0.35 + 0.65 * wet);
    a -= vf * 0.05;
    if (input.handbrake) a -= vf * 0.55 * wet;
    // Climbing a swell costs speed, surfing down it pays some back.
    a -= Math.sin(this.pitch) * 3.2 * wet;
    vf += a * dt;

    // Helm: weak when crawling, strongest mid-range, wider arcs flat out
    const low = clamp(Math.abs(vf) / 9, 0, 1);
    let rate = this.steer * low * lerp(1.18, 0.66, clamp((sp - 0.25) / 0.75, 0, 1)) * Math.sign(vf || 1);
    if (input.handbrake) rate *= 1.7;
    this.yawRate += (rate - this.yawRate) * (1 - Math.exp(-dt * (0.5 + 3.3 * wet)));
    this.yaw += this.yawRate * dt;

    // Sideways grip: momentum carries on, then the chines bite and redirect it.
    const grip = (input.handbrake ? 0.95 : 2.7) * wet;
    const s2 = Math.sin(this.yaw);
    const c2 = Math.cos(this.yaw);
    const wx = sy * vf + cy * vl;
    const wz = cy * vf - sy * vl;
    let nf = wx * s2 + wz * c2;
    let nl = wx * c2 - wz * s2;
    const before = nl;
    nl *= Math.exp(-grip * dt);
    if (nf > 3) nf += (Math.abs(before) - Math.abs(nl)) * 0.42 * Math.abs(before) / Math.max(nf, 6);
    this.slip = nl;
    vel.x = s2 * nf + c2 * nl;
    vel.z = c2 * nf - s2 * nl;
    this.speed = Math.max(0, nf);
    this.forwardSpeed = nf;
    this.fwd.set(s2, 0, c2);

    // Heave, pitch, roll
    const sp1 = Math.min(sp, 1.3);
    let fy = -GRAVITY;
    let tp = 0;
    let tr = 0;
    let touching = 0;
    const sinP = Math.sin(this.pitch);
    const sinR = Math.sin(this.roll);
    for (let i = 0; i < PROBES.length; i++) {
      const [x, z, k] = PROBES[i];
      const px = pos.x + s2 * z + c2 * x;
      const pz = pos.z + c2 * z - s2 * x;
      const h = sea.heightAt(px, pz);
      const d = h - (pos.y + z * sinP + x * sinR) + DRAFT;
      if (this.fresh) this.depth[i] = d;
      const rd = clamp((d - this.depth[i]) / dt, -9, 9);
      this.depth[i] = d;
      if (d > 0) {
        touching += k / STIFF;
        const f = Math.max(-k * 0.1, k * Math.min(d, 1.3) + k * (rd > 0 ? 0.15 : 0.21) * rd);
        fy += f;
        tp += f * (z - CG);
        tr += f * x;
      }
    }
    this.fresh = false;
    const lift = 3.4 * sp1 * sp1 * touching;
    fy += lift;
    tp += lift * 1.6 + this.throttle * 3.4 * wet * (1 - sp1 * 0.4) + this.boostFx * 3.5 * wet;
    // Lean into the turn
    const bank = -this.yawRate * (0.14 + 0.34 * sp1);
    tr += (bank - this.roll) * 26 * (0.25 + 0.75 * wet);
    if (!touching) tp += -this.pitch * 5 - 1.2;

    vel.y += fy * dt;
    vel.y *= Math.exp(-dt * 0.25);
    this.pitchRate = (this.pitchRate + (tp / 9.5) * dt) * Math.exp(-dt * 2.6);
    this.rollRate = (this.rollRate + (tr / 2.6) * dt) * Math.exp(-dt * 4.6);
    this.pitch = clamp(this.pitch + this.pitchRate * dt, -0.42, 0.5);
    this.roll = clamp(this.roll + this.rollRate * dt, -0.7, 0.7);

    if (touching < 0.05) {
      this.air += dt;
    } else {
      if (this.air > 0.16 && vel.y < -0.8) this.events.push({ type: 'land', strength: clamp((-vel.y - 0.5) / 5 + this.air * 0.5, 0.2, 1) });
      this.air = 0;
    }
    this.contact += (clamp(touching * 1.5, 0, 1) - this.contact) * (1 - Math.exp(-dt * 14));

    pos.addScaledVector(vel, dt);
  }

  /** Two-circle hull vs. a round obstacle. Returns impact speed or 0. */
  hitCircle(ob, restitution = 0.35) {
    let hit = 0;
    for (const o of [2.4, -2.6]) {
      const x = this.pos.x + this.fwd.x * o;
      const z = this.pos.z + this.fwd.z * o;
      const dx = x - ob.x;
      const dz = z - ob.z;
      const r = 1.25 + ob.r;
      const d = Math.hypot(dx, dz);
      if (d >= r || d < 1e-4) continue;
      const nx = dx / d;
      const nz = dz / d;
      this.pos.x += nx * (r - d);
      this.pos.z += nz * (r - d);
      const vn = this.vel.x * nx + this.vel.z * nz;
      if (vn < 0) {
        const j = -(1 + restitution) * vn;
        this.vel.x += nx * j;
        this.vel.z += nz * j;
        this.yawRate += clamp((nx * this.fwd.z - nz * this.fwd.x) * j * 0.05 * Math.sign(o), -1.2, 1.2);
        hit = Math.max(hit, -vn);
      }
    }
    return hit;
  }

  static collide(a, b) {
    let hit = 0;
    if (Math.abs(a.pos.y - b.pos.y) > 1.7) return 0;
    for (const oa of [2.4, -2.6]) {
      for (const ob of [2.4, -2.6]) {
        const dx = a.pos.x + a.fwd.x * oa - b.pos.x - b.fwd.x * ob;
        const dz = a.pos.z + a.fwd.z * oa - b.pos.z - b.fwd.z * ob;
        const d = Math.hypot(dx, dz);
        const r = 2.55;
        if (d >= r || d < 1e-4) continue;
        const nx = dx / d;
        const nz = dz / d;
        const push = (r - d) / 2;
        a.pos.x += nx * push; a.pos.z += nz * push;
        b.pos.x -= nx * push; b.pos.z -= nz * push;
        const vn = (a.vel.x - b.vel.x) * nx + (a.vel.z - b.vel.z) * nz;
        if (vn < 0) {
          const j = -0.65 * vn;
          a.vel.x += nx * j; a.vel.z += nz * j;
          b.vel.x -= nx * j; b.vel.z -= nz * j;
          a.yawRate += clamp((nx * a.fwd.z - nz * a.fwd.x) * j * 0.05 * Math.sign(oa), -0.6, 0.6);
          b.yawRate -= clamp((nx * b.fwd.z - nz * b.fwd.x) * j * 0.05 * Math.sign(ob), -0.6, 0.6);
          hit = Math.max(hit, -vn);
        }
      }
    }
    return hit;
  }
}

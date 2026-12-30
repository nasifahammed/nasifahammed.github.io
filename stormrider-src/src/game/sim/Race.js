import * as THREE from 'three';
import { Boat } from './Boat.js';
import { Pilot } from './Pilot.js';
import { terrainHeight } from '../world/Islands.js';

const STEP = 1 / 120;
export const DIFFICULTY = {
  rookie: { skill: 0.82, label: 'Rookie' },
  pro: { skill: 0.93, label: 'Pro' },
  elite: { skill: 1.04, label: 'Elite' },
};

/** Race state: grid, countdown, checkpoints, laps, ranking and collisions. */
export class Race {
  constructor(track, names, onEvent) {
    this.track = track;
    this.onEvent = onEvent;
    this.racers = names.map((name, i) => ({
      id: i, name, isPlayer: i === 0, boat: new Boat(), loc: { s: 0, lat: 0, dist: 0 },
      pilot: new Pilot(track, { lane: [0, -6, 5, -2.5, 8, 2][i] ?? 0, skill: 1, seed: i * 1.7 }),
    }));
    this.acc = 0;
    this.idle = { throttle: 0, steer: 0, handbrake: false, boost: false };
    this.setup({ laps: 3, difficulty: 'pro', demo: true });
  }

  get player() { return this.racers[0]; }

  setup({ laps, difficulty, demo = false }) {
    this.laps = laps;
    this.demo = demo;
    this.time = 0;
    this.count = demo ? 0 : 4.2;
    this.phase = demo ? 'racing' : 'countdown';
    this.lastCount = null;
    this.finishers = [];
    const skill = DIFFICULTY[difficulty].skill;
    // The player starts at the back of the grid with the whole fleet to pass.
    const order = [5, 0, 1, 2, 3, 4];
    this.racers.forEach((r, i) => {
      const slot = this.track.gridSlot(order[i] ?? i);
      r.boat.reset(slot.pos, slot.yaw);
      r.loc = this.track.locate(slot.pos.x, slot.pos.z);
      r.pilot.skill = demo ? 0.93 + i * 0.012 : skill * (1.012 - ((i * 7) % 5) * 0.012);
      r.pilot.offset = r.pilot.lane;
      r.next = 0;
      r.lap = 0;
      r.finished = false;
      r.finishTime = 0;
      r.lapStart = 0;
      r.bestLap = null;
      r.position = i + 1;
      r.boat.power = 1;
      r.wrong = 0;
      r.missed = false;
      r.px = r.pz = undefined;
    });
    this.rank();
  }

  update(dt, playerInput, sea) {
    if (this.phase === 'countdown') {
      this.count -= dt;
      const n = Math.ceil(this.count - 0.2);
      if (n !== this.lastCount && n <= 3) {
        this.lastCount = n;
        this.onEvent({ type: 'count', n: Math.max(n, 0) });
      }
      if (n <= 0) { this.phase = 'racing'; this.time = 0; }
    } else {
      this.time += dt;
    }
    const live = this.phase !== 'countdown';
    this.acc = Math.min(this.acc + dt, 0.1);
    const me = this.player;
    // Gentle rubber band keeps the field in sight without gifting the race.
    const inputs = this.racers.map((r) => {
      if (!live) return this.idle;
      if (r.isPlayer && !this.demo && !r.finished) { r.boat.power = 1; return playerInput; }
      const gap = this.score(r) - this.score(me);
      const band = this.demo || me.finished ? 1 : THREE.MathUtils.clamp(1 - gap * 0.00032, 0.93, 1.06);
      return r.pilot.drive(dt, r, this.racers, this.time, band);
    });
    while (this.acc >= STEP) {
      this.acc -= STEP;
      this.racers.forEach((r, i) => r.boat.step(STEP, inputs[i], sea));
      this.collisions(live);
    }
    for (const r of this.racers) {
      if (live) this.progress(r, dt);
      for (const e of r.boat.events) this.onEvent({ ...e, racer: r });
      r.boat.events.length = 0;
    }
    this.rank();
  }

  collisions() {
    const R = this.racers;
    for (let i = 0; i < R.length; i++) {
      const a = R[i];
      for (let j = i + 1; j < R.length; j++) {
        if (a.boat.pos.distanceToSquared(R[j].boat.pos) > 110) continue;
        const h = Boat.collide(a.boat, R[j].boat);
        if (h > 1.2) this.hit(a.isPlayer ? a : R[j], h);
      }
      for (const o of this.obstacles || []) {
        const ox = o.x + (o.push ? o.push.x : 0);
        const oz = o.z + (o.push ? o.push.y : 0);
        if ((a.boat.pos.x - ox) ** 2 + (a.boat.pos.z - oz) ** 2 > (o.r + 7) ** 2) continue;
        if (o.fixed || o.push === undefined) {
          const h = a.boat.hitCircle(o);
          if (h > 1.2) this.hit(a, h);
        } else {
          // Buoys give way: the hull loses a little speed, the buoy gets shoved.
          const vx = a.boat.vel.x, vz = a.boat.vel.z;
          const h = a.boat.hitCircle({ x: ox, z: oz, r: o.r }, 0);
          if (h > 0) {
            const keep = o.mass < 0.5 ? 0.88 : 0.6;
            a.boat.vel.x = a.boat.vel.x * (1 - keep) + vx * keep;
            a.boat.vel.z = a.boat.vel.z * (1 - keep) + vz * keep;
            o.vel.x += vx * 0.35; o.vel.y += vz * 0.35;
            if (h > 2) this.hit(a, h * 0.6);
          }
        }
      }
      // Rocky shores
      const b = a.boat;
      for (const o of [4.2, -3.5]) {
        const x = b.pos.x + b.fwd.x * o, z = b.pos.z + b.fwd.z * o;
        const t = terrainHeight(x, z);
        if (t < -0.9) continue;
        const e = 1.5;
        let gx = terrainHeight(x + e, z) - terrainHeight(x - e, z);
        let gz = terrainHeight(x, z + e) - terrainHeight(x, z - e);
        const l = Math.hypot(gx, gz) || 1;
        gx /= -l; gz /= -l;
        b.pos.x += gx * 0.25; b.pos.z += gz * 0.25;
        const vn = b.vel.x * gx + b.vel.z * gz;
        if (vn < 0) {
          b.vel.x -= gx * vn * 1.3; b.vel.z -= gz * vn * 1.3;
          b.vel.x *= 0.985; b.vel.z *= 0.985;
          if (vn < -2) this.hit(a, -vn);
        }
      }
    }
  }

  hit(r, strength) { this.onEvent({ type: 'hit', strength: Math.min(strength / 16, 1), racer: r }); }

  progress(r, dt) {
    const { track } = this;
    const b = r.boat;
    const prevX = r.px ?? b.pos.x;
    const prevZ = r.pz ?? b.pos.z;
    r.px = b.pos.x;
    r.pz = b.pos.z;
    let loc = track.locate(b.pos.x, b.pos.z, r.loc.s);
    if (loc.dist > 60) loc = track.locate(b.pos.x, b.pos.z);
    r.loc = loc;

    const d = track.dirAt(loc.s);
    const facing = b.fwd.x * d.x + b.fwd.z * d.z;
    r.wrong = facing < -0.35 && b.speed > 5 ? r.wrong + dt : 0;

    // Crossing the gate's plane between its two marks counts.
    const g = track.gates[r.next];
    const a0 = (prevX - g.pos.x) * g.dir.x + (prevZ - g.pos.z) * g.dir.z;
    const a1 = (b.pos.x - g.pos.x) * g.dir.x + (b.pos.z - g.pos.z) * g.dir.z;
    const lat = (b.pos.x - g.pos.x) * g.dir.z - (b.pos.z - g.pos.z) * g.dir.x;
    // Stays true until the gate is taken: once it is behind you, it is missed.
    const ahead = (((g.s - loc.s) % 1) + 1) % 1;
    r.missed = r.isPlayer && ahead > 0.5 && ahead < 0.996 && a1 > 6;
    const slack = r.isPlayer ? 3 : 40;
    if (a0 < 0 && a1 >= 0 && a1 < 30 && Math.abs(lat) < track.gateHalf + slack) {
      const wasStart = r.next === 0;
      r.next = (r.next + 1) % track.gateCount;
      if (wasStart) this.crossLine(r);
      if (r.isPlayer && !r.finished) this.onEvent({ type: wasStart ? 'lap' : 'gate', racer: r });
    }
  }

  crossLine(r) {
    if (r.lap > 0) {
      const t = this.time - r.lapStart;
      if (!r.bestLap || t < r.bestLap) r.bestLap = t;
      r.lastLap = t;
    }
    r.lapStart = this.time;
    r.lap += 1;
    if (!this.demo && r.lap > this.laps && !r.finished) {
      r.finished = true;
      r.finishTime = this.time;
      this.finishers.push(r);
      r.position = this.finishers.length;
      this.onEvent({ type: 'finish', racer: r });
    }
  }

  score(r) {
    const { track } = this;
    // Distance covered: whole gates, plus how far along to the next one.
    const passed = (r.lap - 1) * track.gateCount + (r.next === 0 ? track.gateCount : r.next) - 1;
    const base = r.lap === 0 ? -1 : passed;
    const g = track.gates[r.next];
    let to = (((g.s - r.loc.s) % 1) + 1) % 1;
    if (to > 0.6) to -= 1;
    return ((base + 1) / track.gateCount - to) * track.length;
  }

  rank() {
    const list = this.racers.filter((r) => !r.finished).sort((a, b) => this.score(b) - this.score(a));
    list.forEach((r, i) => { r.position = this.finishers.length + i + 1; });
    this.order = [...this.finishers, ...list];
  }

  /** Put a racer back on the line, just before the gate they still need. */
  recover(r) {
    const g = this.track.gates[r.next];
    let to = (((g.s - r.loc.s) % 1) + 1) % 1;
    const s = to > 1.6 / this.track.gateCount || to < 0.004 ? g.s - 40 / this.track.length : r.loc.s;
    const p = this.track.pointAt(s);
    const d = this.track.dirAt(s);
    p.y = 0.3;
    const boost = r.boat.boost;
    r.boat.reset(p, Math.atan2(d.x, d.z));
    r.boat.boost = boost;
    r.px = p.x;
    r.pz = p.z;
    r.loc = this.track.locate(p.x, p.z);
  }
}

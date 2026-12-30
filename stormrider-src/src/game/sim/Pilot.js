import * as THREE from 'three';
import { TOP_SPEED } from './Boat.js';

const clamp = THREE.MathUtils.clamp;

/** AI helm: looks ahead on the racing line, brakes for bends, dodges traffic. */
export class Pilot {
  constructor(track, { lane = 0, skill = 1, seed = 0 }) {
    this.track = track;
    this.lane = lane;
    this.skill = skill;
    this.seed = seed;
    this.offset = lane;
    this.input = { throttle: 0, steer: 0, handbrake: false, boost: false };
    this.stuck = 0;
  }

  drive(dt, me, racers, time, band = 1) {
    const { track, input } = this;
    const b = me.boat;
    const v = Math.max(b.speed, 2);
    const loc = me.loc;
    let want = this.lane + Math.sin(time * 0.23 + this.seed * 3) * 3;
    // Traffic: pick the freer side
    for (const o of racers) {
      if (o === me) continue;
      const dx = o.boat.pos.x - b.pos.x;
      const dz = o.boat.pos.z - b.pos.z;
      const lon = dx * b.fwd.x + dz * b.fwd.z;
      const lat = dx * b.fwd.z - dz * b.fwd.x;
      if (lon > -3 && lon < 14 + Math.max(0, v - o.boat.speed) * 1.6 && Math.abs(lat) < 4.6) want += lat > 0 ? -7 : 7;
    }
    want = clamp(want, -11, 11);
    this.offset += (want - this.offset) * (1 - Math.exp(-dt * 1.3));

    const look = 13 + v * 0.75;
    const s = loc.s + look / track.length;
    const p = track.pointAt(s);
    const d = track.dirAt(s);
    const tx = p.x + d.z * this.offset - b.pos.x;
    const tz = p.z - d.x * this.offset - b.pos.z;
    const err = Math.atan2(tx * b.fwd.z - tz * b.fwd.x, tx * b.fwd.x + tz * b.fwd.z);
    input.steer = clamp(err * 2.7 - b.yawRate * 0.35, -1, 1);

    // Speed the upcoming bends allow
    let vmax = TOP_SPEED * 1.4;
    for (let k = 1; k <= 7; k++) {
      const c = Math.abs(track.curv[track.idx(loc.s + (k * v * 0.42) / track.length)]);
      if (c > 1e-4) vmax = Math.min(vmax, Math.sqrt((25 * this.skill) / c) + k * 1.4);
    }
    input.throttle = v > vmax + 4 ? -0.5 : v > vmax ? 0.15 : 1;
    if (Math.abs(err) > 0.8) input.throttle = Math.min(input.throttle, 0.55);
    b.power = 0.97 * this.skill ** 1.5 * band;
    const straight = vmax > TOP_SPEED * 1.12 && Math.abs(err) < 0.16;
    input.boost = straight && (input.boost ? b.boost > 0.05 : b.boost > 0.72 + 0.2 * Math.sin(this.seed));
    // Wedged against something: back out
    this.stuck = b.speed < 3 && input.throttle > 0 ? this.stuck + dt : 0;
    if (this.stuck > 2.2) { input.throttle = -1; input.steer *= -1; if (this.stuck > 4) this.stuck = 0; }
    return input;
  }
}

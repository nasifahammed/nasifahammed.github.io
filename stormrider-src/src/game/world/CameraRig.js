import * as THREE from 'three';

const damp = THREE.MathUtils.damp;
const lerp = THREE.MathUtils.lerp;
export const CAMERA_MODES = ['chase', 'far', 'bow', 'cinematic'];

const wob = (t, s) => Math.sin(t * 1.0 + s) * 0.5 + Math.sin(t * 2.3 + s * 2.1) * 0.3 + Math.sin(t * 5.1 + s * 3.7) * 0.2;

/** Damped chase camera plus a director that cuts between cinematic shots. */
export class CameraRig {
  constructor(camera) {
    this.camera = camera;
    this.mode = 'chase';
    this.time = 0;
    this.pos = new THREE.Vector3();
    this.look = new THREE.Vector3();
    this.prev = new THREE.Vector3();
    this.velocity = new THREE.Vector3();
    this.roll = 0;
    this.fov = 58;
    this.yaw = 0;
    this.y = 2;
    this.shake = 0;
    this.shotT = 0;
    this.shot = -1;
    this.snap = true;
  }

  kick(a) { this.shake = Math.min(1.4, this.shake + a); }

  cycle() {
    this.mode = CAMERA_MODES[(CAMERA_MODES.indexOf(this.mode) + 1) % CAMERA_MODES.length];
    this.shot = -1;
    this.snap = true;
    return this.mode;
  }

  update(dt, boat, sea, { cinematic = false, intro = 0 } = {}) {
    this.time += dt;
    const c = this.camera;
    const sp = Math.min(boat.speed / 46, 1.4);
    let fov;
    if (cinematic || this.mode === 'cinematic') fov = this.direct(dt, boat, sea);
    else {
      if (this.shot !== -1) { this.shot = -1; this.snap = true; }
      const bow = this.mode === 'bow';
      const far = this.mode === 'far';
      // Follow where the boat is going, not only where it points, so drifts read clearly.
      const travel = boat.speed > 4 ? Math.atan2(boat.vel.x, boat.vel.z) : boat.yaw;
      let want = boat.yaw + Math.atan2(Math.sin(travel - boat.yaw), Math.cos(travel - boat.yaw)) * 0.45;
      want = this.yaw + Math.atan2(Math.sin(want - this.yaw), Math.cos(want - this.yaw));
      this.yaw = this.snap ? want : damp(this.yaw, want, bow ? 14 : lerp(3.4, 5.2, Math.min(sp, 1)), dt);
      this.y = this.snap ? boat.pos.y : damp(this.y, boat.pos.y, bow ? 16 : 4.2, dt);
      const back = bow ? -0.4 : (far ? 15.5 : 10.2) - sp * 0.6 + boat.boostFx * 1.5;
      const up = bow ? 1.86 : (far ? 5.4 : 3.55) - sp * 0.35;
      const swing = intro * intro;
      const a = this.yaw + swing * 2.4;
      const s = Math.sin(a), k = Math.cos(a);
      const dist = back + swing * 5;
      const p = new THREE.Vector3(boat.pos.x - s * dist, this.y + up + swing * 1.6, boat.pos.z - k * dist);
      const ahead = lerp(bow ? 30 : 6.5, 0, swing);
      const l = new THREE.Vector3(boat.pos.x + Math.sin(this.yaw) * ahead, this.y + (bow ? 1.0 : 1.55), boat.pos.z + Math.cos(this.yaw) * ahead);
      if (bow) { const f = boat.fwd; l.y += Math.sin(boat.pitch) * 14; p.x += f.x * 0.1; }
      this.pos.copy(p);
      this.look.copy(l);
      this.roll = damp(this.roll, boat.roll * (bow ? 0.75 : 0.30) - boat.yawRate * 0.035, 5, dt);
      fov = (bow ? 72 : 58) + Math.min(sp, 1) * 9 + boat.boostFx * 10;
    }

    this.shake = damp(this.shake, 0, 3.6, dt);
    const rumble = (sp > 0.55 ? (sp - 0.55) * 0.055 : 0) * (0.4 + boat.contact) + boat.boostFx * 0.022 + this.shake * 0.24;
    const t = this.time * 9;
    c.position.set(this.pos.x + wob(t, 0) * rumble, this.pos.y + wob(t * 1.13, 5) * rumble, this.pos.z + wob(t * 0.93, 9) * rumble);
    const h = sea.heightAt(c.position.x, c.position.z);
    const floor = h + (this.mode === 'bow' && !cinematic ? 0.2 : 0.85);
    if (c.position.y < floor) c.position.y = floor;
    c.lookAt(this.look.x + wob(t * 0.8, 2) * rumble * 0.5, this.look.y + wob(t * 0.9, 7) * rumble * 0.5, this.look.z);
    c.rotateZ(this.roll);
    this.fov = this.snap ? fov : damp(this.fov, fov, 3.2, dt);
    if (Math.abs(c.fov - this.fov) > 0.01) { c.fov = this.fov; c.updateProjectionMatrix(); }
    if (this.snap || dt <= 0) this.velocity.set(0, 0, 0);
    else this.velocity.copy(c.position).sub(this.prev).divideScalar(dt).clampLength(0, 90);
    this.prev.copy(c.position);
    this.snap = false;
    c.updateMatrixWorld();
  }

  direct(dt, boat, sea) {
    this.shotT -= dt;
    const f = boat.fwd;
    const side = new THREE.Vector3(f.z, 0, -f.x);
    if (this.shotT <= 0 || this.shot < 0) {
      this.shot = (this.shot + 1) % 5;
      this.shotT = [8, 7, 7, 8, 6][this.shot];
      this.snap = true;
      this.sideSign = Math.random() < 0.5 ? 1 : -1;
      this.anchor = new THREE.Vector3(boat.pos.x, 0, boat.pos.z).addScaledVector(f, Math.max(boat.speed, 6) * 2.6).addScaledVector(side, 11 * this.sideSign);
    }
    const total = [8, 7, 7, 8, 6][this.shot];
    const u = 1 - this.shotT / total;
    const p = this.pos;
    const look = new THREE.Vector3(boat.pos.x, boat.pos.y + 1.0, boat.pos.z);
    this.roll = damp(this.roll, 0, 3, dt);
    this.y = this.snap ? boat.pos.y : damp(this.y, boat.pos.y, 3, dt);
    const at = (lon, lat, up) => p.set(boat.pos.x, this.y + up, boat.pos.z).addScaledVector(f, lon).addScaledVector(side, lat * this.sideSign);
    let fov = 46;
    if (this.shot === 0) { at(lerp(9, 5, u), lerp(8.5, 9.5, u), 1.7); fov = 48; } // front three-quarter
    else if (this.shot === 1) { // boat roars past a buoy-height camera
      p.copy(this.anchor);
      p.y = sea.heightAt(p.x, p.z) * 0.6 + 1.9;
      fov = THREE.MathUtils.clamp(2 * Math.atan(9 / Math.max(p.distanceTo(look), 6)) * 57.3, 16, 62);
    } else if (this.shot === 2) { at(-2 + u * 2, lerp(7, 6.2, u), 0.95); fov = 52; } // skimming alongside
    else if (this.shot === 3) { at(lerp(-20, -13, u), lerp(12, -6, u), lerp(11, 7, u)); look.addScaledVector(f, 5); fov = 44; } // helicopter
    else { at(-8.5, 1.8, 1.3); look.addScaledVector(f, 4); fov = 60; } // stern, through the spray
    this.look.copy(look);
    this.yaw = boat.yaw;
    return fov;
  }
}

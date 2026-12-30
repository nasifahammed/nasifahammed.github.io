import * as THREE from 'three';
import { QUALITY } from './quality.js';
import { Input } from './Input.js';
import { AudioEngine } from './audio/Audio.js';
import { G, LAYER_WATER } from './render/globals.js';
import { createFoamTexture, createNoiseVolume } from './render/ProceduralTextures.js';
import { createDetailMaps } from './render/SurfaceMaps.js';
import { OceanFFT } from './render/OceanFFT.js';
import { BehindPass, MirrorPass, Ocean } from './render/Ocean.js';
import { WakeField } from './render/WakeField.js';
import { Sky } from './render/Sky.js';
import { Spray } from './render/Spray.js';
import { Rain } from './render/Rain.js';
import { Lightning } from './render/Lightning.js';
import { PostFX } from './render/PostFX.js';
import { CpuOcean } from './sim/CpuOcean.js';
import { Race } from './sim/Race.js';
import { Track } from './world/Track.js';
import { Islands, bakeSeabed } from './world/Islands.js';
import { Course } from './world/Course.js';
import { Weather } from './world/Weather.js';
import { CameraRig } from './world/CameraRig.js';
import { LIVERIES, createBoatModel } from './world/BoatModel.js';

const SEA = { hs: 2.9, peakLength: 50, windAngle: 0.62, seed: 11 };
const NAMES = ['You', 'Halcyon', 'Redline', 'Northwind', 'Gale Force', 'Kelpie'];
const nextTick = () => new Promise((r) => setTimeout(r, 0));

/** Owns the renderer and every system, and runs the frame loop. */
export class Game {
  constructor(canvas, { tier, store, audio }) {
    this.canvas = canvas;
    this.q = QUALITY[tier];
    this.tier = tier;
    this.store = store;
    this.audio = audio || new AudioEngine();
    this.time = 40;
    this.scale = 1;
    this.scaleCap = 1;
    this.frameAvg = 16;
    this.tuneT = 0;
    this.running = false;
    this.disposed = false;
    this.hud = { gate: { x: 0, y: 0, on: false, dist: 0, angle: 0 } };
    this.pubT = 0;
    this.finishT = 0;
  }

  async load(progress) {
    const { q } = this;
    const step = async (label, f) => { progress(label, f); await nextTick(); if (this.disposed) throw new Error('disposed'); };
    await step('Raising the wind', 0.05);
    const renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    this.renderer = renderer;
    if (import.meta.env.PROD) renderer.debug.checkShaderErrors = false;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.autoClear = false;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.setPixelRatio(1);
    renderer.info.autoReset = false;

    this.scene = new THREE.Scene();
    this.scene.matrixWorldAutoUpdate = true;
    this.camera = new THREE.PerspectiveCamera(58, 1, 0.4, 14000);
    this.rig = new CameraRig(this.camera);

    this.noise = createNoiseVolume(renderer, 64);
    G.uNoise3D.value = this.noise.texture;
    this.foam = createFoamTexture(renderer, 1024);
    G.uFoamTex.value = this.foam.texture;
    this.detail = createDetailMaps(renderer, 512);
    G.uDetail.value = this.detail.texture;

    await step('Gathering storm clouds', 0.15);
    this.weather = new Weather();
    this.weather.update(0);
    this.sky = new Sky(renderer, this.noise.texture, { width: q.sky.width, steps: q.sky.steps });
    this.sky.onEnvironment = (t) => { this.scene.environment = t; };
    this.weather.applySky(this.sky);
    this.sky.prime(this.time);
    this.scene.add(this.sky.dome);

    await step('Filling the ocean', 0.35);
    this.sea = new CpuOcean(SEA);
    this.fft = new OceanFFT(renderer, q.fft, SEA);
    this.wake = new WakeField(renderer, q.wake);
    this.seabed = bakeSeabed(512);
    this.ocean = new Ocean({ fft: this.fft, wake: this.wake, quality: q, seabed: this.seabed });
    this.scene.add(this.ocean.mesh);

    await step('Charting islands', 0.5);
    this.islands = new Islands(this.scene, q);
    this.track = new Track();
    this.course = new Course(this.scene, this.track);

    await step('Fuelling the boats', 0.65);
    try { await document.fonts.load('italic 800 40px "Saira Variable"', 'STORMRIDER 07'); } catch { /* fallback face is fine */ }
    this.race = new Race(this.track, NAMES, (e) => this.onEvent(e));
    this.race.obstacles = [...this.course.buoys, ...this.course.posts, ...this.islands.colliders];
    this.models = [];
    for (let i = 0; i < NAMES.length; i++) {
      const m = createBoatModel(LIVERIES[i]);
      this.scene.add(m.root);
      this.models.push(m);
      await step('Fuelling the boats', 0.65 + i * 0.03);
    }

    const sun = new THREE.DirectionalLight(0xffffff, 1);
    sun.castShadow = true;
    sun.shadow.mapSize.set(q.shadow, q.shadow);
    const sc = sun.shadow.camera;
    sc.left = sc.bottom = -24; sc.right = sc.top = 24; sc.near = 5; sc.far = 190;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.03;
    sun.shadow.radius = 2.2;
    this.sun = sun;
    this.bolt = new THREE.DirectionalLight(new THREE.Color(0.66, 0.8, 1), 0);
    for (const l of [sun, this.bolt]) { l.layers.enable(LAYER_WATER); this.scene.add(l, l.target); }

    // One pooled emitter per boat; the player's gets the largest budget.
    this.spray = new Spray(renderer, this.scene, q.spray + q.sprayAI * (NAMES.length - 1));
    this.race.racers.forEach((r, i) => { r.boat.spray = this.spray.createEmitter(i ? q.sprayAI : q.spray); });
    this.rain = new Rain(this.scene, q.rain, this.fft);
    this.lightning = new Lightning(this.scene, (d, p) => this.audio.thunder(d, p));
    if (q.planar) this.mirror = new MirrorPass(renderer, q.planar);
    if (q.refraction) this.behind = new BehindPass(renderer, q.refraction);
    this.post = new PostFX(renderer, this.scene, this.camera, q);
    this.input = new Input((code) => this.onAction(code));

    this.onResize = () => this.resize();
    addEventListener('resize', this.onResize);
    this.onVis = () => { if (document.hidden && this.store.get().phase === 'racing') this.pause(true); };
    document.addEventListener('visibilitychange', this.onVis);

    this.resize();
    this.wire();
    await step('Compiling shaders', 0.88);
    this.camera.layers.enable(LAYER_WATER);
    try { await renderer.compileAsync(this.scene, this.camera); } catch { /* compiled on first draw instead */ }
    if (this.disposed) return;
    // Run the sea forward so foam and wakes exist on the first visible frame.
    this.rig.snap = true;
    for (let i = 0; i < 40; i++) this.simulate(1 / 30, false);
    this.update(1 / 60);
    progress('Ready', 1);
  }

  wire() {
    const u = this.ocean.uniforms;
    if (this.mirror) { u.uMirror.value = this.mirror.rt.texture; u.uMirrorVP.value = this.mirror.vp; }
    if (this.behind) { u.uBehind.value = this.behind.rt.texture; u.uBehindDepth.value = this.behind.rt.depthTexture; }
  }

  resize() {
    const w = this.canvas.clientWidth || innerWidth;
    const h = this.canvas.clientHeight || innerHeight;
    const pr = Math.min(devicePixelRatio || 1, this.q.pixelRatio) * this.scale;
    const W = Math.max(2, Math.round(w * pr / 2) * 2);
    const H = Math.max(2, Math.round(h * pr / 2) * 2);
    this.renderer.setSize(W, H, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.post.setSize(W, H);
    if (this.mirror) this.mirror.setSize(W, H);
    if (this.behind) this.behind.setSize(W, H);
    this.ocean.uniforms.uResolution.value.set(W, H);
  }

  // --- Flow ---------------------------------------------------------------
  start() {
    this.running = true;
    this.last = performance.now();
    this.renderer.setAnimationLoop((t) => this.frame(t));
  }

  startRace(options) {
    this.options = options;
    this.audio.start();
    this.setWeather(options.weather);
    this.race.setup({ laps: options.laps, difficulty: options.difficulty });
    this.wake.clear();
    this.spray.clear();
    if (this.rig.mode === 'cinematic') this.rig.mode = 'chase';
    this.rig.snap = true;
    this.rig.yaw = this.race.player.boat.yaw;
    this.intro = 1;
    this.finishT = 0;
    this.input.active = true;
    this.store.set({ phase: 'countdown', count: null, results: null, toast: null, camera: this.rig.mode, laps: options.laps });
    this.publish();
  }

  /** Jump straight to a weather state, sky included. */
  setWeather(mode) {
    this.weather.set(mode);
    this.weather.update(0);
    this.weather.applySky(this.sky);
    this.sea.amplitude = this.fft.amplitude = this.weather.now.waves;
    this.sky.prime(this.time);
  }

  toMenu() {
    this.race.setup({ laps: 3, difficulty: 'pro', demo: true });
    this.setWeather('dynamic');
    this.wake.clear();
    this.spray.clear();
    this.rig.shot = -1;
    this.input.active = false;
    this.audio.resume();
    this.store.set({ phase: 'menu', results: null, toast: null });
  }

  pause(on) {
    const { phase } = this.store.get();
    if (on && (phase === 'racing' || phase === 'countdown')) {
      this.resumeTo = phase;
      this.input.active = false;
      this.store.set({ phase: 'paused' });
      this.audio.suspend();
    } else if (!on && phase === 'paused') {
      this.input.active = true;
      this.store.set({ phase: this.resumeTo });
      this.audio.resume();
    }
  }

  onAction(code) {
    const { phase } = this.store.get();
    const live = phase === 'racing' || phase === 'countdown';
    if (code === 'Blur') { if (live) this.pause(true); return; }
    if (code === 'Escape' || code === 'KeyP') { if (live) this.pause(true); else if (phase === 'paused') this.pause(false); }
    if (code === 'KeyM') this.store.get().toggleMute();
    if (code === 'KeyC' && live) this.cycleCamera();
    if (code === 'KeyR' && phase === 'racing') { this.race.recover(this.race.player); this.rig.snap = true; }
    if (code === 'KeyH' && live) this.store.set({ hideHud: !this.store.get().hideHud });
  }

  cycleCamera() {
    const names = { chase: 'Chase camera', far: 'Far camera', bow: 'Helm camera', cinematic: 'Cinematic camera' };
    const mode = this.rig.cycle();
    this.store.set({ camera: mode });
    this.toast(names[mode]);
  }

  toast(text, ms = 1500) {
    clearTimeout(this.toastTimer);
    this.store.set({ toast: text });
    this.toastTimer = setTimeout(() => this.store.set({ toast: null }), ms);
  }

  onEvent(e) {
    const me = this.race && this.race.player;
    const demo = !this.race || this.race.demo;
    if (e.type === 'count') {
      this.audio.countdown(e.n === 0);
      this.store.set({ count: e.n, phase: e.n === 0 ? 'racing' : 'countdown' });
      if (e.n === 0) setTimeout(() => this.store.set({ count: null }), 1000);
      return;
    }
    const r = e.racer;
    const near = r ? 1 - Math.min(r.boat.pos.distanceTo(this.camera.position) / 130, 1) : 0;
    if (e.type === 'land') {
      r.boat.spray.burst(r.boat, e.strength * Math.sqrt(near));
      this.wake.addSplash(r.boat.pos.x, r.boat.pos.z, 2.6 + e.strength * 1.6, 0.5 + e.strength * 0.5);
      if (!demo || near > 0.5) this.audio.splash(e.strength * near * (demo ? 0.4 : 1));
      if (r === me && !demo) { this.rig.kick(e.strength * 0.8); if (e.strength > 0.55) this.smear = Math.max(this.smear || 0, e.strength); }
    } else if (e.type === 'hit') {
      if (this.time - (this.lastHit || 0) < 0.16) return;
      this.lastHit = this.time;
      this.audio.collision(e.strength * near);
      r.boat.spray.burst(r.boat, 0.3 * near);
      if (r === me && !demo) this.rig.kick(0.4 + e.strength);
    } else if (!demo && r === me) {
      if (e.type === 'gate') this.audio.gate();
      if (e.type === 'lap' && r.lap > 1) {
        this.audio.lap();
        this.toast(r.lap === this.race.laps ? 'Final lap' : `Lap ${r.lap}`, 2200);
      }
      if (e.type === 'finish') {
        if (r.position === 1) this.audio.victory(); else this.audio.defeat();
        this.input.active = false;
        this.finishT = 2.4;
        this.store.set({ phase: 'finished', results: null, toast: null });
      }
    }
  }

  // --- Frame --------------------------------------------------------------
  frame(now) {
    if (!this.running) return;
    const raw = now - this.last;
    this.last = now;
    const paused = this.store.get().phase === 'paused';
    this.tune(raw);
    this.update(paused ? 0 : Math.min(Math.max(raw / 1000, 0.001), 0.05));
  }

  /** Advance waves, boats and wakes without drawing the scene. */
  simulate(dt, input = true) {
    this.time += dt;
    G.uTime.value = this.time;
    this.weather.update(dt);
    const amp = this.sea.amplitude + (this.weather.now.waves - this.sea.amplitude) * Math.min(1, dt * 0.6);
    this.sea.amplitude = this.fft.amplitude = amp;
    this.sea.update(this.time);
    this.fft.update(this.time, dt);
    this.race.update(dt, input ? this.input.read() : this.race.idle, this.sea);
    const p = this.race.player.boat;
    const boats = this.race.racers.map((r) => r.boat);
    const cx = this.camera.position.x || p.pos.x;
    const cz = this.camera.position.z || p.pos.z;
    const dir = this.camera.getWorldDirection(new THREE.Vector3());
    this.wake.update(dt, boats, cx + dir.x * this.wake.size * 0.3, cz + dir.z * this.wake.size * 0.3);
    return boats;
  }

  update(dt) {
    const phase = this.store.get().phase;
    const menu = phase === 'menu' || phase === 'loading' || this.race.demo;
    const live = dt > 0;
    const boats = live ? this.simulate(dt) : this.race.racers.map((r) => r.boat);
    const me = this.race.player;
    const boat = me.boat;
    const { camera } = this;

    if (live) {
      this.weather.applySky(this.sky);
      this.sky.update(this.time);
      if (this.intro > 0) this.intro = Math.max(0, this.intro - dt / 2.9);
      this.cut = this.rig.snap || this.rig.shotT - dt <= 0;
      this.rig.update(dt, boat, this.sea, { cinematic: menu || phase === 'finished', intro: this.intro || 0 });
    }
    G.uCamPos.value.copy(camera.position);
    this.poseBoats(dt);
    if (live) {
      for (const b of boats) {
        const d = b.pos.distanceTo(camera.position);
        b.spray.update(b, dt, d > 380 ? 0 : THREE.MathUtils.clamp(1.2 - d / 190, 0.18, 1));
      }
      this.rain.update(this.rig.velocity);
      this.lightning.update(dt, this.weather.now.stormy, camera);
    }
    this.spray.flush();
    this.course.update(this.time, dt, this.sea, camera, me.next, !menu && phase !== 'finished');
    this.islands.update(this.time);
    this.light(boat);
    this.grade(dt, boat, menu);
    const root = this.models[0].root;
    root.updateMatrixWorld();
    this.post.setMotion(root, dt, this.shutter, this.cut);
    this.cut = false;
    this.draw(boat, boats, dt);

    if (!menu) {
      if (boat.boosting && !this.wasBoost) this.audio.boostOn();
      this.wasBoost = boat.boosting;
      this.pubT -= dt;
      if (this.pubT <= 0) { this.pubT = 0.1; this.publish(); }
      this.projectGate(me);
      if (this.finishT > 0) { this.finishT -= dt; if (this.finishT <= 0) this.showResults = true; }
    }
    if (live) {
      this.audio.update({
        speed: boat.speed, throttle: boat.throttle, boost: boat.boostFx, contact: boat.contact, slip: boat.slip,
        rain: G.uRain.value, storm: G.uStorm.value, quiet: menu || phase === 'finished',
      });
    }
  }

  poseBoats(dt) {
    this.race.racers.forEach((r, i) => {
      const b = r.boat;
      const m = this.models[i];
      m.root.position.copy(b.pos);
      m.root.rotation.set(-b.pitch, b.yaw, b.roll);
      m.wheel.rotation.z = b.steer * 1.5;
      const spin = dt * (8 + b.throttle * 40 + b.speed);
      m.props[0].rotation.z += spin;
      m.props[1].rotation.z -= spin;
      m.flames.visible = b.boostFx > 0.03;
      m.flameMat.uniforms.uTime.value = this.time + i;
      m.flameMat.uniforms.uPower.value = b.boostFx;
      const l = b.boostFx * (1.5 + 0.25 * Math.sin(this.time * 61 + i));
      m.flames.children.forEach((f) => f.scale.set(1 + b.boostFx * 0.25, 1 + b.boostFx * 0.25, Math.max(0.01, l)));
    });
  }

  light(boat) {
    const n = this.weather.now;
    const { sun, bolt } = this;
    const d = G.uSunDir.value;
    sun.color.copy(n.sunLight);
    sun.intensity = 1.0;
    // Snap the shadow frustum to its texels so edges don't crawl.
    const s = 48 / this.q.shadow;
    const t = sun.target.position;
    t.set(Math.round(boat.pos.x / s) * s, 0, Math.round(boat.pos.z / s) * s);
    sun.position.copy(t).addScaledVector(d, 90);
    bolt.intensity = G.uFlash.value * 5;
    bolt.target.position.copy(t);
    bolt.position.copy(t).addScaledVector(G.uFlashDir.value, 90);
    this.scene.environmentIntensity = n.env + G.uFlash.value * 1.4;
  }

  grade(dt, boat, menu) {
    const n = this.weather.now;
    const u = this.post.gradeMat.uniforms;
    const sp = Math.min(boat.speed / 46, 1.4);
    u.uExposure.value = n.exposure * (1 + G.uFlash.value * 0.15);
    const chase = !menu && this.rig.mode !== 'cinematic';
    // Shutter: a hint when cruising, wide open on boost
    const shutter = (chase ? 0.22 : 0.3) + Math.max(0, sp - 0.4) * 0.35 + boat.boostFx * 0.4;
    this.shutter = THREE.MathUtils.damp(this.shutter ?? 0, shutter, 5, dt);
    const p = boat.pos.clone();
    p.y += 1;
    p.project(this.camera);
    if (p.z < 1) u.uFocus.value.lerp(new THREE.Vector2(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5).clampScalar(0.2, 0.8), 0.2);
    this.smear = Math.max(0, (this.smear || 0) - dt * 1.5);
    u.uSmear.value = chase ? this.smear : 0;
    u.uLens.value = Math.min(1, n.rain * 0.75 + this.smear * 0.6) * (chase ? 1 : 0.55);
    this.post.mist.value = n.mist;
  }

  draw(boat, boats, dt) {
    const { renderer, scene, camera } = this;
    renderer.info.reset();
    this.ocean.update(camera, boats);
    scene.updateMatrixWorld();
    scene.matrixWorldAutoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    // Mirror and refraction passes only see layer 1, so the sea never feeds itself.
    if (this.mirror) {
      this.level = THREE.MathUtils.damp(this.level ?? 0, this.sea.heightAt(boat.pos.x, boat.pos.z) * 0.6, 3, dt);
      this.mirror.render(scene, camera, this.level);
    }
    if (this.behind) this.behind.render(scene, camera);
    this.post.render(dt);
    scene.matrixWorldAutoUpdate = true;
  }

  /** Dynamic resolution: hold 60 fps by trading pixels, not features. */
  tune(ms) {
    if (ms > 250 || document.hidden || this.fixedScale) return;
    this.frameAvg += (ms - this.frameAvg) * 0.06;
    this.tuneT += ms;
    if (this.tuneT < 1400) return;
    this.tuneT = 0;
    let s = this.scale;
    if (this.frameAvg > 20) {
      if (this.justRaised) this.scaleCap = Math.min(this.scaleCap, s - 0.05);
      s = Math.max(0.5, s * Math.max(0.8, 17 / this.frameAvg));
      this.justRaised = false;
    } else if (this.frameAvg < 17.4 && s < this.scaleCap - 0.02) {
      s = Math.min(this.scaleCap, s + 0.06);
      this.justRaised = true;
    } else this.justRaised = false;
    if (Math.abs(s - this.scale) > 0.02) { this.scale = s; this.resize(); }
    // Still struggling at the floor: ask the shell to drop a quality tier.
    this.slow = this.scale <= 0.52 && this.frameAvg > 27 ? (this.slow || 0) + 1 : 0;
    if (this.slow >= 3 && this.onTooSlow && this.store.get().phase === 'menu') { this.slow = 0; this.onTooSlow(); }
  }

  projectGate(me) {
    const g = this.track.gates[me.next];
    const v = new THREE.Vector3(g.pos.x, 5, g.pos.z);
    const h = this.hud.gate;
    h.dist = Math.hypot(g.pos.x - me.boat.pos.x, g.pos.z - me.boat.pos.z);
    v.applyMatrix4(this.camera.matrixWorldInverse);
    h.angle = Math.atan2(v.x, -v.z);
    const front = v.z < 0;
    v.applyMatrix4(this.camera.projectionMatrix);
    h.on = front && Math.abs(v.x) < 0.94 && Math.abs(v.y) < 0.9;
    h.x = v.x * 0.5 + 0.5;
    h.y = 0.5 - v.y * 0.5;
  }

  publish() {
    const { race } = this;
    const me = race.player;
    const next = {
      position: me.position, lap: THREE.MathUtils.clamp(me.lap, 1, race.laps), missed: me.missed, wrong: me.wrong > 0.9,
      strayed: me.loc.dist > 130, bestLap: me.bestLap,
    };
    if (this.showResults && me.finished) {
      next.results = race.order.map((r) => ({ id: r.id, name: r.name, time: r.finished ? r.finishTime : null, best: r.bestLap, you: r.isPlayer }));
    }
    this.store.set(next);
    if (this.store.get().phase !== 'finished') this.showResults = false;
  }

  dispose() {
    this.disposed = true;
    this.running = false;
    clearTimeout(this.toastTimer);
    if (!this.renderer) return;
    this.renderer.setAnimationLoop(null);
    if (this.onResize) removeEventListener('resize', this.onResize);
    if (this.onVis) document.removeEventListener('visibilitychange', this.onVis);
    [this.input, this.fft, this.wake, this.ocean, this.sky, this.islands, this.course, this.spray, this.rain, this.lightning, this.post, this.noise, this.foam, this.detail]
      .forEach((x) => x && x.dispose());
    (this.models || []).forEach((m) => m.dispose());
    if (this.seabed) this.seabed.texture.dispose();
    if (this.mirror) this.mirror.rt.dispose();
    if (this.behind) this.behind.rt.dispose();
    this.renderer.dispose();
  }
}


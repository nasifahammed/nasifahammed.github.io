import * as THREE from 'three';
import { G } from '../render/globals.js';

const c = (r, g, b) => new THREE.Color(r, g, b);

// Linear-light values. `fog` is visibility in metres, `env` scales image-based lighting.
export const PRESETS = {
  breaking: {
    label: 'Breaking storm',
    cover: 0.60, stormy: 0.18, rain: 0.22, fog: 3600, mist: 0.006, waves: 0.82, exposure: 1.0, env: 1.05,
    sunLight: c(5.4, 4.1, 2.9), sunSky: c(7.0, 5.2, 3.6), zenith: c(0.055, 0.105, 0.170), horizon: c(0.33, 0.42, 0.50), glow: c(0.72, 0.55, 0.40),
  },
  squall: {
    label: 'Squall',
    cover: 0.76, stormy: 0.62, rain: 0.70, fog: 1750, mist: 0.012, waves: 1.0, exposure: 1.12, env: 1.12,
    sunLight: c(3.6, 3.0, 2.4), sunSky: c(5.2, 4.4, 3.5), zenith: c(0.050, 0.085, 0.125), horizon: c(0.30, 0.37, 0.43), glow: c(0.48, 0.44, 0.39),
  },
  tempest: {
    label: 'Tempest',
    cover: 0.86, stormy: 1.0, rain: 1.0, fog: 1050, mist: 0.018, waves: 1.22, exposure: 1.28, env: 1.2,
    sunLight: c(1.5, 1.5, 1.5), sunSky: c(3.2, 3.0, 2.8), zenith: c(0.034, 0.056, 0.080), horizon: c(0.20, 0.255, 0.30), glow: c(0.34, 0.34, 0.33),
  },
};
const CYCLE = ['breaking', 'squall', 'tempest', 'squall'];

/** Blends weather states and publishes them to sky, sea, light and fog. */
export class Weather {
  constructor() {
    this.mode = 'dynamic';
    this.t = 0;
    this.now = {};
    this.assign(PRESETS.breaking, PRESETS.breaking, 0);
    G.uSunDir.value.set(0.34, 0.205, 0.93).normalize();
  }

  assign(a, b, k) {
    for (const key of Object.keys(a)) {
      const x = a[key];
      if (typeof x === 'number') this.now[key] = x + (b[key] - x) * k;
      else if (x.isColor) (this.now[key] = this.now[key] || new THREE.Color()).lerpColors(x, b[key], k);
    }
  }

  set(mode) {
    this.mode = mode;
    this.t = 0;
    const p = PRESETS[mode] || PRESETS.breaking;
    this.assign(p, p, 0);
  }

  update(dt) {
    if (this.mode === 'dynamic') {
      this.t += dt;
      const hold = 26;
      const move = 20;
      const span = hold + move;
      const i = Math.floor(this.t / span) % CYCLE.length;
      const k = THREE.MathUtils.smoothstep((this.t % span) - hold, 0, move);
      this.assign(PRESETS[CYCLE[i]], PRESETS[CYCLE[(i + 1) % CYCLE.length]], k);
    }
    const n = this.now;
    G.uRain.value = n.rain;
    G.uStorm.value = n.stormy;
    G.uFogDensity.value = 1 / n.fog;
    G.uSunColor.value.copy(n.sunLight);
  }

  applySky(sky) {
    const n = this.now;
    const p = sky.params;
    p.cover = n.cover;
    p.stormy = n.stormy;
    p.zenith.copy(n.zenith);
    p.horizon.copy(n.horizon);
    p.glow.copy(n.glow);
    p.sun.copy(n.sunSky);
  }
}

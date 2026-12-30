import { buildSpectrum, CASCADES, G_ACC } from './spectrum.js';

const SRC = 64; // modes carried by the large-wave cascade
const N = 128; // zero-padded grid, 2.5 m cells

/**
 * CPU copy of the large-wave cascade. Evaluates the inverse FFT once per frame
 * and answers "how high is the water at (x, z)?" for physics, camera, buoys.
 */
export class CpuOcean {
  constructor(options) {
    const { h0 } = buildSpectrum({ ...options, N: SRC });
    this.h0 = h0[0];
    this.size = CASCADES[0].size;
    this.choppiness = 1;
    this.amplitude = 1;
    this.height = new Float32Array(N * N);
    this.dx = new Float32Array(N * N);
    this.dz = new Float32Array(N * N);
    this.a = { re: new Float64Array(N * N), im: new Float64Array(N * N) };
    this.b = { re: new Float64Array(N * N), im: new Float64Array(N * N) };
    this.rowRe = new Float64Array(N);
    this.rowIm = new Float64Array(N);
    this.cos = new Float64Array(N / 2);
    this.sin = new Float64Array(N / 2);
    this.rev = new Uint16Array(N);
    const bits = Math.log2(N);
    for (let i = 0; i < N; i++) {
      let r = 0;
      for (let b = 0; b < bits; b++) if (i & (1 << b)) r |= 1 << (bits - 1 - b);
      this.rev[i] = r;
    }
    for (let i = 0; i < N / 2; i++) {
      this.cos[i] = Math.cos((2 * Math.PI * i) / N);
      this.sin[i] = Math.sin((2 * Math.PI * i) / N);
    }
    // Pre-list active modes so empty ones cost nothing.
    this.modes = [];
    const dk = (2 * Math.PI) / this.size;
    for (let j = 0; j < SRC; j++) {
      for (let i = 0; i < SRC; i++) {
        const o = (j * SRC + i) * 4;
        const h = this.h0;
        if (!(h[o] || h[o + 1] || h[o + 2] || h[o + 3])) continue;
        const ni = i < SRC / 2 ? i : i - SRC;
        const nj = j < SRC / 2 ? j : j - SRC;
        const kx = ni * dk;
        const kz = nj * dk;
        const k = Math.hypot(kx, kz);
        this.modes.push({
          o, kx: kx / k, kz: kz / k, w: Math.sqrt(G_ACC * k),
          t: ((nj + N) % N) * N + ((ni + N) % N),
        });
      }
    }
    this.modeRows = [...new Set(this.modes.map((m) => Math.floor(m.t / N)))];
  }

  fft1(re, im, off, stride) {
    const { rowRe, rowIm, rev, cos, sin } = this;
    for (let i = 0; i < N; i++) {
      const s = off + rev[i] * stride;
      rowRe[i] = re[s];
      rowIm[i] = im[s];
    }
    for (let len = 2; len <= N; len <<= 1) {
      const half = len >> 1;
      const step = N / len;
      for (let i = 0; i < N; i += len) {
        for (let j = 0, t = 0; j < half; j++, t += step) {
          const p = i + j;
          const q = p + half;
          const vr = rowRe[q] * cos[t] - rowIm[q] * sin[t];
          const vi = rowRe[q] * sin[t] + rowIm[q] * cos[t];
          rowRe[q] = rowRe[p] - vr;
          rowIm[q] = rowIm[p] - vi;
          rowRe[p] += vr;
          rowIm[p] += vi;
        }
      }
    }
    for (let i = 0; i < N; i++) {
      const s = off + i * stride;
      re[s] = rowRe[i];
      im[s] = rowIm[i];
    }
  }

  update(time) {
    const { a, b, h0 } = this;
    a.re.fill(0); a.im.fill(0); b.re.fill(0); b.im.fill(0);
    for (const m of this.modes) {
      const c = Math.cos(m.w * time);
      const s = Math.sin(m.w * time);
      const o = m.o;
      // h = h0(k) e^{-iwt} + conj(h0(-k)) e^{iwt}
      const hr = h0[o] * c + h0[o + 1] * s + h0[o + 2] * c - h0[o + 3] * s;
      const hi = -h0[o] * s + h0[o + 1] * c + h0[o + 2] * s + h0[o + 3] * c;
      const dxr = -hi * m.kx, dxi = hr * m.kx;
      a.re[m.t] = hr - dxi;
      a.im[m.t] = hi + dxr;
      b.re[m.t] = -hi * m.kz;
      b.im[m.t] = hr * m.kz;
    }
    for (const r of this.modeRows) {
      this.fft1(a.re, a.im, r * N, 1);
      this.fft1(b.re, b.im, r * N, 1);
    }
    for (let x = 0; x < N; x++) {
      this.fft1(a.re, a.im, x, N);
      this.fft1(b.re, b.im, x, N);
    }
    const A = this.amplitude;
    const L = this.amplitude * this.choppiness;
    for (let i = 0; i < N * N; i++) {
      this.height[i] = a.re[i] * A;
      this.dx[i] = a.im[i] * L;
      this.dz[i] = b.re[i] * L;
    }
  }

  /** Bilinear lookup in undisplaced (parameter) space. */
  sample(x, z) {
    const s = N / this.size;
    const fx = x * s;
    const fz = z * s;
    const ix = Math.floor(fx);
    const iz = Math.floor(fz);
    const tx = fx - ix;
    const tz = fz - iz;
    const x0 = ix & (N - 1);
    const x1 = (ix + 1) & (N - 1);
    const z0 = (iz & (N - 1)) * N;
    const z1 = ((iz + 1) & (N - 1)) * N;
    const w00 = (1 - tx) * (1 - tz), w10 = tx * (1 - tz), w01 = (1 - tx) * tz, w11 = tx * tz;
    const { height: h, dx, dz } = this;
    this.sh = h[z0 + x0] * w00 + h[z0 + x1] * w10 + h[z1 + x0] * w01 + h[z1 + x1] * w11;
    this.sx = dx[z0 + x0] * w00 + dx[z0 + x1] * w10 + dx[z1 + x0] * w01 + dx[z1 + x1] * w11;
    this.sz = dz[z0 + x0] * w00 + dz[z0 + x1] * w10 + dz[z1 + x0] * w01 + dz[z1 + x1] * w11;
  }

  /** Water height at a world position, inverting the horizontal displacement. */
  heightAt(x, z) {
    let px = x;
    let pz = z;
    for (let i = 0; i < 3; i++) {
      this.sample(px, pz);
      px = x - this.sx;
      pz = z - this.sz;
    }
    this.sample(px, pz);
    return this.sh;
  }
}

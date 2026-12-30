/**
 * Builds the initial wave spectrum (JONSWAP wind sea plus a crossing swell)
 * for the three ocean cascades. The same numbers feed the GPU simulation and
 * the CPU copy used for boat physics, so hulls sit on the water you see.
 */
export const G_ACC = 9.81;

export const CASCADES = [
  { size: 320, kMin: 0, kMax: (2 * Math.PI) / 11, gain: 1.0 },
  { size: 78, kMin: (2 * Math.PI) / 11, kMax: (2 * Math.PI) / 1.5, gain: 1.55 },
  { size: 15.7, kMin: (2 * Math.PI) / 1.5, kMax: 1e9, gain: 1.35 },
];

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function jonswap(omega, omegaP, gamma) {
  const sigma = omega <= omegaP ? 0.07 : 0.09;
  const r = Math.exp(-((omega - omegaP) ** 2) / (2 * sigma * sigma * omegaP * omegaP));
  return omega ** -5 * Math.exp(-1.25 * (omegaP / omega) ** 4) * gamma ** r;
}

function spread(theta, s) {
  // cos^2s(theta/2), normalised numerically.
  return Math.abs(Math.cos(theta / 2)) ** (2 * s);
}
const spreadNorm = new Map();
function spreadN(theta, s) {
  const key = Math.round(s * 4) / 4;
  if (!spreadNorm.has(key)) {
    let sum = 0;
    for (let i = 0; i < 360; i++) sum += spread((i / 360) * 2 * Math.PI - Math.PI, key);
    spreadNorm.set(key, 1 / ((sum * 2 * Math.PI) / 360));
  }
  return spread(theta, key) * spreadNorm.get(key);
}

/**
 * @returns {{ h0: Float32Array[], slopeVar: number[] }} one RGBA array of
 * N*N texels per cascade: (h0(k), conj(h0(-k))).
 */
export function buildSpectrum({ N, hs = 2.1, peakLength = 74, windAngle = 0.5, seed = 7 }) {
  const omegaP = Math.sqrt((G_ACC * 2 * Math.PI) / peakLength);
  const omegaS = Math.sqrt((G_ACC * 2 * Math.PI) / 128);
  const out = [];
  let m0 = 0;
  for (let c = 0; c < CASCADES.length; c++) {
    const { size, kMin, kMax, gain } = CASCADES[c];
    // A fixed 128 mode layout keeps the big waves identical across quality tiers.
    const rnd = mulberry(seed + c * 101);
    const M = 256;
    const dk = (2 * Math.PI) / size;
    const re = new Float64Array(M * M);
    const im = new Float64Array(M * M);
    for (let j = 0; j < M; j++) {
      for (let i = 0; i < M; i++) {
        const u1 = Math.max(rnd(), 1e-9);
        const u2 = rnd();
        const kx = (i < M / 2 ? i : i - M) * dk;
        const kz = (j < M / 2 ? j : j - M) * dk;
        const k = Math.hypot(kx, kz);
        if (k < 1e-6 || k < kMin || k >= kMax || i === M / 2 || j === M / 2) continue;
        const omega = Math.sqrt(G_ACC * k);
        const theta = Math.atan2(kz, kx);
        const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
        const ratio = omega / omegaP;
        const s = Math.max(1.5, ratio < 1 ? 11 * ratio ** 5 : 11 * ratio ** -2.2);
        let e = jonswap(omega, omegaP, 3.3) * spreadN(wrap(theta - windAngle), s);
        e += 0.16 * jonswap(omega, omegaS, 5) * spreadN(wrap(theta - windAngle - 1.15), 16);
        const jac = Math.sqrt(G_ACC / k) / 2 / k;
        const damp = Math.exp(-((k * 0.012) ** 2));
        const amp = Math.sqrt(2 * e * jac * dk * dk) * damp * gain;
        const mag = Math.sqrt(-2 * Math.log(u1)) * amp * 0.5;
        const ph = 2 * Math.PI * u2;
        re[j * M + i] = mag * Math.cos(ph);
        im[j * M + i] = mag * Math.sin(ph);
        m0 += 2 * mag * mag;
      }
    }
    out.push({ re, im, M, dk });
  }
  const scale = hs / 4 / Math.sqrt(m0);
  const h0 = [];
  const slopeVar = [];
  for (const { re, im, M, dk } of out) {
    const data = new Float32Array(N * N * 4);
    let sv = 0;
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const ni = i < N / 2 ? i : i - N;
        const nj = j < N / 2 ? j : j - N;
        if (Math.abs(ni) >= N / 2 || Math.abs(nj) >= N / 2) continue;
        const a = ((nj + M) % M) * M + ((ni + M) % M);
        const b = ((-nj + M) % M) * M + ((-ni + M) % M);
        const o = (j * N + i) * 4;
        data[o] = re[a] * scale;
        data[o + 1] = im[a] * scale;
        data[o + 2] = re[b] * scale;
        data[o + 3] = -im[b] * scale;
        sv += 2 * (data[o] ** 2 + data[o + 1] ** 2) * (ni * ni + nj * nj) * dk * dk;
      }
    }
    h0.push(data);
    slopeVar.push(sv);
  }
  return { h0, slopeVar };
}

/** Fully synthesised sound: no samples to download, everything reacts to physics. */
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.volume = 0.8;
    this.muted = false;
  }

  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const x = (this.ctx = new AC());
    this.master = x.createGain();
    this.master.gain.value = this.muted ? 0 : this.volume;
    const comp = x.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 5;
    this.master.connect(comp).connect(x.destination);

    const len = x.sampleRate * 4;
    this.white = x.createBuffer(1, len, x.sampleRate);
    this.brown = x.createBuffer(1, len, x.sampleRate);
    const w = this.white.getChannelData(0);
    const b = this.brown.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      w[i] = Math.random() * 2 - 1;
      last = (last + 0.02 * w[i]) / 1.02;
      b[i] = last * 3.4;
    }
    // Cross-fade the loop point so ambience beds don't click.
    const fade = 4000;
    for (const d of [w, b]) for (let i = 0; i < fade; i++) { const k = i / fade; d[len - fade + i] = d[len - fade + i] * (1 - k) + d[i] * k; }

    this.engine = this.makeEngine();
    this.wash = this.bed(this.white, 'bandpass', 900, 0.5);
    this.hiss = this.bed(this.white, 'highpass', 3800, 0.4);
    this.wind = this.bed(this.brown, 'bandpass', 420, 0.9);
    this.rain = this.bed(this.white, 'bandpass', 5200, 0.35);
    this.rainLow = this.bed(this.brown, 'lowpass', 900, 0.4);
    this.sea = this.bed(this.brown, 'lowpass', 260, 0.5);
    this.boostBed = this.bed(this.white, 'bandpass', 1500, 1.4);
    this.sea.gain.gain.value = 0.35;
  }

  bed(buffer, type, freq, q) {
    const x = this.ctx;
    const s = x.createBufferSource();
    s.buffer = buffer;
    s.loop = true;
    const filter = x.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const gain = x.createGain();
    gain.gain.value = 0;
    s.connect(filter).connect(gain).connect(this.master);
    s.start(0, Math.random() * 3);
    return { filter, gain };
  }

  makeEngine() {
    // Twin V8s: detuned firing-order harmonics into soft clipping and a moving filter.
    const x = this.ctx;
    const mix = x.createGain();
    const oscs = [[0.5, 'sawtooth', 0.5], [1, 'sawtooth', 0.42], [1.013, 'square', 0.18], [1.5, 'sawtooth', 0.2], [2.02, 'square', 0.10], [0.25, 'sine', 0.8]].map(([ratio, type, g]) => {
      const o = x.createOscillator();
      o.type = type;
      const v = x.createGain();
      v.gain.value = g;
      o.connect(v).connect(mix);
      o.start();
      return { o, ratio };
    });
    // Lumpy idle: amplitude wobble at a fraction of firing rate
    const lope = x.createOscillator();
    const lopeG = x.createGain();
    lopeG.gain.value = 0.22;
    lope.connect(lopeG).connect(mix.gain);
    lope.start();
    const shape = x.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) { const v = i / 512 - 1; curve[i] = Math.tanh(v * 2.4); }
    shape.curve = curve;
    const lp = x.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 1.1;
    const body = x.createBiquadFilter();
    body.type = 'peaking';
    body.frequency.value = 170;
    body.gain.value = 6;
    const gain = x.createGain();
    gain.gain.value = 0;
    mix.gain.value = 0.42;
    mix.connect(shape).connect(lp).connect(body).connect(gain).connect(this.master);
    return { oscs, lope, lopeG, lp, gain };
  }

  /** Called every frame with the boat the camera follows. */
  update({ speed, throttle, boost, contact, rain, storm, slip, quiet }) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const set = (p, v, k = 0.06) => p.setTargetAtTime(v, t, k);
    const q = quiet ? 0.35 : 1;
    const sp = Math.min(speed / 46, 1.4);
    // Revs flare when the props leave the water
    const rpm = 34 + sp * 86 + Math.max(throttle, 0) * 20 + boost * 24 + (1 - contact) * 34 * Math.max(throttle, 0);
    for (const { o, ratio } of this.engine.oscs) set(o.frequency, rpm * ratio, 0.05);
    set(this.engine.lope.frequency, rpm * 0.125);
    set(this.engine.lopeG.gain, 0.25 * Math.max(0, 1 - sp * 1.6));
    set(this.engine.lp.frequency, 260 + sp * 1300 + Math.max(throttle, 0) * 700 + boost * 1300);
    set(this.engine.gain.gain, (0.10 + 0.10 * Math.max(throttle, 0) + 0.07 * sp + boost * 0.05) * q);
    set(this.wash.gain.gain, (sp * sp * 0.20 + Math.min(Math.abs(slip) / 9, 1) * 0.16) * contact * q, 0.08);
    set(this.wash.filter.frequency, 650 + sp * 900);
    set(this.hiss.gain.gain, sp * sp * 0.055 * contact * q, 0.08);
    set(this.wind.gain.gain, (0.12 + 0.25 * storm + sp * 0.35) * q, 0.3);
    set(this.wind.filter.frequency, 300 + 380 * sp + 90 * Math.sin(t * 0.7) + 60 * Math.sin(t * 1.9), 0.3);
    set(this.rain.gain.gain, rain * 0.075, 0.4);
    set(this.rainLow.gain.gain, rain * 0.22, 0.4);
    set(this.boostBed.gain.gain, boost * 0.16 * q, 0.05);
    set(this.boostBed.filter.frequency, 900 + boost * 1500, 0.15);
  }

  burst(buffer, { type = 'lowpass', f0, f1 = f0, q = 0.7, gain, attack = 0.005, decay, delay = 0 }) {
    if (!this.ctx) return;
    const x = this.ctx;
    const t = x.currentTime + delay;
    const s = x.createBufferSource();
    s.buffer = buffer;
    s.loop = true;
    const f = x.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(f1, t + attack + decay);
    const g = x.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    s.connect(f).connect(g).connect(this.master);
    s.start(t, Math.random() * 3);
    s.stop(t + attack + decay + 0.05);
  }

  tone(freq, { type = 'sine', gain = 0.2, attack = 0.005, decay = 0.3, delay = 0, slide = 1 } = {}) {
    if (!this.ctx) return;
    const x = this.ctx;
    const t = x.currentTime + delay;
    const o = x.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide !== 1) o.frequency.exponentialRampToValueAtTime(freq * slide, t + decay);
    const g = x.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + attack + decay + 0.05);
  }

  splash(s) {
    this.burst(this.white, { type: 'bandpass', f0: 1300, f1: 380, gain: 0.14 + 0.3 * s, attack: 0.02, decay: 0.5 + s * 0.5 });
    this.burst(this.brown, { f0: 220, f1: 60, gain: 0.35 + 0.6 * s, decay: 0.3 + s * 0.25 });
  }

  collision(s) {
    this.burst(this.brown, { f0: 700, f1: 80, gain: 0.5 + s * 0.8, decay: 0.28 });
    this.burst(this.white, { type: 'bandpass', f0: 2300, f1: 700, q: 2.5, gain: 0.12 + s * 0.3, decay: 0.16 });
    this.tone(92, { type: 'triangle', gain: 0.3 + s * 0.3, decay: 0.3, slide: 0.5 });
    this.tone(417, { type: 'square', gain: 0.03 + s * 0.05, decay: 0.18, slide: 0.92 });
  }

  boostOn() {
    this.burst(this.white, { type: 'bandpass', f0: 500, f1: 3200, q: 1.2, gain: 0.3, attack: 0.08, decay: 0.5 });
    this.tone(70, { type: 'sawtooth', gain: 0.14, decay: 0.6, slide: 2.1 });
  }

  countdown(go) {
    if (go) [880, 1318.5].forEach((f) => this.tone(f, { type: 'triangle', gain: 0.26, decay: 0.9 }));
    else this.tone(440, { type: 'triangle', gain: 0.24, decay: 0.32 });
  }

  gate() { this.tone(988, { gain: 0.12, decay: 0.18 }); this.tone(1480, { gain: 0.10, decay: 0.3, delay: 0.07 }); }

  lap() { [784, 988, 1318].forEach((f, i) => this.tone(f, { type: 'triangle', gain: 0.14, decay: 0.4, delay: i * 0.09 })); }

  victory() {
    const notes = [[392, 0], [523.25, 0.16], [659.25, 0.32], [784, 0.48], [659.25, 0.72], [784, 0.86], [1046.5, 1.02]];
    for (const [f, d] of notes) { this.tone(f, { type: 'sawtooth', gain: 0.07, attack: 0.02, decay: 0.5, delay: d }); this.tone(f, { type: 'triangle', gain: 0.16, attack: 0.02, decay: 0.7, delay: d }); }
    for (const f of [261.6, 392, 523.25, 659.25]) this.tone(f, { type: 'triangle', gain: 0.12, attack: 0.05, decay: 2.6, delay: 1.02 });
  }

  defeat() { [[392, 0], [349.2, 0.28], [311.1, 0.56], [233.1, 0.84]].forEach(([f, d]) => this.tone(f, { type: 'triangle', gain: 0.18, attack: 0.03, decay: 0.8, delay: d })); }

  thunder(delay, power) {
    if (!this.ctx) return;
    this.burst(this.brown, { f0: 900, f1: 70, gain: 0.55 * power, attack: 0.03, decay: 0.8, delay });
    for (let i = 0; i < 5; i++) this.burst(this.brown, { f0: 160 + Math.random() * 120, f1: 38, gain: (0.5 - i * 0.07) * power, attack: 0.12 + Math.random() * 0.2, decay: 1.4 + Math.random() * 1.8, delay: delay + 0.2 + i * (0.35 + Math.random() * 0.4) });
  }

  click() { this.tone(660, { gain: 0.06, decay: 0.07 }); }

  setVolume(v) { this.volume = v; this.apply(); }
  setMuted(m) { this.muted = m; this.apply(); }
  apply() { if (this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.03); }
  suspend() { if (this.ctx) this.ctx.suspend(); }
  resume() { if (this.ctx) this.ctx.resume(); }
}

/**
 * Background music: an original, laid-back loop played live by the synth, or a
 * song file the player picks. Picked files stay in this browser; nothing is uploaded.
 */
import { clamp, mulberry32 } from '../core/random.js';

const BPM = 82, STEP = 60 / BPM / 4, BARS = 8; // sixteenth notes
const hz = (n) => 440 * 2 ** ((n - 69) / 12);
// F#m9, Dmaj9, Bm9, C#m7, then a lift: Amaj9, E6, Dmaj9, C#7sus4
const CHORDS = [[42, 57, 61, 64, 68], [38, 57, 61, 64, 66], [35, 57, 61, 62, 66], [37, 56, 59, 64, 68], [45, 56, 59, 61, 64], [40, 56, 59, 61, 68], [38, 57, 61, 64, 66], [37, 56, 59, 61, 66]];
const SCALE = [66, 69, 71, 73, 76, 78, 81]; // F# minor pentatonic
const KICK = [1, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0], BASS = [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 0];

/** Plays the loop into any AudioContext, so it can also be rendered offline for testing. */
export class Loop {
  constructor(ctx, out) {
    this.ctx = ctx; this.step = 0; this.energy = 0; const c = ctx;
    this.tone = c.createBiquadFilter(); this.tone.type = 'lowpass'; this.tone.frequency.value = 2600; this.tone.connect(out);
    this.drums = c.createGain(); this.drums.gain.value = 0.55; this.drums.connect(out);
    // Dotted-eighth echo for the lead.
    this.echo = c.createDelay(1); this.echo.delayTime.value = STEP * 3; const fb = c.createGain(); fb.gain.value = 0.36; const wet = c.createGain(); wet.gain.value = 0.4; this.echo.connect(fb).connect(this.echo); this.echo.connect(wet).connect(this.tone);
    const b = this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.phrase = this.compose();
  }
  /** Two four-bar phrases: a walk through the scale that favours rests. */
  compose() { const r = mulberry32(2611), out = Array(BARS * 16).fill(null); let k = 3; for (let i = 0; i < out.length; i += 2) if (r() < (i % 32 < 20 ? 0.4 : 0.14)) { k = clamp(k + Math.round((r() - 0.5) * 4), 0, SCALE.length - 1); out[i] = SCALE[k]; } return out; }

  note(t, f, len, { type = 'triangle', gain, attack = 0.005, out = this.tone, detune = 0, send = false }) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.value = f; o.detune.value = detune; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.setTargetAtTime(0, t + attack, len / 3); o.connect(g).connect(out); if (send) g.connect(this.echo); o.start(t); o.stop(t + attack + len * 1.8);
  }
  hit(t, type, freq, len, gain) { const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; f.type = type; f.frequency.value = freq; g.gain.setValueAtTime(gain, t); g.gain.setTargetAtTime(0, t, len / 3); s.connect(f).connect(g).connect(this.drums); s.start(t, Math.random() * 0.5, len * 2); }

  play(i, t) {
    const s = i % 16, bar = Math.floor(i / 16) % BARS, pass = Math.floor(i / (16 * BARS)), ch = CHORDS[bar]; if (s % 2) t += STEP * 0.14; // swing
    if (s === 0) for (const n of ch.slice(1)) for (const d of [-6, 6]) this.note(t, hz(n), 3.4, { type: 'sawtooth', gain: 0.011, attack: 0.5, detune: d });
    if (s === 0 || s === 7 || s === 10) ch.slice(1).forEach((n, k) => { this.note(t + k * 0.012, hz(n + 12), 0.9, { type: 'sine', gain: s ? 0.026 : 0.042 }); this.note(t + k * 0.012, hz(n + 24), 0.25, { type: 'sine', gain: 0.007 }); });
    if (BASS[s]) this.note(t, hz(ch[0]), 0.4, { type: 'triangle', gain: s ? 0.13 : 0.17 });
    const lead = this.phrase[i % this.phrase.length]; if (lead && (pass % 2 || bar > 3)) this.note(t, hz(lead + 12), 0.5, { gain: 0.05, send: true });
    if (i < 32) return; // the beat waits two bars
    if (KICK[s]) { const c = this.ctx, o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(44, t + 0.09); g.gain.setValueAtTime(0.42, t); g.gain.setTargetAtTime(0, t, 0.07); o.connect(g).connect(this.drums); o.start(t); o.stop(t + 0.5); }
    if (s === 4 || s === 12) { this.hit(t, 'bandpass', 1700, 0.16, 0.34); this.hit(t, 'highpass', 5000, 0.07, 0.08); }
    if (s % 2 === 0 || (this.energy > 0.5 && s % 4 === 3)) this.hit(t, 'highpass', 8000, 0.045, s % 4 === 2 ? 0.085 : 0.05);
  }
}

export class Music {
  constructor(settings) { this.s = settings; this.name = ''; this.ready = recall().then((f) => { if (f) this.use(f); }).catch(() => {}); }
  start(ctx) {
    this.ctx = ctx; this.gain = ctx.createGain(); this.gain.gain.value = 0; const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; this.gain.connect(comp).connect(ctx.destination);
    this.synth = ctx.createGain(); this.synth.connect(this.gain); this.loop = new Loop(ctx, this.synth); this.wire(); this.timer = setInterval(() => this.pump(), 60); this.apply();
  }
  /** Schedule a little ahead of the clock so a slow frame never drops a beat. */
  pump() {
    if (this.s.music !== 'beat' || this.ctx.state !== 'running') { this.at = 0; return; } const now = this.ctx.currentTime; if (!this.at || this.at < now - 0.2) this.at = now + 0.08;
    while (this.at < now + 0.4) { this.loop.play(this.loop.step++, this.at); this.at += STEP; }
  }
  /** Faster and higher opens the sound up. */
  mood(k) { if (!this.loop) return; this.loop.energy = k; this.loop.tone.frequency.setTargetAtTime(1900 + 4200 * k, this.ctx.currentTime, 0.6); this.loop.drums.gain.setTargetAtTime(0.4 + 0.35 * k, this.ctx.currentTime, 0.6); }
  use(file) { if (this.url) { this.el.pause(); URL.revokeObjectURL(this.url); } this.name = file.name; this.url = URL.createObjectURL(file); this.el ??= Object.assign(new Audio(), { loop: true }); this.el.src = this.url; this.wire(); }
  wire() { if (this.ctx && this.el && !this.src) { this.src = this.ctx.createMediaElementSource(this.el); this.src.connect(this.gain); } }
  async choose(file) { this.use(file); keep(file).catch(() => {}); await this.check(); this.apply(); }
  /** Reject files the browser cannot decode before telling the player it worked. */
  check() { return new Promise((ok, no) => { if (this.el.readyState > 1) { ok(); return; } this.el.oncanplay = ok; this.el.onerror = () => { this.name = ''; no(new Error('unplayable')); }; this.el.load(); }); }
  apply() {
    if (!this.ctx) return; const v = this.s.musicVolume, t = this.ctx.currentTime, own = this.s.music === 'own' && this.name;
    this.gain.gain.setTargetAtTime(this.s.music === 'off' ? 0 : v * v * 1.6, t, 0.15); this.synth.gain.setTargetAtTime(this.s.music === 'beat' ? 1 : 0, t, 0.05); if (own) this.el.play().catch(() => {}); else this.el?.pause();
  }
}

// The chosen song is remembered in this browser only.
const store = (mode, fn) => new Promise((ok, no) => { const r = indexedDB.open('skyline-swing', 1); r.onupgradeneeded = () => r.result.createObjectStore('music'); r.onerror = () => no(r.error); r.onsuccess = () => { const q = fn(r.result.transaction('music', mode).objectStore('music')); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); }; });
const keep = (file) => store('readwrite', (s) => s.put(file, 'song')), recall = async () => store('readonly', (s) => s.get('song'));

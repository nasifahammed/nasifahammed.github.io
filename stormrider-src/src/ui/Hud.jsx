import { useEffect, useRef } from 'react';
import { formatTime, store, useStore } from '../store.js';

const MAX_KMH = 230;
const ARC = 2 * Math.PI * 78 * 0.62;
const ORD = ['', 'st', 'nd', 'rd', 'th', 'th', 'th'];

/** Text that changes every frame is written straight to the DOM, not through React. */
export default function Hud({ game }) {
  const s = useStore((x) => x);
  const speed = useRef(null);
  const arc = useRef(null);
  const boost = useRef(null);
  const boostWrap = useRef(null);
  const timer = useRef(null);
  const gate = useRef(null);
  const gateText = useRef(null);
  const map = useRef(null);

  useEffect(() => {
    let raf;
    let shown = 0;
    let last = {};
    const put = (ref, key, value, fn) => { if (last[key] !== value && ref.current) { last[key] = value; fn(ref.current, value); } };
    const text = (el, v) => { el.textContent = v; };
    const drawMap = makeMap(map.current, game);
    let n = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const { race, hud } = game;
      const b = race.player.boat;
      const kmh = Math.abs(b.forwardSpeed || 0) * 3.6;
      shown += (kmh - shown) * 0.25;
      put(speed, 'v', String(Math.round(shown)), text);
      put(arc, 'a', (ARC * (1 - Math.min(shown / MAX_KMH, 1))).toFixed(1), (el, v) => { el.style.strokeDashoffset = v; });
      put(boost, 'b', b.boost.toFixed(3), (el, v) => { el.style.transform = `scaleX(${v})`; });
      put(boostWrap, 'bs', b.boosting ? 'on' : b.boostLock ? 'empty' : '', (el, v) => { el.dataset.state = v; });
      put(timer, 't', formatTime(race.phase === 'countdown' ? 0 : race.time), text);
      const g = hud.gate;
      if (gate.current) {
        const el = gate.current;
        const w = innerWidth;
        const h = innerHeight;
        if (g.on) {
          el.style.transform = `translate(${g.x * w}px, ${Math.max(g.y * h, h * 0.2)}px)`;
          put(gate, 'gs', 'on', (e, v) => { e.dataset.state = v; });
        } else {
          const side = Math.sign(g.angle) || 1;
          el.style.transform = `translate(${side > 0 ? w - 64 : 64}px, ${h * 0.46}px) scaleX(${side})`;
          put(gate, 'gs', 'off', (e, v) => { e.dataset.state = v; });
        }
        gateText.current.style.transform = g.on || g.angle >= 0 ? '' : 'scaleX(-1)';
        put(gateText, 'gd', `${Math.round(g.dist / 5) * 5} m`, text);
      }
      if (n++ % 3 === 0) drawMap();
    };
    loop();
    return () => cancelAnimationFrame(raf);
  }, [game]);

  const warn = s.strayed ? 'Off course. Press R to return' : s.wrong ? 'Wrong way' : s.missed ? 'Checkpoint missed. Turn back or press R' : null;
  return (
    <div className={`hud ${s.hideHud ? 'is-hidden' : ''}`}>
      <div className="hud-pos" aria-label={`Position ${s.position} of 6`}>
        <span className="pos-n">{s.position}<sup>{ORD[s.position]}</sup></span>
        <span className="pos-lap">Lap <b>{s.lap}</b>/{s.laps}</span>
      </div>
      <div className="hud-time">
        <span ref={timer} className="time-n">0:00.00</span>
        {s.bestLap && <span className="time-best">Best lap {formatTime(s.bestLap)}</span>}
      </div>
      <div className="hud-tools">
        <button onClick={() => game.cycleCamera()} aria-label="Change camera" title="Camera (C)"><Icon d="M4 8h3l2-3h6l2 3h3v11H4z M12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z" /></button>
        <button onClick={() => store.set({ muted: !s.muted })} aria-label={s.muted ? 'Unmute' : 'Mute'} title="Mute (M)"><Icon d={s.muted ? 'M4 9.5v5h4l5 4v-13l-5 4z M16.5 9.5l5 5 M21.5 9.5l-5 5' : 'M4 9.5v5h4l5 4v-13l-5 4z M16.5 9a4.5 4.5 0 0 1 0 6 M19 6.5a8 8 0 0 1 0 11'} /></button>
        <button onClick={() => game.pause(true)} aria-label="Pause" title="Pause (Esc)"><Icon d="M8 5v14 M16 5v14" /></button>
      </div>

      <canvas ref={map} className="hud-map" aria-label="Course map" />

      <div className="hud-speed">
        <svg viewBox="0 0 180 150" aria-hidden="true">
          <path className="arc-bg" d={arcPath()} />
          <path ref={arc} className="arc" d={arcPath()} style={{ strokeDasharray: ARC, strokeDashoffset: ARC }} />
          {[0, 50, 100, 150, 200].map((v) => <Tick key={v} v={v} />)}
        </svg>
        <div className="speed-read"><span ref={speed} className="speed-n">0</span><span className="speed-u">km/h</span></div>
        <div ref={boostWrap} className="boost" aria-label="Boost">
          <div className="boost-track"><i ref={boost} /></div>
          <span>Boost</span>
        </div>
      </div>

      <div ref={gate} className="gate" data-state="on">
        <svg viewBox="0 0 24 24" className="gate-mark"><path d="M12 3l9 9-9 9-9-9z" /></svg>
        <svg viewBox="0 0 24 24" className="gate-arrow"><path d="M5 4l9 8-9 8M12 4l9 8-9 8" /></svg>
        <span ref={gateText} />
      </div>

      {warn && s.phase === 'racing' && <div className="warn" role="status">{warn}</div>}
      {s.toast && <div className="toast" role="status">{s.toast}</div>}
      {s.count !== null && <div key={s.count} className={`count ${s.count === 0 ? 'go' : ''}`} role="status">{s.count === 0 ? 'GO!' : s.count}</div>}
      <Touch input={game.input} />
    </div>
  );
}

function arcPath() {
  const a0 = Math.PI * (1 + 0.12);
  const a1 = a0 - 2 * Math.PI * 0.62 * -1;
  const p = (a) => `${90 + 78 * Math.cos(a)} ${88 + 78 * Math.sin(a)}`;
  return `M ${p(a0 - Math.PI * 0.24)} A 78 78 0 1 1 ${p(a1 - Math.PI * 0.24)}`;
}
function Tick({ v }) {
  const a = Math.PI * 0.88 + (v / MAX_KMH) * 2 * Math.PI * 0.62;
  const p = (r) => [90 + r * Math.cos(a), 88 + r * Math.sin(a)];
  const [x1, y1] = p(70);
  const [x2, y2] = p(64);
  return <line className="tick" x1={x1} y1={y1} x2={x2} y2={y2} />;
}
const Icon = ({ d }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>;

function makeMap(cv, game) {
  const { track } = game;
  const size = 168;
  const dpr = Math.min(devicePixelRatio || 1, 2);
  cv.width = cv.height = size * dpr;
  const c = cv.getContext('2d');
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (const p of track.pts) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
  const k = (size - 28) / Math.max(x1 - x0, z1 - z0);
  const mx = (x0 + x1) / 2;
  const mz = (z0 + z1) / 2;
  // Seen from above with +Z up, so +X (port when heading up) falls to the left.
  const X = (x) => size / 2 - (x - mx) * k;
  const Y = (z) => size / 2 - (z - mz) * k;
  const line = new Path2D();
  track.pts.forEach((p, i) => (i ? line.lineTo(X(p.x), Y(p.z)) : line.moveTo(X(p.x), Y(p.z))));
  line.closePath();
  return () => {
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, size, size);
    c.lineJoin = 'round';
    c.strokeStyle = 'rgba(8,14,19,.55)'; c.lineWidth = 9; c.stroke(line);
    c.strokeStyle = 'rgba(233,239,242,.82)'; c.lineWidth = 2.6; c.stroke(line);
    const me = game.race.player;
    const s = track.gates[0];
    c.save(); c.translate(X(s.pos.x), Y(s.pos.z)); c.rotate(Math.atan2(s.dir.z, -s.dir.x) * -1 + Math.PI / 2);
    c.fillStyle = '#e9eff2'; c.fillRect(-7, -1.6, 14, 3.2); c.restore();
    const g = track.gates[me.next];
    c.fillStyle = '#ff6a2b';
    c.save(); c.translate(X(g.pos.x), Y(g.pos.z)); c.rotate(Math.PI / 4); c.fillRect(-4, -4, 8, 8); c.restore();
    for (const r of game.race.racers) {
      if (r === me) continue;
      c.beginPath(); c.arc(X(r.boat.pos.x), Y(r.boat.pos.z), 3.4, 0, 7);
      c.fillStyle = '#9fb6c1'; c.strokeStyle = '#0b1218'; c.lineWidth = 1.4; c.fill(); c.stroke();
    }
    c.save(); c.translate(X(me.boat.pos.x), Y(me.boat.pos.z)); c.rotate(-me.boat.yaw);
    c.beginPath(); c.moveTo(0, -8); c.lineTo(5.4, 6); c.lineTo(0, 3); c.lineTo(-5.4, 6); c.closePath();
    c.fillStyle = '#fff'; c.strokeStyle = '#0b1218'; c.lineWidth = 1.6; c.stroke(); c.fill(); c.restore();
  };
}

function Touch({ input }) {
  const bind = (k) => ({
    onPointerDown: (e) => { e.currentTarget.setPointerCapture(e.pointerId); input.touch[k] = true; },
    onPointerUp: () => { input.touch[k] = false; },
    onPointerCancel: () => { input.touch[k] = false; },
    onContextMenu: (e) => e.preventDefault(),
  });
  return (
    <div className="touch">
      <div className="touch-l">
        <button {...bind('left')} aria-label="Turn left"><Icon d="M15 5l-7 7 7 7" /></button>
        <button {...bind('right')} aria-label="Turn right"><Icon d="M9 5l7 7-7 7" /></button>
      </div>
      <div className="touch-r">
        <button {...bind('boost')}>Boost</button>
        <button {...bind('brake')}>Drift</button>
        <button {...bind('down')}>Brake</button>
        <button className="gas" {...bind('up')}>Gas</button>
      </div>
    </div>
  );
}

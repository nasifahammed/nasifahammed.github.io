import { DIFFICULTY } from '../game/sim/Race.js';
import { QUALITY } from '../game/quality.js';
import { PRESETS } from '../game/world/Weather.js';
import { formatTime, store, useStore } from '../store.js';

export function Choice({ label, value, options, onChange }) {
  return (
    <fieldset className="choice">
      <legend>{label}</legend>
      <div>
        {options.map(([v, text]) => (
          <label key={v} className={v === value ? 'on' : ''}>
            <input type="radio" name={label} checked={v === value} onChange={() => onChange(v)} />
            {text}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function SoundControls() {
  const volume = useStore((s) => s.volume);
  const muted = useStore((s) => s.muted);
  return (
    <div className="sound">
      <label>
        <span>Volume</span>
        <input type="range" min="0" max="1" step="0.02" value={muted ? 0 : volume} style={{ '--v': muted ? 0 : volume }}
          onChange={(e) => store.set({ volume: +e.target.value, muted: +e.target.value === 0 })} />
      </label>
      <button className="link" onClick={() => store.set({ muted: !muted, volume: volume || 0.8 })}>{muted ? 'Unmute' : 'Mute'}</button>
    </div>
  );
}

const KEYS = [['W', 'Accelerate'], ['S', 'Brake, reverse'], ['A D', 'Steer'], ['Space', 'Drift turn'], ['Shift', 'Boost'], ['C', 'Camera'], ['R', 'Return to course'], ['Esc', 'Pause']];

export default function Menu({ onStart, audio, tier }) {
  const s = useStore((x) => x);
  const set = (k) => (v) => { audio.click(); store.set({ [k]: v }); };
  return (
    <main className="menu">
      <section className="menu-main">
        <h1>Storm<br />rider</h1>
        <p className="lede">Six boats, one circuit, and the weather is getting worse.</p>
        <button className="go-btn" onClick={onStart} autoFocus>Start race</button>
        <div className="menu-opts">
          <Choice label="Laps" value={s.laps} onChange={set('laps')} options={[[1, '1'], [2, '2'], [3, '3'], [5, '5']]} />
          <Choice label="Rivals" value={s.difficulty} onChange={set('difficulty')} options={Object.entries(DIFFICULTY).map(([k, d]) => [k, d.label])} />
          <Choice label="Weather" value={s.weather} onChange={set('weather')} options={[['dynamic', 'Changing'], ...Object.entries(PRESETS).map(([k, p]) => [k, p.label])]} />
          <Choice label="Graphics" value={s.quality} onChange={set('quality')} options={[['auto', `Auto (${QUALITY[tier].label})`], ...Object.entries(QUALITY).map(([k, q]) => [k, q.label])]} />
        </div>
        <SoundControls />
      </section>
      <aside className="menu-side">
        <dl className="keys">{KEYS.map(([k, t]) => <div key={k}><dt>{k.split(' ').map((x) => <kbd key={x}>{x}</kbd>)}</dt><dd>{t}</dd></div>)}</dl>
        {s.bestRace && <p className="record">Best 3-lap race <b>{formatTime(s.bestRace)}</b></p>}
      </aside>
    </main>
  );
}

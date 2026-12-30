import { useEffect, useRef } from 'react';
import { formatTime, store, useStore } from '../store.js';
import { SoundControls } from './Menu.jsx';

export function Loading() {
  const progress = useStore((s) => s.progress);
  const status = useStore((s) => s.status);
  return (
    <div className="loading" role="status">
      <h1>Stormrider</h1>
      <div className="load-bar"><i style={{ transform: `scaleX(${progress})` }} /></div>
      <p>{status}</p>
    </div>
  );
}

export function Pause({ onResume, onRestart, onQuit }) {
  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label="Paused">
      <div className="sheet">
        <h2>Paused</h2>
        <button className="go-btn" onClick={onResume} autoFocus>Resume</button>
        <button className="plain" onClick={onRestart}>Restart race</button>
        <button className="plain" onClick={onQuit}>Quit to menu</button>
        <SoundControls />
      </div>
    </div>
  );
}

const TITLE = {
  1: ['Victory', 'You beat the fleet and the weather.'],
  2: ['Second place', 'One boat stood between you and the win.'],
  3: ['Third place', 'On the podium. The leaders are catchable.'],
};

export function Results({ onRestart, onQuit }) {
  const results = useStore((s) => s.results);
  const laps = useStore((s) => s.laps);
  const saved = useRef(false);
  const rank = results ? results.findIndex((r) => r.you) + 1 : 0;
  useEffect(() => {
    if (!results || saved.current || laps !== 3) return;
    saved.current = true;
    const mine = results.find((r) => r.you).time;
    const best = store.get().bestRace;
    if (!best || mine < best) store.set({ bestRace: mine });
  }, [results, laps]);
  if (!results) return <div className="finish-flash">Finish</div>;
  const [title, line] = TITLE[rank] || ['Defeated', 'The storm took this one. Save boost for the straights.'];
  return (
    <div className="overlay results" role="dialog" aria-modal="true" aria-label={title}>
      <div className="sheet wide" data-win={rank === 1}>
        <h2>{title}</h2>
        <p className="lede">{line}</p>
        <table>
          <thead><tr><th>Pos</th><th>Boat</th><th>Time</th><th>Best lap</th></tr></thead>
          <tbody>
            {results.map((r, i) => (
              <tr key={r.id} className={r.you ? 'you' : ''}>
                <td>{i + 1}</td><td>{r.name}</td><td>{r.time ? formatTime(r.time) : 'Racing'}</td><td>{r.best ? formatTime(r.best) : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="row">
          <button className="go-btn" onClick={onRestart} autoFocus>Race again</button>
          <button className="plain" onClick={onQuit}>Menu</button>
        </div>
      </div>
    </div>
  );
}

export function Unsupported({ reason }) {
  return (
    <div className="loading">
      <h1>Stormrider</h1>
      <p>{reason === 'webgl'
        ? 'This game needs WebGL 2. Turn on hardware acceleration in your browser settings, or try a newer browser.'
        : 'The ocean failed to load on this device. Reload the page, or choose lower graphics from the menu.'}</p>
      {reason !== 'webgl' && <button className="go-btn" onClick={() => { store.set({ quality: 'low' }); location.reload(); }}>Reload on low graphics</button>}
    </div>
  );
}

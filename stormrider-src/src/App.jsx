import { useCallback, useEffect, useRef, useState } from 'react';
import { Game } from './game/Game.js';
import { AudioEngine } from './game/audio/Audio.js';
import { TIERS, detectTier } from './game/quality.js';
import { store, useStore } from './store.js';
import Hud from './ui/Hud.jsx';
import Menu from './ui/Menu.jsx';
import { Loading, Pause, Results, Unsupported } from './ui/Screens.jsx';

const audio = new AudioEngine();
const detected = detectTier();
const query = new URLSearchParams(location.search);

export default function App() {
  const phase = useStore((s) => s.phase);
  const quality = useStore((s) => s.quality);
  const volume = useStore((s) => s.volume);
  const muted = useStore((s) => s.muted);
  const [auto, setAuto] = useState(detected);
  const [game, setGame] = useState(null);
  const [error, setError] = useState(detected ? null : 'webgl');
  const canvas = useRef(null);
  const tier = TIERS.includes(quality) ? quality : auto;

  useEffect(() => { audio.setVolume(volume); audio.setMuted(muted); }, [volume, muted]);
  useEffect(() => { store.set({ toggleMute: () => store.set({ muted: !store.get().muted }) }); }, []);

  useEffect(() => {
    if (!detected) return undefined;
    store.set({ phase: 'loading', progress: 0 });
    const g = new Game(canvas.current, { tier, store, audio });
    let live = true;
    g.onTooSlow = () => setAuto((t) => TIERS[Math.max(0, TIERS.indexOf(t) - 1)]);
    g.load((status, progress) => live && store.set({ status, progress }))
      .then(() => {
        if (!live) return;
        if (query.has('debug')) window.game = g;
        setGame(g);
        store.set({ phase: 'menu' });
        if (!query.has('manual')) g.start();
      })
      .catch((e) => { if (live && e.message !== 'disposed') { console.error(e); setError('failed'); } });
    return () => { live = false; setGame(null); g.dispose(); };
  }, [tier]);

  const start = useCallback(() => {
    const { laps, weather, difficulty } = store.get();
    game?.startRace({ laps, weather, difficulty });
  }, [game]);

  if (error) return <Unsupported reason={error} />;
  return (
    <>
      <canvas key={tier} ref={canvas} className="view" aria-label="Stormrider race view" />
      {phase === 'loading' && <Loading />}
      {phase === 'menu' && game && <Menu onStart={start} audio={audio} tier={tier} />}
      {game && ['countdown', 'racing', 'paused'].includes(phase) && <Hud game={game} />}
      {phase === 'paused' && <Pause onResume={() => game.pause(false)} onRestart={start} onQuit={() => game.toMenu()} />}
      {phase === 'finished' && <Results onRestart={start} onQuit={() => game.toMenu()} />}
    </>
  );
}

import { useSyncExternalStore } from 'react';

const KEY = 'stormrider';
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const saved = read();
const PERSIST = ['volume', 'muted', 'quality', 'difficulty', 'weather', 'laps', 'bestRace'];

let state = {
  phase: 'loading', progress: 0, status: '', count: null, toast: null, results: null, hideHud: false,
  position: 1, lap: 1, laps: 3, missed: false, wrong: false, strayed: false, camera: 'chase',
  volume: 0.8, muted: false, quality: 'auto', difficulty: 'pro', weather: 'dynamic', bestRace: null,
  ...Object.fromEntries(Object.entries(saved).filter(([k]) => PERSIST.includes(k))),
};
const subs = new Set();

/** Tiny shared store: the game writes, React reads. */
export const store = {
  get: () => state,
  set(patch) {
    let changed = false;
    for (const k in patch) if (!Object.is(state[k], patch[k])) { changed = true; break; }
    if (!changed) return;
    state = { ...state, ...patch };
    if (PERSIST.some((k) => k in patch)) {
      try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(PERSIST.map((k) => [k, state[k]])))); } catch { /* private mode */ }
    }
    subs.forEach((f) => f());
  },
  subscribe(f) { subs.add(f); return () => subs.delete(f); },
};

export const useStore = (pick) => useSyncExternalStore(store.subscribe, () => pick(state));

export function formatTime(t) {
  if (t == null) return '--:--.--';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${String(Math.floor(s)).padStart(2, '0')}.${String(Math.floor((s % 1) * 100)).padStart(2, '0')}`;
}

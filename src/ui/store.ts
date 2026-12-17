import { teamName } from '../world/state';
import { refineFrom2k, applyAllPlayerFacts } from '../world/ext2k';
// Globaler Spielzustand + Speichern (IndexedDB) + Hash-Router.
import { useEffect, useState } from 'preact/hooks';
import { get, set, del } from 'idb-keyval';
import type { GameState } from '../world/state';

let state: GameState | null = null;
let version = 0;
const listeners = new Set<() => void>();

export function getState(): GameState | null { return state; }
export function setState(s: GameState | null) { state = s; bump(); }
function bump() { version++; listeners.forEach(l => l()); }
// Test-Zugang (nur mit ?debug in der Adresse): window.__bm.state()
if (typeof location !== 'undefined' && location.search.includes('debug')) (window as unknown as { __bm: unknown }).__bm = { state: () => state, commit: () => commit() };

let saveTimer: number | undefined;
/** Nach jeder Änderung aufrufen: UI aktualisieren und (verzögert) speichern. */
export function commit(immediateSave = false) {
  bump();
  if (!state || !state.settings.autoSave) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => saveGame(), immediateSave ? 0 : 1500) as unknown as number;
}

export function useGame(): GameState {
  const [, setV] = useState(0);
  useEffect(() => { const l = () => setV(version); listeners.add(l); return () => { listeners.delete(l); }; }, []);
  return state as GameState;
}
export function useVersion() {
  const [v, setV] = useState(version);
  useEffect(() => { const l = () => setV(version); listeners.add(l); return () => { listeners.delete(l); }; }, []);
  return v;
}

// ---- Speichern ----
export interface SaveMeta { id: string; name: string; team: string; season: number; date: string; updated: number; colors: [string, string] }

export async function listSaves(): Promise<SaveMeta[]> {
  return ((await get('saves')) as SaveMeta[] | undefined) ?? [];
}
// Spielstände werden als gzip-komprimiertes JSON gespeichert (rund 5–6× kleiner als das rohe Objekt).
// Ältere Stände (rohes Objekt) werden weiter gelesen und beim nächsten Speichern umgewandelt.
interface PackedSave { v: 2; gz: ArrayBuffer }
const canGzip = typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined';
export async function packState(s: GameState): Promise<PackedSave | GameState> {
  if (!canGzip) return s;
  const stream = new Blob([JSON.stringify(s)]).stream().pipeThrough(new CompressionStream('gzip'));
  return { v: 2, gz: await new Response(stream).arrayBuffer() };
}
export async function unpackState(raw: unknown): Promise<GameState | undefined> {
  if (!raw) return undefined;
  const r = raw as Partial<PackedSave>;
  if (r.v === 2 && r.gz) {
    const stream = new Blob([r.gz]).stream().pipeThrough(new DecompressionStream('gzip'));
    return JSON.parse(await new Response(stream).text()) as GameState;
  }
  return raw as GameState;
}
let saving: Promise<void> = Promise.resolve();
/** Speichern nacheinander ausführen, damit ein älterer Stand nie einen neueren überschreibt. */
export function saveGame(): Promise<void> {
  saving = saving.then(doSave, doSave);
  return saving;
}
async function doSave() {
  if (!state) return;
  const s = state;
  await set(`save:${s.saveId}`, await packState(s));
  const team = s.teams[s.userTeamId];
  const metas = (await listSaves()).filter(m => m.id !== s.saveId);
  metas.unshift({ id: s.saveId, name: s.saveName || `${teamName(team)}`, team: `${teamName(team)}`, season: s.season, date: new Date(new Date(s.startDate).getTime() + s.day * 864e5).toLocaleDateString('de-DE'), updated: Date.now(), colors: team.colors });
  await set('saves', metas);
  await set('lastSave', s.saveId);
}
export async function loadGame(id: string): Promise<boolean> {
  const s = await unpackState(await get(`save:${id}`));
  if (!s) return false;
  // 2K14: genaue Dateiwerte für die OVR aus der gemerkten .ROS nachtragen (Spielstände vor dem 16.12.)
  if (s.ext2k && Object.values(s.players).some(p => p.ext2k && p.ext2k.idx >= 0 && p.ext2k.h === undefined)) {
    try {
      const ros = await get<Uint8Array>(`bm-ros-src-${s.saveId}`);
      if (ros) refineFrom2k(Object.values(s.players), ros);
    } catch { /* ohne Original bleibt die Rechnung mit den ganzen Werten */ }
  }
  // 2K14: Herkunft, Draft, Auszeichnungen & NBA-Karrierehistorie aus lokaler Hash-Faktendatenbank nachpflegen
  if (s.ext2k) applyAllPlayerFacts(s.players);
  setState(s);
  await set('lastSave', id);
  return true;
}
export async function deleteSave(id: string) {
  await del(`save:${id}`);
  await set('saves', (await listSaves()).filter(m => m.id !== id));
}
export async function lastSaveId(): Promise<string | undefined> { return (await get('lastSave')) as string | undefined; }

export function exportSave() {
  if (!state) return;
  const blob = new Blob([JSON.stringify(state)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `basketball-manager-${state.season}-${state.teams[state.userTeamId].abbr}.json`;
  a.click();
}

// ---- Router ----
// Verlauf für den Zurück-Pfeil: vorherige Seite samt Scrollposition
const navStack: { hash: string; y: number }[] = [];
let curHash = typeof location !== 'undefined' ? location.hash : '';
let curY = 0;
let backNav: { y: number } | null = null;
if (typeof window !== 'undefined') addEventListener('scroll', () => { curY = window.scrollY; }, { passive: true });
export const canGoBack = () => navStack.length > 0;
export function goBack() {
  const e = navStack.pop();
  if (!e) return;
  backNav = { y: e.y };
  location.hash = e.hash || '#/';
}
function onHash() {
  const h = location.hash;
  if (h === curHash) return;
  if (/^#\/?(new|load)/.test(curHash)) navStack.length = 0;
  else if (!backNav) { navStack.push({ hash: curHash, y: curY }); if (navStack.length > 50) navStack.shift(); }
  curHash = h;
}
if (typeof window !== 'undefined') addEventListener('hashchange', onHash);

export function useRoute(): string[] {
  const [h, setH] = useState(location.hash);
  useEffect(() => {
    const f = () => {
      setH(location.hash);
      const b = backNav; backNav = null;
      if (b) { const y = b.y; requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo(0, y))); setTimeout(() => window.scrollTo(0, y), 120); }
      else window.scrollTo(0, 0);
    };
    addEventListener('hashchange', f);
    return () => removeEventListener('hashchange', f);
  }, []);
  return h.replace(/^#\/?/, '').split('/').filter(Boolean);
}
export const go = (path: string) => { location.hash = path.startsWith('#') ? path : `#${path}`; };

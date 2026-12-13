// Big Board: deine eigene Rangliste der Draft-Prospects. Bei eigenen Picks ohne festen Wunsch wird der höchste verfügbare Spieler vom Board gezogen,
// ist das Board leer, entscheidet die Einschätzung deines Scouts (nicht das wahre Potenzial).
import type { Player } from '../engine/types';
import type { GameState } from './state';
import { potRange } from './scouting';
import { draftProspects } from './manage';

export function boardIds(s: GameState): string[] {
  const b = s.bigBoard;
  if (!b || b.season !== s.season) return [];
  return b.ids.filter(id => { const p = s.players[id]; return p && p.draftYear === s.season && !p.teamId; });
}

function ensure(s: GameState) { if (!s.bigBoard || s.bigBoard.season !== s.season) s.bigBoard = { season: s.season, ids: [] }; return s.bigBoard; }

export function onBoard(s: GameState, id: string) { return boardIds(s).includes(id); }

export function toggleBoard(s: GameState, id: string) {
  const b = ensure(s);
  b.ids = b.ids.includes(id) ? b.ids.filter(x => x !== id) : [...b.ids, id];
}

export function moveBoard(s: GameState, id: string, dir: -1 | 1) {
  const b = ensure(s); b.ids = boardIds(s);
  const i = b.ids.indexOf(id), j = i + dir;
  if (i < 0 || j < 0 || j >= b.ids.length) return;
  [b.ids[i], b.ids[j]] = [b.ids[j], b.ids[i]];
}

/** Scout-Einschätzung: aktuelle Stärke plus geschätztes Potenzial (Mitte der Spanne). */
export function scoutValue(s: GameState, p: Player): number {
  const [lo, hi] = potRange(s, p);
  return p.ovr * 0.45 + ((lo + hi) / 2) * 0.55;
}

/** Wen zieht dein Team automatisch? Erst das Big Board, dann der Scout. */
export function autoPick(s: GameState): Player | undefined {
  const pool = draftProspects(s);
  const b = boardIds(s).map(id => s.players[id]).find(p => pool.includes(p));
  if (b) return b;
  return pool.slice().sort((a, b) => scoutValue(s, b) - scoutValue(s, a))[0];
}

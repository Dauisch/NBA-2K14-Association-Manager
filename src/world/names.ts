// Eindeutige Namen: keine zwei Spieler mit gleichem vollen Namen, keine doppelten Nachnamen im selben Kader.
import type { Player } from '../engine/types';
import type { Rng } from '../engine/rng';
import { NAMES } from '../data/names';
import type { GameState } from './state';

export interface NameIndex { full: Set<string>; byTeam: Map<string, Set<string>> }

export function nameIndex(s?: GameState): NameIndex {
  const idx: NameIndex = { full: new Set(), byTeam: new Map() };
  if (s) for (const p of Object.values(s.players)) addName(idx, p);
  return idx;
}

function addName(idx: NameIndex, p: Player) {
  idx.full.add(`${p.firstName}|${p.lastName}`);
  if (p.teamId) { let t = idx.byTeam.get(p.teamId); if (!t) idx.byTeam.set(p.teamId, (t = new Set())); t.add(p.lastName); }
}

/** Würfelt den Namen neu, bis er frei ist (höchstens 30 Versuche), und trägt ihn ins Verzeichnis ein. */
export function uniqueName(p: Player, idx: NameIndex, rng: Rng) {
  const pool = NAMES[p.nat] ?? NAMES.USA;
  for (let k = 0; k < 30 && !p.real; k++) {
    const team = p.teamId ? idx.byTeam.get(p.teamId) : undefined;
    if (!idx.full.has(`${p.firstName}|${p.lastName}`) && !team?.has(p.lastName)) break;
    if (team?.has(p.lastName) || k % 2 === 0) p.lastName = rng.pick(pool.last);
    else p.firstName = rng.pick(pool.first);
  }
  addName(idx, p);
}

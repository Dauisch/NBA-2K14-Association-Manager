// Highlight des Spieltags: beste Einzelleistung je Liga und Spieltag (für Karte/Animation und teilbares Bild).
import type { GameState, Game } from './state';
import type { GameResult } from '../engine/sim';
import { gameScore } from './season';

export interface Highlight {
  day: number; league: string; gameId: string; pid: string; name: string; teamId: string; oppId: string;
  score: [number, number]; home: boolean; gs: number;
  line: { pts: number; reb: number; ast: number; stl: number; blk: number; fgm: number; fga: number; tpm: number };
  title: string;
}

function titleFor(l: Highlight['line']): string {
  const dd = [l.pts, l.reb, l.ast, l.stl, l.blk].filter(x => x >= 10).length;
  if (dd >= 3) return 'Triple-Double!';
  if (l.pts >= 40) return `${l.pts}-Punkte-Gala`;
  if (l.tpm >= 7) return `${l.tpm} Dreier`;
  if (dd === 2) return 'Double-Double';
  if (l.blk >= 5) return 'Shot-Blocker';
  return 'Spieler des Spieltags';
}

/** Nach jedem Spiel: Kandidaten prüfen und das Highlight des Spieltags (pro Liga) aktualisieren */
export function noteHighlight(s: GameState, g: Game, res: GameResult) {
  if (g.cup) return;
  let best: Highlight | null = null;
  for (const side of [0, 1] as const) for (const b of res.box[side]) {
    const gs = gameScore(b) + (res.score[side] > res.score[1 - side] ? 2 : 0);
    if (best && gs <= best.gs) continue;
    const line = { pts: b.pts, reb: b.orb + b.drb, ast: b.ast, stl: b.stl, blk: b.blk, fgm: b.fgm, fga: b.fga, tpm: b.tpm };
    best = { day: s.day, league: g.league, gameId: g.id, pid: b.id, name: b.name, teamId: side === 0 ? g.home : g.away, oppId: side === 0 ? g.away : g.home, score: [res.score[side], res.score[1 - side]], home: side === 0, gs, line, title: titleFor(line) };
  }
  if (!best) return;
  const list = (s.highlights ??= []);
  const i = list.findIndex(h => h.day === s.day && h.league === g.league);
  if (i >= 0) { if (list[i].gs < best.gs) list[i] = best; }
  else { list.unshift(best); if (list.length > 40) list.length = 40; }
}

export function latestHighlight(s: GameState, league: string): Highlight | undefined {
  return (s.highlights ?? []).find(h => h.league === league && s.players[h.pid]);
}

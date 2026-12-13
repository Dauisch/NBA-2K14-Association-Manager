// Szenarien: vorgefertigte Startsituationen mit einem Ziel und einer Frist (Ideen-Parkplatz „Legenden-Szenarien“).
import type { LeagueId } from '../engine/types';
import type { GameState } from './state';
import { addMessage } from './season';
import { rankInLeague } from './create';
import { payroll, luxuryTax } from './manage';
import type { Strictness } from './board';

export type ScenarioId = 'rebuild' | 'defend' | 'caphell' | 'bbldream';
export interface ScenarioDef { id: ScenarioId; ico: string; title: string; league: LeagueId; desc: string; goal: string; seasons: number; strict: Strictness }
export const SCENARIOS: ScenarioDef[] = [
  { id: 'rebuild', ico: '🧱', title: 'Der lange Weg zurück', league: 'NBA', desc: 'Du übernimmst das schwächste NBA-Team. Die Fans sind geduldig, der Vorstand auch, aber nicht ewig.', goal: 'Innerhalb von 3 Saisons in die Playoffs (Play-In zählt nicht).', seasons: 3, strict: 'easy' },
  { id: 'defend', ico: '🏆', title: 'Titel oder nichts', league: 'NBA', desc: 'Du übernimmst das stärkste Team der Liga. Alles andere als der Titel ist eine Enttäuschung, der Vorstand ist streng.', goal: 'Meisterschaft in der ersten Saison.', seasons: 1, strict: 'strict' },
  { id: 'caphell', ico: '💸', title: 'Gehaltshölle', league: 'NBA', desc: 'Das Team mit der höchsten Payroll: teure Verträge, wenig Spielraum. Der Besitzer will keine Luxussteuer mehr zahlen.', goal: 'Innerhalb von 2 Saisons: Playoffs erreichen und am Saisonende unter der Tax-Linie liegen.', seasons: 2, strict: 'normal' },
  { id: 'bbldream', ico: '🇩🇪', title: 'Vom Keller zur Schale', league: 'BBL', desc: 'Ein BBL-Team aus dem unteren Drittel. Kleines Budget, große Träume.', goal: 'Innerhalb von 5 Saisons Deutscher Meister.', seasons: 5, strict: 'easy' },
];

/** Welches Team passt zum Szenario? (Aus der erzeugten Welt, damit es immer stimmt.) */
export function scenarioTeam(s: GameState, id: ScenarioId): string {
  const def = SCENARIOS.find(x => x.id === id)!;
  const teams = Object.values(s.teams).filter(t => t.leagueId === def.league);
  const ranked = teams.map(t => ({ id: t.id, r: rankInLeague(s, t.id) })).sort((a, b) => a.r - b.r);
  if (id === 'defend') return ranked[0].id;
  if (id === 'rebuild') return ranked[ranked.length - 1].id;
  if (id === 'caphell') return teams.map(t => ({ id: t.id, p: payroll(s, t.id) })).sort((a, b) => b.p - a.p)[0].id;
  return ranked[Math.floor(ranked.length * 0.8)].id; // unteres Drittel
}

export function startScenario(s: GameState, id: ScenarioId) {
  const def = SCENARIOS.find(x => x.id === id)!;
  s.scenario = { id, start: s.season, until: s.season + def.seasons - 1, status: 'open' };
  addMessage(s, { from: 'Szenario', subject: `${def.ico} ${def.title}`, body: `${def.desc}\n\nDein Ziel: ${def.goal}\n\nDen Stand siehst du jederzeit auf der Übersicht.`, kind: 'board' });
}

function reached(s: GameState, id: ScenarioId): boolean {
  const h = s.history[s.history.length - 1]; if (!h || h.season !== s.season) return false;
  const playoffs = h.result === 'Meister' || h.result.startsWith('Aus in');
  if (id === 'rebuild') return playoffs;
  if (id === 'defend' || id === 'bbldream') return h.result === 'Meister';
  return playoffs && luxuryTax(s, s.userTeamId) === 0;
}

/** Zum Saisonende (nach dem Eintrag in die Historie) prüfen. */
export function scenarioTick(s: GameState) {
  const sc = s.scenario; if (!sc || sc.status !== 'open') return;
  const def = SCENARIOS.find(x => x.id === sc.id)!;
  if (reached(s, sc.id)) {
    sc.status = 'won'; sc.done = s.season;
    addMessage(s, { from: 'Szenario', subject: `${def.ico} Geschafft: ${def.title}`, body: `Ziel erreicht in Saison ${s.season - sc.start + 1} von ${def.seasons}: ${def.goal}\n\nDu kannst einfach weiterspielen.`, kind: 'board' });
  } else if (s.season >= sc.until) {
    sc.status = 'lost'; sc.done = s.season;
    addMessage(s, { from: 'Szenario', subject: `${def.ico} Nicht geschafft: ${def.title}`, body: `Die Frist ist abgelaufen. Ziel war: ${def.goal}\n\nDein Job hängt davon nicht ab, du kannst weiterspielen.`, kind: 'board' });
  }
}

export function scenarioStatus(s: GameState): { def: ScenarioDef; left: number; status: 'open' | 'won' | 'lost'; note: string } | null {
  const sc = s.scenario; if (!sc) return null;
  const def = SCENARIOS.find(x => x.id === sc.id); if (!def) return null;
  let note = '';
  if (sc.id === 'caphell' && s.teams[s.userTeamId].leagueId === 'NBA') { const tax = luxuryTax(s, s.userTeamId); note = tax ? 'Aktuell über der Tax-Linie.' : 'Aktuell unter der Tax-Linie.'; }
  return { def, left: Math.max(0, sc.until - s.season + 1), status: sc.status, note };
}

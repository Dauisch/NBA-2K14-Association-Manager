import { teamName } from './state';
// GM-Karriere: dein Ruf als GM, offene GM-Stellen nach der Saison (alle Ligen) und aktive Bewerbungen.
import type { GameState } from './state';
import { addMessage, standings } from './season';
import { Rng, clamp } from '../engine/rng';

export interface Vacancy { teamId: string; need: number; applied?: 'ok' | 'no' }

const LW: Record<string, number> = { NBA: 1.25, EL: 1.1, BBL: 0.9 };
const NEED: Record<string, number> = { NBA: 58, EL: 48, BBL: 32 };

/** Ruf 0–100: Erfolge der letzten 5 Jahre (gewichtet), Erfahrung und aktuelles Vorstandsvertrauen. */
export function gmReputation(s: GameState): number {
  const w = [1, 0.8, 0.6, 0.45, 0.3];
  let sc = 0;
  s.history.slice(-5).reverse().forEach((h, i) => {
    const gp = h.wins + h.losses;
    let v = gp ? (h.wins / gp - 0.5) * 30 : 0;
    if (h.result === 'Meister') v += 14; else if (h.result.startsWith('Aus in')) v += 4;
    sc += v * (LW[h.league] ?? 0.85) * w[i];
  });
  return Math.round(clamp(28 + sc + Math.min(10, s.history.length) * 1.2 + (s.board.confidence - 50) / 5, 0, 100));
}

export const repLabel = (r: number) => r >= 80 ? 'Star-GM' : r >= 65 ? 'Sehr gefragt' : r >= 50 ? 'Angesehen' : r >= 35 ? 'Solide' : 'Unbekannt';

export function vacancyNeed(s: GameState, teamId: string) {
  const t = s.teams[teamId];
  return Math.round(clamp((NEED[t.leagueId] ?? 26) + (t.prestige - 55) / 3, 10, 92));
}

export const applyChance = (s: GameState, v: Vacancy) => clamp(0.5 + (gmReputation(s) - v.need) / 30, 0.05, 0.95);

/** Nach der Saison: schwache KI-Klubs in allen Ligen trennen sich von ihrem GM. */
export function openVacancies(s: GameState, rng: Rng) {
  const out: Vacancy[] = [];
  for (const lg of Object.keys(s.leagues)) {
    const rows = standings(s, lg as never);
    if (rows.length < 6) continue;
    const bottom = rows.slice(Math.floor(rows.length * 0.6)).filter(r => r.team.id !== s.userTeamId && !r.team.human);
    for (const r of bottom) if (rng.chance(0.18)) out.push({ teamId: r.team.id, need: vacancyNeed(s, r.team.id) });
  }
  s.vacancies = rng.shuffle(out).slice(0, 8).sort((a, b) => b.need - a.need);
}

export function vacancies(s: GameState): Vacancy[] {
  return s.phase === 'offseason' ? (s.vacancies ?? []).filter(v => v.teamId !== s.userTeamId && s.teams[v.teamId]) : [];
}

/** Bewerbung: Erfolg nach Ruf gegen Anspruch des Klubs. Der eigene Vorstand kann davon erfahren. */
export function applyForJob(s: GameState, teamId: string): { ok: boolean; text: string } {
  const v = vacancies(s).find(x => x.teamId === teamId);
  if (!v) return { ok: false, text: 'Die Stelle ist nicht mehr frei.' };
  if (v.applied) return { ok: false, text: 'Du hast dich dort schon beworben.' };
  const t = s.teams[teamId];
  const rng = new Rng(s.season * 7907 + [...teamId].reduce((a, c) => a + c.charCodeAt(0) * 31, 0) + gmReputation(s));
  const ok = rng.chance(applyChance(s, v));
  v.applied = ok ? 'ok' : 'no';
  if (ok) {
    s.jobOffers = [...(s.jobOffers ?? []).filter(o => o.teamId !== teamId), { teamId, reason: 'Deine Bewerbung hat überzeugt.' }];
    addMessage(s, { from: `${teamName(t)}`, subject: 'Einladung angenommen: Jobangebot', kind: 'board', body: `${teamName(t)} möchte dich als GM. Du kannst in der Offseason zusagen.`, action: { label: 'Angebot ansehen', route: '#/offseason' } });
  } else addMessage(s, { from: `${teamName(t)}`, subject: 'Absage auf deine Bewerbung', kind: 'board', body: `${teamName(t)} hat sich für einen anderen Kandidaten entschieden.` });
  if (!s.fired && rng.chance(0.35)) {
    s.board.confidence = clamp(s.board.confidence - 4, 0, 100);
    addMessage(s, { from: 'Vorstand', subject: 'Wir haben von deiner Bewerbung gehört', kind: 'board', body: `Dass du dich bei ${teamName(t)} beworben hast, kam bei uns nicht gut an (Vertrauen −4 %).` });
  }
  return { ok, text: ok ? `${t.name} will dich: Angebot liegt vor.` : `${t.name} hat abgesagt.` };
}

/** Karrierestationen (für die Vorstandsseite). */
export function careerLog(s: GameState) {
  return s.career?.length ? s.career : [{ teamId: s.userTeamId, from: s.history[0]?.season ?? s.season }];
}

export function recordMove(s: GameState, to: string) {
  const log = s.career = careerLog(s).map(c => ({ ...c }));
  log[log.length - 1].to = s.season;
  log.push({ teamId: to, from: s.phase === 'offseason' ? s.season + 1 : s.season });
  if (s.vacancies) s.vacancies = s.vacancies.filter(v => v.teamId !== to);
}

// Probetraining vor dem NBA-Draft: Prospects einladen, danach kennt man Potenzial, Charakter und Gesundheit genau.
import type { Player } from '../engine/types';
import type { GameState } from './state';
import { dayOfDate } from './state';
import { staffRating } from './scouting';
import { addMessage } from './season';

export interface WorkoutNote { pid: string; day: number; character: string; medical: string; athletic: string; flags: string[] }

export function workoutSlots(s: GameState) { return 3 + (staffRating(s, 'scout') >= 70 ? 1 : 0) + (staffRating(s, 'dev') >= 70 ? 1 : 0); }
const mine = (s: GameState) => (s.workouts ?? []).filter(w => w.season === s.season);
export const workoutUsed = (s: GameState) => mine(s).length;
export const workoutOf = (s: GameState, pid: string) => mine(s).find(w => w.pid === pid);

/** Probetrainings gibt es nur für NBA-Teams, ab April und in der Offseason vor dem Draft. */
export function workoutOpen(s: GameState): string {
  if (s.teams[s.userTeamId].leagueId !== 'NBA') return 'Nur NBA-Teams laden Draft-Prospects ein';
  if (s.phase === 'offseason') return (s.offseasonStep ?? 'draft') === 'draft' ? '' : 'Der Draft ist schon vorbei';
  if (s.day < dayOfDate(s, s.season, 4, 1)) return 'Probetrainings beginnen im April';
  return '';
}

const word = (v: number, hi: string, mid: string, lo: string) => v >= 68 ? hi : v >= 45 ? mid : lo;

export function inviteWorkout(s: GameState, p: Player): { ok: boolean; text: string } {
  const why = workoutOpen(s); if (why) return { ok: false, text: why };
  if (!p.draftYear) return { ok: false, text: 'Kein Draft-Prospect' };
  if (workoutOf(s, p.id)) return { ok: false, text: `${p.lastName} war schon im Probetraining` };
  if (workoutUsed(s) >= workoutSlots(s)) return { ok: false, text: `Alle ${workoutSlots(s)} Probetrainings sind vergeben` };
  // Top-Prospects mit großem Ego sagen manchmal ab (Agent will einen bestimmten Klub)
  if (p.hidden.ego >= 80 && p.hidden.potential >= 80 && (p.id.charCodeAt(p.id.length - 1) % 3 === 0)) return { ok: false, text: `${p.lastName}s Agent sagt ab: Er trainiert nur bei Teams mit Top-Pick vor.` };
  const h = p.hidden, r = p.ratings;
  const character = `${word(h.professionalism, 'Hochprofessionell', 'Normale Einstellung', 'Nimmt es locker')}, ${word(r.workEthic, 'arbeitet hart', 'arbeitet ordentlich', 'muss angetrieben werden')}, ${word(h.coachability, 'sehr lernwillig', 'nimmt Kritik an', 'schwer zu coachen')}.`;
  const medical = h.injuryProne >= 65 ? 'Auffälliger Befund: erhöhtes Verletzungsrisiko.' : h.injuryProne >= 40 ? 'Unauffällig.' : 'Topfit, robuster Körper.';
  const ath = (r.speed + r.agility + r.vertical + r.strength) / 4;
  const athletic = word(ath, 'Überragende Athletik in den Tests', 'Solide Testwerte', 'Schwache Athletik-Tests');
  const flags: string[] = [];
  if (h.devType === 'late') flags.push('Der Entwicklungstrainer sieht einen Spätzünder');
  if (h.devType === 'early') flags.push('Wirkt schon recht fertig');
  if (h.ego >= 75) flags.push('Großes Ego');
  if (h.determination >= 75) flags.push('Enormer Siegeswille');
  (s.workouts ??= []).push({ season: s.season, pid: p.id, day: s.day, character, medical, athletic, flags });
  s.scouting.reports[p.id] = { day: s.day + 400, accuracy: 95, pot: [p.hidden.potential, p.hidden.potential] };
  addMessage(s, { from: 'Scouting', subject: `Probetraining: ${p.firstName} ${p.lastName}`, kind: 'scout', playerId: p.id,
    body: `Charakter: ${character}\nMedizin: ${medical}\nAthletik: ${athletic}${flags.length ? `\n\n${flags.join('. ')}.` : ''}\n\nPotenzial und Werte kennen wir jetzt genau.` });
  return { ok: true, text: `Probetraining mit ${p.lastName} absolviert.` };
}

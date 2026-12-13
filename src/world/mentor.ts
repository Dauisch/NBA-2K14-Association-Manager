// Mentoring: erfahrene Spieler kümmern sich um junge. Arbeitsmoral, Einstellung und Spielverständnis färben ab, gute wie schlechte.
import type { Player } from '../engine/types';
import { clamp } from '../engine/rng';
import type { GameState } from './state';
import { addMessage } from './season';

export interface MentorPair { mentor: string; mentee: string; since: number; weeks: number; we: number; pro: number; iq: number }
export const MAX_PAIRS = 3;

const age = (s: GameState, p: Player) => s.season - p.born;

/** Eignung als Mentor: −0,5 (schlechtes Vorbild) bis 1,2 (ideal). */
export function mentorQuality(m: Player): number {
  return clamp((m.ratings.leadership * 0.4 + m.ratings.workEthic * 0.3 + m.hidden.professionalism * 0.3 - 50) / 35, -0.5, 1.2);
}
export const qualityWord = (q: number) => q >= 0.9 ? 'Ideales Vorbild' : q >= 0.5 ? 'Guter Mentor' : q >= 0.15 ? 'Brauchbar' : q >= 0 ? 'Wenig Wirkung' : 'Schlechtes Vorbild';

export function canMentor(s: GameState, m: Player): string {
  if (m.teamId !== s.userTeamId || m.youth) return 'Nicht im Profikader';
  if (age(s, m) < 27) return 'Mentoren sollten mindestens 27 sein';
  if ((s.mentors ?? []).some(x => x.mentor === m.id)) return 'Betreut schon einen Spieler';
  return '';
}
export function canBeMentee(s: GameState, p: Player): string {
  if (p.teamId !== s.userTeamId) return 'Nicht im Kader';
  if (age(s, p) > 23) return 'Nur Spieler bis 23';
  if ((s.mentors ?? []).some(x => x.mentee === p.id)) return 'Hat schon einen Mentor';
  return '';
}

export function assignMentor(s: GameState, mentorId: string, menteeId: string): { ok: boolean; text: string } {
  const m = s.players[mentorId], y = s.players[menteeId];
  if (!m || !y || m.id === y.id) return { ok: false, text: 'Ungültige Auswahl' };
  const why = canMentor(s, m) || canBeMentee(s, y);
  if (why) return { ok: false, text: why };
  if ((s.mentors ?? []).length >= MAX_PAIRS) return { ok: false, text: `Höchstens ${MAX_PAIRS} Mentoren gleichzeitig` };
  if (m.hidden.ego >= 80 && m.morale < 60) return { ok: false, text: `${m.lastName} hat gerade keine Lust, sich um andere zu kümmern (Ego, schlechte Laune).` };
  (s.mentors ??= []).push({ mentor: m.id, mentee: y.id, since: s.day, weeks: 0, we: 0, pro: 0, iq: 0 });
  return { ok: true, text: `${m.lastName} kümmert sich ab jetzt um ${y.lastName}.` };
}

export function endMentor(s: GameState, menteeId: string) {
  s.mentors = (s.mentors ?? []).filter(x => x.mentee !== menteeId);
}

/** Wöchentlich: Werte des Mentors färben auf den Schützling ab (begrenzt durch den Wert des Mentors). */
export function weeklyMentoring(s: GameState) {
  if (!s.mentors?.length) return;
  s.mentors = s.mentors.filter(x => s.players[x.mentor]?.teamId === s.userTeamId && s.players[x.mentee]?.teamId === s.userTeamId);
  for (const x of s.mentors) {
    const m = s.players[x.mentor], y = s.players[x.mentee];
    const q = mentorQuality(m);
    const c = clamp(y.hidden.coachability / 65, 0.4, 1.4) * (x.weeks < 3 ? 0.5 : 1); // erst kennenlernen
    const toward = (cur: number, target: number, step: number) => step > 0 ? Math.min(Math.max(cur, target), cur + step) : cur + step;
    const dWe = q >= 0 ? toward(y.ratings.workEthic, m.ratings.workEthic, 0.12 * q * c) - y.ratings.workEthic : -0.08 * c;
    const dPro = q >= 0 ? toward(y.hidden.professionalism, m.hidden.professionalism, 0.18 * q * c) - y.hidden.professionalism : -0.12 * c;
    const dIq = q > 0 ? toward(y.ratings.iq, m.ratings.iq, 0.06 * q * c) - y.ratings.iq : 0;
    y.ratings.workEthic = Math.round(clamp(y.ratings.workEthic + dWe, 15, 99) * 1000) / 1000;
    y.hidden.professionalism = Math.round(clamp(y.hidden.professionalism + dPro, 1, 99) * 1000) / 1000;
    y.ratings.iq = Math.round(clamp(y.ratings.iq + dIq, 15, 99) * 1000) / 1000;
    x.we += dWe; x.pro += dPro; x.iq += dIq; x.weeks++;
    if (q > 0.3) y.morale = Math.min(100, y.morale + 0.4);
    if (x.weeks === 12) addMessage(s, { from: 'Co-Trainer', subject: `Mentoring: ${m.lastName} und ${y.lastName}`, kind: 'info', playerId: y.id,
      body: q >= 0.15 ? `Nach drei Monaten sieht man die Wirkung: ${y.firstName} ${y.lastName} arbeitet ${x.we >= 0.8 ? 'deutlich' : 'etwas'} fleißiger und tritt professioneller auf. Das hilft seiner Entwicklung.` : `${m.firstName} ${m.lastName} ist kein gutes Vorbild: ${y.lastName} übernimmt eher seine Nachlässigkeit. Überleg dir einen anderen Mentor.` });
  }
}

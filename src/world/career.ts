import { teamName } from './state';
import { openVacancies, recordMove } from './gmrep';
import type { GameState } from './state';
import { addMessage } from './season';
import { teamStrength, expectationFor, rankInLeague } from './create';
import { strictness, setBoardGoals } from './board';
import { Rng } from '../engine/rng';

export interface JobOffer { teamId: string; reason: string }

/** Nach der Saison: Entlassung bei sehr wenig Vertrauen, Jobangebote nach starken Jahren. */
export function jobMarket(s: GameState, rng: Rng) {
  const me = s.teams[s.userTeamId];
  const others = Object.values(s.teams).filter(t => t.id !== me.id);
  const str = (id: string) => teamStrength(s, id);
  s.jobOffers = [];
  s.fired = false;
  openVacancies(s, rng);
  if (s.board.relegated === s.season) {
    // Abstieg des eigenen Teams: der GM wird entlassen (Luis 10.12.)
    const from = s.board.relegatedFrom ?? 'Dein Klub';
    secondChance(s, rng);
    addMessage(s, { from: 'Vorstand', subject: 'Abstieg: Du bist entlassen', kind: 'board', body: `${from} steigt als Tabellenletzter ab. Der Vorstand trennt sich von dir.\n\n${s.jobOffers!.length} Klubs haben Interesse. Wähle in der Offseason deinen neuen Arbeitgeber.`, action: { label: 'Angebote ansehen', route: '#/offseason' } });
    return;
  }
  if (s.board.confidence < strictness(s).fireEnd) {
    secondChance(s, rng);
    addMessage(s, { from: 'Vorstand', subject: 'Du bist entlassen', kind: 'board', body: `Das Vertrauen ist aufgebraucht (${s.board.confidence}%). Der Vorstand trennt sich von dir.\n\n${s.jobOffers.length} Klubs haben Interesse. Wähle in der Offseason deinen neuen Arbeitgeber.`, action: { label: 'Angebote ansehen', route: '#/offseason' } });
    return;
  }
  const last = s.history[s.history.length - 1];
  const great = s.board.confidence >= 80 || last?.result === 'Meister';
  if (!great || !rng.chance(0.75)) return;
  // Größere Klubs mit schwacher Saison suchen einen neuen GM
  const cands = others.filter(t => level(t) > level(me) + 5).sort((a, b) => str(a.id) - str(b.id)).slice(0, 6);
  s.jobOffers = rng.shuffle(cands).slice(0, rng.int(1, 2)).map(t => ({ teamId: t.id, reason: `${teamName(t)} will nach einer enttäuschenden Saison neu angreifen.` }));
  if (s.jobOffers.length) addMessage(s, { from: 'Berater', subject: `Jobangebot${s.jobOffers.length > 1 ? 'e' : ''} für dich`, kind: 'board', body: `Deine Arbeit hat sich herumgesprochen. Interesse: ${s.jobOffers.map(o => `${teamName(s.teams[o.teamId])}`).join(', ')}.\n\nDu kannst in der Offseason wechseln oder bleiben.`, action: { label: 'Angebote ansehen', route: '#/offseason' } });
}

const LGW: Record<string, number> = { NBA: 3, EL: 2, BBL: 1 };
const level = (t: GameState['teams'][string]) => (LGW[t.leagueId] ?? 1) * 100 + t.prestige;

/** Entlassen: kleinere Klubs geben eine zweite Chance */
function secondChance(s: GameState, rng: Rng, mid = false) {
  const me = s.teams[s.userTeamId];
  const others = Object.values(s.teams).filter(t => t.id !== me.id);
  s.fired = true;
  const cands = rng.shuffle(others.filter(t => level(t) <= level(me) + 5)).sort((a, b) => level(a) - level(b)).slice(0, 8);
  s.jobOffers = rng.shuffle(cands).slice(0, 3).map(t => ({ teamId: t.id, reason: mid ? `${teamName(t)} trennt sich ebenfalls vom GM und sucht sofort Ersatz.` : 'Wir suchen einen GM für den Neuaufbau.' }));
  if (!s.jobOffers.length) s.jobOffers = [{ teamId: others[0].id, reason: 'Neuanfang' }];
}

/** Entlassung während der Saison: sofort, mit Angeboten anderer Klubs, die mitten in der Saison einen GM suchen */
export function fireMidSeason(s: GameState, why: string) {
  secondChance(s, new Rng(s.day * 7919 + s.season), true);
  s.board.firedMid = s.season;
  addMessage(s, { from: 'Vorstand', subject: 'Du bist entlassen', kind: 'board', body: `${why} Der Vorstand trennt sich mit sofortiger Wirkung von dir (Vertrauen ${s.board.confidence} %).\n\n${s.jobOffers!.length} Klub${s.jobOffers!.length > 1 ? 's suchen' : ' sucht'} mitten in der Saison einen neuen GM. Wähle deinen neuen Arbeitgeber, dann geht die Saison weiter.`, action: { label: 'Angebote ansehen', route: '#/board' } });
}

export function acceptJob(s: GameState, teamId: string) {
  const from = s.teams[s.userTeamId], to = s.teams[teamId];
  if (!to || !s.jobOffers?.some(o => o.teamId === teamId)) return;
  recordMove(s, teamId);
  from.human = false; to.human = true;
  s.userTeamId = teamId;
  s.offers = [];
  s.training = {};
  const strict = s.board.strict;
  s.board = { expectation: s.board.expectation, confidence: 55, strict };
  if (s.phase !== 'offseason') {
    // Wechsel während der Saison: neues Saisonziel nach Kaderstärke, Ziele neu setzen
    const n = Object.values(s.teams).filter(t => t.leagueId === to.leagueId).length;
    s.board.expectation = expectationFor(rankInLeague(s, to.id), n);
    setBoardGoals(s);
  }
  s.jobOffers = []; s.fired = false;
  addMessage(s, { from: `${teamName(to)}`, subject: `Willkommen bei ${teamName(to)}!`, kind: 'board', body: `Du bist neuer GM von ${teamName(to)} (${s.leagues[to.leagueId].name}). Das Saisonziel legt der Vorstand zum Saisonstart fest. Schau dir zuerst den Kader und die Verträge an.`, action: { label: 'Zum Kader', route: '#/roster' } });
}

export function declineJobs(s: GameState) { if (!s.fired) s.jobOffers = []; }

import { dec } from './format';
// Nationalmannschaften: die besten Spieler je Nation und ein Sommer-Turnier (WM, Olympia, EuroBasket).
import type { Player, Team, Coach } from '../engine/types';
import { Rng, clamp } from '../engine/rng';
import { RULES } from '../engine/rules';
import { simulateGame, STYLE_FIBA, type BoxLine } from '../engine/sim';
import { defaultTactics } from '../data/roster';
import { rankSystems } from '../engine/playbook';
import { sk } from './tactics';
import type { GameState } from './state';
import { addMessage, addNews, headCoach } from './season';

export const NAT_NAME: Record<string, string> = {
  USA: 'USA', CAN: 'Kanada', GER: 'Deutschland', ESP: 'Spanien', FRA: 'Frankreich', SRB: 'Serbien', GRE: 'Griechenland', TUR: 'Türkei', LTU: 'Litauen', ITA: 'Italien',
  SLO: 'Slowenien', CRO: 'Kroatien', ISR: 'Israel', AUS: 'Australien', NGA: 'Nigeria', CMR: 'Kamerun', BRA: 'Brasilien', LAT: 'Lettland', MNE: 'Montenegro', ARG: 'Argentinien',
  DOM: 'Dominikanische Republik', POL: 'Polen', CZE: 'Tschechien', FIN: 'Finnland', BEL: 'Belgien',
};
export const EUROPE = new Set(['GER', 'ESP', 'FRA', 'SRB', 'GRE', 'TUR', 'LTU', 'ITA', 'SLO', 'CRO', 'ISR', 'LAT', 'MNE', 'POL', 'CZE', 'FIN', 'BEL']);

export interface IntlResult { year: number; name: string; winner: string; runnerUp: string; score: [number, number]; mvp?: { id: string; name: string; nat: string; line: string }; field: string[];
  mine?: { nat: string; stage: string; games: { opp: string; us: number; them: number }[]; squad: string[] } }

/** Kandidaten fürs eigene Nationalteam (für die Nominierung): alle einsatzfähigen Spieler der Nation, beste zuerst */
export function nationalPool(s: GameState, nat: string, n = 24): Player[] { return nationalRoster(s, nat, undefined, n); }

export const STAGE = (left: number) => left === 1 ? 'Turniersieg' : left === 2 ? 'Finale' : left === 4 ? 'Halbfinale' : left === 8 ? 'Viertelfinale' : 'Achtelfinale';

/** Die 12 besten aktiven Profis einer Nation (Jugendspieler und Draft-Talente ausgenommen). */
export function nationalRoster(s: GameState, nat: string, skip?: (p: Player) => boolean, max = 12): Player[] {
  return Object.values(s.players).filter(p => p.nat === nat && !p.retired && !p.youth && !p.draftYear && s.season - p.born <= 37 && !(p.injury && p.injury.daysOut > 30) && !(skip && skip(p)))
    .sort((a, b) => b.ovr - a.ovr).slice(0, max);
}
export function nationStrength(ps: Player[]) { const top = ps.slice(0, 8); return top.length ? top.reduce((a, p) => a + p.ovr, 0) / top.length : 0; }

/** Welches Turnier findet im Sommer des Jahres statt? */
export function tournamentFor(year: number): { name: string; size: number; europe: boolean } | null {
  const m = ((year % 4) + 4) % 4;
  if (m === 3) return { name: `FIBA-Weltmeisterschaft ${year}`, size: 16, europe: false };
  if (m === 0) return { name: `Olympisches Turnier ${year}`, size: 8, europe: false };
  if (m === 1) return { name: `EuroBasket ${year}`, size: 16, europe: true };
  return null;
}

export const STAGES = ['Achtelfinale', 'Viertelfinale', 'Halbfinale', 'Finale', 'Turniersieg'];
/** Verbandsziel nach Setzplatz: Favorit = Titel, Nr. 2 = Finale, 3–4 = Halbfinale, 5–8 = Viertelfinale */
export const goalForSeed = (i: number, size: number) => i === 0 ? 'Turniersieg' : i === 1 ? 'Finale' : i <= 3 ? 'Halbfinale' : i <= 7 || size === 8 ? 'Viertelfinale' : 'Achtelfinale';
/** Jahresgehalt als Nationaltrainer nach Kaderstärke der Nation */
export function natSalary(s: GameState, nat: string) { const st = nationStrength(nationalRoster(s, nat)); return Math.round(clamp(80_000 + (st - 55) * 14_000, 80_000, 550_000) / 10_000) * 10_000; }
/** Vorschau: Setzplatz und Ziel deines Teams im nächsten Turnier (ohne Absagen) */
export function natPreview(s: GameState, year: number): { seed: number; size: number; goal: string } | null {
  const tour = tournamentFor(year); const nat = s.natCoach?.nat; if (!tour || !nat || (tour.europe && !EUROPE.has(nat))) return null;
  const ranked = Object.keys(NAT_NAME).filter(n => !tour.europe || EUROPE.has(n)).map(n => ({ n, st: nationStrength(nationalRoster(s, n)) })).sort((a, b) => b.st - a.st);
  const seed = Math.min(ranked.findIndex(x => x.n === nat), tour.size - 1); return { seed: seed + 1, size: tour.size, goal: goalForSeed(seed, tour.size) };
}
function natCoachObj(s: GameState, nat: string, strength: number): Coach {
  if (nat === s.natCoach?.nat) { const hc = headCoach(s, s.userTeamId); const r = hc?.rating ?? 50;
    return { ...(hc ?? { id: 'nc-me', nat, age: 45, tactical: 50, adjust: 50, manMgmt: 50, development: 50, style: 'balanced', salary: 0, expires: 0, teamId: null, role: 'head' }), id: 'nc-me', name: s.gmName, rating: r } as Coach; }
  const r = clamp(Math.round(40 + (strength - 60) * 0.9), 35, 75);
  return { id: `nc-${nat}`, name: `Coach ${nat}`, nat, age: 50, rating: r, tactical: r, adjust: r, manMgmt: r, development: r, style: 'balanced', salary: 0, expires: 0, teamId: null, role: 'head' };
}
function natTeam(nat: string, tactics?: Team['tactics']): Team {
  return { id: `nat-${nat}`, leagueId: 'EL', city: NAT_NAME[nat] ?? nat, name: '', abbr: nat, colors: ['#334', '#fff'], arena: '', market: 3, prestige: 50, tactics: tactics ? { ...tactics, starters: null, minutes: {}, stop: undefined } : defaultTactics(), finances: { budget: 0, cash: 0, revenue: 0, expenses: 0, ticketPrice: 0 }, fanMood: 60 } as Team;
}

/** Sommer-Turnier im K.-o.-Modus (gesetzt nach Stärke), FIBA-Regeln, neutraler Ort. */
export function playSummerTournament(s: GameState, rng: Rng, year = s.season): IntlResult | null {
  const tour = tournamentFor(year);
  if (!s.leagues.EL) return null; // reine NBA-Welt (2K14-Karriere): keine FIBA-Sommerturniere
  if (!tour || (s.intl ?? []).some(x => x.year === year)) return null;
  // Absagen: Stars aus der NBA verzichten oft auf WM und EuroBasket (bei Olympia seltener), dazu kleinere Blessuren
  const absent: Player[] = [];
  const skip = (p: Player) => { const nba = p.teamId ? s.teams[p.teamId]?.leagueId === 'NBA' : false; const star = p.ovr >= 82; return rng.chance(tour.size === 8 ? (star && nba ? 0.25 : 0.05) : (star && nba ? 0.65 : nba ? 0.3 : 0.08)); };
  const nations = Object.keys(NAT_NAME).filter(n => !tour.europe || EUROPE.has(n))
    .map(n => ({ n, ps: n === s.natCoach?.nat ? coachSquad(s, n, skip, absent) : nationalRoster(s, n, skip) })).filter(x => x.ps.length >= 7)
    .sort((a, b) => nationStrength(b.ps) - nationStrength(a.ps));
  let size = tour.size; while (size > nations.length) size /= 2;
  if (size < 4) return null;
  const field = nations.slice(0, size);
  // Dein Nationalteam ist als Gastgeber/Wildcard immer dabei, wenn es antreten darf
  const myNat = s.natCoach?.nat; const myEntry = myNat ? nations.find(x => x.n === myNat) : undefined;
  if (myEntry && !field.includes(myEntry)) field[size - 1] = myEntry;
  const myGames: { opp: string; us: number; them: number }[] = []; let myStage = '';
  const lg = s.leagues.EL;
  const box: Record<string, { gp: number; pts: number; reb: number; ast: number; name: string; nat: string; eff: number }> = {};
  const aiTac = (x: typeof field[0]) => { const best = rankSystems(x.ps, lg.ctx, sk)[0].id; return { ...defaultTactics(), offense: best }; };
  const tacOf = (x: typeof field[0]) => { if (x.n !== myNat) return aiTac(x); const t = { ...(s.natCoach!.tactics ?? defaultTactics()) }; if (!t.offense || t.offense === 'auto') t.offense = aiTac(x).offense; return t; };
  const sideOf = (x: typeof field[0]) => { const tac = tacOf(x); return { team: { ...natTeam(x.n, tac), sysFam: { [tac.offense ?? 'balanced']: 85 } }, players: x.ps, coach: natCoachObj(s, x.n, nationStrength(x.ps)), chem: 70 }; };
  // Erwartung des Verbands richtet sich nach dem verfügbaren Talent, nicht nach deiner Nominierung
  const myFull = myNat ? nationStrength(nationalRoster(s, myNat)) : 0;
  const mySeed = myEntry ? field.filter(f => f !== myEntry && nationStrength(f.ps) > myFull).length : -1;
  const play = (a: typeof field[0], b: typeof field[0]) => {
    const r = simulateGame(sideOf(a), sideOf(b), { rules: RULES.FIBA, style: STYLE_FIBA, ctx: lg.ctx, rng, record: false, neutral: true });
    ([0, 1] as const).forEach(side => r.box[side].forEach((x: BoxLine) => { if (!x.sec) return; const t = (box[x.id] ??= { gp: 0, pts: 0, reb: 0, ast: 0, name: x.name, nat: side === 0 ? a.n : b.n, eff: 0 }); t.gp++; t.pts += x.pts; t.reb += x.orb + x.drb; t.ast += x.ast; t.eff += x.pts + x.orb + x.drb + x.ast + x.stl + x.blk - (x.fga - x.fgm) - (x.fta - x.ftm) - x.tov; }));
    return r;
  };
  // Setzliste 1–16, 2–15 … (Stärkster gegen Schwächsten)
  let round = field.map((_, i) => i < size / 2 ? [field[i], field[size - 1 - i]] : null).filter(Boolean) as [typeof field[0], typeof field[0]][];
  let final: { a: string; b: string; score: [number, number] } | null = null;
  let winner = field[0];
  while (round.length) {
    const next: typeof field = [];
    for (const [a, b] of round) {
      const r = play(a, b);
      const w = r.score[0] > r.score[1] ? a : b;
      if (a.n === myNat || b.n === myNat) { const me = a.n === myNat ? 0 : 1; myGames.push({ opp: me === 0 ? b.n : a.n, us: r.score[me], them: r.score[1 - me] }); if (w.n !== myNat) myStage = STAGE(round.length * 2); else if (round.length === 1) myStage = STAGE(1); }
      next.push(w);
      if (round.length === 1) { final = { a: a.n, b: b.n, score: [Math.max(...r.score), Math.min(...r.score)] }; winner = w; }
    }
    round = [];
    for (let i = 0; i < next.length / 2; i++) round.push([next[i], next[next.length - 1 - i]]);
    if (next.length === 1) break;
  }
  const runnerUp = final ? (final.a === winner.n ? final.b : final.a) : '';
  const mvpRow = Object.entries(box).filter(([, t]) => t.nat === winner.n || t.nat === runnerUp).sort((a, b) => b[1].eff / b[1].gp - a[1].eff / a[1].gp)[0];
  const res: IntlResult = { year, name: tour.name, winner: winner.n, runnerUp, score: final?.score ?? [0, 0], field: field.map(f => f.n),
    mvp: mvpRow ? { id: mvpRow[0], name: s.players[mvpRow[0]] ? `${s.players[mvpRow[0]].firstName} ${s.players[mvpRow[0]].lastName}` : mvpRow[1].name, nat: mvpRow[1].nat, line: `${dec((mvpRow[1].pts / mvpRow[1].gp), 1)} Pkt, ${dec((mvpRow[1].reb / mvpRow[1].gp), 1)} Reb, ${dec((mvpRow[1].ast / mvpRow[1].gp), 1)} Ast` } : undefined };
  if (myEntry && myGames.length) res.mine = { nat: myNat!, stage: myStage, games: myGames, squad: myEntry.ps.map(p => p.id) };
  // Länderspiel-Bilanz der Spieler (Einsätze, Punkte, Medaillen)
  const short = tour.size === 8 ? 'Olympia' : tour.europe ? 'EuroBasket' : 'WM';
  for (const [id, b] of Object.entries(box)) { const p = s.players[id]; if (!p) continue;
    const x = (p.intl ??= { caps: 0, pts: 0, medals: [] }); x.caps += b.gp; x.pts += b.pts;
    if (b.nat === winner.n) x.medals.push(`Gold ${short} ${year}`); else if (b.nat === runnerUp) x.medals.push(`Silber ${short} ${year}`); }
  (s.intl ??= []).push(res);
  if (s.intl.length > 30) s.intl.shift();
  const userLg = s.teams[s.userTeamId].leagueId;
  addNews(s, { league: userLg, icon: '🌍', text: `${tour.name}: ${NAT_NAME[winner.n]} schlägt ${NAT_NAME[runnerUp] ?? runnerUp} im Finale ${res.score[0]}:${res.score[1]}.${res.mvp ? ` MVP: ${res.mvp.name}.` : ''}` });
  // Eigene Nationalspieler: Moral (Titel), etwas Müdigkeit zum Saisonstart
  const mine = field.flatMap(f => f.ps.filter(p => p.teamId === s.userTeamId).map(p => ({ p, n: f.n })));
  for (const { p, n } of mine) { p.morale = clamp(p.morale + (n === winner.n ? 8 : 2), 0, 100); p.fitness = Math.min(p.fitness, 88); }
  if (mine.length) addMessage(s, { from: 'Liga', subject: `${tour.name}: ${NAT_NAME[winner.n]} holt den Titel`, body: `Deine Nationalspieler: ${mine.map(x => `${x.p.firstName} ${x.p.lastName} (${NAT_NAME[x.n]})`).join(', ')}.\nFinale: ${NAT_NAME[winner.n]} – ${NAT_NAME[runnerUp] ?? runnerUp} ${res.score[0]}:${res.score[1]}.${res.mvp ? `\nMVP: ${res.mvp.name} (${res.mvp.line}).` : ''}\n\nNationalspieler starten etwas müde in die Vorbereitung, Weltmeister mit breiter Brust.`, kind: 'info' });
  if (res.mine) {
    const m = res.mine; const nm = NAT_NAME[m.nat];
    addMessage(s, { from: 'Verband', subject: m.stage === 'Turniersieg' ? `${tour.name}: ${nm} holt den Titel!` : `${tour.name}: ${nm} – ${m.stage}`, kind: 'info',
      body: `Deine Bilanz als Nationaltrainer:\n${m.games.map(g => `${g.us > g.them ? 'S' : 'N'} ${g.us}:${g.them} gegen ${NAT_NAME[g.opp] ?? g.opp}`).join('\n')}\n\nErgebnis: ${m.stage === 'Turniersieg' ? 'Turniersieg' : m.stage === 'Finale' ? 'Finale verloren' : `Aus im ${m.stage}`}.${absent.length ? `\nAbgesagt haben: ${absent.slice(0, 5).map(p => `${p.firstName} ${p.lastName}`).join(', ')}.` : ''}` });
    s.natCoach!.squad = undefined; // Nominierung gilt für ein Turnier
    // Bewertung durch den Verband: Ziel nach Setzplatz, Vertrauen steigt/fällt je Runde Abweichung
    const nc = s.natCoach!; const goal = goalForSeed(mySeed, size); const diff = STAGES.indexOf(m.stage) - STAGES.indexOf(goal);
    nc.confidence = clamp((nc.confidence ?? 60) + diff * 12 + (m.stage === 'Turniersieg' ? 8 : 0), 0, 100);
    const bonus = m.stage === 'Turniersieg' ? 150_000 : m.stage === 'Finale' ? 60_000 : 0; nc.earned = (nc.earned ?? 0) + bonus;
    const verdict = diff > 0 ? 'Der Verband ist begeistert.' : diff === 0 ? 'Ziel erreicht, der Verband ist zufrieden.' : nc.confidence < 25 ? '' : `Ziel (${goal}) verfehlt. Das Vertrauen des Verbands sinkt.`;
    if (nc.confidence < 25) {
      (s.natFired ??= []).push({ nat: m.nat, year }); s.natCoach = undefined;
      addMessage(s, { from: 'Verband', subject: `Entlassen als Nationaltrainer von ${nm}`, kind: 'info', body: `Nach dem Aus (${m.stage}) und verfehltem Ziel (${goal}) trennt sich der Verband von dir. Unter Historie → Nationalteams kannst du später eine andere Nation übernehmen.` });
    } else addMessage(s, { from: 'Verband', subject: `Bewertung: ${goal === m.stage ? 'Ziel erreicht' : diff > 0 ? 'Ziel übertroffen' : 'Ziel verfehlt'}`, kind: 'info', body: `Ziel war: ${goal} (Setzplatz ${mySeed + 1} von ${size}). ${verdict}\nVertrauen des Verbands: ${nc.confidence} %.${bonus ? `\nPrämie: ${dec((bonus / 1000), 0)}.000 €.` : ''}` });
  }
  return res;
}

/** Kader deines Nationalteams: deine Nominierung (sonst die Besten), Absagen werden durch die nächstbesten ersetzt */
function coachSquad(s: GameState, nat: string, skip: (p: Player) => boolean, absent: Player[]): Player[] {
  const pool = nationalRoster(s, nat, undefined, 40);
  const picked = s.natCoach?.squad?.length ? pool.filter(p => s.natCoach!.squad!.includes(p.id)) : pool.slice(0, 12);
  const out: Player[] = [];
  for (const p of picked) { if (skip(p)) absent.push(p); else out.push(p); }
  for (const p of pool) { if (out.length >= 12) break; if (!out.includes(p) && !absent.includes(p) && !picked.includes(p)) out.push(p); }
  return out.sort((a, b) => b.ovr - a.ovr);
}

/** Jährliches Gehalt als Nationaltrainer (jeden Sommer, auch im Pausenjahr). Persönliches Konto des GM, nicht Klubkasse. */
export function natCoachPay(s: GameState) {
  const nc = s.natCoach; if (!nc) return;
  nc.earned = (nc.earned ?? 0) + natSalary(s, nc.nat);
}

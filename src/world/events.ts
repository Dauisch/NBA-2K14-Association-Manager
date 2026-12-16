import { teamName } from './state';
import { dec } from './format';
import { resolvePoach } from './poach';
// Entscheidungs-Ereignisse (Development/06): kommen als Nachricht mit Auswahlmöglichkeiten.
import { clamp, Rng } from '../engine/rng';
import { freeJersey } from './manage';
import type { LeagueId, Player } from '../engine/types';
import type { GameState, Message } from './state';
import { fmtMoney } from './state';
import { transferFee } from './transfers';
import { salaryFor } from './create';
import { LEAGUE_BASE } from '../data/roster';
import { addMessage, addNews, headCoach } from './season';
import { teamPlayers } from './state';
import { promiseBase } from './chat';
import { refreshPlayer } from '../engine/ratings';
import { resolveDaily } from './daily';

export interface Choice { label: string; hint: string; effect: string }
export type EventKind = 'injuryTreat' | 'minutesComplaint' | 'wantsExtension' | 'homesick' | 'returnEarly' | 'press' | 'sponsor' | 'camp' | 'transferRequest' | 'jersey' | 'bigLeap' | 'teamOption' | 'conflict' | 'poach';

const days = (d: number) => (d <= 7 ? `${Math.round(d)} Tage` : d <= 60 ? `${Math.round(d / 7)} Wochen` : `${Math.round(d / 30)} Monate`);

function ask(s: GameState, p: Player, kind: EventKind, subject: string, body: string, choices: Choice[], from = 'Team') {
  // pro Spieler und Art nur ein offenes Ereignis
  if (s.inbox.some(m => m.event && !m.event.done && m.playerId === p.id && m.event.kind === kind)) return;
  addMessage(s, { from, subject, body, kind: kind === 'injuryTreat' || kind === 'returnEarly' ? 'injury' : 'player', playerId: p.id, event: { kind, choices, done: false } });
}

function askTeam(s: GameState, kind: EventKind, subject: string, body: string, choices: Choice[], from: string) {
  if (s.inbox.some(m => m.event && !m.event.done && m.event.kind === kind)) return;
  addMessage(s, { from, subject, body, kind: 'board', event: { kind, choices, done: false } });
}

/** Team-Ereignisse: Pressekonferenz nach Niederlagenserie, Sponsorenangebot. */
function teamEvents(s: GameState, rng: Rng) {
  const t = s.teams[s.userTeamId];
  const games = s.games.filter(g => g.played && (g.home === t.id || g.away === t.id)).sort((a, b) => b.day - a.day);
  let streak = 0;
  for (const g of games) { if ((g.home === t.id) === (g.score![0] > g.score![1])) break; streak++; }
  const lastPress = s.inbox.find(m => m.event?.kind === 'press');
  if (streak >= 99 && (!lastPress || s.day - lastPress.day > 30)) { // ersetzt durch Pressekonferenzen (press.ts)
    askTeam(s, 'press', `Pressekonferenz nach ${streak} Niederlagen`, `Die Journalisten wollen wissen, was los ist. ${streak} Niederlagen in Folge, die Fans werden unruhig. Was sagst du?`, [
      { label: 'Die Mannschaft schützen', hint: 'Moral im Team steigt, der Vorstand ist etwas skeptisch', effect: 'pressBack' },
      { label: 'Klare Kritik an den Spielern', hint: 'Vorstand und Fans zufrieden, Moral sinkt (Profis stecken es besser weg)', effect: 'pressCritic' },
      { label: 'Die Schiedsrichter kritisieren', hint: 'Fans lieben es, die Liga verhängt eine Geldstrafe', effect: 'pressRefs' },
    ], 'Pressestelle');
  }
  // Kabinenkonflikt: zwei Egos unter den Top 8, wenn es nicht läuft oder einer unzufrieden ist
  const lastCf = s.inbox.find(m => m.event?.kind === 'conflict');
  if (!lastCf || s.day - lastCf.day > 60) {
    const egos = teamPlayers(s, t.id).filter(p => !p.youth).sort((a, b) => b.ovr - a.ovr).slice(0, 8).filter(p => p.hidden.ego >= 68).sort((a, b) => b.hidden.ego - a.hidden.ego);
    if (egos.length >= 2 && (streak >= 3 || egos.some(p => p.morale < 45)) && rng.chance(0.12)) {
      const [a, b] = egos;
      addMessage(s, { from: 'Co-Trainer', subject: `Ärger in der Kabine: ${a.lastName} gegen ${b.lastName}`, body: `Nach dem Training sind ${a.firstName} ${a.lastName} und ${b.firstName} ${b.lastName} lautstark aneinandergeraten. Es geht um Würfe, Rollen und wer das Sagen hat. Die Mannschaft schaut zu, wie du reagierst.`, kind: 'player', playerId: a.id, event: { kind: 'conflict', done: false, choices: [
        { label: 'Beide zum Gespräch holen', hint: 'klappt eher mit einem Head Coach, der gut mit Menschen kann; sonst leidet die Chemie', effect: `cfTalk|${a.id}|${b.id}` },
        { label: `Hinter ${a.lastName} stellen`, hint: `${a.lastName} zufrieden, ${b.lastName} deutlich verstimmt`, effect: `cfSide|${a.id}|${b.id}` },
        { label: `Hinter ${b.lastName} stellen`, hint: `${b.lastName} zufrieden, ${a.lastName} deutlich verstimmt`, effect: `cfSide|${b.id}|${a.id}` },
      ] } });
    }
  }
  const lastSp = s.inbox.find(m => m.event?.kind === 'sponsor');
  if ((!lastSp || s.day - lastSp.day > 120) && rng.chance(0.05)) {
    const cur = s.leagues[t.leagueId].currency;
    const fix = Math.round(t.finances.budget * 0.03 / 10000) * 10000, bonus = Math.round(t.finances.budget * 0.065 / 10000) * 10000;
    s.sponsorDeal = { fix, bonus, season: s.season, taken: false };
    askTeam(s, 'sponsor', 'Neues Sponsorenangebot', `Ein regionaler Sponsor möchte einsteigen. Er bietet zwei Modelle an.`, [
      { label: `Fester Betrag: ${cur}${dec((fix / 1e6), 2).replace(".", ",")} Mio.`, hint: 'sofort auf dem Konto', effect: 'sponsorFixed' },
      { label: `Erfolgsprämie: ${cur}${dec((bonus / 1e6), 2).replace(".", ",")} Mio.`, hint: 'nur wenn ihr die Playoffs erreicht (Auszahlung zum Saisonende)', effect: 'sponsorBonus' },
      { label: 'Ablehnen', hint: 'nichts passiert', effect: 'sponsorNo' },
    ], 'Marketing');
  }
}

/** Karriereende eines Vereinsidols: Trikotnummer zurückziehen? (Spiele für den eigenen Klub, Hauptrunde) */
export function jerseyOffer(s: GameState, p: Player) {
  const t = s.teams[s.userTeamId];
  const gp = p.stats.filter(x => !x.playoffs && x.teamId === t.id).reduce((n, x) => n + x.s.gp, 0);
  const seasons = new Set(p.stats.filter(x => !x.playoffs && x.teamId === t.id).map(x => x.season)).size;
  const awards = (s.awards ?? []).filter(a => a.playerId === p.id).length;
  if (seasons < 4 || gp < 120 || (p.ovr < 68 && awards === 0 && seasons < 7)) return;
  if ((t.retiredJerseys ?? []).some(j => j.no === p.jersey)) return;
  const name = `${p.firstName} ${p.lastName}`;
  addMessage(s, { from: 'Fanclub', subject: `Die Nummer ${p.jersey} von ${name} zurückziehen?`, body: `${name} beendet nach ${seasons} Saisons und ${gp} Spielen für den Klub seine Karriere. Die Fans wünschen sich, dass seine Nummer ${p.jersey} nie wieder vergeben wird und sein Trikot unter das Hallendach kommt.`, kind: 'board', playerId: p.id, event: { kind: 'jersey', done: false, choices: [
    { label: `Nummer ${p.jersey} zurückziehen`, hint: 'Fans begeistert, die Nummer ist für immer gesperrt', effect: `jerseyYes|${p.jersey}|${gp}|${name}` },
    { label: 'Nummer bleibt frei', hint: 'nichts passiert, die Fans sind etwas enttäuscht', effect: 'jerseyNo' },
  ] } });
}

const UP: Record<string, LeagueId> = { BBL: 'EL', EL: 'NBA' };

/** Offseason: Spieler, die für die Liga des Nutzers zu gut sind, wollen per Ausstiegsklausel eine Liga höher. */
export function bigLeapOffers(s: GameState, rng: Rng) {
  const t = s.teams[s.userTeamId];
  const up = UP[t.leagueId];
  if (!up) return;
  const cand = teamPlayers(s, t.id).filter(p => !p.youth && p.contract && p.contract.expires > s.season && s.season - p.born <= 30 && p.ovr >= LEAGUE_BASE[up] + 1).sort((a, b) => b.ovr - a.ovr);
  let n = 0;
  for (const p of cand) {
    if (n >= 2 || !rng.chance(0.6)) continue;
    const dests = Object.values(s.teams).filter(x => x.leagueId === up).sort((a, b) => teamPlayers(s, a.id).length - teamPlayers(s, b.id).length || rng.next() - 0.5);
    const dest = dests[0];
    if (!dest) return;
    const fee = Math.round(transferFee(s, p) * 0.7 / 10000) * 10000;
    const cur = s.leagues[t.leagueId].currency, name = `${p.firstName} ${p.lastName}`;
    addMessage(s, { from: 'Spieleragent', subject: `${name} will in die ${s.leagues[up].name}`, body: `${teamName(dest)} will ${name} (OVR ${p.ovr}) holen und die Ausstiegsklausel ziehen. Sein Agent sagt, er möchte den Schritt in die ${s.leagues[up].name} unbedingt machen. Ablöse für euch: ${fmtMoney(fee, cur)}. Entscheide vor dem Saisonstart, sonst greift die Klausel automatisch.`, kind: 'transfer', playerId: p.id, event: { kind: 'bigLeap', done: false, choices: [
      { label: `Ziehen lassen (+${fmtMoney(fee, cur)})`, hint: 'Ablöse kassieren, der Spieler wechselt', effect: `leapGo|${dest.id}|${fee}` },
      { label: 'Mit mehr Gehalt halten', hint: 'Gehalt +50 % und ein Jahr länger; klappt nur, wenn er dem Klub verbunden ist', effect: `leapPay|${dest.id}|${fee}` },
      { label: 'Klausel nicht akzeptieren', hint: 'Er bleibt, ist aber tief enttäuscht (Moral −25)', effect: 'leapBlock' },
    ] } });
    n++;
  }
}

function leapMove(s: GameState, p: Player, destId: string, fee: number) {
  const t = s.teams[s.userTeamId], dest = s.teams[destId];
  const lg = s.leagues[dest.leagueId];
  t.finances.cash += fee; t.finances.revenue += fee;
  p.teamId = destId; p.contract = { salary: salaryFor(p.ovr, dest.leagueId, lg), expires: s.season + 3 };
  p.jersey = freeJersey(s, destId, new Rng(s.day + 77)); p.role = undefined; p.transferListed = false; p.morale = 85; p.mood = `Neu bei ${teamName(dest)}`;
  if (t.captain === p.id) t.captain = undefined;
  addNews(s, { league: t.leagueId, icon: '✈️', text: `${p.firstName} ${p.lastName} wechselt von ${teamName(t)} zu ${teamName(dest)} (${lg.name}).`, playerId: p.id, teamId: t.id });
}

/** Saisonvorbereitung: Wahl des Trainingslagers (einmal pro Saison, zu Saisonbeginn). */
export function campDecision(s: GameState) {
  const t = s.teams[s.userTeamId];
  const cur = s.leagues[t.leagueId].currency;
  const tour = Math.round(t.finances.budget * 0.025 / 10000) * 10000;
  askTeam(s, 'camp', 'Trainingslager vor der Saison', 'Wie bereitet sich das Team auf die Saison vor?', [
    { label: 'Teambuilding in den Bergen', hint: 'Teamchemie +8 für die ersten 6 Wochen', effect: 'campBond' },
    { label: 'Harte Konditionsarbeit', hint: 'kleiner Entwicklungsschub für alle, etwas Verletzungsrisiko', effect: 'campFitness' },
    { label: `Freundschaftsspiel-Tour (+${cur}${dec((tour / 1e6), 2).replace(".", ",")} Mio.)`, hint: 'Geld in die Kasse, Spieler starten etwas müde', effect: 'campTour' },
  ], 'Co-Trainer');
}

/** Bei mittelschwerer/schwerer Verletzung eines eigenen Spielers: Behandlung wählen. */
export function injuryDecision(s: GameState, p: Player) {
  if (!p.injury || p.injury.severity < 2) return;
  const med = Object.values(s.coaches).find(c => c.teamId === s.userTeamId && c.role === 'medical');
  const q = med?.rating ?? 45;
  const d = p.injury.daysOut;
  const advice = q >= 70 ? (s.season - p.born >= 30 ? 'Bei seinem Alter rate ich zur konservativen Behandlung.' : 'Die schnelle Reha ist bei ihm vertretbar.') : 'Schwer zu sagen – beide Wege sind möglich.';
  ask(s, p, 'injuryTreat', `Behandlung für ${p.firstName} ${p.lastName}?`,
    `${p.injury.name}, geschätzte Ausfallzeit ${days(d)}.\n\nDer Teamarzt meint: ${advice}`,
    [
      { label: 'Konservativ behandeln', hint: `Ausfall ca. ${days(d)}, kein Zusatzrisiko`, effect: 'cons' },
      { label: 'Schnelle Reha', hint: `ca. ${days(d * 0.7)}, aber Rückfallrisiko`, effect: 'fast' },
      ...(p.injury.severity === 3 ? [{ label: 'Operation', hint: `ca. ${days(d * 1.15)}, danach sehr sicher (+Fitness)`, effect: 'surgery' }] : []),
    ], 'Medizinische Abteilung');
}

/** Wöchentlich: Spieler-Ereignisse aus Moral, Minuten und Vertrag. */
export function weeklyEvents(s: GameState, rng: Rng) {
  // Unbeantwortete Ereignisse verfallen nach 3 Wochen (Spieler fühlt sich übergangen)
  for (const m of s.inbox) {
    if (!m.event || m.event.done || s.day - m.day < 21) continue;
    m.event.done = true; m.event.result = 'Keine Antwort – die Sache hat sich erledigt.';
    const p = m.playerId ? s.players[m.playerId] : undefined;
    if (p && m.event.kind !== 'injuryTreat') p.morale = clamp(p.morale - 4, 0, 100);
  }
  const lg = s.leagues[s.teams[s.userTeamId].leagueId];
  if (lg.phase !== 'regular') return;
  teamEvents(s, rng);
  const ps = teamPlayers(s, s.userTeamId).filter(p => !p.youth).sort((a, b) => b.ovr - a.ovr);
  ps.forEach((p, rank) => {
    const st = p.stats.find(x => x.season === s.season && !x.playoffs && x.teamId === p.teamId);
    const mpg = st && st.s.gp ? st.s.min / st.s.gp : 0;
    // Beschwerde über Spielzeit
    if (st && st.s.gp >= 8 && rank <= 7 && mpg < 18 && p.morale < 55 && rng.chance(0.25)) {
      ask(s, p, 'minutesComplaint', `${p.firstName} ${p.lastName} will mehr spielen`,
        `„Coach, ich komme auf nur ${dec(mpg, 0)} Minuten. Ich weiß, dass ich mehr kann. Was ist der Plan mit mir?“`,
        [
          { label: 'Mehr Minuten versprechen', hint: 'Moral steigt, er erwartet ab jetzt 22+ Minuten', effect: 'promise' },
          { label: 'Rolle erklären', hint: 'kleiner Moral-Effekt, je nach Persönlichkeit', effect: 'explain' },
          { label: 'Er kann gehen', hint: 'Moral sinkt, er wird auf den Trade-Block gesetzt', effect: 'list' },
        ]);
    }
    // Wunsch nach Verlängerung
    if (p.contract && p.contract.expires === s.season && rank <= 5 && p.morale >= 65 && rng.chance(0.12)) {
      ask(s, p, 'wantsExtension', `${p.firstName} ${p.lastName} möchte verlängern`,
        `Sein Agent meldet sich: ${p.lastName} fühlt sich wohl und würde gern bleiben. Sein Vertrag läuft zum Saisonende aus.`,
        [
          { label: 'Gespräche aufnehmen', hint: 'öffnet die Vertragsseite', effect: 'talk' },
          { label: 'Erst später', hint: 'leichter Moral-Dämpfer', effect: 'later' },
        ]);
    }
    // Wechselwunsch: dauerhaft unzufriedener Leistungsträger mit Ehrgeiz oder Ego
    if (rank <= 8 && p.morale < 30 && !p.transferListed && (p.hidden.ambition >= 55 || p.hidden.ego >= 60) && rng.chance(0.15)
      && !s.inbox.some(m => m.event?.kind === 'transferRequest' && m.playerId === p.id && s.day - m.day < 90)) {
      ask(s, p, 'transferRequest', `${p.firstName} ${p.lastName} will wechseln`,
        `Sein Agent ruft an: ${p.lastName} ist unzufrieden und bittet um einen Wechsel. „Er sieht hier keine Zukunft mehr.“\n\nDie Presse hat schon Wind davon bekommen.`,
        [
          { label: 'Auf den Trade-Block setzen', hint: 'Moral steigt etwas, andere Teams fragen eher an', effect: 'reqList' },
          { label: 'Versuchen, ihn zu überzeugen', hint: 'gelingt eher bei loyalen Spielern und gutem Head Coach', effect: 'reqStay' },
          { label: 'Wechsel ablehnen', hint: 'Moral und Form sinken, die Kabine bekommt es mit', effect: 'reqDeny' },
        ], 'Spieleragent');
      const t = s.teams[s.userTeamId];
      addNews(s, { league: t.leagueId, icon: '🗞️', text: `Gerücht: ${p.firstName} ${p.lastName} (${t.abbr}) soll um einen Wechsel gebeten haben.`, playerId: p.id, teamId: t.id });
    }
    // Heimweh bei jungen Spielern in fremdem Land
    const usTeam = s.teams[s.userTeamId].leagueId === 'NBA';
    if (s.season - p.born <= 23 && ((usTeam && p.nat !== 'USA') || (!usTeam && p.nat === 'USA')) && p.morale < 60 && rng.chance(0.06)) {
      ask(s, p, 'homesick', `${p.firstName} ${p.lastName} hat Heimweh`,
        `${p.lastName} tut sich schwer, sich einzuleben. Die Leistungen im Training schwanken.`,
        [
          { label: 'Familie einfliegen lassen', hint: 'kostet Geld, Moral steigt deutlich', effect: 'family' },
          { label: 'Mentor zur Seite stellen', hint: 'Moral steigt etwas, wirkt bei Teamplayern besser', effect: 'mentor' },
          { label: 'Muss er durch', hint: 'Moral und Form sinken', effect: 'ignore' },
        ]);
    }
  });
}

/** Wählt eine Option eines Ereignisses. Gibt einen kurzen Ergebnistext zurück. */
export function resolveEvent(s: GameState, m: Message, idx: number): string {
  const ev = m.event;
  if (!ev || ev.done) return '';
  const c = ev.choices[idx];
  const p = m.playerId ? s.players[m.playerId] : undefined;
  ev.done = true; ev.picked = idx;
  const team = s.teams[s.userTeamId];
  const all = (d: (x: Player) => number) => { for (const x of teamPlayers(s, team.id)) x.morale = clamp(x.morale + d(x), 0, 100); };
  const teamOut: Record<string, () => string> = {
    pressBack: () => { all(() => 4); s.board.confidence = clamp(s.board.confidence - 2, 0, 100); return 'Die Spieler rechnen dir das hoch an.'; },
    pressCritic: () => { all(x => (x.hidden.professionalism > 60 ? 1 : -5)); s.board.confidence = clamp(s.board.confidence + 3, 0, 100); team.fanMood = clamp(team.fanMood + 2, 5, 100); return 'Klare Worte. Nicht jeder in der Kabine ist begeistert.'; },
    pressRefs: () => { team.fanMood = clamp(team.fanMood + 4, 5, 100); const fine = Math.round(team.finances.budget * 0.003 / 1000) * 1000; team.finances.cash -= fine; team.finances.expenses += fine; s.board.confidence = clamp(s.board.confidence - 2, 0, 100); return 'Die Halle tobt, die Liga schickt eine Rechnung.'; },
    sponsorFixed: () => { const d = s.sponsorDeal; if (d) { team.finances.cash += d.fix; team.finances.revenue += d.fix; d.taken = false; } return 'Der Vertrag ist unterschrieben, das Geld ist da.'; },
    sponsorBonus: () => { if (s.sponsorDeal) s.sponsorDeal.taken = true; return 'Abgemacht: Mit den Playoffs gibt es die Prämie.'; },
    campBond: () => { s.chemBonus = { until: s.day + 42, value: 8 }; return 'Die Mannschaft wächst zusammen.'; },
    campFitness: () => { const hurt: string[] = []; for (const x of teamPlayers(s, team.id)) { for (const k of ['speed', 'agility', 'vertical', 'strength', 'stamina'] as const) x.ratings[k] = Math.min(99, x.ratings[k] + 0.6); refreshPlayer(x); if (x.hidden.injuryProne >= 80 && !x.injury) { x.injury = { name: 'Muskelverhärtung', severity: 1, daysOut: 6, gamesOut: 0 }; hurt.push(x.lastName); } } return `Hart, aber es lohnt sich.${hurt.length ? ` Leicht angeschlagen: ${hurt.join(', ')}.` : ''}`; },
    campTour: () => { const v = Math.round(team.finances.budget * 0.025 / 10000) * 10000; team.finances.cash += v; team.finances.revenue += v; for (const x of teamPlayers(s, team.id)) x.fitness = Math.min(x.fitness, 80); return 'Die Tour war ein Erfolg an der Kasse.'; },
    sponsorNo: () => { s.sponsorDeal = undefined; return 'Der Sponsor sucht sich einen anderen Klub.'; },
  };
  if (c.effect.startsWith('jerseyYes|')) {
    const [, no, gp, name] = c.effect.split('|');
    (team.retiredJerseys ??= []).push({ no: +no, name, season: s.season, playerId: m.playerId ?? '', gp: +gp });
    for (const x of teamPlayers(s, team.id)) if (x.jersey === +no) x.jersey = freeJersey(s, team.id, new Rng(s.day + 31));
    team.fanMood = clamp(team.fanMood + 5, 5, 100); all(() => 2);
    addNews(s, { league: team.leagueId, icon: '👕', text: `${teamName(team)} zieht die Nummer ${no} von ${name} zurück.` });
    ev.result = `Die Nummer ${no} hängt jetzt unter dem Hallendach. Die Fans feiern.`; return ev.result;
  }
  if (c.effect.startsWith('d:')) { ev.result = resolveDaily(s, m, c.effect); return ev.result; }
  if (c.effect.startsWith('poach|')) { ev.result = resolvePoach(s, c.effect); return ev.result; }
  if (c.effect.startsWith('cf')) {
    const [kind, ida, idb] = c.effect.split('|');
    const A = s.players[ida], B = s.players[idb];
    if (!A || !B || A.teamId !== team.id || B.teamId !== team.id) { ev.result = 'Das Thema hat sich erledigt, einer der beiden ist nicht mehr im Team.'; return ev.result; }
    const md = (x: Player, d: number) => { x.morale = clamp(x.morale + d, 0, 100); };
    if (kind === 'cfTalk') {
      const hc = headCoach(s, team.id);
      const chance = clamp(0.35 + ((hc?.manMgmt ?? 50) - 50) / 80 + (A.hidden.professionalism + B.hidden.professionalism - 100) / 300, 0.15, 0.85);
      if (Math.random() < chance) { md(A, 5); md(B, 5); A.mood = B.mood = 'Hat sich ausgesprochen'; ev.result = `Das Gespräch hat geholfen. ${A.lastName} und ${B.lastName} geben sich die Hand.`; }
      else { md(A, -3); md(B, -3); s.chemBonus = { until: s.day + 30, value: -6 }; ev.result = 'Das Gespräch ist eskaliert. Die Stimmung im Team leidet die nächsten Wochen (Chemie −6).'; }
    } else {
      md(A, 10); md(B, -15); A.mood = 'Fühlt sich bestätigt'; B.mood = 'Fühlt sich vom GM fallen gelassen';
      for (const x of teamPlayers(s, team.id)) if (x !== A && x !== B && x.hidden.ego >= 60) md(x, -2);
      ev.result = `Klare Ansage: ${A.lastName} hat Rückendeckung. ${B.lastName} ist sauer.`;
    }
    return ev.result;
  }
  if (c.effect === 'optYes' || c.effect === 'optNo') {
    if (!p || p.teamId !== team.id || !p.contract) { ev.result = 'Der Spieler ist nicht mehr da.'; return ev.result; }
    p.contract.option = undefined;
    if (c.effect === 'optYes') { p.morale = clamp(p.morale + 3, 0, 100); ev.result = `${p.lastName} bleibt ein weiteres Jahr.`; return ev.result; }
    if (s.offseasonStep === 'freeagency') { p.teamId = null; p.contract = null; } else p.contract.expires = s.season;
    ev.result = `${p.lastName} wird Free Agent.`; return ev.result;
  }
  if (c.effect.startsWith('leap')) {
    const [kind, destId, fee] = c.effect.split('|');
    if (!p || p.teamId !== team.id) { ev.result = 'Der Spieler ist nicht mehr da.'; return ev.result; }
    if (kind === 'leapGo') { leapMove(s, p, destId, +fee); ev.result = `${p.lastName} wechselt. Die Ablöse ist auf dem Konto.`; return ev.result; }
    if (kind === 'leapPay') {
      const hc = headCoach(s, team.id);
      const chance = clamp(0.15 + p.hidden.loyalty / 160 + ((hc?.manMgmt ?? 50) - 50) / 200 - (p.hidden.ambition - 50) / 150, 0.05, 0.8);
      if (Math.random() < chance) { const lg = s.leagues[team.leagueId]; p.contract = { salary: Math.min(lg.maxSalary, Math.round(p.contract!.salary * 1.5 / 1000) * 1000), expires: p.contract!.expires + 1 }; p.morale = clamp(p.morale + 10, 0, 100); p.mood = 'Bleibt mit neuem Vertrag'; ev.result = `${p.lastName} bleibt! Er unterschreibt zu besseren Bezügen.`; }
      else { leapMove(s, p, destId, +fee); ev.result = `${p.lastName} lehnt ab und geht trotzdem. Immerhin gibt es die Ablöse.`; }
      return ev.result;
    }
    p.morale = clamp(p.morale - 25, 0, 100); p.form = clamp(p.form - 1, -3, 3); p.mood = 'Wurde der Wechsel verwehrt'; ev.result = `${p.lastName} muss bleiben und ist tief enttäuscht.`; return ev.result;
  }
  if (c.effect === 'jerseyNo') { team.fanMood = clamp(team.fanMood - 1, 5, 100); ev.result = 'Die Nummer kann wieder vergeben werden.'; return ev.result; }
  if (teamOut[c.effect]) { ev.result = teamOut[c.effect](); return ev.result; }
  if (!p) return 'Der Spieler ist nicht mehr da.';
  const mor = (d: number) => { p.morale = clamp(p.morale + d, 0, 100); };
  let out = '';
  switch (c.effect) {
    case 'cons': out = 'Konservative Behandlung gestartet.'; break;
    case 'fast': if (p.injury) { p.injury.daysOut *= 0.7; p.injury.relapse = 0.25; } mor(3); out = 'Schnelle Reha – Daumen drücken.'; break;
    case 'surgery': if (p.injury) p.injury.daysOut *= 1.15; p.hidden.injuryProne = Math.max(0, p.hidden.injuryProne - 8); out = 'Operation erfolgreich verlaufen.'; break;
    case 'promise': mor(14); p.promises.push({ kind: 'minutes', due: s.day + 42, text: 'mehr Spielzeit', base: promiseBase(s, p) }); p.mood = 'Freut sich auf mehr Spielzeit'; out = `${p.lastName} ist erleichtert. Du hast 6 Wochen Zeit, das Versprechen zu halten.`; break;
    case 'explain': { const d = p.hidden.ego > 65 ? -4 : p.hidden.professionalism > 60 ? 7 : 2; mor(d); out = d > 0 ? `${p.lastName} akzeptiert seine Rolle.` : `${p.lastName} ist nicht überzeugt.`; break; }
    case 'list': mor(-15); p.transferListed = true; p.mood = 'Fühlt sich abgeschoben'; out = `${p.lastName} steht auf dem Trade-Block. Andere Teams werden eher anfragen.`; break;
    case 'talk': out = 'Ab zur Vertragsseite.'; break;
    case 'later': mor(-4); out = 'Der Agent ist etwas enttäuscht.'; break;
    case 'family': { const t = s.teams[s.userTeamId]; t.finances.cash -= Math.round(t.finances.budget * 0.004); mor(16); out = `${p.lastName} blüht auf.`; break; }
    case 'mentor': mor(p.ratings.teamwork > 60 ? 10 : 5); out = 'Der Mentor kümmert sich.'; break;
    case 'reqList': mor(8); p.transferListed = true; p.mood = 'Hofft auf einen Wechsel'; out = `${p.lastName} steht auf dem Trade-Block. Er bedankt sich für die Offenheit.`; break;
    case 'reqStay': {
      const hc = headCoach(s, s.userTeamId);
      const chance = clamp(0.2 + p.hidden.loyalty / 200 + ((hc?.manMgmt ?? 50) - 50) / 150 - (p.hidden.ambition - 50) / 250, 0.1, 0.85);
      if (Math.random() < chance) { mor(18); p.mood = 'Gibt dem Klub noch eine Chance'; out = `Das Gespräch hat gewirkt: ${p.lastName} bleibt und will sich reinhängen.`; }
      else { mor(-6); p.mood = 'Will weiterhin weg'; out = `${p.lastName} bleibt bei seinem Wunsch. Das Thema ist nicht erledigt.`; }
      break;
    }
    case 'reqDeny': mor(-12); p.form = clamp(p.form - 1, -3, 3); p.mood = 'Fühlt sich festgehalten'; for (const x of teamPlayers(s, s.userTeamId)) if (x.id !== p.id && x.hidden.ego >= 60) x.morale = clamp(x.morale - 2, 0, 100); out = `${p.lastName} muss bleiben. Begeistert ist er nicht, und in der Kabine wird getuschelt.`; break;
    case 'ignore': mor(-8); p.form = clamp(p.form - 1, -3, 3); out = `${p.lastName} wirkt abwesend.`; break;
  }
  ev.result = out;
  return out;
}

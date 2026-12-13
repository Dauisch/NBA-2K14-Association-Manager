import { teamName } from './state';
// Pressekonferenzen: Fragen der Journalisten nach Spielen; deine Antworten wirken auf Moral, Fans, Vorstand und Medienbild.
import type { GameState, Game } from './state';
import { teamPlayers } from './state';
import type { GameResult } from '../engine/sim';
import { clamp, Rng } from '../engine/rng';
import { addMessage, addNews, grade, isDerby, standings } from './season';
import { socialPress } from './social';

export interface PressEff { team?: number; player?: [string, number]; fans?: number; board?: number; media?: number; fine?: number }
export interface PressAnswer { label: string; quote: string; eff: PressEff }
export interface PressQuestion { q: string; who: string; answers: PressAnswer[]; picked?: number }
export interface PressConf { id: string; day: number; title: string; gameId?: string; questions: PressQuestion[]; done: boolean; headline?: string; summary?: string[] }
export interface PressState { open?: PressConf; past: PressConf[]; media: number; preSeries?: string[] }

const OUTLETS = ['Sportreporter', 'Lokalzeitung', 'Basketball-Magazin', 'TV-Sender', 'Sport-Podcast', 'Online-Portal'];
const pressOf = (s: GameState): PressState => (s.press ??= { past: [], media: 50 });

/** Wirkung in Worten für die Antwortknöpfe */
export function effText(s: GameState, e: PressEff): string {
  const out: string[] = [];
  const sg = (v: number) => (v > 0 ? '↑' : '↓');
  if (e.team) out.push(`Team ${sg(e.team)}`);
  if (e.player) { const p = s.players[e.player[0]]; if (p) out.push(`${p.lastName} ${sg(e.player[1])}`); }
  if (e.fans) out.push(`Fans ${sg(e.fans)}`);
  if (e.board) out.push(`Vorstand ${sg(e.board)}`);
  if (e.media) out.push(`Medien ${sg(e.media)}`);
  if (e.fine) out.push('Geldstrafe möglich');
  return out.join(' · ');
}

function streakOf(s: GameState, teamId: string): number {
  const gs = s.games.filter(g => g.played && (g.home === teamId || g.away === teamId)).sort((a, b) => b.day - a.day);
  let n = 0; const first = gs[0] ? (gs[0].home === teamId) === (gs[0].score![0] > gs[0].score![1]) : true;
  for (const g of gs) { if (((g.home === teamId) === (g.score![0] > g.score![1])) !== first) break; n++; }
  return first ? n : -n;
}

/** Nach einem eigenen Spiel: eventuell Pressekonferenz ansetzen */
export function pressAfterGame(s: GameState, g: Game, res: GameResult, rng: Rng) {
  const me = g.home === s.userTeamId ? 0 : 1;
  const t = s.teams[s.userTeamId], oppT = s.teams[me === 0 ? g.away : g.home]; const opp = { ...oppT, name: `${teamName(oppT)}` };
  const my = res.score[me], th = res.score[1 - me], win = my > th, margin = Math.abs(my - th);
  const st = streakOf(s, t.id);
  const derby = isDerby(s, g), po = !!g.playoff;
  const chance = derby ? 1 : po ? 0.6 : (st === -3 || st === -5 || st === -8) ? 1 : (st === 5 || st === 10) ? 0.8 : margin >= 20 ? 0.4 : 0.08;
  if (rng.next() > chance) return;
  const ps = pressOf(s);
  const lastDay = ps.open?.day ?? ps.past[0]?.day ?? -99;
  if (!derby && !po && s.day - lastDay < 10) return; // nicht öfter als etwa einmal pro Woche
  if (ps.open && !ps.open.done) finishPress(s, true);
  const box = res.box[me];
  const top = [...box].sort((a, b) => b.pts - a.pts)[0];
  const qs: PressQuestion[] = [];
  const who = () => OUTLETS[Math.floor(rng.next() * OUTLETS.length)];
  // 1) Ergebnis
  if (win) qs.push({ who: who(), q: margin >= 20 ? `${my}:${th} gegen ${opp.name}, ein Statement. Was war heute der Schlüssel?` : `Sieg gegen ${opp.name}. Was hat den Unterschied gemacht?`, answers: [
    { label: 'Die Defense, jeder hat für den anderen gearbeitet', quote: 'Das war ein Sieg der Mannschaft. Jeder hat für den anderen verteidigt.', eff: { team: 3, media: 1 } },
    ...(top ? [{ label: `${top.name} war überragend`, quote: `${top.name} war heute überragend. Für mich gehört er zu den Besten der Liga.`, eff: { player: [top.id, 7] as [string, number], team: -1, fans: 2 } }] : []),
    { label: 'Wir haben noch nichts erreicht', quote: 'Schön, aber wir haben noch nichts gewonnen. Mund abwischen, weiter.', eff: { board: 2, team: 1 } },
    ...(margin >= 15 ? [{ label: 'Der Gegner war heute schwach', quote: `Ehrlich gesagt hat ${opp.name} es uns leicht gemacht.`, eff: { fans: 2, media: -3 } }] : []),
  ] });
  else qs.push({ who: who(), q: margin >= 20 ? `${my}:${th}. Eine deutliche Niederlage. Was war da los?` : `Niederlage gegen ${opp.name}. Was ist schiefgelaufen?`, answers: [
    { label: 'Das geht auf meine Kappe', quote: 'Das nehme ich auf meine Kappe. Ich habe die Mannschaft nicht richtig eingestellt.', eff: { team: 4, board: -2, media: 2 } },
    { label: 'Einige haben ihr Niveau nicht gebracht', quote: 'Einige Spieler haben heute nicht ihr Niveau gebracht. Das werden wir intern deutlich ansprechen.', eff: { team: -4, board: 2, fans: 2 } },
    ...(margin <= 6 ? [{ label: 'Die Schiedsrichter haben entschieden', quote: 'Ich sage es, wie es ist: Die Pfiffe am Ende haben das Spiel entschieden.', eff: { fans: 4, board: -2, media: -1, fine: 1 } }] : []),
    { label: `Kompliment an ${opp.name}`, quote: `Kompliment an ${opp.name}, die waren heute einfach besser.`, eff: { media: 3, fans: -1 } },
  ] });
  // 2) Schwacher Starter
  const weak = box.filter(b => b.starter && b.sec > 900).map(b => ({ b, gr: grade(b) ?? 6 })).sort((a, b) => a.gr - b.gr)[0];
  if (weak && weak.gr <= 4.5 && qs.length < 3) qs.push({ who: who(), q: `${weak.b.name} kam nur auf ${weak.b.pts} Punkte bei ${weak.b.fgm}/${weak.b.fga} aus dem Feld. Bleibt er in der Startformation?`, answers: [
    { label: 'Absolut, ich vertraue ihm', quote: `${weak.b.name} hat mein volles Vertrauen. Solche Abende hat jeder mal.`, eff: { player: [weak.b.id, 7], media: 1 } },
    { label: 'Jeder muss sich seinen Platz verdienen', quote: 'Bei uns muss sich jeder seinen Platz jeden Tag neu verdienen.', eff: { player: [weak.b.id, -7], team: 1, board: 1 } },
    { label: 'Kein Kommentar zu Einzelnen', quote: 'Über einzelne Spieler rede ich nicht öffentlich.', eff: { media: -2 } },
  ] });
  // 3) Serie / Tabelle / Saisonziel
  const row = standings(s, t.leagueId).find(r => r.team.id === t.id);
  if (st <= -3) qs.push({ who: who(), q: `${-st} Niederlagen in Folge. Wackelt Ihr Stuhl?`, answers: [
    { label: 'Ich stehe hinter meinem Team', quote: 'Ich stehe zu dieser Mannschaft. Wir kommen da gemeinsam raus.', eff: { team: 4, board: -1 } },
    { label: 'Es wird Veränderungen geben', quote: 'So geht es nicht weiter. Es wird Veränderungen geben, auch personell.', eff: { team: -5, board: 3, fans: 2 } },
    { label: 'Fragen Sie den Vorstand', quote: 'Das müssen Sie den Vorstand fragen, nicht mich.', eff: { board: -4, media: -2 } },
  ] });
  else if (st >= 5) qs.push({ who: who(), q: `${st} Siege in Folge. Ist Ihr Team ein Titelkandidat?`, answers: [
    { label: 'Wir wollen den Titel', quote: 'Ja. Wir spielen, um Titel zu gewinnen.', eff: { fans: 5, board: 2, team: -1 } },
    { label: 'Von Spiel zu Spiel denken', quote: 'Wir denken nur von Spiel zu Spiel. Alles andere ist Gerede.', eff: { media: 1, team: 2 } },
    { label: 'Die Favoriten sind andere', quote: 'Die Favoriten sind andere. Wir genießen den Moment.', eff: { team: 2, fans: -2 } },
  ] });
  else if (row && qs.length < 3 && s.board.expectation) qs.push({ who: who(), q: `${row.w + row.l === 0 ? `Der Start in ${t.domestic ? `der ${s.leagues[t.leagueId].name}` : 'die Saison'} steht bevor.` : `Bilanz${t.domestic ? ` in der ${s.leagues[t.leagueId].name}` : ''} ${row.w}–${row.l}.`} Das Saisonziel lautet „${s.board.expectation}“. Realistisch?`, answers: [
    { label: 'Wir wollen sogar mehr', quote: 'Das ist das Minimum. Wir wollen mehr.', eff: { fans: 4, board: 3, team: -2 } },
    { label: 'Ja, genau das ist unser Ziel', quote: 'Ja, das ist genau das, was wir erreichen wollen.', eff: { media: 1, board: 1 } },
    { label: 'Wir müssen realistisch bleiben', quote: 'Wir müssen realistisch bleiben, die Konkurrenz ist stark.', eff: { team: 2, board: -2, fans: -2 } },
  ] });
  // 4) Derby / Playoffs
  if ((derby || po) && qs.length < 3) qs.push({ who: who(), q: po ? 'Playoffs: Was sagen Sie den Fans vor dem nächsten Spiel?' : `Ein Wort an die Fans nach dem Derby gegen ${opp.name}?`, answers: [
    { label: 'Diese Stadt gehört uns', quote: derby ? 'Diese Stadt gehört uns, und das bleibt so.' : 'Kommt alle in die Halle, wir brauchen jede Stimme!', eff: { fans: 5, media: -1 } },
    { label: 'Respekt an den Gegner', quote: 'Großer Respekt an den Gegner. Solche Spiele machen den Sport aus.', eff: { media: 3 } },
  ] });
  // 5) Vertragsgerücht
  const exp = teamPlayers(s, t.id).filter(p => p.contract && p.contract.expires <= s.season && p.ovr >= 70).sort((a, b) => b.ovr - a.ovr)[0];
  if (exp && qs.length < 3 && rng.next() < 0.6) qs.push({ who: who(), q: `Der Vertrag von ${exp.firstName} ${exp.lastName} läuft aus. Es gibt Gerüchte über andere Klubs. Bleibt er?`, answers: [
    { label: 'Er bleibt, wir verlängern', quote: `${exp.lastName} ist ein Eckpfeiler. Wir wollen unbedingt verlängern.`, eff: { player: [exp.id, 6], fans: 3 } },
    { label: 'Darüber sprechen wir intern', quote: 'Vertragsgespräche führen wir intern, nicht über die Presse.', eff: { media: -1 } },
    { label: 'Niemand ist unverkäuflich', quote: 'Bei uns ist niemand unverkäuflich.', eff: { player: [exp.id, -9], board: 2, fans: -2 } },
  ] });
  const conf: PressConf = { id: `pk${s.day}${g.id}`, day: s.day, gameId: g.id, title: `${win ? 'Sieg' : 'Niederlage'} ${my}:${th} ${me === 0 ? 'gegen' : 'bei'} ${opp.name}`, questions: qs.slice(0, 3), done: false };
  ps.open = conf;
  addMessage(s, { from: 'Pressestelle', subject: `Pressekonferenz: ${conf.title}`, body: `Die Journalisten warten. ${conf.questions.length} Fragen. Deine Antworten wirken auf Moral, Fans, Vorstand und dein Bild in den Medien.\n\nWenn du nicht hingehst, bis das nächste Spiel ansteht, gibt es „kein Kommentar“, und das kommt bei den Medien schlecht an.`, kind: 'board', action: { label: 'Zur Pressekonferenz', route: '#/press' } });
}

/** Vor einer Playoff-Serie mit dem eigenen Team: Medientag mit Fragen zu Favoritenrolle, Gegner-Star und Heimvorteil */
export function pressBeforeSeries(s: GameState) {
  const ps = pressOf(s);
  if (ps.open && !ps.open.done) return;
  const me = s.userTeamId;
  for (const lg of Object.values(s.leagues)) {
    for (const se of lg.playoffs?.series ?? []) {
      if (se.winner || se.games.length || (se.a !== me && se.b !== me) || se.bestOf < 3) continue;
      if ((ps.preSeries ??= []).includes(se.id)) continue;
      ps.preSeries.push(se.id); if (ps.preSeries.length > 30) ps.preSeries.splice(0, 10);
      const oppId = se.a === me ? se.b : se.a; const o = s.teams[oppId]; const oName = `${teamName(o)}`;
      const mySeed = se.a === me ? se.seedA : se.seedB, oSeed = se.a === me ? se.seedB : se.seedA;
      const fav = mySeed < oSeed;
      const star = teamPlayers(s, oppId).filter(p => !p.youth && !(p.injury && p.injury.daysOut > 0)).sort((a, b) => b.ovr - a.ovr)[0];
      const who = (i: number) => OUTLETS[(s.day + i) % OUTLETS.length];
      const qs: PressQuestion[] = [
        { who: who(0), q: `${se.label} gegen ${oName}, Best-of-${se.bestOf}. ${fav ? 'Sie haben Heimvorteil.' : 'Der Gegner hat Heimvorteil.'} Wer ist Favorit?`, answers: [
          { label: 'Wir gewinnen diese Serie', quote: `Wir gewinnen diese Serie. Punkt.`, eff: { fans: 5, team: 2, board: 1, media: -2 } },
          { label: fav ? 'Favorit? Das zählt jetzt nicht mehr' : `${o.name} ist Favorit`, quote: fav ? 'Die Hauptrunde zählt jetzt nicht mehr. Es fängt bei null an.' : `${oName} ist Favorit, aber wir sind bereit.`, eff: { media: 2, team: 1 } },
          { label: 'Fünfzig zu fünfzig', quote: 'Das ist eine Fünfzig-zu-fünfzig-Serie. Details entscheiden.', eff: { media: 1 } },
        ] },
        ...(star ? [{ who: who(1), q: `Wie wollen Sie ${star.firstName} ${star.lastName} stoppen?`, answers: [
          { label: 'Wir haben einen Plan', quote: `Wir haben einen klaren Plan für ${star.lastName}. Mehr verrate ich nicht.`, eff: { board: 1, team: 1 } },
          { label: 'Er wird sich wundern', quote: `${star.lastName} wird sich wundern. Wir werden ihm keinen Zentimeter schenken.`, eff: { fans: 3, media: -2, team: 1 } },
          { label: 'Ganz stoppen kann man ihn nicht', quote: `Einen Spieler wie ${star.lastName} stoppt man nicht ganz, man kann ihn nur bremsen.`, eff: { media: 3, team: -1 } },
        ] } as PressQuestion] : []),
        { who: who(2), q: 'Was erwarten Sie von Ihren Fans in dieser Serie?', answers: [
          { label: 'Macht die Halle zur Hölle', quote: 'Wir brauchen eine volle, laute Halle. Macht sie zur Hölle für den Gegner!', eff: { fans: 4, media: -1 } },
          { label: 'Danke für die Unterstützung', quote: 'Unsere Fans waren die ganze Saison großartig. Danke dafür.', eff: { fans: 2, media: 1 } },
        ] },
      ];
      const conf: PressConf = { id: `pks${se.id}`, day: s.day, title: `Medientag vor ${se.label} gegen ${oName}`, questions: qs, done: false };
      ps.open = conf;
      addMessage(s, { from: 'Pressestelle', subject: `Medientag: ${se.label} gegen ${oName}`, body: `Vor der Serie wollen die Journalisten deine Einschätzung. ${qs.length} Fragen.\n\nGehst du bis zum ersten Spiel nicht hin, gibt es „kein Kommentar“.`, kind: 'board', action: { label: 'Zum Medientag', route: '#/press' } });
      return;
    }
  }
}

/** Pressekonferenz abschließen (auto = nicht erschienen) */
export function finishPress(s: GameState, auto = false): PressConf | undefined {
  const ps = pressOf(s); const c = ps.open; if (!c || c.done) return;
  // die Einladung im Postfach ist damit erledigt
  for (const m of s.inbox) if (m.from === 'Pressestelle' && !m.read && m.subject.includes(c.title)) m.read = true;
  const t = s.teams[s.userTeamId];
  const sum: string[] = [];
  const tot: Required<Omit<PressEff, 'player' | 'fine'>> = { team: 0, fans: 0, board: 0, media: 0 };
  let fine = 0;
  if (auto) { tot.media = -4; tot.fans = -1; sum.push('Du bist nicht erschienen: „Kein Kommentar“ kommt schlecht an.'); }
  for (const q of c.questions) {
    if (auto || q.picked === undefined) continue;
    const e = q.answers[q.picked].eff;
    tot.team += e.team ?? 0; tot.fans += e.fans ?? 0; tot.board += e.board ?? 0; tot.media += e.media ?? 0; fine += e.fine ?? 0;
    if (e.player) { const p = s.players[e.player[0]]; if (p) { const d = e.player[1] < 0 ? e.player[1] * (1.4 - p.hidden.professionalism / 100) : e.player[1]; p.morale = clamp(p.morale + d, 0, 100); sum.push(`${p.firstName} ${p.lastName}: Moral ${d > 0 ? '+' : ''}${Math.round(d)}`); } }
  }
  // Medienbild verstärkt/dämpft die Wirkung bei Fans
  const mediaK = 0.8 + ps.media / 250;
  if (tot.team) { for (const p of teamPlayers(s, t.id)) { const d = tot.team < 0 ? tot.team * (1.4 - p.hidden.professionalism / 100) : tot.team; p.morale = clamp(p.morale + d, 0, 100); } sum.push(`Team-Moral ${tot.team > 0 ? '+' : ''}${tot.team}`); }
  if (tot.fans) { const d = Math.round(tot.fans * mediaK); t.fanMood = clamp(t.fanMood + d, 5, 100); sum.push(`Fan-Stimmung ${d > 0 ? '+' : ''}${d}`); }
  if (tot.board) { s.board.confidence = clamp(s.board.confidence + tot.board, 0, 100); sum.push(`Vorstand ${tot.board > 0 ? '+' : ''}${tot.board}`); }
  if (tot.media) { ps.media = clamp(ps.media + tot.media, 0, 100); sum.push(`Medienbild ${tot.media > 0 ? '+' : ''}${tot.media}`); }
  if (fine) { const v = Math.round(t.finances.budget * 0.003 / 1000) * 1000; t.finances.cash -= v; t.finances.expenses += v; sum.push(`Geldstrafe der Liga: ${v.toLocaleString('de-DE')}`); }
  // Schlagzeile aus der markantesten Antwort
  const strong = c.questions.filter(q => q.picked !== undefined).map(q => q.answers[q.picked!]).sort((a, b) => mag(b.eff) - mag(a.eff))[0];
  c.headline = auto || !strong ? `${s.gmName} schweigt nach „${c.title}“` : `„${strong.quote}“`;
  c.summary = sum; c.done = true;
  addNews(s, { league: t.leagueId, icon: '🎤', teamId: t.id, text: auto || !strong ? `${t.name}-GM ${s.gmName} schwänzt die Pressekonferenz.` : `${s.gmName} (${t.name}): ${c.headline}` });
  socialPress(s, c.headline);
  ps.past.unshift(c); if (ps.past.length > 20) ps.past.length = 20; ps.open = undefined;
  return c;
}
const mag = (e: PressEff) => Math.abs(e.team ?? 0) + Math.abs(e.fans ?? 0) + Math.abs(e.board ?? 0) + Math.abs(e.media ?? 0) + Math.abs(e.player?.[1] ?? 0) + (e.fine ? 3 : 0);

/** Offene PK verfällt, wenn das nächste eigene Spiel ansteht */
export function expirePress(s: GameState, g: Game) {
  const ps = s.press; if (ps?.open && !ps.open.done && ps.open.gameId !== g.id && ps.open.day < s.day) finishPress(s, true);
}

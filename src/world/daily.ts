// Tagesereignisse (Backlog 12): „Weiter“ läuft Tag für Tag und hält an, sobald eine Entscheidung ansteht.
// Disziplin, Presse/Medien, Spielerwünsche und Belastung. Effekte als 'd:<art>|<option>|<spieler-id>'.
import { clamp, Rng } from '../engine/rng';
import type { Player } from '../engine/types';
import type { GameState, Message } from './state';
import { teamPlayers, fmtMoney } from './state';
import { addMessage, headCoach, nextUserGame } from './season';
import { promiseBase } from './chat';
import { refreshPlayer } from '../engine/ratings';
import { toggleRestNext } from './medical';

export interface DailyState { last: Record<string, number>; discipline: Record<string, number> }

type Kind = 'late' | 'night' | 'post' | 'startWish' | 'restWish' | 'charity' | 'interview' | 'extraWork' | 'overload' | 'teamTired';

/** Mindestabstand in Tagen je Art (für das ganze Team) */
const COOLDOWN: Record<Kind, number> = { late: 26, night: 30, post: 35, startWish: 40, restWish: 25, charity: 45, interview: 30, extraWork: 30, overload: 21, teamTired: 28 };

const name = (p: Player) => `${p.firstName} ${p.lastName}`;
const age = (s: GameState, p: Player) => s.season - p.born;
const mor = (p: Player, d: number) => { p.morale = clamp(p.morale + d, 0, 100); };
const st = (s: GameState) => (s.daily ??= { last: {}, discipline: {} });

function open(s: GameState, kind: Kind) {
  return s.inbox.some(m => m.event && !m.event.done && m.event.kind === 'd:' + kind);
}

function ask(s: GameState, kind: Kind, p: Player | null, from: string, subject: string, body: string, choices: [string, string, string][]) {
  st(s).last[kind] = s.day;
  addMessage(s, {
    from, subject, body, kind: kind === 'overload' ? 'injury' : p ? 'player' : 'board', playerId: p?.id,
    event: { kind: 'd:' + kind, done: false, choices: choices.map(([label, hint, opt]) => ({ label, hint, effect: `d:${kind}|${opt}|${p?.id ?? ''}` })) },
  });
}

function seasonLine(s: GameState, p: Player) {
  return p.stats.find(x => x.season === s.season && !x.playoffs && x.teamId === p.teamId)?.s;
}

/** Täglich während Hauptrunde und Playoffs: höchstens ein neues Ereignis. */
export function dailyEvents(s: GameState, rng: Rng) {
  const t = s.teams[s.userTeamId];
  const lg = s.leagues[t.leagueId];
  if (s.phase === 'offseason' || s.fired || (lg.phase !== 'regular' && lg.phase !== 'playoffs')) return;
  if (!rng.chance(0.16)) return;
  const d = st(s);
  const ready = (k: Kind) => !open(s, k) && s.day - (d.last[k] ?? -999) >= COOLDOWN[k];
  const ps = teamPlayers(s, t.id).filter(p => !p.youth && !p.farm).sort((a, b) => b.ovr - a.ovr);
  if (ps.length < 5) return;
  const next = nextUserGame(s);
  const gameSoon = !!next && next.day - s.day <= 1;
  const healthy = ps.filter(p => !p.injury);
  const cands: (() => boolean)[] = [];

  // Disziplin: Zuspätkommen (unprofessionelle Spieler)
  if (ready('late')) cands.push(() => {
    const pool = healthy.filter(p => p.hidden.professionalism < 55);
    if (!pool.length) return false;
    const p = rng.pick(pool);
    const fine = Math.max(5000, Math.round((p.contract?.salary ?? 1e6) * 0.005 / 1000) * 1000);
    const cur = s.leagues[t.leagueId].currency;
    const again = (d.discipline[p.id] ?? 0) > 0;
    ask(s, 'late', p, 'Co-Trainer', `${name(p)} kam zu spät${again ? ' – schon wieder' : ''}`,
      `${p.lastName} war heute ${rng.int(15, 50)} Minuten zu spät beim Training${again ? ', nicht zum ersten Mal' : ''}. Die anderen haben gewartet und schauen, wie du reagierst.`, [
        [`Geldstrafe (${fmtMoney(fine, cur)})`, 'Klare Linie: Moral sinkt etwas, die Kabine respektiert es', `fine${fine}`],
        ['Beim nächsten Spiel auf die Bank', 'Er fehlt im nächsten Spiel, deutliche Ansage an alle', 'bench'],
        ['Unter vier Augen reden', 'Wirkt bei Spielern, die sich etwas sagen lassen', 'talk'],
        ['Durchgehen lassen', 'Er freut sich, die Profis im Team weniger', 'ignore'],
      ]);
    return true;
  });

  // Disziplin: Nachtleben vor dem Spieltag
  if (ready('night') && gameSoon) cands.push(() => {
    const pool = healthy.filter(p => age(s, p) <= 28 && (p.hidden.professionalism < 60 || p.hidden.temperament < 45));
    if (!pool.length) return false;
    const p = rng.pick(pool);
    ask(s, 'night', p, 'Pressestelle', `Fotos: ${p.lastName} nachts im Club`,
      `In den sozialen Medien kursieren Fotos von ${name(p)} – nach 3 Uhr in einem Club, und morgen ist Spieltag. Erste Reporter fragen nach.`, [
        ['Interne Strafe und Statement', 'Fans und Vorstand zufrieden, Moral sinkt', 'fine'],
        ['Öffentlich schützen', 'Er ist dankbar, die Fans weniger', 'protect'],
        ['Fürs nächste Spiel schonen', 'Er fehlt, aber spielt nicht übermüdet', 'rest'],
      ]);
    return true;
  });

  // Medien: kritischer Post eines unzufriedenen Spielers
  if (ready('post')) cands.push(() => {
    const pool = ps.filter(p => p.morale < 50 && p.hidden.ego >= 55);
    if (!pool.length) return false;
    const p = rng.pick(pool);
    ask(s, 'post', p, 'Pressestelle', `${p.lastName} postet Kritik`,
      `${name(p)} hat in der Nacht etwas über „fehlendes Vertrauen“ und seine Rolle gepostet. Der Beitrag ist inzwischen gelöscht, aber die Screenshots sind überall.`, [
        ['Gespräch unter vier Augen', 'Gute Chance bei einem Head Coach mit Menschenführung', 'talk'],
        ['Öffentlich zurechtweisen', 'Vorstand zufrieden, er und andere Egos verstimmt', 'scold'],
        ['Mehr Rolle in Aussicht stellen', 'Moral steigt, er erwartet 6 Wochen lang mehr Minuten', 'promise'],
      ]);
    return true;
  });

  // Spielerwunsch: Startplatz
  if (ready('startWish')) cands.push(() => {
    const starters = new Set(t.tactics.starters ?? ps.slice(0, 5).map(p => p.id));
    const pool = healthy.filter(p => !starters.has(p.id) && ps.indexOf(p) <= 7 && (seasonLine(s, p)?.gp ?? 0) >= 6);
    if (!pool.length) return false;
    const p = rng.pick(pool);
    const sl = seasonLine(s, p)!;
    ask(s, 'startWish', p, name(p), `${p.lastName} möchte starten`,
      `„Ich spiele ${Math.round(sl.min / sl.gp)} Minuten von der Bank und mache meinen Job. Ich glaube, ich gehöre in die Startformation.“`, [
        ['Startplatz versprechen', 'Moral steigt deutlich, er muss in den nächsten 8 Wochen meist starten', 'promise'],
        ['Rolle als sechster Mann erklären', 'Wirkt bei Teamplayern, Egos sind enttäuscht', 'explain'],
        ['Er soll sich im Training anbieten', 'Kleiner Moral-Dämpfer, ehrgeizige Spieler legen zu', 'earn'],
      ]);
    return true;
  });

  // Spielerwunsch: Pause für Veteranen
  if (ready('restWish') && gameSoon) cands.push(() => {
    const pool = healthy.filter(p => age(s, p) >= 31 && p.fitness < 88 && ps.indexOf(p) <= 8);
    if (!pool.length) return false;
    const p = rng.pick(pool);
    ask(s, 'restWish', p, 'Physio', `${p.lastName} bittet um einen freien Abend`,
      `${name(p)} (${age(s, p)}) spürt Knie und Rücken. Er fragt, ob er das nächste Spiel aussetzen darf. Frische: ${Math.round(p.fitness)} %.`, [
        ['Pause geben', 'Fehlt im nächsten Spiel, kommt frischer zurück', 'rest'],
        ['Er wird gebraucht', 'Spielt, etwas höheres Verletzungsrisiko, Moral sinkt leicht', 'play'],
      ]);
    return true;
  });

  // Gemeinde: Charity-Termin für einen Leistungsträger
  if (ready('charity')) cands.push(() => {
    const p = ps[rng.int(0, 2)];
    if (!p) return false;
    ask(s, 'charity', p, 'Marketing', `Anfrage: ${p.lastName} beim Schulbesuch`,
      `Eine Grundschule in ${t.city} lädt ${name(p)} zu einem Trainingstag ein. Die Lokalpresse wäre dabei.`, [
        ['Zusagen', 'Fans freuen sich, kostet ihn etwas Frische', 'yes'],
        ['Ein Rookie geht stattdessen', 'Kleiner Fan-Effekt, der Rookie fühlt sich geehrt', 'rookie'],
        ['Absagen', 'Konzentration auf die Saison', 'no'],
      ]);
    return true;
  });

  // Medien: großes Interview vor einem wichtigen Spiel
  if (ready('interview') && gameSoon && (next?.playoff || ps[0].ovr >= 80)) cands.push(() => {
    const p = ps[0];
    ask(s, 'interview', p, 'Pressestelle', `Großes Interview mit ${p.lastName}?`,
      `Ein großer Sender möchte vor dem nächsten Spiel ein langes Interview mit ${name(p)} führen. Gut für die Marke, aber es kostet Zeit in der Vorbereitung.`, [
        ['Zusagen', 'Fans und Einnahmen steigen, kleine Gefahr, dass er abgelenkt ist', 'yes'],
        ['Nach dem Spiel anbieten', 'Sender etwas verstimmt, nichts weiter', 'later'],
      ]);
    return true;
  });

  // Training: junger Spieler will Extraschichten
  if (ready('extraWork')) cands.push(() => {
    const pool = ps.filter(p => age(s, p) <= 24 && p.ratings.workEthic >= 55 && p.ovr < p.hidden.potential);
    if (!pool.length) return false;
    const p = rng.pick(pool);
    ask(s, 'extraWork', p, 'Development-Coach', `${p.lastName} will Extraschichten`,
      `${name(p)} fragt, ob er nach dem Training noch eine Stunde Würfe nehmen und Videos schauen darf.`, [
        ['Ja, mit Wurftrainer', 'Wurfwerte steigen, er ist etwas müder', 'shoot'],
        ['Ja, mit Video und Taktik', 'Spielverständnis steigt, kostet keine Frische', 'film'],
        ['Nein, Regeneration geht vor', 'Er ist etwas enttäuscht', 'no'],
      ]);
    return true;
  });

  // Belastung: Arzt warnt vor Überlastung
  if (ready('overload')) cands.push(() => {
    const pool = healthy.filter(p => p.fitness < 72 && ps.indexOf(p) <= 7);
    if (!pool.length) return false;
    const p = pool.sort((a, b) => a.fitness - b.fitness)[0];
    ask(s, 'overload', p, 'Medizinische Abteilung', `Warnung: ${p.lastName} ist überlastet`,
      `Die Werte von ${name(p)} gefallen uns nicht: Frische ${Math.round(p.fitness)} %. Wenn er so weiterspielt, steigt das Verletzungsrisiko deutlich.`, [
        ['Nächstes Spiel aussetzen', 'Er erholt sich, fehlt aber', 'rest'],
        ['Training für ihn lockern', 'Seine Intensität geht auf „Locker“, er erholt sich schneller', 'easy'],
        ['Weiterspielen', 'Risiko bleibt, er ist voll dabei', 'play'],
      ]);
    return true;
  });

  // Training: Team ist platt (hohe Intensität, niedrige Frische) – hat Vorrang
  if (ready('teamTired') && s.teamTraining.intensity >= 3) {
    const avg = ps.reduce((n, p) => n + p.fitness, 0) / ps.length;
    if (avg < 80) {
      ask(s, 'teamTired', null, 'Co-Trainer', 'Die Mannschaft ist platt',
        `Das harte Training zeigt Wirkung, aber nicht nur die gute: Die Frische im Kader liegt im Schnitt bei ${Math.round(avg)} %. Im Spiel fehlen die Beine, und das Verletzungsrisiko steigt.`, [
          ['Intensität auf „Normal“', 'Teamtraining normal, Frische erholt sich', 'normal'],
          ['Zwei freie Tage', 'Alle +10 Frische, Entwicklung pausiert kurz', 'off'],
          ['Durchziehen', 'Schnellere Entwicklung, mehr Risiko; die Profis ziehen mit, andere murren', 'push'],
        ]);
      return;
    }
  }

  // zufällige Reihenfolge, das erste passende Ereignis gewinnt
  for (const f of rng.shuffle(cands)) if (f()) return;
}

/** Antwort auf ein Tagesereignis. */
export function resolveDaily(s: GameState, m: Message, effect: string): string {
  const [head, opt, pid] = effect.split('|');
  const kind = head.slice(2) as Kind;
  const t = s.teams[s.userTeamId];
  const p = pid ? s.players[pid] : undefined;
  if (pid && (!p || p.teamId !== t.id)) return 'Das hat sich erledigt, der Spieler ist nicht mehr im Team.';
  const pl = p!;
  const all = (f: (x: Player) => number) => { for (const x of teamPlayers(s, t.id)) if (x !== p) mor(x, f(x)); };
  const rest = () => { if (!(s.restNext ?? []).includes(pl.id)) toggleRestNext(s, pl.id); };
  const hc = headCoach(s, t.id);
  const mm = (hc?.manMgmt ?? 50) - 50;
  const d = st(s);
  void m;
  switch (kind) {
    case 'late':
      d.discipline[pl.id] = (d.discipline[pl.id] ?? 0) + 1;
      if (opt.startsWith('fine')) { const v = +opt.slice(4); t.finances.cash += v; mor(pl, -4); all(x => (x.hidden.professionalism >= 60 ? 1 : 0)); return `${pl.lastName} zahlt. Die Kabine hat verstanden.`; }
      if (opt === 'bench') { rest(); mor(pl, -8); pl.hidden.professionalism = clamp(pl.hidden.professionalism + 2, 0, 100); all(x => (x.hidden.professionalism >= 60 ? 2 : 0)); return `${pl.lastName} sitzt beim nächsten Spiel draußen. Seitdem ist er überpünktlich.`; }
      if (opt === 'talk') { const ok = Math.random() < clamp(0.45 + pl.hidden.coachability / 250 + mm / 150, 0.15, 0.9); if (ok) { pl.hidden.professionalism = clamp(pl.hidden.professionalism + 3, 0, 100); mor(pl, 2); return `${pl.lastName} entschuldigt sich beim Team.`; } mor(pl, -1); return `${pl.lastName} nickt, wirkt aber wenig beeindruckt.`; }
      mor(pl, 3); all(x => (x.hidden.professionalism >= 60 ? -2 : 0)); return 'Durchgewunken. Nicht alle finden das gut.';
    case 'night':
      if (opt === 'fine') { mor(pl, -6); t.fanMood = clamp(t.fanMood + 1, 5, 100); s.board.confidence = clamp(s.board.confidence + 1, 0, 100); t.finances.cash += Math.max(5000, Math.round((pl.contract?.salary ?? 1e6) * 0.01 / 1000) * 1000); return 'Strafe und kurzes Statement. Das Thema ist durch.'; }
      if (opt === 'protect') { mor(pl, 6); t.fanMood = clamp(t.fanMood - 2, 5, 100); pl.fitness = Math.max(55, pl.fitness - 12); return `${pl.lastName} ist dankbar. Ganz frisch wirkt er aber nicht.`; }
      rest(); mor(pl, -3); return `${pl.lastName} setzt aus und schläft sich aus.`;
    case 'post':
      if (opt === 'talk') { const ok = Math.random() < clamp(0.4 + mm / 120 + (pl.hidden.coachability - 50) / 200, 0.15, 0.85); if (ok) { mor(pl, 10); pl.mood = 'Hat sich ausgesprochen'; return 'Das Gespräch hat geholfen. Er entschuldigt sich öffentlich.'; } mor(pl, -3); return 'Er bleibt bei seiner Meinung. Die Sache gärt weiter.'; }
      if (opt === 'scold') { mor(pl, -10); s.board.confidence = clamp(s.board.confidence + 2, 0, 100); all(x => (x.hidden.ego >= 65 ? -2 : 0)); pl.mood = 'Öffentlich kritisiert'; return 'Klare Worte vom GM. Der Vorstand nickt, die Kabine schweigt.'; }
      mor(pl, 12); pl.promises.push({ kind: 'minutes', due: s.day + 42, text: 'mehr Spielzeit', base: promiseBase(s, pl) }); pl.mood = 'Hofft auf mehr Spielzeit'; return 'Er ist besänftigt. Jetzt muss die Spielzeit auch kommen.';
    case 'startWish':
      if (opt === 'promise') { mor(pl, 14); pl.promises.push({ kind: 'starter', due: s.day + 56, text: 'Startplatz', base: promiseBase(s, pl) }); pl.mood = 'Freut sich auf den Startplatz'; return 'Versprochen. Stell ihn in der Taktik in die Startformation.'; }
      if (opt === 'explain') { const dd = pl.ratings.teamwork >= 65 && pl.hidden.ego < 60 ? 6 : pl.hidden.ego >= 65 ? -6 : 1; mor(pl, dd); return dd > 0 ? 'Er nimmt die Rolle an.' : 'Er ist nicht überzeugt.'; }
      mor(pl, -3); if (pl.hidden.ambition >= 60) { for (const k of ['iq', 'perD', 'mid'] as const) pl.ratings[k] = Math.min(99, pl.ratings[k] + 0.6); refreshPlayer(pl); return 'Er beißt sich rein. Im Training ist er seitdem der Auffälligste.'; } return 'Er zuckt mit den Schultern.';
    case 'restWish':
      if (opt === 'rest') { rest(); mor(pl, 5); return 'Er setzt aus und bedankt sich.'; }
      mor(pl, -4); pl.fitness = Math.max(50, pl.fitness - 6); return 'Er beißt auf die Zähne.';
    case 'charity':
      if (opt === 'yes') { t.fanMood = clamp(t.fanMood + 3, 5, 100); pl.fitness = Math.max(60, pl.fitness - 5); mor(pl, 2); return 'Die Kinder sind begeistert, die Lokalzeitung bringt ein großes Foto.'; }
      if (opt === 'rookie') { t.fanMood = clamp(t.fanMood + 1, 5, 100); const r = teamPlayers(s, t.id).filter(x => s.season - x.born <= 22).sort((a, b) => a.born - b.born).pop(); if (r) mor(r, 4); return r ? `${r.lastName} übernimmt und macht das gut.` : 'Ein junger Spieler übernimmt.'; }
      return 'Abgesagt. Die Schule ist enttäuscht.';
    case 'interview':
      if (opt === 'yes') { t.fanMood = clamp(t.fanMood + 2, 5, 100); const v = Math.round(t.finances.budget * 0.002 / 1000) * 1000; t.finances.cash += v; t.finances.revenue += v; if (Math.random() < 0.25) { pl.form = clamp(pl.form - 1, -3, 3); return 'Das Interview kommt gut an. Er wirkt aber etwas abgelenkt (Form −1).'; } return 'Starkes Interview, gute Werbung für den Klub.'; }
      return 'Der Sender kommt nach dem Spiel wieder.';
    case 'extraWork':
      if (opt === 'shoot') { for (const k of ['three', 'mid', 'ft'] as const) pl.ratings[k] = Math.min(99, pl.ratings[k] + 0.8); pl.fitness = Math.max(55, pl.fitness - 8); mor(pl, 4); refreshPlayer(pl); return 'Die Extrastunden zahlen sich aus: Wurfwerte steigen.'; }
      if (opt === 'film') { for (const k of ['iq', 'shotIQ'] as const) pl.ratings[k] = Math.min(99, pl.ratings[k] + 0.8); mor(pl, 4); refreshPlayer(pl); return 'Er liest das Spiel jetzt besser.'; }
      mor(pl, -3); return 'Er ist etwas enttäuscht.';
    case 'overload':
      if (opt === 'rest') { rest(); return 'Er setzt das nächste Spiel aus.'; }
      if (opt === 'easy') { s.training[pl.id] = { focus: s.training[pl.id]?.focus ?? s.teamTraining.focus, intensity: 1 }; pl.fitness = Math.min(100, pl.fitness + 6); return 'Sein Training läuft jetzt auf „Locker“ (Trainingsseite).'; }
      pl.hidden.injuryProne = clamp(pl.hidden.injuryProne + 2, 0, 100); return 'Er spielt weiter. Daumen drücken.';
    case 'teamTired':
      if (opt === 'normal') { s.teamTraining.intensity = 2; return 'Teamtraining läuft wieder auf „Normal“.'; }
      if (opt === 'off') { for (const x of teamPlayers(s, t.id)) { x.fitness = Math.min(100, x.fitness + 10); mor(x, 2); } return 'Zwei Tage frei. Die Jungs kommen erholt zurück.'; }
      for (const x of teamPlayers(s, t.id)) mor(x, x.hidden.professionalism >= 60 ? 0 : -3); return 'Es wird weiter hart gearbeitet.';
  }
  return '';
}

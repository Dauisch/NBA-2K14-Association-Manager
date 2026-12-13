import { teamName, teamShort } from './state';
// Fans & Social Media: ein fiktives Fan-Netz mit Posts von Fans, Presse, Spielern und Rivalen.
// Stimmungsverlauf, Druck auf den GM und eigene Posts.
import type { GameState, Game } from './state';
import { teamPlayers } from './state';
import type { GameResult } from '../engine/sim';
import { clamp, Rng } from '../engine/rng';
import { isDerby } from './season';

export interface Post { day: number; author: string; handle: string; kind: 'fan' | 'press' | 'player' | 'rival' | 'club' | 'gm'; text: string; likes: number; mood: -1 | 0 | 1; playerId?: string }
export interface SocialState { feed: Post[]; hist: [number, number][]; lastGmPost?: number; followers: number; roster?: string[]; hurt?: string[]; team?: string }

const socialOf = (s: GameState): SocialState => (s.social ??= { feed: [], hist: [], followers: 0 });
const pick = <T,>(rng: Rng, a: T[]): T => a[Math.floor(rng.next() * a.length)];
const SUFFIX = ['ultra', 'fan', '4life', 'kurve', 'hoops', 'baller', 'block', 'nation', 'forever', 'dunk'];
const FIRST = ['Max', 'Lena', 'Tim', 'Sara', 'Jonas', 'Mia', 'Ali', 'Nina', 'Paul', 'Elif', 'Ben', 'Lea', 'Tom', 'Zoe'];

function fan(rng: Rng, city: string): { author: string; handle: string } {
  const f = pick(rng, FIRST);
  const c = city.toLowerCase().normalize('NFD').replace(/[^a-z]/g, '').slice(0, 8);
  return { author: f, handle: `@${c}_${pick(rng, SUFFIX)}${Math.floor(rng.next() * 99)}` };
}

function push(s: GameState, p: Omit<Post, 'day'>) {
  const so = socialOf(s);
  so.feed.unshift({ ...p, day: s.day });
  if (so.feed.length > 80) so.feed.length = 80;
}

/** Wie stark die Fans den Klub verfolgen (für Like-Zahlen) */
function reach(s: GameState): number {
  const t = s.teams[s.userTeamId];
  const base = t.leagueId === 'NBA' ? 9000 : t.leagueId === 'EL' ? 2500 : 600;
  return base * (0.6 + t.market * 0.2) * (0.5 + t.fanMood / 100);
}
const likes = (s: GameState, rng: Rng, k = 1) => Math.round(reach(s) * k * (0.3 + rng.next() * 1.2));

/** Posts nach einem eigenen Spiel */
export function socialAfterGame(s: GameState, g: Game, res: GameResult, rng: Rng) {
  const me = g.home === s.userTeamId ? 0 : 1;
  const t = s.teams[s.userTeamId], oT = s.teams[me === 0 ? g.away : g.home]; const o = { ...oT, name: `${teamName(oT)}` };
  const my = res.score[me], th = res.score[1 - me], win = my > th, margin = Math.abs(my - th);
  const top = [...res.box[me]].sort((a, b) => b.pts - a.pts)[0];
  const derby = isDerby(s, g);
  const f = () => fan(rng, t.city);
  const W = [
    `${my}:${th}! Was für ein Abend! `, `Sieg gegen ${o.name}. So muss das! `, `${top ? top.name : 'Das Team'} heute einfach unaufhaltbar.`, `Halle hat gebebt. Danke Jungs! `,
  ];
  const L = [
    `${my}:${th}… das tut weh.`, `Gegen ${o.name} so aufzutreten, ist zu wenig.`, `Wer stellt eigentlich diese Rotation auf? `, `Kopf hoch, nächstes Spiel wird besser.`,
  ];
  const n = 2 + (margin >= 15 || derby ? 1 : 0);
  const used = new Set<string>();
  const pickU = (a: string[]) => { const free = a.filter(x => !used.has(x)); const v = pick(rng, free.length ? free : a); used.add(v); return v; };
  for (let i = 0; i < n; i++) {
    const a = f();
    const grumpy = !win && t.fanMood < 40;
    const text = win ? pickU(W) : grumpy && rng.next() < 0.5 ? pickU([`So geht das nicht weiter, ${s.gmName}!`, `${s.gmName} raus! Dieser Kader ist ein Witz.`, 'Ich verlängere meine Dauerkarte nicht mehr.']) : pickU(L);
    push(s, { ...a, kind: 'fan', text, likes: likes(s, rng, 0.05), mood: win ? 1 : grumpy ? -1 : 0 });
  }
  if (derby) push(s, { ...f(), kind: 'fan', text: win ? `Derbysieger! ${t.city} gehört ${teamShort(t)}! ` : 'Derby verloren. Die ganze Woche Spott auf der Arbeit. ', likes: likes(s, rng, 0.12), mood: win ? 1 : -1 });
  // Rivalen-Fans
  if (rng.next() < 0.5) { const a = fan(rng, o.city); push(s, { ...a, kind: 'rival', text: win ? `Glückwunsch an ${teamName(t)}, verdient heute.` : `Danke für die Punkte, ${teamName(t)} `, likes: likes(s, rng, 0.02), mood: win ? 0 : -1 }); }
  // Topscorer postet
  if (top && win && rng.next() < 0.6) { const p = s.players[top.id]; if (p) push(s, { author: `${p.firstName} ${p.lastName}`, handle: `@${p.lastName.toLowerCase().normalize('NFD').replace(/[^a-z]/g, '')}${p.jersey}`, kind: 'player', playerId: p.id, text: pick(rng, ['Big win. Danke an die Fans, ihr wart laut! ', 'Team-Erfolg. Weiter geht’s.', `${top.pts} Punkte, aber der Sieg zählt. `]), likes: likes(s, rng, 0.2), mood: 1 }); }
}

/** Wöchentlich: Spieler-Posts nach Stimmung, Druck aus der Fankurve, Stimmungsverlauf */
export function socialWeekly(s: GameState, rng: Rng) {
  const so = socialOf(s); const t = s.teams[s.userTeamId];
  if (s.press) s.press.media += (50 - s.press.media) * 0.04; // Medienbild normalisiert sich langsam
  so.hist.push([s.day, Math.round(t.fanMood)]); if (so.hist.length > 60) so.hist.shift();
  so.followers = Math.round(reach(s) * 12);
  for (const p of teamPlayers(s, t.id)) {
    if (p.morale < 30 && rng.next() < 0.25) push(s, { author: `${p.firstName} ${p.lastName}`, handle: `@${p.lastName.toLowerCase().normalize('NFD').replace(/[^a-z]/g, '')}${p.jersey}`, kind: 'player', playerId: p.id, text: pick(rng, ['Manche Dinge muss man nicht verstehen. ', 'Zeit für Veränderungen?', 'Ich will einfach nur spielen.']), likes: likes(s, rng, 0.3), mood: -1 });
    else if (p.morale > 85 && rng.next() < 0.08) push(s, { author: `${p.firstName} ${p.lastName}`, handle: `@${p.lastName.toLowerCase().normalize('NFD').replace(/[^a-z]/g, '')}${p.jersey}`, kind: 'player', playerId: p.id, text: pick(rng, [`Stolz, das Trikot von ${t.name} zu tragen. `, 'Bestes Team, beste Fans.', 'Training heute: ']), likes: likes(s, rng, 0.25), mood: 1 });
  }
  // Druck: sehr unzufriedene Fans setzen den Vorstand unter Druck, begeisterte stärken dir den Rücken
  if (t.fanMood < 30) { s.board.confidence = clamp(s.board.confidence - 1, 0, 100); if (rng.next() < 0.5) push(s, { ...fan(rng, t.city), kind: 'fan', text: pick(rng, [`Protest beim nächsten Heimspiel! #${s.gmName.split(' ').pop()}Raus`, 'Die Kurve bleibt die ersten 10 Minuten stumm. Aus Protest.']), likes: likes(s, rng, 0.15), mood: -1 }); }
  else if (t.fanMood > 80) { s.board.confidence = clamp(s.board.confidence + 1, 0, 100); }
}

/** Druck auf den GM (0–100): unzufriedene Fans, skeptischer Vorstand, schlechte Presse */
export function pressure(s: GameState): number {
  const t = s.teams[s.userTeamId];
  return Math.round(clamp(100 - (t.fanMood * 0.45 + s.board.confidence * 0.35 + (s.press?.media ?? 50) * 0.2), 0, 100));
}

/** Pressekonferenz-Schlagzeile als Medien-Post */
export function socialPress(s: GameState, headline: string) {
  const rng = new Rng(s.day * 7919 + headline.length);
  push(s, { author: pick(rng, ['Basketball-Magazin', 'Sportreporter', 'Lokalzeitung']), handle: '@presse', kind: 'press', text: `${s.gmName}: ${headline}`, likes: likes(s, rng, 0.08), mood: 0 });
}

export const GM_POSTS = [
  { id: 'thanks', label: 'Danke an die Fans', text: (s: GameState) => `Danke für eure Unterstützung! Ohne euch wäre ${s.teams[s.userTeamId].name} nichts. `, fans: 3 },
  { id: 'call', label: 'Zum nächsten Heimspiel aufrufen', text: () => 'Nächstes Heimspiel: Macht die Halle voll, wir brauchen euch! ', fans: 2 },
  { id: 'calm', label: 'Ruhe bewahren', text: () => 'Es läuft nicht alles rund. Wir arbeiten jeden Tag daran. Gemeinsam schaffen wir das.', fans: 1 },
] as const;

/** Eigener Post des GM (einmal pro Woche) */
export function gmPost(s: GameState, id: string): string {
  const so = socialOf(s); const t = s.teams[s.userTeamId];
  if (so.lastGmPost !== undefined && s.day - so.lastGmPost < 7) return 'Nur ein Post pro Woche, sonst nervt es.';
  const p = GM_POSTS.find(x => x.id === id); if (!p) return '';
  const rng = new Rng(s.day * 31 + id.length);
  // Wirkung hängt von der Lage ab: in der Krise wirkt „Danke“ hohl
  const crisis = t.fanMood < 35;
  const d = crisis && id === 'thanks' ? -1 : crisis && id === 'calm' ? 3 : p.fans;
  t.fanMood = clamp(t.fanMood + d, 5, 100);
  so.lastGmPost = s.day;
  push(s, { author: s.gmName, handle: `@gm_${t.abbr.toLowerCase()}`, kind: 'gm', text: p.text(s), likes: likes(s, rng, d > 0 ? 0.3 : 0.1), mood: d > 0 ? 1 : -1 });
  if (d < 0) push(s, { ...fan(rng, t.city), kind: 'fan', text: 'Danke wofür? Liefert erst mal Ergebnisse. ', likes: likes(s, rng, 0.2), mood: -1 });
  return d > 0 ? `Gut angekommen (Fan-Stimmung +${d}).` : 'Kam schlecht an (Fan-Stimmung −1).';
}

const handleOf = (p: { lastName: string; jersey: number }) => `@${p.lastName.toLowerCase().normalize('NFD').replace(/[^a-z]/g, '')}${p.jersey}`;

/** Täglich: Reaktionen auf Neuzugänge, Abgänge und Verletzungen im eigenen Kader */
export function socialDaily(s: GameState) {
  const so = socialOf(s); const t = s.teams[s.userTeamId];
  const ps = teamPlayers(s, t.id).filter(p => !p.youth);
  const ids = ps.map(p => p.id);
  const hurt = ps.filter(p => p.injury && (p.injury.daysOut ?? 0) >= 7).map(p => p.id);
  if (!so.roster || so.team !== t.id) { so.roster = ids; so.hurt = hurt; so.team = t.id; return; }
  const rng = new Rng(s.day * 4099 + ids.length);
  const f = () => fan(rng, t.city);
  const avg = ps.reduce((a, p) => a + p.ovr, 0) / Math.max(1, ps.length);
  for (const id of ids) if (!so.roster.includes(id)) {
    const p = s.players[id]; if (!p) continue;
    const big = p.ovr >= avg + 4;
    push(s, { ...f(), kind: 'fan', text: big ? pick(rng, [`WAS?! ${p.firstName} ${p.lastName} kommt zu uns! `, `${p.lastName} bei ${t.name}! Das ist ein Statement, ${s.gmName}! `]) : p.ovr >= avg - 3 ? pick(rng, [`Willkommen ${p.lastName}! Solide Verstärkung.`, `${p.lastName}? Kannte ich nicht, aber gebt ihm eine Chance.`]) : pick(rng, [`${p.lastName}… wirklich? Das soll uns besser machen? `, `Kaderfüller. Hoffentlich nur für die Breite.`]), likes: likes(s, rng, big ? 0.4 : 0.08), mood: big ? 1 : p.ovr >= avg - 3 ? 0 : -1 });
    push(s, { author: `${p.firstName} ${p.lastName}`, handle: handleOf(p), kind: 'player', playerId: p.id, text: pick(rng, [`Neues Kapitel. Bereit für ${teamShort(t)}! `, `Stolz, jetzt für ${t.name} zu spielen. Lasst uns was aufbauen! `]), likes: likes(s, rng, big ? 0.5 : 0.15), mood: 1 });
    if (big) t.fanMood = clamp(t.fanMood + 2, 5, 100);
  }
  for (const id of so.roster) if (!ids.includes(id)) {
    const p = s.players[id]; if (!p) continue;
    const star = p.ovr >= avg + 4; const now = p.teamId ? s.teams[p.teamId] : null;
    push(s, { ...f(), kind: 'fan', text: star ? pick(rng, [`${p.lastName} weg?! Ich verstehe diesen Klub nicht mehr. `, `Ohne ${p.lastName} wird das eine lange Saison. Hoffentlich weißt du, was du tust, ${s.gmName}.`]) : pick(rng, [`Danke für alles, ${p.lastName}! `, `Tschüss ${p.lastName}, alles Gute${now ? ` in ${teamShort(now)}` : ''}.`]), likes: likes(s, rng, star ? 0.3 : 0.05), mood: star ? -1 : 0 });
    if (rng.next() < 0.7) push(s, { author: `${p.firstName} ${p.lastName}`, handle: handleOf(p), kind: 'player', playerId: p.id, text: now ? `Danke ${teamShort(t)} für alles. Jetzt geht es für mich nach ${teamShort(now)}. ` : `Danke ${teamShort(t)}. Was als Nächstes kommt, seht ihr bald.`, likes: likes(s, rng, 0.2), mood: 0 });
    if (star) t.fanMood = clamp(t.fanMood - 3, 5, 100);
  }
  for (const id of hurt) if (!(so.hurt ?? []).includes(id)) {
    const p = s.players[id]; if (!p || !p.injury) continue;
    push(s, { ...f(), kind: 'fan', text: pick(rng, [`Oh nein, ${p.lastName} fällt aus (${p.injury.name}). Gute Besserung! `, `${p.lastName} verletzt… ausgerechnet jetzt. `]), likes: likes(s, rng, 0.1), mood: -1 });
    if (rng.next() < 0.6) push(s, { author: `${p.firstName} ${p.lastName}`, handle: handleOf(p), kind: 'player', playerId: p.id, text: pick(rng, ['Rückschlag, aber ich komme stärker zurück. ', 'Danke für die vielen Nachrichten. Reha startet morgen.']), likes: likes(s, rng, 0.25), mood: 0 });
  }
  so.roster = ids; so.hurt = hurt;
}

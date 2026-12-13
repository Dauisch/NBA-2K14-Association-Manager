import { teamName } from './state';
// Auf- und Abstieg: Die Letzten der BBL und der nationalen Ligen steigen ab, fiktive Aufsteiger aus der zweiten Liga übernehmen den Platz.
// Technisch wird der Absteiger-Eintrag zum Aufsteiger umgebaut (gleiche Team-ID), damit keine Verweise ins Leere zeigen.
// Die Spieler des Absteigers werden vereinslos; der Aufsteiger bekommt einen neuen, schwächeren Kader. Absteiger wandern in den
// Pool der zweiten Liga und können später wieder aufsteigen.
import { generateRoster, LEAGUE_BASE } from '../data/roster';
import { generatePlayer } from '../data/generate';
import { fixGeneratedRoster } from './foreign';
import { Rng, clamp } from '../engine/rng';
import type { LeagueId, Team } from '../engine/types';
import { salaryFor } from './create';
import { nameIndex, uniqueName } from './names';
import { addMessage, addNews, standings } from './season';
import type { GameState } from './state';

/** Absteiger je Liga (Stand 2025/26; Annahmen in Offene_Fragen.md) */
export const RELEGATION: Partial<Record<LeagueId, number>> = { BBL: 2, ACB: 2, BSL: 2, GBL: 1, ABA: 1, LKL: 1, LBA: 1, LNB: 2, ISR: 1 };

export interface LowerClub { city: string; name: string; market: number }

/** Fiktive Klubs der zweiten Ligen (ProA, Primera FEB, TBL, …) */
const SECOND: Partial<Record<LeagueId, LowerClub[]>> = {
  BBL: [{ city: 'Nürnberg', name: 'Lebkuchen', market: 2 }, { city: 'Karlsruhe', name: 'Fächerstädter', market: 2 }, { city: 'Bremerhaven', name: 'Seefahrer', market: 1 },
    { city: 'Kirchheim', name: 'Teckburg', market: 1 }, { city: 'Paderborn', name: 'Domstädter', market: 1 }, { city: 'Düsseldorf', name: 'Rheinturm', market: 2 }, { city: 'Leipzig', name: 'Messestädter', market: 2 }],
  ACB: [{ city: 'Oviedo', name: 'Asturier', market: 1 }, { city: 'Burgos', name: 'Kathedrale', market: 1 }, { city: 'Palma', name: 'Inselkönige', market: 2 }, { city: 'Valladolid', name: 'Kastilier', market: 2 }],
  BSL: [{ city: 'Konya', name: 'Derwische', market: 2 }, { city: 'Trabzon', name: 'Schwarzmeer', market: 2 }, { city: 'Samsun', name: 'Tabak', market: 1 }, { city: 'Eskişehir', name: 'Meerschaum', market: 1 }],
  GBL: [{ city: 'Patras', name: 'Karneval', market: 2 }, { city: 'Heraklion', name: 'Minoer', market: 2 }, { city: 'Kavala', name: 'Hafenlichter', market: 1 }],
  ABA: [{ city: 'Sarajevo', name: 'Bascarsija', market: 2 }, { city: 'Skopje', name: 'Vardar', market: 1 }, { city: 'Novi Sad', name: 'Festung', market: 1 }],
  LKL: [{ city: 'Marijampolė', name: 'Sūduva', market: 1 }, { city: 'Telšiai', name: 'Žemaičiai', market: 1 }],
  LBA: [{ city: 'Bologna', name: 'Portici', market: 2 }, { city: 'Pesaro', name: 'Adriaküste', market: 1 }, { city: 'Rimini', name: 'Strandbäder', market: 1 }, { city: 'Verona', name: 'Arena', market: 2 }],
  LNB: [{ city: 'Rouen', name: 'Normannen', market: 1 }, { city: 'Orléans', name: 'Jungfrau', market: 1 }, { city: 'Nantes', name: 'Herzöge', market: 2 }, { city: 'Antibes', name: 'Riviera', market: 1 }],
  ISR: [{ city: 'Ashdod', name: 'Leuchtfeuer', market: 1 }, { city: 'Kiryat Gat', name: 'Weinpresse', market: 1 }, { city: 'Nahariya', name: 'Grenzland', market: 1 }],
};

const PALETTE: [string, string][] = [['#2b5d34', '#f4e3b1'], ['#3a3f8f', '#ffffff'], ['#a4343a', '#f1c400'], ['#1f2a44', '#c8a05a'], ['#00788c', '#ffffff'], ['#6d2077', '#ffffff'], ['#d45d00', '#1f1f1f']];
const slug = (x: string) => x.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z]/g, '');

/** Teams einer Liga, die absteigen können: echte Mitglieder, nicht die EuroLeague-Clubs mit Doppelbelastung */
function candidates(s: GameState, lg: LeagueId): Team[] {
  return standings(s, lg).map(r => r.team).filter(t => t.leagueId === lg);
}

/** Zum Saisonende (enterOffseason): Abstieg der Letzten, Aufsteiger übernehmen. Steigt das Team des Nutzers ab, wird der GM entlassen (Luis 10.12.): jobMarket wertet board.relegated aus. */
export function relegationTick(s: GameState) {
  const rng = new Rng(s.rng ^ (s.season * 7919));
  s.lowerTier ??= {};
  const idx = nameIndex(s);
  for (const [lgId, n] of Object.entries(RELEGATION) as [LeagueId, number][]) {
    const lg = s.leagues[lgId];
    if (!lg || lg.phase !== 'done') continue;
    const ranked = candidates(s, lgId);
    if (ranked.length < 10) continue;
    const down: Team[] = ranked.slice(-n).reverse(); // Letzter zuerst
    const userDown = down.find(t => t.id === s.userTeamId);
    const userName = userDown ? `${teamName(userDown)}` : '';
    const pool = [...(s.lowerTier[lgId] ?? []), ...(SECOND[lgId] ?? [])];
    const used = new Set(Object.values(s.teams).map(t => `${t.city}|${t.name}`));
    const free = pool.filter((c, i) => !used.has(`${c.city}|${c.name}`) && pool.findIndex(x => x.city === c.city && x.name === c.name) === i);
    const ups: string[] = [], downs: string[] = [];
    for (const t of down) {
      const up = free.splice(rng.int(0, Math.max(0, free.length - 1)), 1)[0];
      if (!up) break;
      downs.push(`${teamName(t)}`);
      s.lowerTier[lgId] = [...(s.lowerTier[lgId] ?? []).filter(c => !(c.city === up.city && c.name === up.name)), { city: t.city, name: t.name, market: t.market }].slice(-8);
      promote(s, t, up, rng, idx);
      ups.push(`${teamName(up)}`);
    }
    if (!downs.length) continue;
    const mine = s.teams[s.userTeamId].leagueId === lgId || s.teams[s.userTeamId].domestic === lgId;
    if (userDown && downs.includes(userName)) { s.board.relegated = s.season; s.board.relegatedFrom = userName; }
    addNews(s, { league: lgId, icon: '⬇', text: `${lg.name}: ${downs.join(' und ')} ${downs.length > 1 ? 'steigen' : 'steigt'} ab, ${ups.join(' und ')} ${ups.length > 1 ? 'kommen' : 'kommt'} aus der zweiten Liga.` });
    if (mine) addMessage(s, { from: lg.name, subject: `Auf- und Abstieg in der ${lg.name}`, kind: 'info',
      body: `Absteiger: ${downs.join(', ')}. Neu in der Liga: ${ups.join(', ')}.` });
  }
}

function promote(s: GameState, t: Team, up: LowerClub, rng: Rng, idx: ReturnType<typeof nameIndex>) {
  const lg = s.leagues[t.leagueId];
  // alter Kader wird vereinslos
  for (const p of Object.values(s.players)) if (p.teamId === t.id) { p.teamId = null; p.contract = null; p.role = undefined; p.transferListed = false; p.youth = undefined; }
  const usedAbbr = new Set(Object.values(s.teams).filter(x => x.id !== t.id).map(x => x.abbr));
  const letters = slug(up.city);
  let abbr = letters.slice(0, 3);
  for (let i = 3; usedAbbr.has(abbr) && i < letters.length; i++) abbr = letters.slice(0, 2) + letters[i];
  if (usedAbbr.has(abbr)) abbr = letters.slice(0, 2) + slug(up.name)[0];
  Object.assign(t, { city: up.city, name: up.name, full: undefined, abbr, market: up.market, arena: `${up.city} ${up.market >= 2 ? 'Arena' : 'Sporthalle'}`,
    colors: PALETTE[rng.int(0, PALETTE.length - 1)], prestige: Math.round(clamp(38 + up.market * 4 + rng.int(-4, 4), 10, 99)), fanMood: 70 });
  delete t.naming; delete t.captain; delete t.retiredJerseys; delete t.sysFam; delete t.dead;
  const roster = fixGeneratedRoster(generateRoster(t.leagueId, -1.2 + rng.normal(0, 1), s.season + 1, rng, 13), t.leagueId, s.season + 1, rng);
  let payroll = 0;
  for (const p of roster) {
    p.teamId = t.id;
    p.contract = { salary: Math.round(salaryFor(p.ovr, t.leagueId, lg) * rng.range(0.75, 1.05) / 10000) * 10000, expires: s.season + 1 + rng.int(0, 2) };
    payroll += p.contract.salary;
    p.fitness = 100; p.morale = rng.int(60, 85);
    p.history.push({ season: s.season, ovr: p.ovr, pot: p.hidden.potential, teamId: t.id });
    s.players[p.id] = p; uniqueName(p, idx, rng);
  }
  for (let i = 0; i < 2; i++) {
    const y = generatePlayer({ ovr: (LEAGUE_BASE[t.leagueId] ?? 55) - 16 + rng.int(-3, 3), age: rng.int(16, 18), league: t.leagueId, season: s.season + 1 }, rng);
    y.teamId = t.id; y.youth = true; y.contract = { salary: lg.minSalary * 0.3, expires: s.season + 3 }; y.jersey = 60 + i;
    y.history.push({ season: s.season, ovr: y.ovr, pot: y.hidden.potential, teamId: t.id });
    s.players[y.id] = y; uniqueName(y, idx, rng);
  }
  t.finances = { ...t.finances, budget: Math.round(payroll * 1.15), cash: Math.round(payroll * 0.2) };
}

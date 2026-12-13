// Generator für fiktive Spieler und Staff.
import type { Coach, DevType, Hidden, Player, Pos, Ratings, RatingKey } from '../engine/types';
import { Rng, clamp } from '../engine/rng';
import { refreshPlayer, posRating } from '../engine/ratings';
import { NAMES } from './names';

let idCounter = 0;
/** Neues Spiel: ID-Zähler zurücksetzen, damit gleicher Seed gleiche IDs ergibt */
export function resetIds() { idCounter = 0; }
export const newId = (prefix: string, rng: Rng) => `${prefix}${(++idCounter).toString(36)}${rng.int(0, 1e6).toString(36)}`;

const H_MEAN: Record<Pos, number> = { PG: 189, SG: 196, SF: 201, PF: 206, C: 211 };

// Attribut-Profile je Position: Offset zum Grundniveau
const PROFILE: Record<Pos, Partial<Record<RatingKey, number>>> = {
  PG: { three: 4, mid: 3, ft: 6, handle: 12, pass: 12, vision: 12, speedBall: 10, perD: 3, intD: -18, block: -20, oreb: -18, dreb: -12, boxOut: -12, speed: 10, agility: 10, strength: -12, post: -20, dunk: -10, steal: 4 },
  SG: { three: 12, mid: 9, ft: 6, handle: 1, pass: -5, vision: -5, speedBall: 4, perD: 6, intD: -12, block: -12, oreb: -10, dreb: -7, boxOut: -8, speed: 5, agility: 5, strength: -4, post: -15, steal: 3, iq: -3 },
  SF: { three: 2, mid: 2, handle: -8, pass: -7, vision: -7, speedBall: -4, perD: 5, intD: 1, block: 0, oreb: 2, dreb: 4, boxOut: 2, strength: 4, post: -3, dunk: 5, close: 3, vertical: 4, speed: -2, agility: -2, iq: -4 },
  PF: { three: -3, mid: -2, ft: -4, handle: -10, pass: -6, vision: -8, speedBall: -8, perD: -3, intD: 7, block: 6, oreb: 8, dreb: 9, boxOut: 8, speed: -5, agility: -5, strength: 9, post: 5, dunk: 5 },
  C: { three: -12, mid: -6, ft: -10, handle: -18, pass: -8, vision: -10, speedBall: -16, perD: -10, intD: 14, block: 14, oreb: 14, dreb: 14, boxOut: 14, speed: -12, agility: -12, strength: 14, post: 10, dunk: 9, close: 4 },
};
const ALL_KEYS: RatingKey[] = ['three', 'mid', 'ft', 'shotIQ', 'close', 'dunk', 'post', 'drawFoul', 'handle', 'pass', 'vision', 'speedBall', 'perD', 'intD', 'steal', 'block', 'helpD', 'oreb', 'dreb', 'boxOut', 'speed', 'agility', 'strength', 'vertical', 'stamina', 'iq', 'clutch', 'consistency', 'composure', 'leadership', 'teamwork', 'workEthic'];
const MENTAL: RatingKey[] = ['clutch', 'consistency', 'composure', 'leadership', 'teamwork', 'workEthic'];

export const NAT_POOL: Record<string, [string, number][]> = {
  NBA: [['USA', 72], ['CAN', 5], ['FRA', 4], ['GER', 3], ['SRB', 2], ['AUS', 3], ['NGA', 2], ['CMR', 2], ['ESP', 1], ['GRE', 1], ['LTU', 1], ['SLO', 1], ['CRO', 1], ['TUR', 1], ['LAT', 1]],
  EL: [['USA', 32], ['ESP', 7], ['SRB', 8], ['GRE', 7], ['TUR', 6], ['FRA', 7], ['LTU', 5], ['ITA', 5], ['GER', 5], ['ISR', 3], ['CRO', 2], ['MNE', 2], ['SLO', 2], ['ARG', 2], ['NGA', 2], ['LAT', 2], ['DOM', 1], ['BRA', 1], ['CZE', 1]],
  ACB: [['ESP', 42], ['USA', 30], ['ARG', 4], ['FRA', 3], ['SRB', 3], ['LTU', 3], ['CRO', 2], ['DOM', 2], ['BRA', 2], ['LAT', 2], ['NGA', 2], ['SLO', 2]],
  BSL: [['TUR', 45], ['USA', 35], ['SRB', 4], ['GRE', 2], ['LTU', 2], ['CRO', 2], ['NGA', 2], ['FRA', 2], ['MNE', 2], ['LAT', 2]],
  GBL: [['GRE', 52], ['USA', 34], ['SRB', 3], ['CRO', 2], ['NGA', 2], ['LTU', 2], ['MNE', 2], ['FRA', 2]],
  ABA: [['SRB', 30], ['CRO', 15], ['SLO', 12], ['MNE', 10], ['USA', 25], ['GRE', 2], ['LTU', 2], ['FRA', 2], ['NGA', 2]],
  LKL: [['LTU', 60], ['USA', 28], ['LAT', 5], ['POL', 2], ['CZE', 2], ['FIN', 2], ['SRB', 1]],
  LBA: [['ITA', 45], ['USA', 38], ['SRB', 3], ['CRO', 2], ['SLO', 2], ['ARG', 3], ['FRA', 2], ['NGA', 2], ['LTU', 2], ['GRE', 1]],
  LNB: [['FRA', 50], ['USA', 32], ['CMR', 4], ['BEL', 3], ['NGA', 3], ['CAN', 2], ['SRB', 2], ['CRO', 2], ['LTU', 2]],
  ISR: [['ISR', 45], ['USA', 42], ['SRB', 3], ['CRO', 2], ['GRE', 2], ['LTU', 2], ['NGA', 2], ['FRA', 2]],
  BBL: [['GER', 45], ['USA', 38], ['CAN', 3], ['FIN', 2], ['LTU', 2], ['LAT', 2], ['POL', 2], ['CZE', 2], ['BEL', 2], ['CRO', 1], ['SRB', 1]],
};

export function pickNat(league: string, rng: Rng): string {
  const pool = NAT_POOL[league] ?? NAT_POOL.NBA;
  return rng.weighted(pool.map(p => p[0]), pool.map(p => p[1]));
}

function devType(rng: Rng): DevType {
  return rng.weighted<DevType>(['normal', 'early', 'late', 'durable', 'earlyDecline', 'volatile'], [55, 15, 12, 8, 7, 3]);
}

/** Stauchung des Potenzials oberhalb des Knicks (Weltklasse bleibt selten); auch im Draft verwendet */
export const POT = { knee: 76, k: 1 };
export const squashPot = (raw: number) => raw > POT.knee ? POT.knee + (raw - POT.knee) * POT.k : raw;

export interface GenOpts { pos?: Pos; ovr: number; age: number; nat?: string; league?: string; season: number; pot?: number; heightCm?: number; arch?: Archetype }

/** Spielertypen für echte Stars: verschieben das Attributprofil (vor dem Skalieren auf die OVR) */
export const ARCHETYPES = {
  heliocentric: { speed: -32, agility: -20, vertical: -26, perD: -20, block: -14, dunk: -12, steal: -4, handle: 6, pass: 8, vision: 8, post: 6, iq: 6, drawFoul: 6, shotIQ: 4 },
  bigPlaymaker: { speed: -28, agility: -24, vertical: -30, perD: -20, block: -26, dunk: -28, pass: 14, vision: 16, post: 8, iq: 10, three: 4, close: 6 },
  slasher: { three: -22, mid: -12, ft: -10, dunk: 10, close: 8, vertical: 8, speed: 6, strength: 6, drawFoul: 6 },
  shooter: { three: 14, mid: 6, ft: 8, shotIQ: 6, dunk: -18, strength: -14, block: -16, post: -14, intD: -10 },
  scorer: { mid: 10, shotIQ: 6, drawFoul: 6, close: 4, perD: -4, pass: -2 },
  unicorn: { block: 14, intD: 8, three: 6, handle: 4, strength: -12, oreb: -4 },
  rimBig: { three: -30, mid: -18, ft: -14, handle: -14, pass: -8, vision: -8, block: 8, dunk: 10, oreb: 8, intD: 6, close: 6 },
  twoWayWing: { perD: 8, speed: 6, vertical: 8, dunk: 6, steal: 4, pass: -4 },
  threeAndD: { perD: 10, steal: 6, three: 6, helpD: 4, handle: -14, pass: -12, vision: -12, close: -6, drawFoul: -10 },
  floorGeneral: { pass: 10, vision: 10, handle: 6, iq: 4, perD: -12, strength: -16, dunk: -14, block: -14, intD: -10 },
  powerForward: { strength: 8, post: 8, dreb: 6, close: 4, three: -6, speed: -4 },
} as const satisfies Record<string, Partial<Record<RatingKey, number>>>;
export type Archetype = keyof typeof ARCHETYPES;

export function generatePlayer(o: GenOpts, rng: Rng): Player {
  const pos = o.pos ?? rng.pick<Pos>(['PG', 'SG', 'SF', 'PF', 'C']);
  const nat = o.nat ?? pickNat(o.league ?? 'NBA', rng);
  const names = NAMES[nat] ?? NAMES.USA;
  const height = o.heightCm ?? Math.round(clamp(rng.normal(H_MEAN[pos], 4.2), 175, 226));
  const wingspan = Math.round(height + rng.normal(6, 5));
  const weight = Math.round(clamp((height - 100) * rng.range(0.9, 1.08) + (pos === 'C' ? 6 : 0), 72, 140));
  const prof = PROFILE[pos];
  // Spezialisierungs-Schwerpunkte für Persönlichkeit des Spielprofils
  const spec: Partial<Record<RatingKey, number>> = {};
  const specialties = rng.int(1, 3);
  for (let i = 0; i < specialties; i++) spec[rng.pick(ALL_KEYS.filter(k => !MENTAL.includes(k)))] = rng.range(5, 14);
  const r = {} as Ratings;
  const base = o.ovr;
  for (const k of ALL_KEYS) {
    const sd = MENTAL.includes(k) ? 13 : 7;
    const mBase = MENTAL.includes(k) ? 58 + (base - 60) * 0.3 : base;
    const bias = o.arch ? (ARCHETYPES[o.arch] as Partial<Record<RatingKey, number>>)[k] ?? 0 : 0;
    r[k] = mBase + (prof[k] ?? 0) + (o.arch ? bias : spec[k] ?? 0) + rng.normal(0, o.arch ? sd * 0.6 : sd);
  }
  // Mental steigt mit Alter
  r.iq += (o.age - 25) * 0.8; r.composure += (o.age - 25) * 0.6;
  // Athletik fällt ab ~30
  if (o.age > 30) for (const k of ['speed', 'agility', 'vertical'] as RatingKey[]) r[k] -= (o.age - 30) * 2;
  // Auf Ziel-OVR skalieren
  const tmp: Player = blank(pos, height, weight, wingspan, r);
  for (let it = 0; it < 12; it++) {
    let ovr = posRating(clampAll(r), height, pos);
    const diff = o.ovr - ovr;
    if (Math.abs(diff) < 0.6) break;
    // Spielertyp: Schwächen wachsen beim Skalieren nur zu 30 % mit
    for (const k of ALL_KEYS) if (!MENTAL.includes(k)) r[k] += o.arch && ((ARCHETYPES[o.arch] as Partial<Record<RatingKey, number>>)[k] ?? 0) < 0 ? diff * 0.3 : diff;
  }
  clampAll(r, true);
  const hidden = genHidden(rng);
  const age = o.age;
  const p: Player = {
    ...tmp,
    id: newId('p', rng),
    firstName: rng.pick(names.first), lastName: rng.pick(names.last), nat,
    born: o.season - age,
    hand: rng.chance(0.12) ? 'L' : 'R',
    ratings: r, hidden,
  };
  refreshPlayer(p);
  // Potenzial: junge Spieler mit Luft nach oben
  const growth = age <= 19 ? rng.range(6, 22) : age <= 22 ? rng.range(3, 15) : age <= 25 ? rng.range(0, 8) : age <= 28 ? rng.range(0, 3) : 0;
  // Weltklasse-Potenzial ist selten: oberhalb von 84 gestaucht (sonst wachsen in wenigen Saisons 15 NBA-Spieler auf 90+, real sind es 3–5)
  const raw = p.ovr + growth * (hidden.devType === 'late' ? 1.1 : 1);
  // Wer schon sehr gut und jung ist (z. B. echte Jungstars), behält mindestens die Hälfte seines Wachstums
  hidden.potential = Math.round(clamp(o.pot ?? Math.max(squashPot(raw), p.ovr + growth * 0.5), p.ovr, 99));
  p.history = [];
  return p;
}

function genHidden(rng: Rng): Hidden {
  const v = () => Math.round(clamp(rng.normal(55, 17), 1, 99));
  return {
    potential: 0, devType: devType(rng),
    injuryProne: v(), professionalism: v(), ambition: v(), loyalty: v(), temperament: v(), ego: v(),
    adaptability: v(), durability: v(), determination: v(), coachability: v(),
  };
}

function clampAll(r: Ratings, round = false): Ratings {
  for (const k of ALL_KEYS) { r[k] = clamp(r[k], 15, 99); if (round) r[k] = Math.round(r[k]); }
  return r;
}

function blank(pos: Pos, heightCm: number, weightKg: number, wingspanCm: number, ratings: Ratings): Player {
  return {
    id: '', firstName: '', lastName: '', nat: 'USA', born: 2000, heightCm, weightKg, wingspanCm, hand: 'R', ratings,
    hidden: { potential: 0, devType: 'normal', injuryProne: 50, professionalism: 50, ambition: 50, loyalty: 50, temperament: 50, ego: 50, adaptability: 50, durability: 50, determination: 50, coachability: 50 },
    pos, ovr: 0, teamId: null, contract: null, jersey: 0, morale: 70, fitness: 100, form: 0, injury: null,
    stats: [], history: [], lastGames: [], promises: [],
  };
}

const COACH_FIRST = ['Mike', 'Steve', 'Erik', 'Tom', 'Rick', 'Pablo', 'Dimitris', 'Andrea', 'Luca', 'Jens', 'Frank', 'Henrik', 'Ivan', 'Georgios', 'Dirk', 'Pedro', 'Chris', 'Walter', 'Bernd', 'Marko', 'Paolo', 'Javier', 'Gary', 'Neil', 'Ralf', 'Oliver', 'Dragan', 'Sven', 'Hank', 'Lou'];
const COACH_LAST = ['Mahler', 'Lenz', 'Messing', 'Alvarez', 'Hollins', 'Brandt', 'Fischer', 'Wörner', 'Lindqvist', 'Peterson', 'Calloway', 'Harwood', 'Stengel', 'Kowarsch', 'Tiedemann', 'Moretti', 'Delacroix', 'Varga', 'Hallgren', 'Weatherby', 'Castellano', 'Brückner', 'Sandoval', 'Rautenberg', 'McAllister', 'Petridis', 'Langhoff', 'Duvall', 'Sørensen', 'Breithaupt'];

/** Trainername passend zur Nationalität (sonst die allgemeine Trainer-Namensliste) */
function coachName(rng: Rng, nat: string) {
  const pool = NAMES[nat];
  return pool && nat !== 'GER' ? { name: `${rng.pick(pool.first)} ${rng.pick(pool.last)}`, nat } : { name: `${rng.pick(COACH_FIRST)} ${rng.pick(COACH_LAST)}`, nat };
}

export function generateCoach(role: Coach['role'], season: number, rng: Rng, quality = 55, nat0?: string): Coach {
  const r = () => Math.round(clamp(rng.normal(quality, 13), 15, 98));
  const tactical = r(), adjust = r(), manMgmt = r(), development = r();
  const rating = Math.round((tactical * 0.35 + adjust * 0.3 + manMgmt * 0.2 + development * 0.15));
  return {
    id: newId('c', rng), ...coachName(rng, nat0 ?? rng.pick(['USA', 'GER', 'ESP', 'SRB', 'GRE', 'ITA', 'FRA', 'LTU', 'TUR'])),
    age: rng.int(34, 68), rating, tactical, adjust, manMgmt, development,
    style: rng.pick(['veterans', 'youth', 'defense', 'offense', 'balanced']),
    salary: 0, expires: season + rng.int(1, 3), teamId: null, role,
  };
}

export const stars = (rating: number) => Math.max(1, Math.min(5, Math.ceil(rating / 20)));

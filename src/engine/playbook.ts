// Taktik-Tiefe: Angriffssysteme, Spielzüge (Play Types), Pick-and-Roll-Verteidigung, Zonen, Help-Defense.
// Grundlage: Synergy-Play-Types der NBA (Transition, PnR Ball Handler, Roll Man, Isolation, Post-up, Spot-up,
// Cut, Off Screen, Handoff, Putback) und gängige Coverages (Drop, Hedge, Blitz, Switch, Ice).
// Alles wirkt relativ zum Liga-Schnitt, damit die Ligastatistiken realistisch bleiben.
import type { Player, Tactics } from './types';
import type { Skills, LeagueContext } from './skills';
import type { Ruleset } from './types';

export type Act = 'pnr' | 'roll' | 'iso' | 'post' | 'spot' | 'cut' | 'offscreen' | 'handoff';
export const ACTS: Act[] = ['pnr', 'roll', 'iso', 'post', 'spot', 'cut', 'offscreen', 'handoff'];
export const ACT_NAMES: Record<Act | 'trans' | 'putback', string> = {
  pnr: 'Pick & Roll (Ballführer)', roll: 'Pick & Roll (Abroller/Pop)', iso: 'Isolation', post: 'Post-up', spot: 'Spot-up', cut: 'Cuts',
  offscreen: 'Blöcke abseits des Balls', handoff: 'Handoff (DHO)', trans: 'Fastbreak', putback: 'Putback',
};

export type OffSystem = 'auto' | 'balanced' | 'pnr' | 'motion' | 'princeton' | 'horns' | 'fiveout' | 'post' | 'iso';
export type PnrCoverage = 'drop' | 'hedge' | 'blitz' | 'switch' | 'ice';
export type DefScheme = 'man' | 'switch' | 'zone' | 'zone32' | 'zone131';
export type HelpD = 'packline' | 'normal' | 'deny';
export type Depth = 'short' | 'normal' | 'deep';

export const SYSTEMS: { id: Exclude<OffSystem, 'auto'>; name: string; desc: string; needs: string }[] = [
  { id: 'balanced', name: 'Ausgewogen', desc: 'Mischung aus allem, keine klare Handschrift. Solide mit jedem Kader, aber ohne Stärken zu betonen.', needs: 'nichts Besonderes' },
  { id: 'pnr', name: 'Spread Pick & Roll', desc: 'Ein Ballführer greift über das Pick & Roll an, vier Spieler sorgen für Platz. Moderner Standard in NBA und EuroLeague.', needs: 'kreativer Ballführer (Dribbling, Passen), abrollender oder werfender Big, Schützen' },
  { id: 'motion', name: 'Motion', desc: 'Ballbewegung, Blöcke abseits des Balls, Handoffs und Cuts. Wer offen ist, wirft.', needs: 'Spielverständnis und Teamwork bei allen fünf, gute Passer, mehrere Schützen' },
  { id: 'princeton', name: 'Princeton', desc: 'Langsamer, geduldiger Angriff über den High Post, viele Backdoor-Cuts. Gut gegen athletischere Gegner und Ball-Deny-Verteidigung.', needs: 'passender Big am High Post, cleveres Cutten, alle fünf sollten werfen und passen können' },
  { id: 'horns', name: 'Horns', desc: 'Zwei Bigs an den Ellbogen: Pick & Roll, High-Low-Pässe und Post-Optionen aus einer Aufstellung.', needs: 'zwei vielseitige Bigs (Passen, Mitteldistanz oder Abrollen), ein guter Ballführer' },
  { id: 'fiveout', name: '5-Out', desc: 'Alle fünf außerhalb der Dreierlinie, Drives und Kick-outs, viele Dreier.', needs: 'fünf Schützen inklusive Center, Drive-Spieler' },
  { id: 'post', name: 'Inside-Out (Post-up)', desc: 'Ball in den Post, Doppeln erzwingen, Kick-out zum offenen Schützen.', needs: 'starker Post-Scorer (Post, Nahdistanz, Größe), Schützen drumherum' },
  { id: 'iso', name: 'Heliozentrisch (Isolation)', desc: 'Der Star bekommt den Ball und erzeugt seinen Wurf selbst. Hohe Last für einen Spieler, wenig Assists.', needs: 'ein Elite-Scorer mit viel Kreativität, Schützen in den Ecken' },
];
export const COVERAGES: { id: PnrCoverage; name: string; desc: string; needs: string }[] = [
  { id: 'drop', name: 'Drop', desc: 'Der Big bleibt tief und schützt den Korb. Gibt Pull-up-Würfe aus der Mitteldistanz und (bei guten Werfern) Dreier frei.', needs: 'Rim Protector auf der 5' },
  { id: 'hedge', name: 'Hedge / Show', desc: 'Der Big tritt kurz heraus und stoppt den Ballführer, dann zurück. Verlangt Beweglichkeit, sonst rollt der Screener frei.', needs: 'beweglicher Big' },
  { id: 'blitz', name: 'Blitz (Trap)', desc: 'Doppeln am Block: nimmt dem Star den Ball weg, erzeugt Ballverluste, gibt dafür 4-gegen-3 hinten frei.', needs: 'schnelle Rotationen, lange Arme; stark gegen Star-Guards, schwach gegen gute Passer' },
  { id: 'switch', name: 'Switch', desc: 'Übernehmen: kein freier Moment für den Ballführer, aber Mismatches (Big gegen Guard, Guard gegen Big).', needs: 'vielseitige, gleich große Verteidiger' },
  { id: 'ice', name: 'Ice / Down', desc: 'Seitliches Pick & Roll wird zur Grundlinie gelenkt, weg von der Mitte. Gibt lange Zweier frei.', needs: 'disziplinierte Guards, beweglicher Big' },
];
export const SCHEMES: { id: DefScheme; name: string; desc: string }[] = [
  { id: 'man', name: 'Mann-Mann', desc: 'Standard. Jeder hat seinen Gegenspieler, die Pick-and-Roll-Verteidigung entscheidet viel.' },
  { id: 'switch', name: 'Switch Everything', desc: 'Alles wird übernommen. Stark gegen Blöcke abseits des Balls und Handoffs, anfällig für Mismatch-Isolationen und Post-ups.' },
  { id: 'zone', name: '2-3-Zone', desc: 'Schützt die Zone und den Korb, gibt Dreier (vor allem aus der Ecke) und Offensivrebounds frei. Unter FIBA-Regeln stärker (kein Defensive Three Seconds).' },
  { id: 'zone32', name: '3-2-Zone', desc: 'Druck auf die Flügel und den Dreier von oben, dafür offen im Lowpost und an der Grundlinie.' },
  { id: 'zone131', name: '1-3-1-Zone', desc: 'Fallen an der Seitenlinie, viele Ballverluste, aber offene Ecken und Rebound-Probleme.' },
];

// Basis-Mischung der Halbfeld-Aktionen je System (Summe 1)
const MIX: Record<Exclude<OffSystem, 'auto'>, Record<Act, number>> = {
  balanced: { pnr: 0.27, roll: 0.08, iso: 0.09, post: 0.07, spot: 0.25, cut: 0.09, offscreen: 0.07, handoff: 0.08 },
  pnr: { pnr: 0.38, roll: 0.13, iso: 0.06, post: 0.03, spot: 0.24, cut: 0.07, offscreen: 0.04, handoff: 0.05 },
  motion: { pnr: 0.13, roll: 0.04, iso: 0.04, post: 0.05, spot: 0.29, cut: 0.15, offscreen: 0.15, handoff: 0.15 },
  princeton: { pnr: 0.07, roll: 0.03, iso: 0.03, post: 0.14, spot: 0.25, cut: 0.24, offscreen: 0.10, handoff: 0.14 },
  horns: { pnr: 0.30, roll: 0.11, iso: 0.04, post: 0.11, spot: 0.21, cut: 0.10, offscreen: 0.07, handoff: 0.06 },
  fiveout: { pnr: 0.22, roll: 0.05, iso: 0.12, post: 0.02, spot: 0.35, cut: 0.14, offscreen: 0.05, handoff: 0.05 },
  post: { pnr: 0.16, roll: 0.06, iso: 0.07, post: 0.27, spot: 0.28, cut: 0.09, offscreen: 0.04, handoff: 0.03 },
  iso: { pnr: 0.22, roll: 0.05, iso: 0.30, post: 0.08, spot: 0.25, cut: 0.05, offscreen: 0.03, handoff: 0.02 },
};
/** Basis-Ballbesitzdauer je System (Sekunden zusätzlich) */
/** Ausgleich je System, damit bei durchschnittlichem Personal kein System von sich aus überlegen ist (empirisch kalibriert) */
export const SYS_Q: Record<Exclude<OffSystem, 'auto'>, number> = { balanced: 0, pnr: -0.005, motion: -0.013, princeton: -0.05, horns: -0.013, fiveout: -0.028, post: 0.004, iso: 0.037 };
export const SYS_DUR: Record<Exclude<OffSystem, 'auto'>, number> = { balanced: -0.35, pnr: -0.65, motion: 0.75, princeton: 1.85, horns: -0.15, fiveout: -0.95, post: 0.25, iso: -0.15 };

/** Wurfzonen-Gewichte je Aktion: rim, paint, mid, c3, ab3 (werden auf die Ausgewogen-Mischung normiert) */
const ZW_RAW: Record<Act, [number, number, number, number, number]> = {
  pnr: [1.0, 1.3, 1.7, 0.25, 1.15],
  roll: [2.6, 1.3, 0.45, 0.1, 0.45],
  iso: [0.95, 1.25, 1.8, 0.2, 1.0],
  post: [1.15, 2.8, 0.6, 0.05, 0.1],
  spot: [0.35, 0.35, 0.65, 2.7, 1.7],
  cut: [3.6, 1.0, 0.1, 0.05, 0.05],
  offscreen: [0.3, 0.4, 1.6, 1.2, 1.8],
  handoff: [0.9, 0.8, 1.2, 0.6, 1.4],
};
/** Grundqualität (logit) je Aktion: Cuts und Abroller sind die effizientesten Play Types, Isolation und Post-up die ineffizientesten */
const Q_RAW: Record<Act, number> = { pnr: -0.02, roll: 0.12, iso: -0.12, post: -0.06, spot: -0.07, cut: 0.19, offscreen: -0.08, handoff: -0.02 };
const TOV_RAW: Record<Act, number> = { pnr: 0.06, roll: 0.05, iso: -0.15, post: 0.15, spot: -0.2, cut: 0.12, offscreen: -0.05, handoff: 0.05 };
const FOUL_RAW: Record<Act, number> = { pnr: 0.05, roll: 0.12, iso: 0.18, post: 0.28, spot: -0.35, cut: 0.15, offscreen: -0.25, handoff: 0.0 };
const AST_RAW: Record<Act, number> = { pnr: 0.55, roll: 1.35, iso: 0.12, post: 0.3, spot: 1.4, cut: 1.45, offscreen: 1.3, handoff: 1.1 };

function normalize<T extends number | number[]>(raw: Record<Act, T>): Record<Act, T> {
  const base = MIX.balanced;
  if (typeof raw.pnr === 'number') {
    const mean = ACTS.reduce((a, k) => a + base[k] * (raw[k] as number), 0);
    const mult = (raw as Record<Act, number>).pnr > 0 && ACTS.every(k => (raw[k] as number) > 0);
    return Object.fromEntries(ACTS.map(k => [k, mult ? (raw[k] as number) / mean : (raw[k] as number) - mean])) as Record<Act, T>;
  }
  const out = {} as Record<Act, number[]>;
  for (let z = 0; z < 5; z++) { const mean = ACTS.reduce((a, k) => a + base[k] * (raw[k] as number[])[z], 0); for (const k of ACTS) (out[k] ??= [])[z] = (raw[k] as number[])[z] / mean; }
  return out as Record<Act, T>;
}
/** Korrektur: in Aktionen werfen die jeweils passenden Spieler, dadurch gäbe es sonst zu viele Dreier */
const ZCORR = [1.08, 1.05, 1.0, 0.92, 0.93];
export const ZW = Object.fromEntries(Object.entries(normalize(ZW_RAW)).map(([k, v]) => [k, v.map((x, i) => x * ZCORR[i])])) as Record<Act, number[]>;
export const QA = normalize(Q_RAW);
export const TOVA = normalize(TOV_RAW);
export const FOULA = normalize(FOUL_RAW);
export const ASTA = normalize(AST_RAW);

/** Wie gut ein Spieler eine Aktion als Hauptakteur ausführt (Skalenwert wie Skills) */
export function actSkill(a: Act, s: Skills, heightCm: number): number {
  const big = (heightCm - 200) * 0.6;
  switch (a) {
    case 'pnr': return 0.45 * s.create + 0.35 * s.pass + 0.2 * s.ball;
    case 'roll': return Math.max(0.65 * s.rim + 0.35 * s.paint, 0.95 * s.three) + big * 0.5;
    case 'iso': return 0.6 * s.create + 0.2 * Math.max(s.mid, s.three) + 0.2 * s.drawFoul;
    case 'post': return 0.7 * s.paint + 0.3 * s.drawFoul + big * 0.5;
    case 'spot': return s.three;
    case 'cut': return 0.6 * s.rim + 0.4 * s.iq;
    case 'offscreen': return 0.6 * s.three + 0.4 * s.mid;
    case 'handoff': return 0.5 * s.create + 0.5 * s.three;
  }
}
/** Liga-Mittel der Aktions-Skills (aus dem Liga-Kontext) */
export function actCtx(a: Act, c: LeagueContext): number { return actSkill(a, c as unknown as Skills, 200); }

/** Wie gut die Mischung eines Systems zu fünf (bzw. acht) Spielern passt: erwarteter Qualitätsgewinn je Halbfeld-Angriff (logit) */
/** Aufstellungs-Kennzahlen, die für alle Systeme gleich sind (einmal rechnen, dann jedes System billig bewerten) */
function lineupProfile(lineup: { s: Skills; h: number }[], c: LeagueContext) {
  const acts: number[] = [];
  for (const a of ACTS) {
    const vals = lineup.map(l => actSkill(a, l.s, l.h) - actCtx(a, c)).sort((x, y) => y - x);
    // Aktionen laufen über die besten 1–2 Spieler; Spot-ups, Cuts, Blöcke verteilen sich breiter
    const wide = a === 'spot' || a === 'cut' || a === 'offscreen' || a === 'handoff';
    acts.push(wide ? (vals[0] + vals[1] + vals[2] + (vals[3] ?? vals[2])) / 4 : (vals[0] * 0.55 + (vals[1] ?? vals[0]) * 0.45));
  }
  // Teamwork/Spielverständnis zählen in Systemen mit viel Ballbewegung
  const tw = lineup.reduce((a, l) => a + (l.s.teamwork + l.s.iq) / 2, 0) / lineup.length - (c.teamwork + c.iq) / 2;
  // Spacing: Würfe in der Zone (~45 %) werden leichter, wenn alle werfen können
  const sp = lineup.reduce((a, l) => a + l.s.three, 0) / lineup.length - c.three;
  return { acts, tw, sp };
}
function valueFromProfile(sys: Exclude<OffSystem, 'auto'>, pr: ReturnType<typeof lineupProfile>): number {
  const mix = MIX[sys];
  let v = 0;
  ACTS.forEach((a, i) => { v += mix[a] * (QA[a] + ACT_K * pr.acts[i]); });
  v += SYS_Q[sys];
  v += (SYS_TW[sys] ?? 0) * pr.tw;
  v += 0.45 * SPACE_K[sys] * pr.sp;
  return v;
}
export function systemValue(sys: Exclude<OffSystem, 'auto'>, lineup: { s: Skills; h: number }[], c: LeagueContext): number {
  return valueFromProfile(sys, lineupProfile(lineup, c));
}
export const ACT_K = 0.022;
/** Spacing: wie stark Würfe in der Zone davon profitieren, dass die übrigen vier werfen können (je System) */
export const SPACE_K: Record<Exclude<OffSystem, 'auto'>, number> = { balanced: 0.004, pnr: 0.008, motion: 0.006, princeton: 0.004, horns: 0.004, fiveout: 0.016, post: 0.007, iso: 0.007 };
/** Ausgleich für die Selektion (die Besten führen die Aktionen aus), damit Liga-Schnitte stabil bleiben */
export let ACT_BIAS = -0.08;
export function setActBias(v: number) { ACT_BIAS = v; }
export const SYS_TW: Partial<Record<OffSystem, number>> = { motion: 0.012, princeton: 0.015, horns: 0.004, balanced: 0.002, fiveout: 0.004, iso: -0.006 };

/** Passung eines Systems zu einer Aufstellung relativ zum Mittel aller Systeme (rein taktisch, ohne Talent-Niveau) */
export const FIT_K = 1.3;
export function systemFitEdge(sys: Exclude<OffSystem, 'auto'>, lineup: { s: Skills; h: number }[], c: LeagueContext): number {
  return systemScores(lineup, c)[sys].edge;
}
/** Wert und Passung (Abstand zum Mittel) aller Systeme für eine Aufstellung in einem Durchgang */
export function systemScores(lineup: { s: Skills; h: number }[], c: LeagueContext): Record<Exclude<OffSystem, 'auto'>, { value: number; edge: number }> {
  const pr = lineupProfile(lineup, c);
  const vals = SYSTEMS.map(x => valueFromProfile(x.id, pr));
  const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
  const out = {} as Record<Exclude<OffSystem, 'auto'>, { value: number; edge: number }>;
  SYSTEMS.forEach((x, i) => { out[x.id] = { value: vals[i], edge: vals[i] - mean }; });
  return out;
}

/** Rangliste der Systeme für einen Kader (Top 8 nach OVR) inkl. Passung 0–100 */
export function rankSystems(players: Player[], c: LeagueContext, skillsOf: (p: Player) => Skills): { id: Exclude<OffSystem, 'auto'>; value: number; fit: number }[] {
  const top = [...players].filter(p => !p.youth && !(p.injury && p.injury.daysOut > 0)).sort((a, b) => b.ovr - a.ovr).slice(0, 8).map(p => ({ s: skillsOf(p), h: p.heightCm }));
  if (top.length < 5) return SYSTEMS.map(x => ({ id: x.id, value: 0, fit: 50 }));
  const starters = top.slice(0, 5);
  const a = systemScores(starters, c), b = systemScores(top, c);
  const r = SYSTEMS.map(x => ({ id: x.id, value: (a[x.id].value + FIT_K * a[x.id].edge) * 0.7 + (b[x.id].value + FIT_K * b[x.id].edge) * 0.3 }));
  const best = Math.max(...r.map(x => x.value));
  return r.map(x => ({ ...x, fit: Math.round(Math.max(0, Math.min(100, 90 + (x.value - best) * 500))) })).sort((a, b) => b.value - a.value);
}

export interface TacticCtx { ruleset: Ruleset }

/** Aktionsmischung im Spiel: System + Gegner-Defense (gegen Zonen weniger Pick & Roll/Isolation, mehr Ballbewegung) */
export function actionMix(t: Tactics, defT: Tactics): Record<Act, number> {
  const sys = (t.offense && t.offense !== 'auto' ? t.offense : 'balanced') as Exclude<OffSystem, 'auto'>;
  const m = { ...MIX[sys] };
  const d = defT.defense;
  if (d === 'zone' || d === 'zone32' || d === 'zone131') { m.pnr *= 0.75; m.roll *= 0.75; m.iso *= 0.6; m.spot *= 1.3; m.offscreen *= 1.1; m.cut *= 0.85; }
  if (d === 'switch') { m.iso *= 1.35; m.post *= 1.3; m.offscreen *= 0.8; m.handoff *= 0.8; }
  return m;
}

type ZoneIdx = 0 | 1 | 2 | 3 | 4; // rim, paint, mid, c3, ab3
/** Verteidigungswirkung (logit, aus Sicht des Angreifers) für eine Aktion und Wurfzone */
export function defEffect(a: Act, z: ZoneIdx, def: Tactics, rs: Ruleset, p: { bigIntD: number; bigPerD: number; perDSpread: number; length: number; bhThree: number; bhPass: number; screenerThree: number }): number {
  let e = 0;
  const inside = z <= 1, three = z >= 3;
  const zoneMult = rs === 'FIBA' ? 1.25 : 0.8; // NBA: Defensive Three Seconds schwächt Zonen
  const isZone = def.defense === 'zone' || def.defense === 'zone32' || def.defense === 'zone131';
  // Pick-and-Roll-Coverage (nur in Mann-Mann/Switch relevant)
  if (!isZone && (a === 'pnr' || a === 'roll' || a === 'handoff')) {
    const cov = def.defense === 'switch' ? 'switch' : (def.pnrD ?? 'drop');
    const hm = a === 'handoff' ? 0.5 : 1;
    if (cov === 'drop') {
      if (a === 'pnr') e += z === 2 ? 0.14 : z === 4 ? 0.04 + 0.006 * p.bhThree : inside ? -0.08 - 0.004 * p.bigIntD : 0;
      if (a === 'roll') e += inside ? -0.07 - 0.004 * p.bigIntD : z === 4 || z === 3 ? 0.10 + 0.004 * p.screenerThree : 0; // Pop-Bigs bestrafen Drop
    } else if (cov === 'hedge') {
      if (a === 'pnr') e += -0.06 - 0.003 * p.bigPerD;
      if (a === 'roll') e += 0.08 - 0.005 * p.bigPerD;
    } else if (cov === 'blitz') {
      if (a === 'pnr') e += -0.18;
      if (a === 'roll') e += 0.16 + 0.004 * p.bhPass;
    } else if (cov === 'switch') {
      if (a === 'pnr') e += (inside ? 0.04 : 0) - 0.03 - 0.005 * p.bigPerD + 0.004 * p.perDSpread; // Big muss den Guard halten
      if (a === 'roll') e += (inside ? 0.08 : 0) - 0.05 + 0.004 * p.perDSpread; // Guard gegen abrollenden Big
    } else if (cov === 'ice') {
      if (a === 'pnr') e += z === 2 ? 0.09 : inside ? -0.08 : z === 4 ? -0.04 : 0;
      if (a === 'roll') e += -0.02 - 0.003 * p.bigPerD;
    }
    e *= hm;
  }
  if (def.defense === 'switch') {
    if (a === 'offscreen' || a === 'handoff') e -= 0.10;
    if (a === 'cut') e -= 0.04;
    if (a === 'iso' || a === 'post') e += 0.07 + 0.005 * p.perDSpread; // Mismatch-Jagd
  }
  if (def.defense === 'zone') {
    e += (inside ? -0.14 : z === 3 ? 0.09 : z === 4 ? 0.02 : 0.02) * zoneMult - 0.003 * p.length * (inside ? 1 : 0);
    if (a === 'cut' || a === 'iso') e -= 0.08 * zoneMult;
    if (a === 'post') e -= 0.10 * zoneMult;
    if (a === 'spot') e += 0.03;
  } else if (def.defense === 'zone32') {
    e += (z === 4 ? -0.08 : z === 3 ? 0.06 : z === 1 ? 0.07 : z === 0 ? -0.06 : 0) * zoneMult;
    if (a === 'post') e += 0.07;
  } else if (def.defense === 'zone131') {
    e += (z === 3 ? 0.20 : z === 0 ? -0.04 : z === 4 ? -0.03 : 0) * zoneMult;
  }
  // Help-Defense
  const help = def.helpD ?? 'normal';
  const nbaInside = rs === 'NBA' ? 0.75 : 1; // Defensive Three Seconds: weniger Packen möglich
  if (help === 'packline') e += inside ? -0.08 * nbaInside : three ? 0.06 : 0;
  if (help === 'packline' && a === 'cut') e -= 0.06;
  if (help === 'deny') { if (a === 'cut') e += 0.16; if (a === 'offscreen' || a === 'handoff') e -= 0.08; if (a === 'spot') e -= 0.03; }
  return e;
}
/** Zusätzliche Ballverlust-Wahrscheinlichkeit (logit) durch die Defense */
export function defTov(a: Act, def: Tactics, rs: Ruleset, bhPass: number): number {
  let e = 0;
  const isZone = def.defense === 'zone' || def.defense === 'zone32' || def.defense === 'zone131';
  if (!isZone && a === 'pnr') { const cov = def.defense === 'switch' ? 'switch' : (def.pnrD ?? 'drop'); if (cov === 'blitz') e += 0.32 - 0.006 * bhPass; if (cov === 'hedge') e += 0.10; if (cov === 'drop') e -= 0.05; }
  if (def.defense === 'zone131') e += 0.10 * (rs === 'FIBA' ? 1.1 : 0.9);
  if (def.defense === 'zone' || def.defense === 'zone32') e -= 0.05;
  if (def.helpD === 'deny') e += 0.04;
  if (def.helpD === 'packline') e -= 0.04;
  return e;
}
/** Offensivrebound-Verschiebung (logit) durch Defense-Schema */
export function defOreb(def: Tactics): number { return def.defense === 'zone' ? 0.16 : def.defense === 'zone131' ? 0.20 : def.defense === 'zone32' ? 0.10 : def.defense === 'switch' ? 0.06 : 0; }

/** Liga-Ausgleich: der durchschnittliche Taktikwert der Liga (gewähltes System, Top 5) wird abgezogen,
 *  damit Ligastatistiken stabil bleiben und nur die Unterschiede zwischen Teams zählen. */
export function leagueActAdj(rosters: Player[][], c: LeagueContext, skillsOf: (p: Player) => Skills): number {
  let sum = 0, n = 0;
  for (const r of rosters) {
    const top = [...r].filter(p => !p.youth).sort((a, b) => b.ovr - a.ovr).slice(0, 5).map(p => ({ s: skillsOf(p), h: p.heightCm }));
    if (top.length < 5) continue;
    const best = rankSystems(r, c, skillsOf)[0].id;
    sum += systemValue(best, top, c) + FIT_K * systemFitEdge(best, top, c); n++;
  }
  return n ? -sum / n : 0;
}

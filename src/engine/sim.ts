// Possession-basierte Spielsimulation (Development/04 + 14).
// Reines TypeScript ohne UI-Abhängigkeit, deterministisch über Rng.
import type { Coach, Player, Pos, Team, StatLine, Tactics } from './types';
import { POSITIONS, emptyStats } from './types';
import { Rng, clamp, logit, sigmoid } from './rng';
import type { Rules } from './rules';
import { skills, type Skills, type LeagueContext } from './skills';
import { posRating, dayRating } from './ratings';
import { type Act, ACTS, ACT_NAMES, actionMix, actSkill, actCtx, ACT_K, ACT_BIAS, QA, TOVA, FOULA, ASTA, ZW, SYS_DUR, SYS_Q, SPACE_K, SYS_TW, FIT_K, systemFitEdge, defEffect, defTov, defOreb } from './playbook';

export type Zone = 'rim' | 'paint' | 'mid' | 'c3' | 'ab3';
export const ZONES: Zone[] = ['rim', 'paint', 'mid', 'c3', 'ab3'];
export const ZONE_NAMES: Record<Zone, string> = { rim: 'am Korb', paint: 'aus der Zone', mid: 'aus der Mitteldistanz', c3: 'Corner-Dreier', ab3: 'Dreier' };

/** Basiswerte je Liga-Stil (kalibriert gegen Development/04). */
export interface Style {
  zoneFreq: Record<Zone, number>;
  zonePct: Record<Zone, number>;
  foulRate: Record<Zone, number>;
  blockShare: Record<Zone, number>;
  assisted: Record<Zone, number>;
  tov: number; stealShare: number; orebPct: number; nonShootFoul: number; ftPct: number;
  transition: number; homeEdge: number;
  /** Wie stark sich Würfe auf die besten Kreativspieler konzentrieren (Europa: mehr Teamspiel). */
  usage: number;
  /** Konzentration von Rebounds und Assists auf die besten Spieler (1 = NBA). */
  focus: number;
  /** Eigene Konzentration der Assists (sonst focus); NBA etwas flacher, damit Spielmacher bei ~10–12 Assists landen. */
  focusAst?: number;
  /** Sättigung der Wurfverteilung: wie viele Würfe ein Star höchstens an sich zieht (kleiner = gleichmäßiger). */
  sat: number;
  /** Liga-Parität (überschreibt PARITY): 1 = reine Ratings, kleiner = engeres Feld. */
  parity?: number;
}

export const STYLE_NBA: Style = {
  zoneFreq: { rim: 0.30, paint: 0.14, mid: 0.11, c3: 0.10, ab3: 0.35 },
  zonePct: { rim: 0.67, paint: 0.46, mid: 0.435, c3: 0.385, ab3: 0.35 },
  foulRate: { rim: 0.20, paint: 0.105, mid: 0.047, c3: 0.012, ab3: 0.014 },
  blockShare: { rim: 0.20, paint: 0.10, mid: 0.033, c3: 0.013, ab3: 0.016 },
  assisted: { rim: 0.60, paint: 0.49, mid: 0.41, c3: 0.97, ab3: 0.86 },
  tov: 0.125, stealShare: 0.56, orebPct: 0.245, nonShootFoul: 0.09, ftPct: 0.775,
  transition: 0.16, homeEdge: 0.045, usage: 0.036, focus: 1, focusAst: 0.75, sat: 0.55, parity: 0.65,
};
export const STYLE_FIBA: Style = {
  zoneFreq: { rim: 0.29, paint: 0.16, mid: 0.125, c3: 0.10, ab3: 0.325 },
  zonePct: { rim: 0.672, paint: 0.474, mid: 0.43, c3: 0.37, ab3: 0.333 },
  foulRate: { rim: 0.22, paint: 0.115, mid: 0.05, c3: 0.013, ab3: 0.016 },
  blockShare: { rim: 0.18, paint: 0.09, mid: 0.03, c3: 0.013, ab3: 0.013 },
  assisted: { rim: 0.62, paint: 0.52, mid: 0.45, c3: 0.96, ab3: 0.84 },
  tov: 0.145, stealShare: 0.50, orebPct: 0.295, nonShootFoul: 0.085, ftPct: 0.745,
  transition: 0.13, homeEdge: 0.065, usage: 0.022, focus: 0.75, sat: 0.3,
};

export interface SimSide { team: Team; players: Player[]; coach: Coach | null; /** Teamchemie 0–100 (Standard 75) */ chem?: number; /** Reisestrapazen: Abzug auf die Tagesform (0–0,05) */ travel?: number }
export interface SimOptions {
  rules: Rules; style: Style; ctx: LeagueContext; rng: Rng;
  neutral?: boolean; record?: boolean; // record = Play-by-Play + Schüsse speichern
  actAdj?: number; // Liga-Ausgleich der Taktikwerte (logit), siehe leagueActAdj
}

export interface BoxLine extends StatLine { id: string; name: string; pos: Pos; starter: boolean; sec: number }
export interface PbpEvent { q: number; t: number; side: 0 | 1; text: string; h: number; a: number; kind?: string }
export interface ShotEvent { side: 0 | 1; pid: string; zone: Zone; x: number; y: number; made: boolean; q: number; t: number }
export interface CoachDecision { side: 0 | 1; q: number; t: number; text: string; good: boolean }
export interface GameResult {
  score: [number, number];
  quarters: [number[], number[]];
  ot: number;
  box: [BoxLine[], BoxLine[]];
  poss: [number, number];
  pbp: PbpEvent[];
  shots: ShotEvent[];
  coach: CoachDecision[];
  injuries: { pid: string; side: 0 | 1; name?: string; daysOut?: number; severity?: 1 | 2 | 3 }[];
  ejected?: string[]; // Platzverweise (zwei Technische Fouls)
  /** Angriffe je Spielzug: Anzahl und Punkte (für Taktik-Auswertung) */
  acts?: [Record<string, { n: number; pts: number }>, Record<string, { n: number; pts: number }>];
  /** Taktik-Endstand nach Anpassungen im Spiel */
  tacEnd?: [{ pnrD?: string; defense: string }, { pnrD?: string; defense: string }];
  /** Ballbesitz-Ereignisse (nur mit record, wird nicht gespeichert) */
  viz?: VizEvent[];
}

interface Live {
  p: Player; s: Skills; box: BoxLine; energy: number; onCourt: boolean; rank: number;
  form: number; // Tagesform-Shift (logit)
  fouls: number; out: boolean;
  tech?: number; // Technische Fouls
  posR: Record<Pos, number>;
}

interface SideState {
  side: 0 | 1; team: Team; coach: Coach | null; live: Live[]; court: Live[]; // court[i] spielt Slot i (PG..C)
  score: number; teamFouls: number; timeouts: number; run: number; q: number[];
  quality: number; // Coach-Entscheidungsqualität 0..1
  chem: number;
  tac: import('./types').Tactics; // Taktik im Spiel (Coach kann umstellen)
  acts: Record<string, { n: number; pts: number }>;
  fam: number; // Eingespieltheit im gewählten System (logit-Bonus)
  manual?: boolean; // GM wechselt selbst
  call?: { act?: Act; pid?: string }; // angesagter Spielzug für den nächsten Angriff im Halbfeld
  clockMode?: ClockMode; // Uhr-Management des GM
  spoke?: boolean; // Halbzeitansprache gehalten
  huddle?: boolean; // nach eigener Auszeit: eine Ansage möglich
  tmp?: { d: number; left: number; on: 0 | 1; who: 0 | 1 }[]; // befristete Form-Effekte (who = betroffene Seite, on = gezählte Angriffe)
}

/** auto = Coach entscheidet · hold = Uhr runterspielen (letzter Wurf) · fast = schnell abschließen · foul = am Ende absichtlich foulen */
export type ClockMode = 'auto' | 'hold' | 'fast' | 'foul';
export type Speech = 'praise' | 'demand' | 'calm';

const SLOT: Pos[] = POSITIONS;
const INSTR_W: Record<string, number> = { more: 1.3, less: 0.7 };
export let SKILL_SCALE = 0.9;
export let RUBBER = 0.009;
export let ATTENTION = 0.012;
export function setAttention(v: number) { ATTENTION = v; }
const TEAM_REB = 0.065;
const CHEM_ADJ = 0.0025; // pro Chemie-Punkt Unterschied (eingespielte Teams treffen etwas besser)
const COACH_ADJ = 0.06; // Teamrebounds werden keinem Spieler gutgeschrieben
export function setRubber(v: number) { RUBBER = v; }
export function setSkillScale(v: number) { SKILL_SCALE = v; }
/** Ausgeglichenheit: Teamniveau (Mittel der Rotation) wird um diesen Faktor zum Ligaschnitt gezogen, Unterschiede innerhalb des Teams bleiben. 1 = aus. 0.75 ergibt NBA-typische Streuung (Sieg% SD ~0.16, bestes Team ~.83). */
export let PARITY = 0.75;
export function setParity(v: number) { PARITY = v; }

/** Ein Spiel komplett simulieren (Schnellsimulation). */
/** Passung der Fünf auf dem Feld zum System: über Spiele hinweg gecacht (je Liga-Kontext), das spart viel Rechenzeit */
const FIT_CACHE = new WeakMap<object, Map<string, number>>();

export function simulateGame(home: SimSide, away: SimSide, o: SimOptions): GameResult {
  const g = createSim(home, away, o);
  while (!g.step()) { /* weiter */ }
  return g.result();
}

/** Ein Ballbesitz für die Live-Ansicht: wer, welcher Spielzug, wo, Ergebnis */
/** Foul im Angriff (für die Animation): by = foulender Spieler, on = gefoulter Spieler, fts = Freiwürfe ohne Wurf, tf = Teamfouls der Verteidigung danach */
export interface VizFoul { by: string; on?: string; kind: 'reach' | 'bonus' | 'hack' | 'late' | 'up3' | 'off'; fts: number; tf: number }
export interface VizEvent { side: 0 | 1; act: string; q: number; t: number; dur: number; handler?: string; shooter?: string; assist?: string; zone?: Zone; x?: number; y?: number; made?: boolean; pts: number; tov?: boolean; stealer?: string; ft?: boolean; oreb?: boolean; blocker?: string; reb?: string; on?: [string[], string[]]; sys?: string; def?: string; pf?: VizFoul; tout?: 0 | 1 }
export type Huddle = 'play' | 'fire' | 'defense';
export interface LiveState { call: [SideState['call'] | undefined, SideState['call'] | undefined]; clockMode: [ClockMode, ClockMode]; q: number; clock: number; score: [number, number]; possession: 0 | 1; timeouts: [number, number]; teamFouls: [number, number]; done: boolean;
  court: [{ id: string; energy: number; fouls: number; pts: number; tech: number }[], { id: string; energy: number; fouls: number; pts: number; tech: number }[]];
  bench: [{ id: string; energy: number; fouls: number; pts: number; out: boolean }[], { id: string; energy: number; fouls: number; pts: number; out: boolean }[]];
  tac: [Tactics, Tactics] }
export interface SimController {
  /** einen Schritt (Ballbesitz bzw. Viertelende) spielen; true = Spiel vorbei */
  step(): boolean;
  result(): GameResult;
  state(): LiveState;
  /** Ballbesitz-Ereignisse seit Spielbeginn (nur mit record) */
  viz: VizEvent[];
  setTactics(side: 0 | 1, t: Partial<Tactics>): void;
  timeout(side: 0 | 1): boolean;
  /** Ansage in der eigenen Auszeit: Spielzug zeichnen, anfeuern oder Defense fordern (einmal je Auszeit) */
  huddle(side: 0 | 1, kind: Huddle): { ok: boolean; text: string };
  sub(side: 0 | 1, outId: string, inId: string): boolean;
  /** Spielzug für den nächsten Angriff ansagen (Aktion und/oder Abschluss-Spieler) */
  callPlay(side: 0 | 1, act?: Act, pid?: string): void;
  /** Halbzeitansprache (einmal pro Spiel, in der Halbzeitpause) */
  speech(side: 0 | 1, kind: Speech): { ok: boolean; text: string; delta: number };
  /** Uhr-Management */
  clock(side: 0 | 1, m: ClockMode): void;
  /** Wechsel nur durch den GM (Coach wechselt nur bei Foul-Out) */
  manual(side: 0 | 1, on: boolean): void;
  /** laufender Spielbericht (Play-by-Play, Coach-Entscheidungen), ohne das Spiel zu beenden */
  peek(): GameResult;
  /** Box-Score-Zeilen im laufenden Spiel */
  box(side: 0 | 1): BoxLine[];
}

export function createSim(home: SimSide, away: SimSide, o: SimOptions): SimController {
  const { rules, style, ctx, rng } = o;
  const res: GameResult = {
    score: [0, 0], quarters: [[], []], ot: 0, box: [[], []], poss: [0, 0], pbp: [], shots: [], coach: [], injuries: [],
  };
  const sides: [SideState, SideState] = [mkSide(0, home), mkSide(1, away)];

  function mkSide(side: 0 | 1, s: SimSide): SideState {
    const avail = s.players.filter(p => !p.injury || p.injury.daysOut <= 0);
    const quality = s.coach ? clamp(s.coach.rating / 100, 0.15, 0.97) : 0.5;
    // Parität: Teamniveau der Rotation Richtung Ligaschnitt ziehen (Profiligen sind enger, als reine Ratings es hergeben)
    const rot = [...avail].sort((x, y) => y.ovr - x.ovr).slice(0, 9).map(skills);
    const shift: Record<string, number> = {};
    const par = style.parity ?? PARITY;
    if (par !== 1 && rot.length) for (const k of Object.keys(rot[0])) { const c = (ctx as unknown as Record<string, number>)[k]; if (typeof c !== 'number') continue; const m = rot.reduce((a, x) => a + (x as unknown as Record<string, number>)[k], 0) / rot.length; shift[k] = (1 - par) * (m - c); }
    const live: Live[] = avail.map(p => {
      const sk = skills(p);
      for (const k in shift) (sk as unknown as Record<string, number>)[k] -= shift[k];
      const day = (dayRating(p) - p.ovr) * 0.025; // Tagesrating wirkt auf alle Aktionen
      const sd = (100 - sk.consistency) / 100 * 0.22;
      return {
        p, s: sk, energy: clamp(0.75 + p.fitness / 400, 0.8, 1), onCourt: false, rank: 99,
        form: day - (s.travel ?? 0) + rng.normal(0, sd), fouls: 0, out: false,
        posR: { PG: posRating(p.ratings, p.heightCm, 'PG'), SG: posRating(p.ratings, p.heightCm, 'SG'), SF: posRating(p.ratings, p.heightCm, 'SF'), PF: posRating(p.ratings, p.heightCm, 'PF'), C: posRating(p.ratings, p.heightCm, 'C') },
        box: { ...emptyStats(), id: p.id, name: `${p.firstName[0]}. ${p.lastName}`, pos: p.pos, starter: false, sec: 0 },
      };
    });
    // Starter: Vorgabe des GM oder beste Aufstellung je Slot
    const court: Live[] = [];
    const pref = s.team.tactics.starters;
    if (pref && pref.length === 5) {
      for (const id of pref) { const l = live.find(x => x.p.id === id); if (l && !court.includes(l)) court.push(l); }
    }
    if (court.length < 5) {
      court.length = 0;
      const used = new Set<Live>();
      // Greedy: Slots in Reihenfolge der Knappheit (C, PG, PF, SG, SF)
      const order: number[] = [4, 0, 3, 1, 2];
      const tmp: (Live | null)[] = [null, null, null, null, null];
      for (const i of order) {
        let best: Live | null = null, bv = -1;
        for (const l of live) { if (used.has(l)) continue; const v = l.posR[SLOT[i]] + (dayRating(l.p) - l.p.ovr); if (v > bv) { bv = v; best = l; } }
        if (best) { tmp[i] = best; used.add(best); }
      }
      for (const t of tmp) if (t) court.push(t);
    }
    court.forEach(l => { l.onCourt = true; l.box.starter = true; l.box.gs = 1; });
    // Rotations-Rang (für Minutenverteilung)
    const ranked = [...live].sort((a, b) => (b.onCourt ? 1000 : 0) + dayRating(b.p) - ((a.onCourt ? 1000 : 0) + dayRating(a.p)));
    ranked.forEach((l, i) => (l.rank = i));
    const tac = { ...s.team.tactics, offense: s.team.tactics.offense === 'auto' ? 'balanced' : (s.team.tactics.offense ?? 'balanced'), pnrD: s.team.tactics.pnrD === 'auto' ? 'drop' : (s.team.tactics.pnrD ?? 'drop') } as SideState['tac'];
    const famV = s.team.sysFam?.[tac.offense!] ?? (tac.offense === 'balanced' ? 75 : 50);
    return { side, team: s.team, coach: s.coach, live, court, score: 0, teamFouls: 0, timeouts: rules.timeouts, run: 0, q: [], quality, chem: s.chem ?? 75, tac, acts: {}, fam: (Math.min(famV, 100) - 90) * 0.002 };
  }

  const tacticPace = (sides[0].tac.pace + sides[1].tac.pace) / 2;
  let possession: 0 | 1 = rng.chance(0.5) ? 0 : 1;
  let q = 1;
  let clock = rules.quarterSec;
  let transitionNext = false;
  let orebReset = false;
  let transBoost = 0;
  let curAct = '';
  let vz: Partial<VizEvent> | null = null;
  let vzPf: VizFoul | undefined; let lastTO: 0 | 1 | undefined;
  let lastRunSide: 0 | 1 = 0;
  const homeEdge = o.neutral ? 0 : style.homeEdge;

  const log = (side: 0 | 1, text: string, kind?: string) => {
    if (o.record) res.pbp.push({ q, t: Math.max(0, Math.round(clock)), side, text, h: sides[0].score, a: sides[1].score, kind });
  };
  const coachLog = (side: 0 | 1, text: string, good: boolean) => {
    res.coach.push({ side, q, t: Math.max(0, Math.round(clock)), text, good });
  };
  const name = (l: Live) => `${l.p.firstName[0]}. ${l.p.lastName}`;

  // ---- Wechsel-Logik (Coach) ----
  function margin(side: 0 | 1) { return sides[side].score - sides[1 - side].score; }
  function isGarbage(side: 0 | 1) {
    const m = Math.abs(margin(side));
    return q >= 4 && ((clock < 360 && m >= 20) || (clock < 540 && m >= 28));
  }
  function isCrunch() { return q >= 4 && clock < 300 && Math.abs(sides[0].score - sides[1].score) <= 10; }

  function substitutions(st: SideState) {
    if (st.manual) { // GM wechselt selbst: nur bei Foul-Out springt der Coach ein
      for (let i = 0; i < 5; i++) { const cur = st.court[i]; if (!cur?.out) continue;
        const best = st.live.filter(l => !l.onCourt && !l.out).sort((a, b) => b.posR[SLOT[i]] * b.energy - a.posR[SLOT[i]] * a.energy)[0];
        if (best) { cur.onCourt = false; best.onCourt = true; st.court[i] = best; } }
      return;
    }
    const garbage = isGarbage(st.side);
    const crunch = isCrunch();
    // Closing Lineup des GM: in knappen Schlussphasen stehen diese Spieler auf dem Feld (sofern fit und nicht ausgefoult)
    const cl = st.tac.closers;
    if (crunch && cl?.length === 5) {
      const want = cl.map(id => st.live.find(l => l.p.id === id)).filter((l): l is Live => !!l && !l.out && l.energy > 0.5);
      for (const w of want) {
        if (w.onCourt) continue;
        const i = st.court.findIndex(c => !cl.includes(c.p.id));
        if (i < 0) break;
        st.court[i].onCourt = false; w.onCourt = true; st.court[i] = w;
      }
      if (want.length === 5) { if (!res.coach.some(c => c.side === st.side && c.text.startsWith('Closing'))) coachLog(st.side, 'Closing Lineup steht auf dem Feld', true); return; }
    }
    const qual = st.quality;
    const coachName = st.coach ? st.coach.name : 'Coach';
    for (let i = 0; i < 5; i++) {
      const cur = st.court[i];
      if (!cur) continue;
      const slot = SLOT[i];
      // Foul-Trouble: guter Coach nimmt Spieler früh raus
      const foulLimit = q <= 2 ? 3 : q === 3 ? 4 : rules.foulOut - 1;
      const troubled = cur.fouls >= foulLimit && !(q >= 4 && clock < 360);
      // Guter Coach wechselt bei ~0.80 Energie; schwacher Coach zu früh oder zu spät
      const depthAdj = st.tac.depth === 'short' ? -0.06 : st.tac.depth === 'deep' ? 0.04 : 0;
      const thr = 0.8 + depthAdj + (1 - qual) * (st.side === 0 ? 1 : -1) * (rng.next() - 0.5) * 0.25;
      // Stars bleiben länger auf dem Feld (NBA: Top-Spieler ~35–37 Minuten, Bank-Ende kaum Spielzeit)
      const starAdj = cur.rank < 2 ? -0.07 : cur.rank < 4 ? -0.04 : cur.rank < 5 ? -0.02 : 0;
      let wantOut = cur.out || cur.energy < thr + starAdj;
      if (troubled) {
        if (rng.chance(qual)) { wantOut = true; if (o.record && cur.rank < 5 && !cur.box.pf) {} }
      }
      if (garbage && cur.rank < 7) {
        // Stars schonen: guter Coach reagiert
        if (rng.chance(0.35 + 0.6 * qual)) wantOut = true;
      }
      if (crunch && cur.rank < 5 && !cur.out && cur.energy > 0.55 && !troubled) wantOut = false;
      if (!wantOut) continue;
      let best: Live | null = null, bv = -1e9;
      for (const l of st.live) {
        if (l.onCourt || l.out) continue;
        if (l.energy < (garbage ? 0.5 : 0.9) && !cur.out) continue;
        if (!garbage && l.rank >= (st.tac.depth === 'short' ? 8 : st.tac.depth === 'deep' ? 11 : 10) && !cur.out && !st.tac.priority.startsWith('dev')) continue;
        const pr = l.posR[slot];
        let v = pr * (0.6 + 0.4 * l.energy) - l.fouls * (q <= 3 ? 2 : 0);
        if (garbage) v = -l.rank + (l.rank >= 7 ? 100 : 0);
        if (crunch && !garbage && rng.chance(qual)) v += (l.rank < 5 ? 15 : 0);
        v += rng.normal(0, (1 - qual) * 10); // schwacher Coach: ungenauere Wechsel
        // Kaderrolle vom GM: Coach richtet die Rotation danach aus
        if (l.p.role && !garbage) v += ({ star: 4, starter: 2, rotation: 0, bench: -3, prospect: 0 } as Record<string, number>)[l.p.role] ?? 0;
        // Entwicklungs-Priorität: Spieler mit viel Luft nach oben (Potenzial − OVR) bekommen Vorrang
        if (st.tac.priority === 'develop' && !crunch) v += Math.min(8, Math.max(0, l.p.hidden.potential - l.p.ovr) / 2.5);
        // Minutenvorgabe des GM
        const cap = st.tac.minutes[l.p.id];
        if (cap && l.box.sec / 60 >= cap) v -= 1000;
        if (v > bv) { bv = v; best = l; }
      }
      if (!best) continue;
      const curV = cur.out ? -1e9 : cur.posR[slot] * (0.6 + 0.4 * cur.energy) - (troubled ? 12 : 0);
      const capCur = st.tac.minutes[cur.p.id];
      const curCapped = capCur ? cur.box.sec / 60 >= capCur : false;
      if (bv > curV - 4 || cur.out || curCapped || (garbage && cur.rank < 7)) {
        cur.onCourt = false; best.onCourt = true; st.court[i] = best;
        if (troubled && o.record) coachLog(st.side, `${coachName} nimmt ${name(cur)} mit ${cur.fouls} Fouls raus`, true);
        if (garbage && cur.rank < 3 && !st.coach?.name.startsWith('#')) {
          // einmalig protokollieren
          if (!res.coach.some(c => c.side === st.side && c.text.includes('Garbage'))) coachLog(st.side, `${coachName} schont die Stars in der Garbage Time`, true);
        }
      }
    }
    // Schwacher Coach: lässt Spieler mit Foul-Trouble drin -> Log nur bei 5 Fouls im 3. Viertel
    for (const l of st.court) if (l.fouls >= rules.foulOut - 1 && q === 3 && !res.coach.some(c => c.text.includes(name(l)) && c.text.includes('zu lange'))) {
      coachLog(st.side, `${name(l)} spielt mit ${l.fouls} Fouls zu lange weiter`, false);
    }
  }

  function tickEnergy(sec: number) {
    for (const st of sides) for (const l of st.live) {
      if (l.onCourt) {
        l.box.sec += sec;
        const drain = (0.00042 * (1.35 - 0.7 * l.s.stamina / 100));
        l.energy = Math.max(0.3, l.energy - drain * sec);
      } else {
        l.energy = Math.min(1, l.energy + 0.0011 * sec);
      }
    }
  }

  // Systempassung der aktuellen Aufstellung (gecacht je Aufstellung)
  const fitCache: Map<string, number> = FIT_CACHE.get(ctx) ?? new Map(); FIT_CACHE.set(ctx, fitCache); if (fitCache.size > 50000) fitCache.clear();
  function fitEdge(st: SideState): number {
    const sys = (st.tac.offense ?? 'balanced') as Parameters<typeof systemFitEdge>[0];
    const key = sys + st.court.map(l => l.p.id + l.p.ovr).sort().join();
    let v = fitCache.get(key);
    if (v === undefined) { v = systemFitEdge(sys, st.court.map(l => ({ s: l.s, h: l.p.heightCm })), ctx); fitCache.set(key, v); }
    return v;
  }

  // Gewichtungen je Aktion
  const sh = (l: Live) => l.form + (l.energy - 1) * 1.1;

  const SAT = style.sat ?? 0.6;
  let callPid: string | undefined;
  function pickShooter(off: SideState, def?: SideState, act?: Act): Live {
    const stop = def?.tac.stop; const goTo = off.tac.goTo;
    const star = !act || act === 'pnr' || act === 'iso' || act === 'post' || act === 'handoff' || act === 'offscreen';
    const w = off.court.map(l => {
      const ego = (l.s.ego - 50) / 100;
      // Wer die Aktion am besten kann, bekommt sie etwas öfter (klein halten: sonst 45+ Punkte im Schnitt für Stars); Kreativität (Usage) zählt vor allem bei Ballführer-Aktionen
      const fitA = act ? 0.045 * (actSkill(act, l.s, l.p.heightCm) - actCtx(act, ctx)) : 0;
      const use = star ? style.usage * (l.s.create - ctx.create) : style.usage * 0.4 * (l.s.create - ctx.create);
      const x = use + fitA + 0.4 * ego + 0.3 * sh(l);
      // Sättigung: auch ein Superstar nimmt sich nicht beliebig viele Würfe (sonst 45+ Punkte im Schnitt)
      return Math.exp(x > 0 ? SAT * Math.tanh(x / SAT) : x) * (l.p.id === stop ? 0.65 : 1) * (goTo && l.p.id === goTo && star ? 1.5 : 1) * (callPid && l.p.id === callPid ? 4 : 1) * (INSTR_W[off.tac.instr?.[l.p.id] ?? ''] ?? 1);
    });
    return rng.weighted(off.court, w);
  }
  function zoneFor(l: Live, off: SideState, transition: boolean, putback: boolean, act?: Act): Zone {
    if (putback) return rng.chance(0.75) ? 'rim' : 'paint';
    const t3 = off.tac.threes * 0.13;
    const w = ZONES.map(z => {
      let f = style.zoneFreq[z];
      if (z === 'rim') f *= Math.exp(0.04 * (l.s.rim - ctx.rim)) * (transition ? 1.9 : 1);
      if (z === 'paint') f *= Math.exp(0.04 * (l.s.paint - ctx.paint));
      if (z === 'mid') f *= Math.exp(0.04 * (l.s.mid - ctx.mid) - t3);
      if (z === 'c3' || z === 'ab3') f *= Math.exp(0.035 * (l.s.three - ctx.three) + t3);
      if (act) f *= ZW[act][ZONES.indexOf(z)];
      const ins = off.tac.instr?.[l.p.id];
      if (ins === 'three' && (z === 'c3' || z === 'ab3')) f *= 1.45;
      if (ins === 'three' && z === 'mid') f *= 0.7;
      if (ins === 'rim' && (z === 'rim' || z === 'paint')) f *= 1.35;
      if (ins === 'rim' && (z === 'c3' || z === 'ab3' || z === 'mid')) f *= 0.75;
      return f;
    });
    return rng.weighted(ZONES, w);
  }
  function defenderFor(def: SideState, idx: number, zone: Zone): Live {
    if (zone === 'rim' || zone === 'paint') {
      // Help-Defense: bester Innenverteidiger hilft mit
      const own = def.court[idx];
      let best = own;
      for (const l of def.court) if (l.s.intD > best.s.intD) best = l;
      return rng.chance(0.45) ? best : own;
    }
    return def.court[idx];
  }

  function freeThrows(off: SideState, shooter: Live, n: number, def: SideState): boolean {
    let lastMade = false;
    const clutchShift = isCrunch() ? (shooter.s.clutch - 60) * 0.006 : 0;
    for (let k = 0; k < n; k++) {
      const p = sigmoid(logit(style.ftPct) + 0.042 * (shooter.s.ft - ctx.ft) + clutchShift + shooter.form * 0.5);
      shooter.box.fta++;
      if (rng.chance(p)) { shooter.box.ftm++; shooter.box.pts++; off.score++; addPm(off, 1); lastMade = true; }
      else lastMade = false;
    }
    log(off.side, `${name(shooter)} ${shooter.box.ftm}/${shooter.box.fta} FW`, 'ft');
    return lastMade;
  }

  function addPm(off: SideState, pts: number) {
    for (const l of off.court) l.box.pm += pts;
    const def = sides[1 - off.side];
    for (const l of def.court) l.box.pm -= pts;
    // Läufe für Timeout-Logik
    if (lastRunSide === off.side) off.run += pts; else { lastRunSide = off.side; off.run = pts; def.run = 0; }
  }

  function personalFoul(def: SideState, fouler: Live) {
    fouler.fouls++; fouler.box.pf++; def.teamFouls++;
    if (fouler.fouls >= rules.foulOut) {
      fouler.out = true;
      log(def.side, `${name(fouler)} scheidet mit ${fouler.fouls} Fouls aus`, 'foulout');
      if (fouler.rank < 6) coachLog(def.side, `${name(fouler)} foult sich aus`, false);
    }
    // Hitzköpfe beschweren sich: Technisches Foul, beim zweiten Platzverweis
    const temper = fouler.p.hidden.temperament ?? 50;
    const frust = margin(def.side) <= -10 ? 1.6 : 1;
    if (!fouler.out && rng.chance(0.012 * Math.exp((temper - 50) / 18) * frust)) {
      fouler.tech = (fouler.tech ?? 0) + 1;
      const opp = sides[1 - def.side];
      log(def.side, `Technisches Foul gegen ${name(fouler)}${fouler.tech >= 2 ? ': zweites Technisches, Platzverweis!' : ' (Meckern)'}`, 'tech');
      if (fouler.tech >= 2) { fouler.out = true; (res.ejected ??= []).push(fouler.p.id); coachLog(def.side, `${name(fouler)} fliegt nach zwei Technischen Fouls vom Feld`, false); }
      const ftShooter = opp.court.reduce((b, l) => l.s.ft > b.s.ft ? l : b);
      freeThrows(opp, ftShooter, 1, def);
    }
  }

  function pickRebounder(st: SideState, key: 'oreb' | 'dreb'): Live {
    return rng.weighted(st.court, st.court.map(l => Math.exp(0.05 * style.focus * (l.s[key] - ctx[key]))));
  }

  function maybeTimeout(def: SideState) {
    const off = sides[1 - def.side];
    if (off.run >= 9 && def.timeouts > 0) {
      const good = rng.chance(def.quality);
      if (good) {
        def.timeouts--; off.run = 0;
        for (const l of def.live) l.energy = Math.min(1, l.energy + 0.03);
        log(def.side, `Auszeit ${def.team.name}`, 'timeout'); lastTO = def.side;
        coachLog(def.side, `Auszeit beim ${off.run || 9}:0-Lauf des Gegners`, true);
      } else if (off.run >= 12 && !res.coach.some(c => c.side === def.side && c.q === q && !c.good && c.text.includes('Lauf'))) {
        coachLog(def.side, `Keine Auszeit trotz ${off.run}:0-Lauf`, false);
      }
    }
  }

  // ---- Ein Ballbesitz ----
  function possessionStep(): void {
    const off = sides[possession], def = sides[1 - possession];
    const offSide = possession;
    const homeShift = offSide === 0 ? homeEdge : -homeEdge * 0.4;
    // Dauer
    let dur: number;
    const transition = transitionNext && rng.chance(style.transition * 2.2 + off.tac.pace * 0.05 + transBoost);
    transBoost = 0;
    if (orebReset) dur = clamp(rng.normal(7.5, 3.5), 2, 14);
    else if (transition) dur = clamp(rng.normal(6, 2), 2.5, 10);
    else dur = clamp(rng.normal(rules.basePossLen + 1.6 - tacticPace * 0.9, 4.0), 4, 23.9);
    transitionNext = false; const isContinuation = orebReset; const putback = orebReset && rng.chance(0.35); orebReset = false;
    // Spielzug wählen (Halbfeld): System + Reaktion auf die gegnerische Defense
    let act: Act | undefined; let blitzOut = false;
    callPid = undefined;
    if (!transition && !putback) {
      const mix = actionMix(off.tac, def.tac);
      act = rng.weighted(ACTS, ACTS.map(a => mix[a]));
      const call = off.call;
      if (call) { off.call = undefined; if (call.act) act = call.act; callPid = call.pid; log(offSide, `Angesagter Spielzug: ${call.act ? ACT_NAMES[call.act] : 'Ball zu'}${call.pid ? ` für ${name(off.live.find(l => l.p.id === call.pid) ?? off.court[0])}` : ''}`, 'call'); }
      const isZoneD = def.tac.defense === 'zone' || def.tac.defense === 'zone32' || def.tac.defense === 'zone131';
      if (act === 'pnr' && !isZoneD && def.tac.defense !== 'switch' && def.tac.pnrD === 'blitz' && rng.chance(0.45)) { act = rng.chance(0.4) ? 'roll' : 'spot'; blitzOut = true; }
      if (!isContinuation) dur = clamp(dur + SYS_DUR[(off.tac.offense ?? 'balanced') as keyof typeof SYS_DUR] + (act === 'iso' || act === 'post' ? 0.6 : 0), 3, 23.9);
    }
    curAct = transition ? 'trans' : putback ? 'putback' : act ?? 'putback';

    // Uhr-Management: Uhr runterspielen oder schnell abschließen
    const cm = off.clockMode ?? 'auto';
    if (cm === 'hold' && !putback) dur = clock <= 24 ? Math.max(dur, clock - rng.range(0.5, 2.5)) : Math.max(dur, rng.range(19, 23));
    if (cm === 'fast' && !putback) dur = Math.min(dur, rng.range(4, 8));
    // Endspiel: absichtliches Foul des Rückständigen (Coach entscheidet oder der GM ordnet es an)
    const dm = def.clockMode ?? 'auto';
    // Hack-a-Player: schwachen Freiwerfer abseits des Balls foulen (NBA: nicht in den letzten 2 Minuten des 4. Viertels)
    const hackT = def.tac.hack ? off.court.find(l => l.p.id === def.tac.hack) : undefined;
    if (hackT && !transition && !putback && clock > 3 && !(rules.id === 'NBA' && q >= 4 && clock < 120)) {
      const d2 = Math.min(clock, rng.range(2, 5)); clock -= d2; tickEnergy(d2);
      const fouler = rng.pick(def.court);
      personalFoul(def, fouler);
      vzPf = { by: fouler.p.id, on: hackT.p.id, kind: 'hack', fts: 2, tf: def.teamFouls };
      log(def.side, `Hack-a-${hackT.p.lastName}: ${name(fouler)} foult absichtlich`, 'foul');
      if (!res.coach.some(c => c.side === def.side && c.text.startsWith('Hack'))) coachLog(def.side, `Hack-a-${hackT.p.lastName}: gezielte Fouls gegen den schwachen Freiwerfer`, true);
      freeThrows(off, hackT, 2, def);
      if (!isContinuation) res.poss[offSide]++;
      endPossession(false, 'ft');
      return;
    }
    // „Foul up 3“: bei genau 3 Punkten Führung in den letzten Sekunden foulen, bevor der Gegner zum Dreier ansetzt
    const up3 = q >= 4 && clock > 1 && clock < 7 && margin(def.side) === 3 && (dm === 'foul' || (dm === 'auto' && rng.chance(def.quality * 0.6)));
    const lateFoul = up3 || (q >= 4 && clock > 2 && margin(def.side) < 0 && (dm === 'foul' ? clock < 120 : dm === 'auto' && clock < 50 && margin(def.side) >= -9));
    if (lateFoul) {
      const qual = def.quality;
      if (up3 || dm === 'foul' || rng.chance(0.45 + 0.5 * qual)) {
        dur = Math.min(dur, up3 ? rng.range(0.6, 2) : rng.range(2, 6));
        if (dur > clock) dur = clock;
        clock -= dur; tickEnergy(dur);
        const fouler = rng.pick(def.court);
        personalFoul(def, fouler);
        // Ballführer = bester Guard
        const target = off.court[0];
        vzPf = { by: fouler.p.id, on: target.p.id, kind: up3 ? 'up3' : 'late', fts: 2, tf: def.teamFouls };
        log(def.side, up3 ? `Foul bei +3 von ${name(fouler)}: kein Dreier zum Ausgleich` : `Taktisches Foul von ${name(fouler)}`, 'foul');
        if (up3 && def.coach) coachLog(def.side, `Foul bei 3 Punkten Führung, um den Ausgleichsdreier zu verhindern`, true);
        if (!up3 && res.coach.filter(c => c.side === def.side && c.text.includes('Taktisches')).length === 0) coachLog(def.side, `Taktische Fouls am Ende, um die Uhr zu stoppen`, true);
        freeThrows(off, target, 2, def);
        if (!isContinuation) res.poss[offSide]++;
        endPossession(false, 'ft');
        return;
      }
    }

    if (dur >= clock) dur = clock; // letzter Wurf
    clock -= dur; tickEnergy(dur);
    if (!isContinuation) res.poss[offSide]++;

    // Turnover
    const handler = rng.weighted(off.court, off.court.map(l => Math.exp(0.03 * (l.s.create - ctx.create))));
    const defStl = def.court.reduce((a, l) => a + l.s.steal, 0) / 5;
    const offBall = off.court.reduce((a, l) => a + l.s.ball, 0) / 5;
    const bh = off.court[0];
    const actTov = act ? TOVA[act] + defTov(act, def.tac, rules.id, bh.s.pass - ctx.pass) : 0;
    const pTov = sigmoid(logit(style.tov) + 0.035 * ((defStl - ctx.steal) - (offBall - ctx.ball)) + def.tac.pressure * 0.06 - (transition ? -0.15 : 0) - homeShift * 0.5 + actTov);
    if (rng.chance(pTov)) {
      const tovP = rng.weighted(off.court, off.court.map(l => Math.exp(0.035 * (l.s.create - ctx.create)) * (1.4 - l.s.ball / 100)));
      tovP.box.tov++;
      vz = { handler: bh.p.id, tov: true, shooter: tovP.p.id };
      if (rng.chance(style.stealShare + def.tac.pressure * 0.04)) {
        const st = rng.weighted(def.court, def.court.map(l => Math.exp(0.05 * (l.s.steal - ctx.steal))));
        st.box.stl++; vz.stealer = st.p.id;
        log(def.side, `${name(st)} klaut den Ball von ${name(tovP)}`, 'steal');
        transitionNext = true;
      } else if (rng.chance(0.12)) {
        // Offensivfoul
        personalFoul(off, tovP);
        vzPf = { by: tovP.p.id, kind: 'off', fts: 0, tf: off.teamFouls };
        log(offSide, `Offensivfoul ${name(tovP)}`, 'tov');
      } else {
        log(offSide, `Ballverlust ${name(tovP)}`, 'tov');
      }
      endPossession(true, 'tov');
      return;
    }

    // Nicht-Wurf-Foul (vor dem Abschluss)
    if (rng.chance(style.nonShootFoul * (1 + def.tac.pressure * 0.1))) {
      const fouler = rng.pick(def.court);
      personalFoul(def, fouler);
      const bonus = def.teamFouls >= rules.bonusFouls;
      vzPf = { by: fouler.p.id, on: handler.p.id, kind: bonus ? 'bonus' : 'reach', fts: bonus ? 2 : 0, tf: def.teamFouls };
      if (bonus) {
        log(def.side, `Foul ${name(fouler)} – Bonus`, 'foul');
        freeThrows(off, handler, 2, def);
        endPossession(false, 'ft');
        return;
      }
      // Ball bleibt, neue (kürzere) Aktion
      const extra = Math.min(clock, rng.range(3, 8));
      clock -= extra; tickEnergy(extra);
    }

    // Wurf
    const shooter = putback ? pickRebounder(off, 'oreb') : pickShooter(off, def, act);
    const idx = off.court.indexOf(shooter);
    const zone = zoneFor(shooter, off, transition, putback, act);
    const defender = defenderFor(def, idx, zone);
    const three = zone === 'c3' || zone === 'ab3';
    const offSkill = zone === 'rim' ? shooter.s.rim - ctx.rim : zone === 'paint' ? shooter.s.paint - ctx.paint : zone === 'mid' ? shooter.s.mid - ctx.mid : shooter.s.three - ctx.three;
    const defSkill = (zone === 'rim' || zone === 'paint') ? defender.s.intD - ctx.intD : defender.s.perD - ctx.perD;
    const offK = (three ? 0.03 : 0.025) * SKILL_SCALE;
    const defK = (three ? 0.009 : 0.018) * SKILL_SCALE;
    // Usage-Effizienz-Tradeoff: Top-Scorer ziehen mehr Aufmerksamkeit (Doppeln, Top-Verteidiger) und nehmen schwerere Würfe,
    // Rollenspieler bekommen offenere Catch-and-Shoot-Würfe. Um den Liga-Schnitt zentriert.
    const attention = putback ? 0 : -ATTENTION * clamp(shooter.s.create - ctx.create, -25, 35);
    const clutch = (isCrunch() ? (shooter.s.clutch - 60) * 0.008 : 0);
    const momentum = off.run >= 8 ? 0.03 : 0;
    // Gummiband-Effekt (real beobachtbar): Führende lassen nach, Zurückliegende erhöhen den Einsatz
    const rubber = clamp(-margin(offSide) * RUBBER, -0.22, 0.22);
    // Taktik: Spielzug-Qualität, Passung des Akteurs, Verteidigungs-Schema, Kreateur (Pass vor dem Wurf), Eingespieltheit
    let zoneDef = 0;
    if (act) {
      const zi = ZONES.indexOf(zone) as 0 | 1 | 2 | 3 | 4;
      const big = def.court[4] ?? def.court[0];
      const perDs = def.court.map(l => l.s.perD);
      const screener = off.court.reduce((b, l) => l !== shooter && l.p.heightCm > b.p.heightCm ? l : b, off.court[4] ?? off.court[0]);
      zoneDef = FIT_K * fitEdge(off) + QA[act] - ACT_BIAS + (o.actAdj ?? -0.27) + ACT_K * (actSkill(act, shooter.s, shooter.p.heightCm) - actCtx(act, ctx)) + off.fam + SYS_Q[(off.tac.offense ?? 'balanced') as keyof typeof SYS_Q]
        + defEffect(act, zi, def.tac, rules.id, { bigIntD: big.s.intD - ctx.intD, bigPerD: big.s.perD - ctx.perD, perDSpread: Math.max(...perDs) - Math.min(...perDs) - 20, length: avg(def.court, 'block') - ctx.block, bhThree: bh.s.three - ctx.three, bhPass: bh.s.pass - ctx.pass, screenerThree: screener.s.three - ctx.three })
        + (blitzOut ? 0.10 : 0);
      const sysK = (off.tac.offense ?? 'balanced') as keyof typeof SPACE_K;
      if (zi <= 1) { const others = off.court.filter(l => l !== shooter); zoneDef += SPACE_K[sysK] * (others.reduce((a, l) => a + l.s.three, 0) / others.length - ctx.three); }
      zoneDef += (SYS_TW[sysK] ?? 0) * (off.court.reduce((a, l) => a + (l.s.teamwork + l.s.iq) / 2, 0) / off.court.length - (ctx.teamwork + ctx.iq) / 2);
      if (act === 'spot' || act === 'cut' || act === 'roll' || act === 'offscreen') { const cr = off.court.filter(l => l !== shooter).reduce((b, l) => l.s.pass > b.s.pass ? l : b); zoneDef += 0.004 * (cr.s.pass - ctx.pass); }
    } else if (!putback) {
      // Fastbreak gegen Zone: Zonen brauchen Zeit zum Aufstellen
      zoneDef = def.tac.defense !== 'man' && def.tac.defense !== 'switch' ? 0.04 : 0;
    }
    // Matchplan „Star doppeln“: der Star wirft schlechter, seine Mitspieler bekommen offenere Würfe
    const stopId = def.tac.stop;
    const stopAdj = !stopId || putback ? 0 : shooter.p.id === stopId ? -0.22 : off.court.some(l => l.p.id === stopId) ? 0.06 : 0;
    let logitP = logit(style.zonePct[zone]) + offK * offSkill - defK * defSkill + sh(shooter) + homeShift + clutch + momentum + zoneDef + rubber + attention + stopAdj
      + (transition ? 0.25 : 0) + (putback ? 0.15 : 0) - (dur >= 22 ? 0.25 : 0)
      + (off.quality - def.quality) * (q >= 3 ? COACH_ADJ : COACH_ADJ * 0.5) // Vorbereitung + Halbzeit-Anpassungen
      + (off.chem - def.chem) * CHEM_ADJ;
    // Zone-Defense etc. verändert auch die Wurfwahl leicht (oben in zoneFor über Taktik)
    const pMake = sigmoid(logitP);
    const foulP = style.foulRate[zone] * Math.exp(0.03 * (shooter.s.drawFoul - ctx.drawFoul) + def.tac.pressure * 0.08 + (offSide === 0 && !o.neutral ? 0.05 : 0) + (act ? FOULA[act] - 0.08 : 0) + (def.tac.helpD === 'deny' ? 0.05 : 0));
    const fouled = rng.chance(foulP);
    const made = rng.chance(fouled ? pMake * 0.55 : pMake);
    const pts = three ? 3 : 2;
    if (o.record) { const xy = shotXY(zone); res.shots.push({ side: offSide, pid: shooter.p.id, zone, ...xy, made, q, t: Math.round(clock) }); vz = { handler: bh.p.id, shooter: shooter.p.id, zone, x: xy.x, y: xy.y, made, ft: fouled, oreb: putback }; }

    if (fouled) {
      const fouler = (zone === 'rim' || zone === 'paint') ? defender : def.court[idx];
      personalFoul(def, fouler);
    }
    if (made) {
      shooter.box.fga++; shooter.box.fgm++; shooter.box.pts += pts;
      if (three) { shooter.box.tpa++; shooter.box.tpm++; }
      off.score += pts; addPm(off, pts);
      // Assist
      const pAst = style.assisted[zone] * Math.exp(0.012 * (avg(off.court, 'teamwork') - ctx.teamwork)) * (putback ? 0.3 : 1) * (transition ? 0.9 : 1) * (act ? ASTA[act] * 1.17 : 1);
      let astTxt = '';
      if (rng.chance(clamp(pAst, 0, 0.98))) {
        const others = off.court.filter(l => l !== shooter);
        const a = rng.weighted(others, others.map(l => Math.exp(0.08 * (style.focusAst ?? style.focus) * (l.s.pass - ctx.pass))));
        a.box.ast++; astTxt = ` (Assist ${name(a)})`; if (vz) vz.assist = a.p.id;
      }
      log(offSide, `${name(shooter)} trifft ${ZONE_NAMES[zone]}${astTxt}${fouled ? ' – And-One!' : ''}`, three ? 'three' : 'make');
      if (fouled) { freeThrows(off, shooter, 1, def); }
      maybeTimeout(def);
      endPossession(false, 'make');
      return;
    }
    if (fouled) {
      log(def.side, `Foul an ${name(shooter)} beim Wurf`, 'foul');
      const lastMade = freeThrows(off, shooter, pts, def);
      if (lastMade) { maybeTimeout(def); endPossession(false, 'ft'); return; }
      return rebound(off, def, true);
    }
    shooter.box.fga++; if (three) shooter.box.tpa++;
    // Block?
    if (rng.chance(style.blockShare[zone] * 1.15 * Math.exp(0.035 * (defender.s.block - ctx.block)))) {
      // Am Korb blockt meist der direkte Verteidiger, oft aber auch die Hilfe
      const blocker = (zone === 'rim' || zone === 'paint') && rng.chance(0.55) ? defender : rng.weighted(def.court, def.court.map(l => Math.exp(0.045 * (l.s.block - ctx.block))));
      blocker.box.blk++; if (vz) vz.blocker = blocker.p.id;
      log(def.side, `${name(blocker)} blockt ${name(shooter)}!`, 'block');
    } else {
      log(offSide, `${name(shooter)} verfehlt ${ZONE_NAMES[zone]}`, 'miss');
    }
    rebound(off, def, false);
  }

  function rebound(off: SideState, def: SideState, ft: boolean) {
    const oR = avg(off.court, 'oreb') - ctx.oreb, dR = avg(def.court, 'dreb') - ctx.dreb;
    const pO = sigmoid(logit(ft ? style.orebPct * 0.55 : style.orebPct) + 0.06 * (oR - dR) + (ft ? 0 : 0.06 * (off.tac.crash ?? 0) + defOreb(def.tac)));
    if (rng.chance(pO)) {
      const r = pickRebounder(off, 'oreb'); if (!rng.chance(TEAM_REB)) r.box.orb++; if (vz) vz.reb = r.p.id; // Animation: Offensivrebound + Wurfuhr 14 s
      log(off.side, `Offensivrebound ${name(r)}`, 'oreb');
      orebReset = true;
      if (clock > 0) return; // gleicher Ballbesitz geht weiter
    } else {
      const r = pickRebounder(def, 'dreb'); if (!rng.chance(TEAM_REB)) r.box.drb++; if (vz) vz.reb = r.p.id;
      transitionNext = true; transBoost = 0.10 * (off.tac.crash ?? 0); // wer crasht, kommt schlechter zurück
    }
    endPossession(false, 'reb', true);
  }

  function endPossession(_tov: boolean, _kind: string, keepIfOreb = false) {
    if (keepIfOreb && orebReset) return;
    possession = (1 - possession) as 0 | 1;
    // Wechsel bei toten Bällen (vereinfachte Annahme: nach jedem Ballbesitz prüfen)
    substitutions(sides[0]); substitutions(sides[1]);
  }

  // ---- Anpassungen im Spiel (Coach liest, was der Gegner gegen seine Defense erzielt) ----
  function adjustDefense(d: SideState, o2: SideState) {
    if (d.tac.coachAdjust === false) return;
    const skill = d.coach ? clamp(d.coach.adjust / 100, 0.1, 0.95) : 0.4;
    const st = (k: string[]) => k.reduce((a, x) => ({ n: a.n + (o2.acts[x]?.n ?? 0), pts: a.pts + (o2.acts[x]?.pts ?? 0) }), { n: 0, pts: 0 });
    const pnr = st(['pnr']), roll = st(['roll']), spot = st(['spot']), iso = st(['iso', 'post']);
    const ppp = (x: { n: number; pts: number }) => x.n ? x.pts / x.n : 0;
    const isZone = d.tac.defense === 'zone' || d.tac.defense === 'zone32' || d.tac.defense === 'zone131';
    const name2 = d.coach?.name ?? 'Coach';
    // Ein Spieler dominiert: ab dem 3. Viertel doppeln lassen (gute Coaches erkennen es öfter)
    if (!d.tac.stop && q >= 3) {
      const top = o2.court.reduce((b, l) => l.box.pts > b.box.pts ? l : b, o2.court[0]);
      if (top && top.box.pts >= 20 && top.box.pts >= o2.score * 0.32 && rng.chance(skill * 0.7)) { d.tac.stop = top.p.id; coachLog(d.side, `${name2} lässt ${name(top)} ab jetzt doppeln (${top.box.pts} Punkte)`, true); return; }
    }
    if (isZone && spot.n >= 7 && ppp(spot) >= 1.3 && rng.chance(skill)) { d.tac.defense = 'man'; coachLog(d.side, `${name2} stellt von Zone auf Mann-Mann um (${spot.pts} Punkte aus ${spot.n} Spot-ups)`, true); return; }
    if (d.tac.defense === 'switch' && iso.n >= 6 && ppp(iso) >= 1.2 && rng.chance(skill)) { d.tac.defense = 'man'; coachLog(d.side, `${name2} hört auf zu switchen: Mismatches kosten ${iso.pts} Punkte`, true); return; }
    if (!isZone && d.tac.defense === 'man' && pnr.n + roll.n >= 8 && (pnr.pts + roll.pts) / (pnr.n + roll.n) >= 1.15 && rng.chance(skill)) {
      const cur = d.tac.pnrD;
      const next = ppp(roll) > ppp(pnr) + 0.2 ? (cur === 'drop' ? 'ice' : 'drop') : (cur === 'drop' || cur === 'ice' ? (rng.chance(0.5) ? 'hedge' : 'blitz') : cur === 'hedge' ? 'blitz' : 'drop');
      if (next !== cur) { const n: Record<string, string> = { drop: 'Drop', hedge: 'Hedge', blitz: 'Blitz', switch: 'Switch', ice: 'Ice' }; d.tac.pnrD = next as typeof d.tac.pnrD; coachLog(d.side, `${name2} ändert die Pick-and-Roll-Verteidigung: ${n[cur ?? 'drop']} → ${n[next]}`, true); }
    }
  }

  // ---- Spielablauf ----
  const quarterBreak = (half: boolean) => {
    for (const st of sides) { for (const l of st.live) l.energy = Math.min(1, l.energy + (half ? 0.25 : 0.1)); st.teamFouls = 0; }
  };
  const startPoss: 0 | 1 = possession;
  let finished = false;
  const viz: VizEvent[] = [];
  if (o.record) res.viz = viz;
  function step(): boolean {
    if (finished) return true;
    if (clock > 0.5) {
      const ps = possession, before = sides[ps].score, c0 = clock; curAct = ''; vz = null;
      const on0: [string[], string[]] | undefined = o.record ? [sides[0].court.map(l => l.p.id), sides[1].court.map(l => l.p.id)] : undefined;
      const sys0 = sides[ps].tac.offense ?? 'balanced', def0 = sides[1 - ps].tac.defense;
      const to0 = lastTO; lastTO = undefined; vzPf = undefined;
      possessionStep();
      if (curAct) { const a = (sides[ps].acts[curAct] ??= { n: 0, pts: 0 }); a.n++; a.pts += sides[ps].score - before; }
      for (const st of sides) { st.huddle = false; if (st.tmp?.length) st.tmp = st.tmp.filter(t => { if (t.on !== ps) return true; t.left--; if (t.left > 0) return true; for (const l of sides[t.who].live) l.form -= t.d; return false; }); }
      // Verletzungen im Spiel: Risiko je Spielsekunde (steigt mit Müdigkeit, Verletzungsanfälligkeit, schlechter Fitness)
      const dt = Math.max(0, c0 - clock);
      for (const st of sides) for (const l of st.court) {
        if (l.out) continue;
        const risk = 0.0045 * (dt / 1800) * (0.5 + l.p.hidden.injuryProne / 100) * (1.6 - l.energy * 0.6) * (1 + (100 - (l.p.fitness ?? 100)) / 80);
        if (rng.chance(risk)) { l.out = true; res.injuries.push({ pid: l.p.id, side: st.side }); log(st.side, `${name(l)} verletzt sich und muss vom Feld`, 'injury'); coachLog(st.side, `${name(l)} fällt verletzt aus`, false); }
      }
      if (o.record) viz.push({ ...(vz ?? {}), side: ps, act: curAct || 'other', q, t: Math.max(0, Math.round(clock)), dur: Math.max(1, c0 - clock), pts: sides[ps].score - before, on: on0, sys: sys0, def: def0, pf: vzPf, tout: to0 } as VizEvent);
      if (orebReset && clock <= 0.5) orebReset = false;
      return false;
    }
    sides[0].q.push(sides[0].score - sumArr(sides[0].q));
    sides[1].q.push(sides[1].score - sumArr(sides[1].q));
    if (q >= 4 && sides[0].score !== sides[1].score) { finish(); return true; }
    q++;
    if (q > 4) res.ot++;
    clock = q > 4 ? rules.otSec : rules.quarterSec;
    quarterBreak(q === 3);
    if (q <= 4) { adjustDefense(sides[0], sides[1]); adjustDefense(sides[1], sides[0]); }
    possession = q === 2 || q === 3 ? (1 - startPoss) as 0 | 1 : startPoss;
    if (q > 4) possession = rng.chance(0.5) ? 0 : 1;
    orebReset = false; transitionNext = false;
    substitutions(sides[0]); substitutions(sides[1]);
    if (q > 4) log(0, `Verlängerung ${q - 4}`, 'period'); else log(0, `${q}. Viertel`, 'period');
    if (q > 8) { finish(); return true; } // Sicherheitsnetz
    return false;
  }
  const liveOf = (l: Live) => ({ id: l.p.id, energy: l.energy, fouls: l.fouls, pts: l.box.pts, tech: l.tech ?? 0 });
  return {
    step, viz,
    result() { if (!finished) { while (!step()) { /* zu Ende */ } } return res; },
    state(): LiveState {
      return { call: [sides[0].call, sides[1].call], clockMode: [sides[0].clockMode ?? 'auto', sides[1].clockMode ?? 'auto'], q, clock, score: [sides[0].score, sides[1].score], possession, timeouts: [sides[0].timeouts, sides[1].timeouts], teamFouls: [sides[0].teamFouls, sides[1].teamFouls], done: finished,
        court: [sides[0].court.map(liveOf), sides[1].court.map(liveOf)],
        bench: [sides[0].live.filter(l => !l.onCourt).map(l => ({ ...liveOf(l), out: l.out })), sides[1].live.filter(l => !l.onCourt).map(l => ({ ...liveOf(l), out: l.out }))],
        tac: [sides[0].tac, sides[1].tac] };
    },
    setTactics(side, t) { Object.assign(sides[side].tac, t); },
    timeout(side) {
      const st = sides[side]; if (st.timeouts <= 0 || finished) return false;
      st.timeouts--; sides[1 - side].run = 0; st.huddle = true;
      for (const l of st.live) l.energy = Math.min(1, l.energy + 0.03);
      log(side, `Auszeit ${st.team.name}`, 'timeout'); lastTO = side;
      return true;
    },
    sub(side, outId, inId) {
      const st = sides[side]; const i = st.court.findIndex(l => l.p.id === outId); const inn = st.live.find(l => l.p.id === inId && !l.onCourt && !l.out);
      if (i < 0 || !inn) return false;
      st.court[i].onCourt = false; inn.onCourt = true; st.court[i] = inn;
      log(side, `Wechsel: ${name(inn)} für ${name(sides[side].live.find(l => l.p.id === outId)!)}`, 'sub');
      return true;
    },
    huddle(side, kind) {
      const st = sides[side], opp = sides[1 - side];
      if (!st.huddle) return { ok: false, text: 'Eine Ansage geht nur direkt in der eigenen Auszeit.' };
      st.huddle = false;
      const cq = st.coach ? st.coach.rating / 100 : 0.5; // guter Coach, bessere Umsetzung
      const add = (who: SideState, d: number, left: number, on: 0 | 1) => { for (const l of who.live) l.form += d; (st.tmp ??= []).push({ d, left, on, who: who.side }); };
      let text: string;
      if (kind === 'play') { add(st, 0.05 + cq * 0.06, 1, st.side); text = 'Du zeichnest einen Spielzug auf: Der nächste Angriff ist gut vorbereitet.'; }
      else if (kind === 'fire') { for (const l of st.court) l.energy = Math.min(1, l.energy + 0.04); add(st, 0.015 + cq * 0.02, 6, st.side); text = 'Die Mannschaft ist heiß: mehr Energie für die nächsten Minuten.'; }
      else { add(opp, -(0.03 + cq * 0.04), 4, opp.side); text = 'Klare Ansage in der Verteidigung: Der Gegner bekommt es in den nächsten Angriffen schwerer.'; }
      log(side, `Ansage in der Auszeit: ${kind === 'play' ? 'Spielzug gezeichnet' : kind === 'fire' ? 'Team angefeuert' : 'Defense gefordert'}`, 'speech');
      return { ok: true, text };
    },
    manual(side, on) { sides[side].manual = on; },
    callPlay(side, act, pid) { sides[side].call = act || pid ? { act, pid } : undefined; },
    clock(side, m) { sides[side].clockMode = m; },
    speech(side, kind) {
      const st = sides[side];
      if (st.spoke || q !== 3 || clock < rules.quarterSec - 0.5) return { ok: false, text: 'Die Ansprache geht nur einmal, in der Halbzeitpause.', delta: 0 };
      st.spoke = true;
      const m = margin(side);
      let d: number, text: string;
      if (kind === 'praise') { d = m >= 0 ? 0.07 : -0.03; text = m >= 0 ? 'Das Lob kommt an: Das Team geht mit breiter Brust raus.' : 'Lob trotz Rückstand? Die Spieler wirken zu entspannt.'; }
      else if (kind === 'demand') { d = m < 0 ? 0.09 : m >= 8 ? -0.04 : 0.03; text = m < 0 ? 'Deine klaren Worte wecken das Team auf.' : m >= 8 ? 'Kritik bei klarer Führung nervt die Spieler.' : 'Die Mannschaft nimmt die Forderung an.'; }
      else { d = 0.035; text = 'Ruhige Worte: Das Team bleibt konzentriert.'; }
      for (const l of st.live) {
        // Spieler mit viel Ego reagieren schlechter auf Kritik, Leader und Arbeiter besser
        const pers = kind === 'demand' ? (50 - l.s.ego) / 400 * Math.sign(d || 1) : 0;
        l.form += d + pers * 0.1;
      }
      log(side, `Halbzeitansprache ${st.team.name}: ${kind === 'praise' ? 'Lob' : kind === 'demand' ? 'Forderung' : 'Ruhe'}`, 'speech');
      return { ok: true, text, delta: d };
    },
    peek() { return res; },
    box(side) { return sides[side].live.map(l => ({ ...l.box, min: Math.round(l.box.sec / 6) / 10 })); },
  };

  function finish() {
  finished = true;
  // Abschluss: Box Score
  res.acts = [sides[0].acts, sides[1].acts];
  res.tacEnd = [{ pnrD: sides[0].tac.pnrD, defense: sides[0].tac.defense }, { pnrD: sides[1].tac.pnrD, defense: sides[1].tac.defense }];
  for (const st of sides) {
    res.score[st.side] = st.score;
    res.quarters[st.side] = st.q;
    res.box[st.side] = st.live.map(l => {
      l.box.min = Math.round(l.box.sec / 6) / 10;
      if (l.box.sec > 0) l.box.gp = 1;
      return l.box;
    }).sort((a, b) => (Number(b.starter) - Number(a.starter)) || b.sec - a.sec);
  }
  }
}

function avg(arr: Live[], k: keyof Skills) { let s = 0; for (const l of arr) s += l.s[k]; return s / arr.length; }
function sumArr(a: number[]) { let s = 0; for (const x of a) s += x; return s; }

/** Koordinaten auf Halbfeld (Meter): Korb bei (0, 1.6), x von −7.5 bis 7.5, y von 0 bis 14. */
function shotXY(zone: Zone): { x: number; y: number } {
  const r = Math.random;
  const polar = (rMin: number, rMax: number, aMin: number, aMax: number) => {
    const rad = rMin + r() * (rMax - rMin), a = aMin + r() * (aMax - aMin);
    return { x: +(Math.cos(a) * rad).toFixed(2), y: +(1.6 + Math.sin(a) * rad).toFixed(2) };
  };
  switch (zone) {
    case 'rim': return polar(0.2, 1.3, 0.1, Math.PI - 0.1);
    case 'paint': return polar(1.4, 4.5, 0.3, Math.PI - 0.3);
    case 'mid': return polar(4.6, 6.6, 0.15, Math.PI - 0.15);
    case 'c3': return { x: +((r() < 0.5 ? -1 : 1) * (6.75 + r() * 0.4)).toFixed(2), y: +(0.3 + r() * 2.2).toFixed(2) };
    case 'ab3': return polar(7.3, 8.6, 0.38, Math.PI - 0.38);
  }
}

// Gemeinsame 2D-Zeichnung eines Angriffs (Laufwege, Pass, Wurf, Block, Rebound): Live-Spiel und Wiederholung der entscheidenden Szene.
import type { VizEvent } from '../engine/sim';
import type { Team, Player } from '../engine/types';
import { ACT_NAMES } from '../engine/playbook';
import { COURT_FIBA, COURT_NBA, courtPainter, kits } from './court-draw';
import { contrast } from './components';

// Halbfeld-Koordinaten in Metern: x = Abstand von der Grundlinie, y = seitlich (Korb bei x=1.6, y=0)
type XY = [number, number];
const SPOTS: Record<string, XY[]> = {
  // PG, SG, SF, PF, C
  base: [[8.2, 0], [6.2, 5.2], [1.2, 6.6], [5.2, -4.6], [2.8, -2.2]],
  fiveout: [[8.2, 0], [6.4, 5.4], [1.0, 6.6], [6.4, -5.4], [1.0, -6.6]],
};
const lerp = (a: XY, b: XY, k: number): XY => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
const hash = (s: string) => { let x = 0; for (const ch of s) x = (x * 31 + ch.charCodeAt(0)) >>> 0; return x; };
const RIM: XY = [1.6, 0];
/** Wurfanimation: Absprung, Ballflug mit Bogen (Höhe), Korb/Netz oder Abpraller zum Rebound.
 *  Rückgabe: Ball am Boden (Schatten), Höhe in Metern-Äquivalent, Netz-Swish, Ring-Wackeln, Sprung des Schützen, Rebound-Punkt */
export function shotAnim(ev: VizEvent, S: XY, p3: number, dunk: boolean) {
  const seed = hash(`${ev.q}${ev.t}${ev.shooter}`);
  const dist = Math.hypot(S[0] - RIM[0], S[1] - RIM[1]);
  const close = ev.zone === 'rim';
  const tUp = close ? 0.35 : 0.15, tFly = close ? 0.62 : 0.68;
  let g: XY = S, z = 0, swish = 0, shake = 0, jump = 0, reb: XY | null = null, inRim = false;
  const ang = ((seed >> 3) % 360) * Math.PI / 180, len = 1.6 + ((seed >> 9) % 30) / 10;
  const rebSpot: XY = [Math.max(0.6, RIM[0] + Math.abs(Math.cos(ang)) * len), RIM[1] + Math.sin(ang) * len];
  const blocked = !!ev.blocker && !ev.made;
  const tB = tUp + (tFly - tUp) * 0.28;
  if (blocked && p3 >= tB) {
    // Block: Ball wird kurz nach dem Abwurf weggeschlagen und springt zum Rebound
    const from: XY = close ? [2.0, S[1] * 0.3] : S; const to: XY = [RIM[0] + 0.25, RIM[1]];
    const pb = lerp(from, to, 0.28); const q = (p3 - tB) / (1 - tB);
    const out: XY = [pb[0] + (rebSpot[0] - pb[0]) * 1.1, rebSpot[1] + (rebSpot[1] > 0 ? 0.8 : -0.8)];
    g = lerp(pb, out, ease(q)); z = Math.abs(Math.sin(q * Math.PI * 2.5)) * 1.1 * (1 - q) + (1 - q) * 0.5;
    return { g, z, swish: 0, shake: 0, jump: 0, reb: out, inRim: false, close, blocked: true, blockK: Math.min(1, (p3 - tB) * 8) };
  }
  if (p3 < tUp) { const u = p3 / tUp; jump = close ? 0.2 : Math.sin(u * Math.PI / 2) * 0.35; z = jump * 1.2 + (close ? 0 : 0.4); g = close ? lerp(S, [2.0, S[1] * 0.3], ease(u)) : S; }
  else if (p3 < tFly) {
    const f = (p3 - tUp) / (tFly - tUp);
    const from: XY = close ? [2.0, S[1] * 0.3] : S;
    const to: XY = ev.made ? RIM : [RIM[0] + 0.25, RIM[1] + ((seed & 1) ? 0.25 : -0.25)];
    g = lerp(from, to, close ? ease(f) : f);
    const apex = close ? (dunk ? 0.6 : 0.9) : 1.2 + dist * 0.28;
    z = (close ? 0.5 : 0.8) + apex * 4 * f * (1 - f) + (dunk ? 0.6 : 0) * f;
    jump = close ? 0.35 * (1 - f * 0.5) : 0.35 * (1 - f);
  } else {
    const r = (p3 - tFly) / (1 - tFly);
    if (ev.made) {
      g = RIM; inRim = true; z = Math.max(0, 0.9 - r * 2.2); swish = Math.max(0, 1 - Math.abs(r - 0.2) * 4); shake = dunk ? Math.max(0, 1 - r * 2) : 0;
    } else {
      reb = rebSpot;
      const rr = Math.min(1, r * 1.25); g = lerp([RIM[0] + 0.25, RIM[1]], reb, ease(rr)); z = Math.abs(Math.sin(rr * Math.PI * 2)) * 0.9 * (1 - rr) + (1 - rr) * 0.4; shake = Math.max(0, 0.6 - r * 2);
    }
  }
  return { g, z, swish, shake, jump, reb, inRim, close, blocked: false, blockK: 0 };
}
const ease = (k: number) => k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;

/** Laufwege je Spielzug: Start (Aufstellung) → Aktion → Abschluss. Gibt Positionen der 5 Angreifer und den Ball zurück. */
export const E1 = (ev: VizEvent) => (!ev.tov && !!ev.shooter) ? 0.28 : 0.35;
export function choreo(ev: VizEvent, ids: string[], k: number, sys: string): { off: XY[]; ball: XY; arc: number; p3: number; iS: number; shot: boolean } {
  const base = (sys === 'fiveout' ? SPOTS.fiveout : SPOTS.base).map(p => [...p] as XY);
  const iH = Math.max(0, ids.indexOf(ev.handler ?? ids[0]));
  const iS = ev.shooter ? Math.max(0, ids.indexOf(ev.shooter)) : iH;
  const big = 4 === iH ? 3 : 4;
  const off = base.map(p => [...p] as XY);
  const shotSpot: XY = ev.x !== undefined && ev.y !== undefined ? [Math.max(0.3, ev.y), ev.x] : [2, 0];
  let ball: XY = off[iH]; let arc = 0;
  const shot = !ev.tov && !!ev.shooter;
  const e1 = shot ? 0.28 : 0.35, e2 = shot ? 0.58 : 0.75;
  const p1 = Math.min(1, k / e1), p2 = Math.max(0, Math.min(1, (k - e1) / (e2 - e1))), p3 = Math.max(0, Math.min(1, (k - e2) / (1 - e2)));
  // Phase 1: Ball nach vorne bringen
  for (let i = 0; i < 5; i++) off[i] = lerp([base[i][0] + 6, base[i][1] * 0.6], base[i], ease(p1));
  ball = off[iH];
  // Phase 2: Spielzug
  const act = ev.act;
  if (act === 'pnr' || act === 'roll') {
    const scr: XY = [off[iH][0] + 0.6, off[iH][1] + 1.2];
    off[big] = lerp(base[big], scr, ease(Math.min(1, p2 * 2)));
    if (p2 > 0.5) { const r = ease((p2 - 0.5) * 2); off[big] = lerp(scr, act === 'roll' ? (ev.zone === 'ab3' || ev.zone === 'c3' ? [6.6, 3.5] : [2.2, 0.6]) : scr, r); off[iH] = lerp(base[iH], [5.2, -1.5], r); }
    ball = off[iH];
    if (act === 'roll' && p2 > 0.8) ball = lerp(off[iH], off[iS], ease((p2 - 0.8) * 5));
  } else if (act === 'cut') {
    off[iS] = lerp(base[iS], [1.9, base[iS][1] > 0 ? 0.8 : -0.8], ease(p2));
    ball = p2 > 0.7 ? lerp(off[iH], off[iS], ease((p2 - 0.7) / 0.3)) : off[iH];
  } else if (act === 'post') {
    off[iS] = lerp(base[iS], [2.6, base[iS][1] > 0 ? 2.2 : -2.2], ease(Math.min(1, p2 * 1.6)));
    ball = p2 > 0.5 ? lerp(off[iH], off[iS], ease(Math.min(1, (p2 - 0.5) * 3))) : off[iH];
  } else if (act === 'iso') {
    for (let i = 0; i < 5; i++) if (i !== iS) off[i] = lerp(base[i], [base[i][0] < 3 ? 1 : 6.8, base[i][1] * 1.15], ease(p2));
    off[iS] = lerp(iS === iH ? base[iH] : base[iS], [7, iS % 2 ? 3 : -3], ease(p2)); ball = iS === iH ? off[iS] : (p2 > 0.3 ? lerp(off[iH], off[iS], ease(Math.min(1, (p2 - 0.3) / 0.25))) : off[iH]);
  } else if (act === 'offscreen' || act === 'handoff') {
    const tgt: XY = act === 'handoff' ? [6.8, base[iS][1] > 0 ? 3 : -3] : [5.8, base[iS][1] > 0 ? 5.6 : -5.6];
    off[iS] = lerp([1.5, base[iS][1] * 0.3], tgt, ease(p2));
    ball = p2 > 0.6 ? lerp(off[iH], off[iS], ease((p2 - 0.6) / 0.4)) : off[iH];
  } else if (act === 'spot') {
    off[iH] = lerp(base[iH], [3.6, 0.5], ease(Math.min(1, p2 * 1.4)));
    ball = p2 > 0.7 ? lerp(off[iH], off[iS], ease((p2 - 0.7) / 0.3)) : off[iH];
  } else if (act === 'trans') {
    for (let i = 0; i < 5; i++) off[i] = lerp([base[i][0] + 14 - k * 10, base[i][1]], base[i], ease(k));
    ball = off[iS];
  } else { ball = off[iS]; }
  // Schütze läuft zum Wurfort
  if (!ev.tov && ev.shooter) { off[iS] = lerp(off[iS], shotSpot, ease(Math.min(1, p2 * 1.3))); if (act !== 'trans') ball = lerp(ball, off[iS], ease(Math.max(0, Math.min(1, (p2 - 0.8) / 0.2)))); }
  // Phase 3: Abschluss (Würfe zeichnet shotAnim)
  if (p3 > 0 && ev.tov) ball = lerp(ball, [ball[0] + 3, ball[1] + 2], p3);
  if (shot) { ball = off[iS]; if (ev.zone === 'rim' && p3 > 0) off[iS] = lerp(off[iS], [2.0, off[iS][1] * 0.3], ease(Math.min(1, p3 / 0.55))); }
  return { off, ball, arc, p3, iS, shot };
}


/** Stand am Ende eines Angriffs (Spielfeld-Koordinaten): Startpunkt des nächsten, damit das Spiel ohne Sprünge weiterläuft. */
export interface Snap { pos: Record<string, XY>; ball: XY; holder?: string; hSide?: 0 | 1; side: 0 | 1; tip?: boolean }
export interface PlayFrame { ev: VizEvent; offIds: string[]; defIds: string[]; sys: string; defScheme: string; from?: Snap | null; note?: string }

const KNOWN_ACTS = new Set(['pnr', 'roll', 'cut', 'post', 'iso', 'offscreen', 'handoff', 'spot']);
const ftCount = (ev: VizEvent) => foulOnly(ev) ? ev.pf!.fts : !ev.ft ? 0 : ev.made ? 1 : (ev.zone === 'c3' || ev.zone === 'ab3' ? 3 : 2);
/** Angriff endet mit einem Foul ohne Wurf (Bonus, Hack-a-Player, taktisches Foul): nur Pfiff und Freiwürfe */
export const foulOnly = (ev: VizEvent) => !!ev.pf && ev.pf.kind !== 'off' && ev.pf.kind !== 'reach' && !ev.shooter && !ev.tov;
/** Pfiff mitten im Angriff (Foul ohne Freiwürfe oder Bonus-Foul): kurze Unterbrechung vor dem Spielzug bzw. den Freiwürfen */
const hasWhistle = (ev: VizEvent) => !!ev.pf && ev.pf.kind !== 'off';
/** Einwurf in der Vorfeld nach eigener Auszeit in den letzten 2 Minuten des 4. Viertels bzw. der Verlängerung (NBA und FIBA) */
export const frontInbound = (ev: VizEvent) => ev.tout === ev.side && ev.q >= 4 && ev.t + ev.dur <= 120;
type Mode = 'none' | 'inbound' | 'outlet';
/** Ablauf eines Angriffs in Spielzeit-Sekunden: Umschalten/Einwurf (a), Ballzirkulation (b), Spielzug + Abschluss (c), Freiwürfe (Rest). */
export function plan(ev: VizEvent, from?: Snap | null) {
  const shot = !ev.tov && !!ev.shooter;
  const mode: Mode = !from ? 'none' : from.holder && from.hSide === ev.side ? 'outlet' : 'inbound';
  const same = !!from && from.side === ev.side;
  const front = mode === 'inbound' && frontInbound(ev);
  const tA = mode === 'none' ? 0 : mode === 'inbound' ? (same || front ? 2.5 : 5) : same ? 1.6 : ev.act === 'trans' ? 2.6 : 4;
  const fo = foulOnly(ev);
  const tC = fo ? 0 : shot ? 6 : 4;
  const tP = hasWhistle(ev) && (mode !== 'none' || fo) ? (fo ? 2.4 : 3.4) : 0;
  const tB = mode === 'none' || ev.act === 'trans' ? 0 : Math.max(0, ev.dur - tA - (fo ? 1 : 4));
  const passes = tB < 2.5 ? 0 : tB < 6 ? 2 : tB < 11 ? 3 : 4;
  const nF = ftCount(ev); const tF = nF ? 1.6 + nF * 2.2 : 0;
  const tot = tA + tB + tP + tC + tF;
  return { mode, same, front, a: tA / tot, b: (tA + tB) / tot, p: (tA + tB + tP) / tot, c: (tA + tB + tP + tC) / tot, passes, nF, tot, fo };
}

/** Spieluhr und Wurfuhr beim Fortschritt k: verstrichene Spielzeit des Angriffs (Uhr steht während des Pfiffs)
 *  und Wurfuhr (nach einem Foul ohne Freiwürfe im Vorfeld auf mindestens 14 s, NBA und FIBA). */
export function clockAt(ev: VizEvent, from: Snap | null | undefined, k: number): { el: number; shot: number } {
  const P = plan(ev, from);
  const stop = P.p - P.b; // Pfiff-Phase: Uhr steht
  const run = Math.max(0.3, P.c - stop);
  const kk = k < P.b ? k : k < P.p ? P.b : k - stop;
  const el = ev.dur * Math.min(1, kk / run);
  const sc0 = P.mode === 'outlet' && P.same ? 14 : 24;
  let shot = sc0 - el;
  if (stop > 0 && !P.fo && k >= P.b) { const elW = ev.dur * Math.min(1, P.b / run); const reset = Math.max(14, sc0 - elW); shot = reset - (el - elW); }
  return { el, shot: Math.max(0, Math.min(24, Math.ceil(shot))) };
}
/** Zeitpunkte (k) der Pfiffe in einem Angriff: Foul mitten im Angriff, Foul beim Wurf, Ballverlust ohne Steal (Schrittfehler, Offensivfoul …) */
export function whistleAt(ev: VizEvent, from?: Snap | null): number[] {
  const P = plan(ev, from); const out: number[] = [];
  if (P.p > P.b) out.push(P.b);
  else if (P.fo) out.push(Math.max(0.02, P.b));
  if (ev.ft && !P.fo) out.push(P.c * 0.97);
  else if (ev.tov && !ev.stealer) out.push(P.c * 0.9);
  return out;
}

/** Dauer der Animation eines Angriffs in ms (bei Tempo 1). Mit from: ganzer Angriff (Umschalten, Aufbau, Spielzug, Freiwürfe). */
export function playDuration(ev: VizEvent, from?: Snap | null) {
  const P = plan(ev, from);
  const freeThrows = P.nF ? (1.6 + P.nF * 2.2) * 280 : 0;
  if (P.mode === 'none') return (ev.shooter && !ev.tov ? Math.min(3600, 1500 + ev.dur * 70) : Math.min(2600, 500 + ev.dur * 85)) + freeThrows + (P.fo ? 900 : 0);
  return Math.max(2600, Math.min(9500, 700 + P.tot * 285));
}

/** Getroffene Freiwürfe eines Angriffs */
const ftMade = (ev: VizEvent) => foulOnly(ev) ? Math.min(ev.pf!.fts, ev.pts) : ev.made ? ev.pts - (ev.zone === 'c3' || ev.zone === 'ab3' ? 3 : 2) : ev.pts;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const seg = (k: number, a: number, b: number) => clamp01((k - a) / (b - a));

/** Liefert draw(frame, k): zeichnet Feld und den Angriff beim Fortschritt k (0…1). */
export function makePlayDrawer(ctx: CanvasRenderingContext2D, W: number, H: number, ruleset: string, h: Team, a: Team, players: Record<string, Player>) {
    const CS = ruleset === 'NBA' ? COURT_NBA : COURT_FIBA;
    const { sc, HL, HW, P, court, hoop } = courtPainter(ctx, W, H, CS, h);
    const [homeC, awayC] = kits(h, a);
    const OFF = 1.6 - CS.rim;
    const toCourt = (side: 0 | 1, p: XY): XY => { const dir = side === 0 ? 1 : -1; return [dir * (HL - p[0] + OFF), Math.max(-HW + 0.3, Math.min(HW - 0.3, p[1])) * dir]; };
    const toHalf = (side: 0 | 1, c: XY): XY => { const dir = side === 0 ? 1 : -1; return [HL + OFF - c[0] * dir, c[1] * dir]; };
    const FAR = 2 * HL + OFF; // eigene Grundlinie des Angreifers (Halbfeld-Koordinaten)
    const jersey = (pid: string) => players[pid]?.jersey ?? 0;
    const hits: { id: string; x: number; y: number; r: number }[] = [];
    function dot(p: XY, fill: string, ring: string, label: string, hi = false, lift = 0, id = '') {
      const [px, py0] = P(p[0], p[1]); const py = py0 - lift * sc;
      if (id) hits.push({ id, x: px, y: py, r: 0.55 * sc * 1.6 });
      if (lift > 0) { ctx.beginPath(); ctx.ellipse(px, py0 + 0.2 * sc, 0.5 * sc, 0.25 * sc, 0, 0, 7); ctx.fillStyle = '#0005'; ctx.fill(); }
      ctx.beginPath(); ctx.arc(px, py, 0.55 * sc * (1 + lift * 0.25), 0, 7); ctx.fillStyle = fill; ctx.fill(); ctx.lineWidth = hi ? 4 : 2.5; ctx.strokeStyle = hi ? '#fff' : ring; ctx.stroke();
      ctx.fillStyle = contrast(fill); ctx.font = `bold ${Math.round(sc * 0.55)}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(label, px, py + 1);
    }
    const ZONES: Record<string, XY[]> = { zone32: [[6.5, 0], [5.5, 4], [5.5, -4], [2, 2.5], [2, -2.5]], zone131: [[8, 0], [4.8, 4.5], [4.5, 0], [4.8, -4.5], [1.8, 0]], zone: [[5.6, 2.2], [5.6, -2.2], [2.6, 4], [2.6, -4], [2, 0]] };
    /** Verteidiger-Positionen zu den Angreifern (Mann gegen Mann: zwischen Gegenspieler und Korb; Zone: Raum halten, zum Ball schieben). Weit vorne (Ganzfeld) eng am Mann. */
    const guard = (off: XY[], scheme: string): XY[] => {
      const Z = ZONES[scheme];
      return off.map((p, i) => {
        const man: XY = [p[0] - (Math.min(p[0], 12) - 1.6) * 0.22, p[1] * 0.85];
        if (!Z) return man;
        const zp = lerp(Z[i], [p[0] * 0.3 + Z[i][0] * 0.7, p[1] * 0.3 + Z[i][1] * 0.7], 0.5);
        return p[0] > 11 ? lerp(zp, [p[0] - 1, p[1] * 0.8], clamp01((p[0] - 11) / 6)) : zp; // erst zurücklaufen, dann Zone
      });
    };
    type Scene = { off: XY[]; def: XY[]; ball: XY; z: number; flight: boolean; label: string; hi?: string; sh?: ReturnType<typeof shotAnim> & { dunk: boolean }; p3: number; iS: number; cI: number; word?: string; hoopFx?: [number, number]; cap?: string; wordAt?: XY };

    function scene(f: PlayFrame, k: number): Scene {
      const ev = f.ev; const side = ev.side; const ids = f.offIds;
      const Pl = plan(ev, f.from);
      const T = (f.sys === 'fiveout' ? SPOTS.fiveout : SPOTS.base).map(p => [...p] as XY);
      const iH = Math.max(0, ids.indexOf((Pl.fo ? ev.pf!.on : ev.handler) ?? ids[0]));
      const abbr = (side === 0 ? h : a).abbr;
      const actName = ACT_NAMES[ev.act as keyof typeof ACT_NAMES] ?? ev.act;
      const ms = playDuration(ev, f.from); const bounce = (kk: number) => 0.08 + Math.abs(Math.sin(kk * Math.PI * ms / 1000 * 2.4)) * 0.32;
      // Phase A: Einwurf / Umschalten / Offensivrebound
      if (Pl.mode !== 'none' && k < Pl.b) {
        const from = f.from!;
        const bench: XY = toHalf(side, [0, -HW + 0.35]); // Einwechslung: kommt vom Kampfgericht an der Mittellinie
        const S = ids.map((id, i) => from.pos[id] ? toHalf(side, from.pos[id]) : (Object.keys(from.pos).length ? bench : T[i]));
        const SD = f.defIds.map((id, i) => from.pos[id] ? toHalf(side, from.pos[id]) : (Object.keys(from.pos).length ? bench : guard(T, f.defScheme)[i]));
        if (k < Pl.a) {
          const u = k / Pl.a; const off = S.map(p => [...p] as XY);
          let ball: XY = toHalf(side, from.ball); let flight = false; let label = '';
          if (Pl.mode === 'inbound') {
            const inb = iH === 4 ? 3 : 4; const bh = ball; const sgn = S[inb][1] >= 0 ? 1 : -1;
            const side_ = Pl.front || (bh[0] < FAR - 7 && bh[0] > 4); // Einwurf von der Seite (z. B. nach Ballverlust ins Aus oder im Vorfeld nach Auszeit)
            const ix = Pl.front ? 8.4 : bh[0];
            const IB: XY = side_ ? [ix, sgn * (HW + 0.4)] : [FAR + 0.45, sgn * 1.2];
            const R: XY = side_ ? [ix - 1.5, sgn * (HW - 2.6)] : [FAR - 3, -sgn * 2.6];
            for (let i = 0; i < 5; i++) off[i] = lerp(S[i], T[i], ease(seg(u, 0.1, 1)));
            off[inb] = u < 0.3 ? lerp(S[inb], IB, ease(seg(u, 0, 0.25))) : lerp(IB, T[inb], ease(seg(u, 0.36, 1)));
            off[iH] = u < 0.3 ? lerp(S[iH], R, ease(u / 0.3)) : lerp(R, T[iH], ease(seg(u, 0.3, 1)));
            if (u < 0.25) ball = lerp(bh, off[inb], ease(u / 0.25));
            else if (u < 0.3) ball = off[inb];
            else if (u < 0.38) { ball = lerp(off[inb], off[iH], (u - 0.3) / 0.08); flight = true; }
            else ball = off[iH];
            label = Pl.front ? 'Einwurf im Vorfeld nach Auszeit' : side_ ? 'Einwurf' : Pl.same ? 'Einwurf' : 'Einwurf · Spielaufbau';
          } else {
            const ri = Math.max(0, ids.indexOf(from.holder!));
            for (let i = 0; i < 5; i++) off[i] = lerp(S[i], T[i], ease(seg(u, 0.05 + (i % 3) * 0.04, 1)));
            if (ri === iH) { off[iH] = lerp(S[iH], T[iH], ease(u)); ball = off[iH]; if (from.tip && u < 0.25) { const c0 = toHalf(side, from.ball); ball = lerp(c0, off[iH], ease(u / 0.25)); flight = true; } }
            else {
              const R: XY = [S[ri][0] + (T[iH][0] - S[ri][0]) * 0.35, (S[ri][1] >= 0 ? -1 : 1) * Math.min(HW - 1.5, 4.5)];
              off[ri] = u < 0.2 ? S[ri] : lerp(S[ri], T[ri], ease(seg(u, 0.2, 1)));
              off[iH] = u < 0.3 ? lerp(S[iH], R, ease(u / 0.3)) : lerp(R, T[iH], ease(seg(u, 0.3, 1)));
              if (u < 0.22) ball = off[ri]; else if (u < 0.32) { ball = lerp(off[ri], off[iH], (u - 0.22) / 0.1); flight = true; } else ball = off[iH];
            }
            label = from.tip ? 'Sprungball' : Pl.same ? 'Offensivrebound' : ev.act === 'trans' ? 'Schnellangriff' : 'Umschalten';
          }
          const G = guard(off, f.defScheme);
          const def = SD.map((p, i) => lerp(p, G[i], ease(clamp01(u * 1.35))));
          return { off, def, ball, z: flight ? (from.tip && u < 0.25 ? 0.6 + 2.2 * Math.sin(Math.PI * Math.min(1, u / 0.25)) * (1 - u / 0.25 * 0.6) : 0.55) : bounce(k), flight, label: `${abbr}: ${label}`, p3: 0, iS: iH, cI: -1, hi: ids[iH] };
        }
        // Phase B: Ballzirkulation mit Pässen, Dribbling und Bewegung ohne Ball
        const u = (k - Pl.a) / (Pl.b - Pl.a); const seed = hash(`${ev.q}${ev.t}${ev.handler}`);
        const off = T.map((p, i) => { const ph = ((seed >>> (i * 3)) % 7) + u * 7; const amp = (i === iH ? 0.6 : 1.1) * Math.sin(Math.PI * u); return [p[0] + Math.cos(ph) * amp * 0.9, p[1] + Math.sin(ph * 0.8) * amp] as XY; });
        const seq = [iH]; const perim = [0, 1, 2, 3];
        for (let j = 1; j < Pl.passes; j++) { const c = perim.filter(x => x !== seq[j - 1]); seq.push(c[(seed >>> (j * 4)) % c.length]); }
        if (Pl.passes > 0) seq.push(iH); if (seq.length > 2 && seq[seq.length - 2] === iH) seq.splice(seq.length - 2, 1, perim.filter(x => x !== iH && x !== seq[seq.length - 3])[0]);
        let ball: XY = off[iH]; let flight = false; let holder = iH;
        if (seq.length > 1) {
          const n = seq.length - 1; const j = Math.min(n - 1, Math.floor(u * n)); const v = u * n - j;
          if (v < 0.68) { holder = seq[j]; ball = off[holder]; } else { ball = lerp(off[seq[j]], off[seq[j + 1]], (v - 0.68) / 0.32); flight = true; holder = seq[j + 1]; }
          if (u >= 1) { holder = iH; ball = off[iH]; flight = false; }
        }
        return { off, def: guard(off, f.defScheme), ball, z: flight ? 0.55 : bounce(k), flight, label: `${abbr}: Ballzirkulation`, p3: 0, iS: holder, cI: -1, hi: ids[holder] };
      }
      // Phase P: Pfiff (Foul ohne Wurf): Kontakt, Einblendung, danach Einwurf von der Seite oder Freiwürfe
      if (Pl.p > Pl.b && k < Pl.p) return whistle(f, T, iH, (k - Pl.b) / (Pl.p - Pl.b), abbr);
      // Phase C: Spielzug und Abschluss
      const kEnd = Pl.c;
      let r: Scene;
      if (Pl.fo) r = whistle(f, T, iH, 1, abbr);
      else {
        const evC: VizEvent = Pl.mode !== 'none' && !KNOWN_ACTS.has(ev.act) ? { ...ev, act: 'spot' } : ev;
        const kk = clamp01((k - Pl.p) / (kEnd - Pl.p));
        const kc = Pl.mode === 'none' ? kk : E1(ev) + (1 - E1(ev)) * kk;
        r = actScene(f, evC, kc, ids, ms);
        r.label = `${abbr}: ${actName}`;
        if (k <= kEnd || !Pl.nF) return r;
      }
      // Phase D: Freiwürfe
      const u = (k - kEnd) / (1 - kEnd); const iS = r.iS;
      const ftX = CS.ft + OFF; const lane = CS.key / 2 + 0.35; const hs = CS.hashes.map(x => x + OFF);
      const offT: XY[] = []; const defT: XY[] = []; let o = 0, d = 0;
      const offSlots: XY[] = [[hs[1] + 0.35, lane], [hs[1] + 0.35, -lane], [ftX + 2.6, 4.2], [ftX + 2.6, -4.2]];
      const defSlots: XY[] = [[hs[0], lane], [hs[0], -lane], [hs[3], lane], [hs[3], -lane], [ftX + 3.2, 0]];
      for (let i = 0; i < 5; i++) { offT.push(i === iS ? [ftX, 0] : offSlots[o++]); defT.push(defSlots[d++]); }
      const off = r.off.map((p, i) => lerp(p, offT[i], ease(seg(u, 0, 0.3))));
      const def = r.def.map((p, i) => lerp(p, defT[i], ease(seg(u, 0, 0.3))));
      const madeFt = ftMade(ev);
      let ball: XY = off[iS]; let z = 0.9; let flight = false; let hoopFx: [number, number] | undefined; let word = '';
      const n = Pl.nF; let lbl = `Freiwurf`;
      if (u < 0.3) { ball = lerp(r.ball, off[iS], ease(u / 0.3)); z = 0.5; }
      else {
        const w = (u - 0.3) / 0.7; const j = Math.min(n - 1, Math.floor(w * n)); const v = w * n - j; const made = j < madeFt;
        lbl = `Freiwurf ${j + 1}/${n}`;
        if (v < 0.35) { ball = off[iS]; z = 0.9 + Math.abs(Math.sin(v * Math.PI * 4)) * 0.2; }
        else if (v < 0.8) { const q = (v - 0.35) / 0.45; ball = lerp(off[iS], made ? RIM : [RIM[0] + 0.25, RIM[1] + 0.2], q); z = 1.0 + 2.4 * 4 * q * (1 - q); flight = true; }
        else { const q = (v - 0.8) / 0.2; if (made) { ball = RIM; z = Math.max(0, 0.9 - q * 2); hoopFx = [Math.max(0, 1 - Math.abs(q - 0.2) * 4), 0]; } else { ball = lerp([RIM[0] + 0.25, 0.2], [RIM[0] + 1.6, 0.8], q); z = 0.4 * (1 - q); hoopFx = [0, Math.max(0, 0.6 - q * 2)]; if (j === n - 1) def[0] = lerp(def[0], ball, ease(q)); } word = made ? 'Treffer' : 'Daneben'; }
      }
      return { off, def, ball, z, flight, label: `${abbr}: ${lbl}`, p3: 0, iS, cI: -1, hi: ids[iS], hoopFx, word: word ? `FT:${word}` : undefined };
    }

    /** Pfiff: Verteidiger foult, alle bleiben stehen; bei Foul ohne Freiwürfe Einwurf von der Seite zurück zum Ballführer */
    function whistle(f: PlayFrame, T: XY[], iH: number, u: number, abbr: string): Scene {
      const ev = f.ev; const pf = ev.pf!; const ids = f.offIds;
      const off = T.map(p => [...p] as XY); const def = guard(off, f.defScheme);
      const iF = Math.max(0, ids.indexOf(pf.on ?? ids[iH]));
      let dF = f.defIds.indexOf(pf.by); if (dF < 0) dF = iF;
      // Kontakt: der Foulende geht an den Gefoulten heran
      const dir: XY = [RIM[0] - off[iF][0], RIM[1] - off[iF][1]]; const dl = Math.hypot(dir[0], dir[1]) || 1;
      def[dF] = lerp(def[dF], [off[iF][0] + dir[0] / dl * 0.5, off[iF][1] + dir[1] / dl * 0.5], ease(seg(u, 0, 0.18)));
      let ball: XY = off[iH]; let flight = false; let hi = ids[iF];
      const nm = (id?: string) => (id && players[id]?.lastName) || '';
      const by = nm(pf.by), on = nm(pf.on);
      let cap = pf.kind === 'hack' ? `Hack-a-${on}: ${by} foult absichtlich` : pf.kind === 'late' ? `Taktisches Foul von ${by}, um die Uhr zu stoppen` : pf.kind === 'up3' ? `Foul bei 3 Punkten Führung: ${by} verhindert den Dreier`
        : `Foul von ${by}${on ? ` an ${on}` : ''} · Teamfoul ${pf.tf}${pf.kind === 'bonus' ? ', Bonus: 2 Freiwürfe' : ''}`;
      if (pf.fts === 0 && u > 0.45) {
        // Einwurf von der Seite auf Höhe des Fouls
        const inb = iH === 1 ? 2 : 1; const sgn = off[iF][1] >= 0 ? 1 : -1;
        const IB: XY = [Math.max(3, Math.min(10, off[iF][0])), sgn * (HW + 0.4)];
        off[inb] = u < 0.75 ? lerp(T[inb], IB, ease(seg(u, 0.45, 0.62))) : lerp(IB, T[inb], ease(seg(u, 0.84, 1)));
        if (u < 0.62) { ball = lerp(off[iF], IB, ease(seg(u, 0.5, 0.62))); flight = u > 0.5; }
        else if (u < 0.72) ball = off[inb];
        else if (u < 0.82) { ball = lerp(off[inb], off[iH], (u - 0.72) / 0.1); flight = true; }
        else ball = off[iH];
        hi = u < 0.72 ? ids[inb] : ids[iH];
        if (u > 0.6) cap = `${nm(ids[inb])} wirft von der Seite ein`;
        def[dF] = lerp(def[dF], guard(off, f.defScheme)[dF], ease(seg(u, 0.5, 1)));
      }
      const z = flight ? 0.55 : 0.3;
      return { off, def, ball, z, flight, label: `${abbr}: Foul`, p3: 0, iS: iF, cI: -1, hi, word: u > 0.12 && u < 0.6 ? 'PF:FOUL' : undefined, cap, wordAt: T[iF] };
    }

    function actScene(f: PlayFrame, ev: VizEvent, k: number, offIds: string[], ms: number): Scene {
      const defIds = f.defIds; const sys = f.sys;
      const { off, ball: cb, p3, iS, shot } = choreo(ev, offIds, k, sys);
      let ball = cb;
      const sh = shot ? (() => { const pl = players[ev.shooter!]; const dunk = ev.zone === 'rim' && !!ev.made && (pl?.heightCm ?? 195) >= 196 && hash(`${ev.q}${ev.t}`) % 3 !== 0; return { ...shotAnim(f.ev, off[iS], p3, dunk), dunk }; })() : undefined;
      const def = guard(off, f.defScheme);
      // Rebound-Gerangel: Verteidiger blocken ihren Mann aus, die nächsten Angreifer gehen zum Brett
      if (sh && !sh.blocked && !ev.made && p3 > 0.45) {
        const R = shotAnim(f.ev, off[iS], 0.99, false).reb ?? RIM; const t = ease(clamp01((p3 - 0.45) / 0.35));
        const wig = (i: number) => Math.sin(p3 * 38 + i * 1.7) * 0.12 * t;
        const near = off.map((p, i) => [Math.hypot(p[0] - RIM[0], p[1] - RIM[1]), i]).filter(x => x[1] !== iS || ev.zone === 'rim').sort((x, y) => x[0] - y[0]).slice(0, 3).map(x => x[1]);
        near.slice(0, 2).forEach(i => { const tg = lerp(off[i], R, 0.6); off[i] = lerp(off[i], [tg[0] + wig(i), tg[1] - wig(i)], t); });
        near.forEach(i => { const d: XY = [RIM[0] - off[i][0], RIM[1] - off[i][1]]; const l = Math.hypot(d[0], d[1]) || 1; const bx: XY = [off[i][0] + d[0] / l * 0.75 + wig(i + 5), off[i][1] + d[1] / l * 0.75]; def[i] = lerp(def[i], bx, t); });
      }
      // Rebound: Rebounder (Verteidiger oder Angreifer) geht zum Ball
      if (sh?.reb && p3 > (sh.blocked ? 0.4 : 0.7)) {
        const rb = sh.reb; const st0 = sh.blocked ? 0.4 : 0.7; const t = ease(Math.min(1, (p3 - st0) / (1 - st0)));
        const oi = f.ev.reb ? offIds.indexOf(f.ev.reb) : -1;
        if (oi >= 0) off[oi] = lerp(off[oi], rb, t);
        else { let bi = f.ev.reb ? defIds.indexOf(f.ev.reb) : -1; if (bi < 0) { let bd = 1e9; def.forEach((p, i) => { const d = Math.hypot(p[0] - rb[0], p[1] - rb[1]); if (d < bd) { bd = d; bi = i; } }); } def[bi] = lerp(def[bi], rb, t); }
      }
      // Ballverlust mit Steal: Verteidiger schnappt sich den Ball
      if (ev.tov && p3 > 0) { const si = ev.stealer ? defIds.indexOf(ev.stealer) : -1; if (si >= 0) { const tgt = lerp(off[iS], def[si], 0.5); def[si] = lerp(def[si], tgt, ease(Math.min(1, p3 * 2))); ball = p3 < 0.3 ? cb : lerp(cb, def[si], ease(Math.min(1, (p3 - 0.3) / 0.4))); } }
      // Verteidiger springt beim Wurf mit (Contest)
      let cI = -1; if (sh && p3 > 0) { const bI = ev.blocker ? defIds.indexOf(ev.blocker) : -1; if (bI >= 0) cI = bI; else { let bd = 1e9; def.forEach((p, i) => { const d = Math.hypot(p[0] - off[iS][0], p[1] - off[iS][1]); if (d < bd) { bd = d; cI = i; } }); } if (p3 < 0.5) def[cI] = lerp(def[cI], lerp(off[iS], RIM, bI >= 0 ? 0.18 : 0.25), bI >= 0 ? Math.min(1, p3 * 3) : 0.5); }
      const held = (!sh || p3 <= 0) && off.some(p => Math.hypot(p[0] - ball[0], p[1] - ball[1]) < 0.3);
      const z = sh && p3 > 0 ? sh.z : held ? 0.08 + Math.abs(Math.sin(k * Math.PI * ms / 1000 * 2.4)) * 0.32 : 0.5;
      let word: string | undefined;
      if (sh && (p3 > 0.68 || (sh.blocked && p3 > 0.3))) word = sh.blocked ? 'BLOCK!' : ev.made ? (sh.dunk ? (ev.ft ? 'DUNK + FOUL!' : 'DUNK!') : ev.ft ? 'AND-ONE!' : ev.zone === 'rim' ? 'Korbleger' : ev.pts >= 3 ? 'DREIER!' : 'Treffer') : ev.ft ? 'Foul – Freiwürfe' : 'Daneben';
      if (ev.tov && p3 > 0.5) word = ev.stealer ? 'STEAL!' : ev.pf?.kind === 'off' ? 'OFFENSIVFOUL' : 'Ballverlust';
      return { off, def, ball: sh && p3 > 0 ? sh.g : ball, z, flight: !held, label: '', hi: k < 0.6 ? ev.handler : ev.shooter, sh, p3, iS, cI, word, hoopFx: sh && p3 > 0 ? [sh.swish, sh.shake] : undefined };
    }

    function draw(f: PlayFrame | null, k: number) {
      hits.length = 0;
      court();
      if (!f) return;
      const ev = f.ev; const side = ev.side;
      const offC = side === 0 ? homeC : awayC, defC = side === 0 ? awayC : homeC;
      const sc_ = scene(f, k); const { off, def, sh, p3, iS, cI } = sc_;
      if (sc_.hoopFx) hoop(side === 0 ? 1 : -1, sc_.hoopFx[0], sc_.hoopFx[1]);
      def.forEach((p, i) => f.defIds[i] && dot(toCourt(side, p), defC[0], defC[1], String(jersey(f.defIds[i])), false, i === cI && sh ? (sh.blocked ? Math.max(sh.jump, 0.5 * (1 - sh.blockK * 0.6)) : sh.jump * 0.8) : 0, f.defIds[i]));
      off.forEach((p, i) => f.offIds[i] && dot(toCourt(side, p), offC[0], offC[1], String(jersey(f.offIds[i])), f.offIds[i] === sc_.hi, sh && p3 > 0 && i === iS ? sh.jump : 0, f.offIds[i]));
      // Name des Ballführers unter seinem Punkt (man sieht, wer gerade was macht)
      const hiI = sc_.hi ? f.offIds.indexOf(sc_.hi) : -1;
      if (hiI >= 0) { const pl = players[sc_.hi!]; if (pl) { const [nx, ny] = P(...toCourt(side, off[hiI])); const nm = pl.lastName; ctx.font = `600 ${Math.round(sc * 0.42)}px system-ui`; const tw = ctx.measureText(nm).width + 10; ctx.fillStyle = '#000b'; ctx.fillRect(nx - tw / 2, ny + 0.75 * sc, tw, 0.62 * sc); ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(nm, nx, ny + 1.06 * sc); } }
      // Kommentarzeile unten: was gerade passiert
      { const nm = (id?: string) => (id && players[id]?.lastName) || ''; const L = sc_.label; const who = nm(sc_.hi);
        const three = ev.zone === 'c3' || ev.zone === 'ab3';
        const cap = sc_.cap ? sc_.cap : sc_.word ? '' : sh && p3 > 0 ? `${nm(ev.shooter)} ${ev.zone === 'rim' ? 'zieht zum Korb' : three ? 'nimmt den Dreier' : 'wirft aus der Mitteldistanz'}`
          : L.includes('Freiwurf') ? `${who} an der Freiwurflinie`
          : L.includes('Sprungball') && sc_.flight ? 'Sprungball' : sc_.flight && who ? `Pass zu ${who}`
          : L.includes('Sprungball') ? `${who} bringt den Ball nach vorne` : L.includes('Vorfeld') ? `Einwurf an der Vorfeldlinie, ${who} am Ball` : L.includes('Einwurf') ? `${who} bringt den Ball nach vorne` : L.includes('Umschalten') || L.includes('Schnellangriff') ? `${who} treibt den Ball nach vorne`
          : L.includes('Offensivrebound') ? `${who} sortiert neu` : L.includes('Ballzirkulation') ? `${who} am Ball, das Team sucht die Lücke` : ev.tov && who ? `${who} am Ball` : who ? `${who} am Ball` : '';
        if (cap) { ctx.font = `600 ${Math.round(sc * 0.48)}px system-ui`; const tw = ctx.measureText(cap).width + 24; ctx.fillStyle = '#000b'; ctx.fillRect(W / 2 - tw / 2, H - 0.95 * sc - 8, tw, 0.95 * sc); ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(cap, W / 2, H - 0.475 * sc - 8); } }
      // Unterbrechungen vor dem Angriff (Wechsel, Auszeit, Technisches Foul) kurz einblenden
      if (f.note && k < 0.22) { ctx.globalAlpha = Math.min(1, (0.22 - k) * 12); ctx.font = `700 ${Math.round(sc * 0.5)}px system-ui`; const tw = Math.min(W - 40, ctx.measureText(f.note).width + 28); ctx.fillStyle = '#0d1016e6'; ctx.fillRect(W / 2 - tw / 2, 44, tw, 0.95 * sc); ctx.fillStyle = '#7c4dff'; ctx.fillRect(W / 2 - tw / 2, 44, 4, 0.95 * sc); ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(f.note, W / 2, 44 + 0.475 * sc, tw - 20); ctx.globalAlpha = 1; }
      // Ball: Schatten am Boden + Ball in der Höhe (größer = höher)
      const zz = sc_.z; const bp = toCourt(side, sc_.ball); const [bx, by] = P(bp[0], bp[1]);
      if (!(sh?.inRim && zz <= 0.05) && !(sc_.hoopFx && sc_.word === 'FT:Treffer' && zz <= 0.05)) {
        if (zz > 0.05) { ctx.beginPath(); ctx.ellipse(bx, by + 0.1 * sc, 0.24 * sc, 0.12 * sc, 0, 0, 7); ctx.fillStyle = '#0004'; ctx.fill(); }
        const r = 0.26 * sc * (1 + zz * 0.22); const yy = by - zz * sc * 1.1;
        ctx.beginPath(); ctx.arc(bx, yy, r, 0, 7); ctx.fillStyle = '#ff7a1a'; ctx.fill(); ctx.strokeStyle = '#3a1a00'; ctx.lineWidth = 1.5; ctx.stroke();
        ctx.beginPath(); ctx.moveTo(bx - r, yy); ctx.lineTo(bx + r, yy); ctx.moveTo(bx, yy - r); ctx.lineTo(bx, yy + r); ctx.lineWidth = 1; ctx.stroke();
      }
      // Phasen-/Spielzug-Label
      ctx.font = `bold ${Math.round(sc * 0.5)}px system-ui`; const lw = Math.max(200, ctx.measureText(sc_.label).width + 24);
      // Label über der Hälfte, auf der gerade NICHT angegriffen wird (sonst verdeckt es Spieler in der Ecke)
      const lx = ev.side === 1 ? W - 8 - lw : 8;
      ctx.fillStyle = '#000a'; ctx.fillRect(lx, 8, lw, 26); ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText(sc_.label, lx + 8, 21);
      if (sc_.word) {
        const pf = sc_.word.startsWith('PF:'); const ft = sc_.word.startsWith('FT:') || pf; const word = ft ? sc_.word.slice(3) : sc_.word;
        const good = ft ? word === 'Treffer' : ev.tov ? false : !!ev.made;
        const hp = P(toCourt(side, [1.6, 0])[0], 0); const al = ft || ev.tov ? 1 : Math.min(1, (p3 - 0.68) * 5);
        ctx.globalAlpha = Math.max(0, al); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.font = `900 ${Math.round(sc * (ft ? 0.7 : 0.95))}px system-ui`; ctx.lineWidth = 4; ctx.strokeStyle = '#000a'; let tx = hp[0] - (side === 0 ? 3.2 : -3.2) * sc, ty = hp[1] - 3.2 * sc;
        if (pf && sc_.wordAt) { const [wx, wy] = P(...toCourt(side, sc_.wordAt)); tx = Math.max(60, Math.min(W - 60, wx)); ty = Math.max(50, wy - 1.5 * sc); }
        ctx.strokeText(word, tx, ty); ctx.fillStyle = pf ? '#ffcf4d' : good ? '#3ecf72' : '#ff8a8a'; ctx.fillText(word, tx, ty);
        if (!ft && !ev.tov && ev.made && !pf) {
          // And-one: Korb und Freiwurf getrennt zeigen (sonst sieht ein Dunk wie +3 aus)
          const base = ev.zone === 'c3' || ev.zone === 'ab3' ? 3 : 2;
          const lbl = ev.ft ? `+${base} · Freiwurf folgt` : `+${ev.pts}`;
          ctx.font = `900 ${Math.round(sc * (ev.ft ? 0.55 : 0.7))}px system-ui`; ctx.strokeText(lbl, tx, ty + sc); ctx.fillStyle = '#fff'; ctx.fillText(lbl, tx, ty + sc);
        }
        ctx.globalAlpha = 1;
      }
    }
    /** Endstand eines Angriffs als Startpunkt für den nächsten */
    draw.end = (f: PlayFrame): Snap => {
      const sc_ = scene(f, 1); const ev = f.ev; const side = ev.side; const pos: Record<string, XY> = {};
      f.offIds.forEach((id, i) => { pos[id] = toCourt(side, sc_.off[i]); }); f.defIds.forEach((id, i) => { pos[id] = toCourt(side, sc_.def[i]); });
      let holder: string | undefined; let hSide: 0 | 1 | undefined;
      const nF = ftCount(ev); const madeFt = ftMade(ev);
      if (ev.tov && ev.stealer && f.defIds.includes(ev.stealer)) { holder = ev.stealer; hSide = (1 - side) as 0 | 1; }
      else if (nF && madeFt < nF && f.defIds[0]) { holder = f.defIds[0]; hSide = (1 - side) as 0 | 1; } // letzter Freiwurf daneben: Defensivrebound
      else if (!ev.tov && ev.shooter && !ev.made && !ev.ft && ev.reb) { holder = ev.reb; hSide = f.offIds.includes(ev.reb) ? side : (1 - side) as 0 | 1; }
      return { pos, ball: toCourt(side, sc_.ball), holder, hSide, side };
    };
    /** Start eines Viertels: Sprungball (tip) oder Einwurf an der Mittellinie */
    draw.center = (f: PlayFrame, tip: boolean): Snap => {
      const side = f.ev.side; const dir = side === 0 ? 1 : -1; const pos: Record<string, XY> = {}; const R = CS.center;
      // Angreifer stehen auf ihrer Angriffsseite (Spielfeld-x in Richtung dir), Verteidiger auf der anderen
      const ring: XY[] = [[R + 0.9, 2.4], [R + 1.2, -3.2], [R + 3.5, 5], [R + 3.2, -5.5], [0.5, 0]];
      f.offIds.forEach((id, i) => { const p = ring[i]; pos[id] = [dir * (tip && i === 4 ? 0.5 : p[0]), p[1]]; });
      f.defIds.forEach((id, i) => { const p = ring[i]; pos[id] = [-dir * (tip && i === 4 ? 0.5 : p[0] - 0.4), p[1] * 0.9]; });
      return tip ? { pos, ball: [0, 0], holder: f.ev.handler, hSide: side, side: (1 - side) as 0 | 1, tip: true } : { pos, ball: [0, HW * 0.98], side: (1 - side) as 0 | 1 };
    };
    /** Spieler unter einem Punkt im Canvas (Canvas-Koordinaten) */
    draw.hit = (x: number, y: number): string | null => { let best: string | null = null, bd = 1e9; for (const h of hits) { const d = Math.hypot(h.x - x, h.y - y); if (d < h.r && d < bd) { bd = d; best = h.id; } } return best; };
    return draw as typeof draw & { hit: (x: number, y: number) => string | null; end: (f: PlayFrame) => Snap; center: (f: PlayFrame, tip: boolean) => Snap };
}

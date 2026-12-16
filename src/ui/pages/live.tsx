import { ov } from '../components';
import { dec } from '../../world/format';
import type { JSX } from 'preact';
import { grade } from '../../world/season';
import { gradeColor, ShotChart } from './game';
import { ScoreFlow } from '../flow';
import { presets, presetPatch } from '../../world/presets';
// Live-Spiel in 2D: Ballbesitz für Ballbesitz, mit Spielzügen, Auszeiten, Wechseln und Taktik-Änderungen während des Spiels.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useGame, commit, go } from '../store';
import { Card, Seg, contrast, TeamBadge } from '../components';
import { createSim, type SimController, type VizEvent, type LiveState } from '../../engine/sim';
import { Rng } from '../../engine/rng';
import { prepareGame, liveResults, advanceDay, isNeutral } from '../../world/season';
import { SYSTEMS, COVERAGES, SCHEMES, ACT_NAMES, ACTS, type Act } from '../../engine/playbook';
import type { ClockMode, Speech, Huddle } from '../../engine/sim';
import type { Tactics } from '../../engine/types';
import { makePlayDrawer, playDuration, plan, clockAt, whistleAt, type Snap, type PlayFrame } from '../play-anim';
import { sfx, soundOn, setSound } from '../sound';
// Test-Zugang zur Animation (nur mit ?debug): einzelne Szenen gezielt zeichnen
if (typeof location !== 'undefined' && location.search.includes('debug')) (window as unknown as { __bmAnim: unknown }).__bmAnim = { makePlayDrawer, plan, playDuration };
import { recordable, restoreLive, savedLiveGame, clearLive, type Recorded } from '../livelog';
import type { Game, GameState } from '../../world/state';
import { Icon } from '../icons';

const SPEEDS: [number, string][] = [[0.6, '½×'], [1, '1×'], [2, '2×'], [4, '4×'], [8, '8×']];
/** Spieluhr, die während der Animation mitläuft (eigene kleine Komponente: kein Neuzeichnen der ganzen Seite) */
const fmtClock = (q: number, t: number) => `${q <= 4 ? `Q${q}` : `OT${q - 4}`} ${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
function AnimClock({ q, t, setRef }: { q: number; t: number; setRef: { current: ((v: [number, number, number] | null) => void) | null } }) {
  const [v, setV] = useState<[number, number, number] | null>(null);
  setRef.current = setV;
  return <>{v ? fmtClock(v[0], v[1]) : fmtClock(q, t)}{v && v[2] >= 0 && <span class={`shotclock num${v[2] <= 5 ? ' low' : ''}`} title="Wurfuhr">{v[2]}</span>}</>;
}

// Laufende Spiele bleiben erhalten, wenn du kurz ein Spielerprofil öffnest und zurückkommst.
const CTRLS = new Map<string, { c: SimController; manual: boolean; quarter: boolean; rec?: Recorded }>();
function playSfx(v: VizEvent) {
  if (v.blocker) sfx('block');
  else if (v.made) sfx(v.zone === 'rim' ? 'dunk' : v.zone === 'c3' || v.zone === 'ab3' ? 'three' : 'swish');
  else if (v.made === false) sfx('miss');
}
/** Ein angefangenes, noch nicht übernommenes eigenes Spiel (für „Weiter“). */
export function livePending(s: GameState): string | null {
  for (const [id, x] of CTRLS) { const g = s.games.find(z => z.id === id); if (!g || g.played) { CTRLS.delete(id); continue; } if (x.c.peek().pbp.length) return id; }
  const sv = savedLiveGame(s.saveId); // angefangenes Spiel aus einem früheren Seitenaufruf
  if (sv) { const g = s.games.find(z => z.id === sv); if (g && !g.played) return sv; clearLive(); }
  return null;
}
/** Punkte je Viertel aus dem Spielverlauf (Zwischenstände stehen in jedem Eintrag). */
function quarterScores(pbp: { q: number; h: number; a: number }[], final: [number, number] | null, q: number, done: boolean): [number[], number[]] {
  const n = done ? Math.max(4, ...pbp.map(e => e.q)) : q - 1;
  const out: [number[], number[]] = [[], []]; let ph = 0, pa = 0;
  for (let k = 1; k <= n; k++) {
    let h = ph, a = pa; for (const e of pbp) if (e.q <= k) { h = e.h; a = e.a; }
    if (k === n && final) { h = final[0]; a = final[1]; }
    out[0].push(h - ph); out[1].push(a - pa); ph = h; pa = a;
  }
  return out;
}
/** Zweitfarbe des Auswärtsteams, wenn die Hauptfarben zu ähnlich sind (sonst grau) */
function awayCol(home: string, away: string[]) {
  const rgb = (x: string) => { const n = parseInt(x.replace('#', '').padEnd(6, '0').slice(0, 6), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
  const d = (x: string, y: string) => { const [a, b, c] = rgb(x), [e, f, g] = rgb(y); return Math.abs(a - e) + Math.abs(b - f) + Math.abs(c - g); };
  return [...away, '#8a94a6'].find(c => d(c, home) > 160 && d(c, '#111827') > 120) ?? '#8a94a6';
}
const fmtPbp = (e: { q: number; t: number; text: string; kind?: string }) => `Q${e.q} ${Math.floor(e.t / 60)}:${String(e.t % 60).padStart(2, '0')} · ${e.text}`;
/** Spielernamen („A. Name“) im Text werden zu Links aufs Spielerprofil. */
function Linked({ text, names }: { text: string; names: Map<string, string> }) {
  if (!names.size) return <>{text}</>;
  const keys = [...names.keys()].sort((a, b) => b.length - a.length).map(k => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const parts = text.split(new RegExp(`(${keys.join('|')})`));
  return <>{parts.map(p => names.has(p) ? <a href={`#/player/${names.get(p)}`}>{p}</a> : p)}</>;
}

export function LivePage({ id, quarter }: { id: string; quarter?: boolean }) {
  const s = useGame();
  const g = s.games.find(x => x.id === id);
  const [prep, setPrep] = useState<'wait' | 'ready' | 'none'>('wait');
  useEffect(() => {
    if (!g || g.played) { setPrep('none'); return; }
    let stop = false;
    (async () => { let n = 0; while (!stop && s.day < g.day && n < 400) { advanceDay(s); n++; if (n % 3 === 0) await new Promise(r => setTimeout(r, 0)); } commit(); if (!stop) setPrep(g.played ? 'none' : 'ready'); })();
    return () => { stop = true; };
  }, [id]);
  if (!g) return <div class="empty">Spiel nicht gefunden.</div>;
  if (prep === 'wait') return <div class="card">Spieltag wird vorbereitet…</div>;
  if (prep === 'none') return <div class="card">Dieses Spiel ist schon gespielt. <a href={`#/game/${g.id}`}>Zum Spielbericht</a></div>;
  return <LiveGame g={g} quarter={!!quarter} />;
}

function LiveGame({ g, quarter }: { g: Game; quarter: boolean }) {
  const s = useGame();
  const me: 0 | 1 = g.home === s.userTeamId ? 0 : 1;
  const ctrl = useRef<SimController | null>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const makeSim = () => {
    let seed = 0; for (const ch of g.id) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
    const p = prepareGame(s, g, new Rng(seed));
    return createSim(p.A, p.B, { ...p.opts, rng: new Rng(seed ^ 0x5bd1e995), record: true });
  };
  if (!CTRLS.has(g.id)) { const r = restoreLive(s.saveId, g.id, makeSim); if (r) CTRLS.set(g.id, { c: r.c, manual: r.manual, quarter: r.quarter, rec: r }); }
  const cached = CTRLS.get(g.id);
  const [qMode, setQMode] = useState(cached ? cached.quarter : quarter);
  const qRef = useRef(qMode); qRef.current = qMode;
  const [st, setSt] = useState<LiveState | null>(null);
  const [speed, setSpeed] = useState(1);
  const [paused, setPaused] = useState(!!cached || quarter);
  const [done, setDone] = useState(() => !!cached?.c.state().done);
  const [sel, setSel] = useState<string | null>(null);
  const [pAct, setPAct] = useState<Act | ''>('');
  const [speechMsg, setSpeechMsg] = useState('');
  const [huddleMsg, setHuddleMsg] = useState('');
  const [insP, setInsP] = useState('');
  const [shotP, setShotP] = useState('');
  const [pPid, setPPid] = useState('');
  const [manual, setManual] = useState(cached?.manual ?? false);
  const [ticker, setTicker] = useState<string[]>(() => cached ? cached.c.peek().pbp.slice(-40).reverse().map(fmtPbp) : []);
  const pbpRef = useRef(cached ? cached.c.peek().pbp.length : 0);
  const [cur, setCur] = useState<VizEvent | null>(null);
  const [brk, setBrk] = useState<string | null>(null);
  const [autoP, setAutoP] = useState(() => localStorage.getItem('bm-live-autopause') !== '0');
  const [boxSide, setBoxSide] = useState<0 | 1>(g.home === s.userTeamId ? 0 : 1);
  const autoRef = useRef(autoP); autoRef.current = autoP;
  const finRef = useRef(!!cached?.c.state().done);
  const speedRef = useRef(speed); speedRef.current = speed;
  const pausedRef = useRef(paused); pausedRef.current = paused;
  const replayRef = useRef(0);
  const hitRef = useRef<((x: number, y: number) => string | null) | null>(null);
  /** Boxscore so, wie er zum gerade gezeigten Stand passt (kein Vorgriff auf den laufenden Angriff) */
  const shownBox = useRef<[ReturnType<typeof c.box>, ReturnType<typeof c.box>] | null>(null);
  const bx = (sd: 0 | 1) => (!finRef.current && shownBox.current ? shownBox.current[sd] : c.box(sd));
  const clockSet = useRef<((v: [number, number, number] | null) => void) | null>(null);
  const [pop, setPop] = useState<string | null>(null);
  const [snd, setSnd] = useState(soundOn);
  const h = s.teams[g.home], a = s.teams[g.away];
  const neutral = isNeutral(g);
  const comp = g.cup ?? (g.playoff ? `${s.leagues[g.league].name} · ${g.playoff.label}` : s.leagues[g.league].name);

  if (!ctrl.current && cached) ctrl.current = cached.c;
  const recRef = useRef<Recorded | undefined>(cached?.rec);
  if (!ctrl.current) { clearLive(); const r = recordable(makeSim(), s.saveId, g.id); recRef.current = r; ctrl.current = r.c; }
  const c = ctrl.current;
  CTRLS.set(g.id, { c, manual, quarter: qMode, rec: recRef.current });
  useEffect(() => { recRef.current?.meta({ manual, quarter: qMode }); }, [manual, qMode]);
  const [focus, setFocus] = useState(() => localStorage.getItem('bm-live-focus') === '1');
  useEffect(() => { document.body.classList.toggle('focus', focus); localStorage.setItem('bm-live-focus', focus ? '1' : '0'); return () => document.body.classList.remove('focus'); }, [focus]);
  const names = useMemo(() => { const m = new Map<string, string>(); for (const p of Object.values(s.players)) if (p.teamId === g.home || p.teamId === g.away) m.set(`${p.firstName[0]}. ${p.lastName}`, p.id); return m; }, [g.id]);
  const name = (pid?: string) => { const p = pid ? s.players[pid] : undefined; return p ? `${p.firstName[0]}. ${p.lastName}` : ''; };
  const jersey = (pid: string) => s.players[pid]?.jersey ?? 0;

  useEffect(() => {
    let raf = 0; let ev: VizEvent | null = null; let prev: VizEvent | null = null; let from: Snap | null = null; let prevFrame: PlayFrame | null = null; let shownSec = -1; let whistles: number[] = []; let wEv: VizEvent | null = null; let t0 = 0; let pausedSince = 0; let lastK = 1; let snap: LiveState = c.state();
    const ctx = cv.current!.getContext('2d')!;
    const drawPlay = makePlayDrawer(ctx, cv.current!.width, cv.current!.height, s.leagues[g.league]?.ruleset ?? 'FIBA', h, a, s.players);
    hitRef.current = drawPlay.hit;
    const frameOf = (e: VizEvent): PlayFrame => ({ ev: e, offIds: e.on?.[e.side] ?? snap.court[e.side].map(x => x.id), defIds: e.on?.[1 - e.side] ?? snap.court[1 - e.side].map(x => x.id), sys: e.sys ?? snap.tac[e.side].offense ?? 'balanced', defScheme: e.def ?? snap.tac[1 - e.side].defense, from });
    let frame: PlayFrame | null = null;
    const draw = (k: number) => drawPlay(frame, k);
    // Spielstand und Ticker erst zeigen, wenn die Animation des Angriffs fertig ist (kein Spoiler)
    let pendSt: LiveState | null = null; let pendTk: string[] = []; let pendEv: VizEvent | null = null; let pendInj = '';
    function reveal() {
      if (finRef.current) { pendSt = null; pendTk = []; pendEv = null; return; }
      if (pendEv) { setCur(pendEv); pendEv = null; }
      clockSet.current?.(null); shownSec = -1;
      if (pendSt) { shownBox.current = [c.box(0), c.box(1)]; setSt(pendSt); if (pendSt.done) setDone(true); pendSt = null; }
      if (pendTk.length) { const add = pendTk; pendTk = []; setTicker(tk => [...add.reverse(), ...tk].slice(0, 40)); }
      if (pendInj) { setBrk(pendInj); setPaused(true); pausedRef.current = true; pendInj = ''; }
    }
    function next() {
      reveal();
      if (c.state().done) { setDone(true); return false; }
      const n0 = c.viz.length; const q0 = c.state().q;
      let qBreak = false;
      while (c.viz.length === n0) { if (c.step()) break; if (c.state().q !== q0) { if (autoRef.current) { qBreak = true; break; } } }
      snap = c.state(); pendSt = snap;
      ev = c.viz.length > n0 ? c.viz[c.viz.length - 1] : null; pendEv = ev;
      if (frame && ev && (frame.ev.q !== ev.q)) from = null; // neues Viertel: Sprungball/Einwurf ohne Übergang
      const prevFrame0 = frame;
      frame = ev ? frameOf(ev) : null;
      if (frame && prevFrame0) { // Wechsel des Coaches seit dem letzten Angriff (stehen nicht im Spielverlauf)
        const subs: string[] = [];
        for (const sd of [0, 1] as const) { const was = sd === prevFrame0.ev.side ? prevFrame0.offIds : prevFrame0.defIds; const now = sd === frame.ev.side ? frame.offIds : frame.defIds; const ins = now.filter(id => !was.includes(id)); const outs = was.filter(id => !now.includes(id)); if (ins.length) subs.push(ins.length === 1 && outs.length === 1 ? `${(sd === 0 ? h : a).abbr}: ${name(ins[0])} für ${name(outs[0])}` : `${(sd === 0 ? h : a).abbr}: ${ins.length} Wechsel`); }
        if (subs.length) frame.note = subs.join(' · ');
      }
      if (frame && !from) { from = drawPlay.center(frame, frame.ev.q === 1 || frame.ev.q > 4); frame.from = from; } // Sprungball bzw. Einwurf an der Mittellinie
      const pbp = c.peek().pbp; if (pbp.length > pbpRef.current) { const nw = pbp.slice(pbpRef.current); pendTk.push(...nw.map(fmtPbp)); pbpRef.current = pbp.length; const inj = nw.find(e => e.kind === 'injury' && e.side === me); const notes = nw.filter(e => e.kind === 'sub' || e.kind === 'timeout' || e.kind === 'tech' || e.kind === 'foulout').map(e => e.text); const other = notes.filter(t => !t.startsWith('Wechsel')); if (frame && other.length) frame.note = [other[other.length - 1], frame.note].filter(Boolean).join(' · '); if (inj) pendInj = `Verletzung: ${inj.text.replace(' und muss vom Feld', '')}`; }
      if (!ev) reveal();
      if (qBreak && !snap.done) { sfx('buzzer'); reveal(); setBrk(q0 === 2 ? 'Halbzeit' : q0 >= 4 ? 'Verlängerung' : `Ende ${q0}. Viertel`); setPaused(true); pausedRef.current = true; }
      return true;
    }
    snap = c.state(); shownBox.current = [c.box(0), c.box(1)]; setSt(snap);
    function loop(now: number) {
      raf = requestAnimationFrame(loop);
      if (finRef.current) { cancelAnimationFrame(raf); ev = null; frame = null; draw(1); return; }
      if (pausedRef.current) {
        if (!pausedSince) pausedSince = now;
        if (replayRef.current && prevFrame) { // letzte Szene (nur der Spielzug) in Zeitlupe wiederholen
          const rf = { ...prevFrame, from: null }; const kk = Math.min(1, (now - replayRef.current) / (playDuration(rf.ev) / 0.6));
          drawPlay(rf, kk); if (kk >= 1) { replayRef.current = 0; } return;
        }
        draw(lastK); return;
      }
      if (pausedSince) { t0 += now - pausedSince; pausedSince = 0; }
      const dur = ev ? playDuration(ev, from) / speedRef.current : 0;
      const k = ev ? Math.min(1, (now - t0) / dur) : 1;
      draw(k); lastK = k;
      if (ev && k < 1) {
        if (wEv !== ev) { wEv = ev; whistles = whistleAt(ev, from); }
        const { el, shot } = clockAt(ev, from, k); const tt = ev.t + ev.dur - el; const sec = Math.ceil(tt);
        const key = sec * 100 + shot; if (key !== shownSec) { shownSec = key; clockSet.current?.([ev.q, sec, sec <= shot ? -1 : shot]); }
        if (whistles.length && k >= whistles[0]) { whistles.shift(); sfx('whistle'); }
      }
      if (k >= 1) { if (ev && wEv === ev && whistles.length) { whistles = []; sfx('whistle'); } if (ev && frame) { prev = ev; prevFrame = frame; from = drawPlay.end(frame); playSfx(ev); } if (!next()) { sfx('buzzer'); cancelAnimationFrame(raf); reveal(); draw(1); return; } t0 = now; }
    }
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  const tac = st?.tac[me];
  const setT = (t: Partial<Tactics>) => { c.setTactics(me, t); setSt(c.state()); };
  const finish = () => { finRef.current = true; setBrk(null); while (!c.step()) { /* Rest schnell */ } setSt(c.state()); setTicker(c.peek().pbp.slice(-40).reverse().map(fmtPbp)); pbpRef.current = c.peek().pbp.length; setDone(true); };
  /** Viertelweise: bis zum Ende des laufenden Viertels rechnen, ohne Animation. */
  const qSnap = useRef<[ReturnType<typeof c.box>, ReturnType<typeof c.box>] | null>(null);
  const simQuarter = () => {
    qSnap.current = [c.box(0), c.box(1)];
    const q0 = c.state().q;
    while (!c.step()) { if (c.state().q !== q0) break; }
    const s2 = c.state(); shownBox.current = [c.box(0), c.box(1)]; setSt(s2); setCur(null);
    setTicker(c.peek().pbp.slice(-40).reverse().map(fmtPbp)); pbpRef.current = c.peek().pbp.length;
    if (s2.done) { finRef.current = true; setDone(true); }
  };
  const halftime = !!st && !done && st.q === 3 && st.clock >= (s.leagues[g.league]?.ruleset === 'NBA' ? 720 : 600) - 0.5;
  const SpeechBox = () => !halftime ? null : <div style={{ margin: '4px 0 10px' }}>
    <div class="small muted" style={{ marginBottom: 6 }}><Icon e="🗣️" /> Halbzeitansprache</div>
    {speechMsg ? <div class="small good">{speechMsg}</div> : <div class="row" style={{ gap: 6, justifyContent: 'center' }}>
      {([['praise', 'Loben'], ['demand', 'Fordern'], ['calm', 'Ruhig bleiben']] as [Speech, string][]).map(([k, l]) => <button class="btn sm" onClick={() => { const r = c.speech(me, k); setSpeechMsg(r.text); setTicker(c.peek().pbp.slice(-40).reverse().map(fmtPbp)); pbpRef.current = c.peek().pbp.length; }}>{l}</button>)}
    </div>}
  </div>;
  // Auch der gegnerische Coach hält eine Halbzeitansprache (ein guter Coach trifft eher den richtigen Ton)
  useEffect(() => {
    if (!halftime || !st) return;
    const oppTeam = s.teams[opp === 0 ? g.home : g.away];
    const coachR = Object.values(s.coaches).find(x => x.teamId === oppTeam.id && x.role === 'head')?.rating ?? 55;
    const m = st.score[opp] - st.score[me];
    const best: Speech = m < 0 ? 'demand' : m >= 8 ? 'praise' : 'calm';
    const pick: Speech = Math.random() < coachR / 100 ? best : (['praise', 'demand', 'calm'] as Speech[])[Math.floor(Math.random() * 3)];
    c.speech(opp, pick);
  }, [halftime]);
  const toAnim = () => { setQMode(false); setBrk(null); setPaused(false); pausedRef.current = false; };
  const toQuarter = () => { setQMode(true); setBrk(null); setPaused(true); pausedRef.current = true; };
  const apply = () => {
    CTRLS.delete(g.id); clearLive();
    liveResults.set(g.id, c.result());
    advanceDay(s); commit(true);
    go(`/game/${g.id}`);
  };
  const tapPlayer = (pid: string, onCourt: boolean) => {
    if (!sel) { if (onCourt) setSel(pid); return; }
    if (onCourt) { setSel(pid); return; }
    if (c.sub(me, sel, pid)) { if (!manual) { setManual(true); c.manual(me, true); } setSel(null); setSt(c.state()); }
  };
  const clock = st ? `${Math.floor(st.clock / 60)}:${String(Math.floor(st.clock % 60)).padStart(2, '0')}` : '';
  const myBox = bx(me);
  const opp = (1 - me) as 0 | 1;
  /** heiße Hand: mindestens 3 der letzten 4 Würfe getroffen */
  const tips = (): string[] => {
    if (!st || done) return [];
    const out: string[] = [];
    const pbp = c.peek().pbp; const myK = me === 0 ? 'h' : 'a', opK = me === 0 ? 'a' : 'h';
    if (pbp.length) { const last = pbp[pbp.length - 1]; let i = pbp.length - 1; while (i > 0 && pbp[i - 1][myK] === last[myK]) i--; const run = last[opK] - (pbp[i - 1]?.[opK] ?? 0); if (run >= 8 && last[myK] === (pbp[i - 1]?.[myK] ?? 0)) out.push(`${run}:0-Lauf des Gegners${st.timeouts[me] > 0 ? ': eine Auszeit würde ihn stoppen.' : '.'}`); }
    for (const x of st.court[me]) { const p = s.players[x.id]; if (!p) continue;
      if (x.tech >= 1) out.push(`${p.lastName} hat schon ein Technisches Foul: beim zweiten fliegt er raus.`);
      if (x.fouls >= (st.q <= 2 ? 3 : st.q === 3 ? 4 : 5)) out.push(`${p.lastName} hat ${x.fouls} Fouls: besser auf die Bank?`);
      else if (x.energy < 0.68) out.push(`${p.lastName} ist müde (${Math.round(x.energy * 100)} %).`); }
    for (const x of st.court[opp]) { const p = s.players[x.id]; if (p && hot(x.id) && tac?.stop !== x.id) out.push(`${p.lastName} hat die heiße Hand: doppeln?`); }
    { // Was tut uns weh? Gegnerische Spielzüge mit vielen Punkten pro Angriff (ab 6 Angriffen)
      const by = new Map<string, [number, number]>();
      for (const v of c.viz) { if (v.side !== opp || !v.act || v.act === 'other') continue; const r = by.get(v.act) ?? [0, 0]; r[0]++; r[1] += v.pts; by.set(v.act, r); }
      const worst = [...by.entries()].filter(([, r]) => r[0] >= 6).map(([k, r]) => ({ k, n: r[0], ppp: r[1] / r[0] })).sort((x, y) => y.ppp - x.ppp)[0];
      const HINT: Record<string, string> = { pnr: 'andere PnR-Coverage (z. B. Hedge oder Blitz) probieren', roll: 'PnR-Coverage auf Switch oder Drop stellen', iso: 'den Isolationsspieler doppeln', post: 'im Post doppeln', spot: 'Help-Defense enger an die Schützen', cut: 'weniger aushelfen, Passwege zumachen', offscreen: 'Blöcke abseits des Balls switchen', handoff: 'Handoffs aggressiver verteidigen', trans: 'Tempo rausnehmen und schneller zurücklaufen', putback: 'mehr auf den Defensivrebound gehen (weniger Offensivrebound)' };
      if (worst && worst.ppp >= 1.25) out.push(`Der Gegner trifft uns mit ${ACT_NAMES[worst.k as keyof typeof ACT_NAMES] ?? worst.k}: ${dec(worst.ppp, 2).replace('.', ',')} Punkte pro Angriff bei ${worst.n} Versuchen. Tipp: ${HINT[worst.k] ?? 'Verteidigung umstellen'}.`);
    }
    const diff = st.score[me] - st.score[opp];
    if (st.q >= 4 && st.clock < 120 && diff < 0 && diff >= -8 && st.clockMode[me] !== 'foul') out.push('Knapp hinten in den letzten 2 Minuten: Foul-Taktik stoppt die Uhr.');
    if (st.q >= 4 && st.clock < 150 && diff > 0 && diff <= 6 && st.clockMode[me] !== 'hold') out.push('Knapp vorne: Uhr runterspielen nimmt dem Gegner Angriffe.');
    const rating = Object.values(s.coaches).find(x => x.teamId === s.userTeamId && x.role === 'assistant')?.rating ?? 45;
    return out.slice(0, rating >= 70 ? 4 : rating >= 50 ? 3 : 2);
  };
  const asstName = Object.values(s.coaches).find(x => x.teamId === s.userTeamId && x.role === 'assistant')?.name ?? 'Co-Trainer';
  // Tastatur (PC): Leertaste Pause, T Auszeit, 1–4 Tempo
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(t.tagName)) return;
      if (e.ctrlKey || e.metaKey || e.altKey || qRef.current || finRef.current) return;
      if (e.key === ' ') { e.preventDefault(); setPaused(p => !p); setBrk(null); }
      else if (e.key === 'f' || e.key === 'F') setFocus(f => !f);
      else if (e.key === 't' || e.key === 'T') { if (c.timeout(me)) { setPaused(true); setSt(c.state()); setHuddleMsg(''); setBrk(`Auszeit ${(me === 0 ? h : a).name}`); } }
      else if (/^[1-5]$/.test(e.key)) setSpeed(SPEEDS[+e.key - 1][0]);
      else if ((e.key === 'r' || e.key === 'R') && pausedRef.current) replayRef.current = performance.now();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const hot = (pid: string) => { const sh = c.viz.filter(v => v.shooter === pid && !v.tov && v.made !== undefined).slice(-4); return sh.length >= 3 && sh.filter(v => v.made).length >= 3; };
  return <div class="grid" style={{ gap: 12 }}>
    <div class="card live-bug" style={{ '--c1': a.colors[0], '--c2': h.colors[0] } as unknown as JSX.CSSProperties}>
      <div class="lb-team"><TeamBadge t={a} size={44} /><div><b>{a.full ? a.name : a.city}</b><div class="small dim">Gast · {a.full ?? a.name}</div></div><b class="lb-score num" style={{ fontSize: 40 }}>{st?.score[1] ?? 0}</b></div>
      <div class="lb-mid"><div class="lb-clock num" style={{ fontSize: 24 }}>{st ? <AnimClock q={st.q} t={st.clock} setRef={clockSet} /> : ''}</div>
        <div class="small dim">{comp} · {neutral ? 'Neutraler Ort' : h.arena}</div>
        <div class="small muted">Auszeiten {st?.timeouts[1]}–{st?.timeouts[0]} · Teamfouls {st?.teamFouls[1]}–{st?.teamFouls[0]}</div>
        {st && !done && (() => { // laufender Lauf: Punkte seit dem letzten Korb des anderen Teams
        const pbp = c.peek().pbp.slice(0, pbpRef.current); if (!pbp.length) return null;
        const last = pbp[pbp.length - 1]; let i = pbp.length - 1;
        const who = (e: typeof last, p: typeof last) => e.h > p.h ? 0 : e.a > p.a ? 1 : -1;
        let side = -1, ptsRun = 0, start = last;
        while (i > 0) { const w = who(pbp[i], pbp[i - 1]); if (w >= 0) { if (side < 0) side = w; else if (w !== side) break; } i--; start = pbp[i]; }
        if (side < 0) return null;
        ptsRun = side === 0 ? last.h - start.h : last.a - start.a;
        if (ptsRun < 7) return null; const t = side === 0 ? h : a;
        return <span class="pill" style={{ background: t.colors[0], color: contrast(t.colors[0]), fontWeight: 800 }} title="Lauf: so viele Punkte in Folge ohne Korb des Gegners"><Icon e="🔥" /> {ptsRun}:0-Lauf {t.abbr}</span>;
      })()}
      </div>
      <div class="lb-team r"><b class="lb-score num" style={{ fontSize: 40 }}>{st?.score[0] ?? 0}</b><div><b>{h.full ? h.name : h.city}</b><div class="small dim">Heim · {h.full ?? h.name}</div></div><TeamBadge t={h} size={44} /></div>
    </div>
    <div class="live-bar">
      {qMode ? <>
        {!done && <button class="btn sm primary" onClick={simQuarter}><Icon e="⏩" /> {st && st.q > 4 ? 'Verlängerung' : `${st?.q ?? 1}. Viertel`} simulieren</button>}
        {!done && <button class="btn sm" onClick={toAnim}><Icon e="🎮" /> In die Taktik-Simulation</button>}
      </> : <>
        <button class="btn sm" title="Pause (Leertaste)" onClick={() => { setPaused(!paused); setBrk(null); }}><Icon n={paused ? 'play' : 'pause'} /> {paused ? 'Fortsetzen' : 'Pause'}</button>
        <Seg value={speed} onChange={setSpeed} options={SPEEDS} />
        {paused && !done && <button class="btn sm ghost" title="Letzten Angriff in Zeitlupe wiederholen (R)" onClick={() => { replayRef.current = performance.now(); }}><Icon n="replay" /> Letzte Szene</button>}
        <span class="lb-sep" />
        <button class={`btn sm ghost${snd ? ' on' : ''}`} title="Ton: Netz, Jubel, Ring, Pfiff, Schlusssirene" onClick={() => { const v = !snd; setSnd(v); setSound(v); }}><Icon n={snd ? 'sound' : 'mute'} /> Ton</button>
        <button class={`btn sm ghost${autoP ? ' on' : ''}`} title="Hält bei jeder Viertelpause an. Tasten: Leertaste Pause, T Auszeit, 1–4 Tempo" onClick={() => { const v = !autoP; setAutoP(v); localStorage.setItem('bm-live-autopause', v ? '1' : '0'); }}><Icon n={autoP ? 'ok' : 'close'} /> Viertelpausen</button>
      </>}
      <div class="spacer" />
      <button class={`btn sm ghost${focus ? ' on' : ''}`} title="Fokus: Menü und Kopfleiste ausblenden (F)" onClick={() => setFocus(f => !f)}><Icon n={focus ? 'minimize' : 'maximize'} /> {focus ? 'Normal' : 'Fokus'}</button>
      {!qMode && !done && <button class="btn sm ghost" onClick={toQuarter}><Icon e="⏱" /> Viertelweise</button>}
      {!done ? <button class="btn sm ghost" onClick={finish}><Icon e="⏭" /> Zu Ende simulieren</button> : <button class="btn sm primary" onClick={apply}>✓ Ergebnis übernehmen</button>}
      {!qMode && <button class="btn sm primary" disabled={!st || st.timeouts[me] <= 0 || done} title="Auszeit (T)" onClick={() => { if (c.timeout(me)) { setPaused(true); setSt(c.state()); setHuddleMsg(''); setBrk(`Auszeit ${(me === 0 ? h : a).name}`); } }}><Icon e="⏱" /> Auszeit</button>}
    </div>
    {done && (() => { const all = [...bx(0), ...bx(1)].map(b => ({ b, n: grade(b) })).filter(x => x.n !== null).sort((x, y) => y.n! - x.n!); const top = all[0]; return top && <div class="card row" style={{ gap: 10, alignItems: 'center', borderLeft: '4px solid var(--accent)' }}>
      <span style={{ fontSize: 24 }}><Icon e="⭐" /></span><div style={{ flex: 1 }}><div class="small muted">Spieler des Spiels</div><a href={`#/player/${top.b.id}`}><b>{top.b.name}</b></a> <span class="small">{top.b.pts} Pkt · {top.b.orb + top.b.drb} Reb · {top.b.ast} Ast</span></div>
      <b class="num" style={{ fontSize: 22, color: gradeColor(top.n!) }}>{dec(top.n!, 1)}</b><button class="btn primary" onClick={apply}>✓ Ergebnis übernehmen</button></div>; })()}
    <div class="grid live-main" style={{ gap: 12 }}>
      <div class="card pad0" style={{ overflow: 'hidden', position: 'relative' }}>
        {brk && st && <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#000a' }}>
          <div class="card" style={{ textAlign: 'center', minWidth: 300 }}>
            <div style={{ fontSize: 22, fontWeight: 900 }}>{brk}</div>
            <div class="num" style={{ fontSize: 34, fontWeight: 900, margin: '6px 0' }}>{a.abbr} {st.score[1]} : {st.score[0]} {h.abbr}</div>
            <div class="small muted" style={{ marginBottom: 10 }}>{brk.startsWith('Verletzung') ? 'Er kann heute nicht mehr spielen. Der Coach hat einen Ersatz gebracht, unten kannst du selbst wechseln.' : 'Jetzt ist ein guter Moment für Taktik und Wechsel (unten).'}</div>
            <SpeechBox />
            {brk.startsWith('Auszeit') && <div style={{ margin: '4px 0 10px' }}>
              <div class="small muted" style={{ marginBottom: 6 }}><Icon e="📋" /> Ansage in der Auszeit</div>
              {huddleMsg ? <div class="small good">{huddleMsg}</div> : <div class="row" style={{ gap: 6, justifyContent: 'center', flexWrap: 'wrap' }}>
                {([['play', 'Spielzug zeichnen'], ['fire', 'Anfeuern'], ['defense', 'Defense fordern']] as [Huddle, string][]).map(([k, l]) => <button class="btn sm" title={k === 'play' ? 'Der nächste eigene Angriff ist besser vorbereitet' : k === 'fire' ? 'Etwas Kraft und Schwung für die nächsten 6 Angriffe' : 'Der Gegner trifft in seinen nächsten 4 Angriffen schlechter'} onClick={() => { const r = c.huddle(me, k); setHuddleMsg(r.text); }}>{l}</button>)}
              </div>}
            </div>}
            <button class="btn primary" onClick={() => { setBrk(null); setPaused(false); }}><Icon e="▶" /> Weiterspielen</button>
          </div>
        </div>}
        {qMode && st && <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#000c', zIndex: 2 }}>
          <div class="card" style={{ textAlign: 'center', minWidth: 300 }}>
            <div style={{ fontSize: 20, fontWeight: 900 }}>{done ? 'Spielende' : !c.peek().pbp.length ? 'Viertelweise Simulation' : st.q - 1 === 4 ? 'Nach 4 Vierteln: Verlängerung!' : st.q - 1 > 4 ? `Nach der ${st.q - 5}. Verlängerung` : `Nach dem ${st.q - 1}. Viertel`}</div>
            <div class="num" style={{ fontSize: 34, fontWeight: 900, margin: '6px 0' }}>{a.abbr} {st.score[1]} : {st.score[0]} {h.abbr}</div>
            {(() => { const qs = quarterScores(c.peek().pbp, done ? c.peek().score : null, st.q, done); return qs[0].length ? <table class="tbl small" style={{ margin: '0 auto 10px', width: 'auto' }}><tbody>{([0, 1] as const).map(i => <tr><td><b>{(i ? a : h).abbr}</b></td>{qs[i].map(v => <td class="r num">{v}</td>)}</tr>)}</tbody></table> : null; })()}
            {qSnap.current && (() => {
              const d = ([0, 1] as const).map(sd => c.box(sd).map(b => { const o = qSnap.current![sd].find(x => x.id === b.id); return { ...b, pts: b.pts - (o?.pts ?? 0), fgm: b.fgm - (o?.fgm ?? 0), fga: b.fga - (o?.fga ?? 0), tov: b.tov - (o?.tov ?? 0), reb: b.orb + b.drb - ((o?.orb ?? 0) + (o?.drb ?? 0)) }; }));
              const sum = (sd: 0 | 1, k: 'fgm' | 'fga' | 'tov' | 'reb') => d[sd].reduce((a, b) => a + b[k], 0);
              const pct = (sd: 0 | 1) => sum(sd, 'fga') ? Math.round(sum(sd, 'fgm') / sum(sd, 'fga') * 100) : 0;
              const top = [...d[0], ...d[1]].sort((x, y) => y.pts - x.pts)[0];
              return <div class="small" style={{ margin: '0 auto 10px', textAlign: 'left', maxWidth: 320 }}>
                <div class="muted" style={{ marginBottom: 2 }}>Im letzten Abschnitt</div>
                {top && top.pts > 0 && <div><Icon e="⭐" /> <a href={`#/player/${top.id}`}>{top.name}</a>: {top.pts} Punkte</div>}
                <div><Icon e="🎯" /> Wurfquote {h.abbr} {pct(0)} % · {a.abbr} {pct(1)} %</div>
                <div><Icon e="🔁" /> Rebounds {sum(0, 'reb')}–{sum(1, 'reb')} · Ballverluste {sum(0, 'tov')}–{sum(1, 'tov')}</div>
              </div>; })()}
            {!done ? <><div class="small muted" style={{ marginBottom: 10 }}>Ändere unten Taktik und Wechsel, dann geht es weiter.</div>
              <SpeechBox />
              <div class="row" style={{ gap: 8, justifyContent: 'center' }}><button class="btn primary" onClick={simQuarter}><Icon e="⏩" /> Nächstes Viertel</button><button class="btn" onClick={toAnim}><Icon e="🎮" /> Taktik-Simulation</button></div></>
              : <button class="btn primary" onClick={apply}>✓ Ergebnis übernehmen</button>}
          </div>
        </div>}
        <canvas ref={cv} width={980} height={520} style={{ width: '100%', display: 'block', cursor: 'pointer' }} onClick={e => { const el = e.currentTarget as HTMLCanvasElement; const r = el.getBoundingClientRect(); const id = hitRef.current?.((e.clientX - r.left) * el.width / r.width, (e.clientY - r.top) * el.height / r.height); setPop(id ?? null); }} />
        {pop && st && (() => { const side: 0 | 1 = st.court[0].some(x => x.id === pop) || st.bench[0].some(x => x.id === pop) ? 0 : 1; const p = s.players[pop]; const bl = bx(side).find(b => b.id === pop); const cl = st.court[side].find(x => x.id === pop); if (!p) return null;
          return <div class="card" style={{ position: 'absolute', top: 10, right: 10, width: 250, zIndex: 3, boxShadow: '0 8px 30px #0008' }}>
            <div class="row" style={{ justifyContent: 'space-between' }}><a href={`#/player/${p.id}`}><b>#{p.jersey} {p.firstName} {p.lastName}</b></a><button class="btn sm ghost" onClick={() => setPop(null)}>✕</button></div>
            <div class="small muted">{p.pos} · OVR {ov(p)} · {(side === 0 ? h : a).name}</div>
            {bl && <div class="small num" style={{ margin: '6px 0' }}>{bl.pts} Pkt · {bl.orb + bl.drb} Reb · {bl.ast} Ast · {bl.fgm}/{bl.fga} FG · {Math.round(bl.sec / 60)} Min</div>}
            {cl && <div class="small">Kraft {Math.round(cl.energy * 100)} % · {cl.fouls} Fouls{hot(pop) ? '· heiße Hand' : ''}</div>}
            <div class="row" style={{ gap: 6, marginTop: 8 }}>
              {side === me && cl && !done && <button class="btn sm primary" onClick={() => { setSel(pop); setPop(null); document.getElementById('live-subs')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); }}>Auswechseln</button>}
              {side !== me && cl && !done && <button class="btn sm" onClick={() => { setT({ stop: tac?.stop === pop ? undefined : pop }); setPop(null); }}>{tac?.stop === pop ? 'Nicht mehr doppeln' : 'Doppeln'}</button>}
              <a class="btn sm ghost" href={`#/player/${p.id}`}>Profil</a>
            </div>
          </div>; })()}
        {st && <div class="row wrap" style={{ gap: 6, padding: '6px 10px', borderBottom: '1px solid var(--line)' }}>
          {st.court[me].map(x => { const p = s.players[x.id]; return p && <button class="btn sm ghost" title="Zum Wechseln" onClick={() => { setSel(x.id); document.getElementById('live-subs')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); }} style={{ gap: 6, padding: '2px 8px' }}>
            <b class="num">{p.jersey}</b><span>{p.lastName}</span>{hot(x.id) && <Icon n="fire" size={13} class="hot" title="Heiß gelaufen" />}<span class={`num ${x.fouls >= 4 ? 'bad' : 'muted'}`}>{x.fouls}F</span>
            <span class="bar" style={{ display: 'inline-block', width: 34 }}><i style={{ width: `${Math.round(x.energy * 100)}%`, background: x.energy > 0.8 ? 'var(--good)' : x.energy > 0.65 ? 'var(--warn)' : 'var(--bad)' }} /></span>
          </button>; })}
        </div>}
        {cur && <div class="small" style={{ padding: '6px 10px' }}><span class="muted">Letzter Angriff: </span>{(cur.side === 0 ? h : a).abbr}: {ACT_NAMES[cur.act as keyof typeof ACT_NAMES] ?? cur.act}{cur.shooter && <> · <a href={`#/player/${cur.shooter}`}>{name(cur.shooter)}</a></>}{cur.assist && <> (Pass <a href={`#/player/${cur.assist}`}>{name(cur.assist)}</a>)</>}{cur.tov ? <> · Ballverlust{cur.stealer && <> (Steal <a href={`#/player/${cur.stealer}`}>{name(cur.stealer)}</a>)</>}</> : cur.shooter ? (cur.made ? ` · trifft (+${cur.pts})` : ' · verfehlt') : ''}</div>}
      </div>
      <Card title="Spielverlauf"><div class="live-ticker" style={{ overflow: 'auto' }}>{!ticker.length && <div class="small muted" style={{ padding: '6px 0' }}>Hier erscheint jede Aktion, sobald sie auf dem Feld zu Ende gespielt ist.</div>}{ticker.map(t => <div class="small" style={{ padding: '2px 0', borderBottom: '1px solid var(--line)' }}><Linked text={t} names={names} /></div>)}</div></Card>
    </div>
    {(() => { const t = tips(); return t.length ? <div class="card" style={{ borderLeft: '4px solid var(--accent)', padding: '10px 14px' }}>
      <div class="small"><b><Icon e="💡" /> {asstName}:</b></div>{t.map(x => <div class="small" style={{ marginTop: 3 }}>• {x}</div>)}
    </div> : null; })()}
    {tac && <div class="grid live-ctl" style={{ gap: 12 }}>
      <Card title="Taktik im Spiel ändern">
        <div class="grid" style={{ gap: 8 }}>
          {presets(s).length > 0 && <div><div class="small muted"><Icon e="💾" /> Vorlage anwenden</div><div class="row wrap" style={{ gap: 6 }}>{presets(s).map(p => <button class="btn sm" onClick={() => setT(presetPatch(p))}>{p.name}</button>)}</div></div>}
          <div><div class="small muted">Angriffssystem</div><select value={tac.offense ?? 'balanced'} onChange={e => setT({ offense: (e.target as HTMLSelectElement).value as Tactics['offense'] })}>{SYSTEMS.map(x => <option value={x.id}>{x.name}</option>)}</select></div>
          <div><div class="small muted">Verteidigung</div><Seg value={tac.defense} onChange={v => setT({ defense: v })} options={SCHEMES.map(x => [x.id, x.name] as [Tactics['defense'], string])} /></div>
          <div><div class="small muted">Pick & Roll</div><Seg value={tac.pnrD ?? 'drop'} onChange={v => setT({ pnrD: v })} options={COVERAGES.map(x => [x.id, x.name.split(' ')[0]] as [NonNullable<Tactics['pnrD']>, string])} /></div>
          <div><div class="small muted">Tempo</div><Seg value={tac.pace} onChange={v => setT({ pace: v })} options={[[-2, 'Sehr langsam'], [-1, 'Langsam'], [0, 'Normal'], [1, 'Schnell'], [2, 'Run & Gun']]} /></div>
          <div><div class="small muted">Druck</div><Seg value={tac.pressure} onChange={v => setT({ pressure: v })} options={[[-2, 'Passiv'], [0, 'Normal'], [2, 'Full Court Press']]} /></div>
          <div class="small dim">Ein Systemwechsel mitten im Spiel ist nicht eingespielt: das kostet etwas Effizienz.</div>
          <div class="row wrap" style={{ gap: 8 }}>
            <div><div class="small muted"><Icon e="🎯" /> Gegner doppeln</div><select value={tac.stop ?? ''} onChange={e => setT({ stop: (e.target as HTMLSelectElement).value || undefined })}><option value="">Niemanden</option>{bx(opp).filter(b => b.sec > 0 || b.starter).sort((x, y) => y.pts - x.pts).map(b => <option value={b.id}>{b.name} ({b.pts} P)</option>)}</select></div>
            <div><div class="small muted"><Icon e="🪓" /> Hack-a-Player</div><select value={tac.hack ?? ''} onChange={e => setT({ hack: (e.target as HTMLSelectElement).value || undefined })}><option value="">Aus</option>{bx(opp).filter(b => b.sec > 0 || b.starter).sort((x, y) => (x.fta ? x.ftm / x.fta : 0.75) - (y.fta ? y.ftm / y.fta : 0.75)).map(b => <option value={b.id}>{b.name} (heute FW {b.ftm}/{b.fta}, FW-Rating {Math.round(s.players[b.id]?.ratings.ft ?? 50)})</option>)}</select></div>
            <div><div class="small muted"><Icon e="⭐" /> Go-to-Spieler</div><select value={tac.goTo ?? ''} onChange={e => setT({ goTo: (e.target as HTMLSelectElement).value || undefined })}><option value="">Coach entscheidet</option>{bx(me).sort((x, y) => y.pts - x.pts).map(b => <option value={b.id}>{b.name} ({b.pts} P)</option>)}</select></div>
          </div>
          <div><div class="small muted"><Icon e="🗣️" /> Spieler-Anweisung (gilt ab sofort in diesem Spiel)</div>
            <div class="row wrap" style={{ gap: 6, marginTop: 4 }}>
              <select value={insP} onChange={e => setInsP((e.target as HTMLSelectElement).value)}><option value="">Spieler wählen</option>{bx(me).filter(b => b.sec > 0 || b.starter).map(b => <option value={b.id}>{b.name}{tac.instr?.[b.id] ? ` (${({ more: 'mehr Würfe', less: 'weniger Würfe', three: 'mehr Dreier', rim: 'zum Korb' } as Record<string, string>)[tac.instr[b.id]]})` : ''}</option>)}</select>
              {insP && <Seg value={tac.instr?.[insP] ?? ''} onChange={v => { const m = { ...(tac.instr ?? {}) }; if (v) m[insP] = v as NonNullable<Tactics['instr']>[string]; else delete m[insP]; setT({ instr: m }); }} options={[['', 'Normal'], ['more', 'Mehr Würfe'], ['less', 'Weniger'], ['three', 'Dreier'], ['rim', 'Zum Korb']]} />}
            </div></div>
          <div style={{ borderTop: '1px solid var(--line)', paddingTop: 8 }}><div class="small muted"><Icon e="📣" /> Spielzug für den nächsten Angriff ansagen</div>
            <div class="row wrap" style={{ gap: 6, marginTop: 4 }}>
              <select value={pAct} onChange={e => setPAct((e.target as HTMLSelectElement).value as Act | '')}><option value="">Spielzug: frei</option>{ACTS.map(x => <option value={x}>{ACT_NAMES[x]}</option>)}</select>
              <select value={pPid} onChange={e => setPPid((e.target as HTMLSelectElement).value)}><option value="">Abschluss: frei</option>{st?.court[me].map(x => <option value={x.id}>{name(x.id)}</option>)}</select>
              <button class="btn sm team" disabled={done || (!pAct && !pPid)} onClick={() => { c.callPlay(me, pAct || undefined, pPid || undefined); setSt(c.state()); }}>Ansagen</button>
            </div>
            {st?.call[me] && <div class="small good" style={{ marginTop: 4 }}>Angesagt: {st.call[me]!.act ? ACT_NAMES[st.call[me]!.act!] : 'Ball zu'}{st.call[me]!.pid ? ` für ${name(st.call[me]!.pid)}` : ''} (nächster Angriff im Halbfeld)</div>}
          </div>
          <div><div class="small muted"><Icon e="⏱" /> Uhr-Management</div><Seg value={st?.clockMode[me] ?? 'auto'} onChange={(v: ClockMode) => { c.clock(me, v); setSt(c.state()); }} options={[['auto', 'Coach'], ['hold', 'Uhr runterspielen'], ['fast', 'Schnell abschließen'], ['foul', 'Foul-Taktik']]} />
            <div class="small dim">{({ auto: 'Dein Coach entscheidet je nach Spielstand.', hold: 'Jeder Angriff nutzt fast die ganze Shotclock, am Viertelende gibt es den letzten Wurf.', fast: 'Früher Abschluss, mehr Angriffe: gut, wenn du aufholen musst.', foul: 'Liegst du in den letzten 2 Minuten hinten, foult dein Team sofort, um die Uhr zu stoppen. Führst du in den letzten Sekunden mit 3, wird gefoult, bevor der Gegner zum Dreier ansetzt.' } as Record<ClockMode, string>)[st?.clockMode[me] ?? 'auto']}</div></div>
        </div>
      </Card>
      <div id="live-subs"><Card title="Wechsel" right={<label class="small"><input type="checkbox" checked={manual} onChange={e => { const v = (e.target as HTMLInputElement).checked; setManual(v); c.manual(me, v); }} /> Ich wechsle selbst</label>}>
        <div class="small muted" style={{ marginBottom: 6 }}>Tippe einen Spieler auf dem Feld und dann einen von der Bank. {manual ? 'Der Coach wechselt nur noch bei Foul-Out.' : 'Sonst wechselt der Coach nach Müdigkeit und Fouls.'}</div>
        {st && [...st.court[me].map(x => ({ ...x, on: true, out: false })), ...st.bench[me].map(x => ({ ...x, on: false }))].map(x => { const p = s.players[x.id]; const b = myBox.find(z => z.id === x.id); if (!p) return null;
          return <button class="list-item" onClick={() => tapPlayer(x.id, x.on)} disabled={!x.on && x.out} style={{ width: '100%', border: 0, color: 'inherit', cursor: 'pointer', textAlign: 'left', background: sel === x.id ? '#ffffff18' : x.on ? '#ffffff08' : 'none', opacity: x.out ? 0.4 : 1 }}>
            <span class={`pos${x.on ? ' on' : ''}`}>{p.pos}</span><span style={{ flex: 1 }}><span class="plink" title="Spielerprofil" onClick={e => { e.stopPropagation(); go(`/player/${p.id}`); }}>{p.firstName[0]}. {p.lastName}</span>{hot(p.id) && ' 🔥'}</span>
            <span class="small num muted" style={{ width: 92 }}>{b ? `${b.pts} P · ${dec(b.min, 0)}′` : ''}</span>
            <span class={`small num ${x.fouls >= 4 ? 'bad' : 'muted'}`} style={{ width: 34 }}>{x.fouls} F</span>
            <span style={{ width: 60 }}><span class="bar" style={{ display: 'block' }}><i style={{ width: `${Math.round(x.energy * 100)}%`, background: x.energy > 0.8 ? 'var(--good)' : x.energy > 0.65 ? 'var(--warn)' : 'var(--bad)' }} /></span></span>
          </button>; })}
      </Card></div>
    </div>}
    {st && <Card title={`${(opp === 0 ? h : a).name} auf dem Feld`}>
      <div class="small muted" style={{ marginBottom: 6 }}><Icon e="🔥" /> = heiße Hand (3 der letzten 4 Würfe drin). Doppeln stellst du oben bei der Taktik ein.</div>
      {st.court[opp].map(x => { const p = s.players[x.id]; const b = bx(opp).find(z => z.id === x.id); if (!p || !b) return null; return <div class="list-item small">
        <span class="pos">{p.pos}</span><a href={`#/player/${p.id}`} style={{ flex: 1 }}>{p.firstName[0]}. {p.lastName}</a>{hot(p.id) && <span title="heiße Hand"><Icon e="🔥" /></span>}{tac?.stop === p.id && <span class="pill small">gedoppelt</span>}
        <span class="num" style={{ width: 120 }}>{b.pts} P · {b.fgm}/{b.fga} FG</span><span class={`num ${x.fouls >= 4 ? 'bad' : 'muted'}`} style={{ width: 34 }}>{x.fouls} F</span>
        <span style={{ width: 60 }}><span class="bar" style={{ display: 'block' }}><i style={{ width: `${Math.round(x.energy * 100)}%`, background: x.energy > 0.8 ? 'var(--good)' : x.energy > 0.65 ? 'var(--warn)' : 'var(--bad)' }} /></span></span>
      </div>; })}
    </Card>}
    {st && pbpRef.current > 1 && <Card title="Führungsverlauf"><ScoreFlow pbp={c.peek().pbp.slice(0, pbpRef.current)} home={h} away={a} qSec={s.leagues[g.league]?.ruleset === 'NBA' ? 720 : 600} /></Card>}
    {st && (() => { const m = new Map<string, { ids: string[]; off: number; def: number; pf: number; pa: number }>();
      for (const v of c.viz) { if (!v.on || v.q > st.q || (v.q === st.q && v.t < Math.floor(st.clock))) continue; const ids = [...v.on[me]].sort(); const k = ids.join(','); const r = m.get(k) ?? { ids, off: 0, def: 0, pf: 0, pa: 0 }; if (v.side === me) { r.off++; r.pf += v.pts; } else { r.def++; r.pa += v.pts; } m.set(k, r); }
      const rows = [...m.values()].filter(r => r.off + r.def >= 6).sort((x, y) => (y.off + y.def) - (x.off + x.def)).slice(0, 6);
      if (!rows.length) return null;
      return <Card title="Aufstellungen">
        <div style={{ overflowX: 'auto' }}><table class="tbl small"><thead><tr><th>Fünf auf dem Feld</th><th class="r">Angriffe</th><th class="r">Pkt</th><th class="r">+/-</th><th class="r" title="Punkte pro 100 Angriffe minus Gegenpunkte pro 100">Netto</th></tr></thead>
        <tbody>{rows.map(r => { const d = r.pf - r.pa; const net = (r.off ? r.pf / r.off * 100 : 0) - (r.def ? r.pa / r.def * 100 : 0); return <tr>
          <td>{r.ids.map((id, i) => <>{i ? ', ' : ''}<a href={`#/player/${id}`}>{s.players[id]?.lastName ?? id}</a></>)}</td>
          <td class="r num">{r.off + r.def}</td><td class="r num">{r.pf}:{r.pa}</td>
          <td class={`r num ${d > 0 ? 'good' : d < 0 ? 'bad' : ''}`}>{d > 0 ? '+' : ''}{d}</td><td class={`r num ${net > 0 ? 'good' : net < 0 ? 'bad' : ''}`}>{net > 0 ? '+' : ''}{dec(net, 0)}</td></tr>; })}</tbody></table></div>
        <div class="small muted" style={{ marginTop: 6 }}>Nur Aufstellungen mit mindestens 6 Angriffen. Netto = Differenz pro 100 Angriffe.</div>
      </Card>; })()}
    {st && (() => { const shown = c.peek().shots.filter(x => x.q < st.q || (x.q === st.q && x.t >= Math.floor(st.clock)));
      if (!shown.length) return null;
      const line = (side: 0 | 1) => { const xs = shown.filter(x => x.side === side && (side !== me || !shotP || x.pid === shotP)); const m = xs.filter(x => x.made).length; return { xs, txt: `${m}/${xs.length} · ${xs.length ? Math.round(m / xs.length * 100) : 0} %` }; };
      const L = [line(0), line(1)];
      return <Card title="Wurfbild" right={<select value={shotP} onChange={e => setShotP((e.target as HTMLSelectElement).value)}><option value="">Alle Spieler</option>{[...st.court[me], ...st.bench[me]].map(x => <option value={x.id}>{name(x.id)}</option>)}</select>}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10 }}>{([0, 1] as const).map(sd => { const t = sd === 0 ? h : a; return <div><div class="small row" style={{ justifyContent: 'space-between', marginBottom: 4 }}><b>{t.name}</b><span class="num muted">{L[sd].txt}</span></div><ShotChart shots={L[sd].xs} color={sd === 0 ? h.colors[0] : awayCol(h.colors[0], a.colors)} /></div>; })}</div>
      </Card>; })()}
    {st && (() => {
      const tot = (sd: 0 | 1) => bx(sd).reduce((x, b) => ({ fgm: x.fgm + b.fgm, fga: x.fga + b.fga, tpm: x.tpm + b.tpm, tpa: x.tpa + b.tpa, ftm: x.ftm + b.ftm, fta: x.fta + b.fta, reb: x.reb + b.orb + b.drb, ast: x.ast + b.ast, tov: x.tov + b.tov, stl: x.stl + b.stl }), { fgm: 0, fga: 0, tpm: 0, tpa: 0, ftm: 0, fta: 0, reb: 0, ast: 0, tov: 0, stl: 0 });
      const A = tot(0), B = tot(1); const pc = (m: number, n: number) => n ? Math.round(m / n * 100) : 0;
      const rows: [string, number, number, string, string, boolean][] = [
        ['Wurfquote', pc(A.fgm, A.fga), pc(B.fgm, B.fga), `${A.fgm}/${A.fga}`, `${B.fgm}/${B.fga}`, true],
        ['Dreier', pc(A.tpm, A.tpa), pc(B.tpm, B.tpa), `${A.tpm}/${A.tpa}`, `${B.tpm}/${B.tpa}`, true],
        ['Freiwürfe', pc(A.ftm, A.fta), pc(B.ftm, B.fta), `${A.ftm}/${A.fta}`, `${B.ftm}/${B.fta}`, true],
        ['Rebounds', A.reb, B.reb, '', '', false], ['Assists', A.ast, B.ast, '', '', false], ['Steals', A.stl, B.stl, '', '', false], ['Ballverluste', A.tov, B.tov, '', '', false],
      ];
      return <Card title="Teamstatistik" right={<span class="small"><b>{a.abbr}</b> · <b>{h.abbr}</b></span>}>
        {rows.map(([l, y, x, sy, sx, pct]) => { const tw = x + y || 1; /* x = Gast links, y = Heim rechts */ return <div style={{ margin: '6px 0' }}>
          <div class="row small"><b class="num">{pct ? `${x} %` : x}</b>{pct && <span class="dim" style={{ marginLeft: 4 }}>{sx}</span>}<div class="spacer" /><span class="muted">{l}</span><div class="spacer" />{pct && <span class="dim" style={{ marginRight: 4 }}>{sy}</span>}<b class="num">{pct ? `${y} %` : y}</b></div>
          <div class="row" style={{ gap: 2, height: 6 }}><i style={{ flex: x / tw, height: 6, background: awayCol(h.colors[0], a.colors), borderRadius: 3 }} /><i style={{ flex: y / tw, height: 6, background: h.colors[0], borderRadius: 3 }} /></div>
        </div>; })}
      </Card>; })()}
    <Card title="Boxscore" right={<Seg value={boxSide} onChange={setBoxSide} options={[[1, a.abbr], [0, h.abbr]]} />}>
      <div style={{ overflowX: 'auto' }}><table class="tbl"><thead><tr><th>Spieler</th><th class="r">Min</th><th class="r">Pkt</th><th class="r">Reb</th><th class="r">Ast</th><th class="r">FG</th><th class="r">3P</th><th class="r">FW</th><th class="r">Stl</th><th class="r">Blk</th><th class="r">TO</th><th class="r">PF</th><th class="r">+/-</th><th class="r" title="Spielnote (1–10)">Note</th></tr></thead>
        <tbody>{bx(boxSide).filter(b => b.sec > 0 || b.starter).sort((x, y) => y.sec - x.sec).map(b => <tr><td><span class="pos">{b.pos}</span> <a href={`#/player/${b.id}`} style={{ color: 'inherit' }}>{b.name}</a></td><td class="r num">{dec(b.min, 0)}</td><td class="r num"><b>{b.pts}</b></td><td class="r num">{b.orb + b.drb}</td><td class="r num">{b.ast}</td><td class="r num">{b.fgm}/{b.fga}</td><td class="r num">{b.tpm}/{b.tpa}</td><td class="r num">{b.ftm}/{b.fta}</td><td class="r num">{b.stl}</td><td class="r num">{b.blk}</td><td class="r num">{b.tov}</td><td class={`r num ${b.pf >= 5 ? 'bad' : ''}`}>{b.pf}</td><td class={`r num ${b.pm > 0 ? 'good' : b.pm < 0 ? 'bad' : ''}`}>{b.pm > 0 ? '+' : ''}{b.pm}</td>{(() => { const n = grade(b); return <td class="r num" style={{ color: n !== null ? gradeColor(n) : undefined }}>{n !== null ? dec(n, 1) : '–'}</td>; })()}</tr>)}</tbody></table></div>
    </Card>
  </div>;
}

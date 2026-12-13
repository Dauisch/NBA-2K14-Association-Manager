// Entscheidende Szene eines eigenen Spiels als 2D-Wiederholung (mit Zeitlupe).
import { useEffect, useRef, useState } from 'preact/hooks';
import { useGame } from './store';
import { Card } from './components';
import type { Game } from '../world/state';
import { keyClock } from '../world/keyplay';
import { makePlayDrawer, playDuration } from './play-anim';
import type { VizEvent } from '../engine/sim';
import { Icon } from './icons';

export function KeyPlayCard({ g, title = 'Entscheidende Szene', link = true }: { g: Game; title?: string; link?: boolean }) {
  const s = useGame();
  const cv = useRef<HTMLCanvasElement>(null);
  const [run, setRun] = useState(0);
  const [slow, setSlow] = useState(false);
  const k = g.key;
  const h = s.teams[g.home], a = s.teams[g.away];
  useEffect(() => {
    const c = cv.current; if (!c || !k || !h || !a) return;
    const ctx = c.getContext('2d')!;
    const draw = makePlayDrawer(ctx, c.width, c.height, s.leagues[g.league]?.ruleset ?? 'FIBA', h, a, s.players);
    const ev = k.ev as VizEvent;
    const side = ev.side;
    const frame = { ev, offIds: k.on[side], defIds: k.on[1 - side], sys: k.sys, defScheme: k.def };
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const dur = playDuration(ev) * (slow ? 2.2 : 1.25);
    const lead = 450; // kurzer Standbild-Vorlauf
    let raf = 0; const t0 = performance.now();
    const tx = side === 1 ? 12 : c.width - 190; // Spielzug-Label steht über der freien Hälfte, das Banner gegenüber
    const tag = () => { ctx.save(); ctx.fillStyle = '#c0182bdd'; ctx.fillRect(tx, 10, 178, 30); ctx.fillStyle = '#fff'; ctx.font = 'bold 16px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(slow ? '⟲ ZEITLUPE' : '⟲ WIEDERHOLUNG', tx + 89, 26); ctx.restore(); };
    function loop(now: number) {
      const kk = reduce ? 1 : Math.max(0, Math.min(1, (now - t0 - lead) / dur));
      draw(frame, kk); tag();
      if (kk < 1) raf = requestAnimationFrame(loop);
    }
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [g.id, run, slow]);
  if (!k || !h || !a) return null;
  const ev = k.ev;
  const nm = (pid?: string) => { const p = pid ? s.players[pid] : undefined; return p ? `${p.firstName[0]}. ${p.lastName}` : ''; };
  const T = ev.side === 0 ? h : a;
  const what = ev.tov ? 'Ballverlust' : ev.made ? (ev.zone === 'c3' || ev.zone === 'ab3' ? 'trifft den Dreier' : ev.zone === 'rim' ? 'vollendet am Korb' : 'trifft') + (ev.ft ? ' plus Freiwurf' : '') : ev.pts ? `holt ${ev.pts} Freiwürfe heraus` : 'verfehlt';
  return <Card title={title} right={link ? <a class="small" href={`#/game/${g.id}`}>Spielbericht</a> : undefined}>
    <div class="small" style={{ marginBottom: 6 }}><b>{k.label}</b> <span class="muted">· {keyClock(k)} · {h.abbr} {k.after[0]}:{k.after[1]} {a.abbr}</span></div>
    <canvas ref={cv} width={980} height={520} style={{ width: '100%', display: 'block', borderRadius: 8 }} aria-label={`Wiederholung: ${nm(ev.shooter)} ${what}`} />
    <div class="small" style={{ marginTop: 6 }}>{T.abbr}: <b>{nm(ev.shooter)}</b> {what}{ev.assist ? ` (Pass ${nm(ev.assist)})` : ''}.</div>
    <div class="row" style={{ gap: 8, marginTop: 8 }}>
      <button class="btn sm" onClick={() => { setSlow(false); setRun(run + 1); }}><Icon e="▶" /> Nochmal</button>
      <button class="btn sm" onClick={() => { setSlow(true); setRun(run + 1); }}><Icon e="🐢" /> Zeitlupe</button>
    </div>
  </Card>;
}

/** Letztes eigenes Spiel mit gespeicherter Szene */
export const lastKeyGame = (games: Game[], uid: string) => {
  let best: Game | undefined;
  for (const g of games) if (g.played && g.key && (g.home === uid || g.away === uid) && (!best || g.day >= best.day)) best = g;
  return best;
};

import { teamName } from '../world/state';
// Highlight des Spieltags: kleine Animation auf einer quadratischen Karte, als Bild speicher- und teilbar.
import { useEffect, useRef, useState } from 'preact/hooks';
import { useGame } from './store';
import { Card, contrast, toast } from './components';
import type { Highlight } from '../world/highlight';
import { fmtDate } from '../world/state';
import { Icon } from './icons';

const ease = (k: number) => 1 - Math.pow(1 - Math.max(0, Math.min(1, k)), 3);
const back = (k: number) => { k = Math.max(0, Math.min(1, k)); const c = 1.7; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); };
const seg = (t: number, a: number, b: number) => Math.max(0, Math.min(1, (t - a) / (b - a)));
const DUR = 3600;

export function HighlightCard({ h, title = 'Highlight des Spieltags' }: { h: Highlight; title?: string }) {
  const s = useGame();
  const cv = useRef<HTMLCanvasElement>(null);
  const [run, setRun] = useState(0);
  const t = s.teams[h.teamId], o = s.teams[h.oppId], p = s.players[h.pid];
  const lg = s.leagues[h.league as keyof typeof s.leagues];
  useEffect(() => {
    const c = cv.current; if (!c || !t || !o) return;
    const ctx = c.getContext('2d')!; const S = c.width;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let raf = 0; const t0 = performance.now();
    const [c0, c1] = t.colors;
    const stats: [string, number][] = [['PUNKTE', h.line.pts], ['REBOUNDS', h.line.reb], ['ASSISTS', h.line.ast]];
    if (h.line.blk >= 4) stats.push(['BLOCKS', h.line.blk]); else if (h.line.stl >= 4) stats.push(['STEALS', h.line.stl]);
    function frame(now: number) {
      const T = reduce ? DUR : now - t0;
      // Hintergrund
      const g = ctx.createLinearGradient(0, 0, S, S); g.addColorStop(0, c0); g.addColorStop(1, '#0d0f14');
      ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
      ctx.save(); ctx.globalAlpha = 0.18; ctx.fillStyle = c1;
      for (let i = 0; i < 5; i++) { const k = ease(seg(T, i * 80, 600 + i * 80)); ctx.beginPath(); const x = -S + k * S * 1.2 + i * 220; ctx.moveTo(x, 0); ctx.lineTo(x + 120, 0); ctx.lineTo(x + 120 - S * 0.6, S); ctx.lineTo(x - S * 0.6, S); ctx.fill(); }
      ctx.restore();
      // Kopfzeile
      const a1 = ease(seg(T, 200, 800));
      ctx.globalAlpha = a1; ctx.fillStyle = '#ffffffcc'; ctx.font = '700 34px system-ui'; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
      ctx.fillText(`HIGHLIGHT DES SPIELTAGS · ${(lg?.name ?? h.league).toUpperCase()}`, 60, 56);
      ctx.font = '500 30px system-ui'; ctx.fillText(fmtDate(s, h.day, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }), 60, 100);
      // Titel
      ctx.globalAlpha = ease(seg(T, 400, 1000)); ctx.fillStyle = '#fff'; ctx.font = '900 92px system-ui';
      ctx.fillText(h.title.toUpperCase(), 60 - (1 - ease(seg(T, 400, 1000))) * 80, 160);
      ctx.globalAlpha = 1;
      // Trikot-Kreis
      const k = back(seg(T, 500, 1200)); const cx = S - 230, cy = 380, r = 150 * k;
      if (r > 1) { ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.fillStyle = c0; ctx.fill(); ctx.lineWidth = 14; ctx.strokeStyle = c1; ctx.stroke();
        ctx.fillStyle = contrast(c0); ctx.font = `900 ${Math.round(150 * k)}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(p?.jersey ?? ''), cx, cy + 8); }
      // Name + Team + Ergebnis
      const a2 = ease(seg(T, 700, 1300)); ctx.globalAlpha = a2; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = '#fff'; ctx.font = '900 76px system-ui'; ctx.fillText(p ? p.firstName : '', 60, 380); ctx.fillText(p ? p.lastName.toUpperCase() : h.name, 60, 460);
      ctx.font = '600 36px system-ui'; ctx.fillStyle = '#ffffffcc'; ctx.fillText(`${teamName(t)}`, 60, 520);
      const win = h.score[0] > h.score[1];
      ctx.font = '700 36px system-ui'; ctx.fillStyle = win ? '#3ecf72' : '#ff8a8a';
      ctx.fillText(`${win ? 'Sieg' : 'Niederlage'} ${h.score[0]}:${h.score[1]} ${h.home ? 'gegen' : 'bei'} ${teamName(o)}`, 60, 572);
      ctx.globalAlpha = 1;
      // Statistik zählt hoch
      const bw = (S - 120 - (stats.length - 1) * 24) / stats.length;
      stats.forEach(([lab, v], i) => {
        const kk = ease(seg(T, 1000 + i * 180, 2200 + i * 180)); const x = 60 + i * (bw + 24), y = 640;
        ctx.globalAlpha = Math.min(1, kk * 2); ctx.fillStyle = '#00000055'; ctx.fillRect(x, y, bw, 220);
        ctx.fillStyle = c1 === '#ffffff' || c1.toLowerCase() === '#fff' ? '#ffd36b' : c1; ctx.fillRect(x, y, bw, 8);
        ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.font = '900 120px system-ui'; ctx.fillText(String(Math.round(v * kk)), x + bw / 2, y + 150);
        ctx.font = '700 28px system-ui'; ctx.fillStyle = '#ffffffb0'; ctx.fillText(lab, x + bw / 2, y + 198);
      });
      ctx.globalAlpha = ease(seg(T, 2200, 2700)); ctx.textAlign = 'left'; ctx.font = '600 32px system-ui'; ctx.fillStyle = '#ffffffcc';
      ctx.fillText(`${h.line.fgm}/${h.line.fga} aus dem Feld${h.line.tpm ? ` · ${h.line.tpm} Dreier` : ''}`, 60, 920);
      ctx.globalAlpha = 0.6; ctx.font = '600 26px system-ui'; ctx.fillText('2K14 Association Manager', 60, S - 50);
      ctx.globalAlpha = 1;
      // Korb + Ball-Animation (Wurf von links unten in den Korb rechts)
      const hx = S - 150, hy = 975;
      ctx.fillStyle = "#ffffffdd"; ctx.fillRect(hx + 44, hy - 60, 10, 75);
      const sw = seg(T, 2950, 3400); const drop = 30 + Math.sin(sw * Math.PI) * 30;
      ctx.strokeStyle = '#ffffffaa'; ctx.lineWidth = 3; for (let i = -3; i <= 3; i++) { ctx.beginPath(); ctx.moveTo(hx + i * 12, hy); ctx.lineTo(hx + i * 6, hy + drop + 20); ctx.stroke(); }
      ctx.strokeStyle = '#ff6a00'; ctx.lineWidth = 8; ctx.beginPath(); ctx.ellipse(hx, hy, 42, 12, 0, 0, 7); ctx.stroke();
      const f = seg(T, 2300, 3000);
      if (f > 0) { const bx = 520 + (hx - 520) * f, by = 1090 + (hy - 1090) * f - Math.sin(f * Math.PI) * 260 + (T > 3000 ? Math.min(60, (T - 3000) / 5) : 0);
        if (T < 3300) { ctx.beginPath(); ctx.arc(bx, by, 30, 0, 7); ctx.fillStyle = '#ff7a1a'; ctx.fill(); ctx.strokeStyle = '#3a1a00'; ctx.lineWidth = 3; ctx.stroke(); ctx.beginPath(); ctx.moveTo(bx - 30, by); ctx.lineTo(bx + 30, by); ctx.moveTo(bx, by - 30); ctx.lineTo(bx, by + 30); ctx.stroke(); } }
      if (T < DUR) raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [h.gameId, h.pid, run]);
  if (!t || !o) return null;
  const file = `highlight-${h.name.replace(/[^\p{L}\d]+/gu, '-')}.png`;
  const save = () => cv.current?.toBlob(b => { if (!b) return; const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = file; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); });
  const share = () => cv.current?.toBlob(async b => {
    if (!b) return; const f = new File([b], file, { type: 'image/png' });
    const nav = navigator as Navigator & { canShare?: (d: unknown) => boolean };
    if (nav.share && nav.canShare?.({ files: [f] })) { try { await nav.share({ files: [f], title: h.title }); } catch { /* abgebrochen */ } } else { save(); toast('Teilen geht in diesem Browser nicht, das Bild wurde gespeichert.'); }
  });
  return <Card title={title} right={<a class="small" href={`#/game/${h.gameId}`}>Spielbericht</a>}>
    <canvas ref={cv} width={1080} height={1080} style={{ width: '100%', maxWidth: 420, display: 'block', margin: '0 auto', borderRadius: 12 }} />
    <div class="row" style={{ gap: 8, justifyContent: 'center', marginTop: 10 }}>
      <button class="btn sm" onClick={() => setRun(run + 1)}><Icon e="▶" /> Nochmal</button>
      <button class="btn sm" onClick={save}><Icon e="⬇" /> Bild speichern</button>
      <button class="btn sm primary" onClick={share}>Teilen</button>
    </div>
  </Card>;
}

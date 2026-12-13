import { dec } from '../world/format';
// Saisonverlauf: Tabellenplatz eines Teams nach jedem Spiel (eine Linie, Platz 1 oben).
import { useState } from 'preact/hooks';
import type { GameState } from '../world/state';
import { fmtDate } from '../world/state';

export interface RankPoint { day: number; rank: number; w: number; l: number }

/** Tabellenplatz nach jedem eigenen Spiel (nur Hauptrunde, bei NBA innerhalb der Conference). */
export function rankHistory(s: GameState, league: string, teamId: string): { pts: RankPoint[]; n: number } {
  const team = s.teams[teamId];
  const conf = league === 'NBA' ? team.conf : undefined;
  const ids = Object.values(s.teams).filter(t => (t.leagueId === league || t.domestic === league) && (!conf || t.conf === conf)).map(t => t.id);
  const set = new Set(ids);
  const w: Record<string, number> = {}, l: Record<string, number> = {};
  for (const id of ids) { w[id] = 0; l[id] = 0; }
  const games = s.games.filter(g => g.played && g.league === league && !g.playoff && !g.cup && g.score).sort((a, b) => a.day - b.day);
  const pts: RankPoint[] = [];
  for (let i = 0; i < games.length; i++) {
    const g = games[i];
    const hw = g.score![0] > g.score![1];
    if (set.has(g.home)) { if (hw) w[g.home]++; else l[g.home]++; }
    if (set.has(g.away)) { if (hw) l[g.away]++; else w[g.away]++; }
    const last = i === games.length - 1 || games[i + 1].day !== g.day;
    if (!last || !games.slice(0, i + 1).some(x => x.day === g.day && (x.home === teamId || x.away === teamId))) continue;
    const pct = (id: string) => (w[id] + l[id] ? w[id] / (w[id] + l[id]) : 0.5);
    const rank = 1 + ids.filter(id => id !== teamId && (pct(id) > pct(teamId) || (pct(id) === pct(teamId) && w[id] > w[teamId]))).length;
    pts.push({ day: g.day, rank, w: w[teamId], l: l[teamId] });
  }
  return { pts, n: ids.length };
}

export function RankChart({ s, league, teamId, cut }: { s: GameState; league: string; teamId: string; cut: number[] }) {
  const { pts, n } = rankHistory(s, league, teamId);
  const [hover, setHover] = useState<number | null>(null);
  if (pts.length < 3) return <div class="small muted">Der Verlauf erscheint nach den ersten Spielen.</div>;
  const W = 640, H = 200, L = 30, R = 12, T = 10, B = 22;
  const x = (i: number) => L + (i / (pts.length - 1)) * (W - L - R);
  const y = (r: number) => T + ((r - 1) / Math.max(1, n - 1)) * (H - T - B);
  const path = pts.map((p, i) => `${i ? 'L' : 'M'}${dec(x(i), 1)},${dec(y(p.rank), 1)}`).join('');
  const ticks = [1, ...cut.filter(c => c < n), n];
  const h = hover !== null ? pts[hover] : null;
  const months: { i: number; label: string }[] = [];
  pts.forEach((p, i) => { const m = fmtDate(s, p.day, { month: 'short' }); if (!months.length || months[months.length - 1].label !== m) months.push({ i, label: m }); });
  return <div style={{ position: 'relative' }}>
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block' }}
      onMouseMove={e => { const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect(); const px = (e.clientX - r.left) / r.width * W; setHover(Math.max(0, Math.min(pts.length - 1, Math.round((px - L) / (W - L - R) * (pts.length - 1))))); }}
      onMouseLeave={() => setHover(null)}
      onTouchStart={e => { const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect(); const px = (e.touches[0].clientX - r.left) / r.width * W; setHover(Math.max(0, Math.min(pts.length - 1, Math.round((px - L) / (W - L - R) * (pts.length - 1))))); }}>
      {ticks.map(t => <g><line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="var(--line)" stroke-width="1" stroke-dasharray={cut.includes(t) ? '4 4' : undefined} />
        <text x={L - 6} y={y(t) + 4} text-anchor="end" font-size="11" fill="var(--dim)">{t}.</text></g>)}
      {cut.filter(c => c < n).map(c => <rect x={L} y={y(1) - 4} width={W - L - R} height={y(c) - y(1) + 8} fill="var(--good)" opacity="0.05" />).slice(0, 1)}
      {months.map(m => <text x={x(m.i)} y={H - 6} font-size="11" fill="var(--dim)">{m.label}</text>)}
      <path d={path} fill="none" stroke="var(--team)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
      <circle cx={x(pts.length - 1)} cy={y(pts[pts.length - 1].rank)} r="4" fill="var(--team)" stroke="var(--panel)" stroke-width="2" />
      {h && <g><line x1={x(hover!)} x2={x(hover!)} y1={T} y2={H - B} stroke="var(--dim)" stroke-width="1" />
        <circle cx={x(hover!)} cy={y(h.rank)} r="5" fill="var(--team)" stroke="var(--panel)" stroke-width="2" /></g>}
    </svg>
    {h && <div class="small" style={{ position: 'absolute', top: 0, left: `${Math.min(80, x(hover!) / W * 100)}%`, background: 'var(--panel3)', border: '1px solid var(--line)', borderRadius: 6, padding: '4px 8px', pointerEvents: 'none' }}>
      {fmtDate(s, h.day, { day: 'numeric', month: 'short' })}: <b>Platz {h.rank}</b> · {h.w}–{h.l}</div>}
    <div class="small dim" style={{ marginTop: 4 }}>Tabellenplatz nach jedem Spieltag{league === 'NBA' ? ' (Conference)' : ''}. Gestrichelt: Playoff-Grenze{cut.length > 1 ? 'n' : ''}.</div>
  </div>;
}

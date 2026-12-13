// Spielverlauf: Punktedifferenz über die Spielzeit (über der Null führt das Heimteam).
import { useState } from 'preact/hooks';
import type { Team } from '../engine/types';

interface P { q: number; t: number; h: number; a: number }

export function ScoreFlow({ pbp, home, away, qSec }: { pbp: P[]; home: Team; away: Team; qSec: number }) {
  const [hov, setHov] = useState<number | null>(null);
  if (pbp.length < 2) return null;
  const el = (e: P) => e.q <= 4 ? (e.q - 1) * qSec + (qSec - e.t) : 4 * qSec + (e.q - 5) * 300 + (300 - e.t);
  const pts = [{ x: 0, d: 0, h: 0, a: 0, q: 1, t: qSec }, ...pbp.map(e => ({ x: el(e), d: e.h - e.a, h: e.h, a: e.a, q: e.q, t: e.t }))];
  const maxQ = Math.max(4, ...pbp.map(e => e.q));
  const total = 4 * qSec + Math.max(0, maxQ - 4) * 300;
  const m = Math.max(8, ...pts.map(p => Math.abs(p.d)));
  const W = 600, H = 150, pad = 4;
  const X = (x: number) => pad + x / total * (W - 2 * pad), Y = (d: number) => H / 2 - d / m * (H / 2 - 10);
  // Stufenlinie: Spielstand ändert sich sprunghaft
  let path = `M${X(0)},${Y(0)}`;
  for (let i = 1; i < pts.length; i++) path += ` H${X(pts[i].x)} V${Y(pts[i].d)}`;
  const area = `${path} H${X(pts[pts.length - 1].x)} V${Y(0)} H${X(0)} Z`;
  const hc = home.colors[0], ac = away.colors[0] === hc ? away.colors[1] : away.colors[0];
  const lead = pts.reduce((b, p) => ({ h: Math.max(b.h, p.d), a: Math.min(b.a, p.d) }), { h: 0, a: 0 });
  const p = hov !== null ? pts[hov] : null;
  const move = (e: PointerEvent) => {
    const r = (e.currentTarget as SVGElement).getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width * W - pad) / (W - 2 * pad) * total;
    let i = 0; for (let k = 0; k < pts.length; k++) if (pts[k].x <= x) i = k;
    setHov(i);
  };
  return <div>
    <div class="row small" style={{ marginBottom: 4 }}>
      <span><b style={{ color: hc }}>■</b> {home.abbr} größte Führung {lead.h > 0 ? `+${lead.h}` : '–'}</span><div class="spacer" />
      {p ? <b class="num">{p.q <= 4 ? `Q${p.q}` : `OT${p.q - 4}`} {Math.floor(p.t / 60)}:{String(Math.round(p.t % 60)).padStart(2, '0')} · {home.abbr} {p.h}:{p.a} {away.abbr}</b> : <span class="muted">Tippen oder darüberfahren für den Spielstand</span>}
      <div class="spacer" /><span>{away.abbr} größte Führung {lead.a < 0 ? `+${-lead.a}` : '–'} <b style={{ color: ac }}>■</b></span>
    </div>
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', touchAction: 'none', display: 'block' }} onPointerMove={move} onPointerDown={move} onPointerLeave={() => setHov(null)}>
      <defs>
        <clipPath id="sf-top"><rect x="0" y="0" width={W} height={Y(0)} /></clipPath>
        <clipPath id="sf-bot"><rect x="0" y={Y(0)} width={W} height={H - Y(0)} /></clipPath>
      </defs>
      {Array.from({ length: maxQ - 1 }, (_, i) => { const x = X(i < 4 ? (i + 1) * qSec : 4 * qSec + (i - 3) * 300); return <line x1={x} x2={x} y1={0} y2={H} stroke="#ffffff22" stroke-dasharray="3 3" />; })}
      <path d={area} fill={hc} opacity="0.35" clip-path="url(#sf-top)" />
      <path d={area} fill={ac} opacity="0.35" clip-path="url(#sf-bot)" />
      <line x1={0} x2={W} y1={Y(0)} y2={Y(0)} stroke="#ffffff55" />
      <path d={path} fill="none" stroke="#e5e7eb" stroke-width="2" />
      {p && <><line x1={X(p.x)} x2={X(p.x)} y1={0} y2={H} stroke="#fff8" /><circle cx={X(p.x)} cy={Y(p.d)} r="4" fill="#fff" stroke="#111" stroke-width="2" /></>}
    </svg>
    <div class="small dim" style={{ display: 'flex' }}>{Array.from({ length: maxQ }, (_, i) => <span style={{ flex: i < 4 ? qSec : 300, textAlign: 'center' }}>{i < 4 ? `Q${i + 1}` : `OT${i - 3}`}</span>)}</div>
  </div>;
}

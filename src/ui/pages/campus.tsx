// Campus: alle Einrichtungen als schräge (isometrische) Ansicht. Gebäude wachsen mit der Stufe; antippen zeigt Wirkung und Ausbau.
import { useState } from 'preact/hooks';
import { useGame, commit } from '../store';
import { Card, toast } from '../components';
import { Icon } from '../icons';
import { fmtMoney } from '../../world/state';
import { FACILITIES, MAX_LEVEL, facilities, facBonus, upgradeCost, upgradeFacility, facilityUpkeep, type FacilityKey } from '../../world/facilities';
import { dec } from '../../world/format';

// Lage auf dem Gelände (Rasterfeld) und Grundfläche je Gebäude
const PLOTS: Record<FacilityKey, { i: number; j: number; w: number; d: number }> = {
  arena: { i: 3.1, j: 3.1, w: 2.3, d: 2.3 },
  training: { i: 0.3, j: 3.3, w: 1.9, d: 1.6 },
  medical: { i: 0.4, j: 0.4, w: 1.5, d: 1.5 },
  scouting: { i: 3.5, j: 0.5, w: 1.4, d: 1.4 },
  youth: { i: 6.5, j: 0.5, w: 1.4, d: 1.4 },
  fanzone: { i: 6.3, j: 3.3, w: 1.8, d: 1.7 },
  housing: { i: 3.3, j: 6.4, w: 1.9, d: 1.4 },
};

function effectText(k: FacilityKey, b: number): string {
  const sg = (v: number, d = 0) => `${v >= 0 ? '+' : '−'}${dec(Math.abs(v), d)}`;
  switch (k) {
    case 'training': return `Entwicklung wie ${sg(b * 4)} Punkte Trainerqualität`;
    case 'medical': return `Verletzte heilen ${sg(b * 4)} % schneller`;
    case 'arena': return `Ticketnachfrage ${sg(b * 3.5, 1)} %, Fanstimmung ${sg(b * 0.6, 1)} pro Monat`;
    case 'scouting': return `Einschätzung fremder Spieler ${sg(b * 4)} Punkte genauer`;
    case 'fanzone': return `Fanartikel ${sg(b * 6)} % Umsatz, Fanstimmung ${sg(b * 0.3, 1)} pro Monat`;
    case 'housing': return `Moral im Kader ${sg(b * 0.5, 1)} pro Monat, Free Agents ${sg(b * 3)} % williger`;
    case 'youth': return `Jugendspieler ${sg(b * 1.5, 1)} OVR`;
  }
}

export function CampusPage() {
  const s = useGame();
  const t = s.teams[s.userTeamId];
  const f = facilities(t);
  const cur = s.leagues[t.leagueId].currency;
  const keys = (Object.keys(FACILITIES) as FacilityKey[]).filter(k => !(k === 'youth' && t.leagueId === 'NBA'));
  const [sel, setSel] = useState<FacilityKey>('arena');
  const c1 = t.colors[0], c2 = t.colors[1] ?? '#ffffff';
  // Isometrie: Rasterfeld (i, j) → Bildschirm
  const TW = 100, TH = 50, OX = 470, OY = 120;
  const P = (i: number, j: number, z = 0) => [OX + (i - j) * TW / 2, OY + (i + j) * TH / 2 - z] as const;
  const pts = (a: (readonly [number, number])[]) => a.map(p => p.join(',')).join(' ');
  const order = [...keys].sort((a, b) => (PLOTS[a].i + PLOTS[a].j) - (PLOTS[b].i + PLOTS[b].j));
  const bh = (k: FacilityKey, lv: number) => 20 + lv * 16 + (k === 'arena' ? 14 : 0);
  const label = (k: FacilityKey) => { const { i, j, w, d } = PLOTS[k]; const [x, y] = P(i + w / 2, j + d / 2, bh(k, f[k])); return <g style={{ pointerEvents: 'none' }}>
    <text x={x} y={y - 30} text-anchor="middle" class="campus-l">{FACILITIES[k].name}</text>
    <text x={x} y={y - 12} text-anchor="middle" class="campus-s">{'★'.repeat(f[k])}{'☆'.repeat(MAX_LEVEL - f[k])}</text></g>; };
  const tree = (i: number, j: number) => { const [x, y] = P(i, j); return <g><rect x={x - 2} y={y - 14} width="4" height="14" fill="#5a3b22" /><circle cx={x} cy={y - 22} r="11" fill="#2f6b3f" /><circle cx={x - 4} cy={y - 26} r="6" fill="#3f8a52" /></g>; };
  const building = (k: FacilityKey) => {
    const { i, j, w, d } = PLOTS[k]; const lv = f[k]; const h = bh(k, lv);
    const on = sel === k;
    const A = P(i, j), B = P(i + w, j), C = P(i + w, j + d), D = P(i, j + d);
    const up = (p: readonly [number, number]) => [p[0], p[1] - h] as const;
    const top = [up(A), up(B), up(C), up(D)];
    const floors = Array.from({ length: lv }, (_, n) => 14 + n * 16 + (k === 'arena' ? 14 : 0));
    return <g class="campus-b" onClick={() => setSel(k)} style={{ cursor: 'pointer' }}>
      <polygon points={pts([P(i - 0.15, j - 0.15), P(i + w + 0.15, j - 0.15), P(i + w + 0.15, j + d + 0.15), P(i - 0.15, j + d + 0.15)])} fill={on ? '#7c4dff55' : '#00000033'} />
      {/* rechte Seite (i-Richtung) und linke Seite (j-Richtung) */}
      <polygon points={pts([D, C, up(C), up(D)])} fill={c1} style={{ filter: 'brightness(.75)' }} />
      <polygon points={pts([B, C, up(C), up(B)])} fill={c1} style={{ filter: 'brightness(.55)' }} />
      {floors.map(z => <g stroke={c2} stroke-opacity=".55" stroke-width="2">
        <line x1={D[0] + 4} y1={D[1] - z} x2={C[0] - 4} y2={C[1] - z} />
        <line x1={C[0] + 4} y1={C[1] - z} x2={B[0] - 4} y2={B[1] - z} />
      </g>)}
      <polygon points={pts(top)} fill={k === 'arena' ? c2 : '#e8e6f0'} stroke={on ? '#7c4dff' : '#00000055'} stroke-width={on ? 3 : 1} />
      {k === 'arena' && <ellipse cx={(top[0][0] + top[2][0]) / 2} cy={(top[0][1] + top[2][1]) / 2} rx={w * TW * 0.3} ry={d * TH * 0.3} fill={c1} opacity=".8" />}
      {lv >= 4 && <g><line x1={top[0][0]} y1={top[0][1]} x2={top[0][0]} y2={top[0][1] - 18} stroke="#ccc" stroke-width="1.5" /><polygon points={`${top[0][0]},${top[0][1] - 18} ${top[0][0] + 12},${top[0][1] - 14} ${top[0][0]},${top[0][1] - 10}`} fill={c2} /></g>}
    </g>;
  };
  const lv = f[sel], cost = upgradeCost(t, sel), fi = FACILITIES[sel];
  return <div class="grid" style={{ gap: 14 }}>
    <div class="page-h"><h1>Campus</h1><div class="spacer" /><span class="small muted">Kontostand <b class="num">{fmtMoney(t.finances.cash, cur)}</b></span></div>
    <div class="campus-wrap">
      <div class="card campus-map">
        <svg viewBox="0 0 940 600" role="img" aria-label="Campus mit allen Einrichtungen">
          <polygon points={pts([P(-0.4, -0.4), P(8.9, -0.4), P(8.9, 8.9), P(-0.4, 8.9)])} fill="#1f3a2a" />
          {[2.6, 5.75].map(v => <><polygon points={pts([P(-0.4, v), P(8.9, v), P(8.9, v + 0.35), P(-0.4, v + 0.35)])} fill="#3a3f4b" /><polygon points={pts([P(v, -0.4), P(v + 0.35, -0.4), P(v + 0.35, 8.9), P(v, 8.9)])} fill="#3a3f4b" /></>)}
          {[[1, 7], [1.8, 7.8], [0.6, 8.2], [7.2, 7.1], [8, 8], [7.6, 6.6], ...(t.leagueId === 'NBA' ? [[7, 1], [7.8, 1.8]] : [])].map(([i, j]) => tree(i, j))}
          {order.map(building)}
          {order.map(label)}
        </svg>
      </div>
      <Card title={fi.name}>
        <div class="stars" style={{ fontSize: 20 }}>{'★'.repeat(lv)}<span class="dim">{'★'.repeat(MAX_LEVEL - lv)}</span></div>
        <div class="muted" style={{ margin: '8px 0' }}>{fi.effect}.</div>
        <div><b>Jetzt:</b> {effectText(sel, facBonus(t, sel))}</div>
        {lv < MAX_LEVEL && <div class="small muted" style={{ marginTop: 4 }}>Nach dem Ausbau: {effectText(sel, facBonus(t, sel) + 1)}</div>}
        <div class="row" style={{ marginTop: 14 }}>
          {lv < MAX_LEVEL ? <button class="btn primary" disabled={t.finances.cash < cost} onClick={() => { const e = upgradeFacility(s, sel); if (e) toast(e); else { toast(`${fi.name} ausgebaut`); commit(); } }}><Icon e="⬆️" /> Ausbauen · {fmtMoney(cost, cur)}</button> : <span class="pill good">Höchste Stufe</span>}
        </div>
        <div class="campus-list">{keys.map(k => <button class={`list-item ${k === sel ? 'on' : ''}`} onClick={() => setSel(k)}><Icon e={FACILITIES[k].icon} /> <span>{FACILITIES[k].name}</span><div class="spacer" /><span class="stars small">{'★'.repeat(f[k])}<span class="dim">{'★'.repeat(MAX_LEVEL - f[k])}</span></span></button>)}</div>
        <div class="small dim" style={{ marginTop: 8 }}>Ausbau kostet einmalig vom Kontostand. Ausbauten über das Ausgangsniveau erhöhen die Betriebskosten (aktuell +{fmtMoney(facilityUpkeep(t) * 12, cur)} pro Jahr).</div>
      </Card>
    </div>
  </div>;
}

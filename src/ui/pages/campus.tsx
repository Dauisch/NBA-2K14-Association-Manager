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
  arena: { i: 3.9, j: 3.9, w: 2.6, d: 2.6 },
  training: { i: 0.3, j: 3.9, w: 2.7, d: 2.6 },
  medical: { i: 0.7, j: 0.7, w: 2, d: 1.9 },
  scouting: { i: 4.3, j: 0.7, w: 1.9, d: 1.9 },
  youth: { i: 7.9, j: 0.7, w: 1.9, d: 1.9 },
  fanzone: { i: 7.5, j: 3.9, w: 2.7, d: 2.6 },
  housing: { i: 0.8, j: 7.8, w: 2.1, d: 1.7 },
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
  const TW = 84, TH = 42, OX = 470, OY = 130;
  const P = (i: number, j: number, z = 0) => [OX + (i - j) * TW / 2, OY + (i + j) * TH / 2 - z] as const;
  const pts = (a: (readonly [number, number])[]) => a.map(p => p.join(',')).join(' ');
  const order = [...keys].sort((a, b) => (PLOTS[a].i + PLOTS[a].j) - (PLOTS[b].i + PLOTS[b].j));
  // Höhe des höchsten Punkts je Gebäude (für die Beschriftung)
  const bh = (k: FacilityKey, lv: number) => ({ arena: 46 + lv * 8, training: 30 + lv * 4, medical: 30 + lv * 12, scouting: 40 + lv * 10, fanzone: 40 + lv * 4, housing: 66 + lv * 18, youth: 24 + lv * 10 })[k];
  const label = (k: FacilityKey) => { const { i, j, w, d } = PLOTS[k]; const [x, y] = P(i + w / 2, j + d / 2, bh(k, f[k])); return <g style={{ pointerEvents: 'none' }}>
    <text x={x} y={y - 30} text-anchor="middle" class="campus-l">{FACILITIES[k].name}</text>
    <text x={x} y={y - 12} text-anchor="middle" class="campus-s">{'★'.repeat(f[k])}{'☆'.repeat(MAX_LEVEL - f[k])}</text></g>; };
  const tree = (i: number, j: number) => { const [x, y] = P(i, j); return <g><rect x={x - 2} y={y - 14} width="4" height="14" fill="#5a3b22" /><circle cx={x} cy={y - 22} r="11" fill="#2f6b3f" /><circle cx={x - 4} cy={y - 26} r="6" fill="#3f8a52" /></g>; };
  /** Quader in Isometrie: Grundfläche (i, j, w, d) ab Höhe z0, Höhe h */
  const box = (i: number, j: number, w: number, d: number, h: number, top: string, left: string, right: string, z0 = 0) => {
    const A = P(i, j, z0), B = P(i + w, j, z0), C = P(i + w, j + d, z0), D = P(i, j + d, z0);
    const u = (p: readonly [number, number]) => [p[0], p[1] - h] as const;
    return <g><polygon points={pts([D, C, u(C), u(D)])} fill={left} /><polygon points={pts([B, C, u(C), u(B)])} fill={right} /><polygon points={pts([u(A), u(B), u(C), u(D)])} fill={top} /></g>;
  };
  /** Fensterreihen auf beiden sichtbaren Seiten */
  const windows = (i: number, j: number, w: number, d: number, floors: number, fh: number, z0: number, col: string) => {
    const out = [];
    for (let f2 = 0; f2 < floors; f2++) { const z = z0 + 8 + f2 * fh;
      for (let n = 0.2; n < w - 0.15; n += 0.35) { const a = P(i + n, j + d, z), b = P(i + n + 0.18, j + d, z); out.push(<polygon points={pts([a, b, [b[0], b[1] - fh * 0.5], [a[0], a[1] - fh * 0.5]])} fill={col} />); }
      for (let n = 0.2; n < d - 0.15; n += 0.35) { const a = P(i + w, j + n, z), b = P(i + w, j + n + 0.18, z); out.push(<polygon points={pts([a, b, [b[0], b[1] - fh * 0.5], [a[0], a[1] - fh * 0.5]])} fill={col} />); }
    }
    return <g>{out}</g>;
  };
  const art = (k: FacilityKey, lv: number) => {
    const { i, j, w, d } = PLOTS[k]; const cx = i + w / 2, cy = j + d / 2;
    if (k === 'arena') {
      // runde Halle: Zylinder aus Ellipsen, Dach in Teamfarbe, Lichtband, Eingang
      const [x, y] = P(cx, cy); const rx = (w + d) / 2 * TW * 0.42, ry = rx / 2, h = 34 + lv * 8;
      return <g>
        <ellipse cx={x} cy={y} rx={rx + 10} ry={ry + 5} fill="#2b303b" />
        <path d={`M ${x - rx} ${y} L ${x - rx} ${y - h} A ${rx} ${ry} 0 0 0 ${x + rx} ${y - h} L ${x + rx} ${y} A ${rx} ${ry} 0 0 1 ${x - rx} ${y} Z`} fill={c1} style={{ filter: 'brightness(.6)' }} />
        <path d={`M ${x - rx} ${y - h * 0.55} A ${rx} ${ry} 0 0 0 ${x + rx} ${y - h * 0.55} L ${x + rx} ${y - h * 0.7} A ${rx} ${ry} 0 0 1 ${x - rx} ${y - h * 0.7} Z`} fill="#bfe3ff" opacity=".85" />
        <ellipse cx={x} cy={y - h} rx={rx} ry={ry} fill="#d9dce4" />
        <ellipse cx={x} cy={y - h - 6} rx={rx * 0.72} ry={ry * 0.72} fill={c1} />
        <ellipse cx={x} cy={y - h - 9} rx={rx * 0.34} ry={ry * 0.34} fill={c2} opacity=".9" />
        <rect x={x - 16} y={y + ry - 30} width="32" height="22" rx="3" fill="#11151d" stroke={c2} stroke-width="2" />
      </g>;
    }
    if (k === 'medical') {
      // Klinik: weißes Gebäude mit rotem Kreuz und Hubschrauber-Landeplatz
      const h = 26 + lv * 12;
      const [tx, ty] = P(cx, cy, h);
      const [wx, wy] = P(i + w * 0.5, j + d, h * 0.62);
      return <g>{box(i, j, w, d, h, '#f2f4f8', '#d6dae3', '#b7bcc8')}{windows(i, j, w, d, Math.max(1, lv), 12, 0, '#6fa8dc')}
        <ellipse cx={tx} cy={ty} rx="22" ry="11" fill="#c9ced8" stroke="#e33" stroke-width="2" /><text x={tx} y={ty + 4} text-anchor="middle" font-size="12" font-weight="800" fill="#e33">H</text>
        <rect x={wx - 9} y={wy - 3} width="18" height="6" fill="#e33" /><rect x={wx - 3} y={wy - 9} width="6" height="18" fill="#e33" />
      </g>;
    }
    if (k === 'housing') {
      // Hotel: schlanker Turm, viele Etagen, Schild oben, Vordach
      const fl = 2 + lv * 2, h = 16 + fl * 9;
      const [sx, sy] = P(cx, cy, h);
      return <g>{box(i - 0.1, j + d - 0.5, w + 0.2, 0.5, 10, '#b98b3a', '#8e6a2b', '#6e521f')}{box(i + 0.15, j + 0.1, w - 0.3, d - 0.7, h, '#e7e1d6', c1, c1)}
        <g style={{ filter: 'brightness(.85)' }}>{windows(i + 0.15, j + 0.1, w - 0.3, d - 0.7, fl, 9, 4, '#ffe08a')}</g>
        <rect x={sx - 28} y={sy - 26} width="56" height="16" rx="3" fill="#11151d" stroke="#ffd25a" /><text x={sx} y={sy - 14} text-anchor="middle" font-size="11" font-weight="800" fill="#ffd25a" letter-spacing="2">HOTEL</text>
      </g>;
    }
    if (k === 'training') {
      // Trainingsgelände: Außenplätze mit Linien und Körben, dahinter Trainingshalle
      const courts = Math.min(3, 1 + Math.floor(lv / 2));
      const out = [];
      out.push(box(i, j, w, d * 0.42, 18 + lv * 4, '#cfd5df', c1, c1));
      for (let n = 0; n < courts; n++) {
        const ci = i + n * (w / courts), cw = w / courts - 0.08, cj = j + d * 0.5, cd = d * 0.5;
        out.push(<polygon points={pts([P(ci, cj), P(ci + cw, cj), P(ci + cw, cj + cd), P(ci, cj + cd)])} fill="#c46a2c" stroke="#fff" stroke-width="1.5" />);
        out.push(<line x1={P(ci, cj + cd / 2)[0]} y1={P(ci, cj + cd / 2)[1]} x2={P(ci + cw, cj + cd / 2)[0]} y2={P(ci + cw, cj + cd / 2)[1]} stroke="#fff" stroke-width="1.2" />);
        for (const e of [0.06, 0.94]) { const [hx, hy] = P(ci + cw / 2, cj + cd * e); out.push(<g><line x1={hx} y1={hy} x2={hx} y2={hy - 16} stroke="#ddd" stroke-width="2" /><rect x={hx - 6} y={hy - 22} width="12" height="7" fill="#fff" /><circle cx={hx} cy={hy - 13} r="2.5" fill="none" stroke="#ff7a1a" stroke-width="1.5" /></g>); }
      }
      return <g>{out}</g>;
    }
    if (k === 'fanzone') {
      // Fanzone: Platz mit Großbildleinwand, Zelten, Imbiss und Lichterkette
      const [x0, y0] = P(i, j), out = [];
      out.push(<polygon points={pts([P(i, j), P(i + w, j), P(i + w, j + d), P(i, j + d)])} fill="#3b4150" />);
      const [bx, by] = P(i + 0.35, j + 0.35); const sw = 64 + lv * 6;
      out.push(<g><line x1={bx - sw / 2 + 4} y1={by} x2={bx - sw / 2 + 4} y2={by - 30} stroke="#888" stroke-width="3" /><line x1={bx + sw / 2 - 4} y1={by} x2={bx + sw / 2 - 4} y2={by - 30} stroke="#888" stroke-width="3" />
        <rect x={bx - sw / 2} y={by - 72} width={sw} height="42" fill="#0c0f15" stroke="#555" /><rect x={bx - sw / 2 + 3} y={by - 69} width={sw - 6} height="36" fill={c1} opacity=".9" /><circle cx={bx} cy={by - 51} r="8" fill="#ff7a1a" /><text x={bx} y={by - 36} text-anchor="middle" font-size="8" font-weight="800" fill="#fff">LIVE</text></g>);
      const tents = Math.min(4, 1 + Math.ceil(lv / 2)); const sw2 = 0;
      for (let n = 0; n < tents; n++) { const [tx, ty] = P(i + w * (0.45 + (n % 2) * 0.3), j + d * (0.2 + Math.floor(n / 2) * 0.55)); out.push(<g><polygon points={`${tx - 22},${ty} ${tx + 22},${ty} ${tx + 16},${ty - 14} ${tx},${ty - 30} ${tx - 16},${ty - 14}`} fill={n % 2 ? c2 : c1} stroke="#fff" stroke-width="1.2" /><rect x={tx - 8} y={ty - 12} width="16" height="12" fill="#11151d" opacity=".55" /></g>); }
      for (let n = 0; n < 10 + lv * 6; n++) { let hh = (n * 2654435761) >>> 0; const fi = i + 0.3 + (hh % 1000) / 1000 * (w - 0.6); hh = (hh * 2246822519) >>> 0; const fj = j + 0.3 + (hh % 1000) / 1000 * (d - 0.6); const [px, py] = P(fi, fj); out.push(<g><rect x={px - 1.5} y={py - 7} width="3" height="6" fill={n % 3 ? c1 : '#e8e8e8'} /><circle cx={px} cy={py - 9} r="2" fill="#f1c9a5" /></g>); }
      const [fx, fy] = P(i + w * 0.8, j + d * 0.5); out.push(<g><rect x={fx - 14} y={fy - 14} width="28" height="14" fill="#e9c46a" /><rect x={fx - 16} y={fy - 20} width="32" height="6" fill="#e76f51" /></g>);
      const [l1x, l1y] = P(i, j, 30), [l2x, l2y] = P(i + w, j + d, 30);
      out.push(<path d={`M ${l1x} ${l1y} Q ${(l1x + l2x) / 2} ${(l1y + l2y) / 2 + 18} ${l2x} ${l2y}`} fill="none" stroke="#ffd25a" stroke-width="1.2" stroke-dasharray="2 5" />);
      out.push(<line x1={x0} y1={y0} x2={x0} y2={y0 - 30} stroke="#aaa" stroke-width="2" />);
      return <g>{out}</g>;
    }
    if (k === 'scouting') {
      // Rekrutierungszentrum: Bürogebäude mit Glasfront und Satellitenschüssel
      const h = 30 + lv * 10; const [tx, ty] = P(cx, cy, h);
      return <g>{box(i, j, w, d, h, '#cfd8e6', '#4b6584', '#3a5068')}{windows(i, j, w, d, Math.max(1, Math.floor(h / 14)), 13, 0, '#9fd3ff')}
        <line x1={tx} y1={ty} x2={tx} y2={ty - 14} stroke="#ccc" stroke-width="2" /><ellipse cx={tx + 4} cy={ty - 18} rx="11" ry="6" fill="#e8ecf2" stroke="#999" transform={`rotate(-25 ${tx + 4} ${ty - 18})`} />
      </g>;
    }
    // Jugendakademie
    const h = 20 + lv * 10;
    return <g>{box(i, j, w, d, h, '#e6e2f0', c1, c1)}{windows(i, j, w, d, Math.max(1, lv - 1), 12, 0, '#ffe08a')}</g>;
  };
  const building = (k: FacilityKey) => {
    const { i, j, w, d } = PLOTS[k]; const on = sel === k;
    return <g class="campus-b" onClick={() => setSel(k)} style={{ cursor: 'pointer' }}>
      <polygon points={pts([P(i - 0.2, j - 0.2), P(i + w + 0.2, j - 0.2), P(i + w + 0.2, j + d + 0.2), P(i - 0.2, j + d + 0.2)])} fill={on ? '#7c4dff44' : '#00000026'} stroke={on ? '#7c4dff' : 'none'} stroke-width="2" />
      {art(k, f[k])}
    </g>;
  };
  const lv = f[sel], cost = upgradeCost(t, sel), fi = FACILITIES[sel];
  return <div class="grid" style={{ gap: 14 }}>
    <div class="page-h"><h1>Campus</h1><div class="spacer" /><span class="small muted">Kontostand <b class="num">{fmtMoney(t.finances.cash, cur)}</b></span></div>
    <div class="campus-wrap">
      <div class="card campus-map">
        <svg viewBox="0 40 940 530" role="img" aria-label="Campus mit allen Einrichtungen">
          <polygon points={pts([P(-0.3, -0.3), P(10.5, -0.3), P(10.5, 10.5), P(-0.3, 10.5)])} fill="#1f3a2a" />
          {[3.25, 6.85].map(v => <><polygon points={pts([P(-0.3, v), P(10.5, v), P(10.5, v + 0.4), P(-0.3, v + 0.4)])} fill="#3a3f4b" /><polygon points={pts([P(v, -0.3), P(v + 0.4, -0.3), P(v + 0.4, 10.5), P(v, 10.5)])} fill="#3a3f4b" /></>)}
          {[[4.4, 8], [5.4, 9.2], [6.2, 8.1], [4.8, 10], [8.2, 8.1], [9.4, 9.2], [8.6, 9.8], [9.8, 7.8], ...(t.leagueId === 'NBA' ? [[8.3, 1.2], [9.3, 2.2], [8.8, 0.5]] : [])].map(([i, j]) => tree(i, j))}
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

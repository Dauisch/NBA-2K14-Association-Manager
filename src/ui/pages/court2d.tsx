// Optionale 2D-Ansicht von oben: Kreise in Teamfarben, Ball mit Wurfbogen (Highlights aus der Simulation).
import { useEffect, useRef, useState } from 'preact/hooks';
import { useGame } from '../store';
import { Seg, contrast } from '../components';
import { COURT_FIBA, COURT_NBA, courtPainter, kits } from '../court-draw';
import type { Game } from '../../world/state';
import { Icon } from '../icons';

const FORM: [number, number][] = [[-7.5, 0], [-3, 5.6], [-3, -5.6], [-1.2, 6.8], [-1.2, -6.8]]; // relativ zur Halbfeldmitte, x zum Korb hin

export function Court2D({ g }: { g: Game }) {
  const s = useGame();
  const st = s.stored[g.id];
  const ref = useRef<HTMLCanvasElement>(null);
  const [speed, setSpeed] = useState(2);
  const [idx, setIdx] = useState(0);
  const [playing, setPlaying] = useState(true);
  const h = s.teams[g.home], a = s.teams[g.away];
  const shots = st.shots;
  useEffect(() => {
    const cv = ref.current!; const ctx = cv.getContext('2d')!;
    let raf = 0; let t0 = performance.now(); let cur = idx;
    const CS = s.leagues[g.league]?.ruleset === 'NBA' ? COURT_NBA : COURT_FIBA;
    const W = cv.width, H = cv.height;
    const { sc, HL, HW, P, court, hoop } = courtPainter(ctx, W, H, CS, h);
    const [homeC, awayC] = kits(h, a);
    const jerseys = (side: 0 | 1, pid: string) => {
      const box = st.box[side];
      const starters = box.slice(0, 5).map(b => b.id);
      const list = starters.includes(pid) ? starters : [pid, ...starters.slice(0, 4)];
      return list.map(id => s.players[id]?.jersey ?? 0);
    };
    function dot(x: number, y: number, fill: string, ring: string, label: string, r = 0.55) {
      const [px, py] = P(x, y);
      ctx.beginPath(); ctx.arc(px, py, r * sc, 0, 7); ctx.fillStyle = fill; ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = ring; ctx.stroke();
      ctx.fillStyle = contrast(fill); ctx.font = `bold ${Math.round(sc * 0.55)}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(label, px, py + 1);
    }
    function frame(now: number) {
      const sh = shots[cur];
      if (!sh) { setPlaying(false); return; }
      const dur = 2600 / speed;
      const k = Math.min(1, (now - t0) / dur);
      court();
      const dir = sh.side === 0 ? 1 : -1; // Heim greift nach rechts an
      const hoopX = dir * (HL - CS.rim);
      // Schusskoordinaten: (x seitlich, y Abstand von Grundlinie) -> Feld
      const shotX = dir * (HL - CS.rim + 1.6 - sh.y), shotY = Math.max(-HW + 0.3, Math.min(HW - 0.3, sh.x));
      const offC = sh.side === 0 ? homeC : awayC, defC = sh.side === 0 ? awayC : homeC;
      const js = jerseys(sh.side, sh.pid), jd = jerseys((1 - sh.side) as 0 | 1, '');
      const pos = FORM.map(([fx, fy], i) => [hoopX + dir * fx + Math.sin(cur * 7 + i) * 0.8, fy + Math.cos(cur * 3 + i) * 0.7]);
      const move = Math.min(1, k * 1.6);
      pos[0] = [pos[0][0] + (shotX - pos[0][0]) * move, pos[0][1] + (shotY - pos[0][1]) * move];
      // Verteidiger zwischen Gegenspieler und Korb
      pos.forEach(([x, y], i) => { const dx = hoopX - x, dy = -y, d = Math.hypot(dx, dy) || 1; dot(x + dx / d * 1.1, y + dy / d * 1.1, defC[0], defC[1], String(jd[i] ?? ''), 0.5); });
      pos.forEach(([x, y], i) => dot(x, y, offC[0], i === 0 ? '#fff' : offC[1], String(js[i] ?? ''), 0.55));
      // Ball
      let bx: number, by: number, bz = 0;
      if (k < 0.62) { bx = pos[0][0]; by = pos[0][1]; }
      else { const u = (k - 0.62) / 0.38; bx = shotX + (hoopX - shotX) * u; by = shotY + (0 - shotY) * u; bz = Math.sin(Math.PI * u) * 1.6; }
      const [px, py] = P(bx, by);
      ctx.beginPath(); ctx.arc(px + 4, py + 6, 0.26 * sc, 0, 7); ctx.fillStyle = '#0005'; ctx.fill();
      ctx.beginPath(); ctx.arc(px, py - bz * sc * 0.4, (0.26 + bz * 0.08) * sc, 0, 7); ctx.fillStyle = '#ff7a1a'; ctx.fill(); ctx.strokeStyle = '#3a1a05'; ctx.lineWidth = 1.5; ctx.stroke();
      // Text
      const pl = s.players[sh.pid];
      ctx.fillStyle = '#000a'; ctx.fillRect(0, H - 34, W, 34);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 15px system-ui'; ctx.textAlign = 'left';
      ctx.fillText(`Q${sh.q} ${Math.floor(sh.t / 60)}:${String(sh.t % 60).padStart(2, '0')} · ${pl ? pl.lastName : ''} ${sh.zone === 'c3' || sh.zone === 'ab3' ? 'Dreier' : 'Wurf'}${k > 0.95 ? (sh.made ? ' – TREFFER!' : ' – daneben') : '…'}`, 10, H - 12);
      if (k > 0.95 && sh.made) hoop(dir, 1 - (k - 0.95) * 10, 0);
      if (k >= 1) { cur++; t0 = now + 250 / speed; setIdx(cur); }
      raf = requestAnimationFrame(frame);
    }
    if (playing) raf = requestAnimationFrame(frame); else { court(); }
    return () => cancelAnimationFrame(raf);
  }, [playing, speed, g.id]);
  return <div class="card">
    <div class="row wrap" style={{ marginBottom: 10 }}>
      <button class="btn" onClick={() => setPlaying(!playing)}>{playing ? 'Pause' : 'Abspielen'}</button>
      <button class="btn" onClick={() => { setIdx(0); setPlaying(false); setTimeout(() => setPlaying(true), 10); }}><Icon e="⏮" /> Von vorn</button>
      <Seg value={speed} onChange={setSpeed} options={[[1, '1x'], [2, '2x'], [4, '4x'], [8, '8x']]} />
      <span class="small muted">Wurf {Math.min(idx + 1, shots.length)} / {shots.length}</span>
    </div>
    <canvas ref={ref} width={1146} height={610} style={{ width: '100%', borderRadius: 10 }} />
    <div class="small dim" style={{ marginTop: 6 }}>Vereinfachte Darstellung aller Würfe aus der Simulation. Das Spielergebnis steht schon fest; die Ansicht ist optional.</div>
  </div>;
}

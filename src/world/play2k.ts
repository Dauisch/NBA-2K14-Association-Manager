// Ein eigenes Spiel in NBA 2K14 spielen und den Box Score zurückholen (ohne KI).
// Kurze Viertel werden hochgerechnet: alle Zählwerte und Minuten × 12 / Viertellänge, Quoten bleiben.
import type { Player } from '../engine/types';
import type { BoxLine, GameResult } from '../engine/sim';

/** Eingabe je Spieler, so wie sie in 2K steht (vor dem Hochrechnen) */
export interface Line2k { id: string; min: number; pts: number; fgm: number; fga: number; tpm: number; tpa: number; ftm: number; fta: number; oreb: number; reb: number; ast: number; stl: number; blk: number; tov: number; pf: number; pm: number }
export const FIELDS: (keyof Omit<Line2k, 'id'>)[] = ['min', 'pts', 'fgm', 'fga', 'tpm', 'tpa', 'ftm', 'fta', 'oreb', 'reb', 'ast', 'stl', 'blk', 'tov', 'pf', 'pm'];
export const FIELD_LABEL: Record<keyof Omit<Line2k, 'id'>, string> = { min: 'Min', pts: 'Pkt', fgm: 'FGM', fga: 'FGA', tpm: '3PM', tpa: '3PA', ftm: 'FTM', fta: 'FTA', oreb: 'OReb', reb: 'Reb', ast: 'Ast', stl: 'Stl', blk: 'Blk', tov: 'TO', pf: 'PF', pm: '+/-' };
export const emptyLine = (id: string): Line2k => ({ id, min: 0, pts: 0, fgm: 0, fga: 0, tpm: 0, tpa: 0, ftm: 0, fta: 0, oreb: 0, reb: 0, ast: 0, stl: 0, blk: 0, tov: 0, pf: 0, pm: 0 });

/** Faktor für kurze Viertel: 12 Minuten / gespielte Viertellänge (5 → 2,4; 4 → 3) */
export const scaleFor = (quarterMin: number, fullMin = 12) => fullMin / Math.max(1, quarterMin);

/** Plausibilität der Eingabe: Hinweise statt Fehler (die Werte stehen so im Spiel) */
export function checkLine(l: Line2k): string[] {
  const out: string[] = [];
  if (l.fgm > l.fga) out.push('mehr Treffer als Würfe');
  if (l.tpm > l.tpa) out.push('mehr Dreier getroffen als versucht');
  if (l.ftm > l.fta) out.push('mehr Freiwürfe getroffen als versucht');
  if (l.tpm > l.fgm) out.push('mehr Dreier als Feldtreffer');
  if (l.oreb > l.reb) out.push('mehr Offensiv-Rebounds als Rebounds');
  if (l.fga && l.pts !== 2 * l.fgm + l.tpm + l.ftm) out.push(`Punkte passen nicht zu den Würfen (${2 * l.fgm + l.tpm + l.ftm})`);
  return out;
}

/**
 * Ergebnis für die Saison bauen. lines[0] = Heim, lines[1] = Gast (2K-Werte), f = Hochrechnung.
 * Minuten je Team werden auf 5 × 48 normiert (2K-Minuten bei kurzen Vierteln sind Spielminuten der kurzen Partie).
 */
export function buildResult(lines: [Line2k[], Line2k[]], players: Record<string, Player>, f: number, gameMin = 48, q2k?: [number[], number[]], injuries: GameResult['injuries'] = []): GameResult {
  const box = lines.map(side => {
    const played = side.filter(l => l.min > 0 || l.pts > 0 || l.fga > 0 || l.reb > 0 || l.ast > 0);
    const totMin = played.reduce((a, l) => a + l.min, 0);
    const norm = totMin > 0 ? (5 * gameMin * 60) / totMin : 0;
    const starters = new Set([...played].sort((a, b) => b.min - a.min).slice(0, 5).map(l => l.id));
    return side.map((l): BoxLine => {
      const p = players[l.id];
      const r = (v: number) => Math.max(0, Math.round(v * f));
      const fgm = r(l.fgm), tpm = Math.min(fgm, r(l.tpm)), ftm = r(l.ftm);
      const fga = Math.max(fgm, r(l.fga)), tpa = Math.max(tpm, r(l.tpa)), fta = Math.max(ftm, r(l.fta));
      const reb = r(l.reb), orb = Math.min(reb, r(l.oreb));
      const pts = l.fga > 0 || l.fta > 0 ? 2 * fgm + tpm + ftm : r(l.pts);
      const sec = played.includes(l) ? Math.round(l.min * norm) || 60 : 0;
      return {
        id: l.id, name: p ? `${p.firstName} ${p.lastName}` : l.id, pos: p?.pos ?? 'SF', starter: starters.has(l.id), sec,
        gp: sec > 0 ? 1 : 0, gs: starters.has(l.id) ? 1 : 0, min: sec / 60, pts, fgm, fga, tpm, tpa, ftm, fta,
        orb, drb: reb - orb, ast: r(l.ast), stl: r(l.stl), blk: r(l.blk), tov: r(l.tov), pf: Math.min(6, r(l.pf)), pm: Math.round(l.pm * f),
      };
    });
  }) as [BoxLine[], BoxLine[]];
  const score = box.map(b => b.reduce((a, x) => a + x.pts, 0)) as [number, number];
  // Hochrechnen kann einen Gleichstand erzeugen: der Sieger aus 2K bekommt einen Punkt mehr (Freiwurf seines Topscorers)
  if (score[0] === score[1]) {
    const raw = lines.map(s => s.reduce((a, l) => a + l.pts, 0));
    const w = raw[0] >= raw[1] ? 0 : 1;
    const top = [...box[w]].sort((a, b) => b.pts - a.pts)[0];
    if (top) { top.pts++; top.ftm++; top.fta = Math.max(top.fta, top.ftm); score[w]++; }
  }
  // Viertel: aus 2K (BM-Sync) anteilig hochgerechnet, sonst gleichmäßig verteilt. Verlängerung nur, wenn beide Teams einen fünften Abschnitt haben.
  const nq = q2k && q2k[0].length > 4 && q2k[1].length > 4 ? 5 : 4;
  const quarters = score.map((sc, i) => {
    const raw = q2k?.[i]; const sum = raw ? raw.slice(0, nq).reduce((a, b) => a + b, 0) : 0;
    if (!raw || raw.length < 4 || sum <= 0) { const q = Math.floor(sc / 4); return [q, q, q, sc - 3 * q]; }
    const q = raw.slice(0, nq).map(v => Math.round((v / sum) * sc)); q[nq - 1] += sc - q.reduce((a, b) => a + b, 0);
    for (let k = nq - 1; k > 0 && q[k] < 0; k--) { q[k - 1] += q[k]; q[k] = 0; }
    return q;
  }) as [number[], number[]];
  const ot = quarters[0].length > 4 && quarters[1].length > 4 ? quarters[0].length - 4 : 0;
  const poss = box.map(b => Math.round(b.reduce((a, x) => a + x.fga - x.orb + x.tov + 0.44 * x.fta, 0))) as [number, number];
  return { score, quarters, ot, box, poss, pbp: [], shots: [], coach: [], injuries };
}

// ---------- Screenshot-Import (Texterkennung) ----------
/** Spaltenreihenfolge des 2K14-Box-Scores (deutsche Version, Luis' Screenshots 13.12.): SPIELER MIN PKT REB AST STLS BLK TO KE 3ER. KE/3ER stehen als „5-10“, „NG“ = nicht gespielt. */
export const DEFAULT_COLS = 'MIN PKT REB AST STLS BLK TO KE 3ER';
const COL_MAP: Record<string, (keyof Omit<Line2k, 'id'> | '')[]> = {
  MIN: ['min'], PTS: ['pts'], REB: ['reb'], AST: ['ast'], STL: ['stl'], BLK: ['blk'], TO: ['tov'], TOV: ['tov'], PF: ['pf'], OREB: ['oreb'], DREB: [''],
  FG: ['fgm', 'fga'], '3P': ['tpm', 'tpa'], FT: ['ftm', 'fta'], PKT: ['pts'], STLS: ['stl'], KE: ['fgm', 'fga'], '3ER': ['tpm', 'tpa'], FW: ['ftm', 'fta'], FGM: ['fgm'], FGA: ['fga'], '3PM': ['tpm'], '3PA': ['tpa'], FTM: ['ftm'], FTA: ['fta'], '+/-': ['pm'],
};
/** Nachname im Text: ganz enthalten oder abgeschnitten (Textende ab 5 Buchstaben = Anfang des Nachnamens) */
const nameHit = (text: string, last: string) => {
  if (last.length < 3) return false;
  if (text.includes(last)) return true;
  for (let k = Math.min(text.length, last.length - 1); k >= 5; k--) if (last.startsWith(text.slice(-k))) return true;
  return false;
};
const norm = (x: string) => x.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]/g, '');

/** Mehrere Screenshots: erkannte Werte in die bestehende Zeile einfügen (nur die gelesenen Spalten) */
export const mergeLine = (old: Line2k, add: Partial<Line2k>): Line2k => ({ ...old, ...add, id: old.id });

/**
 * Text aus der Texterkennung in Zeilen je Spieler übersetzen. Erkennt Spieler am Nachnamen
 * (ohne Akzente, auch abgeschnitten ab 4 Buchstaben), Zahlen in Spaltenreihenfolge, „5-10“ = zwei Zahlen.
 */
export function parseBoxText(text: string, roster: Player[], cols = DEFAULT_COLS): { lines: (Partial<Line2k> & { id: string })[]; unmatched: string[] } {
  const order = cols.toUpperCase().split(/[\s,;]+/).filter(Boolean).flatMap(c => COL_MAP[c] ?? ['']);
  const colKeys = cols.toUpperCase().split(/[\s,;]+/).filter(Boolean);
  const lines: (Partial<Line2k> & { id: string })[] = [], unmatched: string[] = [];
  const used = new Set<string>();
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim(); if (!line) continue;
    // Typische Lesefehler: „[¢]“, „©“, „o“ statt 0, „3]“ statt 3, „NG“ = nicht gespielt
    const fixed = line.split(/\s+/).map((t, i) => i === 0 ? t : /^\[?[¢©oOQD@]\]?$/.test(t) || t === 'NG' ? '0' : t.replace(/^(\d+(?:-\d+)?)[\]|)!]+$/, '$1')).join(' ');
    const lineF = fixed;
    const firstNum = lineF.search(/[-+]?\d/);
    const namePart = norm(firstNum < 0 ? lineF : lineF.slice(0, firstNum));
    if (namePart.length < 3) continue;
    const p = roster.find(x => !used.has(x.id) && nameHit(namePart, norm(x.lastName)));
    if (!p) { if (firstNum > 0) unmatched.push(line); continue; }
    used.add(p.id);
    const nums = (firstNum < 0 ? '' : lineF.slice(firstNum)).replace(/[Oo](?=\d)|(?<=\d)[Oo]/g, '0').match(/[-+]?\d+(?:[:.]\d+)?(?:[-/]\d+)?/g) ?? [];
    const vals: number[] = [];
    nums.forEach((n, i) => {
      const key = colKeys[i];
      const pair = n.match(/^(\d+)\s*[-/]\s*(\d+)$/);
      if (pair && key !== '+/-') vals.push(+pair[1], +pair[2]);
      else if (/[:.]/.test(n) && key === 'MIN') { const [m, sec] = n.split(/[:.]/).map(Number); vals.push(m + sec / 60); }
      else vals.push(+n);
    });
    const l: Partial<Line2k> & { id: string } = { id: p.id };
    order.forEach((k, i) => { if (k && vals[i] !== undefined && Number.isFinite(vals[i])) (l as any)[k] = vals[i]; });
    lines.push(l);
  }
  return { lines, unmatched };
}

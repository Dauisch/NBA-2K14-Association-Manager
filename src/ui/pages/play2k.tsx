// „In 2K14 spielen“: Roster exportieren, BM-Sync starten, Vorschau + Verletzungen prüfen und optional übernehmen.
import { useState, useEffect } from 'preact/hooks';
import { get, set } from 'idb-keyval';
import { useGame, commit, go } from '../store';
import { Card, Modal, TeamBadge, toast } from '../components';
import { Icon } from '../icons';
import { teamName, fmtDate, teamPlayers } from '../../world/state';
import { activeRoster, liveResults, advanceDay } from '../../world/season';
import { FIELDS, FIELD_LABEL, emptyLine, scaleFor, buildResult, parseBoxText, mergeLine, checkLine, DEFAULT_COLS, type Line2k } from '../../world/play2k';
import { Export2kDialog } from '../export2k';
import { syncStatus, syncBox, mapSyncBox, markSynced, syncedFps, launchBmSync, SEEN, type Sync2kStatus } from '../../world/sync2k';
import { dec } from '../../world/format';
import type { Player } from '../../engine/types';

const draftKey = (id: string) => `bm-2k-${id}`;
const sinceKey = (id: string) => `bm-2k-since-${id}`;

type SyncInjury = { pid: string; side: 0 | 1; name?: string; daysOut?: number; severity?: 1 | 2 | 3 };
const INJ_PRESETS: { sev: 1 | 2 | 3; label: string; days: number }[] = [
  { sev: 1, label: 'Leicht (~5 T.)', days: 5 },
  { sev: 2, label: 'Mittel (~18 T.)', days: 18 },
  { sev: 3, label: 'Schwer (~49 T.)', days: 49 },
];

/** Bild für die Texterkennung aufbereiten: 2× vergrößern, Graustufen, helle Schrift auf dunklem Grund umdrehen */
export async function prepImage(file: File): Promise<HTMLCanvasElement> {
  const img = await createImageBitmap(file);
  const c = document.createElement('canvas'); c.width = img.width * 2; c.height = img.height * 2;
  const x = c.getContext('2d')!; x.imageSmoothingEnabled = true; x.drawImage(img, 0, 0, c.width, c.height);
  const d = x.getImageData(0, 0, c.width, c.height); const p = d.data;
  let sum = 0; for (let i = 0; i < p.length; i += 4) sum += (p[i] + p[i + 1] + p[i + 2]) / 3;
  const dark = sum / (p.length / 4) < 128;
  for (let i = 0; i < p.length; i += 4) { let v = 0.3 * p[i] + 0.59 * p[i + 1] + 0.11 * p[i + 2]; if (dark) v = 255 - v; p[i] = p[i + 1] = p[i + 2] = v; }
  x.putImageData(d, 0, 0);
  return c;
}

export function Play2kPage({ id }: { id: string }) {
  const s = useGame();
  const g = s.games.find(x => x.id === id);
  const [qmin, setQmin] = useState(s.settings.q2k ?? 5);
  const [cols, setCols] = useState(s.settings.cols2k ?? DEFAULT_COLS);
  const [exp, setExp] = useState(false);
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState<string[]>([]);
  const rosters: [Player[], Player[]] = g ? [activeRoster(s, g.home, g), activeRoster(s, g.away, g)] : [[], []];
  const [lines, setLines] = useState<[Line2k[], Line2k[]]>(() => {
    try { const d = JSON.parse(localStorage.getItem(draftKey(id)) ?? 'null'); if (d) return d; } catch { /* leer */ }
    return [rosters[0].map(p => emptyLine(p.id)), rosters[1].map(p => emptyLine(p.id))];
  });
  useEffect(() => { localStorage.setItem(draftKey(id), JSON.stringify(lines)); }, [lines]);
  useEffect(() => { if (!localStorage.getItem(sinceKey(id))) localStorage.setItem(sinceKey(id), String(Date.now())); }, [id]);

  const [st, setSt] = useState<Sync2kStatus | null | undefined>(undefined);
  const [q2k, setQ2k] = useState<[number[], number[]] | undefined>(undefined);
  const [syncFp, setSyncFp] = useState<string | undefined>();
  const [injuries, setInjuries] = useState<SyncInjury[]>([]);
  const [injPid, setInjPid] = useState('');
  const [injSev, setInjSev] = useState<1 | 2 | 3>(1);

  async function refreshSync() {
    const r = await syncStatus();
    setSt(r);
    if (r) localStorage.setItem(SEEN, '1');
  }
  useEffect(() => {
    let live = true;
    const tick = async () => { const r = await syncStatus(); if (!live) return; setSt(r); if (r) localStorage.setItem(SEEN, '1'); };
    tick(); const t = setInterval(tick, 3000);
    return () => { live = false; clearInterval(t); };
  }, []);
  // Vom Banner kommend: nur Vorschau laden (niemals automatisch übernehmen)
  useEffect(() => {
    if (g && !g.played && st?.game && sessionStorage.getItem('bm-sync-auto') === st.fp) {
      sessionStorage.removeItem('bm-sync-auto');
      doSync();
    }
  }, [st?.fp]);

  if (!g) return <div class="empty">Spiel nicht gefunden.</div>;
  if (g.played) return <div class="card">Spiel bereits eingetragen. <a href={`#/game/${g.id}`}>Zum Spielbericht</a></div>;

  const h = s.teams[g.home], a = s.teams[g.away];
  const f = scaleFor(qmin);
  const setQ = (v: number) => { const q = Math.max(1, Math.min(12, Math.round(v) || 1)); setQmin(q); s.settings.q2k = q; commit(); };
  const setVal = (side: 0 | 1, i: number, k: keyof Line2k, v: number) => setLines(L => { const n: [Line2k[], Line2k[]] = [[...L[0]], [...L[1]]]; n[side][i] = { ...n[side][i], [k]: v }; return n; });
  const raw = lines.map(side => side.reduce((x, l) => x + l.pts, 0));

  // Playoff / Finals Serien-Info für den Header
  const series = g.playoff ? s.leagues[g.league]?.playoffs?.series.find(x => x.id === g.playoff!.seriesId) : undefined;
  const gameNo = series ? series.games.indexOf(g.id) + 1 : 0;
  const isFinals = !!(g.playoff && /final/i.test(g.playoff.label) && !/conf|ost|west/i.test(g.playoff.label));

  async function ocr(e: Event) { await ocrFiles([...((e.target as HTMLInputElement).files ?? [])]); }
  async function fromFolder(again = false) {
    try {
      let dir = again ? undefined : await get<FileSystemDirectoryHandle>('bm-shot-dir');
      if (dir && (await (dir as any).queryPermission?.({ mode: 'read' })) !== 'granted' && (await (dir as any).requestPermission?.({ mode: 'read' })) !== 'granted') dir = undefined;
      if (!dir) { dir = await (window as any).showDirectoryPicker({ id: 'bm-shots', mode: 'read' }); await set('bm-shot-dir', dir); }
      const since = Math.min(Number(localStorage.getItem(sinceKey(id)) || Date.now()), Date.now() - 3 * 3600e3);
      const files: File[] = [];
      for await (const [name, fh] of (dir as any).entries()) {
        if (fh.kind !== 'file' || !/\.(png|jpe?g|bmp|webp)$/i.test(name)) continue;
        const file: File = await fh.getFile(); if (file.lastModified >= since) files.push(file);
      }
      files.sort((x, y) => x.lastModified - y.lastModified);
      if (!files.length) { toast('Keine neuen Screenshots gefunden'); return; }
      await ocrFiles(files);
    } catch (err) { if ((err as Error).name !== 'AbortError') toast('Ordner nicht lesbar: ' + (err as Error).message); }
  }
  async function ocrFiles(files: File[]) {
    if (!files.length) return;
    setBusy('Texterkennung …'); setNote([]);
    try {
      const { createWorker } = await import('tesseract.js');
      const worker = await createWorker('eng');
      const next: [Line2k[], Line2k[]] = [[...lines[0]], [...lines[1]]];
      const msgs: string[] = [];
      for (const file of files) {
        setBusy(`Lese ${file.name} …`);
        const { data } = await worker.recognize(file);
        const r = [parseBoxText(data.text, rosters[0], cols), parseBoxText(data.text, rosters[1], cols)];
        const side: 0 | 1 = r[1].lines.length > r[0].lines.length ? 1 : 0;
        const got = r[side];
        if (!got.lines.length) { msgs.push(`${file.name}: kein Box Score`); continue; }
        for (const l of got.lines) { const i = next[side].findIndex(x => x.id === l.id); if (i >= 0) next[side][i] = mergeLine(next[side][i], l); }
        msgs.push(`${file.name}: ${got.lines.length} Spieler (${side ? a.abbr : h.abbr})`);
      }
      await worker.terminate();
      setLines(next); setNote(msgs);
      toast('Screenshot geladen – Werte prüfen');
    } catch (err) { toast('Texterkennung fehlgeschlagen: ' + (err as Error).message); }
    finally { setBusy(''); }
  }

  /** Box Score aus BM-Sync als Vorschau laden (niemals automatisch übernehmen) */
  async function doSync() {
    setBusy('Lade Box Score …');
    try {
      const box = await syncBox();
      if (!box) { toast('Noch kein 2K-Spiel erkannt'); return; }
      const m = mapSyncBox(box, rosters, [[...teamPlayers(s, g!.home), ...teamPlayers(s, g!.away)], Object.values(s.players)]);
      setLines(m.lines); setQ2k(m.quarters); setSyncFp(box.fp);
      setInjuries(prev => {
        const merged = [...m.injuries];
        for (const x of prev) if (!merged.some(y => y.pid === x.pid)) merged.push(x);
        return merged;
      });
      const sc = m.flipped ? [box.score[1], box.score[0]] : box.score;
      const msgs = [`Vorschau geladen: ${a.abbr} ${sc[1]} : ${sc[0]} ${h.abbr}`];
      if (m.injuries.length) msgs.push(`Verletzungen aus 2K erkannt: ${m.injuries.length}`);
      if (m.byOrder) msgs.push('Namen nach Kaderreihenfolge zugeordnet – bitte prüfen.');
      if (m.added.length) msgs.push(`Zusätzlich übernommen: ${m.added.join(', ')}`);
      if (m.unmatched.length) msgs.push(`Nicht zugeordnet: ${m.unmatched.join(', ')}`);
      setNote(msgs);
      toast('Vorschau geladen – du kannst jetzt übernehmen oder ignorieren');
    } finally { setBusy(''); }
  }

  function addManualInjury() {
    if (!injPid || injuries.some(x => x.pid === injPid)) return;
    const side: 0 | 1 = lines[1].some(l => l.id === injPid) ? 1 : 0;
    const preset = INJ_PRESETS.find(x => x.sev === injSev) ?? INJ_PRESETS[0];
    setInjuries(prev => [...prev, { pid: injPid, side, severity: preset.sev, daysOut: preset.days }]);
    setInjPid('');
  }

  function startSyncApp() {
    launchBmSync();
    toast('Starte BM-Sync …');
    setTimeout(refreshSync, 1800);
    setTimeout(refreshSync, 4000);
  }

  function finish(L: [Line2k[], Line2k[]] = lines, Q = q2k, fp = syncFp ?? st?.fp) {
    const rw = L.map(side => side.reduce((x, l) => x + l.pts, 0));
    if (rw[0] === rw[1]) { toast('Gleichstand – Punkte prüfen'); return; }
    if (!L.some(side => side.some(l => l.min > 0))) { toast('Bitte Minuten eintragen'); return; }
    const res = buildResult(L, s.players, f, 48, Q, injuries);
    const injTxt = injuries.length ? `, ${injuries.length} Verletzung${injuries.length > 1 ? 'en' : ''}` : '';
    if (!confirm(`Ergebnis übernehmen? ${a.abbr} ${res.score[1]} : ${res.score[0]} ${h.abbr} (2K: ${rw[1]}:${rw[0]}, ×${dec(f, 2)}${injTxt})`)) return;
    if (fp) markSynced(fp);
    liveResults.set(g!.id, res);
    for (let i = 0; i < 400 && !g!.played; i++) advanceDay(s);
    liveResults.delete(g!.id);
    commit(true);
    localStorage.removeItem(draftKey(g!.id));
    go(`/game/${g!.id}`);
  }

  function discardSync() {
    const fp = syncFp ?? (st?.game ? st.fp : undefined);
    if (fp) markSynced(fp);
    setSyncFp(undefined); setQ2k(undefined); setInjuries([]); setNote([]);
    setLines([rosters[0].map(p => emptyLine(p.id)), rosters[1].map(p => emptyLine(p.id))]);
    localStorage.removeItem(draftKey(id));
    toast('Spiel ignoriert – Karriere unverändert');
  }

  const allCandidates = [...lines[1], ...lines[0]]
    .map(l => s.players[l.id])
    .filter((p): p is Player => !!p && !injuries.some(x => x.pid === p.id));

  return <div class="grid" style={{ gap: 14 }}>
    <div class="page-h">
      <h1>In 2K14 spielen</h1>
      {g.playoff && <span class={`pill ${isFinals ? 'warn' : ''}`}><Icon e="🏆" /> {g.playoff.label}{gameNo > 0 ? ` · Spiel ${gameNo}` : ''}{series ? ` · Serie ${series.winsA}–${series.winsB}` : ''}</span>}
    </div>

    <Card>
      <div class="row wrap" style={{ gap: 12 }}>
        <span class="pos" title="Gast">G</span><TeamBadge t={a} size={36} /><b>{teamName(a)}</b>
        <span class="muted">@</span>
        <b>{teamName(h)}</b><TeamBadge t={h} size={36} /><span class="pos" title="Heim">H</span>
        <div class="spacer" />
        <span class="small muted">{fmtDate(s, g.day)}{g.day > s.day ? ` (+${g.day - s.day} T.)` : ' · heute'}</span>
      </div>
      <div class="row wrap" style={{ gap: 10, marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--line2)' }}>
        <button class="btn sm" onClick={() => setExp(true)}><Icon n="download" /> Roster exportieren</button>
        <div class="row small muted" style={{ gap: 10, flex: '1 1 240px', maxWidth: 340 }}>
          <span style={{ whiteSpace: 'nowrap' }}>Viertel</span>
          <input type="range" min={1} max={12} step={1} value={qmin} onInput={e => setQ(+(e.target as HTMLInputElement).value)} aria-label="Viertellänge in Minuten" style={{ flex: 1 }} />
          <b class="num" style={{ color: 'var(--text)', whiteSpace: 'nowrap', minWidth: 94, textAlign: 'right' }}>{qmin} Min <span class="muted" style={{ fontWeight: 500 }}>(×{dec(f, 2)})</span></b>
        </div>
        {isFinals && <span class="small dim" style={{ marginLeft: 'auto' }}>Tipp: Finals-Court in 2K14 über Playoffs-Modus oder Finals-Floor-Mod</span>}
      </div>
    </Card>

    <Card title="BM-Sync" right={st ? <span class="pill good">Verbunden</span> : st === null ? <span class="pill">Offline</span> : undefined}>
      {st === undefined ? <div class="small muted">Prüfe BM-Sync …</div>
        : st === null ? <div class="row wrap" style={{ gap: 10 }}>
          <button class="btn primary" onClick={startSyncApp}><Icon e="▶" /> BM-Sync starten</button>
          <button class="btn sm" onClick={refreshSync}>Erneut prüfen</button>
          <span class="small dim">Einmalig <code>BM-Sync-Start-einrichten.cmd</code> ausführen.</span>
        </div>
        : <div class="row wrap" style={{ gap: 10 }}>
          <span class={st.game && !syncedFps().includes(st.fp) ? 'good' : 'small muted'}>
            {st.game ? (syncedFps().includes(st.fp) ? 'Bereits behandelt · ' : 'Neues Spiel erkannt · ') : ''}{st.state}
          </span>
          <div class="spacer" />
          <button class="btn primary" disabled={!st.game || !!busy} onClick={doSync}><Icon n="download" /> Vorschau laden</button>
          {st.game && !syncedFps().includes(st.fp) && <button class="btn" onClick={discardSync}>Ignorieren</button>}
        </div>}

      {syncFp && <div class="row wrap" style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--line2)', gap: 8 }}>
        <b>Vorschau · {a.abbr} {raw[1]} : {raw[0]} {h.abbr}</b>
        <span class="small muted">→ ca. {Math.round(raw[1] * f)} : {Math.round(raw[0] * f)}</span>
        <div class="spacer" />
        <button class="btn" onClick={discardSync}>Ignorieren</button>
        <button class="btn primary" onClick={() => finish(lines, q2k, syncFp)}><Icon n="ok" /> Ergebnis übernehmen</button>
      </div>}
      {note.length > 0 && <div class="small good" style={{ marginTop: 8 }}>{note.join(' · ')}</div>}
    </Card>

    <Card title="Verletzungen im 2K-Spiel">
      <div class="row wrap" style={{ gap: 8 }}>
        <select value={injPid} onChange={e => setInjPid((e.target as HTMLSelectElement).value)} style={{ flex: '1 1 200px' }}>
          <option value="">Spieler wählen …</option>
          {allCandidates.map(p => <option value={p.id}>{p.firstName[0]}. {p.lastName} ({s.teams[p.teamId ?? '']?.abbr ?? ''})</option>)}
        </select>
        <select value={injSev} onChange={e => setInjSev(+(e.target as HTMLSelectElement).value as 1 | 2 | 3)}>
          {INJ_PRESETS.map(x => <option value={x.sev}>{x.label}</option>)}
        </select>
        <button class="btn sm" disabled={!injPid} onClick={addManualInjury}>+ Verletzung</button>
      </div>
      {injuries.length > 0 ? <div class="row wrap" style={{ gap: 6, marginTop: 10 }}>
        {injuries.map(inj => {
          const p = s.players[inj.pid];
          const lbl = inj.name ? `${inj.name}${inj.daysOut ? ` (${inj.daysOut} T.)` : ''}` : (INJ_PRESETS.find(x => x.sev === inj.severity)?.label ?? `${inj.daysOut ?? 7} T.`);
          return <span class="pill bad" style={{ gap: 6 }}>
            ✚ {p ? `${p.firstName[0]}. ${p.lastName}` : inj.pid} · {lbl}
            <button class="btn ghost" style={{ minHeight: 18, padding: '0 4px' }} onClick={() => setInjuries(prev => prev.filter(x => x.pid !== inj.pid))} aria-label="Entfernen">×</button>
          </span>;
        })}
      </div> : <div class="small dim" style={{ marginTop: 6 }}>Keine Verletzungen eingetragen.</div>}
    </Card>

    <Card title="Box Score" right={<div class="row" style={{ gap: 6 }}>
      {'showDirectoryPicker' in window && <button class="btn sm" disabled={!!busy} onContextMenu={e => { e.preventDefault(); fromFolder(true); }} onClick={() => fromFolder()}><Icon n="upload" /> {busy || 'Screenshots'}</button>}
      <label class="btn sm"><Icon n="image" /> Bilder<input type="file" accept="image/*" multiple style={{ display: 'none' }} disabled={!!busy} onChange={ocr} /></label>
    </div>}>
      <details class="small" style={{ marginBottom: 8 }}>
        <summary class="dim" style={{ cursor: 'pointer' }}>Spalten für Screenshot-OCR</summary>
        <input value={cols} style={{ width: '100%', marginTop: 6 }} onChange={e => { const v = (e.target as HTMLInputElement).value; setCols(v); s.settings.cols2k = v; commit(); }} />
      </details>
      {([1, 0] as const).map(side => { const T = side ? a : h; return <div style={{ marginTop: 10 }}>
        <div class="row" style={{ gap: 8, marginBottom: 6 }}><TeamBadge t={T} size={20} /><b>{teamName(T)}</b><span class="small muted num">{raw[side]} → {Math.round(raw[side] * f)}</span></div>
        <div class="tbl-wrap"><table class="tbl small box2k">
          <thead><tr><th>Spieler</th>{FIELDS.map(k => <th class="r">{FIELD_LABEL[k]}</th>)}</tr></thead>
          <tbody>{lines[side].map((l, i) => { const p = s.players[l.id]; const warn = checkLine(l); return <tr>
            <td style={{ whiteSpace: 'nowrap' }}><span class="pos" style={{ marginRight: 6 }}>{p?.pos}</span>{p ? `${p.firstName[0]}. ${p.lastName}` : l.id}{warn.length > 0 && <span class="warn" title={warn.join(', ')}> <Icon n="warn" size={13} /></span>}</td>
            {FIELDS.map(k => <td class="r"><input type="number" inputMode="numeric" value={l[k] || ''} placeholder="0" onInput={e => setVal(side, i, k, +(e.target as HTMLInputElement).value || 0)} style={{ width: k === 'min' ? 52 : 44, padding: '2px 4px', textAlign: 'right' }} /></td>)}
          </tr>; })}</tbody>
        </table></div>
      </div>; })}
      <div class="row wrap" style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--line2)', gap: 8 }}>
        <span class="num small muted">2K: <b>{a.abbr} {raw[1]} : {raw[0]} {h.abbr}</b></span>
        <div class="spacer" />
        <button class="btn" onClick={discardSync}>Verwerfen</button>
        <button class="btn primary" onClick={() => finish()}><Icon n="ok" /> Ergebnis übernehmen</button>
      </div>
    </Card>
    {exp && <Modal wide onClose={() => setExp(false)}><Export2kDialog s={s} game={{ home: g.home, away: g.away, day: g.day }} /></Modal>}
  </div>;
}

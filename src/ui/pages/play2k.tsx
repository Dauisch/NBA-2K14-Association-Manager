// „In 2K14 spielen“: Viertellänge wählen, Roster exportieren, in 2K14 spielen, Box Score eintragen oder per Screenshot einlesen.
import { useState, useEffect } from 'preact/hooks';
import { get, set } from 'idb-keyval';
import { useGame, commit, go } from '../store';
import { Card, Modal, TeamBadge, toast } from '../components';
import { Icon } from '../icons';
import { teamName, fmtDate } from '../../world/state';
import { activeRoster, liveResults, advanceDay } from '../../world/season';
import { teamPlayers } from '../../world/state';
import { FIELDS, FIELD_LABEL, emptyLine, scaleFor, buildResult, parseBoxText, mergeLine, checkLine, DEFAULT_COLS, type Line2k } from '../../world/play2k';
import { Export2kDialog } from '../export2k';
import { syncStatus, syncBox, mapSyncBox, markSynced, syncedFps, SEEN, type Sync2kStatus } from '../../world/sync2k';
import { dec } from '../../world/format';
import type { Player } from '../../engine/types';

const draftKey = (id: string) => `bm-2k-${id}`;
const sinceKey = (id: string) => `bm-2k-since-${id}`;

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
  // BM-Sync: Werkzeug auf dem eigenen PC (127.0.0.1) alle 3 s fragen, ob ein 2K-Spiel im Speicher ist
  const [st, setSt] = useState<Sync2kStatus | null | undefined>(undefined);
  const [q2k, setQ2k] = useState<[number[], number[]] | undefined>(undefined);
  useEffect(() => {
    let live = true;
    const tick = async () => { const r = await syncStatus(); if (!live) return; setSt(r); if (r) localStorage.setItem(SEEN, '1'); };
    tick(); const t = setInterval(tick, 3000);
    return () => { live = false; clearInterval(t); };
  }, []);
  // Vom Hinweis oben auf jeder Seite kommend: gleich synchronisieren
  useEffect(() => { if (g && !g.played && st?.game && sessionStorage.getItem('bm-sync-auto') === st.fp) { sessionStorage.removeItem('bm-sync-auto'); doSync(); } }, [st?.fp]);
  if (!g) return <div class="empty">Spiel nicht gefunden.</div>;
  if (g.played) return <div class="card">Dieses Spiel ist schon eingetragen. <a href={`#/game/${g.id}`}>Zum Spielbericht</a></div>;
  const h = s.teams[g.home], a = s.teams[g.away];
  const f = scaleFor(qmin);
  const setQ = (v: number) => { const q = Math.max(1, Math.min(12, Math.round(v) || 1)); setQmin(q); s.settings.q2k = q; commit(); };
  const setVal = (side: 0 | 1, i: number, k: keyof Line2k, v: number) => setLines(L => { const n: [Line2k[], Line2k[]] = [[...L[0]], [...L[1]]]; n[side][i] = { ...n[side][i], [k]: v }; return n; });
  const raw = lines.map(side => side.reduce((x, l) => x + l.pts, 0));

  async function ocr(e: Event) { await ocrFiles([...((e.target as HTMLInputElement).files ?? [])]); }
  /** Screenshot-Ordner (einmal verbinden): alle Bilder seit Seitenaufruf bzw. den letzten 3 Stunden einlesen */
  async function fromFolder(again = false) {
    try {
      let dir = again ? undefined : await get<FileSystemDirectoryHandle>('bm-shot-dir');
      if (dir && (await (dir as any).queryPermission?.({ mode: 'read' })) !== 'granted' && (await (dir as any).requestPermission?.({ mode: 'read' })) !== 'granted') dir = undefined;
      if (!dir) { dir = await (window as any).showDirectoryPicker({ id: 'bm-shots', mode: 'read' }); await set('bm-shot-dir', dir); }
      const since = Math.min(Number(localStorage.getItem(sinceKey(id)) || Date.now()), Date.now() - 3 * 3600e3);
      const files: File[] = [];
      for await (const [name, h] of (dir as any).entries()) {
        if (h.kind !== 'file' || !/\.(png|jpe?g|bmp|webp)$/i.test(name)) continue;
        const f: File = await h.getFile(); if (f.lastModified >= since) files.push(f);
      }
      files.sort((a, b) => a.lastModified - b.lastModified);
      if (!files.length) { toast('Keine neuen Screenshots im Ordner gefunden'); return; }
      await ocrFiles(files);
    } catch (err) { if ((err as Error).name !== 'AbortError') toast('Ordner nicht lesbar: ' + (err as Error).message); }
  }
  async function ocrFiles(files: File[]) {
    if (!files.length) return;
    setBusy('Texterkennung lädt …'); setNote([]);
    try {
      const { createWorker } = await import('tesseract.js');
      const worker = await createWorker('eng');
      const next: [Line2k[], Line2k[]] = [[...lines[0]], [...lines[1]]];
      const msgs: string[] = [];
      for (const file of files) {
        setBusy(`Lese ${file.name} …`);
        const { data } = await worker.recognize(file); // unbearbeitet: so am besten gelesen (Test mit Luis' Screenshots 13.12.)
        const r = [parseBoxText(data.text, rosters[0], cols), parseBoxText(data.text, rosters[1], cols)];
        const side: 0 | 1 = r[1].lines.length > r[0].lines.length ? 1 : 0;
        const got = r[side];
        if (!got.lines.length) { msgs.push(`${file.name}: kein Box Score (übersprungen).`); continue; }
        for (const l of got.lines) { const i = next[side].findIndex(x => x.id === l.id); if (i >= 0) next[side][i] = mergeLine(next[side][i], l); }
        msgs.push(`${file.name}: ${got.lines.length} Spieler von ${side ? a.abbr : h.abbr} erkannt${got.unmatched.length ? `, ${got.unmatched.length} Zeilen ohne Spieler` : ''}.`);
      }
      await worker.terminate();
      setLines(next); setNote(msgs);
      toast('Screenshot gelesen: bitte die Werte prüfen');
    } catch (err) { toast('Texterkennung fehlgeschlagen: ' + (err as Error).message); }
    finally { setBusy(''); }
  }

  /** Box Score aus dem Werkzeug holen, zuordnen und (wenn alles passt) gleich übernehmen */
  async function doSync() {
    setBusy('Hole Box Score aus 2K14 …');
    try {
      const box = await syncBox();
      if (!box) { toast('BM-Sync hat noch kein Spiel'); return; }
      const m = mapSyncBox(box, rosters, [[...teamPlayers(s, g!.home), ...teamPlayers(s, g!.away)], Object.values(s.players)]);
      setLines(m.lines); setQ2k(m.quarters);
      const sc = m.flipped ? [box.score[1], box.score[0]] : box.score;
      const msgs = [`Aus 2K14 übernommen: ${a.abbr} ${sc[1]} : ${sc[0]} ${h.abbr}.`];
      if (m.byOrder) msgs.push('Namen nicht lesbar: Spieler nach Kaderreihenfolge zugeordnet, bitte prüfen.');
      if (m.added.length) msgs.push(`Waren in 2K dabei, im Manager aber nicht im Spielkader (verletzt, geschont oder anderer Kader), trotzdem übernommen: ${m.added.join(', ')}.`);
      if (m.unmatched.length) msgs.push(`Nicht zugeordnet (bitte von Hand eintragen): ${m.unmatched.join(', ')}.`);
      setNote(msgs);
      if (!m.byOrder && !m.unmatched.length) finish(m.lines, m.quarters, box.fp);
      else toast('Box Score geholt: bitte die markierten Spieler prüfen');
    } finally { setBusy(''); }
  }

  function finish(L: [Line2k[], Line2k[]] = lines, Q = q2k, fp = st?.fp) {
    const rw = L.map(side => side.reduce((x, l) => x + l.pts, 0));
    if (rw[0] === rw[1]) { toast('Gleichstand: bitte die Punkte prüfen (in 2K gibt es Verlängerung)'); return; }
    if (!L.some(side => side.some(l => l.min > 0))) { toast('Bitte die Minuten eintragen'); return; }
    const res = buildResult(L, s.players, f, 48, Q);
    if (!confirm(`Ergebnis übernehmen? ${a.abbr} ${res.score[1]} : ${res.score[0]} ${h.abbr} (Gast : Heim, in 2K ${rw[1]} : ${rw[0]}, hochgerechnet ×${dec(f, 2)}).`)) return;
    if (Q && fp) markSynced(fp);
    liveResults.set(g!.id, res);
    // Tage bis zum Spieltag mitlaufen lassen (falls das Spiel nicht heute ist), dann den Spieltag
    for (let i = 0; i < 400 && !g!.played; i++) advanceDay(s);
    liveResults.delete(g!.id);
    commit(true);
    localStorage.removeItem(draftKey(g!.id));
    go(`/game/${g!.id}`);
  }

  return <div class="grid" style={{ gap: 14 }}>
    <div class="page-h"><h1>In 2K14 spielen</h1></div>
    <Card>
      <div class="row" style={{ gap: 12, flexWrap: 'wrap' }}>
        <span class="pos" title="Gast">G</span><TeamBadge t={a} size={40} /><b>{teamName(a)}</b><span class="muted">@</span><b>{teamName(h)}</b><TeamBadge t={h} size={40} /><span class="pos" title="Heim">H</span>
        <div class="spacer" /><span class="small muted">{fmtDate(s, g.day)}{g.day > s.day ? ` (in ${g.day - s.day} Tagen: beim Übernehmen laufen die Tage bis dahin mit)` : ' (heute)'}</span>
      </div>
    </Card>
    <Card title="1. Vorbereiten">
      <ol class="small" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.7 }}>
        <li>Kader nach 2K14 übertragen: <button class="btn sm" onClick={() => setExp(true)}><Icon n="download" /> Roster erstellen</button> (mit BM-Sync direkt in den Saves-Ordner, SigAssigner nicht nötig).</li>
        <li>In 2K14 ein Schnellspiel mit diesem Roster starten: links Gast <b>{teamName(a)}</b>, rechts Heim <b>{teamName(h)}</b> (mit dem Häkchen beim Erstellen schon vorausgewählt).</li>
        <li>Viertellänge in 2K14: <input type="number" min={1} max={12} value={qmin} onChange={e => setQ(+(e.target as HTMLInputElement).value)} style={{ width: 64 }} /> Minuten. Alle Werte werden mit <b>{dec(f, 2)}</b> hochgerechnet (12 ÷ {qmin}), Quoten bleiben gleich.</li>
      </ol>
    </Card>
    <Card title="2. Automatisch aus 2K14 (BM-Sync)">
      {st === undefined ? <div class="small muted">Suche BM-Sync …</div>
        : st === null ? <div class="small muted">BM-Sync nicht gefunden. Das kleine Werkzeug liest nach dem Spiel den Box Score direkt aus NBA 2K14 (nur lesen, ändert nichts am Spiel). Einmal einrichten: Ordner <code>tools/bm-sync</code> auf den PC kopieren, <b>„2K14-Sync starten.cmd“</b> doppelklicken und das Fenster offen lassen. Fragt der Browser nach Zugriff auf Geräte im lokalen Netzwerk, bitte erlauben. Ohne das Werkzeug geht es unten wie bisher mit Screenshots.</div>
        : <div class="row" style={{ gap: 12, flexWrap: 'wrap' }}>
          <span class={st.game && !syncedFps().includes(st.fp) ? 'good' : 'small muted'}>{st.game ? (syncedFps().includes(st.fp) ? 'Letztes 2K-Spiel ist schon übernommen. ' : 'Neues 2K-Spiel erkannt. ') : ''}<span class="small muted">{st.state}</span></span>
          <div class="spacer" />
          <button class="btn primary" disabled={!st.game || !!busy || syncedFps().includes(st.fp)} onClick={doSync}><Icon n="download" /> Synchronisieren</button>
        </div>}
      <div class="small dim" style={{ marginTop: 6 }}>Erst nach dem Schlusspfiff synchronisieren. Die Viertellänge oben muss stimmen.</div>
    </Card>
    <Card title="3. Oder: Box Score eintragen" right={<div class="row" style={{ gap: 6 }}>{'showDirectoryPicker' in window && <button class="btn sm primary" disabled={!!busy} title="Liest alle neuen Bilder aus deinem Screenshot-Ordner (einmal verbinden)" onContextMenu={e => { e.preventDefault(); fromFolder(true); }} onClick={() => fromFolder()}><Icon n="upload" /> {busy || 'Neue Screenshots holen'}</button>}<label class="btn sm"><Icon n="image" /> Bilder wählen<input type="file" accept="image/*" multiple style={{ display: 'none' }} disabled={!!busy} onChange={ocr} /></label></div>}>
      <div class="small muted" style={{ marginBottom: 8 }}>Werte so eintragen, wie sie in 2K stehen (vor dem Hochrechnen). Am schnellsten: in 2K auf jeder Box-Score-Seite Windows-Taste + Druck drücken (speichert in Bilder\\Screenshots), dann hier „Neue Screenshots holen“. Beim ersten Mal den Screenshot-Ordner wählen. Nur die Spieler-Seiten beider Teams sind nötig, Teamstatistik und Spielverlauf nicht. Gelesen wird im Browser, ohne KI. Du kannst mehrere auf einmal wählen (beide Teams, mehrere Seiten): jedes Bild wird dem passenden Team zugeordnet und die Werte je Spieler zusammengeführt. Hat ein Bild andere Spalten, vorher unten die Spaltenreihenfolge für dieses Bild anpassen. Danach bitte prüfen und korrigieren. Die Eingabe bleibt gespeichert, auch wenn du die Seite schließt.</div>
      <details class="small" style={{ marginBottom: 8 }}><summary>Spaltenreihenfolge im 2K-Box-Score (für die Texterkennung)</summary>
        <input value={cols} style={{ width: '100%', marginTop: 6 }} onChange={e => { const v = (e.target as HTMLInputElement).value; setCols(v); s.settings.cols2k = v; commit(); }} />
        <div class="dim">Kürzel: MIN PTS REB OREB DREB AST STL BLK TO PF FG 3P FT (als „5-10“) oder FGM FGA 3PM 3PA FTM FTA, +/-. Reihenfolge wie im Spiel von links nach rechts.</div>
      </details>
      {note.map(n => <div class="small good">{n}</div>)}
      {([1, 0] as const).map(side => { const T = side ? a : h; return <div style={{ marginTop: 12 }}>
        <div class="row" style={{ gap: 8, marginBottom: 6 }}><TeamBadge t={T} size={22} /><b>{teamName(T)}</b><span class="small muted num">{raw[side]} Pkt in 2K · hochgerechnet ca. {Math.round(raw[side] * f)}</span></div>
        <div class="tbl-wrap"><table class="tbl small box2k">
          <thead><tr><th>Spieler</th>{FIELDS.map(k => <th class="r">{FIELD_LABEL[k]}</th>)}</tr></thead>
          <tbody>{lines[side].map((l, i) => { const p = s.players[l.id]; const warn = checkLine(l); return <tr>
            <td style={{ whiteSpace: 'nowrap' }}><span class="pos" style={{ marginRight: 6 }}>{p?.pos}</span>{p ? `${p.firstName[0]}. ${p.lastName}` : l.id}{warn.length > 0 && <span class="warn" title={warn.join(', ')}> <Icon n="warn" size={13} /></span>}</td>
            {FIELDS.map(k => <td class="r"><input type="number" inputMode="numeric" value={l[k] || ''} placeholder="0" onInput={e => setVal(side, i, k, +(e.target as HTMLInputElement).value || 0)} style={{ width: k === 'min' ? 52 : 44, padding: '2px 4px', textAlign: 'right' }} /></td>)}
          </tr>; })}</tbody>
        </table></div>
      </div>; })}
    </Card>
    <Card title="4. Übernehmen">
      <div class="row" style={{ gap: 12, flexWrap: 'wrap' }}>
        <span class="num">In 2K: <b>{a.abbr} {raw[1]} : {raw[0]} {h.abbr}</b></span>
        <div class="spacer" />
        <button class="btn" onClick={() => { if (confirm('Alle Eingaben löschen?')) setLines([rosters[0].map(p => emptyLine(p.id)), rosters[1].map(p => emptyLine(p.id))]); }}>Leeren</button>
        <button class="btn primary" onClick={() => finish()}><Icon n="ok" /> Ergebnis übernehmen</button>
      </div>
      <div class="small muted" style={{ marginTop: 8 }}>Das Spiel zählt dann wie jedes andere: Tabelle, Statistiken, Form, Fitness. Danach geht der Tag weiter.</div>
    </Card>
    {exp && <Modal wide onClose={() => setExp(false)}><Export2kDialog s={s} game={{ home: g.home, away: g.away, day: g.day }} /></Modal>}
  </div>;
}

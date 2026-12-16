// Dialog „Nach 2K14 übertragen“: neue .ROS aus der Original-Datei + Stand der Association.
import { useState } from 'preact/hooks';
import { get, set } from 'idb-keyval';
import type { GameState } from '../world/state';
import { teamShort } from '../world/state';
import { exportTo2k, type Export2k } from '../world/write2k';
import { Icon } from './icons';
import { toast } from './components';
import { syncStatus, saveRosterVia } from '../world/sync2k';
import { useEffect } from 'preact/hooks';
import { headFileNumbers, copyHeads } from './portraits';
import { commit } from './store';

const srcKey = (s: GameState) => `bm-ros-src-${s.saveId}`;

/** Kurzer Dateiname (Luis 16.12.): „Gast - Heim TT.MM.JJJJ_BM.ROS“ mit dem Spieldatum der Association, sonst „Association TT.MM.JJJJ_BM.ROS“. */
export function rosterName(s: GameState, game?: { home: string; away: string; day?: number }): string {
  const d = new Date(new Date(s.startDate).getTime() + (game?.day ?? s.day) * 864e5);
  const date = `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`;
  const clean = (x: string) => x.replace(/[^\p{L}\p{N} ._()-]/gu, '').replace(/\s+/g, ' ').trim();
  const head = game ? `${clean(teamShort(s.teams[game.away]))} - ${clean(teamShort(s.teams[game.home]))}` : 'Association';
  return `${head} ${date}_BM.ROS`;
}

/** Original-.ROS zum Spielstand merken (beim Anlegen der Association). */
export const rememberRos = (s: GameState, bytes: Uint8Array) => set(srcKey(s), bytes);

export function Export2kDialog({ s, game }: { s: GameState; game?: { home: string; away: string; day?: number } }) {
  const [res, setRes] = useState<Export2k | null>(null);
  const [needFile, setNeedFile] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dayForm, setDayForm] = useState(true);
  const [front, setFront] = useState(true);
  const [direct, setDirect] = useState(false);
  useEffect(() => { syncStatus().then(r => setDirect(!!r?.saves)); }, []);
  async function toSaves() {
    if (!res) return;
    const r = await saveRosterVia(res.bytes, outName);
    if (r.ok) toast('In den Saves-Ordner gespeichert. Jetzt in 2K14 laden.');
    else toast('Speichern fehlgeschlagen: ' + (r.error ?? 'unbekannt'));
  }
  const outName = rosterName(s, game && front ? game : undefined);

  async function build(bytes?: Uint8Array) {
    setBusy(true);
    try {
      const src = bytes ?? await get<Uint8Array>(srcKey(s));
      if (!src) { setNeedFile(true); return; }
      if (bytes) await set(srcKey(s), bytes);
      const g = game && front ? game : undefined;
      // Eigene Rookie-Köpfe: nur mit freigegebenem Mod-Ordner, und nur wenn die Dateien vor dem Laden wirklich da sind
      const have = headFileNumbers();
      let r = exportTo2k(s, src, dayForm, g, have ?? undefined);
      const todo = r.heads.filter(h => h.copy);
      if (todo.length) {
        try { await copyHeads(todo); }
        catch (e) { toast('Eigene Köpfe nicht angelegt: ' + (e as Error).message); r = exportTo2k(s, src, dayForm, g); }
      }
      let changed = false;
      for (const h of r.heads) { const p = s.players[h.id]; if (p?.ext2k && p.ext2k.head !== h.num) { p.ext2k.head = h.num; changed = true; } }
      if (changed) commit(true);
      setRes(r); setNeedFile(false);
    } catch (e) { toast('Übertragen fehlgeschlagen: ' + (e as Error).message); }
    finally { setBusy(false); }
  }
  async function pick(e: Event) {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (f) await build(new Uint8Array(await f.arrayBuffer()));
  }
  function download() {
    if (!res) return;
    const blob = new Blob([res.bytes as BlobPart], { type: 'application/octet-stream' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = outName; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  async function save() {
    if (!res) return;
    const blob = new Blob([res.bytes as BlobPart], { type: 'application/octet-stream' });
    const w = window as any;
    if (w.showSaveFilePicker) {
      try {
        const h = await w.showSaveFilePicker({ suggestedName: outName, types: [{ description: 'NBA 2K14 Kader', accept: { 'application/octet-stream': ['.ROS'] } }] });
        if (h.name.toLowerCase() === (s.ext2k?.file ?? '').toLowerCase()) { toast('Bitte einen neuen Dateinamen wählen, das Original bleibt unverändert'); return; }
        const out = await h.createWritable(); await out.write(blob); await out.close();
        toast('Gespeichert: ' + h.name); return;
      } catch (e) { if ((e as Error).name === 'AbortError') return; }
    }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = outName; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }

  const c = res?.counts;
  return <div>
    <h2 style={{ marginTop: 0 }}>Nach 2K14 übertragen</h2>
    <p class="muted">Erstellt eine neue Kaderdatei aus deiner Original-.ROS ({s.ext2k?.file}) und dem Stand dieser Association: Trades, Entlassungen, Verpflichtungen, Verträge, Ratings, Verletzungen und Rückennummern. Die Original-Datei bleibt unverändert.</p>
    {!res && <label class="row small" style={{ gap: 8, margin: '8px 0 12px' }}><input type="checkbox" checked={dayForm} onChange={e => setDayForm((e.target as HTMLInputElement).checked)} /> Tagesform einrechnen (Ratings wie „Heute“ im Manager: Moral, Form, Fitness)</label>}
    {!res && game && <label class="row small" style={{ gap: 8, margin: '0 0 12px' }}><input type="checkbox" checked={front} onChange={e => setFront((e.target as HTMLInputElement).checked)} /> Partie im Schnellspiel vorauswählen (Gast {s.teams[game.away]?.name} bei {s.teams[game.home]?.name}). Dafür stehen im 2K-Spielplan für heute nur noch diese Partie, sonst ändert sich nichts.</label>}
    {!res && !needFile && <button class="btn primary" disabled={busy} onClick={() => build()}><Icon n="upload" /> {busy ? 'Erstelle …' : 'Änderungen zusammenstellen'}</button>}
    {needFile && <div>
      <p>Die Original-Datei ist in diesem Browser nicht gespeichert. Bitte wähle die .ROS, mit der du diese Association angelegt hast ({s.ext2k?.file}).</p>
      <label class="btn primary"><Icon n="upload" /> Original-.ROS wählen<input type="file" accept=".ROS,.ros" style={{ display: 'none' }} onChange={pick} /></label>
    </div>}
    {res && c && <div>
      <div class="grid" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(150px,1fr))', gap: 8, margin: '12px 0' }}>
        {([['Wechsel', c.moves], ['Verpflichtet', c.signed], ['Entlassen', c.released], ['Verträge', c.contracts], ['Ratings', c.ratings], ['Verletzungen', c.injuries], ['Rückennummern', c.numbers]] as [string, number][]).map(([l, n]) =>
          <div class="card" style={{ padding: 10 }}><div class="muted small">{l}</div><div style={{ fontSize: 22, fontWeight: 700 }}>{n}</div></div>)}
      </div>
      {res.moves.length > 0 && <details><summary>Kaderbewegungen ({res.moves.length})</summary><ul class="small">{res.moves.map(m => <li>{m}</li>)}</ul></details>}
      {res.heads.length > 0 && <p class="small">Eigene Köpfe: {res.heads.length} Rookies haben eine eigene Kopfdatei im Mod-Ordner ({res.heads.map(h => `png${h.num}.iff`).join(', ')}). Sie sieht zuerst aus wie der Kopf des freien Platzes und lässt sich später ändern.</p>}
      {res.counts.drafted > 0 && !res.heads.length && <p class="small muted">Rookies tragen den Kopf ihres freien Platzes. Gib in den Einstellungen unter Spielerbilder den Mod-Ordner frei, dann bekommt jeder Rookie eine eigene Kopfdatei.</p>}
      {res.skipped.length > 0 && <p class="small muted">Nicht übertragen, weil es sie in der Datei noch nicht gibt (z. B. eigene Draft-Picks): {res.skipped.join(', ')}. Das kommt mit dem Draft-Schreiben.</p>}
      {res.errors.length > 0
        ? <div class="card" style={{ borderColor: 'var(--bad)' }}><b>Prüfung fehlgeschlagen, Datei nicht verwenden:</b><ul class="small">{res.errors.slice(0, 10).map(e => <li>{e}</li>)}</ul></div>
        : <>
          <p class="small">Prüfung bestanden. Lade die Datei herunter ({outName}), kopiere sie in deinen Saves-Ordner (oder „Direkt in 2K14 speichern“ mit BM-Sync) und lade sie in 2K14. Der SigAssigner ist nicht nötig, die Animationen bleiben aus der Original-Datei erhalten.</p>
          <div class="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            {direct && <button class="btn primary" onClick={toSaves} title="Über BM-Sync direkt in %APPDATA%\\2K Sports\\NBA 2K14\\Saves"><Icon n="download" /> Direkt in 2K14 speichern</button>}
            <button class={direct ? 'btn' : 'btn primary'} onClick={download}><Icon n="download" /> Herunterladen</button>
            <button class="btn" onClick={save}>Speicherort wählen …</button>
          </div>
          <div class="small muted" style={{ marginTop: 10 }}>Chrome erlaubt keinen direkten Zugriff auf den Saves-Ordner (er liegt in AppData und gilt als Systemordner). Darum: <b>Herunterladen</b>, dann die Datei aus „Downloads“ in den Saves-Ordner kopieren. Schnell hinkommen: Windows-Taste + R, <code>%APPDATA%\2K Sports\NBA 2K14\Saves</code> eingeben, Enter.</div>
        </>}
    </div>}
  </div>;
}

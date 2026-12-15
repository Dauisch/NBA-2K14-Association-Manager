import { useState } from 'preact/hooks';
import type { Player } from '../engine/types';
import type { GameState } from '../world/state';
import { setIngameOvr, importIngameOvrs, ovrFormula } from '../world/write2k';
import { commit } from './store';
import { Modal, toast } from './components';

/** Einzelnen Spieler: OVR aus 2K14 eintragen. */
export function OvrFixModal({ s, p, onClose }: { s: GameState; p: Player; onClose: () => void }) {
  const [v, setV] = useState(String(p.ext2k?.fix ? p.ext2k.fix.v + ovrFormula(s, p) - p.ext2k.fix.c : ''));
  const save = (val: number | null) => { setIngameOvr(s, p, val); commit(); toast(val == null ? 'Abgelesener Wert entfernt' : 'OVR übernommen'); onClose(); };
  return <Modal onClose={onClose}>
    <h2 style={{ marginTop: 0 }}>OVR aus 2K14</h2>
    <p class="muted">Trag die Gesamtwertung ein, die 2K14 für {p.firstName} {p.lastName} anzeigt. Der Manager zeigt dann genau diesen Wert. Steigt oder fällt der Spieler später, wandert der Wert mit.</p>
    <p class="small muted">Ohne Eintrag schätzt der Manager den Wert aus den 42 Ratings (Formel: {ovrFormula(s, p)}).</p>
    <div class="row" style={{ gap: 8 }}>
      <input type="number" min={25} max={99} value={v} onInput={e => setV((e.target as HTMLInputElement).value)} style={{ width: 90 }} autoFocus />
      <button class="btn primary" disabled={!(+v >= 25 && +v <= 99)} onClick={() => save(+v)}>Übernehmen</button>
      {p.ext2k?.fix && <button class="btn ghost" onClick={() => save(null)}>Entfernen</button>}
    </div>
  </Modal>;
}

/** Liste „Name Wert“ einlesen (z. B. aus einer Textdatei). */
export function OvrListDialog({ s, onClose }: { s: GameState; onClose: () => void }) {
  const [text, setText] = useState('');
  const [res, setRes] = useState<{ ok: number; missing: string[] } | null>(null);
  const n = Object.values(s.players).filter(p => p.ext2k?.fix).length;
  return <Modal wide onClose={onClose}>
    <h2 style={{ marginTop: 0 }}>OVR-Werte aus 2K14 einlesen</h2>
    <p class="muted">Eine Zeile je Spieler, zum Beispiel „Vorname Nachname 88“. Diese Spieler zeigen danach genau den Wert aus 2K14. Bisher eingetragen: {n}.</p>
    <div class="row" style={{ gap: 8, marginBottom: 8 }}>
      <label class="btn">Textdatei wählen<input type="file" accept=".txt,text/plain" style={{ display: 'none' }} onChange={async e => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) setText(await f.text()); }} /></label>
    </div>
    <textarea rows={10} style={{ width: '100%' }} value={text} onInput={e => setText((e.target as HTMLTextAreaElement).value)} placeholder="Vorname Nachname 88" />
    <div class="row" style={{ gap: 8, marginTop: 8, justifyContent: 'flex-end' }}>
      <button class="btn primary" disabled={!text.trim()} onClick={() => { const r = importIngameOvrs(s, text); commit(true); setRes(r); }}>Einlesen</button>
    </div>
    {res && <p>{res.ok} Spieler übernommen.{res.missing.length > 0 && <> Nicht gefunden: {res.missing.join(', ')}.</>}</p>}
  </Modal>;
}

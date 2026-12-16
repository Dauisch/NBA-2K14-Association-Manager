// Einrichtung der Spielerbilder (Mod-Ordner freigeben) für Startseite und Einstellungen
import { Card } from './components';
import { Icon } from './icons';
import { connectModFolder, forgetModFolder, usePortraitStatus, importOwnImages, ownForExport, exportPortraits, restorePortrait2k } from './portraits';
import { useEffect, useState } from 'preact/hooks';
import { useGame } from './store';
import { ComfyBatch } from './comfy-batch';
import { toast } from './components';

export function PortraitSetup() {
  const i = usePortraitStatus();
  if (i.status === 'unsupported') return <div class="small muted">Spielerbilder brauchen Chrome oder Edge (Ordnerzugriff im Browser).</div>;
  return <div>
    <div class="row wrap" style={{ gap: 12 }}>
      {i.status === 'ready' ? <>
        <span class="small"><Icon n="check" /> <b>{i.folderName}</b> · {i.count} Porträts gefunden</span>
        <button class="btn sm ghost" onClick={() => connectModFolder()}>Anderen Ordner wählen</button>
        <button class="btn sm ghost" onClick={forgetModFolder}>Freigabe entfernen</button>
      </> : i.status === 'permission' ? <>
        <button class="btn primary" onClick={() => connectModFolder(true)}><Icon n="image" /> Bilder-Ordner „{i.folderName}“ wieder freigeben</button>
        <button class="btn sm ghost" onClick={forgetModFolder}>Vergessen</button>
      </> : <button class="btn" onClick={() => connectModFolder()}><Icon n="image" /> Mod-Ordner freigeben</button>}
    </div>
    {i.status === 'error' && <div class="small" style={{ color: 'var(--bad)', marginTop: 6 }}>{i.error}</div>}
    <div class="small muted" style={{ marginTop: 6 }}>Wähle den Ordner deines 2K14-Mods mit <code>portrait.iff</code> und <code>portrait.cdf</code>. Die Bilder werden nur in deinem Browser gelesen und angezeigt, nichts wird hochgeladen. Spieler ohne Porträt bekommen einen Platzhalter in Teamfarben.</div>
  </div>;
}

export function PortraitCard() {
  const s = useGame();
  return <Card title="Spielerbilder"><PortraitSetup />
    <div class="row wrap" style={{ gap: 12, marginTop: 14 }}>
      <label class="btn"><Icon n="upload" /> Eigene Bilder hochladen<input type="file" accept="image/*" multiple style={{ display: 'none' }} onChange={async e => { const fs = [...((e.target as HTMLInputElement).files ?? [])]; const n = await importOwnImages(fs, Object.values(s.players)); toast(`${n} von ${fs.length} Bildern zugeordnet`); }} /></label>
      <span class="small muted">Dateiname = Spielername (z. B. „Vorname Nachname.png“) oder Porträt-Nummer. Einzeln geht es im Spielerprofil über das Bild-Symbol am Gesicht. Die Bilder bleiben nur in deinem Browser.</span>
    </div>
    <ComfyBatch />
    <PortraitExport />
  </Card>;
}

/** Eigene Bilder als 2K14-Porträts in eine neue portrait.cdf schreiben */
function PortraitExport() {
  const s = useGame();
  const i = usePortraitStatus();
  const [cnt, setCnt] = useState<{ ok: number; no: string[] } | null>(null);
  const [transparent, setTransparent] = useState(true);
  const [busy, setBusy] = useState('');
  const [done, setDone] = useState(0);
  useEffect(() => { if (i.status === 'ready') ownForExport(Object.values(s.players)).then(r => setCnt({ ok: r.ok.length, no: r.noSlot.map(p => `${p.firstName} ${p.lastName}`) })); }, [i.status, busy]);
  if (i.status !== 'ready') return <div class="small muted" style={{ marginTop: 14 }}>Eigene Bilder nach 2K14 übertragen: erst den Mod-Ordner freigeben.</div>;
  async function run() {
    setBusy('Starte …'); setDone(0);
    try { setDone(await exportPortraits(Object.values(s.players), { transparent }, setBusy)); toast('Porträts ins Spiel geschrieben'); }
    catch (e: any) { if (e?.name !== 'AbortError') toast('Nicht gespeichert: ' + (e?.message ?? e)); }
    setBusy('');
  }
  return <div style={{ marginTop: 16, borderTop: '1px solid var(--line)', paddingTop: 12 }}>
    <div class="row wrap" style={{ gap: 12 }}>
      <button class="btn" disabled={!!busy || !cnt?.ok} onClick={run}><Icon n="download" /> {busy || `Alle eigenen Bilder ins Spiel schreiben (${cnt?.ok ?? 0})`}</button>
      <label class="small row" style={{ gap: 6 }}><input type="checkbox" checked={transparent} onChange={e => setTransparent((e.target as HTMLInputElement).checked)} /> Schwarzen Hintergrund transparent machen</label>
    </div>
    <div class="small muted" style={{ marginTop: 6 }}>Schreibt die Bilder direkt in die <code>portrait.cdf</code> deines Mod-Ordners (2K14 vorher schließen). Beim ersten Mal wird das Original als <code>portrait_ORIGINAL.cdf</code> gesichert. Einzelne Spieler gehen auch im Spielerprofil über das Bild.</div>
    <button class="btn sm ghost" style={{ marginTop: 6 }} disabled={!!busy} onClick={async () => { setBusy('…'); try { await restorePortrait2k(null, setBusy); toast('Alle 2K-Originalbilder wiederhergestellt'); } catch (e: any) { toast(String(e?.message ?? e)); } setBusy(''); }}>Alle 2K-Originalbilder wiederherstellen</button>
    {!!cnt?.no.length && <div class="small muted" style={{ marginTop: 4 }}>Ohne 2K-Porträtplatz, daher nicht übertragbar: {cnt.no.slice(0, 8).join(', ')}{cnt.no.length > 8 ? ` und ${cnt.no.length - 8} weitere` : ''}.</div>}
    {done > 0 && <div class="small good" style={{ marginTop: 4 }}>{done} Porträts geschrieben.</div>}
  </div>;
}

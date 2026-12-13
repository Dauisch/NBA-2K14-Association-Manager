// Einrichtung der Spielerbilder (Mod-Ordner freigeben) für Startseite und Einstellungen
import { Card } from './components';
import { Icon } from './icons';
import { connectModFolder, forgetModFolder, usePortraitStatus, importOwnImages } from './portraits';
import { useGame } from './store';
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
  </Card>;
}

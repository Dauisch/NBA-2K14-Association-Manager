// Einrichtung der Spielerbilder (Mod-Ordner freigeben) für Startseite und Einstellungen
import { Card } from './components';
import { Icon } from './icons';
import { connectModFolder, forgetModFolder, usePortraitStatus } from './portraits';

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
    <div class="small muted" style={{ marginTop: 6 }}>Wähle den Ordner deines 2K14-Mods mit <code>portrait.iff</code> und <code>portrait.cdf</code>. Die Bilder werden nur in deinem Browser gelesen und angezeigt, nichts wird hochgeladen. Spieler ohne Porträt zeigen ihre Trikotnummer.</div>
  </div>;
}

export function PortraitCard() {
  return <Card title="Spielerbilder"><PortraitSetup /></Card>;
}

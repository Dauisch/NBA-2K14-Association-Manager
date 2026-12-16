// Dialog „Auf anderes Gerät übertragen“ (⋯-Menü) und Laden eines Sync-Pakets (Startseite).
import { useState } from 'preact/hooks';
import type { GameState } from '../world/state';
import { buildPack, sharePack, packName, loadPack, type PackKind } from './syncpack';
import { portraitInfo } from './portraits';
import { Icon } from './icons';
import { go } from './store';
import { toast, Seg } from './components';

const mb = (n: number) => `${(n / 1048576).toFixed(1).replace('.', ',')} MB`;

export function SyncDialog({ s }: { s: GameState }) {
  const [busy, setBusy] = useState('');
  const [done, setDone] = useState('');
  const [kind, setKind] = useState<PackKind>('career');
  const ready = portraitInfo().status === 'ready';
  async function run() {
    setBusy('Starte …'); setDone('');
    try {
      const { blob, info } = await buildPack(s, setBusy, kind);
      const how = await sharePack(blob, packName(s, kind));
      setDone(`${how === 'shared' ? 'Geteilt' : 'Gespeichert'}: ${kind === 'kit' ? 'Grundausstattung' : info.team}, ${info.images} Bilder, ${mb(blob.size)}.`);
    } catch (e) { setDone(`Fehler: ${(e as Error).message}`); }
    setBusy('');
  }
  return <div class="grid" style={{ gap: 10 }}>
    <h2 style={{ margin: 0 }}>Auf anderes Gerät übertragen</h2>
    <div class="small muted">Erstellt eine Datei (<b>.bmsync</b>) mit allem, was nur in diesem Browser liegt. Auf dem anderen Gerät öffnest du die Seite und wählst auf der Startseite „Sync-Paket laden“. Das geht in beide Richtungen.</div>
    <Seg value={kind} onChange={setKind} options={[['career', 'Komplette Karriere'], ['kit', 'Nur Grundausstattung']]} />
    {kind === 'kit' && <div class="small"><b>Grundausstattung:</b> Roster (deine Original-.ROS), Draft-Klassen, alle Spielerbilder, Logos und eigene Bilder, ohne diese Karriere. Auf dem anderen Gerät bleiben die Bilder dauerhaft im Browser und gelten für jede Karriere. Auf der Startseite sind Roster und Draft-Klassen dann schon ausgewählt, du wählst nur noch ein Team.</div>}
    {kind === 'career' && <div class="small"><b>Kommt mit:</b> Spielstand mit allen Spielern, Teams, Statistiken, Verträgen und Entscheidungen · Roster-Daten aus deiner .ROS (Ratings, Tendenzen, Kopf- und Porträt-Nummern) · Draft-Klassen (.FDC) · deine Original-.ROS · Spielerbilder und Teamlogos aus dem Mod-Ordner als kleine Bilder · eigene Spielerbilder · Sprache, Ton, Live-Spiel-Einstellungen, Merkmal-Texte und eingetragene 2K-Box-Scores. Bilder und Roster bleiben auf dem anderen Gerät auch für neue Karrieren gespeichert.</div>}
    <div class="small"><b>Bleibt auf diesem Gerät:</b> Freigabe des Mod-Ordners und des Saves-Ordners, BM-Sync, ComfyUI und lokale KI (laufen nur auf dem PC). Auf dem iPad gehen deshalb nicht: Übertragen nach 2K14, Köpfe und Porträts ins Spiel schreiben, Box Score aus 2K14 holen, Bilder mit ComfyUI erzeugen. Alles andere (Simulieren, Draft, Trades, Training …) läuft normal.</div>
    {!ready && <div class="small warn">Der Mod-Ordner ist hier nicht freigegeben: Es kommen nur die Spielerbilder mit, die schon einmal angezeigt wurden. Für alle Bilder vorher in den Einstellungen den Mod-Ordner freigeben.</div>}
    <div class="row" style={{ gap: 10, alignItems: 'center' }}>
      <button class="btn primary" disabled={!!busy} onClick={run}><Icon n="download" /> {busy ? busy : 'Sync-Paket erstellen'}</button>
      {done && <span class="small">{done}</span>}
    </div>
    <div class="small dim">Aufs iPad: Datei per AirDrop schicken oder in iCloud Drive legen. Zurück zum PC: auf dem iPad hier „Sync-Paket erstellen“, teilen, am PC laden. Es gilt immer das zuletzt geladene Paket, also nicht auf beiden Geräten gleichzeitig weiterspielen.</div>
  </div>;
}

/** Knopf für die Startseite. */
export function LoadPackButton({ onKit }: { onKit?: () => void }) {
  const [busy, setBusy] = useState('');
  async function pick(e: Event) {
    const f = (e.target as HTMLInputElement).files?.[0];
    (e.target as HTMLInputElement).value = '';
    if (!f) return;
    setBusy('Lade …');
    try { const info = await loadPack(f, t => setBusy(`Lade ${t}`)); if (info.kind === 'kit') { toast(`Grundausstattung geladen: ${info.images} Bilder, Roster und Draft-Klassen. Jetzt ein Team wählen.`); onKit?.(); } else { toast(`Karriere geladen: ${info.team}, ${info.images} Bilder`); go('/'); } }
    catch (err) { toast((err as Error).message); }
    setBusy('');
  }
  return <label class="btn"><Icon n="upload" /> {busy || 'Sync-Paket laden'}<input type="file" style={{ display: 'none' }} onChange={pick} /></label>;
}

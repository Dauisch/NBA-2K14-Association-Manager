// Hinweis oben auf jeder Seite: BM-Sync hat ein neues 2K14-Spiel im Speicher → ein Klick übernimmt es.
import { useEffect, useState } from 'preact/hooks';
import { useGame, go } from './store';
import { Icon } from './icons';
import { nextUserGame } from '../world/season';
import { syncStatus, syncedFps, markSynced, SEEN, type Sync2kStatus } from '../world/sync2k';

export function Sync2kBanner() {
  const s = useGame();
  const [st, setSt] = useState<Sync2kStatus | null>(null);
  const [hide, setHide] = useState(() => sessionStorage.getItem('bm-sync-hide') ?? '');
  useEffect(() => {
    // Nur fragen, wenn das Werkzeug schon einmal erreicht wurde (sonst keine Anfrage ans lokale Netz)
    if (!localStorage.getItem(SEEN)) return;
    let live = true;
    const tick = async () => { const r = await syncStatus(); if (live) setSt(r); };
    tick(); const t = setInterval(tick, 5000);
    return () => { live = false; clearInterval(t); };
  }, []);
  const ng = nextUserGame(s);
  if (!st?.game || !ng || !st.fp || hide === st.fp || syncedFps().includes(st.fp)) return null;
  return <div class="card row" style={{ gap: 10, marginBottom: 12, borderLeft: '3px solid var(--accent)', flexWrap: 'wrap' }}>
    <Icon n="ball" /><b>Neues 2K-Spiel erkannt</b><span class="small muted">{st.state}</span>
    <div class="spacer" />
    <button class="btn primary" onClick={() => { sessionStorage.setItem('bm-sync-auto', st.fp); go(`/play2k/${ng.id}`); }}><Icon n="download" /> Vorschau öffnen</button>
    <button class="btn" onClick={() => { markSynced(st.fp); setHide(st.fp); }}>Ignorieren</button>
    <button class="btn ghost" title="Ausblenden" aria-label="Ausblenden" onClick={() => { sessionStorage.setItem('bm-sync-hide', st.fp); setHide(st.fp); }}><Icon n="close" size={16} /></button>
  </div>;
}

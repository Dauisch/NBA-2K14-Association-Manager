// Stapelmodus: alle Spieler mit Referenzfoto nacheinander über ComfyUI (Qwen Edit) erzeugen und übernehmen.
// Die Referenzfotos wählt der Nutzer selbst im Bild-Dialog; hier wird nichts gesucht.
import { useState } from 'preact/hooks';
import { keys, get } from 'idb-keyval';
import { useGame } from './store';
import { Icon } from './icons';
import { toast } from './components';
import { ownKey, setOwnImage, exportPortraits } from './portraits';
import { PRESETS, analyze, activeWorkflow, comfyCfg, comfyPing } from '../world/comfy';
import { generatePortrait } from './portrait-gen';

const DONE = 'bm-comfy-done-';

export function ComfyBatch() {
  const s = useGame();
  const [scope, setScope] = useState<'all' | 'own'>('own');
  const [skip, setSkip] = useState(true);
  const [toGame, setToGame] = useState(true);
  const [busy, setBusy] = useState('');
  const [stop, setStop] = useState(false);

  async function run() {
    setStop(false); (window as any).__bmBatchStop = false;
    const cfg = comfyCfg();
    try { setBusy('Prüfe ComfyUI …'); await comfyPing(cfg); }
    catch (e: any) { toast(String(e?.message ?? e)); setBusy(''); return; }
    const refKeys = new Set((await keys()).map(String).filter(k => k.startsWith('bm-ref-')).map(k => k.slice(7)));
    const list = Object.values(s.players).filter(p => refKeys.has(ownKey(p)) && (scope === 'all' || p.teamId === s.userTeamId) && !(skip && localStorage.getItem(DONE + ownKey(p))));
    if (!list.length) { toast('Keine Spieler mit Referenzfoto (oder alle schon erzeugt). Foto im Spielerprofil über „Foto des Spielers wählen“ festlegen.'); setBusy(''); return; }
    let ok = 0, fail = 0;
    const wf = analyze(activeWorkflow(cfg)).images.length >= 2 ? activeWorkflow(cfg) : PRESETS[0].wf;
    for (const [i, p] of list.entries()) {
      if ((window as any).__bmBatchStop) break;
      const label = `${i + 1} von ${list.length}: ${p.firstName} ${p.lastName}`;
      setBusy(label);
      try {
        const ref = await get(`bm-ref-${ownKey(p)}`) as Blob;
        const { blob } = await generatePortrait(s, p, ref, { cfg, wf, onStep: t => setBusy(`${label} · ${t}`) });
        await setOwnImage(p, blob);
        localStorage.setItem(DONE + ownKey(p), new Date().toISOString());
        ok++;
      } catch (e: any) { fail++; console.warn('Stapel', p.lastName, e); }
    }
    (window as any).__bmBatchStop = false;
    if (toGame && ok) {
      try { setBusy('Schreibe ins Spiel …'); await exportPortraits(Object.values(s.players), { transparent: true }, setBusy); }
      catch (e: any) { toast('Ins Spiel schreiben: ' + (e?.message ?? e)); }
    }
    toast(`${ok} Bilder erzeugt${fail ? `, ${fail} fehlgeschlagen` : ''}`);
    setBusy('');
  }

  return <div style={{ marginTop: 16, borderTop: '1px solid var(--line)', paddingTop: 12 }}>
    <div class="small"><b>Alle auf einmal mit ComfyUI</b> <span class="muted">(nimmt das Foto jedes Spielers und ein 2K-Porträt eines Mitspielers als Vorlage für Ausschnitt und Trikot)</span></div>
    <div class="row wrap" style={{ gap: 12, marginTop: 8 }}>
      <select value={scope} onChange={e => setScope((e.target as HTMLSelectElement).value as any)}><option value="own">Mein Team</option><option value="all">Alle Spieler</option></select>
      <label class="small row" style={{ gap: 6 }}><input type="checkbox" checked={skip} onChange={e => setSkip((e.target as HTMLInputElement).checked)} /> Schon erzeugte überspringen</label>
      <label class="small row" style={{ gap: 6 }}><input type="checkbox" checked={toGame} onChange={e => setToGame((e.target as HTMLInputElement).checked)} /> Danach ins Spiel schreiben</label>
      <button class="btn primary" disabled={!!busy} onClick={run}><Icon n="play" /> {busy || 'Stapel starten'}</button>
      {busy && <button class="btn ghost" disabled={stop} onClick={() => { setStop(true); (window as any).__bmBatchStop = true; }}>{stop ? 'Stoppt nach diesem Bild …' : 'Anhalten'}</button>}
    </div>
    <div class="small muted" style={{ marginTop: 6 }}>Pro Spieler etwa 10–30 Sekunden auf deiner 4090. BM-Sync und ComfyUI müssen laufen. Fotos wählst du im Spielerprofil (Klick aufs Bild).</div>
  </div>;
}

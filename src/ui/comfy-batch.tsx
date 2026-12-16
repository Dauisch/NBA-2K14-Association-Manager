// Stapelmodus: alle Spieler mit Referenzfoto nacheinander über ComfyUI (Qwen Edit) erzeugen und übernehmen.
// Die Referenzfotos wählt der Nutzer selbst im Bild-Dialog; hier wird nichts gesucht.
import { useState } from 'preact/hooks';
import { keys, get } from 'idb-keyval';
import type { Player } from '../engine/types';
import { teamName } from '../world/state';
import { useGame } from './store';
import { Icon } from './icons';
import { toast } from './components';
import { ownKey, setOwnImage, exportPortraits } from './portraits';
import { PRESETS, buildPrompt, comfyCfg, comfyPing, comfyRun, comfyUpload, styleTemplate, traitsText, type Traits } from '../world/comfy';

const DONE = 'bm-comfy-done-';
const traitsOf = (p: Player): Traits => { const v = localStorage.getItem(`bm-comfy-x-${ownKey(p)}`) ?? ''; try { const j = JSON.parse(v); if (j && typeof j === 'object') return j; } catch { /* Freitext */ } return v ? { free: v } : {}; };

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
    if (!list.length) { toast('Keine Spieler mit Referenzfoto (oder alle schon erzeugt). Foto im Spielerprofil über „Bild hochladen“ wählen.'); setBusy(''); return; }
    const wf = PRESETS.find(x => x.id === 'qwen-edit')!.wf;
    let ok = 0, fail = 0;
    for (const [i, p] of list.entries()) {
      if ((window as any).__bmBatchStop) break;
      setBusy(`${i + 1} von ${list.length}: ${p.firstName} ${p.lastName}`);
      try {
        const ref = await get(`bm-ref-${ownKey(p)}`) as Blob;
        const name = await comfyUpload(cfg, ref, `bm_${ownKey(p)}_1.png`);
        const team = p.teamId ? s.teams[p.teamId] : null;
        const prompt = [styleTemplate({ team: team ? teamName(team) : undefined, colors: team?.colors, jersey: p.jersey, ref: true, jerseyRef: false, heightCm: p.heightCm, weightKg: p.weightKg, pos: p.pos }), traitsText(traitsOf(p))].filter(Boolean).join(' ');
        const blob = await comfyRun(cfg, buildPrompt(wf, prompt, [name]), t => setBusy(`${i + 1} von ${list.length}: ${p.firstName} ${p.lastName} · ${t}`));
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
    <div class="small"><b>Alle auf einmal mit ComfyUI</b> <span class="muted">(Qwen Edit, nimmt das Referenzfoto jedes Spielers + neutrale Vorlage + seine Merkmale)</span></div>
    <div class="row wrap" style={{ gap: 12, marginTop: 8 }}>
      <select value={scope} onChange={e => setScope((e.target as HTMLSelectElement).value as any)}><option value="own">Mein Team</option><option value="all">Alle Spieler</option></select>
      <label class="small row" style={{ gap: 6 }}><input type="checkbox" checked={skip} onChange={e => setSkip((e.target as HTMLInputElement).checked)} /> Schon erzeugte überspringen</label>
      <label class="small row" style={{ gap: 6 }}><input type="checkbox" checked={toGame} onChange={e => setToGame((e.target as HTMLInputElement).checked)} /> Danach ins Spiel schreiben</label>
      <button class="btn primary" disabled={!!busy} onClick={run}><Icon n="play" /> {busy || 'Stapel starten'}</button>
      {busy && <button class="btn ghost" disabled={stop} onClick={() => { setStop(true); (window as any).__bmBatchStop = true; }}>{stop ? 'Stoppt nach diesem Bild …' : 'Anhalten'}</button>}
    </div>
    <div class="small muted" style={{ marginTop: 6 }}>Pro Spieler etwa 10–30 Sekunden auf deiner 4090. BM-Sync und ComfyUI müssen laufen. Referenzfotos wählst du im Spielerprofil („Bild hochladen“).</div>
  </div>;
}

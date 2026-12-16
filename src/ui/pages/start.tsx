import { LoadPackButton } from '../syncdialog';
import { getKit } from '../syncpack';
import { ov } from '../components';
import { dec } from '../../world/format';
import { STRICTNESS, type Strictness } from '../../world/board';
import { useEffect, useState } from 'preact/hooks';
import type { DbFile } from '../../world/create';
import { newGame, rankInLeague, expectationFor } from '../../world/create';
import type { GameState } from '../../world/state';
import { setState, saveGame, listSaves, loadGame, deleteSave, go, type SaveMeta } from '../store';
import { TeamBadge, toast, Seg } from '../components';
import type { Team } from '../../engine/types';
import { Icon } from '../icons';
import { PortraitSetup } from '../portrait-setup';
import { read2k, dbFrom2k } from '../../world/ext2k';
import { rememberRos } from '../export2k';
import { parseFdc, fdcYear, toB64, fromB64 } from '../../ros/fdc';

export function StartPage() {
  const [saves, setSaves] = useState<SaveMeta[]>([]);
  const [team, setTeam] = useState<string>('');
  const [gm, setGm] = useState('');
  const [strict, setStrict] = useState<Strictness>('normal');
  const [tutorial, setTutorial] = useState(true);
  const [db, setDb] = useState<DbFile | null>(null);
  const [ros, setRos] = useState<{ name: string; players: number; fa: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [rosBytes, setRosBytes] = useState<Uint8Array | null>(null);
  const [fdc, setFdc] = useState<Record<number, { name: string; n: number; b64: string }>>({});
  const [seed] = useState(() => Math.floor(Math.random() * 2 ** 31));
  const [preview, setPreview] = useState<GameState | null>(null);
  // Vorschau-Welt (gleicher Seed wie das spätere Spiel): Stärke, Ziel und Stars des gewählten Teams
  useEffect(() => { setPreview(null); if (!db) return; const t = setTimeout(() => { const first = db.teams[0]?.id; if (first) setPreview(newGame({ teamId: first, gmName: 'GM', db, seed })); }, 50); return () => clearTimeout(t); }, [db, seed]);
  useEffect(() => { listSaves().then(setSaves); }, []);
  const teams = db ? [...db.teams].sort((a, b) => (a.conf ?? '').localeCompare(b.conf ?? '') || (a.full ?? a.name).localeCompare(b.full ?? b.name)) : [];

  async function importRos(e: Event) {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (!f) return;
    useRos(new Uint8Array(await f.arrayBuffer()), f.name);
  }
  // Grundausstattung aus einem Sync-Paket: Roster und Draft-Klassen vorauswählen
  async function useKit(quiet = false) {
    const k = await getKit();
    if (!k) return;
    useRos(k.ros, k.rosName, quiet);
    const next: typeof fdc = {};
    for (const [y, b64] of Object.entries(k.fdc ?? {})) { try { next[+y] = { name: `Draft ${y} (Grundausstattung)`, n: parseFdc(fromB64(b64)).length, b64 }; } catch { /* kaputt: weglassen */ } }
    setFdc(next);
  }
  useEffect(() => { useKit(true); }, []);
  function useRos(bytes: Uint8Array, name: string, quiet = false) {
    const f = { name };
    try {
      const imp = read2k(bytes, f.name);
      setRosBytes(bytes);
      setDb(dbFrom2k(imp)); setTeam('');
      setRos({ name: f.name, players: Object.values(imp.teams).reduce((a, x) => a + x.length, 0), fa: imp.freeAgents.length });
      if (!quiet) toast('Kader geladen: ' + f.name);
    } catch (err) { toast('Keine gültige NBA-2K14-Kaderdatei: ' + (err as Error).message); }
  }

  async function importFdc(e: Event) {
    const files = Array.from((e.target as HTMLInputElement).files ?? []);
    const next = { ...fdc };
    for (const f of files) {
      try {
        const bytes = new Uint8Array(await f.arrayBuffer());
        const list = parseFdc(bytes);
        let y = fdcYear(f.name) ?? 2027;
        if (!fdcYear(f.name)) while (next[y]) y++;
        next[y] = { name: f.name, n: list.length, b64: toB64(bytes) };
      } catch (err) { toast(`${f.name}: ${(err as Error).message}`); }
    }
    setFdc(next);
    (e.target as HTMLInputElement).value = '';
  }

  async function start() {
    if (!team || !db) return;
    setBusy(true);
    await new Promise(r => setTimeout(r, 30));
    const years = Object.keys(fdc);
    const s = newGame({ teamId: team, gmName: gm.trim() || 'GM', db: years.length && db.ros2k ? { ...db, ros2k: { ...db.ros2k, fdc: Object.fromEntries(years.map(y => [y, fdc[+y].b64])) } } : db, seed, strict });
    s.settings.tutorial = tutorial;
    setState(s);
    await saveGame();
    if (rosBytes) await rememberRos(s, rosBytes);
    setBusy(false);
    go('/');
  }

  async function importSave(e: Event) {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (!f) return;
    try {
      const j = JSON.parse(await f.text());
      if (j.saveId && j.teams) { setState(j); await saveGame(); go('/'); }
      else toast('Unbekanntes Dateiformat');
    } catch { toast('Datei konnte nicht gelesen werden'); }
  }

  return <div class="start">
    <div class="logo" style={{ marginBottom: 24 }}>
      <div class="ball"><Icon n="ball" size={28} /></div>
      <div><h1 style={{ margin: 0, fontSize: 30 }}>2K14 Association Manager</h1><div class="muted">Du bist der General Manager deiner NBA-2K14-Liga. Der Manager führt die Saison, deine Spiele spielst du selbst.</div></div>
    </div>

    {saves.length > 0 && <section class="card" style={{ marginBottom: 20 }}>
      <div class="card-h"><h3>Weiterspielen</h3></div>
      <div class="grid g3">
        {saves.map(m => <div class="team-pick" style={{ justifyContent: 'space-between' }}>
          <button class="row" style={{ background: 'none', border: 0, cursor: 'pointer', textAlign: 'left', gap: 10, flex: 1 }} onClick={async () => { await loadGame(m.id); go('/'); }}>
            <svg class="tb" width={35} height={38} viewBox="0 0 100 110"><path d="M6 5H94V50C94 79 73 97 50 106C27 97 6 79 6 50Z" fill={m.colors[0]} stroke={m.colors[1]} stroke-width="6" /></svg>
            <div><b>{m.name}</b><div class="small muted">Saison {m.season - 1}/{String(m.season).slice(2)} · {m.date}</div></div>
          </button>
          <button class="btn sm ghost" title="Löschen" onClick={async () => { if (confirm(`Spielstand „${m.name}“ löschen?`)) { await deleteSave(m.id); setSaves(await listSaves()); } }}><Icon e="🗑" /></button>
        </div>)}
      </div>
    </section>}

    <section class="card">
      <div class="card-h"><h3>Karriere von einem anderen Gerät</h3></div>
      <div class="row wrap" style={{ gap: 12, alignItems: 'center' }}><LoadPackButton onKit={() => useKit()} /><span class="small muted">Sync-Paket (.bmsync) öffnen, das du am anderen Gerät über ⋯ → „Auf anderes Gerät (iPad)“ erstellt hast: entweder eine komplette Karriere oder nur die Grundausstattung (Roster, Draft-Klassen, Spielerbilder) für eine neue Karriere. Eine .ROS oder einen Mod-Ordner brauchst du dann nicht.</span></div>
    </section>

    <section class="card">
      <div class="card-h"><h3>Neue Association</h3><div class="spacer" />
        <label class="btn sm ghost"><Icon e="📂" /> Spielstand-Datei laden<input type="file" accept=".json" style={{ display: 'none' }} onChange={importSave} /></label>
      </div>
      <div class="muted small" style={{ marginBottom: 6 }}>1. Kaderdatei aus NBA 2K14 wählen</div>
      <div class="row wrap" style={{ marginBottom: 18, gap: 12 }}>
        <label class="btn primary"><Icon n="upload" /> .ROS-Datei wählen<input type="file" accept=".ROS,.ros" style={{ display: 'none' }} onChange={importRos} /></label>
        {ros ? <span class="small"><b>{ros.name}</b> · 30 Teams · {ros.players} Spieler im Kader · {ros.fa} Free Agents</span>
          : <span class="small muted">Kader, Verträge, Verletzungen und die 42 Ratings kommen aus deiner eigenen Datei, z. B. einer Association-Kaderdatei aus dem Saves-Ordner (%APPDATA%\2K Sports\NBA 2K14\Saves). Die Datei bleibt auf deinem Rechner und wird nur gelesen.</span>}
      </div>
      <div class="muted small" style={{ marginBottom: 6 }}>Optional: Draft-Klassen (.FDC), z. B. von KMTS</div>
      <div class="row wrap" style={{ marginBottom: 18, gap: 12 }}>
        <label class="btn"><Icon n="upload" /> Draft-Klassen wählen<input type="file" accept=".FDC,.fdc" multiple style={{ display: 'none' }} onChange={importFdc} /></label>
        {Object.keys(fdc).length ? <span class="small">{Object.keys(fdc).sort().map(y => <span style={{ marginRight: 12 }}><b>Draft {y}</b> · {fdc[+y].n} Talente <button class="btn sm ghost" title="Entfernen" onClick={() => { const n = { ...fdc }; delete n[+y]; setFdc(n); }}>×</button></span>)}</span>
          : <span class="small muted">Dann wählt der Manager im Draft die echten Talente aus deinen Dateien, sonst erzeugt er eigene. Mehrere Dateien auf einmal möglich, das Jahr kommt aus dem Dateinamen (z. B. „Draft 2027“). Gedraftete schreibt der Export auf freie Plätze der .ROS.</span>}
      </div>
      <div class="muted small" style={{ marginBottom: 6 }}>Optional: Spielerbilder aus deinem Mod-Ordner</div>
      <div style={{ marginBottom: 18 }}><PortraitSetup /></div>
      {db && <>
        <div class="muted small" style={{ marginBottom: 6 }}>2. Team wählen</div>
        <div class="grid g4" style={{ marginBottom: 18 }}>
          {teams.map(t => {
            const tt = { ...t, leagueId: t.league } as unknown as Team;
            return <button class={`team-pick ${team === t.id ? 'on' : ''}`} onClick={() => { setTeam(t.id); setTimeout(() => document.getElementById('start-go')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 50); }}>
              <TeamBadge t={tt} size={38} />
              <div><div style={{ fontWeight: 700 }}>{t.name}</div><div class="small muted">{t.city} · {t.conf === 'East' ? 'Osten' : 'Westen'} · {'●'.repeat(t.market)}<span class="dim">{'●'.repeat(5 - t.market)}</span></div></div>
            </button>;
          })}
        </div>
        {team && <TeamPreview s={preview} teamId={team} />}
        <div class="row wrap" id="start-go">
          <input type="text" placeholder="Dein Name als GM" value={gm} onInput={e => setGm((e.target as HTMLInputElement).value)} style={{ flex: '1 1 220px' }} />
          <label class="row small" style={{ gap: 6, flex: '0 1 auto' }} title={STRICTNESS[strict].desc}><Icon e="💼" /> Vorstand
            <select value={strict} onChange={e => setStrict((e.target as HTMLSelectElement).value as Strictness)}>{(Object.keys(STRICTNESS) as Strictness[]).map(k => <option value={k}>{STRICTNESS[k].label}</option>)}</select>
          </label>
          <label class="row small" style={{ gap: 6, flex: '0 1 auto' }} title="Zeigt am Anfang Schritt für Schritt, wo du was findest"><Icon n="help" /> Tutorial
            <Seg value={tutorial ? 'y' : 'n'} onChange={v => setTutorial(v === 'y')} options={[['y', 'Ja'], ['n', 'Nein']]} />
          </label>
          <button class="btn primary" style={{ minHeight: 48, fontSize: 16, padding: '0 26px' }} disabled={!team || busy} onClick={start}>{busy ? 'Erzeuge Welt…' : 'Los geht’s'}</button>
        </div>
        <p class="small muted" style={{ marginTop: 8 }}>Vorstand „{STRICTNESS[strict].label}“: {STRICTNESS[strict].desc}</p>
      </>}
      <p class="small dim" style={{ marginTop: 12 }}>Die 2K-Ratings werden auf die Werte des Managers umgerechnet. Diese Seite enthält keine Spielerdaten: Namen, Teams und Werte stammen allein aus deiner Datei. Punkte (●) = Marktgröße.</p>
    </section>
  </div>;
}

function TeamPreview({ s, teamId }: { s: GameState | null; teamId: string }) {
  if (!s || !s.teams[teamId]) return <div class="card muted small" style={{ marginBottom: 14 }}>Teamdaten werden geladen…</div>;
  const t = s.teams[teamId];
  const n = Object.values(s.teams).filter(x => x.leagueId === t.leagueId).length;
  const rank = rankInLeague(s, teamId);
  const ps = Object.values(s.players).filter(p => p.teamId === teamId && !p.youth).sort((a, b) => ov(b) - ov(a));
  const young = ps.slice(1).filter(p => s.season - p.born <= 22).sort((a, b) => b.hidden.potential - a.hidden.potential)[0];
  const diff = rank <= n * 0.25 ? ['Favorit', 'good'] : rank <= n * 0.6 ? ['Mittelfeld', ''] : ['Außenseiter', 'warn'];
  const lg = s.leagues[t.leagueId];
  const fmt = (v: number) => `${lg.currency}${v >= 1e6 ? dec((v / 1e6), 1) + ' Mio.' : Math.round(v / 1e3) + ' Tsd.'}`;
  return <div class="card team-preview" style={{ marginBottom: 14, borderColor: t.colors[0] }}>
    <div class="row wrap" style={{ gap: 18 }}>
      <div><div class="small muted">Kaderstärke</div><b>Rang {rank} von {n}</b> <span class={`pill ${diff[1]}`}>{diff[0]}</span></div>
      <div><div class="small muted">Vorstandsziel</div><b>{expectationFor(rank, n)}</b></div>
      <div><div class="small muted">Budget</div><b>{fmt(t.finances.budget)}</b></div>
      <div><div class="small muted">Star</div><b>{ps[0] ? `${ps[0].firstName[0]}. ${ps[0].lastName} (${ov(ps[0])}, ${ps[0].pos})` : '–'}</b></div>
      {young && <div><div class="small muted">Talent</div><b>{young.firstName[0]}. {young.lastName} ({s.season - young.born} J.)</b></div>}
    </div>
  </div>;
}

import { ov } from '../components';
import { teamName } from '../../world/state';
import { useState } from 'preact/hooks';
import { useGame, commit, go } from '../store';
import { Card, RB, toast, Seg } from '../components';
import type { DevType, Player, Pos, RatingKey } from '../../engine/types';
import { RATING_GROUPS, RATING_NAMES, DEV_TYPE_NAMES } from '../../engine/types';
import { refreshPlayer } from '../../engine/ratings';
import { generatePlayer } from '../../data/generate';
import { NAT_FLAGS } from '../../data/names';
import { Rng } from '../../engine/rng';
import { Icon } from '../icons';

export function EditorPage({ id }: { id?: string }) {
  const s = useGame();
  const [mode, setMode] = useState<'player' | 'team' | 'data'>(id ? 'player' : 'player');
  const [q, setQ] = useState('');
  const p = id ? s.players[id] : undefined;
  const matches = q.length >= 2 ? Object.values(s.players).filter(x => `${x.firstName} ${x.lastName}`.toLowerCase().includes(q.toLowerCase())).slice(0, 12) : [];
  return <div class="grid" style={{ gap: 14 }}>
    <div class="page-h"><h1>Editor</h1><div class="spacer" /><Seg value={mode} onChange={setMode} options={[['player', 'Spieler'], ['team', 'Teams'], ['data', 'Datenbank']]} /></div>
    {mode === 'player' && <>
      <Card>
        <div class="row wrap">
          <input type="text" placeholder="Spieler suchen…" value={q} onInput={e => setQ((e.target as HTMLInputElement).value)} style={{ flex: 1 }} />
          <button class="btn team" onClick={() => {
            const np = generatePlayer({ ovr: 60, age: 20, season: s.season, league: s.teams[s.userTeamId].leagueId }, new Rng(Date.now() % 1e9));
            np.custom = true; np.firstName = 'Neuer'; np.lastName = 'Spieler'; s.players[np.id] = np; np.history.push({ season: s.season, ovr: np.ovr, pot: np.hidden.potential, teamId: null });
            commit(); go(`/editor/${np.id}`);
          }}><Icon e="➕" /> Spieler erstellen</button>
        </div>
        {matches.map(m => <a class="list-item" href={`#/editor/${m.id}`} onClick={() => setQ('')}><RB v={ov(m)} size="sm" />{m.firstName} {m.lastName} <span class="small dim">{m.teamId ? s.teams[m.teamId].abbr : 'FA'}</span></a>)}
      </Card>
      {p ? <PlayerEditor p={p} /> : <div class="muted">Spieler suchen oder neu erstellen.</div>}
    </>}
    {mode === 'team' && <TeamEditor />}
    {mode === 'data' && <DataTools />}
  </div>;
}

function PlayerEditor({ p }: { p: Player }) {
  const s = useGame();
  const upd = (f: () => void) => { f(); refreshPlayer(p); commit(); };
  const num = (label: string, v: number, f: (n: number) => void, min = 0, max = 300) => <label class="small muted" style={{ display: 'flex', flexDirection: 'column' }}>{label}<input type="number" value={v} min={min} max={max} onChange={e => upd(() => f(+(e.target as HTMLInputElement).value))} /></label>;
  return <>
    <Card title={`${p.firstName} ${p.lastName}`} right={<span class="row">OVR <RB v={ov(p)} /> <span class="pos">{p.pos}</span><a class="btn sm" href={`#/player/${p.id}`}>Profil</a></span>}>
      <div class="grid g4">
        <label class="small muted" style={{ display: 'flex', flexDirection: 'column' }}>Vorname<input type="text" value={p.firstName} onChange={e => upd(() => { p.firstName = (e.target as HTMLInputElement).value; })} /></label>
        <label class="small muted" style={{ display: 'flex', flexDirection: 'column' }}>Nachname<input type="text" value={p.lastName} onChange={e => upd(() => { p.lastName = (e.target as HTMLInputElement).value; })} /></label>
        <label class="small muted" style={{ display: 'flex', flexDirection: 'column' }}>Nationalität<select value={p.nat} onChange={e => upd(() => { p.nat = (e.target as HTMLSelectElement).value; })}>{Object.keys(NAT_FLAGS).map(n => <option value={n}>{n}</option>)}</select></label>
        <label class="small muted" style={{ display: 'flex', flexDirection: 'column' }}>Team<select value={p.teamId ?? ''} onChange={e => upd(() => { const v = (e.target as HTMLSelectElement).value; p.teamId = v || null; if (v && !p.contract) p.contract = { salary: s.leagues[s.teams[v].leagueId].minSalary, expires: s.season + 1 }; if (!v) p.contract = null; })}>
          <option value="">Vereinslos</option>{Object.values(s.teams).map(t => <option value={t.id}>{t.leagueId} · {teamName(t)}</option>)}</select></label>
        {num('Geburtsjahr', p.born, n => { p.born = n; }, 1960, 2020)}
        {num('Größe (cm)', p.heightCm, n => { p.heightCm = n; }, 160, 235)}
        {num('Gewicht (kg)', p.weightKg, n => { p.weightKg = n; }, 60, 160)}
        {num('Spannweite (cm)', p.wingspanCm, n => { p.wingspanCm = n; }, 160, 250)}
        {num('Trikotnummer', p.jersey, n => { p.jersey = n; }, 0, 99)}
        {num('Potenzial (verdeckt)', p.hidden.potential, n => { p.hidden.potential = n; }, 1, 99)}
        <label class="small muted" style={{ display: 'flex', flexDirection: 'column' }}>Entwicklungstyp<select value={p.hidden.devType} onChange={e => upd(() => { p.hidden.devType = (e.target as HTMLSelectElement).value as DevType; })}>{Object.entries(DEV_TYPE_NAMES).map(([k, v]) => <option value={k}>{v}</option>)}</select></label>
        <label class="small muted" style={{ display: 'flex', flexDirection: 'column' }}>Wurfhand<select value={p.hand} onChange={e => upd(() => { p.hand = (e.target as HTMLSelectElement).value as 'L' | 'R'; })}><option value="R">Rechts</option><option value="L">Links</option></select></label>
      </div>
    </Card>
    <div class="grid g3">{RATING_GROUPS.map(g => <Card title={g.name}>
      {g.keys.map((k: RatingKey) => <div class="attr"><span class="small">{RATING_NAMES[k]}</span><RB v={p.ratings[k]} size="sm" />
        <input type="range" min={1} max={99} value={Math.round(p.ratings[k])} style={{ gridColumn: '1 / -1' }} onInput={e => upd(() => { p.ratings[k] = +(e.target as HTMLInputElement).value; })} /></div>)}
    </Card>)}
      <Card title="Persönlichkeit (verdeckt)">
        {(['professionalism', 'ambition', 'loyalty', 'temperament', 'ego', 'injuryProne', 'adaptability', 'determination', 'coachability'] as const).map(k => <div class="attr"><span class="small">{({ professionalism: 'Professionalität', ambition: 'Ehrgeiz', loyalty: 'Loyalität', temperament: 'Temperament', ego: 'Ego', injuryProne: 'Verletzungsanfälligkeit', adaptability: 'Anpassung', determination: 'Entschlossenheit', coachability: 'Coachability' })[k]}</span><RB v={p.hidden[k]} size="sm" />
          <input type="range" min={1} max={99} value={p.hidden[k]} style={{ gridColumn: '1 / -1' }} onInput={e => upd(() => { p.hidden[k] = +(e.target as HTMLInputElement).value; })} /></div>)}
      </Card>
    </div>
  </>;
}

function TeamEditor() {
  const s = useGame();
  const [tid, setTid] = useState(s.userTeamId);
  const t = s.teams[tid];
  const upd = (f: () => void) => { f(); commit(); };
  return <Card>
    <select value={tid} onChange={e => setTid((e.target as HTMLSelectElement).value)}>{Object.values(s.teams).map(x => <option value={x.id}>{x.leagueId} · {teamName(x)}</option>)}</select>
    <div class="grid g4" style={{ marginTop: 12 }}>
      {(['full', 'name', 'city', 'abbr', 'arena'] as const).map(k => <label class="small muted" style={{ display: 'flex', flexDirection: 'column' }}>{({ full: 'Voller Name', city: 'Stadt (für Reisen/Derbys)', name: 'Kurzname', abbr: 'Kürzel', arena: 'Halle' })[k]}<input type="text" value={t[k] ?? ''} placeholder={k === 'full' ? `${t.city} ${t.name}` : undefined} onChange={e => upd(() => { const v = (e.target as HTMLInputElement).value; (t as any)[k] = k === 'full' && !v.trim() ? undefined : v; })} /></label>)}
      <label class="small muted" style={{ display: 'flex', flexDirection: 'column' }}>Farbe 1<input type="color" value={t.colors[0]} onInput={e => upd(() => { t.colors = [(e.target as HTMLInputElement).value, t.colors[1]]; })} /></label>
      <label class="small muted" style={{ display: 'flex', flexDirection: 'column' }}>Farbe 2<input type="color" value={t.colors[1]} onInput={e => upd(() => { t.colors = [t.colors[0], (e.target as HTMLInputElement).value]; })} /></label>
    </div>
  </Card>;
}

function DataTools() {
  const s = useGame();
  function exportDb() {
    const db = {
      _info: 'Datenbank-Export (Teams + Spielernamen). Echte Namen nur privat verwenden.', version: 1,
      leagues: Object.values(s.leagues).map(({ ctx, champions, phase, playoffs, ...m }) => (void ctx, void champions, void phase, void playoffs, m)),
      teams: Object.values(s.teams).map(t => ({ id: t.id, league: t.leagueId, conf: t.conf, city: t.city, name: t.name, full: t.full, abbr: t.abbr, colors: t.colors, market: t.market, arena: t.arena })),
      names: Object.values(s.players).map(p => ({ id: p.id, firstName: p.firstName, lastName: p.lastName, nat: p.nat })),
    };
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(db, null, 1)], { type: 'application/json' })); a.download = 'basketball-manager-db.json'; a.click();
  }
  async function importNames(e: Event) {
    const f = (e.target as HTMLInputElement).files?.[0]; if (!f) return;
    const j = JSON.parse(await f.text());
    let n = 0;
    for (const t of j.teams ?? []) { const x = s.teams[t.id]; if (x) { Object.assign(x, { city: t.city, name: t.name, full: t.full, abbr: t.abbr, colors: t.colors, arena: t.arena }); n++; } }
    for (const r of j.names ?? []) { const p = s.players[r.id]; if (p) { p.firstName = r.firstName; p.lastName = r.lastName; if (r.nat) p.nat = r.nat; n++; } }
    commit(); toast(`${n} Einträge übernommen`);
  }
  return <Card title="Datenbank">
    <p class="small muted">Exportiere Team- und Spielernamen als Datei, bearbeite sie (z. B. mit echten Namen für private Nutzung) und importiere sie wieder. Die Daten bleiben getrennt vom Programmcode.</p>
    <div class="row wrap">
      <button class="btn" onClick={exportDb}><Icon e="⬇️" /> Namen/Teams exportieren</button>
      <label class="btn"><Icon e="⬆️" /> Namen/Teams importieren<input type="file" accept=".json" style={{ display: 'none' }} onChange={importNames} /></label>
    </div>
    <div class="small dim" style={{ marginTop: 8 }}>Hinweis: Die Seite ist per Cloudflare Access geschützt (nur du). Echte Namen bleiben privat, die Seite nicht öffentlich freigeben.</div>
    {void ({} as Pos)}
  </Card>;
}

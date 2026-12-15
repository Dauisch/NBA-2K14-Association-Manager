import { ov, potShown } from '../components';
import { dec } from '../../world/format';
import { useState } from 'preact/hooks';
import { useGame, go } from '../store';
import { Card, RB, Flag, TeamLink, heightStr } from '../components';
import type { Player, RatingKey } from '../../engine/types';
import { RATING_GROUPS, RATING_NAMES, POSITIONS } from '../../engine/types';
import { allPosRatings, archetype } from '../../engine/ratings';
import { estAttr, potRange } from '../../world/scouting';
import { advanced, playerTotals, teamTotals } from '../../world/advanced';
import { fmtMoney, type GameState } from '../../world/state';

function Picker({ s, onPick, exclude }: { s: GameState; onPick: (id: string) => void; exclude?: string }) {
  const [q, setQ] = useState('');
  const hits = q.length < 2 ? [] : Object.values(s.players)
    .filter(p => !p.retired && p.id !== exclude && `${p.firstName} ${p.lastName}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => ov(b) - ov(a)).slice(0, 8);
  const mine = Object.values(s.players).filter(p => p.teamId === s.userTeamId && p.id !== exclude && !p.youth).sort((a, b) => ov(b) - ov(a));
  return <div class="grid" style={{ gap: 8 }}>
    <input type="text" placeholder="Spieler suchen (Name)…" value={q} onInput={e => setQ((e.target as HTMLInputElement).value)} />
    {hits.map(p => <button class="list-item" style={{ textAlign: 'left' }} onClick={() => onPick(p.id)}><RB v={ov(p)} size="sm" /> <span class="pos">{p.pos}</span> {p.firstName} {p.lastName} <span class="spacer" /><span class="small muted">{p.teamId ? s.teams[p.teamId].abbr : 'FA'}</span></button>)}
    {!q && <><div class="small muted">Oder aus deinem Kader:</div><div class="row wrap" style={{ gap: 6 }}>{mine.map(p => <button class="btn sm" onClick={() => onPick(p.id)}>{p.pos} {p.lastName} {p.ovr}</button>)}</div></>}
  </div>;
}

export function ComparePage({ a, b }: { a?: string; b?: string }) {
  const s = useGame();
  const A = a ? s.players[a] : undefined, B = b ? s.players[b] : undefined;
  if (!A) return <div class="grid" style={{ gap: 14 }}><h1>Spielervergleich</h1><Card title="Ersten Spieler wählen"><Picker s={s} onPick={id => go(`/compare/${id}`)} /></Card></div>;
  if (!B) return <div class="grid" style={{ gap: 14 }}><h1>Spielervergleich</h1>
    <Card title={`${A.firstName} ${A.lastName} vergleichen mit …`}><Picker s={s} exclude={A.id} onPick={id => go(`/compare/${A.id}/${id}`)} /></Card></div>;

  const ps = [A, B];
  const cur = s.leagues[s.teams[s.userTeamId].leagueId].currency;
  const line = (p: Player) => {
    const t = playerTotals(p, { season: s.season, playoffs: false });
    const last = p.stats.filter(x => x.season === s.season && !x.playoffs).pop();
    const adv = advanced(t, last ? teamTotals(s, last.teamId, s.season, false) : undefined);
    const g = Math.max(1, t.gp);
    return { gp: t.gp, min: t.min / g, pts: t.pts / g, reb: (t.orb + t.drb) / g, ast: t.ast / g, stl: t.stl / g, blk: t.blk / g, tov: t.tov / g, ts: adv.ts, usg: adv.usg, gmsc: adv.gmsc, pm: adv.pm };
  };
  const L = ps.map(line);
  const pr = ps.map(allPosRatings);
  const pots = ps.map(p => potShown(s, p));

  /** Zeile mit zwei Werten; der bessere wird hervorgehoben. */
  const Row = ({ label, v, fmt = (x: number) => String(Math.round(x)), lowerBetter, rb }: { label: string; v: [number, number]; fmt?: (x: number) => string; lowerBetter?: boolean; rb?: boolean }) => {
    const d = v[0] - v[1];
    const win = Math.abs(d) < 1e-9 ? -1 : (d > 0) !== !!lowerBetter ? 0 : 1;
    const cell = (i: 0 | 1) => <div class={`cmp-v ${win === i ? 'win' : ''}`} style={{ justifyContent: i === 0 ? 'flex-end' : 'flex-start' }}>{rb ? <RB v={v[i]} size="sm" /> : <span class="num">{fmt(v[i])}</span>}</div>;
    const max = Math.max(Math.abs(v[0]), Math.abs(v[1]), 1e-9);
    return <div class="cmp-row">
      <div class="cmp-bar l"><i style={{ width: `${Math.max(0, v[0]) / max * 100}%` }} class={win === 0 ? 'win' : ''} /></div>
      {cell(0)}<div class="cmp-l">{label}</div>{cell(1)}
      <div class="cmp-bar"><i style={{ width: `${Math.max(0, v[1]) / max * 100}%` }} class={win === 1 ? 'win' : ''} /></div>
    </div>;
  };
  const f1 = (x: number) => dec(x, 1);

  return <div class="grid" style={{ gap: 14 }}>
    <div class="page-h"><h1>Spielervergleich</h1><div class="spacer" /><button class="btn" onClick={() => go(`/compare/${B.id}/${A.id}`)}>⇄ Tauschen</button></div>
    <div class="grid g2">{ps.map((p, i) => <div class="card row" style={{ gap: 12 }}>
      <RB v={ov(p)} size="lg" />
      <div style={{ minWidth: 0, flex: 1 }}>
        <a href={`#/player/${p.id}`} style={{ color: 'inherit', fontWeight: 700, fontSize: 18 }}><Flag nat={p.nat} /> {p.firstName} {p.lastName}</a>
        <div class="small muted"><span class="pos">{p.pos}</span> {s.season - p.born} J · {heightStr(p.heightCm)} · {archetype(p)}</div>
        <div class="small" style={{ marginTop: 4 }}>{p.teamId ? <TeamLink t={s.teams[p.teamId]} short /> : 'Free Agent'}{p.contract ? ` · ${fmtMoney(p.contract.salary, cur)} bis ${p.contract.expires}` : ''}</div>
      </div>
      <button class="btn sm ghost" title="Anderen Spieler wählen" onClick={() => go(i === 0 ? `/compare/${B.id}` : `/compare/${A.id}`)}>✕</button>
    </div>)}</div>

    <div class="grid g2">
      <Card title="Überblick">
        <Row label="OVR" v={[A.ovr, B.ovr]} rb />
        <Row label="Potenzial" v={[(pots[0][0] + pots[0][1]) / 2, (pots[1][0] + pots[1][1]) / 2]} fmt={x => String(Math.round(x))} />
        <Row label="Alter" v={[s.season - A.born, s.season - B.born]} lowerBetter />
        <Row label="Größe (cm)" v={[A.heightCm, B.heightCm]} />
        <Row label="Spannweite" v={[A.wingspanCm, B.wingspanCm]} />
        {POSITIONS.map(pos => <Row label={pos} v={[pr[0][pos], pr[1][pos]]} rb />)}
      </Card>
      <Card title={`Saison ${s.season - 1}/${String(s.season).slice(2)} (Hauptrunde)`}>
        {L[0].gp + L[1].gp === 0 ? <div class="muted">Noch keine Spiele in dieser Saison.</div> : <>
          <Row label="Spiele" v={[L[0].gp, L[1].gp]} />
          <Row label="Minuten" v={[L[0].min, L[1].min]} fmt={f1} />
          <Row label="Punkte" v={[L[0].pts, L[1].pts]} fmt={f1} />
          <Row label="Rebounds" v={[L[0].reb, L[1].reb]} fmt={f1} />
          <Row label="Assists" v={[L[0].ast, L[1].ast]} fmt={f1} />
          <Row label="Steals" v={[L[0].stl, L[1].stl]} fmt={f1} />
          <Row label="Blocks" v={[L[0].blk, L[1].blk]} fmt={f1} />
          <Row label="Ballverluste" v={[L[0].tov, L[1].tov]} fmt={f1} lowerBetter />
          <Row label="TS%" v={[L[0].ts, L[1].ts]} fmt={f1} />
          <Row label="USG%" v={[L[0].usg, L[1].usg]} fmt={f1} />
          <Row label="Game Score" v={[L[0].gmsc, L[1].gmsc]} fmt={f1} />
          <Row label="+/-" v={[L[0].pm, L[1].pm]} fmt={f1} />
        </>}
      </Card>
      {RATING_GROUPS.map(g => <Card title={g.name}>
        {g.keys.map((k: RatingKey) => <Row label={RATING_NAMES[k]} v={[estAttr(s, A, A.ratings[k], k), estAttr(s, B, B.ratings[k], k)]} rb />)}
      </Card>)}
    </div>
    <div class="small dim">Bei fremden Spielern sind Attribute Scouting-Schätzungen. Grün markiert den besseren Wert.</div>
  </div>;
}

import { ov } from '../components';
import { potShown } from '../components';
// Fantasy-Draft: alle Spieler der Liga im Pool, Schlangen-Reihenfolge, KI wählt bis du dran bist.
import { useState } from 'preact/hooks';
import { useGame, commit, go } from '../store';
import { Card, Seg, Table, TeamLink, PlayerLink, toast } from '../components';
import { onClock, picksUntilUser, available, blockReason, draftPlayer, autoDraft } from '../../world/fantasy';
import { potRange } from '../../world/scouting';
import { fmtMoney, teamPlayers } from '../../world/state';
import { payroll, apron2 } from '../../world/manage';
import type { Player } from '../../engine/types';
import { Icon } from '../icons';

const POS = ['PG', 'SG', 'SF', 'PF', 'C'] as const;

export function FantasyPage() {
  const s = useGame();
  const f = s.fantasy;
  const [pos, setPos] = useState<string>('all');
  if (!f) return <Card title="Fantasy-Draft"><div class="muted">Dieser Spielstand hat keinen Fantasy-Draft.</div></Card>;
  const me = s.userTeamId, lg = s.leagues[f.league], cur = lg.currency;
  const n = f.order.length, total = n * f.rounds;
  const clock = onClock(s);
  const mineTurn = clock === me;
  const until = picksUntilUser(s);
  const mine = teamPlayers(s, me).filter(p => !p.youth).sort((a, b) => ov(b) - ov(a));
  const pay = payroll(s, me);
  const limit = lg.id === 'NBA' ? apron2(s) : s.teams[me].finances.budget;
  const rows = available(s).filter(p => pos === 'all' || p.pos === pos);
  const posCount = (p: string) => mine.filter(x => x.pos === p).length;
  const pick = (p: Player) => { if (draftPlayer(s, me, p.id)) { autoDraft(s); commit(true); } else toast(blockReason(s, me, p) || 'Gerade nicht möglich'); };
  if (f.done) return <div class="grid" style={{ gap: 14 }}>
    <div class="page-h"><h1>Fantasy-Draft abgeschlossen</h1></div>
    <Card title="Dein Kader">
      <MyList s={s} ps={mine} cur={cur} />
      <div class="row" style={{ gap: 8, marginTop: 12 }}><button class="btn primary" onClick={() => go('/')}>Zur Saison <Icon e="▶" /></button><a class="btn" href="#/roster">Kader & Rollen</a></div>
    </Card>
  </div>;
  return <div class="grid" style={{ gap: 14 }}>
    <div class="page-h"><h1>Fantasy-Draft</h1><div class="spacer" />
      <span class="pill">Runde {Math.floor(f.idx / n) + 1}/{f.rounds} · Pick {f.idx + 1}/{total}</span>
    </div>
    <div class="grid g3">
      <div class="tile"><span class="muted small">Am Zug</span><span class={`big ${mineTurn ? 'good' : ''}`} style={{ fontSize: 18 }}>{mineTurn ? 'Du bist dran!' : clock ? <TeamLink t={s.teams[clock]} /> : '–'}</span>
        <span class="small dim">{mineTurn ? 'Wähle einen Spieler aus der Liste' : until !== null ? `Dein nächster Pick in ${until} Picks` : 'Du hast keine Picks mehr'}</span></div>
      <div class="tile"><span class="muted small">Dein Kader</span><span class="big">{mine.length}/{f.rounds}</span><span class="small dim">{POS.map(p => `${p} ${posCount(p)}`).join(' · ')}</span></div>
      <div class="tile"><span class="muted small">Gehälter</span><span class={`big ${pay > limit ? 'bad' : ''}`} style={{ fontSize: 18 }}>{fmtMoney(pay, cur)}</span><span class="small dim">{lg.id === 'NBA' ? `Zweite Schürze ${fmtMoney(limit, cur)}` : `Budget ${fmtMoney(limit, cur)}`}</span></div>
    </div>
    <div class="row" style={{ gap: 8, flexWrap: 'wrap' }}>
      {!mineTurn && <button class="btn primary" onClick={() => { autoDraft(s); commit(); }}>Bis zu meinem Pick <Icon e="▶" /></button>}
      <button class="btn" onClick={() => { autoDraft(s, true); commit(true); }}>Rest automatisch (auch meine Picks)</button>
      <span class="small dim" style={{ alignSelf: 'center' }}>Alle Spieler behalten ihre Verträge. Nicht gewählte Spieler werden Free Agents.</span>
    </div>
    <div class="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 420px), 1fr))', gap: 14 }}>
      <Card title={`Verfügbar (${available(s).length})`} right={<Seg value={pos} onChange={setPos} options={[['all', 'Alle'], ...POS.map(p => [p, p] as [string, string])]} />}>
        <Table rows={rows} initial={['ovr', -1]} limit={60} cols={[
          { key: 'go', label: '', get: () => 0, render: p => { const why = blockReason(s, me, p); return <button class="btn sm primary" disabled={!mineTurn || !!why} title={why} onClick={() => pick(p)}>Draften</button>; } },
          { key: 'name', label: 'Spieler', get: p => p.lastName, render: p => <PlayerLink p={p} /> },
          { key: 'pos', label: 'Pos', get: p => p.pos },
          { key: 'age', label: 'Alter', get: p => s.season - p.born, align: 'r' },
          { key: 'ovr', label: 'OVR', get: p => ov(p), align: 'r' },
          { key: 'pot', label: 'Pot', get: p => potShown(s, p)[1], render: p => { const r = potShown(s, p); return r[0] === r[1] ? r[0] : `${r[0]}–${r[1]}`; }, align: 'r' },
          { key: 'sal', label: 'Gehalt', get: p => p.contract?.salary ?? 0, render: p => fmtMoney(p.contract?.salary ?? 0, cur), align: 'r' },
          { key: 'exp', label: 'bis', get: p => p.contract?.expires ?? 0, align: 'r' },
        ]} />
      </Card>
      <div class="grid" style={{ gap: 14, alignContent: 'start' }}>
        <Card title="Dein Kader"><MyList s={s} ps={mine} cur={cur} /></Card>
        <Card title="Letzte Picks">
          <div class="grid small" style={{ gap: 4 }}>
            {f.picks.slice(-10).reverse().map((x, i) => { const p = s.players[x.player]; return <div class="row" style={{ gap: 6 }}>
              <span class="dim" style={{ minWidth: 30 }}>#{f.picks.length - i}</span><b style={{ minWidth: 40 }}>{s.teams[x.team].abbr}</b><span><a href={`#/player/${p.id}`}>{p.firstName} {p.lastName}</a> <span class="dim">{p.pos} · {p.ovr}</span></span>
            </div>; })}
            {!f.picks.length && <span class="dim">Noch keine Picks.</span>}
          </div>
        </Card>
      </div>
    </div>
  </div>;
}

function MyList({ s, ps, cur }: { s: ReturnType<typeof useGame>; ps: Player[]; cur: string }) {
  if (!ps.length) return <div class="dim small">Noch niemand gewählt.</div>;
  return <div class="grid small" style={{ gap: 4 }}>{ps.map(p => <div class="row" style={{ gap: 6 }}>
    <b style={{ minWidth: 28 }}>{p.pos}</b><span style={{ flex: 1 }}><PlayerLink p={p} /> <span class="dim">{s.season - p.born} J.</span></span><span>{ov(p)}</span><span class="dim" style={{ minWidth: 70, textAlign: 'right' }}>{fmtMoney(p.contract?.salary ?? 0, cur)}</span>
  </div>)}</div>;
}

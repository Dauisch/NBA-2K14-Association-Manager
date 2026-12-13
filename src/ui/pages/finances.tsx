import { namingOpen, namingOffers, acceptNaming } from '../../world/naming';

import { useGame, commit } from '../store';
import { Card, Seg } from '../components';
import { fmtMoney } from '../../world/state';
import { payroll, staffCost, ticketModel, BASE_TICKET, luxuryTax, taxLine, apron1, apron2, salaryFloor } from '../../world/manage';
import { FACILITIES, MAX_LEVEL, facilities, upgradeCost, upgradeFacility, facilityUpkeep, type FacilityKey } from '../../world/facilities';
import { toast } from '../components';
import { PRICE_STEPS, JERSEY_PRICE, CATERING_SPEND, starPower, priceDemand, jerseyTop, leagueJerseyTop } from '../../world/arena';
import { arenaCapacity } from '../../world/manage';
import { Icon } from '../icons';

export function FinancesPage() {
  const s = useGame();
  const t = s.teams[s.userTeamId];
  const lg = s.leagues[t.leagueId];
  const cur = lg.currency;
  const pay = payroll(s, t.id), staff = staffCost(s, t.id);
  const f = t.finances;
  const max = (lg.id === 'NBA' ? Math.max(lg.salaryCap * 1.45, pay * 1.05) : Math.max(f.budget * 1.15, pay * 1.05)) || 1;
  // Balkenfarbe nach Lage statt Vereinsfarbe (Rot nur, wenn es wirklich eng wird)
  const payCol = lg.id === 'NBA' ? (pay <= lg.salaryCap ? 'var(--good)' : pay <= lg.salaryCap * 1.215 ? 'var(--info)' : pay <= lg.salaryCap * 1.267 ? 'var(--warn)' : 'var(--bad)') : (pay <= f.budget * 0.95 ? 'var(--good)' : pay <= f.budget ? 'var(--warn)' : 'var(--bad)');
  return <div class="grid" style={{ gap: 14 }}>
    <div class="page-h"><h1>Finanzen</h1></div>
    <div class="grid g4">
      <div class="tile"><span class="muted small">Kontostand</span><span class={`big ${f.cash < 0 ? 'bad' : ''}`}>{fmtMoney(f.cash, cur)}</span></div>
      <div class="tile"><span class="muted small">Einnahmen (Saison)</span><span class="big good">{fmtMoney(f.revenue, cur)}</span></div>
      <div class="tile"><span class="muted small">Ausgaben (Saison)</span><span class="big bad">{fmtMoney(f.expenses, cur)}</span></div>
      <div class="tile"><span class="muted small">Fan-Stimmung</span><span class="big">{Math.round(t.fanMood)}%</span></div>
    </div>
    <Card title="Gehälter">
      <div style={{ position: 'relative', height: 34, background: '#ffffff10', borderRadius: 8, overflow: 'hidden' }}>
        <div style={{ position: 'absolute', inset: 0, width: `${pay / max * 100}%`, background: payCol, opacity: 0.85 }} />
        {t.leagueId === 'NBA' && [[lg.salaryCap, 'Cap'], [lg.salaryCap * 1.215, 'Tax'], [lg.salaryCap * 1.267, '1. Apron'], [lg.salaryCap * 1.344, '2. Apron']].map(([v, l], i) => <div style={{ position: 'absolute', left: `${(v as number) / max * 100}%`, top: 0, bottom: 0, borderLeft: '2px dashed #fff8' }}><span class="small" style={{ position: 'absolute', ...(i % 2 ? { bottom: 1 } : { top: 1 }), left: 3, whiteSpace: 'nowrap', fontSize: 11, background: '#000b', color: '#fff', padding: '0 4px', borderRadius: 4 }}>{l}</span></div>)}
        {t.leagueId !== 'NBA' && <div style={{ position: 'absolute', left: `${f.budget / max * 100}%`, top: 0, bottom: 0, borderLeft: '2px dashed #fff8' }}><span class="small" style={{ position: 'absolute', top: 8, left: 4 }}>Budget</span></div>}
      </div>
      <dl class="kv" style={{ marginTop: 12 }}>
        <dt>Spielergehälter</dt><dd class="num">{fmtMoney(pay, cur)}</dd>
        <dt>Staff</dt><dd class="num">{fmtMoney(staff, cur)}</dd>
        {t.leagueId === 'NBA' && <><dt>Tax-Linie / Aprons</dt><dd class="num small">{fmtMoney(taxLine(s), cur)} · {fmtMoney(apron1(s), cur)} · {fmtMoney(apron2(s), cur)}{payroll(s, t.id) > apron2(s) ? <span class="bad"> (über Second Apron)</span> : payroll(s, t.id) > apron1(s) ? <span class="warn"> (über First Apron)</span> : ''}</dd><dt>Salary Floor</dt><dd class="num small">{fmtMoney(salaryFloor(s), cur)}{payroll(s, t.id) < salaryFloor(s) ? <span class="warn"> (Fehlbetrag {fmtMoney(salaryFloor(s) - payroll(s, t.id), cur)} wird zum Saisonende fällig)</span> : ''}</dd><dt>Luxussteuer (Prognose)</dt><dd class={`num ${luxuryTax(s, t.id) ? 'bad' : 'good'}`}>{luxuryTax(s, t.id) ? fmtMoney(luxuryTax(s, t.id), cur) : 'keine'}</dd></>}
        <dt>{t.leagueId === 'NBA' ? 'Salary Cap' : 'Gehaltsbudget'}</dt><dd class="num">{fmtMoney(t.leagueId === 'NBA' ? lg.salaryCap : f.budget, cur)}</dd>
      </dl>
    </Card>
    <div class="grid g2">
      <Card title="Einnahmen & Ausgaben (laufende Saison)">
        {!f.breakdown ? <div class="muted">Die erste Monatsabrechnung kommt nach 30 Tagen.</div> : <dl class="kv">
          <dt><Icon e="🎟️" /> Tickets</dt><dd class="num good">{fmtMoney(f.breakdown.tickets, cur)}</dd>
          <dt><Icon e="📺" /> TV-Gelder</dt><dd class="num good">{fmtMoney(f.breakdown.tv, cur)}</dd>
          <dt><Icon e="🍿" /> Catering</dt><dd class="num good">{fmtMoney(f.breakdown.catering ?? 0, cur)}</dd>
          <dt><Icon e="👕" /> Fanartikel</dt><dd class="num good">{fmtMoney(f.breakdown.merch ?? 0, cur)}</dd>
          <dt><Icon e="🤝" /> Sponsoring</dt><dd class="num good">{fmtMoney(f.breakdown.sponsor, cur)}</dd>
          <dt><Icon e="👟" /> Spielergehälter</dt><dd class="num bad">−{fmtMoney(f.breakdown.salaries, cur)}</dd>
          <dt><Icon e="🧑‍💼" /> Staff</dt><dd class="num bad">−{fmtMoney(f.breakdown.staff, cur)}</dd>
          <dt><Icon e="🏟️" /> Betrieb</dt><dd class="num bad">−{fmtMoney(f.breakdown.ops, cur)}</dd>
          {!!f.breakdown.tax && <><dt><Icon e="🧾" /> Luxussteuer</dt><dd class="num bad">−{fmtMoney(f.breakdown.tax, cur)}</dd></>}
          <dt><b>Saldo</b></dt><dd class={`num ${f.revenue - f.expenses >= 0 ? 'good' : 'bad'}`}><b>{fmtMoney(f.revenue - f.expenses, cur)}</b></dd>
        </dl>}
        <div class="small dim" style={{ marginTop: 8 }}>Tickets, Catering, Fanartikel und Sponsoren steigen mit Siegen und Fan-Stimmung, Fanartikel zusätzlich mit Stars. TV-Gelder sind fest.</div>
      </Card>
      <Card title={`Ticketpreis · ${t.arena}`}>
        <div class="grid" style={{ gap: 6 }}>{[0.7, 0.85, 1, 1.2, 1.5].map(m => { const v = Math.round(BASE_TICKET[t.leagueId] * m); const tm = ticketModel({ ...t, finances: { ...f, ticketPrice: v } }); return <button class={`choice ${f.ticketPrice === v ? 'sel' : ''}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }} onClick={() => { f.ticketPrice = v; commit(); }}>
          <b style={{ width: 60 }}>{cur}{v}</b><div class="bar" style={{ flex: 1 }}><i style={{ width: `${tm.attendance * 100}%`, background: tm.attendance >= 0.99 ? 'var(--good)' : 'var(--accent)' }} /></div>
          <span class="small" style={{ width: 92, textAlign: 'right' }}>{Math.round(tm.attendance * 100)}% voll</span><span class={`small ${tm.factor >= 1 ? 'good' : 'bad'}`} style={{ width: 70, textAlign: 'right' }}>{tm.factor >= 1 ? '+' : ''}{Math.round((tm.factor - 1) * 100)}%</span>
        </button>; })}</div>
        <div class="small dim" style={{ marginTop: 8 }}>Rechts: Ticket-Einnahmen gegenüber dem Standardpreis. Teure Tickets kosten jeden Monat etwas Fan-Stimmung, günstige bringen welche.</div>
      </Card>
    </div>
    <ArenaCard />
    <NamingCard />
    <Card title="Einrichtungen">
      <div class="grid g2" style={{ gap: 10 }}>{(Object.keys(FACILITIES) as FacilityKey[]).map(k => { const lv = facilities(t)[k]; const cost = upgradeCost(t, k); const fi = FACILITIES[k]; return <div class="fac">
        <div class="row" style={{ justifyContent: 'space-between' }}><b class="row" style={{ gap: 6 }}><Icon e={fi.icon} /> {fi.name}</b><span class="stars">{'★'.repeat(lv)}<span class="dim">{'★'.repeat(MAX_LEVEL - lv)}</span></span></div>
        <div class="small muted">{fi.effect}{k === 'youth' && t.leagueId === 'NBA' ? ' – in der NBA ohne Wirkung' : ''}</div>
        {lv < MAX_LEVEL ? <button class="btn sm" disabled={f.cash < cost} onClick={() => { const e = upgradeFacility(s, k); if (e) toast(e); else { toast(`${fi.name} ausgebaut`); commit(); } }}><Icon e="⬆️" /> Ausbauen · {fmtMoney(cost, cur)}</button> : <span class="small good">Höchste Stufe</span>}
      </div>; })}</div>
      <div class="small dim" style={{ marginTop: 8 }}>Ausbau kostet einmalig vom Kontostand. Ausbauten über das Ausgangsniveau hinaus erhöhen die Betriebskosten (aktuell +{fmtMoney(facilityUpkeep(t) * 12, cur)} pro Jahr).</div>
    </Card>
  </div>;
}

function PriceRow({ v, sel, label, volume, factor, onClick }: { v: number; sel: boolean; label: string; volume: number; factor: number; onClick: () => void }) {
  return <button class={`choice ${sel ? 'sel' : ''}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }} onClick={onClick}>
    <b style={{ width: 70 }}>{label}</b><div class="bar" style={{ flex: 1 }}><i style={{ width: `${Math.min(1, volume / 1.4) * 100}%`, background: 'var(--accent)' }} /></div>
    <span class="small" style={{ width: 92, textAlign: 'right' }}>Absatz {Math.round(volume * 100)}%</span><span class={`small ${factor >= 1 ? 'good' : 'bad'}`} style={{ width: 60, textAlign: 'right' }}>{factor >= 1 ? '+' : ''}{Math.round((factor - 1) * 100)}%</span>
  </button>;
}

function ArenaCard() {
  const s = useGame();
  const t = s.teams[s.userTeamId]; const f = t.finances; const cur = s.leagues[t.leagueId].currency;
  const star = starPower(s, t); const att = ticketModel(t).attendance; const cap = arenaCapacity(t);
  const top = jerseyTop(s, t);
  const lgTop = leagueJerseyTop(s, t.leagueId, 10);
  return <div class="grid g2" style={{ alignItems: 'start' }}>
    <Card title="Fanartikel & Trikots">
      <div class="small muted" style={{ marginBottom: 8 }}>Star-Power deines Kaders: <b class={star >= 1.1 ? 'good' : star < 0.9 ? 'bad' : ''}>{Math.round(star * 100)}%</b> vom Ligaschnitt. Große Namen verkaufen Trikots, und je höher die Fan-Stimmung, desto weniger stören hohe Preise.</div>
      <div class="grid" style={{ gap: 6 }}>{PRICE_STEPS.map(m => { const d = priceDemand(m, t.fanMood, star, 'merch'); return <PriceRow v={m} sel={(f.merch ?? 1) === m} label={`${cur}${Math.round((JERSEY_PRICE[t.leagueId] ?? 90) * m)}`} volume={d.volume} factor={d.factor} onClick={() => { f.merch = m; commit(); }} />; })}</div>
      <div class="small dim" style={{ marginTop: 6 }}>Preis = Trikot, die übrigen Fanartikel ziehen mit. Rechts: Umsatz gegenüber Standardpreis.</div>
      <div style={{ marginTop: 10 }}><b class="small">Trikot-Bestseller (Saison)</b>
        {top.length ? top.map((x, i) => <div class="row small" style={{ justifyContent: 'space-between', padding: '3px 0', borderBottom: '1px solid var(--line)' }}><span>{i + 1}. <a href={`#/player/${x.p.id}`}>{x.p.firstName} {x.p.lastName}</a> <span class="muted">#{x.p.jersey}</span></span><span class="num">{x.units.toLocaleString('de-DE')} Stück</span></div>) : <div class="small muted">Die ersten Verkaufszahlen kommen mit der Monatsabrechnung.</div>}
      </div>
    </Card>
    <div class="grid" style={{ gap: 14 }}>
    <Card title={`Catering · ${cap.toLocaleString('de-DE')} Plätze, ${Math.round(att * 100)}% Auslastung`}>
      <div class="small muted" style={{ marginBottom: 8 }}>Umsatz pro Zuschauer (Getränke, Essen). Je voller die Halle, desto mehr Catering-Umsatz. Teures Catering kostet Fan-Stimmung.</div>
      <div class="grid" style={{ gap: 6 }}>{PRICE_STEPS.map(m => { const d = priceDemand(m, t.fanMood, 1, 'catering'); return <PriceRow v={m} sel={(f.catering ?? 1) === m} label={`${cur}${Math.round((CATERING_SPEND[t.leagueId] ?? 12) * m)}`} volume={d.volume} factor={d.factor} onClick={() => { f.catering = m; commit(); }} />; })}</div>
      <div class="small dim" style={{ marginTop: 6 }}>Preisniveau pro Zuschauer und Spiel. Rechts: Umsatz gegenüber Standardpreis.</div>
    </Card>
    {lgTop.length > 0 && <Card title={`Meistverkaufte Trikots · ${s.leagues[t.leagueId].name}`}>
      {lgTop.map((x, i) => <div class="row small" style={{ justifyContent: 'space-between', padding: '3px 0', borderBottom: '1px solid var(--line)', fontWeight: x.team.id === t.id ? 700 : undefined }}><span>{i + 1}. <a href={`#/player/${x.p.id}`}>{x.p.firstName} {x.p.lastName}</a> <span class="muted">#{x.p.jersey} · <a href={`#/team/${x.team.id}`}>{x.team.abbr}</a></span></span><span class="num">{x.units.toLocaleString('de-DE')} Stück</span></div>)}
      <div class="small dim" style={{ marginTop: 6 }}>Ganze Liga, laufende Saison. Fett: deine Spieler.</div>
    </Card>}
    </div>
  </div>;
}

function NamingCard() {
  const s = useGame();
  const t = s.teams[s.userTeamId];
  const cur = s.leagues[t.leagueId].currency;
  const offers = namingOpen(s) ? namingOffers(s) : [];
  if (!t.naming && !offers.length) return null;
  return <Card title="Namensrechte der Halle">
    {t.naming && <div class="small">Aktuell: <b>{t.arena}</b> · {fmtMoney(t.naming.perYear, cur)} pro Saison bis {t.naming.until - 1}/{String(t.naming.until).slice(2)} (läuft im Bereich Sponsoren mit).</div>}
    {offers.length > 0 && <>
      <div class="small muted" style={{ marginBottom: 8 }}>Sponsoren bieten Geld für den Hallennamen. Kurze Laufzeit bringt mehr pro Jahr.{!t.namingHistory ? ' Beim ersten Verkauf murren die Traditionsfans (Fanstimmung −6).' : ''}</div>
      {offers.map(o => <div class="list-item"><b>{o.sponsor} Arena</b><span class="small muted">{o.years} Jahre</span><div class="spacer" /><span class="num">{fmtMoney(o.perYear, cur)} / Saison</span>
        <button class="btn sm team" onClick={() => { toast(acceptNaming(s, o)); commit(); }}>Annehmen</button></div>)}
    </>}
  </Card>;
}

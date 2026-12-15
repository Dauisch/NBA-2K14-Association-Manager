// Die 42 Werte eines Spielers, wie sie in NBA 2K14 stehen (nach der Entwicklung im Manager).
import type { Player } from '../engine/types';
import type { GameState } from '../world/state';
import { ratingsTo2k } from '../world/write2k';
import { RATING_KEYS } from '../ros/codec';
import { Card, RB } from './components';

const L: Record<string, string> = {
  SShtCls: 'Nahdistanz', SShtMed: 'Mitteldistanz', SSht3PT: 'Dreier', SShtFT: 'Freiwürfe', SShtInT: 'Wurf im Verkehr', SShtOfD: 'Wurf aus Dribbling',
  SLayUp: 'Korbleger', SLayUpStnd: 'Korbleger (Stand)', SLayUpSpin: 'Spin-Korbleger', SLayUpEuro: 'Euro-Step', SLayUpHop: 'Hop-Step', SRunner: 'Floater', SStpThru: 'Step-Through', SShtLoP: 'Alley-Oop',
  SDunk: 'Dunk (Anlauf)', SStdDunk: 'Dunk (Stand)', SOLowPost: 'Post-Angriff', SPstFdaway: 'Post-Fadeaway', SPstHook: 'Post-Hook',
  SBallHndl: 'Ballhandling', SOffHDrib: 'Schwache Hand', SBallSec: 'Ballsicherheit', SPass: 'Passen', SHands: 'Hände',
  SOnBallD: 'Verteidigung am Ball', SDLowPost: 'Post-Verteidigung', SSteal: 'Steals', SBlock: 'Blocks', SDAwar: 'Defensiv-IQ', SOAwar: 'Offensiv-IQ',
  SOReb: 'Off.-Rebound', SDReb: 'Def.-Rebound', SHustle: 'Einsatz', SSpeed: 'Tempo', SQuick: 'Schnelligkeit', SVertical: 'Sprungkraft', SStrength: 'Kraft', SStamina: 'Ausdauer',
  SDurab: 'Robustheit', SConsis: 'Konstanz', SEmotion: 'Emotion', SPOT: 'Potenzial',
};
const GROUPS: [string, string[]][] = [
  ['Wurf', ['SShtCls', 'SShtMed', 'SSht3PT', 'SShtFT', 'SShtInT', 'SShtOfD']],
  ['Abschluss', ['SLayUp', 'SLayUpStnd', 'SLayUpSpin', 'SLayUpEuro', 'SLayUpHop', 'SRunner', 'SStpThru', 'SShtLoP', 'SDunk', 'SStdDunk']],
  ['Post', ['SOLowPost', 'SPstFdaway', 'SPstHook']],
  ['Spielaufbau', ['SBallHndl', 'SOffHDrib', 'SBallSec', 'SPass', 'SHands']],
  ['Verteidigung', ['SOnBallD', 'SDLowPost', 'SSteal', 'SBlock', 'SDAwar', 'SOReb', 'SDReb']],
  ['Athletik', ['SSpeed', 'SQuick', 'SVertical', 'SStrength', 'SStamina', 'SHustle', 'SDurab']],
  ['Kopf', ['SOAwar', 'SConsis', 'SEmotion', 'SPOT']],
];

export function Ratings2kCard({ s, p }: { s: GameState; p: Player }) {
  if (!s.ext2k || !p.ext2k) return null;
  const r = ratingsTo2k(p, s.ext2k.map);
  const v = (k: string) => r[(RATING_KEYS as readonly string[]).indexOf(k)];
  return <Card title="Werte wie in NBA 2K14">
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: 14 }}>
      {GROUPS.map(([g, ks]) => <div>
        <div class="small muted" style={{ fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.4px', marginBottom: 4 }}>{g}</div>
        {ks.map(k => <div class="row small" style={{ justifyContent: 'space-between', padding: '2px 0' }}><span>{L[k] ?? k}</span><RB v={v(k)} size="sm" /></div>)}
      </div>)}
    </div>
  </Card>;
}

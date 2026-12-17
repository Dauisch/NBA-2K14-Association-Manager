// Lizenzfreie NBA-Ligahistorie (2017/18 bis 2025/26 — ab dem ersten Jahr, ab dem alle Meister- & Hauptaward-Gewinner noch aktiv in der .ROS sind).
// Keine echten Spieler- oder Teamnamen im Code: Teams werden über ihr Kürzel, Spieler über ihren Einweg-Hash erst lokal gegen die .ROS aufgelöst.
import type { GameState } from '../world/state';
import type { Player, Team } from '../engine/types';
import { factHash } from './player-facts';

type HashedWinner = [hash: string, teamAbbr: string];

interface RawSeasonHistory {
  season: number;
  champ: string;
  fmvp: HashedWinner;
  mvp: HashedWinner;
  dpoy: HashedWinner;
  roy: HashedWinner;
  smoy?: HashedWinner;
  mip?: HashedWinner;
}

export interface ResolvedWinner {
  award: string;
  player: Player | null;
  teamAbbr: string;
}

export interface ResolvedNbaSeason {
  season: number;
  champAbbr: string;
  champTeam: Team | null;
  awards: ResolvedWinner[];
}

const RAW_NBA_HISTORY: RawSeasonHistory[] = [
  {
    "season": 2018,
    "champ": "GSW",
    "fmvp": [
      "01nb5y61ez6hay",
      "GSW"
    ],
    "mvp": [
      "0pdg36n18id0wr",
      "HOU"
    ],
    "dpoy": [
      "015z87s0l7urn8",
      "UTA"
    ],
    "roy": [
      "00n41gy1fg4y5q",
      "PHI"
    ]
  },
  {
    "season": 2019,
    "champ": "TOR",
    "fmvp": [
      "02vey3i15qpd2i",
      "TOR"
    ],
    "mvp": [
      "0hwvgze0njy6ni",
      "MIL"
    ],
    "dpoy": [
      "015z87s0l7urn8",
      "UTA"
    ],
    "roy": [
      "1bjbstg112a2ag",
      "DAL"
    ],
    "mip": [
      "09gd8710ntpxk9",
      "TOR"
    ]
  },
  {
    "season": 2020,
    "champ": "LAL",
    "fmvp": [
      "1yoekwv0h6s0z7",
      "LAL"
    ],
    "mvp": [
      "0hwvgze0njy6ni",
      "MIL"
    ],
    "dpoy": [
      "0hwvgze0njy6ni",
      "MIL"
    ],
    "roy": [
      "18rr45r17gm7jv",
      "MEM"
    ],
    "mip": [
      "1k2arrp0x21e01",
      "NOP"
    ]
  },
  {
    "season": 2021,
    "champ": "MIL",
    "fmvp": [
      "0hwvgze0njy6ni",
      "MIL"
    ],
    "mvp": [
      "1ecohjt1ql7xlp",
      "DEN"
    ],
    "dpoy": [
      "015z87s0l7urn8",
      "UTA"
    ],
    "roy": [
      "045eor21efu3ci",
      "CHA"
    ],
    "smoy": [
      "02il06u1moq79u",
      "UTA"
    ],
    "mip": [
      "0pxlgct1v340s1",
      "NYK"
    ]
  },
  {
    "season": 2022,
    "champ": "GSW",
    "fmvp": [
      "1gr8pdp1utr57l",
      "GSW"
    ],
    "mvp": [
      "1ecohjt1ql7xlp",
      "DEN"
    ],
    "dpoy": [
      "1snu2yp09s8w1x",
      "BOS"
    ],
    "roy": [
      "1tv030z1woqz4n",
      "TOR"
    ],
    "smoy": [
      "0de0hbl0codrz9",
      "MIA"
    ],
    "mip": [
      "18rr45r17gm7jv",
      "MEM"
    ]
  },
  {
    "season": 2023,
    "champ": "DEN",
    "fmvp": [
      "1ecohjt1ql7xlp",
      "DEN"
    ],
    "mvp": [
      "1nenz9n1n62c47",
      "PHI"
    ],
    "dpoy": [
      "0aibkek06gjwrs",
      "MEM"
    ],
    "roy": [
      "0649itw1rjouc8",
      "ORL"
    ],
    "mip": [
      "0f1tf2y1vucreu",
      "UTA"
    ]
  },
  {
    "season": 2024,
    "champ": "BOS",
    "fmvp": [
      "09hie6i0uzk31q",
      "BOS"
    ],
    "mvp": [
      "1ecohjt1ql7xlp",
      "DEN"
    ],
    "dpoy": [
      "015z87s0l7urn8",
      "MIN"
    ],
    "roy": [
      "1337dhy0662x1u",
      "SAS"
    ],
    "smoy": [
      "030wys61jcqbv6",
      "MIN"
    ],
    "mip": [
      "19axsqr177c74f",
      "PHI"
    ]
  },
  {
    "season": 2025,
    "champ": "OKC",
    "fmvp": [
      "0n796ud1skh5dt",
      "OKC"
    ],
    "mvp": [
      "0n796ud1skh5dt",
      "OKC"
    ],
    "dpoy": [
      "11uorif0hvzlxn",
      "CLE"
    ],
    "roy": [
      "05r3wfk1ejgn30",
      "SAS"
    ],
    "smoy": [
      "1lmbgfz0hsbfhn",
      "BOS"
    ],
    "mip": [
      "1474osi1vhms9i",
      "ATL"
    ]
  },
  {
    "season": 2026,
    "champ": "NYK",
    "fmvp": [
      "1mpqrpy1svrvre",
      "NYK"
    ],
    "mvp": [
      "0n796ud1skh5dt",
      "OKC"
    ],
    "dpoy": [
      "1337dhy0662x1u",
      "SAS"
    ],
    "roy": [
      "1kpily41gwqkx4",
      "DAL"
    ],
    "smoy": [
      "00of9ov0gzcf57",
      "SAS"
    ],
    "mip": [
      "0glohzs002bg3w",
      "ATL"
    ]
  }
];

/** Löst die gehashte NBA-Historie (2017/18–2025/26) lokal anhand der importierten Spieler und Teams auf. */
export function resolveNbaHistory(s: GameState): ResolvedNbaSeason[] {
  if (!s.ext2k || !s.leagues.NBA) return [];
  const byHash = new Map<string, Player>();
  for (const p of Object.values(s.players)) {
    byHash.set(factHash(p.firstName, p.lastName, 0), p);
  }
  const byAbbr = new Map<string, Team>();
  for (const t of Object.values(s.teams)) {
    if (t.leagueId === 'NBA') byAbbr.set(t.abbr.toUpperCase(), t);
  }
  const pick = (award: string, hw?: HashedWinner): ResolvedWinner | null => {
    if (!hw) return null;
    const player = byHash.get(hw[0]) ?? null;
    return player ? { award, player, teamAbbr: hw[1] } : null;
  };
  return RAW_NBA_HISTORY.map(r => {
    const awards = [
      pick('Finals MVP', r.fmvp),
      pick('Most Valuable Player', r.mvp),
      pick('Defensive Player of the Year', r.dpoy),
      pick('Rookie of the Year', r.roy),
      pick('Sixth Man of the Year', r.smoy),
      pick('Most Improved Player', r.mip),
    ].filter((x): x is ResolvedWinner => !!x);
    return {
      season: r.season,
      champAbbr: r.champ,
      champTeam: byAbbr.get(r.champ) ?? null,
      awards,
    };
  });
}

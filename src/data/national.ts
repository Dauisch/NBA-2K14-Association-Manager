// Nationale Ligen der EuroLeague-Clubs (fiktive Vereine in echten Städten). Größe und Playoff-Format angelehnt an 2025/26.
// Die EuroLeague-Clubs spielen zusätzlich mit (Team.domestic), so wie Bayern in der BBL.
import type { LeagueId } from '../engine/types';
import type { LeagueMeta } from '../world/state';

export interface NationalDef {
  meta: LeagueMeta;
  /** Name, wie er bisher als Team.natLeague am EuroLeague-Club steht */
  natName: string;
  country: string; flag: string;
  /** Spielstärke-Basis (OVR der Kaderspieler) */
  base: number;
  /** Anzahl Doppelrunden (LKL spielt vier Runden) */
  cycles?: number;
  /** Playoff-Runden: Name und Best-of */
  rounds: [string, number][];
  /** neue Vereine: Stadt, Spitzname, Markt (1–5) */
  teams: [string, string, number][];
}

const meta = (id: LeagueId, name: string, games: number, minSalary: number, maxSalary: number, startMonth: number, startDay: number, level: number, playIn = false): LeagueMeta =>
  ({ id, name, ruleset: 'FIBA', currency: '€', games, playoffTeams: 8, playIn, seriesLen: 5, level, salaryCap: 0, minSalary, maxSalary, startMonth, startDay });

export const NATIONAL: NationalDef[] = [
  { meta: meta('ACB', 'Liga ACB', 34, 60000, 2000000, 10, 3, 0.72), natName: 'Liga ACB', country: 'Spanien', flag: '🇪🇸', base: 58,
    rounds: [['Viertelfinale', 3], ['Halbfinale', 5], ['Finale', 5]],
    teams: [['Málaga', 'Sonnenküste', 3], ['Las Palmas', 'Inselgiganten', 3], ['La Laguna', 'Vulkane', 2], ['Murcia', 'Huertanos', 2], ['Manresa', 'Bergleute', 1], ['Bilbao', 'Löwen', 3],
      ['Zaragoza', 'Ebro', 3], ['Badalona', 'Grüne Pinguine', 2], ['Granada', 'Alhambra', 2], ['Andorra', 'Pyrenäen', 1], ['Girona', 'Mauern', 2], ['Lugo', 'Römer', 1], ['Burgos', 'Kathedrale', 2], ['San Sebastián', 'Muscheln', 2]] },
  { meta: meta('BSL', 'Basketbol Süper Ligi', 30, 60000, 2000000, 10, 3, 0.7), natName: 'BSL (Türkei)', country: 'Türkei', flag: '🇹🇷', base: 57,
    rounds: [['Viertelfinale', 3], ['Halbfinale', 5], ['Finale', 5]],
    teams: [['Istanbul', 'Bosporus', 3], ['Ankara', 'Hauptstädter', 3], ['Izmir', 'Möwen', 3], ['Bursa', 'Seidenstraße', 2], ['Manisa', 'Weinberge', 1], ['Gaziantep', 'Pistazien', 2], ['Mersin', 'Zitronen', 2],
      ['Konya', 'Derwische', 2], ['Antalya', 'Riviera', 2], ['Samsun', 'Schwarzmeer', 1], ['Trabzon', 'Wellen', 2], ['Eskişehir', 'Meerschaum', 1], ['Kayseri', 'Vulkanstadt', 1], ['Sakarya', 'Grizzlys', 1]] },
  { meta: meta('GBL', 'Greek Basket League', 24, 40000, 1200000, 10, 3, 0.64), natName: 'GBL (Griechenland)', country: 'Griechenland', flag: '🇬🇷', base: 54,
    rounds: [['Viertelfinale', 3], ['Halbfinale', 3], ['Finale', 5]],
    teams: [['Athens', 'Löwen', 3], ['Thessaloniki', 'Türme', 3], ['Thessaloniki', 'Hafenkräne', 2], ['Peristeri', 'Falken', 2], ['Larissa', 'Thessalier', 1], ['Lavrio', 'Silberminen', 1],
      ['Patras', 'Karneval', 2], ['Heraklion', 'Minoer', 2], ['Rhodes', 'Kolosse', 1], ['Marousi', 'Olivenhaine', 1], ['Chalkida', 'Gezeiten', 1]] },
  { meta: meta('ABA', 'ABA-Liga', 34, 40000, 1200000, 9, 27, 0.66, true), natName: 'ABA-Liga', country: 'Adriatische Liga', flag: '🌊', base: 56,
    rounds: [['Viertelfinale', 3], ['Halbfinale', 3], ['Finale', 5]],
    teams: [['Belgrade', 'Mega', 3], ['Ljubljana', 'Drachen', 3], ['Zagreb', 'Blaue', 3], ['Split', 'Gelbe Welle', 2], ['Zadar', 'Sonnenuntergang', 2], ['Podgorica', 'Adler', 2], ['Bar', 'Seeleute', 1],
      ['Sarajevo', 'Füchse', 2], ['Skopje', 'Steinbrücke', 2], ['Laktaši', 'Wölfe', 1], ['Čačak', 'Kämpfer', 1], ['Novo Mesto', 'Krka', 1], ['Banja Luka', 'Festung', 1],
      ['Vienna', 'Donauwalzer', 2], ['Cluj-Napoca', 'Siebenbürger', 2]] },
  { meta: meta('LKL', 'LKL', 36, 30000, 800000, 9, 27, 0.6), natName: 'LKL (Litauen)', country: 'Litauen', flag: '🇱🇹', base: 53, cycles: 4,
    rounds: [['Viertelfinale', 3], ['Halbfinale', 5], ['Finale', 5]],
    teams: [['Vilnius', 'Ritter', 3], ['Vilnius', 'Wölfe', 2], ['Klaipėda', 'Bernstein', 2], ['Šiauliai', 'Sonnen', 1], ['Panevėžys', 'Flachs', 1], ['Alytus', 'Dzūkai', 1], ['Utena', 'Seen', 1], ['Jonava', 'Chemiker', 1], ['Kėdainiai', 'Gurken', 1]] },
  { meta: meta('LBA', 'Lega Basket Serie A', 30, 50000, 1500000, 9, 27, 0.68), natName: 'Lega A (Italien)', country: 'Italien', flag: '🇮🇹', base: 56,
    rounds: [['Viertelfinale', 5], ['Halbfinale', 5], ['Finale', 7]],
    teams: [['Venice', 'Lagune', 3], ['Brescia', 'Löwinnen', 2], ['Trento', 'Dolomiten', 2], ['Sassari', 'Sarden', 2], ['Tortona', 'Derthona', 1], ['Reggio Emilia', 'Parmesan', 2], ['Naples', 'Vesuv', 3],
      ['Treviso', 'Prosecco', 2], ['Varese', 'Gartenstadt', 2], ['Cremona', 'Geigenbauer', 1], ['Trapani', 'Salzgärten', 1], ['Udine', 'Friauler', 1], ['Cantù', 'Möbelbauer', 1], ['Trieste', 'Bora', 2]] },
  { meta: meta('LNB', 'LNB Élite', 30, 50000, 1200000, 9, 27, 0.66, true), natName: 'LNB Élite (Frankreich)', country: 'Frankreich', flag: '🇫🇷', base: 55,
    rounds: [['Viertelfinale', 3], ['Halbfinale', 5], ['Finale', 5]],
    teams: [['Nanterre', 'Vorstädter', 2], ['Strasbourg', 'Störche', 3], ['Dijon', 'Senf', 2], ['Le Mans', 'Rennfahrer', 2], ['Cholet', 'Taschentücher', 1], ['Limoges', 'Porzellan', 2], ['Bourg-en-Bresse', 'Hähne', 1],
      ['Le Portel', 'Fischer', 1], ['Gravelines', 'Leuchtturm', 1], ['Nancy', 'Distel', 2], ['Saint-Quentin', 'Weber', 1], ['Chalon', 'Saône', 1], ['Pau', 'Pyrenäenblick', 2]] },
  { meta: meta('ISR', 'Ligat Winner', 22, 50000, 1200000, 10, 3, 0.62, true), natName: 'Ligat Winner (Israel)', country: 'Israel', flag: '🇮🇱', base: 53,
    rounds: [['Viertelfinale', 3], ['Halbfinale', 3], ['Finale', 5]],
    teams: [['Jerusalem', 'Altstadt', 3], ['Holon', 'Dünen', 2], ['Haifa', 'Karmel', 2], ['Rishon LeZion', 'Pioniere', 2], ['Herzliya', 'Brandung', 1], ['Ramat Gan', 'Diamanten', 2], ['Gilboa', 'Galiläer', 1],
      ['Eilat', 'Korallen', 1], ['Netanya', 'Strandläufer', 1], ['Beersheba', 'Wüste', 1]] },
];

export const NATIONAL_IDS = NATIONAL.map(n => n.meta.id);
export const nationalDef = (id: string) => NATIONAL.find(n => n.meta.id === id);
export const isNational = (id: string) => NATIONAL_IDS.includes(id as LeagueId);

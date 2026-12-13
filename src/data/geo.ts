// Ungefähre Koordinaten (Breite, Länge) der Spielorte für Reisestrapazen. Städte ohne Eintrag zählen als Kurzstrecke.
export const GEO: Record<string, [number, number]> = {
  Atlanta: [33.75, -84.39], Boston: [42.36, -71.06], Brooklyn: [40.68, -73.94], Charlotte: [35.23, -80.84], Chicago: [41.88, -87.63],
  Cleveland: [41.5, -81.69], Dallas: [32.78, -96.8], Denver: [39.74, -104.99], Detroit: [42.33, -83.05], Houston: [29.76, -95.37],
  Indiana: [39.77, -86.16], 'Los Angeles': [34.05, -118.24], Memphis: [35.15, -90.05], Miami: [25.76, -80.19], Milwaukee: [43.04, -87.91],
  Minneapolis: [44.98, -93.27], 'New Orleans': [29.95, -90.07], 'New York': [40.75, -73.99], 'Oklahoma City': [35.47, -97.52], Orlando: [28.54, -81.38],
  Philadelphia: [39.95, -75.17], Phoenix: [33.45, -112.07], Portland: [45.52, -122.68], Sacramento: [38.58, -121.49], 'Salt Lake City': [40.76, -111.89],
  'San Antonio': [29.42, -98.49], 'San Francisco': [37.77, -122.42], Toronto: [43.65, -79.38], Washington: [38.91, -77.04],
  Athens: [37.98, 23.73], Piraeus: [37.94, 23.65], Barcelona: [41.39, 2.17], Madrid: [40.42, -3.7], Valencia: [39.47, -0.38], Vitoria: [42.85, -2.67],
  Belgrade: [44.79, 20.45], Bologna: [44.49, 11.34], Milan: [45.46, 9.19], Istanbul: [41.01, 28.98], Kaunas: [54.9, 23.9], Lyon: [45.76, 4.84],
  Paris: [48.86, 2.35], Monaco: [43.74, 7.42], Munich: [48.14, 11.58], Berlin: [52.52, 13.4], 'Tel Aviv': [32.09, 34.78], Dubai: [25.2, 55.27],
  Bamberg: [49.89, 10.89], Bonn: [50.74, 7.1], Braunschweig: [52.27, 10.52], Chemnitz: [50.83, 12.92], Frankfurt: [50.11, 8.68], Hamburg: [53.55, 9.99],
  Heidelberg: [49.4, 8.67], Jena: [50.93, 11.59], Ludwigsburg: [48.9, 9.19], Oldenburg: [53.14, 8.21], Rostock: [54.09, 12.1], Trier: [49.75, 6.64],
  Ulm: [48.4, 9.99], Vechta: [52.73, 8.29], 'Weißenfels': [51.2, 11.97], 'Würzburg': [49.79, 9.95],
};

export function distKm(a: string, b: string): number | null {
  const p = GEO[a], q = GEO[b];
  if (!p || !q) return null;
  const r = Math.PI / 180;
  const h = Math.sin((q[0] - p[0]) * r / 2) ** 2 + Math.cos(p[0] * r) * Math.cos(q[0] * r) * Math.sin((q[1] - p[1]) * r / 2) ** 2;
  return Math.round(2 * 6371 * Math.asin(Math.sqrt(h)));
}
/** Zeitzonen-Unterschied grob aus der Länge (15° = 1 Stunde). */
export function tzDiff(a: string, b: string): number {
  const p = GEO[a], q = GEO[b];
  if (!p || !q) return 0;
  return Math.abs(Math.round(p[1] / 15) - Math.round(q[1] / 15));
}

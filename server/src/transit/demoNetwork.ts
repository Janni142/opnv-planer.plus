/**
 * Demo-Netz für den Offline-/Fallback-Betrieb.
 *
 * Die Haltestellen und Linienverläufe orientieren sich am Hamburger Netz
 * (öffentlich bekannte Namen und Koordinaten), die Fahrpläne sind jedoch
 * **synthetisch erzeugt** und ausdrücklich keine echten Abfahrtszeiten.
 * Die API kennzeichnet Antworten aus dieser Quelle mit `"demo": true`,
 * damit die Oberfläche das eindeutig anzeigen kann.
 */
import type { TransitMode } from './types.js';

export interface DemoStop {
  id: string;
  name: string;
  lat: number;
  lon: number;
  platforms?: Record<string, string>;
}

export interface DemoLine {
  id: string;
  line: string;
  name: string;
  mode: TransitMode;
  operator: string;
  /** Haltestellen-IDs in Fahrtrichtung */
  stops: string[];
  /** Fahrzeit in Minuten zwischen aufeinanderfolgenden Halten */
  hops: number[];
  /** Taktzeiten je Zeitband: [abStunde, bisStunde, Takt in Minuten] */
  headways: [number, number, number][];
  /** Minute im Takt, ab der die erste Fahrt startet (Versatz) */
  offset: number;
  /** Nur an diesen Wochentagen (0 = Mo … 6 = So); undefined = täglich */
  weekdays?: number[];
  color: string;
}

export const DEMO_REGION = 'Demo-Netz Hamburg';

export const demoStops: DemoStop[] = [
  { id: 'de:demo:hbf', name: 'Hamburg Hauptbahnhof', lat: 53.5528, lon: 10.0068 },
  { id: 'de:demo:jungfernstieg', name: 'Jungfernstieg', lat: 53.5535, lon: 9.9937 },
  { id: 'de:demo:rathaus', name: 'Rathausmarkt', lat: 53.5503, lon: 9.9925 },
  { id: 'de:demo:landungsbruecken', name: 'Landungsbrücken', lat: 53.5459, lon: 9.969 },
  { id: 'de:demo:stpauli', name: 'St. Pauli', lat: 53.5504, lon: 9.97 },
  { id: 'de:demo:altona', name: 'Bahnhof Altona', lat: 53.5522, lon: 9.9351 },
  { id: 'de:demo:sternschanze', name: 'Sternschanze', lat: 53.5622, lon: 9.9646 },
  { id: 'de:demo:schlump', name: 'Schlump', lat: 53.568, lon: 9.97 },
  { id: 'de:demo:hoheluftbruecke', name: 'Hoheluftbrücke', lat: 53.58, lon: 9.975 },
  { id: 'de:demo:eppendorferbaum', name: 'Eppendorfer Baum', lat: 53.582, lon: 9.984 },
  { id: 'de:demo:kellinghusen', name: 'Kellinghusenstraße', lat: 53.5866, lon: 9.993 },
  { id: 'de:demo:winterhude', name: 'Winterhuder Markt', lat: 53.59, lon: 10.0 },
  { id: 'de:demo:barmbek', name: 'Barmbek', lat: 53.5866, lon: 10.0446 },
  { id: 'de:demo:mundsburg', name: 'Mundsburg', lat: 53.569, lon: 10.025 },
  { id: 'de:demo:berlinertor', name: 'Berliner Tor', lat: 53.5537, lon: 10.0264 },
  { id: 'de:demo:wandsbek', name: 'Wandsbek Markt', lat: 53.5726, lon: 10.068 },
  { id: 'de:demo:farmsen', name: 'Farmsen', lat: 53.606, lon: 10.112 },
  { id: 'de:demo:billstedt', name: 'Billstedt', lat: 53.54, lon: 10.1 },
  { id: 'de:demo:ohlsdorf', name: 'Ohlsdorf', lat: 53.621, lon: 10.033 },
  { id: 'de:demo:poppenbuettel', name: 'Poppenbüttel', lat: 53.657, lon: 10.087 },
  { id: 'de:demo:airport', name: 'Hamburg Airport', lat: 53.63, lon: 10.006 },
  { id: 'de:demo:niendorf', name: 'Niendorf Markt', lat: 53.618, lon: 9.95 },
  { id: 'de:demo:elbgaustrasse', name: 'Elbgaustraße', lat: 53.594, lon: 9.893 },
  { id: 'de:demo:blankenese', name: 'Blankenese', lat: 53.558, lon: 9.809 },
  { id: 'de:demo:wedel', name: 'Wedel', lat: 53.582, lon: 9.701 },
  { id: 'de:demo:harburg', name: 'Hamburg-Harburg', lat: 53.456, lon: 9.991 },
  { id: 'de:demo:harburgrathaus', name: 'Harburg Rathaus', lat: 53.46, lon: 9.98 },
  { id: 'de:demo:bergedorf', name: 'Bergedorf', lat: 53.489, lon: 10.208 },
  { id: 'de:demo:hammerkirche', name: 'Hammer Kirche', lat: 53.5546, lon: 10.0555 },
  { id: 'de:demo:horn', name: 'Horner Rennbahn', lat: 53.5545, lon: 10.0784 },
  { id: 'de:demo:bramfeld', name: 'Bramfeld Dorfplatz', lat: 53.6069, lon: 10.0731 },
  { id: 'de:demo:steilshoop', name: 'Steilshoop', lat: 53.6113, lon: 10.0539 },
  { id: 'de:demo:uniklinik', name: 'UKE Eppendorf', lat: 53.5896, lon: 9.9741 },
  { id: 'de:demo:messe', name: 'Messehallen', lat: 53.5588, lon: 9.9776 },
  { id: 'de:demo:hafencity', name: 'HafenCity Universität', lat: 53.5417, lon: 10.0, },
  { id: 'de:demo:elbbruecken', name: 'Elbbrücken', lat: 53.5352, lon: 10.0257 },
];

export const demoLines: DemoLine[] = [
  {
    id: 'S1',
    line: 'S1',
    name: 'S-Bahn S1',
    mode: 'suburban',
    operator: 'S-Bahn Hamburg (Demo)',
    stops: [
      'de:demo:wedel',
      'de:demo:blankenese',
      'de:demo:altona',
      'de:demo:landungsbruecken',
      'de:demo:jungfernstieg',
      'de:demo:hbf',
      'de:demo:ohlsdorf',
      'de:demo:airport',
    ],
    hops: [11, 9, 6, 4, 3, 12, 7],
    headways: [
      [5, 8, 10],
      [8, 19, 10],
      [19, 23, 20],
      [23, 5, 60],
    ],
    offset: 2,
    color: '#009a3d',
  },
  {
    id: 'S3',
    line: 'S3',
    name: 'S-Bahn S3',
    mode: 'suburban',
    operator: 'S-Bahn Hamburg (Demo)',
    stops: [
      'de:demo:elbgaustrasse',
      'de:demo:altona',
      'de:demo:landungsbruecken',
      'de:demo:jungfernstieg',
      'de:demo:hbf',
      'de:demo:berlinertor',
      'de:demo:harburg',
    ],
    hops: [10, 6, 4, 3, 3, 14],
    headways: [
      [5, 9, 10],
      [9, 20, 10],
      [20, 24, 20],
      [0, 5, 60],
    ],
    offset: 6,
    color: '#5c1e7a',
  },
  {
    id: 'S21',
    line: 'S21',
    name: 'S-Bahn S21',
    mode: 'suburban',
    operator: 'S-Bahn Hamburg (Demo)',
    stops: [
      'de:demo:elbgaustrasse',
      'de:demo:altona',
      'de:demo:jungfernstieg',
      'de:demo:hbf',
      'de:demo:berlinertor',
      'de:demo:bergedorf',
    ],
    hops: [10, 8, 3, 3, 16],
    headways: [
      [5, 20, 10],
      [20, 24, 20],
    ],
    offset: 4,
    color: '#00a5df',
  },
  {
    id: 'U1',
    line: 'U1',
    name: 'U-Bahn U1',
    mode: 'subway',
    operator: 'Hochbahn (Demo)',
    stops: [
      'de:demo:poppenbuettel',
      'de:demo:ohlsdorf',
      'de:demo:kellinghusen',
      'de:demo:jungfernstieg',
      'de:demo:hbf',
      'de:demo:wandsbek',
      'de:demo:farmsen',
    ],
    hops: [9, 8, 9, 3, 6, 9],
    headways: [
      [5, 9, 5],
      [9, 20, 5],
      [20, 24, 10],
      [0, 5, 20],
    ],
    offset: 1,
    color: '#0069b4',
  },
  {
    id: 'U2',
    line: 'U2',
    name: 'U-Bahn U2',
    mode: 'subway',
    operator: 'Hochbahn (Demo)',
    stops: [
      'de:demo:niendorf',
      'de:demo:schlump',
      'de:demo:messe',
      'de:demo:jungfernstieg',
      'de:demo:hbf',
      'de:demo:berlinertor',
      'de:demo:hammerkirche',
      'de:demo:horn',
      'de:demo:billstedt',
    ],
    hops: [13, 3, 2, 3, 3, 2, 3, 4],
    headways: [
      [5, 20, 5],
      [20, 24, 10],
      [0, 5, 20],
    ],
    offset: 3,
    color: '#e2001a',
  },
  {
    id: 'U3',
    line: 'U3',
    name: 'U-Bahn U3 (Ring)',
    mode: 'subway',
    operator: 'Hochbahn (Demo)',
    stops: [
      'de:demo:barmbek',
      'de:demo:mundsburg',
      'de:demo:hbf',
      'de:demo:rathaus',
      'de:demo:landungsbruecken',
      'de:demo:stpauli',
      'de:demo:sternschanze',
      'de:demo:schlump',
      'de:demo:hoheluftbruecke',
      'de:demo:eppendorferbaum',
      'de:demo:kellinghusen',
      'de:demo:barmbek',
    ],
    hops: [5, 6, 2, 3, 2, 3, 2, 3, 2, 2, 7],
    headways: [
      [5, 20, 5],
      [20, 24, 10],
      [0, 5, 20],
    ],
    offset: 0,
    color: '#f9b000',
  },
  {
    id: 'U4',
    line: 'U4',
    name: 'U-Bahn U4',
    mode: 'subway',
    operator: 'Hochbahn (Demo)',
    stops: [
      'de:demo:billstedt',
      'de:demo:horn',
      'de:demo:berlinertor',
      'de:demo:hbf',
      'de:demo:jungfernstieg',
      'de:demo:hafencity',
      'de:demo:elbbruecken',
    ],
    hops: [4, 5, 3, 3, 4, 3],
    headways: [
      [5, 20, 5],
      [20, 24, 10],
    ],
    offset: 7,
    color: '#00a5a0',
  },
  {
    id: 'M5',
    line: '5',
    name: 'MetroBus 5',
    mode: 'bus',
    operator: 'Hochbahn (Demo)',
    stops: [
      'de:demo:hbf',
      'de:demo:rathaus',
      'de:demo:messe',
      'de:demo:schlump',
      'de:demo:hoheluftbruecke',
      'de:demo:uniklinik',
      'de:demo:niendorf',
    ],
    hops: [4, 4, 5, 4, 4, 9],
    headways: [
      [5, 9, 4],
      [9, 20, 5],
      [20, 24, 10],
      [0, 5, 30],
    ],
    offset: 2,
    color: '#d4021d',
  },
  {
    id: 'M6',
    line: '6',
    name: 'MetroBus 6',
    mode: 'bus',
    operator: 'Hochbahn (Demo)',
    stops: [
      'de:demo:altona',
      'de:demo:sternschanze',
      'de:demo:schlump',
      'de:demo:eppendorferbaum',
      'de:demo:winterhude',
      'de:demo:barmbek',
    ],
    hops: [7, 4, 6, 5, 6],
    headways: [
      [5, 20, 5],
      [20, 24, 10],
    ],
    offset: 5,
    color: '#d4021d',
  },
  {
    id: 'B109',
    line: '109',
    name: 'Bus 109',
    mode: 'bus',
    operator: 'Hochbahn (Demo)',
    stops: [
      'de:demo:hbf',
      'de:demo:berlinertor',
      'de:demo:mundsburg',
      'de:demo:winterhude',
      'de:demo:barmbek',
    ],
    hops: [5, 6, 7, 6],
    headways: [
      [6, 20, 10],
      [20, 23, 20],
    ],
    offset: 8,
    color: '#0069b4',
  },
  // -------------------------------------------------------------------------
  // Die beiden Linien, die abends durchgebunden werden (Community-Beispiel):
  // Linie 12 endet in Farmsen und fährt dort als Linie 34 weiter.
  // -------------------------------------------------------------------------
  {
    id: 'B12',
    line: '12',
    name: 'Bus 12',
    mode: 'bus',
    operator: 'Hochbahn (Demo)',
    stops: ['de:demo:wandsbek', 'de:demo:bramfeld', 'de:demo:steilshoop', 'de:demo:farmsen'],
    hops: [7, 5, 6],
    headways: [
      [5, 20, 10],
      [20, 24, 20],
    ],
    offset: 4,
    color: '#7a4f9e',
  },
  {
    id: 'B34',
    line: '34',
    name: 'Bus 34',
    mode: 'bus',
    operator: 'Hochbahn (Demo)',
    stops: ['de:demo:farmsen', 'de:demo:horn', 'de:demo:billstedt'],
    hops: [11, 6],
    headways: [
      [5, 20, 10],
      [20, 24, 20],
    ],
    // Versatz so gewählt, dass die 34 abends genau 4 Minuten nach Ankunft
    // der 12 in Farmsen abfährt – das ist die Durchbindung.
    offset: 6,
    color: '#7a4f9e',
  },
  {
    id: 'B234',
    line: '234',
    name: 'Bus 234',
    mode: 'bus',
    operator: 'VHH (Demo)',
    stops: ['de:demo:harburgrathaus', 'de:demo:harburg', 'de:demo:bergedorf'],
    hops: [5, 22],
    headways: [
      [5, 20, 20],
      [20, 23, 30],
    ],
    offset: 9,
    color: '#0069b4',
  },
  {
    id: 'N90',
    line: '609',
    name: 'NachtBus 609',
    mode: 'bus',
    operator: 'Hochbahn (Demo)',
    stops: [
      'de:demo:hbf',
      'de:demo:berlinertor',
      'de:demo:hammerkirche',
      'de:demo:horn',
      'de:demo:billstedt',
    ],
    hops: [5, 5, 4, 6],
    headways: [
      [0, 5, 30],
      [23, 24, 30],
    ],
    offset: 12,
    color: '#1b1b1b',
  },
];

/** Fußwege zwischen benachbarten Haltestellen (Sekunden werden gerundet). */
export const demoFootpaths: { from: string; to: string; minutes: number }[] = [
  { from: 'de:demo:jungfernstieg', to: 'de:demo:rathaus', minutes: 4 },
  { from: 'de:demo:landungsbruecken', to: 'de:demo:stpauli', minutes: 6 },
  { from: 'de:demo:schlump', to: 'de:demo:sternschanze', minutes: 8 },
  { from: 'de:demo:hoheluftbruecke', to: 'de:demo:eppendorferbaum', minutes: 7 },
  { from: 'de:demo:harburg', to: 'de:demo:harburgrathaus', minutes: 9 },
  { from: 'de:demo:kellinghusen', to: 'de:demo:uniklinik', minutes: 10 },
];

export const stopById = new Map(demoStops.map((s) => [s.id, s]));

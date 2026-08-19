import assert from 'node:assert/strict';
import { test } from 'node:test';
import { linkAppliesAt, normalizeLine, normalizeStopName, localParts } from './throughLinks.js';
import type { LineLinkRow } from './throughLinks.js';

function link(partial: Partial<LineLinkRow> = {}): LineLinkRow {
  return {
    id: 'lnk_test',
    from_line: '12',
    from_line_name: null,
    from_direction: 'Farmsen',
    to_line: '34',
    to_line_name: null,
    to_direction: 'Billstedt',
    stop_id: 'de:demo:farmsen',
    stop_name: 'Farmsen',
    operator: null,
    region: 'HVV',
    mode: 'bus',
    weekdays: '1111111',
    valid_from_time: '20:00',
    valid_to_time: '23:59',
    valid_from_date: null,
    valid_to_date: null,
    stay_seated: 1,
    vehicle_change: 0,
    same_platform: 1,
    layover_minutes: 4,
    ticket_note: null,
    note: '',
    status: 'verified',
    score: 4,
    confirm_count: 5,
    dispute_count: 1,
    created_by: null,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
    last_confirmed_at: null,
    source: 'community',
    source_url: null,
    ...partial,
  };
}

test('Liniennummern werden auf den Kern reduziert', () => {
  assert.equal(normalizeLine('Bus 12'), '12');
  assert.equal(normalizeLine('MetroBus 5'), '5');
  assert.equal(normalizeLine(' Linie  34 '), '34');
  assert.equal(normalizeLine('STR 2'), '2');
  assert.equal(normalizeLine('S1'), 's1');
  assert.equal(normalizeLine(null), '');
});

test('Haltestellennamen werden vergleichbar gemacht', () => {
  assert.equal(normalizeStopName('Hamburg Hauptbahnhof'), 'hamburg');
  assert.equal(normalizeStopName('Bahnhof Altona'), 'altona');
  assert.equal(normalizeStopName('Farmsen'), 'farmsen');
  assert.equal(normalizeStopName('Poppenbüttel'), 'poppenbuettel');
});

test('Zeitfenster gilt in Ortszeit des Netzes, nicht in Serverzeit', () => {
  // 18:30 UTC = 20:30 Ortszeit (Europe/Berlin, Sommerzeit) -> im Fenster
  assert.equal(linkAppliesAt(link(), new Date('2026-08-19T18:30:00Z')), true);
  // 12:00 UTC = 14:00 Ortszeit -> außerhalb
  assert.equal(linkAppliesAt(link(), new Date('2026-08-19T12:00:00Z')), false);
});

test('Fenster über Mitternacht funktioniert', () => {
  const nightLink = link({ valid_from_time: '23:00', valid_to_time: '04:00' });
  // 00:30 Ortszeit
  assert.equal(linkAppliesAt(nightLink, new Date('2026-08-18T22:30:00Z')), true);
  // 23:30 Ortszeit
  assert.equal(linkAppliesAt(nightLink, new Date('2026-08-19T21:30:00Z')), true);
  // 12:00 Ortszeit
  assert.equal(linkAppliesAt(nightLink, new Date('2026-08-19T10:00:00Z')), false);
});

test('Wochentagsmaske wird beachtet', () => {
  // 2026-08-19 ist ein Mittwoch (Index 2)
  const weekdayOnly = link({ weekdays: '1111100' });
  assert.equal(linkAppliesAt(weekdayOnly, new Date('2026-08-19T18:30:00Z')), true);
  // 2026-08-22 ist ein Samstag
  assert.equal(linkAppliesAt(weekdayOnly, new Date('2026-08-22T18:30:00Z')), false);

  const weekendOnly = link({ weekdays: '0000011' });
  assert.equal(linkAppliesAt(weekendOnly, new Date('2026-08-22T18:30:00Z')), true);
  assert.equal(linkAppliesAt(weekendOnly, new Date('2026-08-19T18:30:00Z')), false);
});

test('Gültigkeitszeitraum per Datum begrenzt', () => {
  const seasonal = link({ valid_from_date: '2026-09-01', valid_to_date: '2026-09-30' });
  assert.equal(linkAppliesAt(seasonal, new Date('2026-08-19T18:30:00Z')), false);
  assert.equal(linkAppliesAt(seasonal, new Date('2026-09-15T18:30:00Z')), true);
  assert.equal(linkAppliesAt(seasonal, new Date('2026-10-01T18:30:00Z')), false);
});

test('Ohne Zeitfenster gilt die Durchbindung ganztägig', () => {
  const allDay = link({ valid_from_time: null, valid_to_time: null });
  assert.equal(linkAppliesAt(allDay, new Date('2026-08-19T03:00:00Z')), true);
  assert.equal(linkAppliesAt(allDay, new Date('2026-08-19T15:00:00Z')), true);
});

test('localParts liefert Ortszeit', () => {
  const p = localParts(new Date('2026-08-19T18:30:00Z'));
  assert.equal(p.date, '2026-08-19');
  assert.equal(p.minutes, 20 * 60 + 30);
  assert.equal(p.weekday, 2); // Mittwoch
});

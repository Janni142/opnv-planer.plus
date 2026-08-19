import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generateTrips, haversineMeters, nearestStops, searchRoute } from './demoEngine.js';

const MIN = 60_000;

function at(iso: string) {
  return new Date(iso).getTime();
}

test('Fahrten werden im gewünschten Zeitfenster erzeugt', () => {
  const from = at('2026-08-19T18:00:00Z');
  const to = from + 60 * MIN;
  const trips = generateTrips(from, to);
  assert.ok(trips.length > 0, 'es sollten Fahrten erzeugt werden');
  for (const trip of trips) {
    const first = trip.stopTimes[0]!.departure;
    const last = trip.stopTimes.at(-1)!.arrival;
    assert.ok(last >= from - 5 * MIN && first <= to, 'Fahrt liegt im Fenster');
    assert.ok(trip.stopTimes.length >= 2);
    for (let i = 1; i < trip.stopTimes.length; i++) {
      assert.ok(
        trip.stopTimes[i]!.arrival > trip.stopTimes[i - 1]!.departure,
        'Zeiten steigen monoton',
      );
    }
  }
});

test('Fahrplan ist deterministisch', () => {
  const from = at('2026-08-19T18:00:00Z');
  const a = generateTrips(from, from + 30 * MIN).map((t) => t.tripId);
  const b = generateTrips(from, from + 30 * MIN).map((t) => t.tripId);
  assert.deepEqual(a, b);
});

test('Direktverbindung wird gefunden', () => {
  const start = at('2026-08-19T10:00:00Z');
  const trips = generateTrips(start - 10 * MIN, start + 120 * MIN);
  const plan = searchRoute(
    trips,
    [{ stopId: 'de:demo:hbf', time: start }],
    new Set(['de:demo:jungfernstieg']),
    { minTransferMinutes: 3, maxRounds: 3 },
  );
  assert.ok(plan, 'es sollte eine Verbindung geben');
  assert.equal(plan!.legs.length, 1, 'Hbf -> Jungfernstieg ist direkt');
  assert.ok(plan!.arrival > plan!.departure);
});

test('Umstiege halten die Mindestumsteigezeit ein', () => {
  const start = at('2026-08-19T10:00:00Z');
  const trips = generateTrips(start - 10 * MIN, start + 180 * MIN);
  const plan = searchRoute(
    trips,
    [{ stopId: 'de:demo:steilshoop', time: start }],
    new Set(['de:demo:billstedt']),
    { minTransferMinutes: 5, maxRounds: 4 },
  );
  assert.ok(plan);
  const legs = plan!.legs.filter((l) => l.type === 'transit');
  for (let i = 1; i < legs.length; i++) {
    const gap = (legs[i]!.departure - legs[i - 1]!.arrival) / MIN;
    const delay = legs[i - 1]!.trip?.delayMinutes ?? 0;
    assert.ok(gap >= 5 + delay, `Umstieg zu knapp: ${gap} min bei ${delay} min Verspätung`);
  }
});

test('Abends führt der Weg Steilshoop -> Billstedt über die durchgebundene 12/34', () => {
  const start = at('2026-08-19T18:15:00Z'); // 20:15 Ortszeit
  const trips = generateTrips(start - 10 * MIN, start + 180 * MIN);
  const plan = searchRoute(
    trips,
    [{ stopId: 'de:demo:steilshoop', time: start }],
    new Set(['de:demo:billstedt']),
    { minTransferMinutes: 3, maxRounds: 3 },
  );
  assert.ok(plan);
  const lines = plan!.legs.filter((l) => l.type === 'transit').map((l) => l.trip!.line);
  assert.ok(lines.includes('12'), `Linie 12 fehlt in ${lines.join(',')}`);
});

test('Entfernungsberechnung ist plausibel', () => {
  // Hauptbahnhof -> Jungfernstieg sind gut 900 m Luftlinie
  const d = haversineMeters([53.5528, 10.0068], [53.5535, 9.9937]);
  assert.ok(d > 700 && d < 1200, `unerwartete Distanz: ${d}`);
});

test('Nächstgelegene Haltestellen werden sortiert geliefert', () => {
  const near = nearestStops(53.5528, 10.0068, 3);
  assert.equal(near[0]!.stop.id, 'de:demo:hbf');
  assert.ok(near[0]!.distance <= near[1]!.distance);
});

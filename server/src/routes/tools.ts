/**
 * Zusatzwerkzeuge des Hubs: Tarif-Abschätzung, CO₂-Vergleich,
 * Umstiegs-Risiko und Netzinformationen.
 */
import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/index.js';
import { ah } from '../lib/http.js';
import { demoLines, demoStops } from '../transit/demoNetwork.js';

export const toolsRouter = Router();

// --- Tarif ----------------------------------------------------------------

const DEUTSCHLANDTICKET_EUR = 58;

const fareSchema = z.object({
  /** Fahrten pro Woche (hin und zurück zählt als 2) */
  tripsPerWeek: z.coerce.number().min(0).max(200).default(10),
  /** Preis einer Einzelfahrt in Euro */
  singleTicketEur: z.coerce.number().min(0).max(100).default(3.8),
  /** Preis einer Tageskarte, falls bekannt */
  dayTicketEur: z.coerce.number().min(0).max(200).optional(),
  /** Preis eines Monatstickets im Verbund */
  monthlyTicketEur: z.coerce.number().min(0).max(500).optional(),
  weeksPerMonth: z.coerce.number().min(1).max(5).default(4.3),
});

toolsRouter.get(
  '/fare',
  ah(async (req, res) => {
    const input = fareSchema.parse(req.query);
    const tripsPerMonth = input.tripsPerWeek * input.weeksPerMonth;
    const options = [
      {
        id: 'single',
        label: 'Einzelfahrscheine',
        monthlyEur: Math.round(tripsPerMonth * input.singleTicketEur * 100) / 100,
        detail: `${Math.round(tripsPerMonth)} Fahrten × ${input.singleTicketEur.toFixed(2)} €`,
      },
      {
        id: 'deutschlandticket',
        label: 'Deutschlandticket',
        monthlyEur: DEUTSCHLANDTICKET_EUR,
        detail: 'bundesweit gültig im Nah- und Regionalverkehr',
      },
    ];
    if (input.dayTicketEur) {
      const days = Math.ceil(tripsPerMonth / 2);
      options.push({
        id: 'day',
        label: 'Tageskarten',
        monthlyEur: Math.round(days * input.dayTicketEur * 100) / 100,
        detail: `${days} Tage × ${input.dayTicketEur.toFixed(2)} €`,
      });
    }
    if (input.monthlyTicketEur) {
      options.push({
        id: 'monthly',
        label: 'Verbund-Monatskarte',
        monthlyEur: input.monthlyTicketEur,
        detail: 'Abo im lokalen Verkehrsverbund',
      });
    }
    options.sort((a, b) => a.monthlyEur - b.monthlyEur);
    const cheapest = options[0]!;
    res.json({
      tripsPerMonth: Math.round(tripsPerMonth),
      options,
      recommendation: cheapest,
      savingsVsSingle: Math.round((options.find((o) => o.id === 'single')!.monthlyEur - cheapest.monthlyEur) * 100) / 100,
      note: 'Richtwerte – die tatsächlichen Tarife legt der jeweilige Verkehrsverbund fest.',
    });
  }),
);

// --- CO₂ ------------------------------------------------------------------

/** Gramm CO₂-Äquivalent pro Personenkilometer (Richtwerte Umweltbundesamt). */
const CO2_PER_KM: Record<string, number> = {
  walk: 0,
  bike: 0,
  bus: 83,
  tram: 62,
  subway: 62,
  suburban: 55,
  regional: 54,
  express: 32,
  ferry: 170,
  car: 154,
  plane: 214,
};

toolsRouter.get(
  '/co2',
  ah(async (req, res) => {
    const km = Math.max(0, Number(req.query.km ?? 0));
    const mode = String(req.query.mode ?? 'bus');
    const transitGrams = Math.round(km * (CO2_PER_KM[mode] ?? CO2_PER_KM.bus!));
    const carGrams = Math.round(km * CO2_PER_KM.car!);
    res.json({
      km,
      mode,
      transitGrams,
      carGrams,
      savedGrams: Math.max(0, carGrams - transitGrams),
      savedPercent: carGrams ? Math.round(((carGrams - transitGrams) / carGrams) * 100) : 0,
      reference: 'Richtwerte in g CO₂-Äquivalent pro Personenkilometer',
    });
  }),
);

// --- Umstiegs-Risiko ------------------------------------------------------

const riskSchema = z.object({
  /** geplante Umsteigezeit in Minuten */
  bufferMinutes: z.coerce.number().min(0).max(120),
  /** aktuelle Verspätung der ankommenden Fahrt */
  incomingDelay: z.coerce.number().min(0).max(180).default(0),
  /** typische Umsteigezeit am Halt (Wege) */
  walkMinutes: z.coerce.number().min(0).max(30).default(2),
  staySeated: z.coerce.boolean().default(false),
});

toolsRouter.get(
  '/transfer-risk',
  ah(async (req, res) => {
    const input = riskSchema.parse(req.query);
    if (input.staySeated) {
      res.json({
        level: 'none',
        label: 'Kein Umstieg nötig',
        remainingMinutes: null,
        advice: 'Durchbindung: du kannst sitzen bleiben, die Anschlussfahrt ist dasselbe Fahrzeug.',
      });
      return;
    }
    const remaining = input.bufferMinutes - input.incomingDelay - input.walkMinutes;
    let level: 'safe' | 'tight' | 'risky' | 'missed';
    let advice: string;
    if (remaining < 0) {
      level = 'missed';
      advice = 'Der Anschluss ist voraussichtlich weg – schau nach der nächsten Verbindung.';
    } else if (remaining < 2) {
      level = 'risky';
      advice = 'Sehr knapp. Vorne einsteigen und den kürzesten Weg zum Bahnsteig nehmen.';
    } else if (remaining < 5) {
      level = 'tight';
      advice = 'Machbar, aber ohne Umweg. Halte dich Richtung Ausgang bereit.';
    } else {
      level = 'safe';
      advice = 'Entspannt – genug Puffer für den Umstieg.';
    }
    res.json({ level, remainingMinutes: remaining, advice });
  }),
);

// --- Netzinformationen (Demo-Netz) ---------------------------------------

toolsRouter.get('/network', (_req, res) => {
  res.json({
    demo: true,
    note: 'Linienverläufe des mitgelieferten Demo-Netzes. Im Live-Betrieb liefern die Fahrplan-APIs die Daten.',
    stops: demoStops.map((s) => ({ id: s.id, name: s.name, lat: s.lat, lon: s.lon })),
    lines: demoLines.map((l) => ({
      id: l.id,
      line: l.line,
      name: l.name,
      mode: l.mode,
      operator: l.operator,
      color: l.color,
      stops: l.stops.map((id) => demoStops.find((s) => s.id === id)?.name ?? id),
    })),
  });
});

/** Haltestellen, die der Hub schon einmal gesehen hat – für Offline-Autocomplete. */
toolsRouter.get(
  '/known-stops',
  ah(async (req, res) => {
    const q = String(req.query.q ?? '').trim();
    const rows = q
      ? (db
          .prepare('SELECT * FROM known_stops WHERE name LIKE ? ORDER BY hit_count DESC LIMIT 10')
          .all(`%${q}%`) as any[])
      : (db.prepare('SELECT * FROM known_stops ORDER BY hit_count DESC LIMIT 10').all() as any[]);
    res.json({
      stops: rows.map((r) => ({
        id: r.id,
        name: r.name,
        lat: r.lat,
        lon: r.lon,
        type: 'stop',
        modes: JSON.parse(r.modes_json || '[]'),
      })),
    });
  }),
);

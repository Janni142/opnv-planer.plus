import type { TransitMode } from './types';

export function hhmm(iso?: string | null): string {
  if (!iso) return '--:--';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '--:--';
  return d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
}

export function dayLabel(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  const today = new Date();
  const tomorrow = new Date(today.getTime() + 86400_000);
  const same = (a: Date, b: Date) => a.toDateString() === b.toDateString();
  if (same(d, today)) return 'heute';
  if (same(d, tomorrow)) return 'morgen';
  return d.toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' });
}

export function duration(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes < 0) return '–';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  if (m === 0) return `${h} Std`;
  return `${h}:${String(m).padStart(2, '0')} Std`;
}

export function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.round(diff / 60000);
  if (min < 1) return 'gerade eben';
  if (min < 60) return `vor ${min} Min.`;
  const h = Math.round(min / 60);
  if (h < 24) return `vor ${h} Std.`;
  const d = Math.round(h / 24);
  if (d < 7) return `vor ${d} ${d === 1 ? 'Tag' : 'Tagen'}`;
  return new Date(iso).toLocaleDateString('de-DE', { day: '2-digit', month: 'short', year: 'numeric' });
}

/** Minuten bis zur Abfahrt, als "jetzt" / "in 4 min". */
export function countdown(iso?: string | null): string {
  if (!iso) return '';
  const min = Math.round((new Date(iso).getTime() - Date.now()) / 60000);
  if (min < -1) return `vor ${Math.abs(min)} min`;
  if (min <= 0) return 'jetzt';
  if (min === 1) return 'in 1 min';
  if (min < 60) return `in ${min} min`;
  return hhmm(iso);
}

export const modeLabels: Record<TransitMode, string> = {
  walk: 'Fußweg',
  bike: 'Rad',
  car: 'Auto',
  bus: 'Bus',
  tram: 'Straßenbahn',
  subway: 'U-Bahn',
  suburban: 'S-Bahn',
  regional: 'Regionalzug',
  express: 'Fernverkehr',
  ferry: 'Fähre',
  cablecar: 'Seilbahn',
  taxi: 'Rufbus / Taxi',
  other: 'Sonstiges',
};

export const modeShort: Record<TransitMode, string> = {
  walk: '↦',
  bike: 'Rad',
  car: 'Pkw',
  bus: 'Bus',
  tram: 'STR',
  subway: 'U',
  suburban: 'S',
  regional: 'RE',
  express: 'ICE',
  ferry: 'F',
  cablecar: 'SB',
  taxi: 'AST',
  other: '•',
};

export function modeClass(mode: TransitMode): string {
  return `mode-${mode}`;
}

/** Liniennummer schön darstellen – "U3" statt "U-Bahn U3". */
export function lineLabel(line?: string | null, mode?: TransitMode): string {
  if (line && line.trim()) return line.trim();
  return mode ? modeShort[mode] : '?';
}

export function initials(name?: string | null): string {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/).slice(0, 2);
  return parts.map((p) => p[0]?.toUpperCase() ?? '').join('') || '?';
}

const WEEKDAY_SHORT = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];

export function weekdaysLabel(mask: string): string {
  if (!/^[01]{7}$/.test(mask)) return 'täglich';
  if (mask === '1111111') return 'täglich';
  if (mask === '1111100') return 'Mo–Fr';
  if (mask === '0000011') return 'Sa+So';
  if (mask === '0000010') return 'nur Sa';
  if (mask === '0000001') return 'nur So';
  const days = WEEKDAY_SHORT.filter((_, i) => mask[i] === '1');
  return days.join(', ') || 'nie';
}

export function timeWindowLabel(from: string | null, to: string | null): string {
  if (!from && !to) return 'ganztägig';
  if (from && to) return `${from}–${to} Uhr`;
  if (from) return `ab ${from} Uhr`;
  return `bis ${to} Uhr`;
}

export const linkStatusMeta: Record<string, { label: string; pill: string; hint: string }> = {
  verified: { label: 'Verifiziert', pill: 'ok', hint: 'Mehrfach von der Community bestätigt.' },
  proposed: { label: 'Vorgeschlagen', pill: 'info', hint: 'Braucht noch Bestätigungen.' },
  disputed: { label: 'Umstritten', pill: 'warn', hint: 'Es gibt Widerspruch – bitte prüfen.' },
  outdated: { label: 'Veraltet', pill: 'neutral', hint: 'Gilt seit einem Fahrplanwechsel nicht mehr.' },
  rejected: { label: 'Abgelehnt', pill: 'danger', hint: 'Von der Moderation entfernt.' },
};

export const reportTypeMeta: Record<string, { label: string; icon: string }> = {
  delay: { label: 'Verspätung', icon: '⏱' },
  cancellation: { label: 'Ausfall', icon: '✕' },
  disruption: { label: 'Störung', icon: '⚠' },
  crowding: { label: 'Auslastung', icon: '👥' },
  accessibility: { label: 'Barrierefreiheit', icon: '♿' },
  replacement: { label: 'Ersatzverkehr', icon: '🚌' },
  other: { label: 'Sonstiges', icon: '•' },
};

export const severityPill: Record<string, string> = {
  info: 'info',
  minor: 'warn',
  major: 'warn',
  severe: 'danger',
};

export const postKindMeta: Record<string, { label: string; pill: string }> = {
  post: { label: 'Beitrag', pill: 'neutral' },
  news: { label: 'Neuigkeit', pill: 'info' },
  question: { label: 'Frage', pill: 'purple' },
  tip: { label: 'Tipp', pill: 'teal' },
  photo: { label: 'Foto', pill: 'neutral' },
};

export const badgeMeta: Record<string, { label: string; icon: string }> = {
  'erste-durchbindung': { label: 'Erste Durchbindung', icon: '🔗' },
  'linien-detektiv': { label: 'Linien-Detektiv', icon: '🔎' },
  melder: { label: 'Störungsmelder', icon: '📣' },
  chronist: { label: 'Chronist', icon: '📝' },
  'vertrauens-level-2': { label: 'Vertrauensstufe 2', icon: '⭐' },
};

/** Für <input type="datetime-local"> */
export function toLocalInput(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fromLocalInput(value: string): string {
  return new Date(value).toISOString();
}

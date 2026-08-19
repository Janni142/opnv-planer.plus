import { useState } from 'react';
import { Link } from 'react-router-dom';
import { dayLabel, duration, hhmm, modeLabels } from '../lib/format';
import type { Journey, Leg } from '../lib/types';
import { IconChevron, IconSeat } from './Icons';
import { ModeBadge, TimeWithDelay } from './common';

const RIDE = new Set(['bus', 'tram', 'subway', 'suburban', 'regional', 'express', 'ferry', 'cablecar', 'taxi']);

function minutesBetween(a?: string | null, b?: string | null) {
  if (!a || !b) return 0;
  return Math.max(0, Math.round((new Date(b).getTime() - new Date(a).getTime()) / 60000));
}

function LegDetail({ leg, expanded }: { leg: Leg; expanded: boolean }) {
  const [showStops, setShowStops] = useState(false);
  if (leg.mode === 'walk') {
    return (
      <div className="leg-line">
        <div className="mono small muted" style={{ paddingTop: 2 }}>
          {hhmm(leg.from.realTime ?? leg.from.plannedTime)}
        </div>
        <div className="leg-rail">
          <span className="bar walk" />
        </div>
        <div className="small muted" style={{ paddingTop: 2 }}>
          {leg.durationMinutes} min Fußweg
          {leg.distanceMeters ? ` · ${Math.round(leg.distanceMeters)} m` : ''}
          {leg.from.name !== leg.to.name && <> nach {leg.to.name}</>}
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="leg-line">
        <div style={{ paddingTop: 2 }}>
          <div className="small mono bold">
            <TimeWithDelay planned={leg.from.plannedTime} real={leg.from.realTime} delay={leg.from.delayMinutes} />
          </div>
        </div>
        <div className="leg-rail">
          <span className="node" />
          <span className="bar" />
        </div>
        <div style={{ paddingTop: 1, minWidth: 0 }}>
          <div className="row wrap" style={{ gap: 7 }}>
            <ModeBadge mode={leg.mode} line={leg.line} />
            {leg.direction && <span className="small truncate">→ {leg.direction}</span>}
          </div>
          <div className="tiny faint" style={{ marginTop: 2 }}>
            ab {leg.from.name}
            {leg.from.platform && ` · Steig ${leg.from.platform}`}
          </div>
          {(expanded || showStops) && leg.intermediateStops.length > 0 && (
            <button
              className="btn ghost sm"
              style={{ marginTop: 5, paddingLeft: 0 }}
              onClick={() => setShowStops((s) => !s)}
            >
              {showStops
                ? 'Halte ausblenden'
                : `${leg.intermediateStops.length} Zwischenhalt${leg.intermediateStops.length === 1 ? '' : 'e'}`}
            </button>
          )}
          {showStops && (
            <div className="stop-chain" style={{ marginTop: 6 }}>
              {leg.intermediateStops.map((s, i) => (
                <div key={`${s.id}-${i}`} className="stop">
                  <span className="mono tiny faint" style={{ minWidth: 38 }}>
                    {hhmm(s.realTime ?? s.plannedTime)}
                  </span>
                  <span className="small truncate">{s.name}</span>
                </div>
              ))}
            </div>
          )}
          {(leg.remarks ?? []).filter((r) => !r.startsWith('Durchbindung')).map((r, i) => (
            <div key={i} className="tiny" style={{ marginTop: 4, color: 'var(--warn)' }}>
              ⚠ {r}
            </div>
          ))}
        </div>
      </div>

      <div className="leg-line" style={{ paddingTop: 0 }}>
        <div className="small mono bold" style={{ paddingTop: 2 }}>
          <TimeWithDelay planned={leg.to.plannedTime} real={leg.to.realTime} delay={leg.to.delayMinutes} />
        </div>
        <div className="leg-rail" style={{ minHeight: 16 }}>
          <span className="node" />
        </div>
        <div className="small" style={{ paddingTop: 1 }}>
          an <span className="bold">{leg.to.name}</span>
          {leg.to.platform && <span className="faint"> · Steig {leg.to.platform}</span>}
        </div>
      </div>
    </div>
  );
}

/** Hinweis auf eine Durchbindung zwischen zwei Fahrten. */
function ThroughBanner({ leg, next }: { leg: Leg; next: Leg }) {
  const link = leg.throughLink!;
  return (
    <div className="through-banner">
      <IconSeat size={18} className="grow-0" />
      <div>
        <strong>
          Durchbindung: Linie {leg.line} wird hier zur Linie {next.line}
        </strong>
        <div style={{ marginTop: 2 }}>
          {link.staySeated
            ? 'Du kannst sitzen bleiben – es ist dasselbe Fahrzeug.'
            : 'Achtung: Fahrzeugwechsel nötig, obwohl die Fahrt durchgebunden ist.'}
          {!link.samePlatform && ' Der Bussteig wechselt, der Wagen fährt ein Stück vor.'}
          {link.layoverMinutes ? ` Standzeit ca. ${link.layoverMinutes} min.` : ''}
        </div>
        {link.ticketNote && (
          <div style={{ marginTop: 4, color: 'var(--warn)' }}>🎫 {link.ticketNote}</div>
        )}
        <div className="tiny" style={{ marginTop: 5, opacity: 0.85 }}>
          {link.status === 'verified' ? '✓ Von der Community verifiziert' : '◌ Von der Community vorgeschlagen'} ·{' '}
          {link.confirmCount} Bestätigung{link.confirmCount === 1 ? '' : 'en'} ·{' '}
          <Link to={`/durchbindungen/${link.linkId}`}>Details</Link>
        </div>
      </div>
    </div>
  );
}

export function JourneyCard({
  journey,
  defaultExpanded,
  onSave,
  saved,
}: {
  journey: Journey;
  defaultExpanded?: boolean;
  onSave?: () => void;
  saved?: boolean;
}) {
  const [expanded, setExpanded] = useState(Boolean(defaultExpanded));
  const rideLegs = journey.legs.filter((l) => RIDE.has(l.mode));
  const hasThrough = journey.staySeatedTransfers > 0;

  return (
    <article className="card">
      <div
        className="pad"
        style={{ cursor: 'pointer' }}
        onClick={() => setExpanded((e) => !e)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setExpanded((x) => !x);
          }
        }}
        aria-expanded={expanded}
      >
        <div className="row between" style={{ alignItems: 'flex-start' }}>
          <div className="grow" style={{ minWidth: 0 }}>
            <div className="journey-head">
              <span className="journey-time mono">
                {hhmm(journey.departure)}
                <span className="arrow">→</span>
                {hhmm(journey.arrival)}
              </span>
              <span className="small muted">{duration(journey.durationMinutes)}</span>
              {journey.maxDelayMinutes > 0 && (
                <span className="pill danger">+{journey.maxDelayMinutes} min</span>
              )}
            </div>

            <div className="row wrap" style={{ gap: 6, marginTop: 9 }}>
              {journey.legs.map((leg, i) => (
                <span key={i} className="row" style={{ gap: 5 }}>
                  {leg.mode === 'walk' ? (
                    <span className="tiny faint" title={`${leg.durationMinutes} min Fußweg`}>
                      ↦ {leg.durationMinutes}′
                    </span>
                  ) : (
                    <ModeBadge mode={leg.mode} line={leg.line} />
                  )}
                  {leg.throughLink && <span title="Durchbindung – sitzen bleiben">🪑</span>}
                  {i < journey.legs.length - 1 && <span className="faint tiny">›</span>}
                </span>
              ))}
            </div>

            <div className="row wrap small muted" style={{ gap: 10, marginTop: 9 }}>
              {hasThrough ? (
                <span className="pill teal">
                  {journey.effectiveTransfers === 0
                    ? 'ohne echten Umstieg'
                    : `nur ${journey.effectiveTransfers} echte${journey.effectiveTransfers === 1 ? 'r' : ''} Umstieg${journey.effectiveTransfers === 1 ? '' : 'e'}`}
                </span>
              ) : (
                <span>
                  {journey.transfers === 0
                    ? 'ohne Umstieg'
                    : `${journey.transfers} Umstieg${journey.transfers === 1 ? '' : 'e'}`}
                </span>
              )}
              {hasThrough && (
                <span className="tiny faint">
                  ({journey.transfers} laut Fahrplan, {journey.staySeatedTransfers}× sitzen bleiben)
                </span>
              )}
              {journey.walkingMinutes > 0 && <span>{journey.walkingMinutes} min Fußweg</span>}
              {journey.price && (
                <span>
                  ab {journey.price.amount.toFixed(2)} {journey.price.currency}
                </span>
              )}
              <span className="tiny faint">{dayLabel(journey.departure)}</span>
            </div>
          </div>

          <div className="row" style={{ gap: 4, flexShrink: 0 }}>
            {onSave && (
              <button
                className="icon-btn"
                aria-label={saved ? 'Gespeicherte Verbindung entfernen' : 'Verbindung merken'}
                title={saved ? 'Gespeichert' : 'Verbindung merken'}
                onClick={(e) => {
                  e.stopPropagation();
                  onSave();
                }}
              >
                {saved ? '★' : '☆'}
              </button>
            )}
            <span
              className="icon-btn"
              style={{ transform: expanded ? 'rotate(90deg)' : 'none', transition: 'transform 0.16s' }}
              aria-hidden="true"
            >
              <IconChevron />
            </span>
          </div>
        </div>

        {journey.cancelled && (
          <div className="banner danger" style={{ marginTop: 10 }}>
            Diese Verbindung enthält ausgefallene Fahrten.
          </div>
        )}
      </div>

      {expanded && (
        <div style={{ padding: '0 14px 14px', borderTop: '1px solid var(--border)' }}>
          <div style={{ paddingTop: 12 }}>
            {journey.legs.map((leg, i) => {
              const next = journey.legs[i + 1];
              const transferMinutes =
                next && RIDE.has(leg.mode) && RIDE.has(next.mode)
                  ? minutesBetween(leg.to.realTime ?? leg.to.plannedTime, next.from.realTime ?? next.from.plannedTime)
                  : null;
              return (
                <div key={i}>
                  <LegDetail leg={leg} expanded={expanded} />
                  {leg.throughLink && next ? (
                    <ThroughBanner leg={leg} next={next} />
                  ) : (
                    transferMinutes !== null && (
                      <div className="transfer-row">
                        <span aria-hidden="true">⇄</span> {transferMinutes} min Umstieg
                        {transferMinutes <= 3 && <span className="pill warn">knapp</span>}
                      </div>
                    )
                  )}
                </div>
              );
            })}
          </div>

          {journey.warnings.length > 0 && (
            <div className="banner warn" style={{ marginTop: 10 }}>
              <span aria-hidden="true">⚠</span>
              <div>
                {journey.warnings.map((w, i) => (
                  <div key={i}>{w}</div>
                ))}
              </div>
            </div>
          )}

          <div className="row wrap small faint" style={{ gap: 10, marginTop: 12 }}>
            {rideLegs.map((l, i) => (
              <span key={i}>
                {modeLabels[l.mode]} {l.line}
                {l.operator ? ` · ${l.operator}` : ''}
              </span>
            ))}
          </div>
        </div>
      )}
    </article>
  );
}

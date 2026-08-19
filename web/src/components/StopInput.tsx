import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, qs } from '../lib/api';
import { modeShort } from '../lib/format';
import type { Place } from '../lib/types';
import { IconLocation, IconSearch, IconX } from './Icons';
import { ModeBadge } from './common';

export interface StopValue {
  id: string;
  name: string;
}

/**
 * Haltestellen-/Adresssuche mit Vorschlägen, Tastaturbedienung und
 * "Mein Standort". Fällt auf bereits bekannte Haltestellen zurück,
 * wenn die Fahrplan-API offline ist.
 */
export function StopInput({
  label,
  value,
  onChange,
  placeholder,
  autoFocus,
  favorites = [],
}: {
  label: string;
  value: StopValue | null;
  onChange: (v: StopValue | null) => void;
  placeholder?: string;
  autoFocus?: boolean;
  favorites?: { id: string; label: string }[];
}) {
  const [text, setText] = useState(value?.name ?? '');
  const [places, setPlaces] = useState<Place[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const [locating, setLocating] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const requestId = useRef(0);

  useEffect(() => {
    setText(value?.name ?? '');
  }, [value?.id, value?.name]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  const search = useCallback(async (query: string) => {
    if (query.trim().length < 2) {
      setPlaces([]);
      return;
    }
    const id = ++requestId.current;
    setLoading(true);
    try {
      const res = await api.get<{ places: Place[] }>(`/api/transit/places${qs({ q: query, limit: 8 })}`);
      if (id !== requestId.current) return;
      if (res.places.length === 0) {
        const fallback = await api.get<{ stops: Place[] }>(`/api/tools/known-stops${qs({ q: query })}`);
        setPlaces(fallback.stops);
      } else {
        setPlaces(res.places);
      }
    } catch {
      try {
        const fallback = await api.get<{ stops: Place[] }>(`/api/tools/known-stops${qs({ q: query })}`);
        if (id === requestId.current) setPlaces(fallback.stops);
      } catch {
        if (id === requestId.current) setPlaces([]);
      }
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => void search(text), 220);
    return () => clearTimeout(t);
  }, [text, open, search]);

  const useMyLocation = async () => {
    if (!navigator.geolocation) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { latitude, longitude } = pos.coords;
        try {
          const res = await api.get<{ places: Place[] }>(
            `/api/transit/nearby${qs({ lat: latitude, lon: longitude, radius: 1200 })}`,
          );
          const nearest = res.places[0];
          if (nearest) {
            onChange({ id: nearest.id, name: nearest.name });
            setText(nearest.name);
          } else {
            onChange({ id: `${latitude},${longitude}`, name: 'Mein Standort' });
            setText('Mein Standort');
          }
        } catch {
          onChange({ id: `${latitude},${longitude}`, name: 'Mein Standort' });
          setText('Mein Standort');
        } finally {
          setLocating(false);
          setOpen(false);
        }
      },
      () => setLocating(false),
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 60_000 },
    );
  };

  const suggestions = useMemo(() => {
    if (text.trim().length >= 2) return places;
    return favorites.map((f) => ({ id: f.id, name: f.label, type: 'stop' as const }));
  }, [places, favorites, text]);

  const pick = (p: { id: string; name: string }) => {
    onChange({ id: p.id, name: p.name });
    setText(p.name);
    setOpen(false);
  };

  return (
    <div className="field combo" ref={boxRef}>
      <label htmlFor={`stop-${label}`}>{label}</label>
      <div style={{ position: 'relative' }}>
        <input
          id={`stop-${label}`}
          ref={inputRef}
          className="input"
          style={{ paddingRight: 76 }}
          value={text}
          autoFocus={autoFocus}
          placeholder={placeholder ?? 'Haltestelle oder Adresse'}
          autoComplete="off"
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setText(e.target.value);
            setOpen(true);
            setHighlight(0);
            if (value) onChange(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setHighlight((h) => Math.min(h + 1, suggestions.length - 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setHighlight((h) => Math.max(h - 1, 0));
            } else if (e.key === 'Enter') {
              const s = suggestions[highlight];
              if (s && open) {
                e.preventDefault();
                pick(s);
              }
            } else if (e.key === 'Escape') {
              setOpen(false);
            }
          }}
        />
        <div style={{ position: 'absolute', right: 6, top: '50%', transform: 'translateY(-50%)', display: 'flex' }}>
          {text && (
            <button
              type="button"
              className="icon-btn"
              style={{ width: 32, height: 32 }}
              aria-label="Eingabe löschen"
              onClick={() => {
                setText('');
                onChange(null);
                inputRef.current?.focus();
                setOpen(true);
              }}
            >
              <IconX size={16} />
            </button>
          )}
          <button
            type="button"
            className="icon-btn"
            style={{ width: 32, height: 32 }}
            aria-label="Meinen Standort verwenden"
            title="Meinen Standort verwenden"
            onClick={useMyLocation}
          >
            {locating ? <span className="spinner" /> : <IconLocation size={17} />}
          </button>
        </div>
      </div>

      {open && (suggestions.length > 0 || loading) && (
        <div className="combo-list" role="listbox">
          {loading && suggestions.length === 0 && (
            <div className="row" style={{ padding: 12, gap: 9 }}>
              <span className="spinner" />
              <span className="small muted">Suche …</span>
            </div>
          )}
          {suggestions.map((p, i) => (
            <button
              key={`${p.id}-${i}`}
              type="button"
              role="option"
              aria-selected={i === highlight}
              className={`combo-item ${i === highlight ? 'highlighted' : ''}`}
              onMouseEnter={() => setHighlight(i)}
              onClick={() => pick(p)}
            >
              <IconSearch size={16} className="faint" />
              <span className="grow">
                <span className="name truncate" style={{ display: 'block' }}>
                  {p.name}
                </span>
                {'locality' in p && (p as Place).locality && (
                  <span className="tiny faint">{(p as Place).locality}</span>
                )}
              </span>
              <span className="row" style={{ gap: 3 }}>
                {((p as Place).modes ?? []).slice(0, 3).map((m) => (
                  <ModeBadge key={m} mode={m} line={modeShort[m]} />
                ))}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { api } from '../lib/api';
import type { LineLink, Report } from '../lib/types';
import { Loading, Pill } from '../components/common';

interface NetworkData {
  demo: boolean;
  note: string;
  stops: { id: string; name: string; lat: number; lon: number }[];
  lines: { id: string; line: string; name: string; mode: string; color: string; operator: string; stops: string[] }[];
}

/**
 * Netzkarte auf Basis von OpenStreetMap.
 * Zeigt Haltestellen, Linienverläufe, gemeldete Störungen und die Halte,
 * an denen die Community Durchbindungen dokumentiert hat.
 */
export default function NetworkMap() {
  const mapRef = useRef<HTMLDivElement>(null);
  const mapObj = useRef<L.Map | null>(null);
  const layers = useRef<Record<string, L.LayerGroup>>({});
  const [data, setData] = useState<NetworkData | null>(null);
  const [links, setLinks] = useState<LineLink[]>([]);
  const [reports, setReports] = useState<Report[]>([]);
  const [show, setShow] = useState({ lines: true, links: true, reports: true });

  useEffect(() => {
    Promise.all([
      api.get<NetworkData>('/api/tools/network'),
      api.get<{ links: LineLink[] }>('/api/links?limit=100'),
      api.get<{ reports: Report[] }>('/api/reports'),
    ])
      .then(([n, l, r]) => {
        setData(n);
        setLinks(l.links);
        setReports(r.reports);
      })
      .catch(() => setData(null));
  }, []);

  useEffect(() => {
    if (!data || !mapRef.current || mapObj.current) return;

    // zoomSnap < 1 erlaubt Zwischenstufen – sonst springt fitBounds auf die
    // nächstkleinere ganze Zoomstufe und das Netz erscheint winzig.
    const map = L.map(mapRef.current, {
      zoomControl: true,
      attributionControl: true,
      zoomSnap: 0.25,
      zoomDelta: 0.5,
    });
    mapObj.current = map;
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© OpenStreetMap-Mitwirkende',
    }).addTo(map);

    const stopById = new Map(data.stops.map((s) => [s.name, s]));
    const linkStops = new Set(links.map((l) => l.stopName));

    const lineLayer = L.layerGroup().addTo(map);
    for (const line of data.lines) {
      const points = line.stops
        .map((name) => stopById.get(name))
        .filter((s): s is NonNullable<typeof s> => !!s)
        .map((s) => [s.lat, s.lon] as [number, number]);
      if (points.length < 2) continue;
      L.polyline(points, {
        color: line.color,
        weight: line.mode === 'bus' ? 3 : 5,
        opacity: 0.75,
        dashArray: line.mode === 'bus' ? '6 5' : undefined,
      })
        .bindPopup(`<strong>${line.name}</strong><br>${line.operator}`)
        .addTo(lineLayer);
    }
    layers.current.lines = lineLayer;

    const stopLayer = L.layerGroup().addTo(map);
    for (const s of data.stops) {
      const hasLink = linkStops.has(s.name);
      L.circleMarker([s.lat, s.lon], {
        radius: hasLink ? 8 : 5,
        color: hasLink ? '#0d9488' : '#334155',
        weight: hasLink ? 3 : 2,
        fillColor: '#ffffff',
        fillOpacity: 1,
      })
        .bindPopup(
          `<strong>${s.name}</strong><br>` +
            (hasLink ? '🪑 Durchbindung dokumentiert<br>' : '') +
            `<a href="/abfahrten/${encodeURIComponent(s.id)}?name=${encodeURIComponent(s.name)}">Abfahrten ansehen</a>`,
        )
        .addTo(stopLayer);
    }
    layers.current.links = stopLayer;

    const reportLayer = L.layerGroup().addTo(map);
    for (const r of reports) {
      const stop = r.stopName ? stopById.get(r.stopName) : null;
      const lat = r.stopId && stop ? stop.lat : null;
      const lon = r.stopId && stop ? stop.lon : null;
      if (lat == null || lon == null) continue;
      L.marker([lat, lon], {
        icon: L.divIcon({
          className: '',
          html: `<div style="background:#c62828;color:#fff;border-radius:50%;width:24px;height:24px;display:flex;align-items:center;justify-content:center;font-size:13px;box-shadow:0 2px 6px rgba(0,0,0,.4)">!</div>`,
          iconSize: [24, 24],
          iconAnchor: [12, 12],
        }),
      })
        .bindPopup(`<strong>${r.lineRef ? `Linie ${r.lineRef}` : 'Meldung'}</strong><br>${r.body || r.type}`)
        .addTo(reportLayer);
    }
    layers.current.reports = reportLayer;

    const all = data.stops.map((s) => [s.lat, s.lon] as [number, number]);
    const fit = () => {
      // Erst nachdem der Container seine endgültige Größe hat, passt der
      // Ausschnitt – sonst rechnet Leaflet mit der Startgröße 0.
      map.invalidateSize();
      if (all.length) map.fitBounds(L.latLngBounds(all), { padding: [24, 24] });
      else map.setView([53.55, 10.0], 11);
    };
    fit();
    const t = setTimeout(fit, 250);
    const onResize = () => map.invalidateSize();
    window.addEventListener('resize', onResize);

    return () => {
      clearTimeout(t);
      window.removeEventListener('resize', onResize);
      map.remove();
      mapObj.current = null;
    };
  }, [data, links, reports]);

  const toggle = (key: 'lines' | 'links' | 'reports') => {
    const map = mapObj.current;
    const layer = layers.current[key];
    if (!map || !layer) return;
    const next = !show[key];
    if (next) layer.addTo(map);
    else map.removeLayer(layer);
    setShow((s) => ({ ...s, [key]: next }));
  };

  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="page-head">
        <h1>Netzkarte</h1>
        <div className="sub">Linien, Haltestellen, aktuelle Meldungen – und wo Durchbindungen dokumentiert sind.</div>
      </div>

      {!data && <Loading rows={2} />}

      {data && (
        <>
          <div className="chips">
            <button className={`chip ${show.lines ? 'active' : ''}`} onClick={() => toggle('lines')}>
              Linien
            </button>
            <button className={`chip ${show.links ? 'active' : ''}`} onClick={() => toggle('links')}>
              Haltestellen
            </button>
            <button className={`chip ${show.reports ? 'active' : ''}`} onClick={() => toggle('reports')}>
              Meldungen ({reports.length})
            </button>
          </div>

          <div className="map-holder" ref={mapRef} />

          <div className="row wrap small muted" style={{ gap: 14 }}>
            <span className="row" style={{ gap: 6 }}>
              <span style={{ width: 14, height: 14, borderRadius: '50%', border: '3px solid #0d9488', background: '#fff', display: 'inline-block' }} />
              Halt mit Durchbindung
            </span>
            <span className="row" style={{ gap: 6 }}>
              <span style={{ width: 14, height: 14, borderRadius: '50%', border: '2px solid #334155', background: '#fff', display: 'inline-block' }} />
              Haltestelle
            </span>
            <span className="row" style={{ gap: 6 }}>
              <span style={{ width: 14, height: 14, borderRadius: '50%', background: '#c62828', display: 'inline-block' }} />
              Störungsmeldung
            </span>
          </div>

          {data.demo && (
            <div className="banner warn">
              <span aria-hidden="true">🧪</span>
              <div>{data.note}</div>
            </div>
          )}

          {links.length > 0 && (
            <div className="card pad stack">
              <h2>Halte mit Durchbindungen</h2>
              {[...new Set(links.map((l) => l.stopName))].map((stopName) => {
                const forStop = links.filter((l) => l.stopName === stopName);
                return (
                  <div key={stopName} className="row between" style={{ paddingTop: 8, borderTop: '1px solid var(--border)' }}>
                    <div>
                      <div className="bold small">{stopName}</div>
                      <div className="tiny faint">
                        {forStop.map((l) => `${l.fromLine}→${l.toLine}`).join(' · ')}
                      </div>
                    </div>
                    <Link className="btn sm" to={`/durchbindungen?q=${encodeURIComponent(stopName)}`}>
                      ansehen
                    </Link>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}

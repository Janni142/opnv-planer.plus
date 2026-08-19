import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { badgeMeta } from '../lib/format';
import { Avatar, Loading, Pill } from '../components/common';

interface LeaderUser {
  rank: number;
  id: string;
  handle: string;
  displayName: string;
  avatarUrl: string | null;
  bio: string;
  homeRegion: string | null;
  role: string;
  reputation: number;
  badges: string[];
  links: number;
  posts: number;
  createdAt: string;
}

export default function Community() {
  const [users, setUsers] = useState<LeaderUser[] | null>(null);
  const [stats, setStats] = useState<Record<string, number> | null>(null);

  useEffect(() => {
    api.get<{ users: LeaderUser[] }>('/api/community/leaderboard').then((r) => setUsers(r.users)).catch(() => setUsers([]));
    api.get<Record<string, number>>('/api/community/stats').then(setStats).catch(() => setStats(null));
  }, []);

  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="page-head">
        <h1>Community</h1>
        <div className="sub">Der Hub lebt von den Leuten, die ihr Wissen über das Netz teilen.</div>
      </div>

      {stats && (
        <div className="grid-3">
          <div className="stat">
            <div className="value">{stats.links}</div>
            <div className="label">Durchbindungen</div>
          </div>
          <div className="stat">
            <div className="value" style={{ color: 'var(--ok)' }}>{stats.verifiedLinks}</div>
            <div className="label">verifiziert</div>
          </div>
          <div className="stat">
            <div className="value">{stats.users}</div>
            <div className="label">Mitwirkende</div>
          </div>
          <div className="stat">
            <div className="value">{stats.posts}</div>
            <div className="label">Beiträge</div>
          </div>
          <div className="stat">
            <div className="value">{stats.comments}</div>
            <div className="label">Kommentare</div>
          </div>
          <div className="stat">
            <div className="value" style={{ color: stats.activeReports ? 'var(--warn)' : undefined }}>
              {stats.activeReports}
            </div>
            <div className="label">aktive Meldungen</div>
          </div>
        </div>
      )}

      <div className="card pad stack">
        <h2>Rangliste</h2>
        <p className="small muted">
          Punkte gibt es fürs Eintragen und Bestätigen von Durchbindungen, für Störungsmeldungen und für
          Beiträge. Verifizierte Durchbindungen zählen am meisten.
        </p>
        {!users && <Loading rows={3} />}
        {users?.map((u) => (
          <Link
            key={u.id}
            to={`/nutzer/${u.handle}`}
            className="row"
            style={{ gap: 11, padding: '10px 0', borderTop: '1px solid var(--border)', color: 'inherit' }}
          >
            <span className="bold mono faint" style={{ minWidth: 24 }}>
              {u.rank}
            </span>
            <Avatar user={u} />
            <div className="grow" style={{ minWidth: 0 }}>
              <div className="row wrap" style={{ gap: 6 }}>
                <span className="bold small">{u.displayName}</span>
                {u.role !== 'user' && <Pill kind="purple">{u.role}</Pill>}
              </div>
              <div className="tiny faint truncate">
                @{u.handle} · {u.links} Durchbindungen · {u.posts} Beiträge
              </div>
              {u.badges.length > 0 && (
                <div className="row wrap tiny" style={{ gap: 5, marginTop: 3 }}>
                  {u.badges.slice(0, 3).map((b) => (
                    <span key={b} title={badgeMeta[b]?.label ?? b}>
                      {badgeMeta[b]?.icon ?? '🏅'}
                    </span>
                  ))}
                </div>
              )}
            </div>
            <span className="bold mono">{u.reputation}</span>
          </Link>
        ))}
      </div>

      <div className="card pad stack">
        <h2>Mitmachen</h2>
        <div className="grid-2">
          <Link className="card pad interactive" to="/durchbindungen/neu" style={{ color: 'inherit' }}>
            <div className="bold">🔗 Durchbindung eintragen</div>
            <div className="small muted" style={{ marginTop: 4 }}>
              Du kennst eine Linie, die unterwegs die Nummer wechselt? Trag sie ein.
            </div>
          </Link>
          <Link className="card pad interactive" to="/stoerungen?melden=1" style={{ color: 'inherit' }}>
            <div className="bold">📣 Störung melden</div>
            <div className="small muted" style={{ marginTop: 4 }}>
              Verspätung, Ausfall, defekter Aufzug – melde, was du siehst.
            </div>
          </Link>
          <Link className="card pad interactive" to="/feed" style={{ color: 'inherit' }}>
            <div className="bold">📝 Beitrag schreiben</div>
            <div className="small muted" style={{ marginTop: 4 }}>
              Neuigkeiten, Tipps oder Fragen an andere Fahrgäste.
            </div>
          </Link>
          <Link className="card pad interactive" to="/durchbindungen" style={{ color: 'inherit' }}>
            <div className="bold">✓ Einträge prüfen</div>
            <div className="small muted" style={{ marginTop: 4 }}>
              Vorgeschlagene Durchbindungen bestätigen oder widerlegen.
            </div>
          </Link>
        </div>
      </div>
    </div>
  );
}

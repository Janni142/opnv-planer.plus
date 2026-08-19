import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../lib/api';
import { badgeMeta, linkStatusMeta, relativeTime } from '../lib/format';
import { errorMessage } from '../lib/store';
import type { PublicUser } from '../lib/types';
import { Avatar, ErrorBanner, Loading, Pill } from '../components/common';

interface ProfileData {
  user: PublicUser;
  stats: { links: number; posts: number; reports: number };
  recentPosts: { id: string; kind: string; title: string | null; excerpt: string; createdAt: string; likeCount: number }[];
  recentLinks: { id: string; fromLine: string; toLine: string; stopName: string; status: string }[];
}

export default function Profile() {
  const { handle } = useParams();
  const [data, setData] = useState<ProfileData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .get<ProfileData>(`/api/community/users/${handle}`)
      .then(setData)
      .catch((err) => setError(errorMessage(err)));
  }, [handle]);

  if (error) return <ErrorBanner error={error} />;
  if (!data) return <Loading rows={3} />;

  const { user, stats } = data;

  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="card pad">
        <div className="row" style={{ gap: 14 }}>
          <Avatar user={user} size="lg" />
          <div className="grow">
            <h1>{user.displayName}</h1>
            <div className="muted small">@{user.handle}</div>
            <div className="row wrap" style={{ gap: 6, marginTop: 7 }}>
              <Pill kind="info">{user.reputation} Punkte</Pill>
              {user.role !== 'user' && <Pill kind="purple">{user.role}</Pill>}
              {user.homeRegion && <Pill kind="neutral">{user.homeRegion}</Pill>}
            </div>
          </div>
        </div>
        {user.bio && <p className="small" style={{ marginTop: 12 }}>{user.bio}</p>}
        {user.badges.length > 0 && (
          <div className="row wrap" style={{ gap: 6, marginTop: 10 }}>
            {user.badges.map((b) => (
              <Pill key={b} kind="teal">
                {badgeMeta[b]?.icon ?? '🏅'} {badgeMeta[b]?.label ?? b}
              </Pill>
            ))}
          </div>
        )}
        <div className="tiny faint" style={{ marginTop: 10 }}>
          dabei seit {relativeTime(user.createdAt)}
        </div>
      </div>

      <div className="grid-3">
        <div className="stat">
          <div className="value">{stats.links}</div>
          <div className="label">Durchbindungen</div>
        </div>
        <div className="stat">
          <div className="value">{stats.posts}</div>
          <div className="label">Beiträge</div>
        </div>
        <div className="stat">
          <div className="value">{stats.reports}</div>
          <div className="label">Meldungen</div>
        </div>
      </div>

      {data.recentLinks.length > 0 && (
        <div className="card pad stack">
          <h2>Zuletzt eingetragen</h2>
          {data.recentLinks.map((l) => (
            <Link key={l.id} to={`/durchbindungen/${l.id}`} className="row between" style={{ paddingTop: 8, borderTop: '1px solid var(--border)', color: 'inherit' }}>
              <span className="small">
                <span className="bold">
                  {l.fromLine} → {l.toLine}
                </span>{' '}
                an {l.stopName}
              </span>
              <Pill kind={linkStatusMeta[l.status]?.pill ?? 'neutral'}>{linkStatusMeta[l.status]?.label ?? l.status}</Pill>
            </Link>
          ))}
        </div>
      )}

      {data.recentPosts.length > 0 && (
        <div className="card pad stack">
          <h2>Beiträge</h2>
          {data.recentPosts.map((p) => (
            <Link key={p.id} to={`/feed/${p.id}`} style={{ paddingTop: 8, borderTop: '1px solid var(--border)', color: 'inherit' }}>
              <div className="bold small">{p.title ?? p.excerpt.slice(0, 60)}</div>
              <div className="tiny faint">
                {relativeTime(p.createdAt)} · {p.likeCount} ♥
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

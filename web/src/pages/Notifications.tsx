import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { relativeTime } from '../lib/format';
import { useAuth } from '../lib/store';
import { Empty, Loading, Pill } from '../components/common';

const TYPE_LABEL: Record<string, string> = {
  report: 'Störung',
  comment: 'Kommentar',
  link_verified: 'Durchbindung',
  post: 'Beitrag',
  mention: 'Erwähnung',
  system: 'System',
};

export default function Notifications() {
  const { me, loading, notifications, refreshNotifications } = useAuth();

  useEffect(() => {
    if (!me) return;
    void api.post('/api/me/notifications/read').then(() => refreshNotifications());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me]);

  if (loading) return <Loading rows={3} />;
  if (!me) {
    return (
      <Empty
        icon="🔔"
        title="Benachrichtigungen"
        hint="Melde dich an, um über Störungen auf deinen Linien und Antworten auf deine Beiträge informiert zu werden."
        action={
          <Link className="btn primary" to="/login?redirect=/benachrichtigungen">
            Anmelden
          </Link>
        }
      />
    );
  }

  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="page-head">
        <h1>Benachrichtigungen</h1>
      </div>
      {notifications.length === 0 ? (
        <Empty icon="🔕" title="Nichts Neues" hint="Abonniere Linien oder Haltestellen, um hier informiert zu werden." />
      ) : (
        <div className="card">
          {notifications.map((n) => {
            const inner = (
              <>
                <div className="row" style={{ gap: 7 }}>
                  <Pill kind={n.readAt ? 'neutral' : 'info'}>{TYPE_LABEL[n.type] ?? n.type}</Pill>
                  <span className="bold small grow truncate">{n.title}</span>
                  <span className="tiny faint">{relativeTime(n.createdAt)}</span>
                </div>
                {n.body && <div className="small muted" style={{ marginTop: 4 }}>{n.body}</div>}
              </>
            );
            return (
              <div key={n.id} style={{ padding: 13, borderBottom: '1px solid var(--border)' }}>
                {n.link ? (
                  <Link to={n.link} style={{ color: 'inherit' }}>
                    {inner}
                  </Link>
                ) : (
                  inner
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

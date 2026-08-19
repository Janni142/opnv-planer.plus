import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { badgeMeta, relativeTime } from '../lib/format';
import { errorMessage, useAuth, useInstallPrompt, useTheme, useToast } from '../lib/store';
import { Avatar, Empty, Loading, Pill } from '../components/common';
import { IconDownload, IconStar } from '../components/Icons';

export default function Account() {
  const { me, loading, favorites, refreshFavorites, refresh, logout } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [theme, setTheme] = useTheme();
  const { canInstall, installed, install } = useInstallPrompt();
  const [contrib, setContrib] = useState<any>(null);
  const [subs, setSubs] = useState<any[]>([]);
  const [displayName, setDisplayName] = useState('');
  const [bio, setBio] = useState('');
  const [homeRegion, setHomeRegion] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!me) return;
    setDisplayName(me.displayName);
    setBio(me.bio);
    setHomeRegion(me.homeRegion ?? '');
    api.get('/api/me/contributions').then(setContrib).catch(() => setContrib(null));
    api.get<{ subscriptions: any[] }>('/api/me/subscriptions').then((r) => setSubs(r.subscriptions)).catch(() => setSubs([]));
  }, [me]);

  if (loading) return <Loading rows={3} />;

  if (!me) {
    return (
      <div className="stack" style={{ gap: 14 }}>
        <div className="page-head">
          <h1>Konto</h1>
        </div>
        <Empty
          icon="👋"
          title="Noch nicht angemeldet"
          hint="Melde dich an, um Durchbindungen einzutragen, Störungen zu melden und Favoriten geräteübergreifend zu speichern."
          action={
            <Link className="btn primary" to="/login?redirect=/konto">
              Anmelden oder registrieren
            </Link>
          }
        />
        <div className="card pad stack">
          <h2>Darstellung</h2>
          <div className="segmented">
            {(['system', 'light', 'dark'] as const).map((t) => (
              <button key={t} className={theme === t ? 'active' : ''} onClick={() => setTheme(t)}>
                {t === 'system' ? 'System' : t === 'light' ? 'Hell' : 'Dunkel'}
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  const saveProfile = async () => {
    setSaving(true);
    try {
      await api.patch('/api/me', { displayName, bio, homeRegion: homeRegion || null });
      await refresh();
      toast('Profil gespeichert.', 'ok');
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const removeFavorite = async (id: string) => {
    await api.del(`/api/me/favorites/${id}`);
    await refreshFavorites();
  };

  const setSlot = async (favId: string, slot: 'home' | 'work') => {
    const fav = favorites.find((f) => f.id === favId);
    if (!fav) return;
    await api.post('/api/me/favorites', { type: fav.type, refId: fav.refId, label: fav.label, slot, data: fav.data });
    await refreshFavorites();
    toast(slot === 'home' ? 'Als Zuhause gesetzt.' : 'Als Arbeit gesetzt.', 'ok');
  };

  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="card pad">
        <div className="row" style={{ gap: 14 }}>
          <Avatar user={me} size="lg" />
          <div className="grow">
            <h1>{me.displayName}</h1>
            <div className="muted small">@{me.handle}</div>
            <div className="row wrap" style={{ gap: 6, marginTop: 7 }}>
              <Pill kind="info">{me.reputation} Punkte</Pill>
              {me.role !== 'user' && <Pill kind="purple">{me.role}</Pill>}
              {me.homeRegion && <Pill kind="neutral">{me.homeRegion}</Pill>}
            </div>
          </div>
        </div>
        {me.badges.length > 0 && (
          <div className="row wrap" style={{ gap: 7, marginTop: 12 }}>
            {me.badges.map((b) => (
              <Pill key={b} kind="teal">
                {badgeMeta[b]?.icon ?? '🏅'} {badgeMeta[b]?.label ?? b}
              </Pill>
            ))}
          </div>
        )}
        <div className="row wrap" style={{ gap: 8, marginTop: 12 }}>
          <Link className="btn sm" to={`/nutzer/${me.handle}`}>
            Öffentliches Profil
          </Link>
          <a className="btn sm" href="/api/me/export">
            Daten exportieren
          </a>
          <button
            className="btn sm ghost"
            onClick={async () => {
              await logout();
              toast('Abgemeldet.');
              navigate('/');
            }}
          >
            Abmelden
          </button>
        </div>
      </div>

      {contrib && (
        <div className="grid-3">
          <div className="stat">
            <div className="value">{contrib.counts.links}</div>
            <div className="label">Durchbindungen</div>
          </div>
          <div className="stat">
            <div className="value" style={{ color: 'var(--ok)' }}>{contrib.counts.verifiedLinks}</div>
            <div className="label">davon verifiziert</div>
          </div>
          <div className="stat">
            <div className="value">{contrib.counts.reports}</div>
            <div className="label">Meldungen</div>
          </div>
          <div className="stat">
            <div className="value">{contrib.counts.posts}</div>
            <div className="label">Beiträge</div>
          </div>
          <div className="stat">
            <div className="value">{contrib.counts.comments}</div>
            <div className="label">Kommentare</div>
          </div>
          <div className="stat">
            <div className="value">{contrib.counts.votes}</div>
            <div className="label">Bestätigungen</div>
          </div>
        </div>
      )}

      {!installed && (
        <div className="card pad">
          <div className="row between" style={{ gap: 12 }}>
            <div className="grow">
              <div className="bold">Zum Home-Bildschirm hinzufügen</div>
              <div className="small muted" style={{ marginTop: 3 }}>
                {canInstall
                  ? 'Der Hub läuft dann wie eine normale App im Vollbild – inklusive Offline-Zugriff auf Favoriten.'
                  : 'In Safari: Teilen-Symbol → „Zum Home-Bildschirm“. In Chrome: Menü → „App installieren“.'}
              </div>
            </div>
            <IconDownload size={26} className="faint" />
          </div>
          {canInstall && (
            <button className="btn primary" style={{ marginTop: 10 }} onClick={() => void install()}>
              Jetzt installieren
            </button>
          )}
        </div>
      )}

      <div className="card pad stack">
        <h2>Favoriten</h2>
        {favorites.length === 0 ? (
          <p className="small muted">
            Noch nichts gemerkt. Auf der Abfahrtstafel oder im Planer auf ☆ tippen.
          </p>
        ) : (
          favorites.map((f) => (
            <div key={f.id} className="row between" style={{ gap: 8, paddingTop: 8, borderTop: '1px solid var(--border)' }}>
              <div className="grow" style={{ minWidth: 0 }}>
                <div className="row" style={{ gap: 7 }}>
                  <span className="truncate bold small">{f.label}</span>
                  {f.slot === 'home' && <Pill kind="teal">🏠 Zuhause</Pill>}
                  {f.slot === 'work' && <Pill kind="teal">💼 Arbeit</Pill>}
                </div>
                <div className="tiny faint">
                  {f.type === 'stop' ? 'Haltestelle' : f.type === 'line' ? 'Linie' : f.type === 'journey' ? 'Verbindung' : 'Ort'}
                </div>
              </div>
              <div className="row" style={{ gap: 2, flexShrink: 0 }}>
                {f.type === 'stop' && (
                  <>
                    <button className="icon-btn compact" onClick={() => void setSlot(f.id, 'home')} title="Als Zuhause festlegen" aria-label="Als Zuhause festlegen">
                      🏠
                    </button>
                    <button className="icon-btn compact" onClick={() => void setSlot(f.id, 'work')} title="Als Arbeit festlegen" aria-label="Als Arbeit festlegen">
                      💼
                    </button>
                    <Link
                      className="icon-btn compact"
                      to={`/abfahrten/${encodeURIComponent(f.refId)}?name=${encodeURIComponent(f.label)}`}
                      title="Abfahrten ansehen"
                      aria-label="Abfahrten ansehen"
                    >
                      →
                    </Link>
                  </>
                )}
                <button className="icon-btn compact" onClick={() => void removeFavorite(f.id)} aria-label="Favorit entfernen" title="Entfernen">
                  ✕
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {subs.length > 0 && (
        <div className="card pad stack">
          <h2>Abos</h2>
          <p className="small muted">Du bekommst eine Benachrichtigung, wenn hier etwas gemeldet wird.</p>
          {subs.map((s) => (
            <div key={s.id} className="row between" style={{ paddingTop: 7, borderTop: '1px solid var(--border)' }}>
              <span className="small">
                <IconStar size={14} /> {s.label}{' '}
                <span className="tiny faint">({s.targetType === 'line' ? 'Linie' : s.targetType === 'stop' ? 'Haltestelle' : s.targetType})</span>
              </span>
              <button
                className="btn sm ghost"
                onClick={async () => {
                  await api.del(`/api/me/subscriptions/${s.id}`);
                  setSubs((cur) => cur.filter((x) => x.id !== s.id));
                }}
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="card pad stack">
        <h2>Profil bearbeiten</h2>
        <div className="field">
          <label htmlFor="dn">Anzeigename</label>
          <input id="dn" className="input" value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={60} />
        </div>
        <div className="field">
          <label htmlFor="bio">Über mich</label>
          <textarea id="bio" className="input" value={bio} onChange={(e) => setBio(e.target.value)} maxLength={500} />
        </div>
        <div className="field">
          <label htmlFor="region">Heimatverbund</label>
          <input id="region" className="input" value={homeRegion} onChange={(e) => setHomeRegion(e.target.value)} placeholder="z. B. HVV, VBB, MVV" maxLength={40} />
        </div>
        <button className="btn primary" onClick={saveProfile} disabled={saving}>
          {saving ? <span className="spinner" /> : null} Speichern
        </button>
      </div>

      <div className="card pad stack">
        <h2>Darstellung</h2>
        <div className="segmented">
          {(['system', 'light', 'dark'] as const).map((t) => (
            <button key={t} className={theme === t ? 'active' : ''} onClick={() => setTheme(t)}>
              {t === 'system' ? 'System' : t === 'light' ? 'Hell' : 'Dunkel'}
            </button>
          ))}
        </div>
      </div>

      <div className="card pad stack">
        <h2>Verknüpfte Anmeldungen</h2>
        {me.identities.map((i) => (
          <div key={i.provider} className="row between" style={{ paddingTop: 7, borderTop: '1px solid var(--border)' }}>
            <span className="small">
              <span className="bold">{i.provider}</span>
              {i.providerHandle && <span className="faint"> · {i.providerHandle}</span>}
            </span>
            <span className="tiny faint">seit {relativeTime(i.createdAt)}</span>
          </div>
        ))}
        <p className="tiny faint">
          Weitere Anbieter lassen sich über die Login-Seite verknüpfen, sobald sie serverseitig konfiguriert sind.
        </p>
      </div>

      <div className="center">
        <Link className="small faint" to="/info">
          Über den ÖPNV Hub, Datenquellen &amp; Lizenz
        </Link>
      </div>
    </div>
  );
}

import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { errorMessage, useAuth, useToast } from '../lib/store';

interface Providers {
  oauth: { id: string; label: string; color: string; icon: string }[];
  local: boolean;
  demo: boolean;
}

const PROVIDER_GLYPH: Record<string, string> = {
  github: '',
  google: 'G',
  discord: '◈',
  gitlab: '▲',
  microsoft: '❖',
  mastodon: '🐘',
};

export default function Login() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { me, refresh } = useAuth();
  const [providers, setProviders] = useState<Providers | null>(null);
  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(params.get('error'));

  const redirect = params.get('redirect') ?? '/';

  useEffect(() => {
    api.get<Providers>('/auth/providers').then(setProviders).catch(() => setProviders(null));
  }, []);

  useEffect(() => {
    if (me) navigate(redirect, { replace: true });
  }, [me, navigate, redirect]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (tab === 'login') {
        await api.post('/auth/login', { email, password });
      } else {
        await api.post('/auth/register', { email, password, displayName });
      }
      await refresh();
      toast('Willkommen zurück!', 'ok');
      navigate(redirect, { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const demoLogin = async () => {
    setBusy(true);
    try {
      await api.post('/auth/demo', {});
      await refresh();
      toast('Als Demo-Fahrgast angemeldet.', 'ok');
      navigate(redirect, { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack" style={{ gap: 14, maxWidth: 460, margin: '0 auto' }}>
      <div className="center" style={{ padding: '16px 0 4px' }}>
        <img src="/icons/icon.svg" alt="" width={56} height={56} style={{ borderRadius: 16 }} />
        <h1 style={{ marginTop: 12 }}>Beim ÖPNV Hub anmelden</h1>
        <p className="muted small" style={{ marginTop: 6 }}>
          Anmelden brauchst du nur zum Mitmachen: Durchbindungen eintragen, Störungen melden, Beiträge
          schreiben. Suchen und lesen geht auch ohne Konto.
        </p>
      </div>

      {providers && providers.oauth.length > 0 && (
        <div className="card pad stack">
          {providers.oauth.map((p) => (
            <a
              key={p.id}
              className="btn block"
              href={`/auth/${p.id}/start?redirect=${encodeURIComponent(redirect)}`}
              style={{ borderColor: p.color }}
            >
              <span aria-hidden="true" style={{ color: p.color, fontWeight: 800 }}>
                {PROVIDER_GLYPH[p.id] ?? '●'}
              </span>
              Weiter mit {p.label}
            </a>
          ))}
        </div>
      )}

      {providers && providers.oauth.length === 0 && (
        <div className="banner neutral">
          <span aria-hidden="true">ℹ</span>
          <div>
            Es ist gerade kein externer Login-Anbieter konfiguriert. Sobald in der <code>.env</code> ein
            Schlüsselpaar hinterlegt ist (z. B. <code>GITHUB_CLIENT_ID</code> und
            <code> GITHUB_CLIENT_SECRET</code>), erscheint hier ein Knopf für GitHub, Google, Discord, GitLab,
            Microsoft oder Mastodon.
          </div>
        </div>
      )}

      {providers?.demo && (
        <button className="btn block" onClick={demoLogin} disabled={busy}>
          🎫 Ohne Registrierung ausprobieren
        </button>
      )}

      {providers?.local && (
        <div className="card pad stack">
          <div className="segmented" style={{ alignSelf: 'center' }}>
            <button className={tab === 'login' ? 'active' : ''} onClick={() => setTab('login')}>
              Anmelden
            </button>
            <button className={tab === 'register' ? 'active' : ''} onClick={() => setTab('register')}>
              Registrieren
            </button>
          </div>

          <form className="stack" onSubmit={submit}>
            {tab === 'register' && (
              <div className="field">
                <label htmlFor="name">Anzeigename</label>
                <input id="name" className="input" value={displayName} onChange={(e) => setDisplayName(e.target.value)} required minLength={2} />
              </div>
            )}
            <div className="field">
              <label htmlFor="email">{tab === 'login' ? 'E-Mail oder Nutzername' : 'E-Mail'}</label>
              <input
                id="email"
                className="input"
                type={tab === 'login' ? 'text' : 'email'}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="username"
                required
              />
            </div>
            <div className="field">
              <label htmlFor="password">Passwort</label>
              <input
                id="password"
                className="input"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
                minLength={tab === 'register' ? 8 : 1}
                required
              />
              {tab === 'register' && <span className="hint">Mindestens 8 Zeichen.</span>}
            </div>

            {error && <div className="banner danger">{error}</div>}

            <button className="btn primary block" type="submit" disabled={busy}>
              {busy ? <span className="spinner" /> : null}
              {tab === 'login' ? 'Anmelden' : 'Konto erstellen'}
            </button>
          </form>
        </div>
      )}

      <p className="tiny faint center">
        Mit der Anmeldung stimmst du zu, dass deine Beiträge öffentlich sichtbar sind.{' '}
        <Link to="/info">Mehr erfahren</Link>
      </p>
    </div>
  );
}

import { Suspense, lazy, useEffect, useState } from 'react';
import { Link, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { IconAlert, IconBell, IconFeed, IconLink, IconMoon, IconRoute, IconSun, IconUser } from './components/Icons';
import { Loading } from './components/common';
import { useAuth, useOnline, useTheme } from './lib/store';

const Planner = lazy(() => import('./pages/Planner'));
const Departures = lazy(() => import('./pages/Departures'));
const Links = lazy(() => import('./pages/Links'));
const LinkDetail = lazy(() => import('./pages/LinkDetail'));
const LinkForm = lazy(() => import('./pages/LinkForm'));
const Feed = lazy(() => import('./pages/Feed'));
const PostDetail = lazy(() => import('./pages/PostDetail'));
const Reports = lazy(() => import('./pages/Reports'));
const NetworkMap = lazy(() => import('./pages/NetworkMap'));
const Community = lazy(() => import('./pages/Community'));
const Profile = lazy(() => import('./pages/Profile'));
const Account = lazy(() => import('./pages/Account'));
const Login = lazy(() => import('./pages/Login'));
const Tools = lazy(() => import('./pages/Tools'));
const About = lazy(() => import('./pages/About'));
const Notifications = lazy(() => import('./pages/Notifications'));

const NAV = [
  { to: '/', label: 'Planer', icon: IconRoute, end: true },
  { to: '/abfahrten', label: 'Abfahrten', icon: IconAlertClock },
  { to: '/durchbindungen', label: 'Durchbindung', icon: IconLink },
  { to: '/feed', label: 'Feed', icon: IconFeed },
  { to: '/konto', label: 'Konto', icon: IconUser },
];

function IconAlertClock({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3.2 2" />
    </svg>
  );
}

const DESKTOP_NAV = [
  { to: '/', label: 'Planer', end: true },
  { to: '/abfahrten', label: 'Abfahrten' },
  { to: '/durchbindungen', label: 'Durchbindungen' },
  { to: '/stoerungen', label: 'Störungen' },
  { to: '/feed', label: 'Feed' },
  { to: '/karte', label: 'Karte' },
  { to: '/community', label: 'Community' },
  { to: '/werkzeuge', label: 'Werkzeuge' },
];

export default function App() {
  const { me, unread } = useAuth();
  const [theme, setTheme] = useTheme();
  const online = useOnline();
  const location = useLocation();
  const [dark, setDark] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const update = () => setDark(theme === 'dark' || (theme === 'system' && mq.matches));
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, [theme]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);

  return (
    <div className="app-shell">
      {!online && <div className="offline-strip">Offline – es werden gespeicherte Daten angezeigt.</div>}

      <header className="topbar">
        <Link to="/" className="brand">
          <img src="/icons/icon.svg" alt="" />
          <span>ÖPNV&nbsp;Hub</span>
        </Link>

        <nav className="desktop-nav" style={{ marginLeft: 12 }}>
          {DESKTOP_NAV.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => (isActive ? 'active' : '')}>
              {item.label}
            </NavLink>
          ))}
        </nav>

        <span className="spacer" />

        <button
          className="icon-btn"
          onClick={() => setTheme(dark ? 'light' : 'dark')}
          aria-label={dark ? 'Helles Design' : 'Dunkles Design'}
          title={dark ? 'Helles Design' : 'Dunkles Design'}
        >
          {dark ? <IconSun /> : <IconMoon />}
        </button>

        {me && (
          <Link to="/benachrichtigungen" className="icon-btn" aria-label={`Benachrichtigungen${unread ? `, ${unread} ungelesen` : ''}`}>
            <IconBell />
            {unread > 0 && <span className="dot" />}
          </Link>
        )}

        {!me && (
          <Link to="/login" className="btn primary sm" style={{ marginLeft: 4 }}>
            Anmelden
          </Link>
        )}
      </header>

      <main className="page">
        <Suspense fallback={<Loading rows={4} />}>
          <Routes>
            <Route path="/" element={<Planner />} />
            <Route path="/abfahrten" element={<Departures />} />
            <Route path="/abfahrten/:stopId" element={<Departures />} />
            <Route path="/durchbindungen" element={<Links />} />
            <Route path="/durchbindungen/neu" element={<LinkForm />} />
            <Route path="/durchbindungen/:id" element={<LinkDetail />} />
            <Route path="/feed" element={<Feed />} />
            <Route path="/feed/:id" element={<PostDetail />} />
            <Route path="/stoerungen" element={<Reports />} />
            <Route path="/karte" element={<NetworkMap />} />
            <Route path="/community" element={<Community />} />
            <Route path="/nutzer/:handle" element={<Profile />} />
            <Route path="/konto" element={<Account />} />
            <Route path="/benachrichtigungen" element={<Notifications />} />
            <Route path="/login" element={<Login />} />
            <Route path="/werkzeuge" element={<Tools />} />
            <Route path="/info" element={<About />} />
            <Route
              path="*"
              element={
                <div className="empty card pad">
                  <div className="big">🚏</div>
                  <div className="bold">Diese Seite gibt es nicht.</div>
                  <div style={{ marginTop: 12 }}>
                    <Link className="btn" to="/">
                      Zurück zum Planer
                    </Link>
                  </div>
                </div>
              }
            />
          </Routes>
        </Suspense>
      </main>

      <nav className="bottom-nav" aria-label="Hauptnavigation">
        {NAV.map((item) => (
          <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => (isActive ? 'active' : '')}>
            <item.icon size={21} />
            <span>{item.label}</span>
            {item.to === '/konto' && unread > 0 && <span className="badge-dot" />}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

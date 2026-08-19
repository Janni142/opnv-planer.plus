import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { api, ApiError } from './api';
import type { AppNotification, Favorite, Me } from './types';

// --------------------------------------------------------------- Toasts

type ToastKind = 'info' | 'ok' | 'error';
interface Toast {
  id: number;
  message: string;
  kind: ToastKind;
}

interface ToastCtx {
  toasts: Toast[];
  push: (message: string, kind?: ToastKind) => void;
}
const ToastContext = createContext<ToastCtx>({ toasts: [], push: () => {} });

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const seq = useRef(0);

  const push = useCallback((message: string, kind: ToastKind = 'info') => {
    const id = ++seq.current;
    setToasts((t) => [...t, { id, message, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200);
  }, []);

  const value = useMemo(() => ({ toasts, push }), [toasts, push]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toast-wrap" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.kind === 'info' ? '' : t.kind}`}>
            {t.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext).push;

/** Fehler einheitlich in eine lesbare Meldung übersetzen. */
export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error) return err.message;
  return 'Unbekannter Fehler';
}

// ----------------------------------------------------------------- Auth

interface AuthCtx {
  me: Me | null;
  loading: boolean;
  favorites: Favorite[];
  notifications: AppNotification[];
  unread: number;
  refresh: () => Promise<void>;
  refreshFavorites: () => Promise<void>;
  refreshNotifications: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthCtx>({
  me: null,
  loading: true,
  favorites: [],
  notifications: [],
  unread: 0,
  refresh: async () => {},
  refreshFavorites: async () => {},
  refreshNotifications: async () => {},
  logout: async () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);
  const [favorites, setFavorites] = useState<Favorite[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [unread, setUnread] = useState(0);

  const refreshFavorites = useCallback(async () => {
    try {
      const res = await api.get<{ favorites: Favorite[] }>('/api/me/favorites');
      setFavorites(res.favorites);
    } catch {
      setFavorites([]);
    }
  }, []);

  const refreshNotifications = useCallback(async () => {
    try {
      const res = await api.get<{ notifications: AppNotification[]; unread: number }>('/api/me/notifications');
      setNotifications(res.notifications);
      setUnread(res.unread);
    } catch {
      setNotifications([]);
      setUnread(0);
    }
  }, []);

  const refresh = useCallback(async () => {
    try {
      const res = await api.get<{ user: Me | null }>('/auth/me');
      setMe(res.user);
      if (res.user) {
        await Promise.all([refreshFavorites(), refreshNotifications()]);
      } else {
        setFavorites([]);
        setNotifications([]);
        setUnread(0);
      }
    } catch {
      setMe(null);
    } finally {
      setLoading(false);
    }
  }, [refreshFavorites, refreshNotifications]);

  const logout = useCallback(async () => {
    await api.post('/auth/logout');
    setMe(null);
    setFavorites([]);
    setNotifications([]);
    setUnread(0);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Benachrichtigungen im Hintergrund aktualisieren
  useEffect(() => {
    if (!me) return;
    const t = setInterval(() => void refreshNotifications(), 60_000);
    return () => clearInterval(t);
  }, [me, refreshNotifications]);

  const value = useMemo(
    () => ({ me, loading, favorites, notifications, unread, refresh, refreshFavorites, refreshNotifications, logout }),
    [me, loading, favorites, notifications, unread, refresh, refreshFavorites, refreshNotifications, logout],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);

// ---------------------------------------------------------------- Theme

type Theme = 'system' | 'light' | 'dark';

export function useTheme(): [Theme, (t: Theme) => void] {
  const [theme, setTheme] = useState<Theme>(
    () => (localStorage.getItem('oepnv-theme') as Theme | null) ?? 'system',
  );
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'system') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', theme);
    localStorage.setItem('oepnv-theme', theme);
  }, [theme]);
  return [theme, setTheme];
}

// --------------------------------------------------------------- Online

export function useOnline(): boolean {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}

// ---------------------------------------------------- Lokaler Speicher

export function useLocalState<T>(key: string, initial: T): [T, (v: T) => void] {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : initial;
    } catch {
      return initial;
    }
  });
  const set = useCallback(
    (v: T) => {
      setValue(v);
      try {
        localStorage.setItem(key, JSON.stringify(v));
      } catch {
        /* Speicher voll oder blockiert – nicht kritisch */
      }
    },
    [key],
  );
  return [value, set];
}

// ------------------------------------------------- PWA-Installation

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function useInstallPrompt() {
  const [event, setEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(
    () => window.matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true,
  );

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setEvent(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setEvent(null);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const install = useCallback(async () => {
    if (!event) return 'unavailable' as const;
    await event.prompt();
    const choice = await event.userChoice;
    if (choice.outcome === 'accepted') setInstalled(true);
    setEvent(null);
    return choice.outcome;
  }, [event]);

  return { canInstall: Boolean(event), installed, install };
}

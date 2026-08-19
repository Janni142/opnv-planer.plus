-- ÖPNV Hub – Datenbankschema (SQLite)
-- Alle Zeitstempel sind ISO-8601 UTC Strings.

PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

-- ---------------------------------------------------------------------------
-- Benutzer & Authentifizierung
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS users (
  id                TEXT PRIMARY KEY,
  handle            TEXT NOT NULL UNIQUE,          -- @name, klein geschrieben
  display_name      TEXT NOT NULL,
  email             TEXT UNIQUE,
  email_verified    INTEGER NOT NULL DEFAULT 0,
  password_hash     TEXT,                          -- nur bei lokalem Login gesetzt
  avatar_url        TEXT,
  bio               TEXT NOT NULL DEFAULT '',
  home_region       TEXT,                          -- z.B. "HVV", "VBB"
  role              TEXT NOT NULL DEFAULT 'user',  -- user | moderator | admin
  reputation        INTEGER NOT NULL DEFAULT 0,
  banned_until      TEXT,
  settings_json     TEXT NOT NULL DEFAULT '{}',
  created_at        TEXT NOT NULL,
  last_seen_at      TEXT
);

CREATE INDEX IF NOT EXISTS idx_users_reputation ON users(reputation DESC);

-- Verknüpfte Login-Provider (github, google, discord, gitlab, local, demo …)
CREATE TABLE IF NOT EXISTS identities (
  id                TEXT PRIMARY KEY,
  user_id           TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider          TEXT NOT NULL,
  provider_user_id  TEXT NOT NULL,
  provider_handle   TEXT,
  email             TEXT,
  avatar_url        TEXT,
  created_at        TEXT NOT NULL,
  UNIQUE (provider, provider_user_id)
);

CREATE INDEX IF NOT EXISTS idx_identities_user ON identities(user_id);

CREATE TABLE IF NOT EXISTS sessions (
  id            TEXT PRIMARY KEY,           -- zufälliges Token (gehasht gespeichert)
  user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_agent    TEXT,
  ip_hash       TEXT,
  created_at    TEXT NOT NULL,
  expires_at    TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON sessions(expires_at);

-- Kurzlebige OAuth-States (CSRF-Schutz + PKCE)
CREATE TABLE IF NOT EXISTS oauth_states (
  state          TEXT PRIMARY KEY,
  provider       TEXT NOT NULL,
  code_verifier  TEXT,
  redirect_to    TEXT,
  link_user_id   TEXT REFERENCES users(id) ON DELETE CASCADE,
  created_at     TEXT NOT NULL,
  expires_at     TEXT NOT NULL
);

-- ---------------------------------------------------------------------------
-- Durchbindungen (das Herzstück: Linien, die zusammengeführt werden)
-- ---------------------------------------------------------------------------
-- Ein Bus fährt als Linie 12 zum Hauptbahnhof und fährt dort als Linie 34
-- weiter – gleiches Fahrzeug, man kann sitzen bleiben.

CREATE TABLE IF NOT EXISTS line_links (
  id                 TEXT PRIMARY KEY,
  -- eingehende Fahrt
  from_line          TEXT NOT NULL,        -- "12"
  from_line_name     TEXT,                 -- "Buslinie 12"
  from_direction     TEXT,                 -- Ziel der eingehenden Fahrt
  -- ausgehende Fahrt
  to_line            TEXT NOT NULL,        -- "34"
  to_line_name       TEXT,
  to_direction       TEXT,
  -- gemeinsamer Halt
  stop_id            TEXT NOT NULL,
  stop_name          TEXT NOT NULL,
  operator           TEXT,                 -- Verkehrsunternehmen
  region             TEXT,                 -- Verbund, z.B. "HVV"
  mode               TEXT NOT NULL DEFAULT 'bus', -- bus | tram | subway | suburban | regional | ferry
  -- Gültigkeit
  weekdays           TEXT NOT NULL DEFAULT '1111111', -- Mo..So Bitmaske als String
  valid_from_time    TEXT,                 -- "20:00" – ab wann gilt die Durchbindung
  valid_to_time      TEXT,                 -- "23:59"
  valid_from_date    TEXT,
  valid_to_date      TEXT,
  -- Details
  stay_seated        INTEGER NOT NULL DEFAULT 1,  -- 1 = sitzen bleiben möglich
  vehicle_change     INTEGER NOT NULL DEFAULT 0,  -- 1 = Fahrzeugwechsel trotz Durchbindung
  same_platform      INTEGER NOT NULL DEFAULT 1,
  layover_minutes    INTEGER,              -- typische Standzeit am Halt
  ticket_note        TEXT,                 -- z.B. "Neues Ticket nötig (Tarifgrenze)"
  note               TEXT NOT NULL DEFAULT '',
  source             TEXT NOT NULL DEFAULT 'community', -- community | operator | gtfs
  source_url         TEXT,
  -- Community-Status
  status             TEXT NOT NULL DEFAULT 'proposed', -- proposed | verified | disputed | rejected | outdated
  score              INTEGER NOT NULL DEFAULT 0,
  confirm_count      INTEGER NOT NULL DEFAULT 0,
  dispute_count      INTEGER NOT NULL DEFAULT 0,
  created_by         TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at         TEXT NOT NULL,
  updated_at         TEXT NOT NULL,
  last_confirmed_at  TEXT
);

CREATE INDEX IF NOT EXISTS idx_links_stop ON line_links(stop_id);
CREATE INDEX IF NOT EXISTS idx_links_from ON line_links(from_line);
CREATE INDEX IF NOT EXISTS idx_links_status ON line_links(status);
CREATE INDEX IF NOT EXISTS idx_links_region ON line_links(region);
CREATE UNIQUE INDEX IF NOT EXISTS idx_links_unique
  ON line_links(from_line, to_line, stop_id, weekdays, IFNULL(valid_from_time, ''));

-- Bestätigungen / Widersprüche der Community
CREATE TABLE IF NOT EXISTS line_link_votes (
  id          TEXT PRIMARY KEY,
  link_id     TEXT NOT NULL REFERENCES line_links(id) ON DELETE CASCADE,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  vote        INTEGER NOT NULL,          -- +1 bestätigt, -1 widerspricht
  comment     TEXT,
  observed_at TEXT,                      -- wann wurde es beobachtet
  created_at  TEXT NOT NULL,
  UNIQUE (link_id, user_id)
);

-- Änderungshistorie (wer hat wann was geändert)
CREATE TABLE IF NOT EXISTS line_link_revisions (
  id          TEXT PRIMARY KEY,
  link_id     TEXT NOT NULL REFERENCES line_links(id) ON DELETE CASCADE,
  user_id     TEXT REFERENCES users(id) ON DELETE SET NULL,
  action      TEXT NOT NULL,             -- created | edited | status_changed
  patch_json  TEXT NOT NULL DEFAULT '{}',
  created_at  TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_link_rev ON line_link_revisions(link_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- Community: Beiträge, Kommentare, Reaktionen
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS posts (
  id            TEXT PRIMARY KEY,
  author_id     TEXT REFERENCES users(id) ON DELETE SET NULL,
  kind          TEXT NOT NULL DEFAULT 'post',  -- post | news | question | tip | photo
  title         TEXT,
  body          TEXT NOT NULL,
  region        TEXT,
  line_ref      TEXT,                          -- optionaler Linienbezug
  stop_ref      TEXT,                          -- optionaler Haltestellenbezug
  stop_name     TEXT,
  image_url     TEXT,
  tags_json     TEXT NOT NULL DEFAULT '[]',
  pinned        INTEGER NOT NULL DEFAULT 0,
  like_count    INTEGER NOT NULL DEFAULT 0,
  comment_count INTEGER NOT NULL DEFAULT 0,
  view_count    INTEGER NOT NULL DEFAULT 0,
  status        TEXT NOT NULL DEFAULT 'published', -- published | hidden | removed
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_posts_created ON posts(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_posts_region ON posts(region, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_posts_kind ON posts(kind, created_at DESC);

CREATE TABLE IF NOT EXISTS comments (
  id          TEXT PRIMARY KEY,
  post_id     TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  author_id   TEXT REFERENCES users(id) ON DELETE SET NULL,
  parent_id   TEXT REFERENCES comments(id) ON DELETE CASCADE,
  body        TEXT NOT NULL,
  like_count  INTEGER NOT NULL DEFAULT 0,
  status      TEXT NOT NULL DEFAULT 'published',
  created_at  TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_comments_post ON comments(post_id, created_at);

-- Generische Likes für posts/comments
CREATE TABLE IF NOT EXISTS likes (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_type TEXT NOT NULL,  -- post | comment
  target_id   TEXT NOT NULL,
  created_at  TEXT NOT NULL,
  UNIQUE (user_id, target_type, target_id)
);

-- ---------------------------------------------------------------------------
-- Störungsmeldungen & Auslastung (Crowdsourcing in Echtzeit)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS reports (
  id            TEXT PRIMARY KEY,
  author_id     TEXT REFERENCES users(id) ON DELETE SET NULL,
  type          TEXT NOT NULL,   -- delay | cancellation | disruption | crowding | accessibility | replacement | other
  severity      TEXT NOT NULL DEFAULT 'info', -- info | minor | major | severe
  line_ref      TEXT,
  stop_id       TEXT,
  stop_name     TEXT,
  region        TEXT,
  direction     TEXT,
  delay_minutes INTEGER,
  crowding      TEXT,            -- low | medium | high | full
  body          TEXT NOT NULL DEFAULT '',
  lat           REAL,
  lon           REAL,
  confirm_count INTEGER NOT NULL DEFAULT 0,
  dispute_count INTEGER NOT NULL DEFAULT 0,
  status        TEXT NOT NULL DEFAULT 'active', -- active | resolved | expired | removed
  created_at    TEXT NOT NULL,
  expires_at    TEXT NOT NULL,
  resolved_at   TEXT
);

CREATE INDEX IF NOT EXISTS idx_reports_active ON reports(status, expires_at);
CREATE INDEX IF NOT EXISTS idx_reports_line ON reports(line_ref, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reports_stop ON reports(stop_id, created_at DESC);

CREATE TABLE IF NOT EXISTS report_votes (
  id         TEXT PRIMARY KEY,
  report_id  TEXT NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  vote       INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (report_id, user_id)
);

-- ---------------------------------------------------------------------------
-- Persönliches: Favoriten, gespeicherte Verbindungen, Suchverlauf, Abos
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS favorites (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type        TEXT NOT NULL,   -- stop | line | journey | place
  ref_id      TEXT NOT NULL,
  label       TEXT NOT NULL,
  slot        TEXT,            -- home | work | school | null
  data_json   TEXT NOT NULL DEFAULT '{}',
  sort_order  INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL,
  UNIQUE (user_id, type, ref_id)
);

CREATE INDEX IF NOT EXISTS idx_fav_user ON favorites(user_id, sort_order);

CREATE TABLE IF NOT EXISTS search_history (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  from_name   TEXT NOT NULL,
  from_id     TEXT,
  to_name     TEXT NOT NULL,
  to_id       TEXT,
  created_at  TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_hist_user ON search_history(user_id, created_at DESC);

-- Abos: Linie/Haltestelle beobachten -> Benachrichtigung bei Störung
CREATE TABLE IF NOT EXISTS subscriptions (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_type TEXT NOT NULL,  -- line | stop | region | link
  target_id   TEXT NOT NULL,
  label       TEXT NOT NULL,
  created_at  TEXT NOT NULL,
  UNIQUE (user_id, target_type, target_id)
);

CREATE TABLE IF NOT EXISTS notifications (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type        TEXT NOT NULL,  -- report | comment | link_verified | mention | system
  title       TEXT NOT NULL,
  body        TEXT NOT NULL DEFAULT '',
  link        TEXT,
  read_at     TEXT,
  created_at  TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- Gamification & Moderation
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS badges (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  badge       TEXT NOT NULL,
  awarded_at  TEXT NOT NULL,
  UNIQUE (user_id, badge)
);

CREATE TABLE IF NOT EXISTS reputation_events (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  delta       INTEGER NOT NULL,
  reason      TEXT NOT NULL,
  ref_id      TEXT,
  created_at  TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_rep_user ON reputation_events(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS flags (
  id           TEXT PRIMARY KEY,
  reporter_id  TEXT REFERENCES users(id) ON DELETE SET NULL,
  target_type  TEXT NOT NULL,  -- post | comment | report | link | user
  target_id    TEXT NOT NULL,
  reason       TEXT NOT NULL,
  detail       TEXT NOT NULL DEFAULT '',
  status       TEXT NOT NULL DEFAULT 'open', -- open | resolved | dismissed
  handled_by   TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at   TEXT NOT NULL,
  handled_at   TEXT
);

CREATE INDEX IF NOT EXISTS idx_flags_status ON flags(status, created_at DESC);

-- ---------------------------------------------------------------------------
-- Cache für externe Fahrplan-APIs
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS api_cache (
  key         TEXT PRIMARY KEY,
  value_json  TEXT NOT NULL,
  created_at  TEXT NOT NULL,
  expires_at  TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_cache_expiry ON api_cache(expires_at);

-- Bekannte Haltestellen (aus Suchen gelernt, für Offline-Autocomplete)
CREATE TABLE IF NOT EXISTS known_stops (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  lat         REAL,
  lon         REAL,
  region      TEXT,
  modes_json  TEXT NOT NULL DEFAULT '[]',
  hit_count   INTEGER NOT NULL DEFAULT 1,
  updated_at  TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_known_stops_name ON known_stops(name);

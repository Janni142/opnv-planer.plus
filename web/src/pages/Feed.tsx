import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, qs } from '../lib/api';
import { postKindMeta, relativeTime } from '../lib/format';
import { errorMessage, useAuth, useToast } from '../lib/store';
import type { Post } from '../lib/types';
import { Avatar, Empty, ErrorBanner, Loading, Modal, Pill } from '../components/common';
import { IconComment, IconHeart, IconPlus } from '../components/Icons';

const KINDS = [
  { key: '', label: 'Alles' },
  { key: 'news', label: 'Neuigkeiten' },
  { key: 'tip', label: 'Tipps' },
  { key: 'question', label: 'Fragen' },
  { key: 'post', label: 'Beiträge' },
  { key: 'photo', label: 'Fotos' },
];

export function PostCard({ post, onLike }: { post: Post; onLike: () => void }) {
  const meta = postKindMeta[post.kind] ?? postKindMeta.post!;
  return (
    <article className="card pad">
      <div className="row" style={{ gap: 10, alignItems: 'flex-start' }}>
        <Avatar user={post.author} />
        <div className="grow" style={{ minWidth: 0 }}>
          <div className="row wrap" style={{ gap: 7 }}>
            <span className="bold small">
              {post.author ? (
                <Link to={`/nutzer/${post.author.handle}`} style={{ color: 'var(--text)' }}>
                  {post.author.displayName}
                </Link>
              ) : (
                'gelöschtes Konto'
              )}
            </span>
            <span className="tiny faint">@{post.author?.handle ?? '—'} · {relativeTime(post.createdAt)}</span>
            <Pill kind={meta.pill}>{meta.label}</Pill>
            {post.pinned && <Pill kind="warn">📌 angepinnt</Pill>}
          </div>

          <Link to={`/feed/${post.id}`} style={{ color: 'inherit' }}>
            {post.title && (
              <h3 style={{ marginTop: 7 }}>{post.title}</h3>
            )}
            <p className="post-body small" style={{ marginTop: 5 }}>
              {post.body.length > 320 ? `${post.body.slice(0, 320)}…` : post.body}
            </p>
          </Link>

          {(post.lineRef || post.stopName) && (
            <div className="row wrap" style={{ gap: 6, marginTop: 7 }}>
              {post.lineRef && <Pill kind="info">Linie {post.lineRef}</Pill>}
              {post.stopName && <Pill kind="neutral">🚏 {post.stopName}</Pill>}
            </div>
          )}

          {post.tags.length > 0 && (
            <div className="row wrap tiny" style={{ gap: 7, marginTop: 7 }}>
              {post.tags.map((t) => (
                <span key={t} className="faint">#{t}</span>
              ))}
            </div>
          )}

          <div className="row" style={{ gap: 12, marginTop: 10 }}>
            <button
              className="btn ghost sm"
              onClick={onLike}
              style={{ color: post.likedByMe ? 'var(--danger)' : undefined }}
              aria-pressed={post.likedByMe}
            >
              <IconHeart size={16} filled={post.likedByMe} /> {post.likeCount}
            </button>
            <Link className="btn ghost sm" to={`/feed/${post.id}`}>
              <IconComment size={16} /> {post.commentCount}
            </Link>
            <span className="tiny faint" style={{ alignSelf: 'center' }}>{post.viewCount} Aufrufe</span>
          </div>
        </div>
      </div>
    </article>
  );
}

export function PostComposer({ onCreated, onClose }: { onCreated: (p: Post) => void; onClose: () => void }) {
  const toast = useToast();
  const [kind, setKind] = useState<Post['kind']>('post');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [lineRef, setLineRef] = useState('');
  const [stopName, setStopName] = useState('');
  const [tags, setTags] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!body.trim()) return;
    setBusy(true);
    try {
      const res = await api.post<{ post: Post }>('/api/posts', {
        kind,
        title: title.trim() || undefined,
        body: body.trim(),
        lineRef: lineRef.trim() || undefined,
        stopName: stopName.trim() || undefined,
        tags: tags
          .split(/[,\s]+/)
          .map((t) => t.replace(/^#/, '').trim().toLowerCase())
          .filter(Boolean)
          .slice(0, 6),
      });
      onCreated(res.post);
      toast('Beitrag veröffentlicht.', 'ok');
      onClose();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="Beitrag schreiben" onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <div className="chips">
          {(['post', 'news', 'tip', 'question', 'photo'] as const).map((k) => (
            <button key={k} type="button" className={`chip ${kind === k ? 'active' : ''}`} onClick={() => setKind(k)}>
              {postKindMeta[k]!.label}
            </button>
          ))}
        </div>
        <div className="field">
          <label htmlFor="p-title">Titel (optional)</label>
          <input id="p-title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={140} />
        </div>
        <div className="field">
          <label htmlFor="p-body">Text *</label>
          <textarea
            id="p-body"
            className="input"
            style={{ minHeight: 140 }}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Was gibt's Neues im Netz?"
            maxLength={5000}
            required
          />
          <span className="hint">{body.length}/5000</span>
        </div>
        <div className="grid-2">
          <div className="field">
            <label htmlFor="p-line">Linie (optional)</label>
            <input id="p-line" className="input" value={lineRef} onChange={(e) => setLineRef(e.target.value)} placeholder="z. B. 12" />
          </div>
          <div className="field">
            <label htmlFor="p-stop">Haltestelle (optional)</label>
            <input id="p-stop" className="input" value={stopName} onChange={(e) => setStopName(e.target.value)} placeholder="z. B. Farmsen" />
          </div>
        </div>
        <div className="field">
          <label htmlFor="p-tags">Schlagwörter</label>
          <input id="p-tags" className="input" value={tags} onChange={(e) => setTags(e.target.value)} placeholder="durchbindung, nachtbus" />
        </div>
        <button className="btn primary block" type="submit" disabled={busy || !body.trim()}>
          {busy ? <span className="spinner" /> : null} Veröffentlichen
        </button>
      </form>
    </Modal>
  );
}

export default function Feed() {
  const { me } = useAuth();
  const toast = useToast();
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [kind, setKind] = useState('');
  const [sort, setSort] = useState<'new' | 'top'>('new');
  const [tag, setTag] = useState('');
  const [tags, setTags] = useState<{ tag: string; count: number }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [composing, setComposing] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<{ posts: Post[] }>(`/api/posts${qs({ kind: kind || undefined, sort, tag: tag || undefined, limit: 30 })}`);
      setPosts(res.posts);
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [kind, sort, tag]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    api.get<{ tags: { tag: string; count: number }[] }>('/api/posts/trending-tags')
      .then((r) => setTags(r.tags))
      .catch(() => setTags([]));
  }, []);

  const like = async (post: Post) => {
    if (!me) {
      toast('Zum Liken bitte anmelden.', 'error');
      return;
    }
    try {
      const res = await api.post<{ liked: boolean; likeCount: number }>(`/api/posts/${post.id}/like`);
      setPosts((cur) => cur?.map((p) => (p.id === post.id ? { ...p, likedByMe: res.liked, likeCount: res.likeCount } : p)) ?? null);
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  };

  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="page-head">
        <h1>Community-Feed</h1>
        <div className="sub">Neuigkeiten, Tipps und Fragen rund um den Nahverkehr.</div>
      </div>

      <div className="card pad stack" style={{ gap: 10 }}>
        <div className="row between wrap" style={{ gap: 8 }}>
          <div className="chips">
            {KINDS.map((k) => (
              <button key={k.key} className={`chip ${kind === k.key ? 'active' : ''}`} onClick={() => setKind(k.key)}>
                {k.label}
              </button>
            ))}
          </div>
          <div className="segmented">
            <button className={sort === 'new' ? 'active' : ''} onClick={() => setSort('new')}>
              Neu
            </button>
            <button className={sort === 'top' ? 'active' : ''} onClick={() => setSort('top')}>
              Beliebt
            </button>
          </div>
        </div>
        {tags.length > 0 && (
          <div className="chips">
            {tag && (
              <button className="chip active" onClick={() => setTag('')}>
                #{tag} ✕
              </button>
            )}
            {!tag &&
              tags.slice(0, 8).map((t) => (
                <button key={t.tag} className="chip" onClick={() => setTag(t.tag)}>
                  #{t.tag} <span className="faint">{t.count}</span>
                </button>
              ))}
          </div>
        )}
      </div>

      {error && <ErrorBanner error={error} onRetry={load} />}
      {loading && <Loading rows={3} />}

      {posts && !loading && (
        posts.length === 0 ? (
          <Empty icon="📝" title="Noch keine Beiträge" hint="Sei die erste Person, die hier etwas teilt." />
        ) : (
          <div className="stack">
            {posts.map((p) => (
              <PostCard key={p.id} post={p} onLike={() => void like(p)} />
            ))}
          </div>
        )
      )}

      {me ? (
        <button className="fab" onClick={() => setComposing(true)} aria-label="Beitrag schreiben">
          <IconPlus size={26} />
        </button>
      ) : (
        <Link className="fab" to="/login?redirect=/feed" aria-label="Anmelden zum Schreiben">
          <IconPlus size={26} />
        </Link>
      )}

      {composing && (
        <PostComposer
          onClose={() => setComposing(false)}
          onCreated={(p) => setPosts((cur) => [p, ...(cur ?? [])])}
        />
      )}
    </div>
  );
}

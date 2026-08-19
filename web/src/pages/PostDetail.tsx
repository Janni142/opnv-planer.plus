import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api';
import { postKindMeta, relativeTime } from '../lib/format';
import { errorMessage, useAuth, useToast } from '../lib/store';
import type { Comment, Post } from '../lib/types';
import { Avatar, ErrorBanner, Loading, Pill } from '../components/common';
import { IconHeart } from '../components/Icons';

export default function PostDetail() {
  const { id } = useParams();
  const { me } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [post, setPost] = useState<Post | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<{ post: Post; comments: Comment[] }>(`/api/posts/${id}`);
      setPost(res.post);
      setComments(res.comments);
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const like = async () => {
    if (!me || !post) {
      toast('Zum Liken bitte anmelden.', 'error');
      return;
    }
    try {
      const res = await api.post<{ liked: boolean; likeCount: number }>(`/api/posts/${post.id}/like`);
      setPost({ ...post, likedByMe: res.liked, likeCount: res.likeCount });
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  };

  const comment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!me) {
      toast('Zum Kommentieren bitte anmelden.', 'error');
      return;
    }
    if (!body.trim()) return;
    setBusy(true);
    try {
      const res = await api.post<{ comment: Comment }>(`/api/posts/${id}/comments`, { body: body.trim() });
      setComments((c) => [...c, res.comment]);
      setBody('');
      if (post) setPost({ ...post, commentCount: post.commentCount + 1 });
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!post || !confirm('Beitrag wirklich löschen?')) return;
    try {
      await api.del(`/api/posts/${post.id}`);
      toast('Beitrag gelöscht.');
      navigate('/feed');
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  };

  if (loading) return <Loading rows={3} />;
  if (error) return <ErrorBanner error={error} onRetry={load} />;
  if (!post) return null;

  const meta = postKindMeta[post.kind] ?? postKindMeta.post!;
  const canDelete = me && (me.id === post.author?.id || ['moderator', 'admin'].includes(me.role));

  return (
    <div className="stack" style={{ gap: 14 }}>
      <Link to="/feed" className="small">
        ← Zurück zum Feed
      </Link>

      <article className="card pad stack">
        <div className="row" style={{ gap: 10 }}>
          <Avatar user={post.author} />
          <div className="grow">
            <div className="bold small">
              {post.author ? (
                <Link to={`/nutzer/${post.author.handle}`} style={{ color: 'var(--text)' }}>
                  {post.author.displayName}
                </Link>
              ) : (
                'gelöschtes Konto'
              )}
            </div>
            <div className="tiny faint">
              @{post.author?.handle ?? '—'} · {relativeTime(post.createdAt)} · {post.viewCount} Aufrufe
            </div>
          </div>
          <Pill kind={meta.pill}>{meta.label}</Pill>
        </div>

        {post.title && <h1>{post.title}</h1>}
        <p className="post-body">{post.body}</p>

        {(post.lineRef || post.stopName) && (
          <div className="row wrap" style={{ gap: 6 }}>
            {post.lineRef && <Pill kind="info">Linie {post.lineRef}</Pill>}
            {post.stopName && <Pill kind="neutral">🚏 {post.stopName}</Pill>}
          </div>
        )}

        {post.tags.length > 0 && (
          <div className="row wrap tiny faint" style={{ gap: 8 }}>
            {post.tags.map((t) => (
              <span key={t}>#{t}</span>
            ))}
          </div>
        )}

        <div className="row between">
          <button
            className="btn sm"
            onClick={like}
            style={{ color: post.likedByMe ? 'var(--danger)' : undefined }}
          >
            <IconHeart size={16} filled={post.likedByMe} /> {post.likeCount} Gefällt mir
          </button>
          {canDelete && (
            <button className="btn ghost sm" onClick={remove}>
              Löschen
            </button>
          )}
        </div>
      </article>

      <div className="card pad stack">
        <h2>{comments.length} Kommentar{comments.length === 1 ? '' : 'e'}</h2>

        {comments.map((c) => (
          <div key={c.id} className="row" style={{ gap: 10, alignItems: 'flex-start', paddingTop: 8, borderTop: '1px solid var(--border)' }}>
            <Avatar user={c.author} size="sm" />
            <div className="grow">
              <div className="row" style={{ gap: 7 }}>
                <span className="small bold">{c.author?.displayName ?? 'gelöscht'}</span>
                <span className="tiny faint">{relativeTime(c.createdAt)}</span>
              </div>
              <p className="small post-body" style={{ marginTop: 3 }}>
                {c.body}
              </p>
            </div>
          </div>
        ))}

        {me ? (
          <form className="stack" onSubmit={comment} style={{ paddingTop: 8, borderTop: '1px solid var(--border)' }}>
            <textarea
              className="input"
              style={{ minHeight: 78 }}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Antworten …"
              maxLength={2000}
            />
            <button className="btn primary" type="submit" disabled={busy || !body.trim()}>
              {busy ? <span className="spinner" /> : null} Kommentieren
            </button>
          </form>
        ) : (
          <Link className="btn" to={`/login?redirect=/feed/${post.id}`}>
            Anmelden zum Kommentieren
          </Link>
        )}
      </div>
    </div>
  );
}

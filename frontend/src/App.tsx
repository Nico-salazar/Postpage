import { useCallback, useEffect, useState, type FormEvent } from 'react';

type AuthView = 'login' | 'register' | null;

interface PostPreview {
  id: number;
  title: string;
  content: string;
  createdAt: string;
  author: string;
}

interface PostPage {
  items: PostPreview[];
  nextCursor: string | null;
}

interface AuthResponse {
  user: { id: number; username: string; email: string };
  accessToken: string;
  expiresIn: number;
}

interface CommentNode {
  id: number;
  author: string;
  content: string | null;
  createdAt: string;
  deleted: boolean;
  children: CommentNode[];
}

function CommentBranch({ comment, onReply, canReply }: { comment: CommentNode; onReply: (commentId: number) => void; canReply: boolean }) {
  return <li className="comment-node">
    <div className="comment-meta"><strong>{comment.deleted ? 'Comentario eliminado' : comment.author}</strong><time dateTime={comment.createdAt}>{new Date(comment.createdAt).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' })}</time></div>
    {!comment.deleted && <p>{comment.content}</p>}
    {canReply && <button className="reply-button" type="button" onClick={() => onReply(comment.id)}>Responder</button>}
    {comment.children.length > 0 && <ul>{comment.children.map((child) => <CommentBranch key={child.id} comment={child} onReply={onReply} canReply={canReply} />)}</ul>}
  </li>;
}

function readSavedUser(): AuthResponse['user'] | null {
  try {
    const saved = localStorage.getItem('postpage_user');
    return saved ? JSON.parse(saved) as AuthResponse['user'] : null;
  } catch {
    return null;
  }
}

function App() {
  const [posts, setPosts] = useState<PostPreview[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedPostId, setSelectedPostId] = useState<number | null>(null);
  const [selectedPost, setSelectedPost] = useState<PostPreview | null>(null);
  const [comments, setComments] = useState<CommentNode[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [authView, setAuthView] = useState<AuthView>(null);
  const [signedInUser, setSignedInUser] = useState<AuthResponse['user'] | null>(readSavedUser);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [postComposerOpen, setPostComposerOpen] = useState(false);
  const [writeError, setWriteError] = useState<string | null>(null);
  const [writeSubmitting, setWriteSubmitting] = useState(false);
  const [replyToId, setReplyToId] = useState<number | null>(null);

  const loadPosts = useCallback(async (cursor?: string) => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ limit: '10' });
      if (cursor) params.set('cursor', cursor);
      const response = await fetch(`/api/posts?${params.toString()}`);
      if (!response.ok) throw new Error('No pudimos cargar las publicaciones.');
      const page = await response.json() as PostPage;
      setPosts((current) => cursor ? [...current, ...page.items] : page.items);
      setNextCursor(page.nextCursor);
    } catch {
      setError('No pudimos cargar las publicaciones. Intenta de nuevo.');
    } finally {
      setLoading(false);
    }
  }, []);

  const openPost = useCallback(async (postId: number) => {
    setSelectedPostId(postId);
    setSelectedPost(null);
    setComments([]);
    setDetailLoading(true);
    setDetailError(null);
    try {
      const [postResponse, commentsResponse] = await Promise.all([
        fetch(`/api/posts/${postId}`),
        fetch(`/api/posts/${postId}/comments`),
      ]);
      if (!postResponse.ok || !commentsResponse.ok) throw new Error('No pudimos cargar esta conversación.');
      const [post, commentPage] = await Promise.all([
        postResponse.json() as Promise<PostPreview>,
        commentsResponse.json() as Promise<{ items: CommentNode[] }>,
      ]);
      setSelectedPost(post);
      setComments(commentPage.items);
    } catch {
      setDetailError('No pudimos cargar esta conversación. Intenta de nuevo.');
    } finally {
      setDetailLoading(false);
    }
  }, []);

  const closePost = () => {
    setSelectedPostId(null);
    setSelectedPost(null);
    setDetailError(null);
  };

  const submitAuth = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!authView) return;
    const formData = new FormData(event.currentTarget);
    const payload = Object.fromEntries(formData.entries());
    setAuthSubmitting(true);
    setAuthError(null);
    try {
      const response = await fetch(`/api/auth/${authView}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const contentType = response.headers.get('content-type') ?? '';
      if (!contentType.includes('application/json')) {
        throw new Error('No recibimos una respuesta del backend. Verifica que esté activo en el puerto 3000 y que JWT_SECRET tenga al menos 32 caracteres.');
      }
      const result = await response.json() as AuthResponse | { error?: string };
      if (!response.ok || !('accessToken' in result)) {
        throw new Error('error' in result && result.error ? result.error : 'No se pudo completar la solicitud.');
      }
      localStorage.setItem('postpage_access_token', result.accessToken);
      localStorage.setItem('postpage_user', JSON.stringify(result.user));
      setSignedInUser(result.user);
      setAuthView(null);
    } catch (requestError) {
      setAuthError(requestError instanceof Error ? requestError.message : 'No se pudo completar la solicitud.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const signOut = () => {
    localStorage.removeItem('postpage_access_token');
    localStorage.removeItem('postpage_user');
    setSignedInUser(null);
  };

  const submitWrite = async (event: FormEvent<HTMLFormElement>, kind: 'post' | 'comment') => {
    event.preventDefault();
    const form = event.currentTarget;
    const token = localStorage.getItem('postpage_access_token');
    if (!token) {
      setSignedInUser(null);
      setWriteError('Inicia sesión para continuar.');
      return;
    }
    const formData = new FormData(form);
    const payload = kind === 'post'
      ? { title: String(formData.get('title') ?? ''), content: String(formData.get('content') ?? ''), tags: String(formData.get('tags') ?? '').split(',').map((tag) => tag.trim()).filter(Boolean) }
      : { content: String(formData.get('content') ?? ''), ...(replyToId ? { parentId: replyToId } : {}) };
    setWriteSubmitting(true);
    setWriteError(null);
    try {
      const response = await fetch(kind === 'post' ? '/api/posts' : `/api/posts/${selectedPostId}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error ?? 'No se pudo guardar.');
      if (kind === 'post') {
        setPostComposerOpen(false);
        await loadPosts();
      } else if (selectedPostId !== null) {
        setReplyToId(null);
        const commentsResponse = await fetch(`/api/posts/${selectedPostId}/comments`);
        const page = await commentsResponse.json() as { items: CommentNode[] };
        setComments(page.items);
      }
      form.reset();
    } catch (requestError) {
      setWriteError(requestError instanceof Error ? requestError.message : 'No se pudo guardar.');
    } finally {
      setWriteSubmitting(false);
    }
  };

  useEffect(() => {
    void loadPosts();
  }, [loadPosts]);

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="Postpage, inicio">
          <span className="brand-mark">p.</span>
          <span>postpage</span>
        </a>
        <div className="topbar-actions">
          {signedInUser ? <><span className="signed-in-label">Hola, {signedInUser.username}</span><button className="button button-quiet" type="button" onClick={signOut}>Cerrar sesión</button></> : <>
          <button className="button button-quiet" type="button" onClick={() => setAuthView('login')}>Iniciar sesión</button>
          <button className="button button-dark" type="button" onClick={() => setAuthView('register')}>Crear cuenta</button>
          </>}
        </div>
      </header>

      <main>
        {selectedPostId === null && <><section className="hero" aria-labelledby="hero-title">
          <div className="hero-copy">
            <span className="eyebrow"><span className="eyebrow-dot" /> Un lugar para las buenas ideas</span>
            <h1 id="hero-title">Las ideas crecen<br /><span>cuando se comparten.</span></h1>
            <p>Descubre conversaciones, comparte lo que sabes y encuentra tu próxima inspiración.</p>
          </div>
          <div className="hero-art" aria-hidden="true">
            <div className="orbit orbit-one" />
            <div className="orbit orbit-two" />
            <div className="art-card art-card-back"><span>una idea</span><i>✳</i></div>
            <div className="art-card art-card-front"><span>puede llegar<br />muy lejos</span><b>↗</b></div>
            <span className="art-spark spark-one">✳</span>
            <span className="art-spark spark-two">✦</span>
          </div>
        </section>

        <section className="feed-section" aria-labelledby="feed-title">
          <div className="section-heading">
            <div>
              <span className="eyebrow">LA COMUNIDAD</span>
              <h2 id="feed-title">Conversaciones recientes</h2>
            </div>
            <button className="sort-button" type="button" disabled>Más recientes <span>⌄</span></button>
          </div>
          {signedInUser && <div className="composer-wrap">
            {!postComposerOpen ? <button className="new-post-button" type="button" onClick={() => { setWriteError(null); setPostComposerOpen(true); }}>＋ Escribir una publicación</button> : <form className="write-form" onSubmit={(event) => void submitWrite(event, 'post')}>
              <label>Título<input name="title" required minLength={3} maxLength={200} placeholder="¿Qué quieres compartir?" /></label>
              <label>Contenido<textarea name="content" required maxLength={20000} rows={4} placeholder="Escribe tu publicación…" /></label>
              <label>Etiquetas <span className="optional-label">opcional, separadas por coma</span><input name="tags" placeholder="typescript, ideas" /></label>
              {writeError && <p className="auth-error" role="alert">{writeError}</p>}
              <div className="write-actions"><button className="button button-quiet" type="button" onClick={() => setPostComposerOpen(false)}>Cancelar</button><button className="button button-dark" type="submit" disabled={writeSubmitting}>{writeSubmitting ? 'Publicando…' : 'Publicar'}</button></div>
            </form>}
          </div>}
          {loading && posts.length === 0 && <div className="feed-empty" role="status">Cargando publicaciones…</div>}
          {error && <div className="feed-empty" role="alert"><p>{error}</p><button className="button button-dark" type="button" onClick={() => void loadPosts()}>Reintentar</button></div>}
          {!loading && !error && posts.length === 0 && <div className="feed-empty"><div className="empty-icon" aria-hidden="true">✳</div><h3>Aún no hay publicaciones</h3><p>Cuando la comunidad comparta sus ideas, las vas a encontrar aquí.</p></div>}
          {posts.length > 0 && <div className="post-list" aria-live="polite">
            {posts.map((post) => <article className="post-card" key={post.id}>
              <div className="post-meta"><span className="avatar" aria-hidden="true">{post.author.slice(0, 1).toUpperCase()}</span><span>{post.author}</span><span className="meta-dot">·</span><time dateTime={post.createdAt}>{new Date(post.createdAt).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' })}</time></div>
              <h3>{post.title}</h3>
              <p>{post.content}</p>
              <button className="read-post" type="button" onClick={() => void openPost(post.id)}>Leer publicación <span aria-hidden="true">↗</span></button>
            </article>)}
            {nextCursor && <button className="load-more" type="button" disabled={loading} onClick={() => void loadPosts(nextCursor)}>{loading ? 'Cargando…' : 'Ver más publicaciones'}</button>}
          </div>}
        </section></>}
        {selectedPostId !== null && <section className="detail-section">
          <button className="back-button" type="button" onClick={closePost}>← Volver a publicaciones</button>
          {detailLoading && <div className="feed-empty" role="status">Cargando conversación…</div>}
          {detailError && <div className="feed-empty" role="alert"><p>{detailError}</p><button className="button button-dark" type="button" onClick={() => void openPost(selectedPostId)}>Reintentar</button></div>}
          {!detailLoading && !detailError && selectedPost && <>
            <article className="detail-post">
              <div className="post-meta"><span className="avatar" aria-hidden="true">{selectedPost.author.slice(0, 1).toUpperCase()}</span><span>{selectedPost.author}</span><span className="meta-dot">·</span><time dateTime={selectedPost.createdAt}>{new Date(selectedPost.createdAt).toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric' })}</time></div>
              <h1>{selectedPost.title}</h1>
              <p>{selectedPost.content}</p>
            </article>
            <section className="comments-section" aria-labelledby="comments-title">
              <h2 id="comments-title">Comentarios <span>{comments.length}</span></h2>
              {signedInUser && <form className="write-form comment-form" onSubmit={(event) => void submitWrite(event, 'comment')}>
                <label>{replyToId ? `Tu respuesta al comentario #${replyToId}` : 'Únete a la conversación'}<textarea name="content" required maxLength={10000} rows={3} placeholder="Escribe un comentario…" /></label>
                {writeError && <p className="auth-error" role="alert">{writeError}</p>}
                <div className="write-actions">{replyToId !== null && <button className="button button-quiet" type="button" onClick={() => setReplyToId(null)}>Cancelar respuesta</button>}<button className="button button-dark" type="submit" disabled={writeSubmitting}>{writeSubmitting ? 'Enviando…' : replyToId ? 'Responder' : 'Comentar'}</button></div>
              </form>}
              {comments.length === 0 ? <div className="feed-empty"><p>Aún no hay comentarios en esta publicación.</p></div> : <ul className="comment-tree">{comments.map((comment) => <CommentBranch key={comment.id} comment={comment} onReply={setReplyToId} canReply={signedInUser !== null} />)}</ul>}
            </section>
          </>}
        </section>}
      </main>

      <footer className="footer"><span>postpage</span><span>Un espacio para compartir.</span></footer>
      {authView && <div className="auth-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setAuthView(null); }}>
        <section className="auth-panel" role="dialog" aria-modal="true" aria-labelledby="auth-title">
          <button className="auth-close" type="button" aria-label="Cerrar" onClick={() => setAuthView(null)}>×</button>
          <span className="brand-mark auth-mark">p.</span>
          <span className="eyebrow auth-eyebrow">POSTPAGE</span>
          <h2 id="auth-title">{authView === 'register' ? 'Crea tu cuenta' : 'Qué bueno verte'}</h2>
          <p className="auth-intro">{authView === 'register' ? 'Únete a conversaciones que te inspiran.' : 'Inicia sesión para continuar.'}</p>
          <form className="auth-form" onSubmit={(event) => void submitAuth(event)}>
            {authView === 'register' && <label>Nombre de usuario<input name="username" type="text" autoComplete="username" placeholder="Tu nombre" required minLength={3} /></label>}
            <label>Correo electrónico<input name="email" type="email" autoComplete="email" placeholder="tu@correo.com" required /></label>
            <label>Contraseña<input name="password" type="password" autoComplete={authView === 'register' ? 'new-password' : 'current-password'} placeholder="••••••••" required minLength={8} /></label>
            {authView === 'register' && <p className="auth-note">Usa de 8 a 72 caracteres.</p>}
            {authError && <p className="auth-error" role="alert">{authError}</p>}
            <button className="button button-dark auth-submit" type="submit" disabled={authSubmitting}>{authSubmitting ? 'Enviando…' : authView === 'register' ? 'Crear cuenta' : 'Iniciar sesión'}</button>
          </form>
          <p className="auth-switch">{authView === 'register' ? '¿Ya tienes cuenta?' : '¿Todavía no tienes cuenta?'} <button type="button" onClick={() => setAuthView(authView === 'register' ? 'login' : 'register')}>{authView === 'register' ? 'Inicia sesión' : 'Regístrate'}</button></p>
        </section>
      </div>}
    </div>
  );
}

export default App;
